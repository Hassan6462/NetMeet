import type { PeerConnectionStatus } from '../types/netmeet';

function buildIceServers(): RTCIceServer[] {
  const stunUrl = (import.meta.env.VITE_STUN_URL as string | undefined)?.trim() || 'stun:stun.l.google.com:19302';
  const servers: RTCIceServer[] = [
    { urls: stunUrl },
    { urls: 'stun:stun1.l.google.com:19302' },
  ];

  const turnUrl = (import.meta.env.VITE_TURN_URL as string | undefined)?.trim();
  if (turnUrl) {
    servers.push({
      urls: turnUrl,
      username: (import.meta.env.VITE_TURN_USERNAME as string | undefined) || undefined,
      credential: (import.meta.env.VITE_TURN_CREDENTIAL as string | undefined) || undefined,
    });
  }
  return servers;
}

export function formatMediaError(err: unknown): string {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    return 'Camera and microphone require a secure context (HTTPS or localhost). Open NetMeet via localhost or HTTPS.';
  }
  if (err instanceof DOMException) {
    switch (err.name) {
      case 'NotAllowedError':
      case 'PermissionDeniedError':
        return 'Camera or microphone permission was denied. Allow media access in your browser address bar and retry.';
      case 'NotFoundError':
      case 'DevicesNotFoundError':
        return 'No camera or microphone hardware was detected on this device. You can still use text chat.';
      case 'NotReadableError':
      case 'TrackStartError':
        return 'Your camera or microphone is currently in use by another application or browser tab.';
      case 'OverconstrainedError':
        return 'Requested camera resolution is unsupported on this device.';
      default:
        return `Media device error (${err.name}): ${err.message}`;
    }
  }
  return err instanceof Error ? err.message : 'Unable to access camera or microphone.';
}

interface ManagedPeer {
  pc: RTCPeerConnection;
  remoteStream: MediaStream;
  pendingCandidates: RTCIceCandidateInit[];
  makingOffer: boolean;
}

export class WebRTCManager {
  private readonly localId: string;
  private readonly meetingId: string;
  private readonly sendSignal: (payload: Record<string, unknown>) => void;
  private readonly onRemoteStream: (peerId: string, stream: MediaStream) => void;
  private readonly onRemoteRemoved: (peerId: string) => void;
  private readonly onPeerStateChange: (status: PeerConnectionStatus) => void;

  private localStream: MediaStream | null = null;
  private peers = new Map<string, ManagedPeer>();

  constructor(opts: {
    localId: string;
    meetingId: string;
    sendSignal: (payload: Record<string, unknown>) => void;
    onRemoteStream: (peerId: string, stream: MediaStream) => void;
    onRemoteRemoved: (peerId: string) => void;
    onPeerStateChange: (status: PeerConnectionStatus) => void;
  }) {
    this.localId = opts.localId;
    this.meetingId = opts.meetingId;
    this.sendSignal = opts.sendSignal;
    this.onRemoteStream = opts.onRemoteStream;
    this.onRemoteRemoved = opts.onRemoteRemoved;
    this.onPeerStateChange = opts.onPeerStateChange;
  }

  public setLocalStream(stream: MediaStream | null): void {
    this.localStream = stream;
    if (!stream) return;

    for (const { pc } of this.peers.values()) {
      const senders = pc.getSenders();
      for (const track of stream.getTracks()) {
        const alreadyAdded = senders.some((s) => s.track && s.track.kind === track.kind);
        if (!alreadyAdded) {
          pc.addTrack(track, stream);
        } else {
          const matching = senders.find((s) => s.track && s.track.kind === track.kind);
          matching?.replaceTrack(track);
        }
      }
    }
  }

