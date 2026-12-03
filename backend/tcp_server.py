"""
NetMeet Dedicated TCP Socket Server (tcp_server.py)
-------------------------------------------------
Implements a real, multi-threaded TCP server using Python's socket module:
    socket.AF_INET      -> IPv4 address family
    socket.SOCK_STREAM  -> Reliable, connection-oriented TCP stream socket

Responsibilities:
- Meeting room creation & lookup
- Participant join, leave, and media mute-state broadcasts
- Real-time text chat message persistence and broadcasting
- Reliable WebRTC signaling relay (SDP offers, answers, ICE candidates)
- Live TCP connection statistics & echo PING diagnostics

Framing Protocol:
TCP is a byte stream, not a message stream. We use newline-delimited JSON
('\\n' at the end of each JSON payload) so recv() can reassemble complete messages.
"""

import json
import os
import socket
import threading
import time
from typing import Any, Dict, Optional, Tuple

from room_manager import RoomManager
from signaling import ALLOWED_SIGNAL_TYPES, build_routed_signal, validate_signal_packet


class NetMeetTCPServer:
    """Concurrent IPv4 TCP socket server for NetMeet control, chat, and signaling."""

    def __init__(self, host: str = "0.0.0.0", port: int = 9001) -> None:
        self.host = host
        self.port = port
        self.room_manager = RoomManager()

        # 1. socket(): Create an IPv4 (AF_INET) TCP (SOCK_STREAM) socket object.
        self.server_socket = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        # Allow immediate port reuse after server restart (prevents TIME_WAIT bind errors).
        self.server_socket.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)

        self._running = False
        self._clients_lock = threading.RLock()
        # Maps client_socket -> {"addr": (ip, port), "connected_at": float}
        self._clients: Dict[socket.socket, Dict[str, Any]] = {}

        # Real measured TCP telemetry counters
        self.stats_lock = threading.Lock()
        self.started_at = time.time()
        self.total_connections = 0
        self.messages_received = 0
        self.messages_sent = 0
        self.bytes_received = 0
        self.bytes_sent = 0
        self.connection_errors = 0

    def start(self) -> None:
        """Bind to host:port, listen for connections, and accept clients in a loop."""
        # 2. bind(): Associate the socket with a specific network interface (IP) and port.
        self.server_socket.bind((self.host, self.port))
        # Update port in case port=0 (OS ephemeral port) was passed.
        self.port = self.server_socket.getsockname()[1]

        # 3. listen(): Put the socket into passive listening mode with a backlog of 64.
        self.server_socket.listen(64)
        self.server_socket.settimeout(1.0)
        self._running = True
        print(f"[TCP Server] Listening on {self.host}:{self.port} (AF_INET, SOCK_STREAM)", flush=True)

        try:
            while self._running:
                try:
                    # 4. accept(): Block until a client completes the TCP 3-way handshake,
                    # returning a NEW dedicated socket for that client and its (ip, port).
                    client_sock, client_addr = self.server_socket.accept()
                except socket.timeout:
                    continue
                except OSError:
                    if not self._running:
                        break
                    with self.stats_lock:
                        self.connection_errors += 1
                    continue

                with self._clients_lock:
                    self._clients[client_sock] = {
                        "addr": client_addr,
                        "connected_at": time.time(),
                    }
                with self.stats_lock:
                    self.total_connections += 1

                # Spawn a daemon thread so multiple clients are served concurrently.
                handler = threading.Thread(
                    target=self._handle_client,
                    args=(client_sock, client_addr),
                    daemon=True,
                )
                handler.start()
        finally:
            self.stop()

    def stop(self) -> None:
        self._running = False
        with self._clients_lock:
            for sock in list(self._clients.keys()):
                try:
                    sock.close()
                except OSError:
                    pass
            self._clients.clear()
        try:
            self.server_socket.close()
        except OSError:
            pass

    def _send_json(self, client_sock: socket.socket, payload: Dict[str, Any]) -> bool:
        """Serialize JSON + newline and send reliably via sendall()."""
        try:
            encoded = (json.dumps(payload) + "\n").encode("utf-8")
            # 5. sendall(): Ensure the entire buffer is transmitted over the TCP stream.
            client_sock.sendall(encoded)
            with self.stats_lock:
                self.messages_sent += 1
                self.bytes_sent += len(encoded)
            return True
        except OSError:
            with self.stats_lock:
                self.connection_errors += 1
            return False

    def _broadcast_event(self, event: Dict[str, Any], exclude: Optional[socket.socket] = None) -> None:
        """Send an event payload to all connected TCP bridge/client sockets."""
        with self._clients_lock:
            sockets = list(self._clients.keys())
        for sock in sockets:
            if sock is exclude:
                continue
            self._send_json(sock, event)

    def _handle_client(self, client_sock: socket.socket, client_addr: Tuple[str, int]) -> None:
        """Read newline-delimited JSON packets from a connected TCP client."""
        buffer = ""
        client_sock.settimeout(None)
        try:
            while self._running:
                # 6. recv(): Read up to 4096 bytes from the TCP stream.
                # Returns b"" when the peer closes the connection cleanly (FIN).
                chunk = client_sock.recv(4096)
                if not chunk:
                    break

                with self.stats_lock:
                    self.bytes_received += len(chunk)

                buffer += chunk.decode("utf-8", errors="replace")
                while "\n" in buffer:
                    line, buffer = buffer.split("\n", 1)
                    line = line.strip()
                    if not line:
                        continue
                    with self.stats_lock:
                        self.messages_received += 1
                    self._process_line(client_sock, client_addr, line)
        except (ConnectionResetError, BrokenPipeError, OSError):
            with self.stats_lock:
                self.connection_errors += 1
        finally:
            with self._clients_lock:
                self._clients.pop(client_sock, None)
            try:
                client_sock.close()
            except OSError:
                pass

    def _process_line(self, client_sock: socket.socket, client_addr: Tuple[str, int], raw_line: str) -> None:
        try:
            packet = json.loads(raw_line)
            if not isinstance(packet, dict):
                raise ValueError("Packet must be a JSON object")
        except Exception as exc:
            with self.stats_lock:
                self.connection_errors += 1
            self._send_json(client_sock, {"type": "ERROR", "message": f"Invalid JSON packet: {exc}"})
            return

        msg_type = packet.get("type", "")
        request_id = packet.get("request_id")

        def reply(payload: Dict[str, Any]) -> None:
            if request_id is not None:
                payload["request_id"] = request_id
            self._send_json(client_sock, payload)

        if msg_type == "PING":
            reply(
                {
                    "type": "PONG",
                    "server_time": time.time(),
                    "client_addr": f"{client_addr[0]}:{client_addr[1]}",
                    "echo": packet.get("echo", "netmeet-tcp-ping"),
                }
            )
            return

        if msg_type == "GET_STATS":
            with self._clients_lock:
                tcp_clients = len(self._clients)
            with self.stats_lock:
                stats = {
                    "type": "STATS",
                    "status": "CONNECTED" if self._running else "STOPPED",
                    "host": self.host,
                    "port": self.port,
                    "connected_tcp_clients": tcp_clients,
                    "total_tcp_connections": self.total_connections,
                    "active_participants": self.room_manager.total_active_participants(),
                    "active_meetings": len(self.room_manager.list_meetings()),
                    "messages_received": self.messages_received,
                    "messages_sent": self.messages_sent,
                    "bytes_received": self.bytes_received,
                    "bytes_sent": self.bytes_sent,
                    "connection_errors": self.connection_errors,
                    "uptime_seconds": round(time.time() - self.started_at, 1),
                }
            reply(stats)
            return

        if msg_type == "CREATE_MEETING":
            meeting = self.room_manager.create_meeting(
                title=packet.get("title", "NetMeet Session"),
                host_name=packet.get("host_name", "Host"),
                meeting_id=packet.get("meeting_id"),
            )
            reply({"type": "MEETING_CREATED", "meeting": meeting})
            return

        if msg_type == "GET_MEETING":
            mid = str(packet.get("meeting_id", "")).strip()
            meeting = self.room_manager.get_meeting_snapshot(mid)
            if not meeting:
                reply({"type": "ERROR", "message": f"Meeting '{mid}' not found"})
            else:
                reply({"type": "MEETING_INFO", "meeting": meeting})
            return

        if msg_type == "LIST_MEETINGS":
            reply({"type": "MEETING_LIST", "meetings": self.room_manager.list_meetings()})
            return

        if msg_type == "JOIN_MEETING":
            mid = str(packet.get("meeting_id", "")).strip().upper()
            pid = str(packet.get("participant_id", "")).strip()
            name = str(packet.get("name", "Guest")).strip()
            client_ip = str(packet.get("client_ip", client_addr[0]))
            snapshot = self.room_manager.join_meeting(
                meeting_id=mid,
                participant_id=pid,
                name=name,
                client_ip=client_ip,
                mic_enabled=packet.get("mic_enabled", True),
                cam_enabled=packet.get("cam_enabled", True),
            )
            if not snapshot:
                reply({"type": "ERROR", "message": f"Meeting '{mid}' does not exist"})
                return
            reply({"type": "JOINED_MEETING", "meeting": snapshot, "participant_id": pid})
            self._broadcast_event(
                {
                    "type": "ROOM_EVENT",
                    "event": "PARTICIPANT_JOINED",
                    "meeting_id": mid,
                    "participants": snapshot["participants"],
                    "participant_id": pid,
                    "name": name,
                }
            )
            return

        if msg_type == "LEAVE_MEETING":
            mid = str(packet.get("meeting_id", "")).strip().upper()
            pid = str(packet.get("participant_id", "")).strip()
            removed = self.room_manager.leave_meeting(mid, pid)
            snapshot = self.room_manager.get_meeting_snapshot(mid)
            reply({"type": "LEFT_MEETING", "meeting_id": mid, "participant_id": pid})
            if removed and snapshot:
                self._broadcast_event(
                    {
                        "type": "ROOM_EVENT",
                        "event": "PARTICIPANT_LEFT",
                        "meeting_id": mid,
                        "participants": snapshot["participants"],
                        "participant_id": pid,
                        "name": removed["name"],
                    }
                )
            return

        if msg_type == "DISCONNECT_PARTICIPANT":
            pid = str(packet.get("participant_id", "")).strip()
            affected = self.room_manager.remove_participant_everywhere(pid)
            for mid in affected:
                snapshot = self.room_manager.get_meeting_snapshot(mid)
                if snapshot:
                    self._broadcast_event(
                        {
                            "type": "ROOM_EVENT",
                            "event": "PARTICIPANT_LEFT",
                            "meeting_id": mid,
                            "participants": snapshot["participants"],
                            "participant_id": pid,
                        }
                    )
            reply({"type": "DISCONNECTED", "participant_id": pid, "affected_meetings": affected})
            return

        if msg_type == "MEDIA_STATE":
            mid = str(packet.get("meeting_id", "")).strip().upper()
            pid = str(packet.get("participant_id", "")).strip()
            updated = self.room_manager.update_media_state(
                mid, pid, bool(packet.get("mic_enabled", True)), bool(packet.get("cam_enabled", True))
            )
            snapshot = self.room_manager.get_meeting_snapshot(mid)
            if updated and snapshot:
                self._broadcast_event(
                    {
                        "type": "ROOM_EVENT",
                        "event": "MEDIA_UPDATED",
                        "meeting_id": mid,
                        "participants": snapshot["participants"],
                        "participant": updated,
                    }
                )
            reply({"type": "MEDIA_STATE_ACK", "updated": updated is not None})
            return

        if msg_type == "CHAT_MESSAGE":
            mid = str(packet.get("meeting_id", "")).strip().upper()
            pid = str(packet.get("sender_id", "")).strip()
            sender_name = str(packet.get("sender_name", "Guest")).strip()
            content = str(packet.get("content", ""))
            msg = self.room_manager.add_message(mid, pid, sender_name, content)
            if not msg:
                reply({"type": "ERROR", "message": "Unable to save chat message (check meeting ID and content)"})
                return
            reply({"type": "CHAT_ACK", "message": msg})
            self._broadcast_event({"type": "CHAT_BROADCAST", "meeting_id": mid, "message": msg})
            return

        if msg_type in ALLOWED_SIGNAL_TYPES:
            ok, err = validate_signal_packet(packet)
            if not ok:
                reply({"type": "ERROR", "message": err})
                return
            routed = build_routed_signal(packet)
            self._broadcast_event(routed)
            reply({"type": "SIGNAL_ACK", "signal_type": msg_type})
            return

        reply({"type": "ERROR", "message": f"Unknown TCP command type: {msg_type}"})


def main() -> None:
    host = os.environ.get("NETMEET_HOST", "0.0.0.0")
    port = int(os.environ.get("TCP_PORT", "9001"))
    server = NetMeetTCPServer(host=host, port=port)
    try:
        server.start()
    except KeyboardInterrupt:
        print("\n[TCP Server] Shutting down cleanly...", flush=True)
        server.stop()


if __name__ == "__main__":
    main()
