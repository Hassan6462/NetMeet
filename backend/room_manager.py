"""
NetMeet Room & State Manager (room_manager.py)
----------------------------------------------
Manages active meeting rooms, connected participants, chat messages,
and SQLite persistence using Python's built-in sqlite3 module.

This module acts as the server-side source of truth for:
- Meeting creation and validation
- Participant join/leave tracking
- Persistent chat message storage
"""

import os
import secrets
import sqlite3
import string
import threading
import time
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional


def generate_meeting_id() -> str:
    """Generate a clean, readable 8-character meeting code like 'NM-4829A'."""
    alphabet = string.ascii_uppercase + string.digits
    part1 = "".join(secrets.choice(string.digits) for _ in range(4))
    part2 = "".join(secrets.choice(alphabet) for _ in range(4))
    return f"NM-{part1}-{part2}"


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class RoomManager:
    """Thread-safe meeting room, participant, and chat manager backed by SQLite."""

    def __init__(self, db_path: Optional[str] = None) -> None:
        default_path = os.path.join(os.path.dirname(__file__), "netmeet.db")
        self.db_path = db_path or os.environ.get("NETMEET_DB_PATH", default_path)
        self._lock = threading.RLock()
        self._rooms: Dict[str, Dict[str, Any]] = {}
        self._init_db()

    def _get_conn(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.db_path, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        return conn

    def _init_db(self) -> None:
        with self._lock:
            conn = self._get_conn()
            try:
                conn.execute(
                    """
                    CREATE TABLE IF NOT EXISTS meetings (
                        meeting_id TEXT PRIMARY KEY,
                        title TEXT NOT NULL,
                        host_name TEXT NOT NULL,
                        created_at TEXT NOT NULL
                    )
                    """
                )
                conn.execute(
                    """
                    CREATE TABLE IF NOT EXISTS messages (
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        meeting_id TEXT NOT NULL,
                        sender_id TEXT NOT NULL,
                        sender_name TEXT NOT NULL,
                        content TEXT NOT NULL,
                        timestamp TEXT NOT NULL
                    )
                    """
                )
                conn.commit()
                # Load persisted meetings into in-memory active registry
                rows = conn.execute(
                    "SELECT meeting_id, title, host_name, created_at FROM meetings"
                ).fetchall()
                for row in rows:
                    self._rooms[row["meeting_id"]] = {
                        "meeting_id": row["meeting_id"],
                        "title": row["title"],
                        "host_name": row["host_name"],
                        "created_at": row["created_at"],
                        "participants": {},
                    }
            finally:
                conn.close()

    def create_meeting(self, title: str, host_name: str, meeting_id: Optional[str] = None) -> Dict[str, Any]:
        with self._lock:
            clean_title = (title or "NetMeet Session").strip()[:80]
            clean_host = (host_name or "Host").strip()[:40]
            mid = (meeting_id or generate_meeting_id()).strip().upper()
            while mid in self._rooms and meeting_id is None:
                mid = generate_meeting_id()

            created_at = utc_now_iso()
            if mid not in self._rooms:
                conn = self._get_conn()
                try:
                    conn.execute(
                        "INSERT OR IGNORE INTO meetings (meeting_id, title, host_name, created_at) VALUES (?, ?, ?, ?)",
                        (mid, clean_title, clean_host, created_at),
                    )
                    conn.commit()
                finally:
                    conn.close()

                self._rooms[mid] = {
                    "meeting_id": mid,
                    "title": clean_title,
                    "host_name": clean_host,
                    "created_at": created_at,
                    "participants": {},
                }
            return self.get_meeting_snapshot(mid)  # type: ignore[return-value]

    def get_meeting_snapshot(self, meeting_id: str) -> Optional[Dict[str, Any]]:
        mid = meeting_id.strip().upper()
        with self._lock:
            room = self._rooms.get(mid)
            if not room:
                return None
            return {
                "meeting_id": room["meeting_id"],
                "title": room["title"],
                "host_name": room["host_name"],
                "created_at": room["created_at"],
                "participants": list(room["participants"].values()),
                "messages": self.get_messages(mid),
            }

    def list_meetings(self) -> List[Dict[str, Any]]:
        with self._lock:
            result = []
            for room in self._rooms.values():
                result.append(
                    {
                        "meeting_id": room["meeting_id"],
                        "title": room["title"],
                        "host_name": room["host_name"],
                        "created_at": room["created_at"],
                        "participant_count": len(room["participants"]),
                    }
                )
            return result

    def join_meeting(
        self,
        meeting_id: str,
        participant_id: str,
        name: str,
        client_ip: str = "127.0.0.1",
        mic_enabled: bool = True,
        cam_enabled: bool = True,
    ) -> Optional[Dict[str, Any]]:
        mid = meeting_id.strip().upper()
        with self._lock:
            room = self._rooms.get(mid)
            if not room:
                return None
            participant = {
                "id": participant_id,
                "name": (name or "Guest").strip()[:40],
                "client_ip": client_ip,
                "mic_enabled": bool(mic_enabled),
                "cam_enabled": bool(cam_enabled),
                "joined_at": utc_now_iso(),
            }
            room["participants"][participant_id] = participant
            return self.get_meeting_snapshot(mid)

    def update_media_state(
        self, meeting_id: str, participant_id: str, mic_enabled: bool, cam_enabled: bool
    ) -> Optional[Dict[str, Any]]:
        mid = meeting_id.strip().upper()
        with self._lock:
            room = self._rooms.get(mid)
            if not room or participant_id not in room["participants"]:
                return None
            room["participants"][participant_id]["mic_enabled"] = bool(mic_enabled)
            room["participants"][participant_id]["cam_enabled"] = bool(cam_enabled)
            return dict(room["participants"][participant_id])

    def leave_meeting(self, meeting_id: str, participant_id: str) -> Optional[Dict[str, Any]]:
        mid = meeting_id.strip().upper()
        with self._lock:
            room = self._rooms.get(mid)
            if not room:
                return None
            removed = room["participants"].pop(participant_id, None)
            return removed

    def remove_participant_everywhere(self, participant_id: str) -> List[str]:
        """Remove a disconnected participant from any rooms they joined."""
        affected_rooms: List[str] = []
        with self._lock:
            for mid, room in self._rooms.items():
                if participant_id in room["participants"]:
                    room["participants"].pop(participant_id, None)
                    affected_rooms.append(mid)
        return affected_rooms

    def add_message(
        self, meeting_id: str, sender_id: str, sender_name: str, content: str
    ) -> Optional[Dict[str, Any]]:
        mid = meeting_id.strip().upper()
        clean_content = (content or "").strip()
        if not clean_content:
            return None
        clean_content = clean_content[:1000]
        timestamp = utc_now_iso()

        with self._lock:
            if mid not in self._rooms:
                return None
            conn = self._get_conn()
            try:
                cur = conn.execute(
                    "INSERT INTO messages (meeting_id, sender_id, sender_name, content, timestamp) VALUES (?, ?, ?, ?, ?)",
                    (mid, sender_id, sender_name[:40], clean_content, timestamp),
                )
                conn.commit()
                msg_id = cur.lastrowid
            finally:
                conn.close()

            return {
                "id": msg_id,
                "meeting_id": mid,
                "sender_id": sender_id,
                "sender_name": sender_name[:40],
                "content": clean_content,
                "timestamp": timestamp,
            }

    def get_messages(self, meeting_id: str, limit: int = 100) -> List[Dict[str, Any]]:
        mid = meeting_id.strip().upper()
        with self._lock:
            conn = self._get_conn()
            try:
                rows = conn.execute(
                    """
                    SELECT id, meeting_id, sender_id, sender_name, content, timestamp
                    FROM messages
                    WHERE meeting_id = ?
                    ORDER BY id DESC
                    LIMIT ?
                    """,
                    (mid, limit),
                ).fetchall()
                return [dict(r) for r in reversed(rows)]
            finally:
                conn.close()

    def total_active_participants(self) -> int:
        with self._lock:
            return sum(len(r["participants"]) for r in self._rooms.values())
