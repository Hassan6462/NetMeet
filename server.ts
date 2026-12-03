import { execFile, spawn, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import dgram from 'node:dgram';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import dotenv from 'dotenv';
import express, { type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import { WebSocket, WebSocketServer } from 'ws';

dotenv.config();

const execFileAsync = promisify(execFile);

const PORT = Number(process.env.PORT || 3000);
const NETMEET_HOST = process.env.NETMEET_HOST || '0.0.0.0';
const TCP_HOST = process.env.TCP_HOST || '127.0.0.1';
const TCP_PORT = Number(process.env.TCP_PORT || 9001);
const UDP_HOST = process.env.UDP_HOST || '127.0.0.1';
const UDP_PORT = Number(process.env.UDP_PORT || 9002);

interface PendingRequest {
  resolve: (value: Record<string, unknown>) => void;
  reject: (reason?: unknown) => void;
  timer: NodeJS.Timeout;
}

class NodeToPythonTCPBridge {
  private socket: net.Socket | null = null;
  private buffer = '';
  private pending = new Map<string, PendingRequest>();
  private eventHandler: ((event: Record<string, unknown>) => void) | null = null;
  private connecting: Promise<void> | null = null;
  public connected = false;
  public lastError: string | null = null;

  public onEvent(handler: (event: Record<string, unknown>) => void): void {
    this.eventHandler = handler;
  }

  public async connect(): Promise<void> {
    if (this.connected && this.socket) return;
    if (this.connecting) return this.connecting;

    this.connecting = new Promise<void>((resolve, reject) => {
      const sock = new net.Socket();
      let settled = false;

      sock.connect(TCP_PORT, TCP_HOST, () => {
        this.socket = sock;
        this.connected = true;
        this.lastError = null;
        settled = true;
        resolve();
      });

      sock.on('data', (chunk) => {
        this.buffer += chunk.toString('utf8');
        while (this.buffer.includes('\n')) {
          const idx = this.buffer.indexOf('\n');
          const line = this.buffer.slice(0, idx).trim();
          this.buffer = this.buffer.slice(idx + 1);
          if (!line) continue;

          try {
            const data = JSON.parse(line) as Record<string, unknown>;
            const reqId = typeof data.request_id === 'string' ? data.request_id : null;
            if (reqId && this.pending.has(reqId)) {
              const entry = this.pending.get(reqId)!;
              clearTimeout(entry.timer);
              this.pending.delete(reqId);
              entry.resolve(data);
            } else if (this.eventHandler) {
              this.eventHandler(data);
            }
          } catch (err) {
            this.lastError = err instanceof Error ? err.message : 'Invalid JSON from TCP server';
          }
        }
      });

      sock.on('error', (err) => {
        this.lastError = err.message;
        this.connected = false;
        if (!settled) {
          settled = true;
          reject(err);
        }
      });

      sock.on('close', () => {
        this.connected = false;
        this.socket = null;
        for (const [reqId, entry] of this.pending.entries()) {
          clearTimeout(entry.timer);
          entry.reject(new Error('TCP connection closed'));
          this.pending.delete(reqId);
        }
      });
    }).finally(() => {
      this.connecting = null;
    });

    return this.connecting;
  }

  public async request(payload: Record<string, unknown>, timeoutMs = 5000): Promise<Record<string, unknown>> {
    if (!this.connected || !this.socket) {
      await this.connect();
    }
    const reqId = crypto.randomUUID();
    const packet = { ...payload, request_id: reqId };
    const line = `${JSON.stringify(packet)}\n`;

    return new Promise<Record<string, unknown>>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(reqId);
        reject(new Error(`TCP request timed out after ${timeoutMs}ms`));
      }, timeoutMs);

      this.pending.set(reqId, { resolve, reject, timer });

      if (!this.socket || !this.connected) {
        clearTimeout(timer);
        this.pending.delete(reqId);
        reject(new Error('TCP socket not connected'));
        return;
      }

      this.socket.write(line, 'utf8', (err) => {
        if (err) {
          clearTimeout(timer);
          this.pending.delete(reqId);
          reject(err);
        }
      });
    });
  }

  public close(): void {
    if (this.socket) {
      this.socket.destroy();
      this.socket = null;
    }
    this.connected = false;
  }
}

function getServerLocalIp(): string {
  const override = process.env.NETMEET_PUBLIC_IP?.trim();
  if (override) return override;
  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    const entries = interfaces[name] || [];
    for (const entry of entries) {
      if (entry.family === 'IPv4' && !entry.internal) {
        return entry.address;
      }
    }
  }
  return '127.0.0.1';
}

function extractClientIp(req: http.IncomingMessage): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  const addr = req.socket.remoteAddress || '127.0.0.1';
  return addr.startsWith('::ffff:') ? addr.slice(7) : addr;
}

