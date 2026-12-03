import { useState } from 'react';
import { BookOpen, Layers, Moon, Network, ShieldCheck, Sun } from 'lucide-react';

interface DocsAndVivaProps {
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
}

const VIVA_QUESTIONS = [
  {
    q: 'Why does NetMeet use both TCP and UDP instead of only one transport protocol?',
    a: 'TCP (SOCK_STREAM) guarantees reliable, ordered delivery, which is essential for room management, chat messages, and WebRTC SDP/ICE signaling. UDP (SOCK_DGRAM) has no handshake or retransmission delay, making it ideal for real-time audio/video transport (WebRTC) and low-latency packet echo experiments.',
  },
  {
    q: 'Can browser JavaScript open raw UDP sockets directly? How does NetMeet handle UDP?',
    a: 'No. For security reasons, browser sandboxes cannot open arbitrary raw UDP or TCP sockets. Browser live audio/video uses WebRTC (which runs over UDP/SRTP internally via ICE/STUN), while our Python backend (udp_server.py and udp_client.py) implements real raw UDP sockets using socket.AF_INET and socket.SOCK_DGRAM.',
  },
  {
    q: 'What is the difference between socket.SOCK_STREAM and socket.SOCK_DGRAM?',
    a: 'SOCK_STREAM creates a connection-oriented TCP socket requiring listen(), accept(), and connect(), and treats data as a continuous byte stream (requiring newline framing). SOCK_DGRAM creates a connectionless UDP socket that sends and receives discrete datagrams via sendto() and recvfrom().',
  },
  {
    q: 'Why do we need STUN (and optionally TURN) for WebRTC across the Internet?',
    a: 'Most student laptops sit behind home or university NAT routers with private IPv4 addresses (e.g., 192.168.x.x). A STUN server tells the browser its public IP and mapped port so two peers can attempt a direct peer-to-peer connection. If symmetric NAT or strict campus firewalls block direct traffic, a TURN relay server forwards the media.',
  },
  {
    q: 'How does the TCP server handle multiple connected clients at the same time?',
    a: 'NetMeetTCPServer calls accept() in a loop and spawns a dedicated Python daemon thread per client socket, protected by threading.RLock around shared room state and SQLite writes.',
  },
  {
    q: 'Why is HTTPS required when deploying NetMeet on a public server?',
    a: 'Modern browsers block navigator.mediaDevices.getUserMedia() (camera and microphone access) on insecure HTTP origins, except on localhost. Putting Nginx with Let’s Encrypt TLS (HTTPS) in front of NetMeet satisfies browser security rules.',
  },
];

