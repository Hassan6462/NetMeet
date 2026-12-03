import { useEffect, useState, type FormEvent } from 'react';
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  Moon,
  Plus,
  RefreshCw,
  Server,
  Sun,
  Video,
  XCircle,
} from 'lucide-react';
import { createMeeting, fetchHealth, fetchMeeting, listMeetings } from '../services/networkService';
import type { HealthResponse, MeetingSnapshot, MeetingSummary } from '../types/netmeet';

interface HomePageProps {
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  wsConnected: boolean;
  onEnterMeeting: (meeting: MeetingSnapshot, displayName: string) => void;
  onOpenNetworkDashboard: () => void;
}

export function HomePage({
  theme,
  onToggleTheme,
  wsConnected,
  onEnterMeeting,
  onOpenNetworkDashboard,
}: HomePageProps) {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [checkingHealth, setCheckingHealth] = useState(false);
  const [activeMeetings, setActiveMeetings] = useState<MeetingSummary[]>([]);

  const [createTitle, setCreateTitle] = useState('CN Lab Demonstration');
  const [hostName, setHostName] = useState('');
  const [creating, setCreating] = useState(false);

  const [joinMeetingId, setJoinMeetingId] = useState('');
  const [joinName, setJoinName] = useState('');
  const [joining, setJoining] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const loadServerState = async () => {
    setCheckingHealth(true);
    setHealthError(null);
    try {
      const [h, meetings] = await Promise.all([fetchHealth(), listMeetings()]);
      setHealth(h);
      setActiveMeetings(meetings);
    } catch (err) {
      setHealthError(err instanceof Error ? err.message : 'Unable to reach NetMeet server');
    } finally {
      setCheckingHealth(false);
    }
  };

  useEffect(() => {
    loadServerState();
  }, []);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const name = hostName.trim();
    if (!name) {
      setFormError('Enter your display name before creating a meeting.');
      return;
    }
    setCreating(true);
    try {
      const meeting = await createMeeting(createTitle.trim() || 'NetMeet Session', name);
      onEnterMeeting(meeting, name);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to create meeting');
    } finally {
      setCreating(false);
    }
  };

  const handleJoin = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const mid = joinMeetingId.trim().toUpperCase();
    const name = joinName.trim();
    if (!mid) {
      setFormError('Enter a Meeting ID (for example, NM-1234-ABCD).');
      return;
    }
    if (!name) {
      setFormError('Enter your display name before joining.');
      return;
    }
    setJoining(true);
    try {
      const meeting = await fetchMeeting(mid);
      onEnterMeeting(meeting, name);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Meeting ID not found');
    } finally {
      setJoining(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-10">
      {/* Utility Strip: Server Connection Status + Theme Switch */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-3 text-sm">
          {health && health.tcp_connected ? (
            <span className="inline-flex items-center gap-2 font-medium text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>TCP Socket Connected</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-2 font-medium text-rose-700 dark:text-rose-400">
              <XCircle className="w-4 h-4 shrink-0" />
              <span>{healthError ? 'Server Unreachable' : 'Checking Socket Server'}</span>
            </span>
          )}
          <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
            ·
          </span>
          <span className="text-xs font-mono text-slate-600 dark:text-slate-400">
            TCP :{health?.tcp_port ?? 9001} · UDP :{health?.udp_port ?? 9002}
            {health?.tcp_rtt_ms != null ? ` · ${health.tcp_rtt_ms} ms` : ''}
          </span>
          <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
            ·
          </span>
          <span className="text-xs text-slate-600 dark:text-slate-400">
            WebSocket: {wsConnected ? 'Connected' : 'Connecting'}
          </span>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={loadServerState}
            disabled={checkingHealth}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${checkingHealth ? 'animate-spin' : ''}`} />
            <span>Refresh Status</span>
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            aria-label="Toggle color theme"
          >
            {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            <span>{theme === 'dark' ? 'Light Mode' : 'Dark Mode'}</span>
          </button>
        </div>
      </div>

      {/* Hero + Meeting Actions Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        <div className="lg:col-span-5 flex flex-col justify-between space-y-6">
          <div className="space-y-4">
            <p className="text-xs font-medium text-blue-600 dark:text-blue-400 tracking-wide">
              Computer Networks Semester Project · CLO-5 & CLO-6
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white text-balance">
              Real-time voice, video, and socket telemetry built from first principles.
            </h1>
            <p className="text-base text-slate-600 dark:text-slate-400 leading-relaxed max-w-prose">
              NetMeet combines a Python <code className="font-mono text-xs px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800">AF_INET / SOCK_STREAM</code> TCP
              server for reliable room control, chat, and WebRTC signaling with a Python{' '}
              <code className="font-mono text-xs px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800">SOCK_DGRAM</code> UDP
              server for packet echo and latency testing, plus browser WebRTC media transport over STUN.
            </p>
          </div>

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={onOpenNetworkDashboard}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              <Activity className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span>Open Network Dashboard</span>
            </button>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Inspect live TCP/UDP sockets and run packet loss tests
            </span>
          </div>
        </div>

        <div className="lg:col-span-7 grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Create Meeting Card */}
          <form
            onSubmit={handleCreate}
            className="flex flex-col justify-between p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
          >
            <div className="space-y-4">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400">
                  <Plus className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                    Create Meeting
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Generates a unique room ID via TCP server
                  </p>
                </div>
              </div>

              <div className="space-y-3 pt-2">
                <div>
                  <label
                    htmlFor="create-title"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Meeting Title
                  </label>
                  <input
                    id="create-title"
                    type="text"
                    value={createTitle}
                    onChange={(e) => setCreateTitle(e.target.value)}
                    placeholder="e.g. Socket Lab Review"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label
                    htmlFor="host-name"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Your Name
                  </label>
                  <input
                    id="host-name"
                    type="text"
                    value={hostName}
                    onChange={(e) => setHostName(e.target.value)}
                    placeholder="e.g. Ayesha Khan"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={creating}
              className="mt-6 w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white transition-colors"
            >
              <Video className="w-4 h-4" />
              <span>{creating ? 'Creating Room...' : 'Create & Enter Room'}</span>
            </button>
          </form>

          {/* Join Meeting Card */}
          <form
            onSubmit={handleJoin}
            className="flex flex-col justify-between p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
          >
            <div className="space-y-4">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                  <ArrowRight className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                    Join Meeting
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Connect with an existing Meeting ID
                  </p>
                </div>
              </div>

              <div className="space-y-3 pt-2">
                <div>
                  <label
                    htmlFor="join-id"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Meeting ID
                  </label>
                  <input
                    id="join-id"
                    type="text"
                    value={joinMeetingId}
                    onChange={(e) => setJoinMeetingId(e.target.value)}
                    placeholder="NM-1234-ABCD"
                    className="w-full px-3 py-2 text-sm font-mono uppercase rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label
                    htmlFor="join-name"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Your Name
                  </label>
                  <input
                    id="join-name"
                    type="text"
                    value={joinName}
                    onChange={(e) => setJoinName(e.target.value)}
                    placeholder="e.g. Bilal Ahmed"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={joining}
              className="mt-6 w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-white disabled:opacity-50 transition-colors"
            >
              <span>{joining ? 'Joining...' : 'Join Meeting'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>

      {formError && (
        <div
          role="alert"
          className="px-4 py-3 rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-sm text-rose-800 dark:text-rose-200"
        >
          {formError}
        </div>
      )}

      {/* Active Meetings Table (Quick Join for Multi-Tab Demos) */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Active Meeting Rooms on Server
          </h2>
          <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
            {activeMeetings.length} {activeMeetings.length === 1 ? 'room' : 'rooms'} stored in SQLite
          </span>
        </div>

        {activeMeetings.length === 0 ? (
          <div className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm text-slate-500 dark:text-slate-400">
            No meetings created yet. Use Create Meeting above to generate a Meeting ID, then open a second browser tab or device to test multi-user WebRTC and TCP chat.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="py-3 px-4 font-medium">Meeting ID</th>
                  <th className="py-3 px-4 font-medium">Title</th>
                  <th className="py-3 px-4 font-medium">Host</th>
                  <th className="py-3 px-4 font-medium text-right">Participants</th>
                  <th className="py-3 px-4 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {activeMeetings.map((m) => (
                  <tr key={m.meeting_id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <td className="py-3 px-4 font-mono text-xs font-medium text-slate-900 dark:text-slate-100">
                      {m.meeting_id}
                    </td>
                    <td className="py-3 px-4 text-slate-800 dark:text-slate-200">{m.title}</td>
                    <td className="py-3 px-4 text-slate-600 dark:text-slate-400">{m.host_name}</td>
                    <td className="py-3 px-4 font-mono text-right text-slate-700 dark:text-slate-300">
                      {m.participant_count}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => setJoinMeetingId(m.meeting_id)}
                        className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
                      >
                        Fill ID to Join
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Protocol Architecture Summary */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-2">
        <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
            <Server className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span>TCP Socket Server</span>
          </div>
          <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
            socket.AF_INET · socket.SOCK_STREAM
          </p>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            Handles reliable connection-oriented tasks: room creation, participant presence, persistent text chat, and WebRTC SDP/ICE signaling.
          </p>
        </div>

        <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
            <Activity className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span>UDP Socket Server</span>
          </div>
          <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
            socket.AF_INET · socket.SOCK_DGRAM
          </p>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            Demonstrates connectionless datagrams via <code className="font-mono text-xs">recvfrom()</code> and{' '}
            <code className="font-mono text-xs">sendto()</code>, measuring real round-trip latency, packet sizes, and packet loss.
          </p>
        </div>

        <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
            <Video className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span>WebRTC & STUN Media</span>
          </div>
          <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
            RTCPeerConnection · STUN NAT Traversal
          </p>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            Streams real browser camera and microphone audio peer-to-peer over UDP/SRTP after exchanging SDP offers and ICE candidates via TCP.
          </p>
        </div>
      </section>
    </div>
  );
}
