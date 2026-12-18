"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Terminal, ArrowRight, AlertCircle } from "lucide-react";
import { getSocket } from "@/lib/socket";

export default function JoinPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [roomCode, setRoomCode] = useState("SHIP-01");
  const [error, setError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanName = name.trim();
    const cleanRoom = roomCode.trim().toUpperCase();

    if (!cleanName) {
      setError("Player Name is required.");
      return;
    }
    if (!cleanRoom) {
      setError("Room Code is required.");
      return;
    }

    setJoining(true);
    const socket = getSocket();

    const emitJoin = () => {
      socket.emit(
        "join_room",
        { name: cleanName, roomCode: cleanRoom },
        (res: { ok: boolean; error?: string; roomCode?: string }) => {
          setJoining(false);
          if (!res?.ok) {
            setError(res?.error || "Failed to join room.");
            return;
          }
          sessionStorage.setItem(
            "among_devs_chat_user",
            JSON.stringify({ name: cleanName, roomCode: res.roomCode || cleanRoom })
          );
          router.push(`/room/${encodeURIComponent(res.roomCode || cleanRoom)}`);
        }
      );
    };

    if (socket.connected) {
      emitJoin();
    } else {
      socket.once("connect", emitJoin);
      socket.once("connect_error", () => {
        setJoining(false);
        setError("Unable to reach WebSocket server.");
      });
    }
  };

  return (
    <main className="min-h-screen flex items-center justify-center p-6 bg-[#F5F5F7]">
      <div className="w-full max-w-md bg-white border border-[#E5E5EA] rounded-xl p-8">
        <div className="flex items-center justify-between pb-6 mb-6 border-b border-[#E5E5EA]">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-[#1D1D1F] text-white flex items-center justify-center">
              <Terminal className="w-4 h-4" />
            </div>
            <div>
              <h1 className="text-base font-semibold tracking-tight text-[#1D1D1F]">
                AMONG DEVS
              </h1>
              <p className="text-xs font-mono text-[#6E6E73]">
                MULTI-ROOM CHAT // WS-ONLY
              </p>
            </div>
          </div>
          <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-[#F5F5F7] border border-[#E5E5EA] text-[#6E6E73]">
            MAX 5/ROOM
          </span>
        </div>

        <form onSubmit={handleJoin} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#1D1D1F] mb-1.5">
              Player Name
            </label>
            <input
              type="text"
              maxLength={24}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. dev_arjun"
              className="w-full px-3 py-2 text-sm bg-[#F5F5F7] border border-[#E5E5EA] rounded-lg focus:outline-none focus:bg-white focus:border-[#1D1D1F] font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#1D1D1F] mb-1.5">
              Room Code
            </label>
            <input
              type="text"
              maxLength={20}
              value={roomCode}
              onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
              placeholder="SHIP-01"
              className="w-full px-3 py-2 text-sm bg-[#F5F5F7] border border-[#E5E5EA] rounded-lg focus:outline-none focus:bg-white focus:border-[#1D1D1F] font-mono uppercase"
            />
          </div>

          {error && (
            <div className="flex items-center gap-2 p-3 rounded-lg bg-[#D70015]/5 border border-[#D70015]/30 text-[#D70015] text-xs font-mono">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={joining}
            className="w-full py-2.5 px-4 bg-[#1D1D1F] text-white text-sm font-medium rounded-lg hover:bg-black disabled:opacity-50 transition-colors flex items-center justify-center gap-2"
          >
            <span>{joining ? "Connecting..." : "Join Room"}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>
      </div>
    </main>
  );
}
