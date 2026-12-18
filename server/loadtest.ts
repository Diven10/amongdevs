import { io, Socket } from "socket.io-client";

const SERVER_URL = process.env.SERVER_URL || "http://localhost:4000";
const TOTAL_ROOMS = 100;
const PLAYERS_PER_ROOM = 5;
const TOTAL_PLAYERS = TOTAL_ROOMS * PLAYERS_PER_ROOM; // 500
const TEST_DURATION_MS = 6000;
const MSG_INTERVAL_MS = 1000;

interface MetricsResponse {
  activeRooms: number;
  totalConnections: number;
  messagesPerSecond: number;
  memoryUsageRssMb: number;
}

async function fetchMetrics(): Promise<MetricsResponse | null> {
  try {
    const res = await fetch(`${SERVER_URL}/api/metrics`);
    if (!res.ok) return null;
    return (await res.json()) as MetricsResponse;
  } catch {
    return null;
  }
}

async function runLoadTest() {
  console.log(
    `[LoadTest] Target: ${SERVER_URL} | ${TOTAL_PLAYERS} players across ${TOTAL_ROOMS} rooms (${PLAYERS_PER_ROOM}/room)`
  );

  let successfulConnections = 0;
  let failedConnections = 0;
  let messagesSent = 0;
  let messagesReceived = 0;
  const latenciesMs: number[] = [];
  const sockets: Socket[] = [];
  const intervals: NodeJS.Timeout[] = [];

  const connectPromises: Promise<void>[] = [];

  for (let r = 1; r <= TOTAL_ROOMS; r++) {
    const roomCode = `SHIP-${String(r).padStart(2, "0")}`;
    for (let p = 1; p <= PLAYERS_PER_ROOM; p++) {
      const playerName = `bot_${r}_${p}`;
      const pIndex = (r - 1) * PLAYERS_PER_ROOM + p;

      const promise = new Promise<void>((resolve) => {
        const socket = io(SERVER_URL, {
          transports: ["websocket"],
          reconnection: false,
          timeout: 10000,
        });
        sockets.push(socket);

        let settled = false;
        const settle = () => {
          if (!settled) {
            settled = true;
            resolve();
          }
        };

        socket.on("connect", () => {
          socket.emit(
            "join_room",
            { name: playerName, roomCode },
            (res: { ok: boolean; error?: string }) => {
              if (res?.ok) {
                successfulConnections += 1;
                // Start periodic chat messages
                const timer = setInterval(() => {
                  const clientTs = Date.now();
                  messagesSent += 1;
                  socket.emit("send_message", {
                    text: `ping #${pIndex} from ${roomCode}`,
                    clientTs,
                  });
                }, MSG_INTERVAL_MS);
                intervals.push(timer);
              } else {
                failedConnections += 1;
              }
              settle();
            }
          );
        });

        socket.on(
          "chat_message",
          (msg: { senderId: string; clientTs?: number }) => {
            messagesReceived += 1;
            if (msg.senderId === socket.id && typeof msg.clientTs === "number") {
              latenciesMs.push(Date.now() - msg.clientTs);
            }
          }
        );

        socket.on("connect_error", () => {
          failedConnections += 1;
          settle();
        });
      });

      connectPromises.push(promise);
    }
  }

  console.log("[LoadTest] Connecting 500 WebSocket clients simultaneously...");
  await Promise.all(connectPromises);
  console.log(
    `[LoadTest] Connected: ${successfulConnections} | Failed: ${failedConnections}. Running chat burst for ${
      TEST_DURATION_MS / 1000
    }s...`
  );

  await new Promise((r) => setTimeout(r, TEST_DURATION_MS));

  const metrics = await fetchMetrics();

  // Clean up intervals and sockets
  for (const t of intervals) clearInterval(t);
  for (const s of sockets) s.disconnect();

  // Wait briefly for server to clean up empty rooms
  await new Promise((r) => setTimeout(r, 500));
  const postMetrics = await fetchMetrics();

  const avgLatency =
    latenciesMs.length > 0
      ? (
          latenciesMs.reduce((sum, v) => sum + v, 0) / latenciesMs.length
        ).toFixed(2)
      : "N/A";

  console.log("\n================ LOAD TEST SUMMARY ================");
  console.log(`Successful Connections : ${successfulConnections} / ${TOTAL_PLAYERS}`);
  console.log(`Failed Connections     : ${failedConnections}`);
  console.log(`Messages Sent          : ${messagesSent}`);
  console.log(`Messages Broadcasted   : ${messagesReceived}`);
  console.log(`Average Latency (ms)   : ${avgLatency} ms (${latenciesMs.length} samples)`);
  if (metrics) {
    console.log(`Peak Active Rooms      : ${metrics.activeRooms}`);
    console.log(`Peak Connections       : ${metrics.totalConnections}`);
    console.log(`Server Msg/Sec         : ${metrics.messagesPerSecond}`);
    console.log(`Server RAM (RSS)       : ${metrics.memoryUsageRssMb} MB`);
  } else {
    console.log(`Server RAM (RSS)       : Unavailable (/api/metrics failed)`);
  }
  if (postMetrics) {
    console.log(
      `Post-Disconnect Rooms  : ${postMetrics.activeRooms} (auto-cleaned)`
    );
  }
  console.log("===================================================\n");

  process.exit(failedConnections > 0 ? 1 : 0);
}

runLoadTest().catch((err) => {
  console.error("[LoadTest] Fatal error:", err);
  process.exit(1);
});
