# NetMeet System & Physical Network Architecture

## 1. Introduction
NetMeet is an Internet-based voice, video, and text communication system designed for a Computer Networks semester project. Rather than hiding networking behind third-party video SDKs, NetMeet explicitly exposes real TCP socket programming, UDP datagram testing, and WebRTC peer-to-peer media transport.

## 2. Problem Statement
Many university networking demonstrations rely on either toy console echo scripts or purely simulated browser prototypes. Students need an end-to-end application that connects real OS-level TCP and UDP sockets to a usable modern browser video-conferencing interface.

## 3. Project Objectives
- **CLO-5 (Socket Programming):** Implement concurrent TCP (`SOCK_STREAM`) and connectionless UDP (`SOCK_DGRAM`) client-server programs in Python.
- **CLO-6 (Physical Network Architecture):** Deploy the system across localhost, a multi-laptop campus/home LAN, and an Internet-facing Linux VPS with firewall rules and HTTPS.

## 4. Functional & Non-Functional Requirements

### Functional Requirements
1. Create a meeting with a unique generated ID (`NM-XXXX-XXXX`) and join by ID.
2. Stream real-time browser camera video and microphone audio using WebRTC.
3. Mute/unmute audio, enable/disable camera, and display clear media permission errors.
4. Send and receive real-time text chat messages persisted in SQLite via TCP.
5. Display live TCP/UDP network statistics and trigger real UDP echo & packet-loss tests.

### Non-Functional Requirements
- **Concurrency:** Multiple clients handled simultaneously via Python threads and async WebSocket loops.
- **Fault Tolerance:** Malformed JSON or abrupt client disconnects never crash the TCP or UDP servers.
- **Portability:** Configurable hosts/ports via environment variables.
- **Usability:** Responsive Light and Dark mode web interface.

## 5. System Architecture (Logical Flow)

```mermaid
flowchart LR
    B1[Client A Browser<br/>WebRTC + WebSocket] -->|WS / HTTPS| G[Web & WS Bridge<br/>server.ts / main.py]
    B2[Client B Browser<br/>WebRTC + WebSocket] -->|WS / HTTPS| G
    G -->|AF_INET SOCK_STREAM :9001| TCP[Python TCP Server<br/>tcp_server.py]
    TCP --> DB[(SQLite<br/>netmeet.db)]
    G -->|Executes udp_client.py| UC[Python UDP Client]
    UC -->|AF_INET SOCK_DGRAM :9002| UDP[Python UDP Server<br/>udp_server.py]
    B1 <-->|WebRTC SRTP/UDP via STUN| B2
```

## 6. Physical Network Architecture (CLO-6)

```mermaid
graph TB
    subgraph Client_LAN_1[Home / University Wi-Fi A]
        L1[Student Laptop A<br/>192.168.1.15] --> R1[NAT Router A]
    end
    subgraph Client_LAN_2[Home / University Wi-Fi B]
        L2[Student Laptop B<br/>192.168.2.22] --> R2[NAT Router B]
    end
    R1 -->|HTTPS 443 + WebRTC UDP| Internet((Public Internet))
    R2 -->|HTTPS 443 + WebRTC UDP| Internet
    Internet -->|STUN 19302| STUN[Public STUN Server<br/>stun.l.google.com]
    Internet -->|TCP 443/9001 & UDP 9002| VPS[Linux VPS Server<br/>Public IP<br/>Nginx + NetMeet]
```

## 7. Software & Hardware Requirements
- **Server:** Linux VPS or student laptop (2 vCPU, 1 GB RAM), Python 3.11+, Node.js 20+ (if using unified Vite bridge).
- **Clients:** Two laptops/phones with webcam, microphone, and modern Chrome/Firefox/Edge browser.
- **Network:** Localhost, Wi-Fi router (LAN), or Internet connection with ports TCP `443`/`8000`/`9001` and UDP `9002` accessible.

## 8. Limitations
1. Browsers cannot open raw UDP sockets directly; raw UDP testing runs from the backend test client (`udp_client.py`) to `udp_server.py`.
2. Direct peer-to-peer WebRTC across strict symmetric corporate/campus NATs requires configuring an optional TURN relay (`VITE_TURN_URL`).
3. Mesh WebRTC (each peer connects directly to every other peer) works best for 2–4 participants.

## 9. Future Improvements
- Add a Selective Forwarding Unit (SFU) such as LiveKit or Mediasoup for 10+ participant classrooms.
- Add user authentication and meeting host moderation controls.
- Add screen sharing (`getDisplayMedia`) and call recording.

## 10. Conclusion
NetMeet bridges theoretical Computer Networks concepts—IP addressing, port numbers, TCP streams, UDP datagrams, NAT traversal, and real-time media—into one working, observable software system.