async function queryUdpStatsDirect(): Promise<Record<string, unknown>> {
  return new Promise((resolve) => {
    const sock = dgram.createSocket('udp4');
    const timer = setTimeout(() => {
      sock.close();
      resolve({
        type: 'UDP_STATS',
        status: 'UNREACHABLE',
        host: UDP_HOST,
        port: UDP_PORT,
        error: 'UDP stats query timed out',
      });
    }, 1000);

    sock.on('message', (msg) => {
      clearTimeout(timer);
      sock.close();
      try {
        resolve(JSON.parse(msg.toString('utf8')) as Record<string, unknown>);
      } catch {
        resolve({ type: 'UDP_STATS', status: 'ERROR', error: 'Malformed UDP stats JSON' });
      }
    });

    sock.on('error', (err) => {
      clearTimeout(timer);
      sock.close();
      resolve({ type: 'UDP_STATS', status: 'ERROR', error: err.message });
    });

    const payload = Buffer.from(JSON.stringify({ type: 'STATS' }), 'utf8');
    sock.send(payload, UDP_PORT, UDP_HOST);
  });
}

async function waitForTcpBridge(bridge: NodeToPythonTCPBridge, maxAttempts = 20): Promise<void> {
  for (let i = 0; i < maxAttempts; i++) {
    try {
      await bridge.connect();
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 150));
    }
  }
  throw new Error(`Could not connect to Python TCP server at ${TCP_HOST}:${TCP_PORT}`);
}

