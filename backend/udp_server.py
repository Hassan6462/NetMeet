"""
NetMeet Dedicated UDP Socket Server (udp_server.py)
-------------------------------------------------
Implements a real connectionless UDP server using Python's socket module:
    socket.AF_INET     -> IPv4 address family
    socket.SOCK_DGRAM  -> Connectionless UDP datagram socket

Unlike TCP:
- There is NO listen() or accept().
- There is NO 3-way handshake or persistent connection state.
- Each datagram is received independently via recvfrom() and answered via sendto().
- Packets can arrive out of order or be dropped under congestion, making UDP ideal
  for demonstrating packet counting, RTT measurement, and real-time media principles.
"""

import json
import os
import socket
import threading
import time
from typing import Any, Dict


class NetMeetUDPServer:
    """Connectionless IPv4 UDP server for echo tests, packet counting, and stats."""

    def __init__(self, host: str = "0.0.0.0", port: int = 9002) -> None:
        self.host = host
        self.port = port

        # 1. socket(): Create an IPv4 (AF_INET) UDP (SOCK_DGRAM) socket.
        self.sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        self.sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)

        self._running = False
        self._stats_lock = threading.Lock()
        self.started_at = time.time()
        self.packets_received = 0
        self.packets_sent = 0
        self.bytes_received = 0
        self.bytes_sent = 0
        self.invalid_packets = 0
        self.last_packet_size = 0
        self.last_client = None

    def start(self) -> None:
        # 2. bind(): Bind the UDP socket to an IP address and port number.
        self.sock.bind((self.host, self.port))
        self.port = self.sock.getsockname()[1]
        self.sock.settimeout(1.0)
        self._running = True
        print(f"[UDP Server] Listening on {self.host}:{self.port} (AF_INET, SOCK_DGRAM)", flush=True)

        try:
            while self._running:
                try:
                    # 3. recvfrom(): Receive a single UDP datagram (up to 65535 bytes)
                    # along with the sender's (ip, port) tuple.
                    data, client_addr = self.sock.recvfrom(65535)
                except socket.timeout:
                    continue
                except OSError:
                    if not self._running:
                        break
                    continue

                self._handle_datagram(data, client_addr)
        finally:
            self.stop()

    def stop(self) -> None:
        self._running = False
        try:
            self.sock.close()
        except OSError:
            pass

    def _get_stats_snapshot(self) -> Dict[str, Any]:
        with self._stats_lock:
            return {
                "type": "UDP_STATS",
                "status": "LISTENING" if self._running else "STOPPED",
                "host": self.host,
                "port": self.port,
                "packets_received": self.packets_received,
                "packets_sent": self.packets_sent,
                "bytes_received": self.bytes_received,
                "bytes_sent": self.bytes_sent,
                "invalid_packets": self.invalid_packets,
                "last_packet_size": self.last_packet_size,
                "last_client": self.last_client,
                "uptime_seconds": round(time.time() - self.started_at, 1),
            }

    def _handle_datagram(self, data: bytes, client_addr: tuple) -> None:
        recv_len = len(data)
        recv_ts = time.time()

        try:
            packet = json.loads(data.decode("utf-8"))
            if not isinstance(packet, dict):
                raise ValueError("UDP payload must be a JSON object")
        except Exception:
            with self._stats_lock:
                self.packets_received += 1
                self.bytes_received += recv_len
                self.invalid_packets += 1
                self.last_packet_size = recv_len
                self.last_client = f"{client_addr[0]}:{client_addr[1]}"

            # Safely reply with an error datagram instead of crashing
            err_bytes = json.dumps(
                {"type": "UDP_ERROR", "message": "Invalid datagram format", "received_bytes": recv_len}
            ).encode("utf-8")
            try:
                self.sock.sendto(err_bytes, client_addr)
                with self._stats_lock:
                    self.packets_sent += 1
                    self.bytes_sent += len(err_bytes)
            except OSError:
                pass
            return

        msg_type = packet.get("type", "ECHO")

        # Allow querying live UDP counters over UDP without counting as an invalid packet
        if msg_type == "STATS":
            stats_payload = self._get_stats_snapshot()
            reply_bytes = json.dumps(stats_payload).encode("utf-8")
            try:
                self.sock.sendto(reply_bytes, client_addr)
            except OSError:
                pass
            return

        with self._stats_lock:
            self.packets_received += 1
            self.bytes_received += recv_len
            self.last_packet_size = recv_len
            self.last_client = f"{client_addr[0]}:{client_addr[1]}"
            current_rx = self.packets_received

        response = {
            "type": "UDP_ECHO_REPLY",
            "seq": packet.get("seq", 0),
            "client_sent_ts": packet.get("client_sent_ts"),
            "server_recv_ts": recv_ts,
            "received_bytes": recv_len,
            "server_packets_received": current_rx,
            "payload": packet.get("payload", ""),
        }
        reply_bytes = json.dumps(response).encode("utf-8")

        try:
            # 4. sendto(): Send the reply datagram directly to the sender's (ip, port).
            self.sock.sendto(reply_bytes, client_addr)
            with self._stats_lock:
                self.packets_sent += 1
                self.bytes_sent += len(reply_bytes)
        except OSError:
            pass


def main() -> None:
    host = os.environ.get("NETMEET_HOST", "0.0.0.0")
    port = int(os.environ.get("UDP_PORT", "9002"))
    server = NetMeetUDPServer(host=host, port=port)
    try:
        server.start()
    except KeyboardInterrupt:
        print("\n[UDP Server] Shutting down cleanly...", flush=True)
        server.stop()


if __name__ == "__main__":
    main()
