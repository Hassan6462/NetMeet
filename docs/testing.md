# NetMeet Testing Procedures & Results Template

## 10-Step Verification Procedure

| # | Test Case | Action / Command | Expected Output |
|---|---|---|---|
| 1 | **Start Backend & Server** | Run `npm run dev` (or `uvicorn main:app --port 8000` + `tcp_server.py`/`udp_server.py`). | Logs show `[TCP Server] Listening on 0.0.0.0:9001` and `[UDP Server] Listening on 0.0.0.0:9002`. |
| 2 | **Start Frontend & Health Check** | Open `http://localhost:3000` or run `curl http://localhost:3000/api/health`. | Overview shows `TCP Socket Connected` and `WebSocket: Connected`. |
| 3 | **Create a Meeting** | Enter Meeting Title and Host Name, click **Create & Enter Room**. | Unique Meeting ID (e.g. `NM-4821-XK9A`) generated and Meeting Room opens. |
| 4 | **Join from Second Browser** | Open a second tab/incognito window, enter the Meeting ID and a second name, click **Join Meeting**. | Both tabs show `2 connected` and display each other in the video grid & Peers list. |
| 5 | **Real-Time TCP Chat** | Send a chat message from Tab 1. | Message appears immediately in Tab 2 with sender name and timestamp without page reload; persisted in `backend/netmeet.db`. |
| 6 | **UDP Packet Transmission Test** | Open **Network Dashboard**, choose `10` packets / `128 B`, click **Run UDP Test** (or run `python3 backend/udp_client.py --count 10`). | Table lists Seq 1–10 `RECEIVED` with real RTT (ms), bytes sent/received, `0%` loss on loopback, and UDP `rx/tx` counters increment. |
| 7 | **TCP Socket Connection Test** | Click **Run TCP Socket Ping** or run `python3 backend/tcp_bridge.py --stats`. | JSON response shows `"ok": true`, measured `rtt_ms`, and `"type": "PONG"`. |
| 8 | **Camera & Microphone Controls** | Allow camera/mic permission; click **Mute Mic** and **Stop Camera**. | Local preview shows video, mute/camera buttons toggle state, and remote peer receives updated media state. Denying permission shows a clear warning banner instead of crashing. |
| 9 | **Client Disconnection** | Click **Leave Meeting** or close Tab 2. | Tab 1 automatically removes Tab 2's video tile, decrements participant count, and cleans up the `RTCPeerConnection`. |
| 10 | **Error Handling** | Join a non-existent Meeting ID `NM-0000-NONE` or send malformed UDP data. | UI displays `"Meeting 'NM-0000-NONE' does not exist"`. UDP server increments `invalid_packets` and stays running. |

## Student Lab Test Results Template

| Test # | Tester Name | Date | Environment (Localhost / LAN / VPS) | Observed RTT / Result | Pass / Fail |
|---|---|---|---|---|---|
| 1 | | | | | |
| 2 | | | | | |
| 3 | | | | | |
| 4 | | | | | |
| 5 | | | | | |
| 6 | | | | | |
| 7 | | | | | |
| 8 | | | | | |
| 9 | | | | | |
| 10 | | | | | |
