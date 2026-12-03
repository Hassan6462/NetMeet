import { useEffect, useMemo, useState } from 'react';
import { DocsAndViva } from './components/DocsAndViva';
import { HomePage } from './components/HomePage';
import { MeetingRoom } from './components/MeetingRoom';
import { NetworkDashboard } from './components/NetworkDashboard';
import { TopNav } from './components/TopNav';
import { NetMeetSocketClient, getOrCreateClientId } from './services/networkService';
import type { AppView, MeetingSnapshot } from './types/netmeet';

export default function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem('netmeet_theme');
    return saved === 'dark' ? 'dark' : 'light';
  });

  const [activeView, setActiveView] = useState<AppView>('home');
  const [activeMeeting, setActiveMeeting] = useState<MeetingSnapshot | null>(null);
  const [displayName, setDisplayName] = useState('Student');
  const [wsConnected, setWsConnected] = useState(false);

  const clientId = useMemo(() => getOrCreateClientId(), []);
  const socketClient = useMemo(() => new NetMeetSocketClient(clientId), [clientId]);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    localStorage.setItem('netmeet_theme', theme);
  }, [theme]);

  useEffect(() => {
    socketClient.connect();
    const unsub = socketClient.onStatus((connected) => setWsConnected(connected));
    return () => {
      unsub();
      socketClient.disconnect();
    };
  }, [socketClient]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  const handleEnterMeeting = (meeting: MeetingSnapshot, name: string) => {
    setDisplayName(name);
    setActiveMeeting(meeting);
    setActiveView('room');
  };

  const handleLeaveMeeting = () => {
    setActiveMeeting(null);
    setActiveView('home');
  };

  const handlePrimaryHeaderAction = () => {
    if (activeMeeting) {
      setActiveView('room');
    } else {
      setActiveView('home');
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <TopNav
        activeView={activeView}
        onNavigate={setActiveView}
        inMeeting={Boolean(activeMeeting)}
        onPrimaryAction={handlePrimaryHeaderAction}
      />

      <main className="flex-1">
        {activeView === 'home' && (
          <HomePage
            theme={theme}
            onToggleTheme={toggleTheme}
            wsConnected={wsConnected}
            onEnterMeeting={handleEnterMeeting}
            onOpenNetworkDashboard={() => setActiveView('network')}
          />
        )}

        {activeView === 'room' && (
          <MeetingRoom
            meeting={activeMeeting}
            displayName={displayName}
            clientId={clientId}
            socketClient={socketClient}
            wsConnected={wsConnected}
            theme={theme}
            onToggleTheme={toggleTheme}
            onJoinFromPlaceholder={handleEnterMeeting}
            onLeave={handleLeaveMeeting}
          />
        )}

        {activeView === 'network' && (
          <NetworkDashboard
            theme={theme}
            onToggleTheme={toggleTheme}
            wsConnected={wsConnected}
          />
        )}

        {activeView === 'docs' && (
          <DocsAndViva theme={theme} onToggleTheme={toggleTheme} />
        )}
      </main>

      <footer className="border-t border-slate-200 dark:border-slate-800 py-5 px-4 sm:px-6 text-xs text-slate-500 dark:text-slate-400">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <span>NetMeet · Computer Networks Socket & WebRTC Communication Project</span>
          <span className="font-mono">TCP SOCK_STREAM · UDP SOCK_DGRAM · WebRTC STUN</span>
        </div>
      </footer>
    </div>
  );
}
