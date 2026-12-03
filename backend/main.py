"""
NetMeet FastAPI Application Entrypoint (main.py)
-----------------------------------------------
Standalone Python FastAPI HTTP & WebSocket backend for local/VPS execution:
    uvicorn main:app --host 0.0.0.0 --port 8000

Starts the dedicated Python TCP Server (tcp_server.py) and UDP Server (udp_server.py)
in background daemon threads, connects via TCPBridgeClient, and exposes REST + WebSocket
endpoints for the React frontend.
"""

import asyncio
import json
import os
import socket
import threading
from contextlib import asynccontextmanager
from typing import Any, Dict, Set

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Request, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from tcp_bridge import TCPBridgeClient, run_tcp_ping
from tcp_server import NetMeetTCPServer
from udp_client import query_udp_server_stats, run_udp_test
from udp_server import NetMeetUDPServer

load_dotenv()

NETMEET_HOST = os.environ.get("NETMEET_HOST", "0.0.0.0")
TCP_HOST = os.environ.get("TCP_HOST", "127.0.0.1")
TCP_PORT = int(os.environ.get("TCP_PORT", "9001"))
UDP_HOST = os.environ.get("UDP_HOST", "127.0.0.1")
UDP_PORT = int(os.environ.get("UDP_PORT", "9002"))

tcp_server = NetMeetTCPServer(host=NETMEET_HOST, port=TCP_PORT)
udp_server = NetMeetUDPServer(host=NETMEET_HOST, port=UDP_PORT)
tcp_bridge = TCPBridgeClient(host=TCP_HOST, port=TCP_PORT)

ws_clients: Dict[str, WebSocket] = {}
ws_lock = asyncio.Lock()
main_loop: asyncio.AbstractEventLoop | None = None


def detect_server_ip() -> str:
    override = os.environ.get("NETMEET_PUBLIC_IP", "").strip()
    if override:
        return override
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except OSError:
        return "127.0.0.1"


def handle_tcp_broadcast(event: Dict[str, Any]) -> None:
    """Relay events emitted by the Python TCP server to browser WebSockets."""
    if main_loop is None:
        return

    async def dispatch() -> None:
        async with ws_lock:
            targets = list(ws_clients.items())
        target_id = event.get("target_id")
        for cid, ws in targets:
            if target_id and cid != target_id:
                continue
            try:
                await ws.send_text(json.dumps(event))
            except Exception:
                pass

    asyncio.run_coroutine_threadsafe(dispatch(), main_loop)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    global main_loop
    main_loop = asyncio.get_running_loop()

    t_tcp = threading.Thread(target=tcp_server.start, daemon=True)
    t_udp = threading.Thread(target=udp_server.start, daemon=True)
    t_tcp.start()
    t_udp.start()

    # Wait briefly for sockets to bind, then connect TCP bridge
    await asyncio.sleep(0.3)
    tcp_bridge.set_event_callback(handle_tcp_broadcast)
    tcp_bridge.connect()
    yield
    tcp_bridge.close()
    tcp_server.stop()
    udp_server.stop()


app = FastAPI(title="NetMeet Backend", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class CreateMeetingRequest(BaseModel):
    title: str = "NetMeet Session"
    host_name: str = "Host"


class UDPTestRequest(BaseModel):
    packet_count: int = 5
    payload_size: int = 128


@app.get("/api/health")
def health_check() -> Dict[str, Any]:
    tcp_ping = run_tcp_ping(TCP_HOST, TCP_PORT)
    return {
        "status": "ok",
        "backend": "python-fastapi",
        "tcp_connected": tcp_ping["ok"],
        "tcp_port": TCP_PORT,
        "udp_port": UDP_PORT,
    }


@app.post("/api/meetings")
def create_meeting(body: CreateMeetingRequest) -> Dict[str, Any]:
    resp = tcp_bridge.request(
        {"type": "CREATE_MEETING", "title": body.title, "host_name": body.host_name}
    )
    if resp.get("type") == "ERROR":
        raise HTTPException(status_code=400, detail=resp.get("message", "Failed to create meeting"))
    return resp


@app.get("/api/meetings")
def list_meetings() -> Dict[str, Any]:
    return tcp_bridge.request({"type": "LIST_MEETINGS"})


@app.get("/api/meetings/{meeting_id}")
def get_meeting(meeting_id: str) -> Dict[str, Any]:
    resp = tcp_bridge.request({"type": "GET_MEETING", "meeting_id": meeting_id})
    if resp.get("type") == "ERROR":
        raise HTTPException(status_code=404, detail=resp.get("message", "Meeting not found"))
    return resp


@app.get("/api/network/stats")
def get_network_stats(request: Request) -> Dict[str, Any]:
    tcp_stats = tcp_bridge.request({"type": "GET_STATS"})
    udp_stats = query_udp_server_stats(UDP_HOST, UDP_PORT)
    tcp_ping = run_tcp_ping(TCP_HOST, TCP_PORT)
    client_ip = request.headers.get("x-forwarded-for", "").split(",")[0].strip() or (
        request.client.host if request.client else "unknown"
    )
    return {
        "server_ip": detect_server_ip(),
        "client_ip": client_ip,
        "tcp": tcp_stats,
        "udp": udp_stats,
        "tcp_latency_ms": tcp_ping.get("rtt_ms"),
        "ws_clients": len(ws_clients),
    }


@app.post("/api/network/udp-test")
def trigger_udp_test(body: UDPTestRequest) -> Dict[str, Any]:
    return run_udp_test(
        host=UDP_HOST,
        port=UDP_PORT,
        packet_count=body.packet_count,
        payload_size=body.payload_size,
    )


@app.post("/api/network/tcp-test")
def trigger_tcp_test() -> Dict[str, Any]:
    return run_tcp_ping(TCP_HOST, TCP_PORT)


@app.websocket("/ws/{client_id}")
async def websocket_endpoint(websocket: WebSocket, client_id: str) -> None:
    await websocket.accept()
    async with ws_lock:
        ws_clients[client_id] = websocket
    client_ip = websocket.client.host if websocket.client else "127.0.0.1"

    try:
        while True:
            raw = await websocket.receive_text()
            msg = json.loads(raw)
            msg["client_ip"] = client_ip
            resp = await asyncio.to_thread(tcp_bridge.request, msg)
            await websocket.send_text(json.dumps(resp))
    except WebSocketDisconnect:
        pass
    finally:
        async with ws_lock:
            ws_clients.pop(client_id, None)
        await asyncio.to_thread(
            tcp_bridge.request, {"type": "DISCONNECT_PARTICIPANT", "participant_id": client_id}
        )
