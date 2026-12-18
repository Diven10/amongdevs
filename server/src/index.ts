import express from "express";
import http from "http";
import cors from "cors";
import { Server, Socket } from "socket.io";

const PORT = Number(process.env.PORT) || 4000;
const MAX_PLAYERS_PER_ROOM = 5;
const MAX_MESSAGE_LENGTH = 200;
const RATE_LIMIT_MAX_MSGS = 3;
const RATE_LIMIT_WINDOW_MS = 1000;

interface PlayerInfo {
  id: string;
  name: string;
  connectedAt: number;
}

interface Room {
  code: string;
  players: Map<string, PlayerInfo>;
}

export interface ChatMessagePayload {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  timestamp: number;
  isSystem?: boolean;
  clientTs?: number;
}

const app = express();
app.use(cors({ origin: "*" }));
app.use(express.json());

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"],
  },
  transports: ["websocket"],
  pingInterval: 25000,
  pingTimeout: 20000,
  perMessageDeflate: false,
});

const rooms = new Map<string, Room>();
const socketToRoom = new Map<string, string>();
const rateLimitBuckets = new Map<string, number[]>();

// Lightweight sliding counter for messagesPerSecond
let currentSecondMessages = 0;
let lastSecondMessages = 0;
setInterval(() => {
  lastSecondMessages = currentSecondMessages;
  currentSecondMessages = 0;
}, 1000).unref();

function normalizeRoomCode(raw: string): string {
  return raw.trim().toUpperCase().slice(0, 20);
}

function getRosterList(room: Room): PlayerInfo[] {
  return Array.from(room.players.values());
}

