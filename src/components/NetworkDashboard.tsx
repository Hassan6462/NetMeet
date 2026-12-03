import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Moon,
  Play,
  RefreshCw,
  Server,
  Sun,
  Terminal,
  XCircle,
} from 'lucide-react';
import {
  fetchNetworkStats,
  runTcpTest,
  runUdpTest,
} from '../services/networkService';
import type {
  NetworkStatsResponse,
  TCPTestResult,
  UDPTestResult,
} from '../types/netmeet';

interface NetworkDashboardProps {
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  wsConnected: boolean;
}

export function NetworkDashboard({
  theme,
  onToggleTheme,
  wsConnected,
}: NetworkDashboardProps) {
  const [stats, setStats] = useState<NetworkStatsResponse | null>(null);
  const [loadingStats, setLoadingStats] = useState(true);
  const [statsError, setStatsError] = useState<string | null>(null);

  const [packetCount, setPacketCount] = useState(5);
  const [payloadSize, setPayloadSize] = useState(128);
  const [runningUdp, setRunningUdp] = useState(false);
  const [udpResult, setUdpResult] = useState<UDPTestResult | null>(null);
  const [udpError, setUdpError] = useState<string | null>(null);

  const [runningTcp, setRunningTcp] = useState(false);
  const [tcpResult, setTcpResult] = useState<TCPTestResult | null>(null);

  const loadStats = useCallback(async () => {
    setLoadingStats(true);
    setStatsError(null);
    try {
      const data = await fetchNetworkStats();
      setStats(data);
    } catch (err) {
      setStatsError(err instanceof Error ? err.message : 'Unable to fetch socket metrics');
    } finally {
      setLoadingStats(false);
    }
  }, []);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  const handleRunUdpTest = async () => {
    setRunningUdp(true);
    setUdpError(null);
    try {
      const result = await runUdpTest(packetCount, payloadSize);
      setUdpResult(result);
      await loadStats();
    } catch (err) {
      setUdpError(err instanceof Error ? err.message : 'UDP test failed');
    } finally {
      setRunningUdp(false);
    }
  };

  const handleRunTcpTest = async () => {
    setRunningTcp(true);
    try {
      const result = await runTcpTest();
      setTcpResult(result);
      await loadStats();
    } finally {
      setRunningTcp(false);
    }
  };

  const tcpOk = stats?.tcp?.status === 'CONNECTED';
  const udpOk = stats?.udp?.status === 'LISTENING';

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Network Information Dashboard
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Live telemetry queried directly from Python TCP (<code className="font-mono text-xs">SOCK_STREAM</code>) and UDP (<code className="font-mono text-xs">SOCK_DGRAM</code>) servers.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={loadStats}
            disabled={loadingStats}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingStats ? 'animate-spin' : ''}`} />
            <span>Refresh Telemetry</span>
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300"
          >
            {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            <span>{theme === 'dark' ? 'Light Mode' : 'Dark Mode'}</span>
          </button>
        </div>
      </div>

      {statsError && (
        <div
          role="alert"
          className="px-4 py-3 rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-sm text-rose-800 dark:text-rose-200"
        >
          {statsError}
        </div>
      )}

      {/* Primary Network Endpoints & Socket Metrics */}
      <section className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <p className="text-xs text-slate-500 dark:text-slate-400">Server IP Address</p>
          <p className="mt-1 font-mono text-lg font-semibold text-slate-900 dark:text-white">
            {stats?.server_ip ?? '—'}
          </p>
          <p className="mt-1 text-xs font-mono text-slate-500 dark:text-slate-400">
            TCP :{stats?.tcp?.port ?? '—'} · UDP :{stats?.udp?.port ?? '—'}
          </p>
        </div>

        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <p className="text-xs text-slate-500 dark:text-slate-400">Your Client IP</p>
          <p className="mt-1 font-mono text-lg font-semibold text-slate-900 dark:text-white truncate">
            {stats?.client_ip ?? '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            WebSocket: {wsConnected ? 'Open' : 'Disconnected'}
          </p>
        </div>

        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <p className="text-xs text-slate-500 dark:text-slate-400">Connected Clients</p>
          <p className="mt-1 font-mono text-lg font-semibold text-slate-900 dark:text-white">
            {stats ? `${stats.ws_clients} WS / ${stats.tcp?.connected_tcp_clients ?? 0} TCP` : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Active room peers: {stats?.tcp?.active_participants ?? 0}
          </p>
        </div>

        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <p className="text-xs text-slate-500 dark:text-slate-400">Measured TCP RTT</p>
          <p className="mt-1 font-mono text-lg font-semibold text-slate-900 dark:text-white">
            {stats?.tcp_latency_ms != null ? `${stats.tcp_latency_ms} ms` : 'Unavailable'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Real Python SOCK_STREAM ping
          </p>
        </div>
      </section>

      {/* Detailed TCP vs UDP Socket Counters Table */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* TCP Socket Details */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Server className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                TCP Socket Server (SOCK_STREAM)
              </h2>
            </div>
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                tcpOk ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'
              }`}
            >
              {tcpOk ? <CheckCircle2 className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
              <span>{stats?.tcp?.status ?? 'LOADING'}</span>
            </span>
          </div>

          <dl className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
            <div className="px-5 py-3 flex justify-between">
              <dt className="text-slate-500 dark:text-slate-400">Bind Host & Port</dt>
              <dd className="font-mono text-slate-900 dark:text-slate-100">
                {stats?.tcp?.host ?? '0.0.0.0'}:{stats?.tcp?.port ?? '—'}
              </dd>
            </div>
            <div className="px-5 py-3 flex justify-between">
              <dt className="text-slate-500 dark:text-slate-400">Messages Received / Sent</dt>
              <dd className="font-mono text-slate-900 dark:text-slate-100">
                {stats?.tcp?.messages_received ?? 0} rx / {stats?.tcp?.messages_sent ?? 0} tx
              </dd>
            </div>
            <div className="px-5 py-3 flex justify-between">
              <dt className="text-slate-500 dark:text-slate-400">Bytes Received / Sent</dt>
              <dd className="font-mono text-slate-900 dark:text-slate-100">
                {stats?.tcp?.bytes_received ?? 0} B / {stats?.tcp?.bytes_sent ?? 0} B
              </dd>
            </div>
            <div className="px-5 py-3 flex justify-between">
              <dt className="text-slate-500 dark:text-slate-400">Total TCP Connections</dt>
              <dd className="font-mono text-slate-900 dark:text-slate-100">
                {stats?.tcp?.total_tcp_connections ?? 0}
              </dd>
            </div>
            <div className="px-5 py-3 flex justify-between">
              <dt className="text-slate-500 dark:text-slate-400">Connection Errors</dt>
              <dd className="font-mono text-slate-900 dark:text-slate-100">
                {stats?.tcp?.connection_errors ?? 0}
              </dd>
            </div>
          </dl>
        </div>

        {/* UDP Socket Details */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                UDP Socket Server (SOCK_DGRAM)
              </h2>
            </div>
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                udpOk ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'
              }`}
            >
              {udpOk ? <CheckCircle2 className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
              <span>{stats?.udp?.status ?? 'LOADING'}</span>
            </span>
          </div>

          <dl className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
            <div className="px-5 py-3 flex justify-between">
              <dt className="text-slate-500 dark:text-slate-400">Bind Host & Port</dt>
              <dd className="font-mono text-slate-900 dark:text-slate-100">
                {stats?.udp?.host ?? '0.0.0.0'}:{stats?.udp?.port ?? '—'}
              </dd>
            </div>
            <div className="px-5 py-3 flex justify-between">
              <dt className="text-slate-500 dark:text-slate-400">Datagrams Received / Sent</dt>
              <dd className="font-mono text-slate-900 dark:text-slate-100">
                {stats?.udp?.packets_received ?? 0} rx / {stats?.udp?.packets_sent ?? 0} tx
              </dd>
            </div>
            <div className="px-5 py-3 flex justify-between">
              <dt className="text-slate-500 dark:text-slate-400">Bytes Received / Sent</dt>
              <dd className="font-mono text-slate-900 dark:text-slate-100">
                {stats?.udp?.bytes_received ?? 0} B / {stats?.udp?.bytes_sent ?? 0} B
              </dd>
            </div>
            <div className="px-5 py-3 flex justify-between">
              <dt className="text-slate-500 dark:text-slate-400">Last Packet Size / Client</dt>
              <dd className="font-mono text-slate-900 dark:text-slate-100">
                {stats?.udp?.last_packet_size ?? 0} B · {stats?.udp?.last_client ?? 'None'}
              </dd>
            </div>
            <div className="px-5 py-3 flex justify-between">
              <dt className="text-slate-500 dark:text-slate-400">Malformed / Invalid Packets</dt>
              <dd className="font-mono text-slate-900 dark:text-slate-100">
                {stats?.udp?.invalid_packets ?? 0}
              </dd>
            </div>
          </dl>
        </div>
      </section>

      {/* Interactive UDP Packet Test Lab */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
              UDP Packet Transmission & Latency Test
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Executes <code className="font-mono text-xs">backend/udp_client.py</code> using a real{' '}
              <code className="font-mono text-xs">AF_INET / SOCK_DGRAM</code> socket against{' '}
              <code className="font-mono text-xs">udp_server.py</code>.
            </p>
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Packets
              </label>
              <select
                value={packetCount}
                onChange={(e) => setPacketCount(Number(e.target.value))}
                className="px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                <option value={5}>5</option>
                <option value={10}>10</option>
                <option value={20}>20</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Size (Bytes)
              </label>
              <select
                value={payloadSize}
                onChange={(e) => setPayloadSize(Number(e.target.value))}
                className="px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                <option value={64}>64 B</option>
                <option value={128}>128 B</option>
                <option value={512}>512 B</option>
                <option value={1024}>1024 B</option>
              </select>
            </div>

            <button
              type="button"
              onClick={handleRunUdpTest}
              disabled={runningUdp}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white transition-colors whitespace-nowrap"
            >
              <Play className="w-4 h-4" />
              <span>{runningUdp ? 'Sending Datagrams...' : 'Run UDP Test'}</span>
            </button>
          </div>
        </div>

        {udpError && (
          <div className="p-3 rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-800 dark:text-rose-200">
            {udpError}
          </div>
        )}

        {udpResult && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-sm border-y border-slate-200 dark:border-slate-800 py-4">
              <div>
                <span className="text-xs text-slate-500 dark:text-slate-400 block">Sent / Received</span>
                <span className="font-mono font-semibold text-slate-900 dark:text-white">
                  {udpResult.packets_sent} / {udpResult.packets_received}
                </span>
              </div>
              <div>
                <span className="text-xs text-slate-500 dark:text-slate-400 block">Packet Loss</span>
                <span className="font-mono font-semibold text-slate-900 dark:text-white">
                  {udpResult.packet_loss_percent}%
                </span>
              </div>
              <div>
                <span className="text-xs text-slate-500 dark:text-slate-400 block">Avg RTT</span>
                <span className="font-mono font-semibold text-slate-900 dark:text-white">
                  {udpResult.avg_rtt_ms != null ? `${udpResult.avg_rtt_ms} ms` : '—'}
                </span>
              </div>
              <div>
                <span className="text-xs text-slate-500 dark:text-slate-400 block">Min / Max RTT</span>
                <span className="font-mono font-semibold text-slate-900 dark:text-white">
                  {udpResult.min_rtt_ms ?? '—'} / {udpResult.max_rtt_ms ?? '—'} ms
                </span>
              </div>
              <div>
                <span className="text-xs text-slate-500 dark:text-slate-400 block">Jitter</span>
                <span className="font-mono font-semibold text-slate-900 dark:text-white">
                  {udpResult.jitter_ms != null ? `${udpResult.jitter_ms} ms` : '—'}
                </span>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="py-2 px-3 font-medium">Seq #</th>
                    <th className="py-2 px-3 font-medium">Status</th>
                    <th className="py-2 px-3 font-medium">Target Socket</th>
                    <th className="py-2 px-3 font-medium text-right">Bytes Sent</th>
                    <th className="py-2 px-3 font-medium text-right">Bytes Recv</th>
                    <th className="py-2 px-3 font-medium text-right">RTT (ms)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono">
                  {udpResult.packets.map((pkt) => (
                    <tr key={pkt.seq}>
                      <td className="py-2 px-3 text-slate-900 dark:text-slate-100">{pkt.seq}</td>
                      <td
                        className={`py-2 px-3 font-medium ${
                          pkt.status === 'RECEIVED'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-rose-700 dark:text-rose-400'
                        }`}
                      >
                        {pkt.status}
                      </td>
                      <td className="py-2 px-3 text-slate-600 dark:text-slate-400">{pkt.server_addr}</td>
                      <td className="py-2 px-3 text-right text-slate-700 dark:text-slate-300">
                        {pkt.bytes_sent} B
                      </td>
                      <td className="py-2 px-3 text-right text-slate-700 dark:text-slate-300">
                        {pkt.bytes_received} B
                      </td>
                      <td className="py-2 px-3 text-right text-slate-900 dark:text-white">
                        {pkt.rtt_ms != null ? `${pkt.rtt_ms} ms` : 'Timeout'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* Interactive TCP Socket Diagnostic */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
              TCP Socket Echo Diagnostic
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Opens a new Python <code className="font-mono text-xs">SOCK_STREAM</code> client connection, performs a 3-way handshake, sends <code className="font-mono text-xs">PING</code>, and verifies <code className="font-mono text-xs">PONG</code>.
            </p>
          </div>
          <button
            type="button"
            onClick={handleRunTcpTest}
            disabled={runningTcp}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-white disabled:opacity-50 transition-colors"
          >
            <Terminal className="w-4 h-4" />
            <span>{runningTcp ? 'Pinging TCP Server...' : 'Run TCP Socket Ping'}</span>
          </button>
        </div>

        {tcpResult && (
          <pre className="p-4 rounded-lg bg-slate-950 text-slate-100 text-xs font-mono overflow-x-auto border border-slate-800">
            {JSON.stringify(tcpResult, null, 2)}
          </pre>
        )}
      </section>
    </div>
  );
}
