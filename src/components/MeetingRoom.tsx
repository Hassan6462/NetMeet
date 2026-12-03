import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  MessageSquare,
  Mic,
  MicOff,
  Moon,
  PhoneOff,
  RefreshCw,
  Send,
  Sun,
  Users,
  Video,
  VideoOff,
} from 'lucide-react';
import { NetMeetSocketClient, fetchMeeting } from '../services/networkService';
import { WebRTCManager, formatMediaError } from '../services/webrtcService';
import type {
  ChatMessage,
  MeetingSnapshot,
  Participant,
  PeerConnectionStatus,
} from '../types/netmeet';

interface MeetingRoomProps {
  meeting: MeetingSnapshot | null;
  displayName: string;
  clientId: string;
  socketClient: NetMeetSocketClient;
  wsConnected: boolean;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onJoinFromPlaceholder: (meeting: MeetingSnapshot, displayName: string) => void;
  onLeave: () => void;
}

function VideoTile({
  stream,
  muted,
  mirrored,
  name,
  subtitle,
  micEnabled,
  camEnabled,
  iceState,
}: {
  stream: MediaStream | null;
  muted: boolean;
  mirrored?: boolean;
  name: string;
  subtitle: string;
  micEnabled: boolean;
  camEnabled: boolean;
  iceState?: string;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (stream && el.srcObject !== stream) {
      el.srcObject = stream;
    } else if (!stream) {
      el.srcObject = null;
    }
  }, [stream]);

  const hasLiveVideo = Boolean(stream && camEnabled && stream.getVideoTracks().some((t) => t.enabled));
  const initials = name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('') || 'U';

  return (
    <div className="relative aspect-video rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-900 flex items-center justify-center">
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted={muted}
        className={`w-full h-full object-cover ${mirrored ? '-scale-x-100' : ''} ${
          hasLiveVideo ? 'block' : 'hidden'
        }`}
      />

      {!hasLiveVideo && (
        <div className="flex flex-col items-center justify-center gap-2 text-slate-300">
          <div className="w-16 h-16 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center font-display text-xl font-semibold text-white">
            {initials}
          </div>
          <span className="text-xs text-slate-400">
            {camEnabled ? 'Waiting for video stream' : 'Camera turned off'}
          </span>
        </div>
      )}

      {/* Measured scrim overlay for readable text regardless of video luminance */}
      <div className="absolute inset-x-0 bottom-0 px-3.5 py-2.5 bg-gradient-to-t from-black/85 via-black/45 to-transparent flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-medium text-white truncate">{name}</p>
          <p className="text-xs text-slate-300 font-mono truncate">
            {subtitle}
            {iceState ? ` · ICE ${iceState}` : ''}
          </p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0 text-white">
          <span
            className={`p-1.5 rounded-md ${micEnabled ? 'bg-slate-900/70' : 'bg-rose-600/90'}`}
            title={micEnabled ? 'Microphone active' : 'Microphone muted'}
          >
            {micEnabled ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
          </span>
          <span
            className={`p-1.5 rounded-md ${camEnabled ? 'bg-slate-900/70' : 'bg-rose-600/90'}`}
            title={camEnabled ? 'Camera active' : 'Camera off'}
          >
            {camEnabled ? <Video className="w-3.5 h-3.5" /> : <VideoOff className="w-3.5 h-3.5" />}
          </span>
        </div>
      </div>
    </div>
  );
}

