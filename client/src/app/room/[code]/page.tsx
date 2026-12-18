"use client";

import { useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { LogOut, Send, Terminal, AlertCircle } from "lucide-react";
import { getSocket } from "@/lib/socket";

interface PlayerInfo {
  id: string;
  name: string;
  connectedAt: number;
}

interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  timestamp: number;
  isSystem?: boolean;
}

function formatTime(ts: number): string {
  const d = new Date(ts);
  return d.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

export default function RoomChatPage() {
  const params = useParams<{ code: string }>();
  const router = useRouter();
  const roomCode = decodeURIComponent(params.code || "SHIP-01").toUpperCase();

  const [players, setPlayers] = useState<PlayerInfo[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [joined, setJoined] = useState(false);
  const [selfId, setSelfId] = useState<string | null>(null);
  const [promptName, setPromptName] = useState("");
  const [needsName, setNeedsName] = useState(false);

  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  useEffect(() => {
    const socket = getSocket();

    const onRosterUpdate = (list: PlayerInfo[]) => {
      setPlayers(list);
    };

    const onChatMessage = (msg: ChatMessage) => {
      setMessages((prev) => [...prev.slice(-199), msg]);
    };

    const onChatError = (err: { code?: string; message?: string }) => {
      setError(err?.message || "Message rejected.");
    };

    socket.on("roster_update", onRosterUpdate);
    socket.on("chat_message", onChatMessage);
    socket.on("chat_error", onChatError);

    // Ensure we are joined to this room (handles direct links or refreshes)
    const savedRaw = sessionStorage.getItem("among_devs_chat_user");
    const saved = savedRaw
      ? (JSON.parse(savedRaw) as { name?: string; roomCode?: string })
      : null;

    if (saved?.name) {
      const join = () => {
        socket.emit(
          "join_room",
          { name: saved.name, roomCode },
          (res: {
            ok: boolean;
            error?: string;
            player?: PlayerInfo;
            players?: PlayerInfo[];
          }) => {
            if (!res?.ok) {
              setError(res?.error || "Failed to join room.");
              return;
            }
            setSelfId(res.player?.id || socket.id || null);
            if (res.players) setPlayers(res.players);
            setJoined(true);
            setNeedsName(false);
          }
        );
      };

      if (socket.connected) {
        join();
      } else {
        socket.once("connect", join);
      }
    } else {
      setNeedsName(true);
    }

    return () => {
      socket.off("roster_update", onRosterUpdate);
      socket.off("chat_message", onChatMessage);
      socket.off("chat_error", onChatError);
    };
  }, [roomCode]);

  const handleQuickJoin = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleanName = promptName.trim();
    if (!cleanName) return;

    const socket = getSocket();
    socket.emit(
      "join_room",
      { name: cleanName, roomCode },
      (res: {
        ok: boolean;
        error?: string;
        player?: PlayerInfo;
        players?: PlayerInfo[];
      }) => {
        if (!res?.ok) {
          setError(res?.error || "Failed to join room.");
          return;
        }
        sessionStorage.setItem(
          "among_devs_chat_user",
          JSON.stringify({ name: cleanName, roomCode })
        );
        setSelfId(res.player?.id || socket.id || null);
        if (res.players) setPlayers(res.players);
        setJoined(true);
        setNeedsName(false);
      }
    );
  };

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmed = text.trim();
    if (!trimmed) return;

    const socket = getSocket();
    socket.emit(
      "send_message",
      { text: trimmed.slice(0, 200), clientTs: Date.now() },
      (res: { ok: boolean; error?: string }) => {
        if (!res?.ok) {
          setError(res?.error || "Failed to send message.");
          return;
        }
        setText("");
      }
    );
  };

  const handleLeave = () => {
    const socket = getSocket();
    socket.emit("leave_room", () => {
      sessionStorage.removeItem("among_devs_chat_user");
      router.push("/");
    });
  };

  if (needsName && !joined) {
    return (
      <main className="min-h-screen flex items-center justify-center p-6 bg-[#F5F5F7]">
        <div className="w-full max-w-sm bg-white border border-[#E5E5EA] rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h1 className="text-sm font-semibold text-[#1D1D1F]">
              Join Room
            </h1>
            <span className="font-mono text-xs px-2 py-0.5 rounded bg-[#F5F5F7] border border-[#E5E5EA]">
              {roomCode}
            </span>
          </div>
          <form onSubmit={handleQuickJoin} className="space-y-3">
            <input
              type="text"
              maxLength={24}
              value={promptName}
              onChange={(e) => setPromptName(e.target.value)}
              placeholder="Enter Player Name"
              className="w-full px-3 py-2 text-sm bg-[#F5F5F7] border border-[#E5E5EA] rounded-lg focus:outline-none focus:bg-white focus:border-[#1D1D1F] font-mono"
            />
            {error && (
              <p className="text-xs font-mono text-[#D70015]">{error}</p>
            )}
            <button
              type="submit"
              className="w-full py-2 bg-[#1D1D1F] text-white text-xs font-medium rounded-lg hover:bg-black"
            >
              Connect
            </button>
          </form>
        </div>
      </main>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F5F7]">
      {/* Top Bar */}
      <header className="bg-white border-b border-[#E5E5EA] px-6 py-3">
        <div className="max-w-6xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-7 h-7 rounded-md bg-[#1D1D1F] text-white flex items-center justify-center">
              <Terminal className="w-3.5 h-3.5" />
            </div>
            <span className="text-sm font-semibold tracking-tight text-[#1D1D1F]">
              AMONG DEVS
            </span>
            <span className="text-xs font-mono px-2 py-0.5 rounded bg-[#F5F5F7] border border-[#E5E5EA] text-[#1D1D1F]">
              {roomCode}
            </span>
          </div>

          <button
            type="button"
            onClick={handleLeave}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#E5E5EA] rounded-lg bg-white hover:bg-[#F5F5F7] text-[#1D1D1F] transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Leave Room</span>
          </button>
        </div>
      </header>

      {/* 2-Column Layout: Left = Chat Stream, Right = Live Roster */}
      <main className="flex-1 max-w-6xl w-full mx-auto p-6 grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Room Chat Stream (2/3 width on desktop) */}
        <section className="lg:col-span-2 bg-white border border-[#E5E5EA] rounded-xl flex flex-col h-[calc(100vh-140px)] min-h-[460px] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#E5E5EA] flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#6E6E73]">
              Room Chat Stream
            </h2>
            <span className="text-[11px] font-mono text-[#6E6E73]">
              ISOLATED // {roomCode}
            </span>
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-3 bg-[#F5F5F7]/40">
            {messages.length === 0 && (
              <p className="text-xs font-mono text-[#6E6E73] text-center py-12">
                Connected to {roomCode}. No messages yet.
              </p>
            )}

            {messages.map((msg) =>
              msg.isSystem ? (
                <div
                  key={msg.id}
                  className="flex items-center justify-between px-3 py-1.5 rounded-md bg-[#F5F5F7] border border-[#E5E5EA] text-[11px] font-mono text-[#6E6E73]"
                >
                  <span>{msg.text}</span>
                  <span>{formatTime(msg.timestamp)}</span>
                </div>
              ) : (
                <div
                  key={msg.id}
                  className="bg-white border border-[#E5E5EA] rounded-lg px-3.5 py-2.5"
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-semibold text-[#1D1D1F]">
                      {msg.senderName}
                      {msg.senderId === selfId ? " (you)" : ""}
                    </span>
                    <span className="text-[11px] font-mono text-[#6E6E73]">
                      {formatTime(msg.timestamp)}
                    </span>
                  </div>
                  <p className="text-sm text-[#1D1D1F] break-words">
                    {msg.text}
                  </p>
                </div>
              )
            )}
            <div ref={bottomRef} />
          </div>

          <form
            onSubmit={handleSend}
            className="p-4 border-t border-[#E5E5EA] bg-white space-y-2"
          >
            {error && (
              <div className="flex items-center gap-1.5 text-xs font-mono text-[#D70015]">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}
            <div className="flex gap-2">
              <input
                type="text"
                maxLength={200}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Type a message (max 200 chars)..."
                className="flex-1 px-3.5 py-2 text-sm bg-[#F5F5F7] border border-[#E5E5EA] rounded-lg focus:outline-none focus:bg-white focus:border-[#1D1D1F]"
              />
              <button
                type="submit"
                disabled={!text.trim()}
                className="px-4 py-2 bg-[#1D1D1F] text-white text-xs font-medium rounded-lg hover:bg-black disabled:opacity-40 transition-colors flex items-center gap-1.5"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Send</span>
              </button>
            </div>
          </form>
        </section>

        {/* Right: Live Roster */}
        <aside className="bg-white border border-[#E5E5EA] rounded-xl p-5 flex flex-col h-fit">
          <div className="flex items-center justify-between pb-3 mb-4 border-b border-[#E5E5EA]">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#6E6E73]">
              Live Roster
            </h2>
            <span className="text-xs font-mono text-[#1D1D1F]">
              {players.length}/5
            </span>
          </div>

          <div className="space-y-2">
            {players.map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between px-3 py-2.5 rounded-lg bg-[#F5F5F7] border border-[#E5E5EA]"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="w-2 h-2 rounded-full bg-[#10B981] shrink-0"
                    title="Connected"
                  />
                  <span className="text-xs font-medium text-[#1D1D1F] truncate">
                    {p.name}
                    {p.id === selfId ? " (you)" : ""}
                  </span>
                </div>
                <span className="text-[10px] font-mono text-[#6E6E73] shrink-0">
                  {formatTime(p.connectedAt)}
                </span>
              </div>
            ))}
            {players.length === 0 && (
              <p className="text-xs font-mono text-[#6E6E73] py-4 text-center">
                Waiting for players...
              </p>
            )}
          </div>
        </aside>
      </main>
    </div>
  );
}
