import type {
  HealthResponse,
  MeetingSnapshot,
  MeetingSummary,
  NetworkStatsResponse,
  TCPTestResult,
  UDPTestResult,
} from '../types/netmeet';

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') || '';

export function getOrCreateClientId(): string {
  const key = 'netmeet_client_id';
  let id = sessionStorage.getItem(key);
  if (!id) {
    id = `peer-${crypto.randomUUID().slice(0, 8)}`;
    sessionStorage.setItem(key, id);
  }
  return id;
}

export async function fetchHealth(): Promise<HealthResponse> {
  const res = await fetch(`${API_BASE}/api/health`);
  if (!res.ok) {
    throw new Error(`Health check failed (${res.status})`);
  }
  return (await res.json()) as HealthResponse;
}

export async function createMeeting(title: string, hostName: string): Promise<MeetingSnapshot> {
  const res = await fetch(`${API_BASE}/api/meetings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title, host_name: hostName }),
  });
  const data = await res.json();
  if (!res.ok || data.type === 'ERROR') {
    throw new Error(data.message || data.detail || 'Failed to create meeting');
  }
  return data.meeting as MeetingSnapshot;
}

export async function listMeetings(): Promise<MeetingSummary[]> {
  const res = await fetch(`${API_BASE}/api/meetings`);
  if (!res.ok) throw new Error('Failed to fetch meetings');
  const data = await res.json();
  return (data.meetings || []) as MeetingSummary[];
}

export async function fetchMeeting(meetingId: string): Promise<MeetingSnapshot> {
  const res = await fetch(`${API_BASE}/api/meetings/${encodeURIComponent(meetingId.trim())}`);
  const data = await res.json();
  if (!res.ok || data.type === 'ERROR') {
    throw new Error(data.message || data.detail || 'Meeting not found');
  }
  return data.meeting as MeetingSnapshot;
}

export async function fetchNetworkStats(): Promise<NetworkStatsResponse> {
  const res = await fetch(`${API_BASE}/api/network/stats`);
  if (!res.ok) {
    throw new Error('Failed to retrieve live network statistics');
  }
  return (await res.json()) as NetworkStatsResponse;
}

export async function runUdpTest(packetCount: number, payloadSize: number): Promise<UDPTestResult> {
  const res = await fetch(`${API_BASE}/api/network/udp-test`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ packet_count: packetCount, payload_size: payloadSize }),
  });
  return (await res.json()) as UDPTestResult;
}

export async function runTcpTest(): Promise<TCPTestResult> {
  const res = await fetch(`${API_BASE}/api/network/tcp-test`, {
    method: 'POST',
  });
  return (await res.json()) as TCPTestResult;
}

export type SocketEventListener = (event: Record<string, unknown>) => void;

export class NetMeetSocketClient {
  private ws: WebSocket | null = null;
  private listeners = new Set<SocketEventListener>();
  private statusListeners = new Set<(connected: boolean) => void>();
  private reconnectTimer: number | null = null;
  private manualClose = false;
  public connected = false;
  public readonly clientId: string;

  constructor(clientId: string) {
    this.clientId = clientId;
  }

  private getWsUrl(): string {
    if (API_BASE) {
      const wsBase = API_BASE.replace(/^http/i, 'ws');
      return `${wsBase}/ws/${encodeURIComponent(this.clientId)}`;
    }
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${protocol}//${window.location.host}/ws/${encodeURIComponent(this.clientId)}`;
  }

  public connect(): void {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    this.manualClose = false;
    const ws = new WebSocket(this.getWsUrl());
    this.ws = ws;

    ws.onopen = () => {
      this.connected = true;
      this.statusListeners.forEach((fn) => fn(true));
    };

    ws.onmessage = (evt) => {
      try {
        const parsed = JSON.parse(evt.data as string) as Record<string, unknown>;
        this.listeners.forEach((fn) => fn(parsed));
      } catch {
        // Ignore malformed frame
      }
    };

    ws.onclose = () => {
      this.connected = false;
      this.statusListeners.forEach((fn) => fn(false));
      if (!this.manualClose) {
        this.reconnectTimer = window.setTimeout(() => this.connect(), 2000);
      }
    };

    ws.onerror = () => {
      ws.close();
    };
  }

  public disconnect(): void {
    this.manualClose = true;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.connected = false;
  }

  public send(payload: Record<string, unknown>): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return false;
    }
    this.ws.send(JSON.stringify(payload));
    return true;
  }

  public onEvent(listener: SocketEventListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  public onStatus(listener: (connected: boolean) => void): () => void {
    this.statusListeners.add(listener);
    listener(this.connected);
    return () => this.statusListeners.delete(listener);
  }
}
