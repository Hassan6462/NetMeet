"""
NetMeet TCP Socket Client / Bridge (tcp_bridge.py)
-------------------------------------------------
Demonstrates a real Python TCP client using:
    socket.AF_INET      -> IPv4
    socket.SOCK_STREAM  -> TCP reliable byte stream

Used by:
1. FastAPI backend (main.py) to forward API & WebSocket actions to tcp_server.py
2. Standalone CLI testing (python3 tcp_bridge.py --ping)
"""

import argparse
import json
import os
import socket
import threading
import time
import uuid
from typing import Any, Callable, Dict, Optional


class TCPBridgeClient:
    """Thread-safe TCP client connecting to NetMeetTCPServer via connect()/sendall()/recv()."""

    def __init__(self, host: str = "127.0.0.1", port: int = 9001) -> None:
        self.host = host
        self.port = port
        self._sock: Optional[socket.socket] = None
        self._send_lock = threading.Lock()
        self._pending_lock = threading.Lock()
        self._pending: Dict[str, Dict[str, Any]] = {}
        self._event_callback: Optional[Callable[[Dict[str, Any]], None]] = None
        self._running = False
        self._reader_thread: Optional[threading.Thread] = None

    def set_event_callback(self, callback: Callable[[Dict[str, Any]], None]) -> None:
        self._event_callback = callback

    def connect(self, timeout: float = 5.0) -> None:
        """Open TCP connection using socket() and connect()."""
        if self._sock is not None:
            return
        sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        sock.settimeout(timeout)
        # connect(): Initiates the TCP 3-way handshake (SYN -> SYN-ACK -> ACK).
        sock.connect((self.host, self.port))
        sock.settimeout(None)
        self._sock = sock
        self._running = True
        self._reader_thread = threading.Thread(target=self._read_loop, daemon=True)
        self._reader_thread.start()

    def close(self) -> None:
        self._running = False
        if self._sock is not None:
            try:
                self._sock.close()
            except OSError:
                pass
            self._sock = None

    def _read_loop(self) -> None:
        buffer = ""
        while self._running and self._sock is not None:
            try:
                chunk = self._sock.recv(4096)
                if not chunk:
                    break
                buffer += chunk.decode("utf-8", errors="replace")
                while "\n" in buffer:
                    line, buffer = buffer.split("\n", 1)
                    line = line.strip()
                    if not line:
                        continue
                    data = json.loads(line)
                    req_id = data.get("request_id")
                    if req_id:
                        with self._pending_lock:
                            entry = self._pending.get(req_id)
                            if entry is not None:
                                entry["response"] = data
                                entry["event"].set()
                                continue
                    if self._event_callback is not None:
                        self._event_callback(data)
            except OSError:
                break
            except json.JSONDecodeError:
                continue
        self._running = False
        self._sock = None

    def request(self, payload: Dict[str, Any], timeout: float = 5.0) -> Dict[str, Any]:
        """Send a JSON command over TCP and wait for its correlated response."""
        if self._sock is None:
            self.connect(timeout=timeout)

        req_id = str(uuid.uuid4())
        waiter = threading.Event()
        with self._pending_lock:
            self._pending[req_id] = {"event": waiter, "response": None}

        outbound = dict(payload)
        outbound["request_id"] = req_id
        encoded = (json.dumps(outbound) + "\n").encode("utf-8")

        try:
            with self._send_lock:
                assert self._sock is not None
                self._sock.sendall(encoded)
            if not waiter.wait(timeout=timeout):
                raise TimeoutError(f"TCP request timed out after {timeout}s")
            with self._pending_lock:
                resp = self._pending[req_id]["response"]
            return resp or {"type": "ERROR", "message": "Empty TCP response"}
        finally:
            with self._pending_lock:
                self._pending.pop(req_id, None)


def run_tcp_ping(host: str, port: int) -> Dict[str, Any]:
    """One-shot TCP socket round-trip test for CLI or API diagnostics."""
    start = time.perf_counter()
    # Create raw TCP client socket and connect directly
    sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    sock.settimeout(4.0)
    try:
        sock.connect((host, port))
        req = {"type": "PING", "request_id": "cli-ping", "echo": "NetMeet-TCP-Test"}
        payload = (json.dumps(req) + "\n").encode("utf-8")
        sock.sendall(payload)

        buf = ""
        while "\n" not in buf:
            chunk = sock.recv(4096)
            if not chunk:
                raise ConnectionError("TCP server closed connection before replying")
            buf += chunk.decode("utf-8", errors="replace")

        line = buf.split("\n", 1)[0]
        elapsed_ms = round((time.perf_counter() - start) * 1000, 3)
        data = json.loads(line)
        return {
            "ok": True,
            "host": host,
            "port": port,
            "rtt_ms": elapsed_ms,
            "bytes_sent": len(payload),
            "bytes_received": len(line.encode("utf-8")) + 1,
            "response": data,
        }
    except Exception as exc:
        return {"ok": False, "host": host, "port": port, "error": str(exc)}
    finally:
        sock.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="NetMeet TCP Bridge CLI Diagnostic")
    parser.add_argument("--host", default=os.environ.get("TCP_HOST", "127.0.0.1"))
    parser.add_argument("--port", type=int, default=int(os.environ.get("TCP_PORT", "9001")))
    parser.add_argument("--stats", action="store_true", help="Fetch live TCP server stats")
    args = parser.parse_args()

    if args.stats:
        client = TCPBridgeClient(host=args.host, port=args.port)
        client.connect()
        print(json.dumps(client.request({"type": "GET_STATS"}), indent=2))
        client.close()
    else:
        print(json.dumps(run_tcp_ping(args.host, args.port), indent=2))
