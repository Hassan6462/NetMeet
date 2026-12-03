# NetMeet — Internet-Based Voice and Video Communication System

NetMeet is a university Computer Networks semester project demonstrating **socket programming (CLO-5)** and **physical network deployment (CLO-6)**. It combines real Python TCP (`AF_INET, SOCK_STREAM`) and UDP (`AF_INET, SOCK_DGRAM`) socket servers with a responsive React + WebRTC video conferencing frontend.

## Key Capabilities

- **Real Python TCP Socket Server (`backend/tcp_server.py`)**: Uses `socket()`, `bind()`, `listen()`, `accept()`, `sendall()`, and `recv()` with multi-threaded client handling and SQLite persistence for room management, participant presence, real-time chat, and WebRTC signaling.
- **Real Python UDP Socket Server & Client (`backend/udp_server.py`, `backend/udp_client.py`)**: Uses `SOCK_DGRAM` with `recvfrom()` and `sendto()` for packet counting, payload size tracking, round-trip latency (RTT), jitter, and packet-loss testing.
- **Live Browser Audio & Video (WebRTC + STUN)**: Uses `RTCPeerConnection` with public STUN (`stun.l.google.com:19302`) and clear media permission error handling.
- **Live Network Dashboard**: Displays real measured server IP, client IP, TCP/UDP ports, connected client counts, packet/byte statistics, connection errors, and interactive UDP/TCP socket tests.

## Project Structure

```text
NetMeet/
├── backend/
│   ├── main.py            # Standalone FastAPI HTTP + WebSocket entrypoint
│   ├── tcp_server.py      # Dedicated Python TCP socket server (AF_INET, SOCK_STREAM)
│   ├── tcp_bridge.py      # Python TCP socket client & CLI ping tool
│   ├── udp_server.py      # Dedicated Python UDP socket server (AF_INET, SOCK_DGRAM)
│   ├── udp_client.py      # Python UDP packet test client & stats query tool
│   ├── room_manager.py    # Thread-safe room & SQLite chat persistence
│   ├── signaling.py       # WebRTC SDP & ICE signaling validator
│   └── requirements.txt   # Python FastAPI dependencies
├── src/
│   ├── components/        # TopNav, HomePage, MeetingRoom, NetworkDashboard, DocsAndViva
│   ├── services/          # networkService.ts (REST + WS), webrtcService.ts (WebRTC + STUN)
│   ├── types/             # TypeScript models
│   ├── App.tsx
│   └── index.css
├── docs/
│   ├── architecture.md    # System & physical network architecture + requirements
│   ├── networking.md      # TCP, UDP, WebRTC, and STUN/TURN deep dive
│   ├── setup.md           # Localhost, LAN, and Linux VPS Internet deployment guide
│   ├── testing.md         # 10-step test procedures & results template
│   └── presentation.md    # Student demo script & viva Q&A guide
└── server.ts              # Unified Express + Vite + WS bridge spawning Python TCP/UDP servers
```

## Quick Start

### Option A: Unified Dev Server (Node + Vite + Python TCP/UDP Sockets)
```bash
npm install
npm run dev
```
Open `http://localhost:3000`. `server.ts` automatically starts `backend/tcp_server.py` (port `9001`) and `backend/udp_server.py` (port `9002`).

### Option B: Standalone Python FastAPI Backend
```bash
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --host 0.0.0.0 --port 8000
```
Set `VITE_API_URL=http://localhost:8000` when running `npm run preview` or Vite separately.

## Documentation

- [System & Physical Architecture](docs/architecture.md)
- [TCP, UDP & WebRTC Networking](docs/networking.md)
- [Localhost, LAN & Internet VPS Setup](docs/setup.md)
- [Test Plan & Expected Outputs](docs/testing.md)
- [Presentation & Viva Defense Guide](docs/presentation.md)
