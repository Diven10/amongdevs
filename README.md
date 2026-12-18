# Among Devs — High-Concurrency Multi-Room Chat Prototype

A minimalist, WebSocket-only multi-room chat prototype built to stress-test Socket.io room isolation, per-socket rate limiting, and memory efficiency for **Among Devs**.

## Architecture

- `/server` — **Node.js + Express + Socket.io + TypeScript** (in-memory state, `transports: ['websocket']` only, `pingInterval: 25000`, `pingTimeout: 20000`, HTTP request reference discarded after handshake, automatic empty-room cleanup, 3 msg/s per-socket rate limiter, 200-char cap, `GET /api/metrics`).
- `/client` — **Next.js (App Router) + TypeScript + Tailwind CSS + socket.io-client** (`transports: ['websocket']` only, reads backend URL from `NEXT_PUBLIC_SERVER_URL`).
- `/server/loadtest.ts` — Standalone stress-test simulating **500 concurrent players across 100 rooms (5 players/room)**.

---

## 1. Local Development

Install dependencies (if not already installed):

```bash
npm --prefix server install
npm --prefix client install
```

### Start the Server (port `4000`)

```bash
cd server
npm run dev
```

### Start the Client (port `3000`)

In a second terminal:

```bash
cd client
npm run dev
```

Open `http://localhost:3000` in two browser tabs, join the same room code (e.g., `SHIP-01`), and verify room isolation against `SHIP-02`.

### Check Live Server Metrics

```bash
curl http://localhost:4000/api/metrics
```

Returns:
```json
{
  "activeRooms": 1,
  "totalConnections": 2,
  "messagesPerSecond": 0,
  "memoryUsageRssMb": 54.21
}
```

---

## 2. Run the 500-Player Load Test

With the server running on `http://localhost:4000`, open a new terminal and run:

```bash
cd server
npm run loadtest
```

You can also target a remote server:

```bash
SERVER_URL=https://your-server-tunnel.trycloudflare.com npm --prefix server run loadtest
```

The script connects **500 WebSocket clients across 100 rooms (5 players/room)** simultaneously, sends periodic chat messages, and prints:
- Successful & failed connections
- Average round-trip message latency (ms)
- Peak active rooms, connections, messages/sec, and server RSS RAM (from `/api/metrics`)
- Post-disconnect room count (verifying automatic room garbage collection)

---

## 3. Expose Over the Public Internet (Cross-City Testing)

To test with a friend in another city, expose both the backend (`4000`) and frontend (`3000`) using **Cloudflare Tunnel** or **ngrok**.

### Option A: Cloudflare Tunnel (`cloudflared`) — Recommended (no account required)

1. Start the server locally on port `4000`:
   ```bash
   cd server && npm run dev
   ```
2. Expose port `4000` in a new terminal:
   ```bash
   cloudflared tunnel --url http://localhost:4000
   ```
   Copy the generated URL (e.g., `https://alpha-bravo-1234.trycloudflare.com`).
3. Start the Next.js client pointing to that public server URL:
   ```bash
   cd client
   NEXT_PUBLIC_SERVER_URL=https://alpha-bravo-1234.trycloudflare.com npm run dev
   ```
4. Expose port `3000` in another terminal:
   ```bash
   cloudflared tunnel --url http://localhost:3000
   ```
   Share the generated `https://...trycloudflare.com` client URL with your friend and join the same room code (e.g., `SHIP-01`).

### Option B: ngrok

1. Start the server (`cd server && npm run dev`), then expose port `4000`:
   ```bash
   ngrok http 4000
   ```
   Copy the `https://....ngrok-free.app` URL.
2. Start the client with `NEXT_PUBLIC_SERVER_URL`:
   ```bash
   cd client
   NEXT_PUBLIC_SERVER_URL=https://your-server-id.ngrok-free.app npm run dev
   ```
3. Expose port `3000`:
   ```bash
   ngrok http 3000
   ```
   Share the `https://....ngrok-free.app` frontend URL with your friend.