export function MeetingRoom({
  meeting,
  displayName,
  clientId,
  socketClient,
  wsConnected,
  theme,
  onToggleTheme,
  onJoinFromPlaceholder,
  onLeave,
}: MeetingRoomProps) {
  const [quickId, setQuickId] = useState('');
  const [quickName, setQuickName] = useState('');
  const [quickErr, setQuickErr] = useState<string | null>(null);

  const [participants, setParticipants] = useState<Participant[]>(meeting?.participants || []);
  const [messages, setMessages] = useState<ChatMessage[]>(meeting?.messages || []);
  const [chatInput, setChatInput] = useState('');
  const [sidebarTab, setSidebarTab] = useState<'chat' | 'participants'>('chat');

  const [micEnabled, setMicEnabled] = useState(true);
  const [camEnabled, setCamEnabled] = useState(true);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [peerStatuses, setPeerStatuses] = useState<Record<string, PeerConnectionStatus>>({});
  const [copiedId, setCopiedId] = useState(false);

  const webrtcRef = useRef<WebRTCManager | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const chatBottomRef = useRef<HTMLDivElement | null>(null);

  const acquireLocalMedia = async () => {
    setMediaError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setMediaError(formatMediaError(new Error('Insecure context')));
      setCamEnabled(false);
      setMicEnabled(false);
      return null;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      localStreamRef.current = stream;
      setLocalStream(stream);
      setMicEnabled(true);
      setCamEnabled(true);
      webrtcRef.current?.setLocalStream(stream);
      return stream;
    } catch (err) {
      setMediaError(formatMediaError(err));
      setCamEnabled(false);
      setMicEnabled(false);
      return null;
    }
  };

  useEffect(() => {
    if (!meeting) return;

    let cancelled = false;
    const manager = new WebRTCManager({
      localId: clientId,
      meetingId: meeting.meeting_id,
      sendSignal: (payload) => socketClient.send(payload),
      onRemoteStream: (peerId, stream) => {
        setRemoteStreams((prev) => ({ ...prev, [peerId]: stream }));
      },
      onRemoteRemoved: (peerId) => {
        setRemoteStreams((prev) => {
          const next = { ...prev };
          delete next[peerId];
          return next;
        });
        setPeerStatuses((prev) => {
          const next = { ...prev };
          delete next[peerId];
          return next;
        });
      },
      onPeerStateChange: (status) => {
        setPeerStatuses((prev) => ({ ...prev, [status.peerId]: status }));
      },
    });
    webrtcRef.current = manager;

    const sendJoin = () => {
      socketClient.send({
        type: 'JOIN_MEETING',
        meeting_id: meeting.meeting_id,
        participant_id: clientId,
        name: displayName,
        mic_enabled: true,
        cam_enabled: true,
      });
    };

    const unsubscribeEvents = socketClient.onEvent((evt) => {
      const type = evt.type as string;
      const evtMeetingId = (evt.meeting_id as string | undefined)?.toUpperCase();

      if (type === 'JOINED_MEETING') {
        const snap = evt.meeting as MeetingSnapshot;
        if (snap && snap.meeting_id === meeting.meeting_id) {
          setParticipants(snap.participants || []);
          setMessages(snap.messages || []);
          for (const p of snap.participants || []) {
            if (p.id !== clientId) {
              manager.initiateCall(p.id).catch(() => {});
            }
          }
        }
      } else if (type === 'ROOM_EVENT' && evtMeetingId === meeting.meeting_id) {
        const list = (evt.participants as Participant[]) || [];
        setParticipants(list);
        const eventKind = evt.event as string;
        const pid = evt.participant_id as string | undefined;
        if (eventKind === 'PARTICIPANT_JOINED' && pid && pid !== clientId) {
          manager.initiateCall(pid).catch(() => {});
        } else if (eventKind === 'PARTICIPANT_LEFT' && pid) {
          manager.removePeer(pid);
        }
      } else if (type === 'CHAT_BROADCAST' && evtMeetingId === meeting.meeting_id) {
        const msg = evt.message as ChatMessage;
        if (msg) {
          setMessages((prev) => {
            if (msg.id && prev.some((m) => m.id === msg.id)) return prev;
            return [...prev, msg];
          });
        }
      } else if (
        (type === 'WEBRTC_OFFER' || type === 'WEBRTC_ANSWER' || type === 'WEBRTC_ICE') &&
        evtMeetingId === meeting.meeting_id &&
        evt.target_id === clientId
      ) {
        manager.handleSignal(evt).catch(() => {});
      }
    });

    const unsubscribeStatus = socketClient.onStatus((connected) => {
      if (connected && !cancelled) {
        sendJoin();
      }
    });

    acquireLocalMedia().finally(() => {
      if (!cancelled && socketClient.connected) {
        sendJoin();
      }
    });

    return () => {
      cancelled = true;
      unsubscribeEvents();
      unsubscribeStatus();
      socketClient.send({
        type: 'LEAVE_MEETING',
        meeting_id: meeting.meeting_id,
        participant_id: clientId,
      });
      manager.destroy();
      webrtcRef.current = null;
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((t) => t.stop());
        localStreamRef.current = null;
      }
      setLocalStream(null);
      setRemoteStreams({});
      setPeerStatuses({});
    };
  }, [meeting?.meeting_id, clientId, displayName]);

  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const toggleMic = () => {
    const next = !micEnabled;
    if (localStreamRef.current) {
      localStreamRef.current.getAudioTracks().forEach((t) => {
        t.enabled = next;
      });
    }
    setMicEnabled(next);
    if (meeting) {
      socketClient.send({
        type: 'MEDIA_STATE',
        meeting_id: meeting.meeting_id,
        participant_id: clientId,
        mic_enabled: next,
        cam_enabled: camEnabled,
      });
    }
  };

  const toggleCam = () => {
    const next = !camEnabled;
    if (localStreamRef.current) {
      localStreamRef.current.getVideoTracks().forEach((t) => {
        t.enabled = next;
      });
    }
    setCamEnabled(next);
    if (meeting) {
      socketClient.send({
        type: 'MEDIA_STATE',
        meeting_id: meeting.meeting_id,
        participant_id: clientId,
        mic_enabled: micEnabled,
        cam_enabled: next,
      });
    }
  };

  const handleSendChat = (e: FormEvent) => {
    e.preventDefault();
    const content = chatInput.trim();
    if (!content || !meeting) return;
    socketClient.send({
      type: 'CHAT_MESSAGE',
      meeting_id: meeting.meeting_id,
      sender_id: clientId,
      sender_name: displayName,
      content,
    });
    setChatInput('');
  };

  const handleCopyId = async () => {
    if (!meeting) return;
    try {
      await navigator.clipboard.writeText(meeting.meeting_id);
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 1800);
    } catch {
      // Clipboard blocked in some iframe contexts
    }
  };

  if (!meeting) {
    const handleQuickJoin = async (e: FormEvent) => {
      e.preventDefault();
      setQuickErr(null);
      if (!quickId.trim() || !quickName.trim()) {
        setQuickErr('Enter both a Meeting ID and your display name.');
        return;
      }
      try {
        const snap = await fetchMeeting(quickId.trim().toUpperCase());
        onJoinFromPlaceholder(snap, quickName.trim());
      } catch (err) {
        setQuickErr(err instanceof Error ? err.message : 'Meeting not found');
      }
    };

    return (
      <div className="max-w-xl mx-auto px-4 py-16">
        <form
          onSubmit={handleQuickJoin}
          className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4"
        >
          <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            Join an Active Meeting Room
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Enter a Meeting ID generated from the Overview page to start a WebRTC video call and TCP chat session.
          </p>
          {quickErr && (
            <div className="p-3 rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-800 dark:text-rose-200">
              {quickErr}
            </div>
          )}
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Meeting ID
            </label>
            <input
              type="text"
              value={quickId}
              onChange={(e) => setQuickId(e.target.value)}
              placeholder="NM-1234-ABCD"
              className="w-full px-3 py-2 text-sm font-mono uppercase rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Your Name
            </label>
            <input
              type="text"
              value={quickName}
              onChange={(e) => setQuickName(e.target.value)}
              placeholder="e.g. Sara Ali"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>
          <button
            type="submit"
            className="w-full py-2.5 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white"
          >
            Enter Meeting Room
          </button>
        </form>
      </div>
    );
  }

  const remoteParticipants = participants.filter((p) => p.id !== clientId);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5 space-y-4">
      {/* Room Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              {meeting.title}
            </h1>
            <button
              type="button"
              onClick={handleCopyId}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-mono font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
              title="Copy Meeting ID"
            >
              <span>{meeting.meeting_id}</span>
              {copiedId ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>Host: {meeting.host_name}</span>
            <span aria-hidden="true">·</span>
            <span>{participants.length} connected</span>
            <span aria-hidden="true">·</span>
            <span className={wsConnected ? 'text-emerald-700 dark:text-emerald-400 font-medium' : 'text-amber-600'}>
              Signaling: {wsConnected ? 'TCP + WebSocket Active' : 'Reconnecting'}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onToggleTheme}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300"
        >
          {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
          <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
        </button>
      </div>

      {/* Camera/Mic Permission Warning */}
      {mediaError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-sm text-amber-900 dark:text-amber-200"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{mediaError}</span>
          </div>
          <button
            type="button"
            onClick={acquireLocalMedia}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-amber-400 dark:border-amber-700 bg-white dark:bg-slate-900 text-amber-900 dark:text-amber-100 hover:bg-amber-100 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry Camera & Mic</span>
          </button>
        </div>
      )}

      {/* Main Workspace: Video Grid + Chat Sidebar */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-8 flex flex-col justify-between gap-4">
          <div
            className={`grid gap-4 ${
              remoteParticipants.length === 0
                ? 'grid-cols-1'
                : remoteParticipants.length === 1
                  ? 'grid-cols-1 sm:grid-cols-2'
                  : 'grid-cols-1 sm:grid-cols-2'
            }`}
          >
            <VideoTile
              stream={localStream}
              muted={true}
              mirrored={true}
              name={`${displayName} (You)`}
              subtitle={`Peer ${clientId}`}
              micEnabled={micEnabled}
              camEnabled={camEnabled}
            />

            {remoteParticipants.map((p) => {
              const status = peerStatuses[p.id];
              return (
                <VideoTile
                  key={p.id}
                  stream={remoteStreams[p.id] || null}
                  muted={false}
                  name={p.name}
                  subtitle={`${p.client_ip}`}
                  micEnabled={p.mic_enabled}
                  camEnabled={p.cam_enabled}
                  iceState={status?.iceConnectionState || 'negotiating'}
                />
              );
            })}
          </div>

          {remoteParticipants.length === 0 && (
            <div className="px-4 py-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs text-slate-600 dark:text-slate-400">
              Waiting for another participant. Share Meeting ID{' '}
              <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">{meeting.meeting_id}</span>{' '}
              or open a second browser tab to test live WebRTC calling and TCP chat.
            </div>
          )}

          {/* Bottom Meeting Controls */}
          <div className="flex flex-wrap items-center justify-center gap-3 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <button
              type="button"
              onClick={toggleMic}
              className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                micEnabled
                  ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 hover:bg-slate-200 dark:hover:bg-slate-700'
                  : 'bg-rose-600 text-white hover:bg-rose-700'
              }`}
            >
              {micEnabled ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
              <span>{micEnabled ? 'Mute Mic' : 'Unmute Mic'}</span>
            </button>

            <button
              type="button"
              onClick={toggleCam}
              className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                camEnabled
                  ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 hover:bg-slate-200 dark:hover:bg-slate-700'
                  : 'bg-rose-600 text-white hover:bg-rose-700'
              }`}
            >
              {camEnabled ? <Video className="w-4 h-4" /> : <VideoOff className="w-4 h-4" />}
              <span>{camEnabled ? 'Stop Camera' : 'Start Camera'}</span>
            </button>

            <button
              type="button"
              onClick={onLeave}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg bg-rose-600 hover:bg-rose-700 text-white transition-colors whitespace-nowrap"
            >
              <PhoneOff className="w-4 h-4" />
              <span>Leave Meeting</span>
            </button>
          </div>
        </div>

        {/* Chat & Participants Sidebar */}
        <aside className="lg:col-span-4 flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden h-[540px]">
          <div className="grid grid-cols-2 border-b border-slate-200 dark:border-slate-800 p-1 bg-slate-50 dark:bg-slate-950">
            <button
              type="button"
              onClick={() => setSidebarTab('chat')}
              className={`inline-flex items-center justify-center gap-1.5 py-2 text-xs font-medium rounded-lg transition-colors ${
                sidebarTab === 'chat'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>TCP Chat ({messages.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setSidebarTab('participants')}
              className={`inline-flex items-center justify-center gap-1.5 py-2 text-xs font-medium rounded-lg transition-colors ${
                sidebarTab === 'participants'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Peers ({participants.length})</span>
            </button>
          </div>

          {sidebarTab === 'chat' ? (
            <>
              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                {messages.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-8">
                    No messages yet. Messages sent here are transmitted through the Python TCP socket server and stored in SQLite.
                  </p>
                ) : (
                  messages.map((msg, idx) => {
                    const isSelf = msg.sender_id === clientId;
                    const timeLabel = new Date(msg.timestamp).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    });
                    return (
                      <div
                        key={msg.id ?? `${msg.timestamp}-${idx}`}
                        className={`flex flex-col ${isSelf ? 'items-end' : 'items-start'}`}
                      >
                        <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                          <span className="font-medium text-slate-700 dark:text-slate-300">
                            {isSelf ? 'You' : msg.sender_name}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">{timeLabel}</span>
                        </div>
                        <div
                          className={`max-w-[85%] px-3 py-2 rounded-lg text-sm break-words ${
                            isSelf
                              ? 'bg-blue-600 text-white'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                          }`}
                        >
                          {msg.content}
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={chatBottomRef} />
              </div>

              <form
                onSubmit={handleSendChat}
                className="p-3 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2"
              >
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Type a message over TCP..."
                  className="flex-1 px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <button
                  type="submit"
                  disabled={!chatInput.trim() || !wsConnected}
                  className="p-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white transition-colors"
                  aria-label="Send message"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </>
          ) : (
            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
              {participants.map((p) => {
                const isSelf = p.id === clientId;
                const peerState = peerStatuses[p.id];
                return (
                  <div key={p.id} className="p-3.5 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium text-slate-900 dark:text-white">
                        {p.name} {isSelf ? '(You)' : ''}
                      </span>
                      <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                        {p.client_ip}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                      ID: {p.id}
                      {!isSelf && peerState ? ` · ICE: ${peerState.iceConnectionState}` : ''}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