function removePlayerFromRoom(socket: Socket, reason: "leave" | "disconnect") {
  const roomCode = socketToRoom.get(socket.id);
  if (!roomCode) return;

  socketToRoom.delete(socket.id);
  const room = rooms.get(roomCode);
  if (!room) return;

  const player = room.players.get(socket.id);
  room.players.delete(socket.id);
  socket.leave(roomCode);

  if (room.players.size === 0) {
    // Immediately free empty room from memory
    rooms.delete(roomCode);
    return;
  }

  io.to(roomCode).emit("roster_update", getRosterList(room));
  if (player) {
    const sysMsg: ChatMessagePayload = {
      id: `sys_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      senderId: "SYSTEM",
      senderName: "SYSTEM",
      text:
        reason === "leave"
          ? `${player.name} left ${roomCode}.`
          : `${player.name} disconnected.`,
      timestamp: Date.now(),
      isSystem: true,
    };
    io.to(roomCode).emit("chat_message", sysMsg);
  }
}

app.get("/health", (_req, res) => {
  res.json({ ok: true });
});

app.get("/api/metrics", (_req, res) => {
  const rssMb = Number((process.memoryUsage().rss / (1024 * 1024)).toFixed(2));
  res.json({
    activeRooms: rooms.size,
    totalConnections: io.engine.clientsCount,
    messagesPerSecond: lastSecondMessages,
    memoryUsageRssMb: rssMb,
  });
});

io.on("connection", (socket: Socket) => {
  // Discard initial HTTP handshake request reference to reduce per-socket RAM
  // (socket.request is a getter that delegates to socket.conn.request)
  const conn = socket.conn as unknown as { request?: unknown };
  if (conn && "request" in conn) {
    conn.request = null;
  }

  socket.on(
    "join_room",
    (
      payload: { name?: string; roomCode?: string },
      cb?: (res: {
        ok: boolean;
        error?: string;
        roomCode?: string;
        player?: PlayerInfo;
        players?: PlayerInfo[];
      }) => void
    ) => {
      const cleanName = (payload?.name || "").trim().slice(0, 24);
      const roomCode = normalizeRoomCode(payload?.roomCode || "");

      if (!cleanName) {
        cb?.({ ok: false, error: "Player name is required." });
        return;
      }
      if (!roomCode || !/^[A-Z0-9_-]{2,20}$/.test(roomCode)) {
        cb?.({
          ok: false,
          error: "Invalid room code (use 2-20 alphanumeric/dash characters).",
        });
        return;
      }

      // If already in another room, leave it cleanly first
      if (socketToRoom.has(socket.id)) {
        const existingCode = socketToRoom.get(socket.id);
        if (existingCode === roomCode) {
          const existingRoom = rooms.get(roomCode);
          if (existingRoom) {
            const p = existingRoom.players.get(socket.id);
            cb?.({
              ok: true,
              roomCode,
              player: p,
              players: getRosterList(existingRoom),
            });
            return;
          }
        }
        removePlayerFromRoom(socket, "leave");
      }

      let room = rooms.get(roomCode);
      if (!room) {
        room = { code: roomCode, players: new Map() };
        rooms.set(roomCode, room);
      }

      if (room.players.size >= MAX_PLAYERS_PER_ROOM) {
        cb?.({
          ok: false,
          error: `Room ${roomCode} is full (max ${MAX_PLAYERS_PER_ROOM} players).`,
        });
        return;
      }

      const player: PlayerInfo = {
        id: socket.id,
        name: cleanName,
        connectedAt: Date.now(),
      };

      room.players.set(socket.id, player);
      socketToRoom.set(socket.id, roomCode);
      socket.join(roomCode);

      const roster = getRosterList(room);
      cb?.({
        ok: true,
        roomCode,
        player,
        players: roster,
      });

      io.to(roomCode).emit("roster_update", roster);

      const sysMsg: ChatMessagePayload = {
        id: `sys_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        senderId: "SYSTEM",
        senderName: "SYSTEM",
        text: `${player.name} joined ${roomCode}.`,
        timestamp: Date.now(),
        isSystem: true,
      };
      io.to(roomCode).emit("chat_message", sysMsg);
    }
  );

  socket.on(
    "send_message",
    (
      payload: { text?: string; clientTs?: number },
      cb?: (res: { ok: boolean; error?: string }) => void
    ) => {
      const roomCode = socketToRoom.get(socket.id);
      if (!roomCode) {
        cb?.({ ok: false, error: "Not connected to a room." });
        return;
      }
      const room = rooms.get(roomCode);
      const player = room?.players.get(socket.id);
      if (!room || !player) {
        cb?.({ ok: false, error: "Room or player not found." });
        return;
      }

      // Per-socket rate limiting: max 3 messages per second
      const now = Date.now();
      const bucket = (rateLimitBuckets.get(socket.id) || []).filter(
        (ts) => now - ts < RATE_LIMIT_WINDOW_MS
      );
      if (bucket.length >= RATE_LIMIT_MAX_MSGS) {
        const errMsg = "Rate limit exceeded (max 3 messages/sec).";
        socket.emit("chat_error", { code: "RATE_LIMIT", message: errMsg });
        cb?.({ ok: false, error: errMsg });
        return;
      }
      bucket.push(now);
      rateLimitBuckets.set(socket.id, bucket);

      const text = (payload?.text || "").trim().slice(0, MAX_MESSAGE_LENGTH);
      if (!text) {
        cb?.({ ok: false, error: "Message cannot be empty." });
        return;
      }

      currentSecondMessages += 1;

      const msg: ChatMessagePayload = {
        id: `msg_${now}_${Math.random().toString(36).slice(2, 6)}`,
        senderId: socket.id,
        senderName: player.name,
        text,
        timestamp: now,
        clientTs: payload?.clientTs,
      };

      io.to(roomCode).emit("chat_message", msg);
      cb?.({ ok: true });
    }
  );

  socket.on("leave_room", (cb?: (res: { ok: boolean }) => void) => {
    removePlayerFromRoom(socket, "leave");
    cb?.({ ok: true });
  });

  socket.on("disconnect", () => {
    rateLimitBuckets.delete(socket.id);
    removePlayerFromRoom(socket, "disconnect");
  });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(
    `[Among Devs Chat Server] WebSocket-only listening on http://0.0.0.0:${PORT}`
  );
});
