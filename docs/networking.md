# Networking Protocols & Socket Walkthrough

## 1. TCP Implementation (`backend/tcp_server.py`)
NetMeet uses `socket.socket(socket.AF_INET, socket.SOCK_STREAM)` for reliable control messages:

1. `socket()` — Allocates an IPv4 TCP socket descriptor.
2. `bind((host, port))` — Reserves the IP and TCP port (`9001`).
3. `listen(64)` — Marks the socket passive so the OS queues incoming SYN requests.
4. `accept()` — Completes the TCP 3-way handshake and returns a dedicated client socket.
5. `recv(4096)` & `sendall()` — Reads and writes UTF-8 newline-delimited JSON frames (`\n`).

Because TCP is a continuous **byte stream**, a single `recv()` call may return half a JSON object or two concatenated objects. Buffering until `\n` solves TCP framing cleanly.

## 2. UDP Implementation (`backend/udp_server.py` & `backend/udp_client.py`)
NetMeet uses `socket.socket(socket.AF_INET, socket.SOCK_DGRAM)` for connectionless datagrams:

1. `socket()` — Allocates an IPv4 UDP socket.
2. `bind((host, port))` — Binds to UDP port `9002`.
3. `recvfrom(65535)` — Receives a complete datagram plus the sender's `(ip, port)`.
4. `sendto(data, addr)` — Sends a reply datagram without maintaining any connection state.

The test client (`udp_client.py`) measures:
- **Round-Trip Time (RTT):** `time.perf_counter()` delta between `sendto()` and `recvfrom()`.
- **Jitter:** Average absolute difference between consecutive packet RTTs.
- **Packet Loss %:** Percentage of datagrams that hit `socket.timeout`.

## 3. WebRTC Signaling & Media Flow

```mermaid
sequenceDiagram
    participant A as Browser A
    participant S as WebSocket + Python TCP (:9001)
    participant STUN as Public STUN (:19302)
    participant B as Browser B

    A->>S: JOIN_MEETING (over TCP)
    B->>S: JOIN_MEETING (over TCP)
    A->>STUN: Binding Request (find public IP:port)
    STUN-->>A: Reflexive ICE Candidate
    A->>S: WEBRTC_OFFER (SDP)
    S->>B: WEBRTC_OFFER (SDP)
    B->>S: WEBRTC_ANSWER (SDP)
    S->>A: WEBRTC_ANSWER (SDP)
    A->>S: WEBRTC_ICE (candidate)
    S->>B: WEBRTC_ICE (candidate)
    A<==>B: Live Audio & Video (UDP / SRTP)
```

### Why STUN & TURN Matter
- **STUN (`stun:stun.l.google.com:19302`):** Discovers each peer's public IP/port behind home NAT routers.
- **TURN (Optional):** When symmetric NAT or strict firewalls block direct UDP hole-punching, media must be relayed through a TURN server (such as `coturn`). Do not expect 100% Internet reachability across restrictive mobile/campus firewalls without TURN.
