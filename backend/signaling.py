"""
NetMeet WebRTC Signaling Helper (signaling.py)
----------------------------------------------
Validates and formats WebRTC signaling messages (SDP offers, SDP answers,
and ICE candidates) so they can be reliably exchanged over our TCP server.

Why TCP for signaling?
WebRTC media (audio/video) uses UDP/SRTP for low-latency streaming,
but the initial session handshake (SDP + ICE) must be reliable and ordered,
making TCP an ideal transport for signaling.
"""

from typing import Any, Dict, Optional, Tuple

ALLOWED_SIGNAL_TYPES = {"WEBRTC_OFFER", "WEBRTC_ANSWER", "WEBRTC_ICE"}


def validate_signal_packet(packet: Dict[str, Any]) -> Tuple[bool, Optional[str]]:
    """Validate an incoming WebRTC signaling packet before routing."""
    msg_type = packet.get("type")
    if msg_type not in ALLOWED_SIGNAL_TYPES:
        return False, f"Unsupported signaling message type: {msg_type}"

    meeting_id = str(packet.get("meeting_id", "")).strip()
    from_id = str(packet.get("from_id", "")).strip()
    target_id = str(packet.get("target_id", "")).strip()

    if not meeting_id or not from_id or not target_id:
        return False, "Missing meeting_id, from_id, or target_id in signaling packet"

    if msg_type in ("WEBRTC_OFFER", "WEBRTC_ANSWER") and "sdp" not in packet:
        return False, f"Missing SDP payload for {msg_type}"

    if msg_type == "WEBRTC_ICE" and "candidate" not in packet:
        return False, "Missing ICE candidate payload for WEBRTC_ICE"

    return True, None


def build_routed_signal(packet: Dict[str, Any]) -> Dict[str, Any]:
    """Normalize a signaling message for targeted delivery to a peer."""
    msg_type = packet["type"]
    routed: Dict[str, Any] = {
        "type": msg_type,
        "meeting_id": str(packet["meeting_id"]).strip().upper(),
        "from_id": str(packet["from_id"]).strip(),
        "target_id": str(packet["target_id"]).strip(),
    }
    if "sdp" in packet:
        routed["sdp"] = packet["sdp"]
    if "candidate" in packet:
        routed["candidate"] = packet["candidate"]
    return routed