  private createPeer(peerId: string): ManagedPeer {
    const existing = this.peers.get(peerId);
    if (existing) return existing;

    const pc = new RTCPeerConnection({ iceServers: buildIceServers() });
    const remoteStream = new MediaStream();
    const managed: ManagedPeer = {
      pc,
      remoteStream,
      pendingCandidates: [],
      makingOffer: false,
    };
    this.peers.set(peerId, managed);

    if (this.localStream) {
      for (const track of this.localStream.getTracks()) {
        pc.addTrack(track, this.localStream);
      }
    } else {
      // Allow receiving remote audio/video even if this client has no camera/mic
      pc.addTransceiver('video', { direction: 'recvonly' });
      pc.addTransceiver('audio', { direction: 'recvonly' });
    }

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        this.sendSignal({
          type: 'WEBRTC_ICE',
          meeting_id: this.meetingId,
          from_id: this.localId,
          target_id: peerId,
          candidate: event.candidate.toJSON(),
        });
      }
    };

    pc.ontrack = (event) => {
      if (event.streams && event.streams[0]) {
        event.streams[0].getTracks().forEach((track) => {
          if (!remoteStream.getTracks().some((t) => t.id === track.id)) {
            remoteStream.addTrack(track);
          }
        });
      } else if (event.track) {
        remoteStream.addTrack(event.track);
      }
      this.onRemoteStream(peerId, remoteStream);
    };

    const notifyState = () => {
      this.onPeerStateChange({
        peerId,
        iceConnectionState: pc.iceConnectionState,
        connectionState: pc.connectionState,
        signalingState: pc.signalingState,
      });
    };

    pc.oniceconnectionstatechange = notifyState;
    pc.onconnectionstatechange = () => {
      notifyState();
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        this.removePeer(peerId);
      }
    };
    pc.onsignalingstatechange = notifyState;
    notifyState();

    return managed;
  }

  public async initiateCall(peerId: string): Promise<void> {
    if (peerId === this.localId) return;
    // Deterministic initiator rule avoids glare when two peers see each other simultaneously
    if (this.localId > peerId && !this.peers.has(peerId)) {
      this.createPeer(peerId);
      return;
    }

    const managed = this.createPeer(peerId);
    try {
      managed.makingOffer = true;
      const offer = await managed.pc.createOffer();
      await managed.pc.setLocalDescription(offer);
      this.sendSignal({
        type: 'WEBRTC_OFFER',
        meeting_id: this.meetingId,
        from_id: this.localId,
        target_id: peerId,
        sdp: managed.pc.localDescription,
      });
    } finally {
      managed.makingOffer = false;
    }
  }

  public async handleSignal(packet: Record<string, unknown>): Promise<void> {
    const type = packet.type as string;
    const fromId = packet.from_id as string;
    if (!fromId || fromId === this.localId) return;

    const managed = this.createPeer(fromId);
    const { pc } = managed;
    const polite = this.localId > fromId;

    if (type === 'WEBRTC_OFFER') {
      const offer = packet.sdp as RTCSessionDescriptionInit;
      const offerCollision = managed.makingOffer || pc.signalingState !== 'stable';
      if (offerCollision && !polite) {
        return;
      }
      await pc.setRemoteDescription(new RTCSessionDescription(offer));
      await this.flushCandidates(managed);

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      this.sendSignal({
        type: 'WEBRTC_ANSWER',
        meeting_id: this.meetingId,
        from_id: this.localId,
        target_id: fromId,
        sdp: pc.localDescription,
      });
    } else if (type === 'WEBRTC_ANSWER') {
      const answer = packet.sdp as RTCSessionDescriptionInit;
      if (pc.signalingState === 'have-local-offer') {
        await pc.setRemoteDescription(new RTCSessionDescription(answer));
        await this.flushCandidates(managed);
      }
    } else if (type === 'WEBRTC_ICE') {
      const candidate = packet.candidate as RTCIceCandidateInit;
      if (!candidate) return;
      if (pc.remoteDescription && pc.remoteDescription.type) {
        await pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
      } else {
        managed.pendingCandidates.push(candidate);
      }
    }
  }

  private async flushCandidates(managed: ManagedPeer): Promise<void> {
    while (managed.pendingCandidates.length > 0) {
      const candidate = managed.pendingCandidates.shift()!;
      await managed.pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
    }
  }

  public removePeer(peerId: string): void {
    const managed = this.peers.get(peerId);
    if (!managed) return;
    managed.pc.close();
    this.peers.delete(peerId);
    this.onRemoteRemoved(peerId);
  }

  public destroy(): void {
    for (const peerId of Array.from(this.peers.keys())) {
      this.removePeer(peerId);
    }
  }
}
