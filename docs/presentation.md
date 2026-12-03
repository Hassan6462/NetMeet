# NetMeet Presentation & Viva Defense Guide

## 3-Minute Live Demo Script
1. **Show Home Page:** Point out the live `TCP Socket Connected` and `WebSocket: Connected` status.
2. **Create & Join:** Create a meeting in Tab 1, copy the Meeting ID (`NM-XXXX-XXXX`), and join from Tab 2.
3. **Demonstrate WebRTC & TCP Chat:** Show live video/mic controls and send a chat message; explain that chat travels through `backend/tcp_server.py` and saves to SQLite.
4. **Open Network Dashboard:** Show real Server IP, Client IP, TCP/UDP port numbers, and run a 10-packet UDP burst test live so the instructor sees the datagram counters increment.
5. **Show Code:** Open `backend/tcp_server.py` (`AF_INET, SOCK_STREAM`, `bind`, `listen`, `accept`, `sendall`, `recv`) and `backend/udp_server.py` (`AF_INET, SOCK_DGRAM`, `recvfrom`, `sendto`).

## Likely Instructor Viva Questions & Answers

**Q1. Where is your actual socket programming code?**  
In `backend/tcp_server.py` (using `socket.AF_INET` and `socket.SOCK_STREAM`) and `backend/udp_server.py` + `backend/udp_client.py` (using `socket.AF_INET` and `socket.SOCK_DGRAM`). We do not treat HTTP or WebSocket alone as raw socket programming.

**Q2. Why do you have a bridge between WebSocket and the Python TCP server?**  
Web browsers can connect via HTTP and WebSocket, not raw OS TCP sockets. The backend bridges browser WebSocket messages over a real TCP socket (`connect()`, `sendall()`, `recv()`) to `tcp_server.py`, so all room state, chat, and WebRTC signaling genuinely traverse our Python TCP server.

**Q3. How do you handle message boundaries in TCP?**  
TCP is a byte stream, not message-framed. In `tcp_server.py`, every JSON packet ends with `\n`, and `_handle_client()` buffers incoming `recv(4096)` chunks until a full line is received.

**Q4. Why does UDP not use `listen()` or `accept()`?**  
UDP is connectionless (`SOCK_DGRAM`). There is no handshake or persistent stream; `udp_server.py` immediately calls `recvfrom()` to read individual datagrams and `sendto()` to reply.

**Q5. How does WebRTC stream video without passing frames through the server?**  
Browser A and Browser B exchange SDP offers/answers and STUN ICE candidates through the TCP signaling channel, then establish a peer-to-peer `RTCPeerConnection` directly over UDP/SRTP.

**Q6. What happens if two students test from different Wi-Fi networks with strict firewalls?**  
STUN resolves normal cone NATs. If a symmetric NAT blocks direct peer-to-peer UDP packets, an optional TURN server (`coturn`) relays the encrypted media stream.
