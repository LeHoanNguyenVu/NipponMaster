import type { MeetingChatMessage } from '../api/meetApi';

export interface RemotePeer {
  peerId: string;
  userId: number;
  fullName: string;
  avatarUrl?: string | null;
  isHost: boolean;
  micOn: boolean;
  camOn: boolean;
  screenSharing: boolean;
  handRaised: boolean;
  stream?: MediaStream;
}

export interface FloatingReaction {
  id: number;
  emoji: string;
  fullName: string;
}

export interface MeetClientCallbacks {
  onPeersChanged: (peers: RemotePeer[]) => void;
  onChatMessage: (msg: MeetingChatMessage) => void;
  onReaction: (r: FloatingReaction) => void;
  onHostMuted: (by: string) => void;
  onKicked: (reason: string) => void;
  onRoomEnded: (reason: string) => void;
  onConnectionState: (state: 'connecting' | 'connected' | 'disconnected') => void;
}

function buildIceServers(): RTCIceServer[] {
  const servers: RTCIceServer[] = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ];
  const turnUrl = (import.meta.env.VITE_TURN_URL || '').trim();
  if (turnUrl) {
    servers.push({
      urls: turnUrl,
      username: (import.meta.env.VITE_TURN_USER || '').trim() || undefined,
      credential: (import.meta.env.VITE_TURN_PASS || '').trim() || undefined,
    });
  }
  return servers;
}

/**
 * WebRTC Mesh + WebSocket Signaling client cho phòng học Online.
 * Tách biệt rõ tầng transport để có thể nâng cấp sang LiveKit/SFU khi lớp vượt > 15 người.
 */
export class MeetWebRtcClient {
  private ws: WebSocket | null = null;
  private pcs = new Map<string, RTCPeerConnection>();
  private peers = new Map<string, RemotePeer>();
  private localStream: MediaStream | null = null;
  private callbacks: MeetClientCallbacks;
  private closed = false;

  constructor(callbacks: MeetClientCallbacks) {
    this.callbacks = callbacks;
  }

