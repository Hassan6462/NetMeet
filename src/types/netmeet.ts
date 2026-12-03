export type AppView = 'home' | 'room' | 'network' | 'docs';

export interface Participant {
  id: string;
  name: string;
  client_ip: string;
  mic_enabled: boolean;
  cam_enabled: boolean;
  joined_at: string;
}

export interface ChatMessage {
  id?: number;
  meeting_id: string;
  sender_id: string;
  sender_name: string;
  content: string;
  timestamp: string;
}

export interface MeetingSnapshot {
  meeting_id: string;
  title: string;
  host_name: string;
  created_at: string;
  participants: Participant[];
  messages: ChatMessage[];
}

export interface MeetingSummary {
  meeting_id: string;
  title: string;
  host_name: string;
  created_at: string;
  participant_count: number;
}

export interface HealthResponse {
  status: string;
  backend: string;
  tcp_connected: boolean;
  tcp_port: number;
  udp_port: number;
  tcp_rtt_ms: number | null;
}

export interface TCPStats {
  type: string;
  status: string;
  host?: string;
  port?: number;
  connected_tcp_clients?: number;
  total_tcp_connections?: number;
  active_participants?: number;
  active_meetings?: number;
  messages_received?: number;
  messages_sent?: number;
  bytes_received?: number;
  bytes_sent?: number;
  connection_errors?: number;
  uptime_seconds?: number;
  error?: string;
}

export interface UDPStats {
  type: string;
  status: string;
  host?: string;
  port?: number;
  packets_received?: number;
  packets_sent?: number;
  bytes_received?: number;
  bytes_sent?: number;
  invalid_packets?: number;
  last_packet_size?: number;
  last_client?: string | null;
  uptime_seconds?: number;
  error?: string;
}

export interface NetworkStatsResponse {
  server_ip: string;
  client_ip: string;
  tcp: TCPStats;
  udp: UDPStats;
  tcp_latency_ms: number | null;
  ws_clients: number;
}

export interface UDPPacketLogEntry {
  seq: number;
  status: 'RECEIVED' | 'TIMEOUT';
  rtt_ms: number | null;
  bytes_sent: number;
  bytes_received: number;
  server_addr: string;
  server_packets_received?: number;
}

export interface UDPTestResult {
  ok: boolean;
  target_host: string;
  target_port: number;
  packets_sent: number;
  packets_received: number;
  packets_lost: number;
  packet_loss_percent: number;
  total_bytes_sent: number;
  total_bytes_received: number;
  min_rtt_ms: number | null;
  avg_rtt_ms: number | null;
  max_rtt_ms: number | null;
  jitter_ms: number | null;
  packets: UDPPacketLogEntry[];
  timestamp: number;
  error?: string;
}

export interface TCPTestResult {
  ok: boolean;
  host: string;
  port: number;
  rtt_ms?: number;
  bytes_sent?: number;
  bytes_received?: number;
  response?: Record<string, unknown>;
  error?: string;
}

export interface PeerConnectionStatus {
  peerId: string;
  iceConnectionState: RTCIceConnectionState;
  connectionState: RTCPeerConnectionState;
  signalingState: RTCSignalingState;
}
