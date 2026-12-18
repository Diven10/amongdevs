"use client";

import { io, Socket } from "socket.io-client";

let socketInstance: Socket | null = null;

export function getServerUrl(): string {
  return process.env.NEXT_PUBLIC_SERVER_URL || "http://localhost:4000";
}

export function getSocket(): Socket {
  if (!socketInstance) {
    socketInstance = io(getServerUrl(), {
      transports: ["websocket"],
      autoConnect: true,
    });
  }
  return socketInstance;
}
