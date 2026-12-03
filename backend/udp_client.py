"""
NetMeet UDP Socket Test Client (udp_client.py)
----------------------------------------------
Demonstrates a real Python UDP client using:
    socket.AF_INET     -> IPv4
    socket.SOCK_DGRAM  -> UDP datagrams

Sends real UDP datagrams to udp_server.py, waits for echo replies using
recvfrom() with a socket timeout, and calculates:
- Per-packet round-trip time (RTT in milliseconds)
- Min / Avg / Max latency and jitter
- Packet loss percentage
- Bytes transmitted and received
"""

import argparse
import json
import os
import socket
import time
from typing import Any, Dict, List


def run_udp_test(
    host: str = "127.0.0.1",
    port: int = 9002,
    packet_count: int = 5,
    payload_size: int = 128,
    timeout: float = 1.5,
) -> Dict[str, Any]:
    """Send N real UDP datagrams and measure RTT, packet sizes, and packet loss."""
    packet_count = max(1, min(int(packet_count), 50))
    payload_size = max(32, min(int(payload_size), 4096))

    # Create an IPv4 UDP datagram socket
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    sock.settimeout(timeout)

    packets_log: List[Dict[str, Any]] = []
    rtts: List[float] = []
    total_bytes_sent = 0
    total_bytes_received = 0
    packets_lost = 0

    try:
        for seq in range(1, packet_count + 1):
            # Pad payload string so datagram approximates requested payload_size
            base_obj = {
                "type": "ECHO",
                "seq": seq,
                "client_sent_ts": time.time(),
                "payload": "",
            }
            overhead = len(json.dumps(base_obj).encode("utf-8"))
            pad_len = max(0, payload_size - overhead)
            base_obj["payload"] = "N" * pad_len

            datagram = json.dumps(base_obj).encode("utf-8")
            t_start = time.perf_counter()

            # sendto(): Transmit connectionless datagram to target (host, port)
            sent_bytes = sock.sendto(datagram, (host, port))
            total_bytes_sent += sent_bytes

            try:
                reply_data, server_addr = sock.recvfrom(65535)
                t_end = time.perf_counter()
                rtt_ms = round((t_end - t_start) * 1000.0, 3)
                recv_bytes = len(reply_data)
                total_bytes_received += recv_bytes
                rtts.append(rtt_ms)

                reply_json = json.loads(reply_data.decode("utf-8"))
                packets_log.append(
                    {
                        "seq": seq,
                        "status": "RECEIVED",
                        "rtt_ms": rtt_ms,
                        "bytes_sent": sent_bytes,
                        "bytes_received": recv_bytes,
                        "server_addr": f"{server_addr[0]}:{server_addr[1]}",
                        "server_packets_received": reply_json.get("server_packets_received"),
                    }
                )
            except socket.timeout:
                packets_lost += 1
                packets_log.append(
                    {
                        "seq": seq,
                        "status": "TIMEOUT",
                        "rtt_ms": None,
                        "bytes_sent": sent_bytes,
                        "bytes_received": 0,
                        "server_addr": f"{host}:{port}",
                    }
                )
    finally:
        sock.close()

    received_count = packet_count - packets_lost
    loss_pct = round((packets_lost / packet_count) * 100.0, 2)
    avg_rtt = round(sum(rtts) / len(rtts), 3) if rtts else None
    min_rtt = round(min(rtts), 3) if rtts else None
    max_rtt = round(max(rtts), 3) if rtts else None
    jitter_ms = (
        round(sum(abs(rtts[i] - rtts[i - 1]) for i in range(1, len(rtts))) / (len(rtts) - 1), 3)
        if len(rtts) > 1
        else 0.0 if len(rtts) == 1 else None
    )

    return {
        "ok": received_count > 0,
        "target_host": host,
        "target_port": port,
        "packets_sent": packet_count,
        "packets_received": received_count,
        "packets_lost": packets_lost,
        "packet_loss_percent": loss_pct,
        "total_bytes_sent": total_bytes_sent,
        "total_bytes_received": total_bytes_received,
        "min_rtt_ms": min_rtt,
        "avg_rtt_ms": avg_rtt,
        "max_rtt_ms": max_rtt,
        "jitter_ms": jitter_ms,
        "packets": packets_log,
        "timestamp": time.time(),
    }


def query_udp_server_stats(host: str = "127.0.0.1", port: int = 9002, timeout: float = 1.0) -> Dict[str, Any]:
    """Query live packet statistics directly from NetMeetUDPServer via UDP."""
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    sock.settimeout(timeout)
    try:
        sock.sendto(json.dumps({"type": "STATS"}).encode("utf-8"), (host, port))
        data, _ = sock.recvfrom(65535)
        return json.loads(data.decode("utf-8"))
    except Exception as exc:
        return {
            "type": "UDP_STATS",
            "status": "UNREACHABLE",
            "host": host,
            "port": port,
            "error": str(exc),
        }
    finally:
        sock.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="NetMeet UDP Test Client")
    parser.add_argument("--host", default=os.environ.get("UDP_HOST", "127.0.0.1"))
    parser.add_argument("--port", type=int, default=int(os.environ.get("UDP_PORT", "9002")))
    parser.add_argument("--count", type=int, default=5)
    parser.add_argument("--size", type=int, default=128)
    parser.add_argument("--stats", action="store_true", help="Query live UDP server stats")
    args = parser.parse_args()

    if args.stats:
        print(json.dumps(query_udp_server_stats(args.host, args.port)))
    else:
        print(json.dumps(run_udp_test(args.host, args.port, args.count, args.size)))