async function startServer(): Promise<void> {
  const backendDir = path.resolve(process.cwd(), 'backend');
  const pythonEnv = {
    ...process.env,
    NETMEET_HOST,
    TCP_HOST,
    TCP_PORT: String(TCP_PORT),
    UDP_HOST,
    UDP_PORT: String(UDP_PORT),
    PYTHONUNBUFFERED: '1',
  };

  const tcpProc: ChildProcess = spawn('python3', [path.join(backendDir, 'tcp_server.py')], {
    env: pythonEnv,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const udpProc: ChildProcess = spawn('python3', [path.join(backendDir, 'udp_server.py')], {
    env: pythonEnv,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  tcpProc.stdout?.on('data', (d) => process.stdout.write(`[Python TCP] ${d}`));
  tcpProc.stderr?.on('data', (d) => process.stderr.write(`[Python TCP ERR] ${d}`));
  udpProc.stdout?.on('data', (d) => process.stdout.write(`[Python UDP] ${d}`));
  udpProc.stderr?.on('data', (d) => process.stderr.write(`[Python UDP ERR] ${d}`));

  const tcpBridge = new NodeToPythonTCPBridge();
  await waitForTcpBridge(tcpBridge);

  const app = express();
  app.use(express.json());
  app.use((_req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    next();
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  const wsClients = new Map<string, { ws: WebSocket; ip: string; rooms: Set<string> }>();

  tcpBridge.onEvent((event) => {
    const serialized = JSON.stringify(event);
    const targetId = typeof event.target_id === 'string' ? event.target_id : null;
    const meetingId = typeof event.meeting_id === 'string' ? event.meeting_id.toUpperCase() : null;

    if (targetId) {
      const target = wsClients.get(targetId);
      if (target && target.ws.readyState === WebSocket.OPEN) {
        target.ws.send(serialized);
      }
      return;
    }

    for (const client of wsClients.values()) {
      if (client.ws.readyState !== WebSocket.OPEN) continue;
      if (meetingId && !client.rooms.has(meetingId)) continue;
      client.ws.send(serialized);
    }
  });

  server.on('upgrade', (request, socket, head) => {
    const url = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
    if (!url.pathname.startsWith('/ws')) {
      socket.destroy();
      return;
    }

    wss.handleUpgrade(request, socket, head, (ws) => {
      const pathParts = url.pathname.split('/').filter(Boolean);
      const clientId = pathParts[1] || url.searchParams.get('clientId') || crypto.randomUUID();
      const clientIp = extractClientIp(request);
      const record = { ws, ip: clientIp, rooms: new Set<string>() };
      wsClients.set(clientId, record);

      ws.send(
        JSON.stringify({
          type: 'WS_CONNECTED',
          client_id: clientId,
          client_ip: clientIp,
          tcp_connected: tcpBridge.connected,
        }),
      );

      ws.on('message', async (raw) => {
        try {
          const msg = JSON.parse(raw.toString('utf8')) as Record<string, unknown>;
          msg.client_ip = clientIp;

          if (msg.type === 'JOIN_MEETING' && typeof msg.meeting_id === 'string') {
            record.rooms.add(msg.meeting_id.trim().toUpperCase());
          } else if (msg.type === 'LEAVE_MEETING' && typeof msg.meeting_id === 'string') {
            record.rooms.delete(msg.meeting_id.trim().toUpperCase());
          }

          const resp = await tcpBridge.request(msg);
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify(resp));
          }
        } catch (err) {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(
              JSON.stringify({
                type: 'ERROR',
                message: err instanceof Error ? err.message : 'TCP bridge request failed',
              }),
            );
          }
        }
      });

      ws.on('close', () => {
        wsClients.delete(clientId);
        tcpBridge
          .request({ type: 'DISCONNECT_PARTICIPANT', participant_id: clientId })
          .catch(() => {});
      });
    });
  });

  app.get('/api/health', async (_req: Request, res: Response) => {
    try {
      const { stdout } = await execFileAsync('python3', [
        path.join(backendDir, 'tcp_bridge.py'),
        '--host',
        TCP_HOST,
        '--port',
        String(TCP_PORT),
      ]);
      const ping = JSON.parse(stdout) as Record<string, unknown>;
      res.json({
        status: 'ok',
        backend: 'python-sockets+node-bridge',
        tcp_connected: Boolean(ping.ok),
        tcp_port: TCP_PORT,
        udp_port: UDP_PORT,
        tcp_rtt_ms: ping.rtt_ms ?? null,
      });
    } catch (err) {
      res.status(503).json({
        status: 'degraded',
        tcp_connected: false,
        error: err instanceof Error ? err.message : 'Health check failed',
      });
    }
  });

  app.post('/api/meetings', async (req: Request, res: Response) => {
    try {
      const title = typeof req.body?.title === 'string' ? req.body.title : 'NetMeet Session';
      const hostName = typeof req.body?.host_name === 'string' ? req.body.host_name : 'Host';
      const resp = await tcpBridge.request({
        type: 'CREATE_MEETING',
        title,
        host_name: hostName,
      });
      if (resp.type === 'ERROR') {
        res.status(400).json(resp);
        return;
      }
      res.json(resp);
    } catch (err) {
      res.status(500).json({ type: 'ERROR', message: err instanceof Error ? err.message : 'Failed to create meeting' });
    }
  });

  app.get('/api/meetings', async (_req: Request, res: Response) => {
    try {
      const resp = await tcpBridge.request({ type: 'LIST_MEETINGS' });
      res.json(resp);
    } catch (err) {
      res.status(500).json({ type: 'ERROR', message: err instanceof Error ? err.message : 'Failed to list meetings' });
    }
  });

  app.get('/api/meetings/:meetingId', async (req: Request, res: Response) => {
    try {
      const resp = await tcpBridge.request({
        type: 'GET_MEETING',
        meeting_id: req.params.meetingId,
      });
      if (resp.type === 'ERROR') {
        res.status(404).json(resp);
        return;
      }
      res.json(resp);
    } catch (err) {
      res.status(500).json({ type: 'ERROR', message: err instanceof Error ? err.message : 'Failed to get meeting' });
    }
  });

  app.get('/api/network/stats', async (req: Request, res: Response) => {
    try {
      const [tcpStats, udpStats, tcpPingOut] = await Promise.all([
        tcpBridge.request({ type: 'GET_STATS' }).catch((err) => ({
          type: 'STATS',
          status: 'ERROR',
          error: err instanceof Error ? err.message : 'TCP unavailable',
        })),
        queryUdpStatsDirect(),
        execFileAsync('python3', [
          path.join(backendDir, 'tcp_bridge.py'),
          '--host',
          TCP_HOST,
          '--port',
          String(TCP_PORT),
        ])
          .then(({ stdout }) => JSON.parse(stdout) as Record<string, unknown>)
          .catch(() => ({ ok: false, rtt_ms: null })),
      ]);

      res.json({
        server_ip: getServerLocalIp(),
        client_ip: extractClientIp(req),
        tcp: tcpStats,
        udp: udpStats,
        tcp_latency_ms: tcpPingOut.rtt_ms ?? null,
        ws_clients: wsClients.size,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to fetch network stats' });
    }
  });

  app.post('/api/network/udp-test', async (req: Request, res: Response) => {
    const count = Math.max(1, Math.min(Number(req.body?.packet_count || 5), 30));
    const size = Math.max(32, Math.min(Number(req.body?.payload_size || 128), 4096));
    try {
      const { stdout } = await execFileAsync('python3', [
        path.join(backendDir, 'udp_client.py'),
        '--host',
        UDP_HOST,
        '--port',
        String(UDP_PORT),
        '--count',
        String(count),
        '--size',
        String(size),
      ]);
      res.json(JSON.parse(stdout));
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'UDP test execution failed',
      });
    }
  });

  app.post('/api/network/tcp-test', async (_req: Request, res: Response) => {
    try {
      const { stdout } = await execFileAsync('python3', [
        path.join(backendDir, 'tcp_bridge.py'),
        '--host',
        TCP_HOST,
        '--port',
        String(TCP_PORT),
      ]);
      res.json(JSON.parse(stdout));
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'TCP test execution failed',
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const cleanup = () => {
    tcpBridge.close();
    tcpProc.kill('SIGTERM');
    udpProc.kill('SIGTERM');
    server.close(() => process.exit(0));
  };

  process.on('SIGINT', cleanup);
  process.on('SIGTERM', cleanup);

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[NetMeet] Server listening on http://0.0.0.0:${PORT} (TCP:${TCP_PORT}, UDP:${UDP_PORT})`);
  });
}

startServer().catch((err) => {
  console.error('[NetMeet] Fatal startup error:', err);
  process.exit(1);
});