  connect(wsPath: string, initialStream: MediaStream | null, initialState: { micOn: boolean; camOn: boolean }) {
    this.closed = false;
    this.localStream = initialStream;
    this.callbacks.onConnectionState('connecting');

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${window.location.host}${wsPath}`;
    const ws = new WebSocket(wsUrl);
    this.ws = ws;

    ws.onopen = () => {
      this.callbacks.onConnectionState('connected');
      this.sendMediaState(initialState.micOn, initialState.camOn, false);
    };

    ws.onmessage = (evt) => {
      try {
        const msg = JSON.parse(evt.data);
        void this.handleSignal(msg).catch(() => {
          // Bỏ qua lỗi tín hiệu tạm thời
        });
      } catch {
        // Bỏ qua frame lỗi
      }
    };

    ws.onclose = () => {
      if (!this.closed) {
        this.callbacks.onConnectionState('disconnected');
      }
    };
  }

  private async handleSignal(msg: any) {
    switch (msg.type) {
      case 'ROOM_STATE': {
        const list: any[] = Array.isArray(msg.peers) ? msg.peers : [];
        for (const p of list) {
          this.peers.set(p.peerId, { ...p });
          // Người mới vào chủ động gửi SDP Offer tới các peer đang có sẵn
          await this.createOfferForPeer(p.peerId);
        }
        this.emitPeers();
        break;
      }
      case 'PEER_JOINED': {
        const p = msg.peer;
        if (p?.peerId) {
          this.peers.set(p.peerId, { ...p });
          this.emitPeers();
        }
        break;
      }
      case 'PEER_LEFT': {
        this.cleanupPeer(msg.peerId);
        this.emitPeers();
        break;
      }
      case 'OFFER': {
        if (this.closed) return;
        const pc = this.ensurePeerConnection(msg.fromPeerId);
        if (pc.signalingState !== 'stable') {
          await pc.setLocalDescription({ type: 'rollback' }).catch(() => {});
        }
        await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
        if (this.closed) return;
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        if (this.closed) return;
        this.send({ type: 'ANSWER', targetPeerId: msg.fromPeerId, sdp: answer });
        break;
      }
      case 'ANSWER': {
        if (this.closed) return;
        const pc = this.pcs.get(msg.fromPeerId);
        if (pc && pc.signalingState === 'have-local-offer') {
          await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
        }
        break;
      }
      case 'ICE_CANDIDATE': {
        const pc = this.pcs.get(msg.fromPeerId);
        if (pc && msg.candidate) {
          try {
            await pc.addIceCandidate(new RTCIceCandidate(msg.candidate));
          } catch {
            // Bỏ qua candidate trễ
          }
        }
        break;
      }
      case 'MEDIA_STATE': {
        const peer = this.peers.get(msg.peerId);
        if (peer) {
          peer.micOn = Boolean(msg.micOn);
          peer.camOn = Boolean(msg.camOn);
          peer.screenSharing = Boolean(msg.screenSharing);
          this.emitPeers();
        }
        break;
      }
      case 'RAISE_HAND': {
        const peer = this.peers.get(msg.peerId);
        if (peer) {
          peer.handRaised = Boolean(msg.raised);
          this.emitPeers();
        }
        break;
      }
      case 'REACTION': {
        this.callbacks.onReaction({
          id: Date.now() + Math.random(),
          emoji: msg.emoji,
          fullName: msg.fullName || 'Học viên',
        });
        break;
      }
      case 'CHAT': {
        this.callbacks.onChatMessage({
          id: msg.id ?? Date.now(),
          senderId: msg.senderId,
          senderName: msg.senderName || 'Người tham gia',
          isHost: Boolean(msg.isHost),
          content: msg.content || '',
          createdAt: msg.createdAt || new Date().toISOString(),
        });
        break;
      }
      case 'HOST_MUTED': {
        this.callbacks.onHostMuted(msg.by || 'Giảng viên');
        break;
      }
      case 'KICKED': {
        this.callbacks.onKicked(msg.reason || 'Bạn đã bị mời ra khỏi phòng.');
        this.disconnect();
        break;
      }
      case 'ROOM_ENDED': {
        this.callbacks.onRoomEnded(msg.reason || 'Buổi học đã kết thúc.');
        this.disconnect();
        break;
      }
      default:
        break;
    }
  }

  private ensurePeerConnection(peerId: string): RTCPeerConnection {
    const existing = this.pcs.get(peerId);
    if (existing) return existing;

    const pc = new RTCPeerConnection({ iceServers: buildIceServers() });
    this.pcs.set(peerId, pc);

    if (this.localStream) {
      for (const track of this.localStream.getTracks()) {
        pc.addTrack(track, this.localStream);
      }
    }

    pc.onicecandidate = (e) => {
      if (e.candidate) {
        this.send({ type: 'ICE_CANDIDATE', targetPeerId: peerId, candidate: e.candidate });
      }
    };

    pc.ontrack = (e) => {
      const peer = this.peers.get(peerId);
      if (peer && e.streams[0]) {
        peer.stream = e.streams[0];
        this.emitPeers();
      }
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        this.cleanupPeer(peerId);
        this.emitPeers();
      }
    };

    return pc;
  }

  private async createOfferForPeer(peerId: string) {
    try {
      const pc = this.ensurePeerConnection(peerId);
      const offer = await pc.createOffer({ offerToReceiveAudio: true, offerToReceiveVideo: true });
      await pc.setLocalDescription(offer);
      this.send({ type: 'OFFER', targetPeerId: peerId, sdp: offer });
    } catch {
      // Bỏ qua lỗi tạo offer tạm thời
    }
  }

  setLocalStream(stream: MediaStream | null) {
    this.localStream = stream;
  }

  private async replaceTrackByKind(kind: 'video' | 'audio', newTrack: MediaStreamTrack | null) {
    if (newTrack && !this.localStream) {
      this.localStream = new MediaStream([newTrack]);
    }
    for (const [peerId, pc] of this.pcs.entries()) {
      const transceiver = pc.getTransceivers().find(
        (t) => t.sender.track?.kind === kind || t.receiver.track?.kind === kind
      );
      const sender = transceiver?.sender ?? pc.getSenders().find((s) => s.track?.kind === kind);
      if (sender) {
        await sender.replaceTrack(newTrack).catch(() => {});
      } else if (newTrack && this.localStream) {
        pc.addTrack(newTrack, this.localStream);
        await this.createOfferForPeer(peerId);
      }
    }
  }

  async replaceVideoTrack(newTrack: MediaStreamTrack | null) {
    await this.replaceTrackByKind('video', newTrack);
  }

  async replaceAudioTrack(newTrack: MediaStreamTrack | null) {
    await this.replaceTrackByKind('audio', newTrack);
  }

  sendMediaState(micOn: boolean, camOn: boolean, screenSharing: boolean) {
    this.send({ type: 'MEDIA_STATE', micOn, camOn, screenSharing });
  }

  sendRaiseHand(raised: boolean) {
    this.send({ type: 'RAISE_HAND', raised });
  }

  sendReaction(emoji: string) {
    this.send({ type: 'REACTION', emoji });
  }

  sendChat(content: string) {
    this.send({ type: 'CHAT', content });
  }

  sendHostAction(action: 'MUTE_USER' | 'KICK_USER', targetPeerId: string) {
    this.send({ type: 'HOST_ACTION', action, targetPeerId });
  }

  private send(payload: Record<string, unknown>) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  private cleanupPeer(peerId: string) {
    const pc = this.pcs.get(peerId);
    if (pc) {
      try {
        pc.close();
      } catch {
        // ignore
      }
      this.pcs.delete(peerId);
    }
    this.peers.delete(peerId);
  }

  private emitPeers() {
    this.callbacks.onPeersChanged(Array.from(this.peers.values()));
  }

  disconnect() {
    this.closed = true;
    for (const peerId of Array.from(this.pcs.keys())) {
      this.cleanupPeer(peerId);
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
  }
}