export function DocsAndViva({ theme, onToggleTheme }: DocsAndVivaProps) {
  const [section, setSection] = useState<'architecture' | 'protocols' | 'viva'>('architecture');

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Architecture & Viva Defense Guide
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            CLO-5 (Socket Programming) & CLO-6 (Physical Network Architecture) study reference. Full markdown guides live in <code className="font-mono text-xs">docs/</code>.
          </p>
        </div>

        <button
          type="button"
          onClick={onToggleTheme}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300"
        >
          {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
          <span>{theme === 'dark' ? 'Light Mode' : 'Dark Mode'}</span>
        </button>
      </div>

      {/* Segmented Section Tabs */}
      <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
        <button
          type="button"
          onClick={() => setSection('architecture')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors ${
            section === 'architecture'
              ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          <Network className="w-3.5 h-3.5" />
          <span>System & Physical Topology</span>
        </button>
        <button
          type="button"
          onClick={() => setSection('protocols')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors ${
            section === 'protocols'
              ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          <span>TCP vs UDP vs WebRTC</span>
        </button>
        <button
          type="button"
          onClick={() => setSection('viva')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors ${
            section === 'viva'
              ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          <BookOpen className="w-3.5 h-3.5" />
          <span>Viva Q&A ({VIVA_QUESTIONS.length})</span>
        </button>
      </div>

      {section === 'architecture' && (
        <div className="space-y-6">
          <div className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
              Physical & Logical Network Architecture
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-3xl">
              Client browsers connect over HTTPS/WebSocket (Port 3000 in dev, Port 443 via Nginx in production). The backend bridges signaling and chat over a real TCP socket (<code className="font-mono text-xs">9001</code>) and executes packet echo tests over a real UDP socket (<code className="font-mono text-xs">9002</code>). Live camera and microphone streams flow peer-to-peer via WebRTC after STUN NAT discovery.
            </p>

            {/* Clean SVG Topology Diagram */}
            <div className="overflow-x-auto py-2">
              <svg
                viewBox="0 0 880 280"
                className="w-full min-w-[680px] h-auto text-slate-900 dark:text-slate-100"
                role="img"
                aria-label="NetMeet Physical and Socket Architecture Diagram"
              >
                <rect x="20" y="30" width="190" height="80" rx="10" fill="none" stroke="currentColor" strokeOpacity="0.25" strokeWidth="1.5" />
                <text x="115" y="64" textAnchor="middle" fill="currentColor" fontSize="13" fontWeight="600">Client A Browser</text>
                <text x="115" y="84" textAnchor="middle" fill="currentColor" opacity="0.65" fontSize="11">WebRTC + WebSocket</text>

                <rect x="20" y="170" width="190" height="80" rx="10" fill="none" stroke="currentColor" strokeOpacity="0.25" strokeWidth="1.5" />
                <text x="115" y="204" textAnchor="middle" fill="currentColor" fontSize="13" fontWeight="600">Client B Browser</text>
                <text x="115" y="224" textAnchor="middle" fill="currentColor" opacity="0.65" fontSize="11">WebRTC + WebSocket</text>

                <rect x="340" y="95" width="210" height="90" rx="10" fill="none" stroke="#2563eb" strokeWidth="1.8" />
                <text x="445" y="128" textAnchor="middle" fill="currentColor" fontSize="13" fontWeight="600">NetMeet Web & WS Bridge</text>
                <text x="445" y="148" textAnchor="middle" fill="currentColor" opacity="0.7" fontSize="11">HTTP / WS (:3000 / :8000)</text>
                <text x="445" y="166" textAnchor="middle" fill="#2563eb" fontSize="11">TCP Bridge + UDP Trigger</text>

                <rect x="650" y="30" width="210" height="85" rx="10" fill="none" stroke="currentColor" strokeOpacity="0.25" strokeWidth="1.5" />
                <text x="755" y="64" textAnchor="middle" fill="currentColor" fontSize="13" fontWeight="600">Python TCP Server (:9001)</text>
                <text x="755" y="84" textAnchor="middle" fill="currentColor" opacity="0.65" fontSize="11">AF_INET · SOCK_STREAM + SQLite</text>

                <rect x="650" y="165" width="210" height="85" rx="10" fill="none" stroke="currentColor" strokeOpacity="0.25" strokeWidth="1.5" />
                <text x="755" y="199" textAnchor="middle" fill="currentColor" fontSize="13" fontWeight="600">Python UDP Server (:9002)</text>
                <text x="755" y="219" textAnchor="middle" fill="currentColor" opacity="0.65" fontSize="11">AF_INET · SOCK_DGRAM Echo</text>

                <line x1="210" y1="70" x2="340" y2="125" stroke="currentColor" strokeOpacity="0.45" strokeWidth="1.5" />
                <line x1="210" y1="210" x2="340" y2="155" stroke="currentColor" strokeOpacity="0.45" strokeWidth="1.5" />
                <line x1="550" y1="120" x2="650" y2="72" stroke="#2563eb" strokeWidth="1.5" />
                <line x1="550" y1="160" x2="650" y2="208" stroke="#2563eb" strokeWidth="1.5" strokeDasharray="5 4" />
                <line x1="115" y1="110" x2="115" y2="170" stroke="#16a34a" strokeWidth="2" strokeDasharray="4 3" />
                <text x="124" y="144" fill="#16a34a" fontSize="11" fontWeight="600">WebRTC P2P (STUN)</text>
              </svg>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                1. Localhost Mode
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Both tabs connect to <code className="font-mono">127.0.0.1</code>. Browser allows camera/mic without HTTPS, and Python TCP/UDP sockets communicate over loopback.
              </p>
            </div>
            <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                2. University LAN Mode
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Server binds to <code className="font-mono">0.0.0.0</code> on Laptop A (e.g. <code className="font-mono">192.168.1.25</code>). Laptop B joins on the same Wi-Fi/router switch.
              </p>
            </div>
            <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                3. Public Internet VPS Mode
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Hosted on a Linux VPS with Nginx HTTPS (443), UFW firewall opening TCP 9001 & UDP 9002, Google STUN, and optional Coturn TURN relay.
              </p>
            </div>
          </div>
        </div>
      )}

      {section === 'protocols' && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
              <tr>
                <th className="py-3.5 px-4 font-medium">Dimension</th>
                <th className="py-3.5 px-4 font-medium">TCP Server (`tcp_server.py`)</th>
                <th className="py-3.5 px-4 font-medium">UDP Server (`udp_server.py`)</th>
                <th className="py-3.5 px-4 font-medium">WebRTC Media (`webrtcService.ts`)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-slate-700 dark:text-slate-300">
              <tr>
                <td className="py-3 px-4 font-medium text-slate-900 dark:text-white">Socket Type</td>
                <td className="py-3 px-4 font-mono text-xs">AF_INET, SOCK_STREAM</td>
                <td className="py-3 px-4 font-mono text-xs">AF_INET, SOCK_DGRAM</td>
                <td className="py-3 px-4 font-mono text-xs">RTCPeerConnection (UDP/SRTP)</td>
              </tr>
              <tr>
                <td className="py-3 px-4 font-medium text-slate-900 dark:text-white">Role in NetMeet</td>
                <td className="py-3 px-4">Room state, chat messages, SDP/ICE signaling</td>
                <td className="py-3 px-4">Echo testing, packet counts, RTT & loss lab</td>
                <td className="py-3 px-4">Live camera video & microphone audio</td>
              </tr>
              <tr>
                <td className="py-3 px-4 font-medium text-slate-900 dark:text-white">Connection Setup</td>
                <td className="py-3 px-4">3-way handshake (`connect()` / `accept()`)</td>
                <td className="py-3 px-4">Connectionless (`sendto()` / `recvfrom()`)</td>
                <td className="py-3 px-4">SDP Offer/Answer + STUN ICE candidates</td>
              </tr>
              <tr>
                <td className="py-3 px-4 font-medium text-slate-900 dark:text-white">Reliability</td>
                <td className="py-3 px-4">Guaranteed ordered byte stream</td>
                <td className="py-3 px-4">Best-effort datagrams (drops possible)</td>
                <td className="py-3 px-4">Low-latency; tolerates minor frame loss</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}

      {section === 'viva' && (
        <div className="space-y-4">
          {VIVA_QUESTIONS.map((item, idx) => (
            <div
              key={idx}
              className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2"
            >
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400 mt-1 shrink-0" />
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  {idx + 1}. {item.q}
                </h3>
              </div>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed pl-6">
                {item.a}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
