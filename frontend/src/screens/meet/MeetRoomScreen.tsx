import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  Check,
  ClipboardCheck,
  Copy,
  Download,
  Hand,
  Loader2,
  Lock,
  MessageSquare,
  Mic,
  MicOff,
  MonitorUp,
  PhoneOff,
  Pin,
  Send,
  Shield,
  Smile,
  UserX,
  Users,
  Video,
  VideoOff,
  X,
} from 'lucide-react';
import {
  meetApi,
  type AttendanceRow,
  type MeetingChatMessage,
  type MeetingRoom,
} from '../../api/meetApi';
import {
  MeetWebRtcClient,
  type FloatingReaction,
  type RemotePeer,
} from '../../utils/meetWebRtcClient';
import { useAuthStore } from '../../store/useAuthStore';

interface MeetRoomScreenProps {
  roomCode: string;
  onExit: () => void;
}

const REACTIONS = ['👍', '👏', '❤️', '😂', '❓', '🔥'];

function VideoStreamTile({
  stream,
  muted,
  mirrored,
  name,
  isHost,
  micOn,
  camOn,
  handRaised,
  pinned,
  onTogglePin,
}: {
  stream: MediaStream | null | undefined;
  muted?: boolean;
  mirrored?: boolean;
  name: string;
  isHost?: boolean;
  micOn: boolean;
  camOn: boolean;
  handRaised?: boolean;
  pinned?: boolean;
  onTogglePin?: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.srcObject = stream ?? null;
    }
  }, [stream]);

  const initial = (name || 'U').trim().charAt(0).toUpperCase();

  return (
    <div className="relative rounded-2xl bg-[#3c4043] overflow-hidden border border-white/10 flex items-center justify-center min-h-[210px] w-full h-full group select-none">
      {/* Giữ cố định 1 phần tử <video> duy nhất để audio không bị ngắt và video không đen khi bật/tắt cam */}
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted={muted}
        className={`w-full h-full object-cover ${mirrored ? '-scale-x-100' : ''} ${
          stream && camOn ? '' : 'hidden'
        }`}
      />
      {!(stream && camOn) && (
        <div className="w-20 h-20 rounded-full bg-primary text-white font-serif font-extrabold text-3xl flex items-center justify-center shadow-lg">
          {initial}
        </div>
      )}

      {/* Top badges */}
      <div className="absolute top-3 left-3 flex items-center gap-1.5">
        {isHost && (
          <span className="px-2 py-0.5 rounded-full bg-primary/90 text-white text-[10px] font-bold inline-flex items-center gap-1">
            <Shield size={10} /> Giảng viên
          </span>
        )}
        {handRaised && (
          <span className="px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-extrabold inline-flex items-center gap-1 animate-bounce">
            ✋ Giơ tay
          </span>
        )}
      </div>

      {onTogglePin && (
        <button
          type="button"
          onClick={onTogglePin}
          title={pinned ? 'Bỏ ghim' : 'Ghim màn hình'}
          className="absolute top-3 right-3 p-1.5 rounded-full bg-black/50 text-white opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
        >
          <Pin size={14} className={pinned ? 'fill-current text-amber-300' : ''} />
        </button>
      )}

      {/* Bottom Name & Mic Pill */}
      <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2">
        <span className="px-2.5 py-1 rounded-lg bg-black/55 backdrop-blur-xs text-white text-xs font-semibold truncate max-w-[80%]">
          {name}
        </span>
        <span
          className={`p-1.5 rounded-full ${
            micOn ? 'bg-black/45 text-white' : 'bg-red-600/90 text-white'
          }`}
        >
          {micOn ? <Mic size={13} /> : <MicOff size={13} />}
        </span>
      </div>
    </div>
  );
}

export default function MeetRoomScreen({ roomCode, onExit }: MeetRoomScreenProps) {
  const { user } = useAuthStore();
  const [phase, setPhase] = useState<'loading' | 'lobby' | 'in-call' | 'ended' | 'error'>('loading');
  const [room, setRoom] = useState<MeetingRoom | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [passcode, setPasscode] = useState('');
  const [joining, setJoining] = useState(false);

  // Local media state
  const [micOn, setMicOn] = useState(false);
  const [camOn, setCamOn] = useState(false);
  const [screenSharing, setScreenSharing] = useState(false);
  const [handRaised, setHandRaised] = useState(false);
  const [mediaNotice, setMediaNotice] = useState<string | null>(null);

  const localStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const clientRef = useRef<MeetWebRtcClient | null>(null);

  // In-call state
  const [isHost, setIsHost] = useState(false);
  const [peers, setPeers] = useState<RemotePeer[]>([]);
  const [pinnedPeerId, setPinnedPeerId] = useState<string | null>(null);
  const [sidePanel, setSidePanel] = useState<'none' | 'chat' | 'people' | 'attendance'>('none');
  const [chatMessages, setChatMessages] = useState<MeetingChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [unreadChat, setUnreadChat] = useState(0);
  const [reactions, setReactions] = useState<FloatingReaction[]>([]);
  const [showReactionBar, setShowReactionBar] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [bannerNotice, setBannerNotice] = useState<string | null>(null);
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);

  // Host Attendance state
  const [attendance, setAttendance] = useState<AttendanceRow[]>([]);
  const [loadingAttendance, setLoadingAttendance] = useState(false);

  const sidePanelRef = useRef(sidePanel);
  sidePanelRef.current = sidePanel;

  const stopAllTracks = useCallback(() => {
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    localStreamRef.current = null;
    screenStreamRef.current = null;
    setLocalStream(null);
  }, []);

  // Load room metadata & initialize optional local media preview
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const info = await meetApi.getRoomInfo(roomCode);
        if (!active) return;
        setRoom(info);
        setIsHost(info.isHost);
        if (info.status === 'ENDED') {
          setPhase('ended');
          return;
        }
        setPhase('lobby');

        // Thử xin quyền camera/mic nhẹ nhàng; nếu máy không có thiết bị vẫn chạy chế độ chỉ nghe/xem
        if (navigator.mediaDevices?.getUserMedia) {
          try {
            const stream = await navigator.mediaDevices.getUserMedia({
              video: { width: { ideal: 640 }, height: { ideal: 480 } },
              audio: true,
            });
            if (!active) {
              stream.getTracks().forEach((t) => t.stop());
              return;
            }
            stream.getAudioTracks().forEach((t) => (t.enabled = false));
            stream.getVideoTracks().forEach((t) => (t.enabled = true));
            localStreamRef.current = stream;
            setLocalStream(stream);
            setCamOn(true);
            setMicOn(false);
          } catch {
            setMediaNotice('Không phát hiện Camera/Micro hoặc chưa cấp quyền — bạn vẫn có thể vào phòng nghe giảng & chat.');
          }
        }
      } catch (err: any) {
        if (!active) return;
        setErrorMsg(err?.message || 'Không thể truy cập phòng học này');
        setPhase('error');
      }
    })();

    return () => {
      active = false;
      clientRef.current?.disconnect();
      stopAllTracks();
    };
  }, [roomCode, stopAllTracks]);

  // Call elapsed timer
  useEffect(() => {
    if (phase !== 'in-call') return;
    const t = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(t);
  }, [phase]);

  // Ref giữ trạng thái mic/cam mới nhất cho callback screenTrack.onended tránh stale closure
  const mediaStateRef = useRef({ micOn, camOn });
  useEffect(() => {
    mediaStateRef.current = { micOn, camOn };
  }, [micOn, camOn]);

  const toggleMic = useCallback(async () => {
    let stream = localStreamRef.current;
    if (!stream?.getAudioTracks().length && navigator.mediaDevices?.getUserMedia) {
      try {
        const audioStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const audioTrack = audioStream.getAudioTracks()[0] ?? null;
        if (audioTrack) {
          if (stream) {
            stream.addTrack(audioTrack);
          } else {
            stream = audioStream;
            localStreamRef.current = stream;
          }
          clientRef.current?.setLocalStream(stream);
          setLocalStream(new MediaStream(stream.getTracks()));
          await clientRef.current?.replaceAudioTrack(audioTrack);
        }
        setMicOn(true);
        clientRef.current?.sendMediaState(true, camOn, screenSharing);
        return;
      } catch {
        setBannerNotice('Không thể bật Micro (kiểm tra quyền truy cập thiết bị).');
        return;
      }
    }
    const next = !micOn;
    stream?.getAudioTracks().forEach((t) => (t.enabled = next));
    setMicOn(next);
    clientRef.current?.sendMediaState(next, camOn, screenSharing);
  }, [micOn, camOn, screenSharing]);

  const toggleCam = useCallback(async () => {
    let stream = localStreamRef.current;
    if (!stream?.getVideoTracks().length && navigator.mediaDevices?.getUserMedia) {
      try {
        const camStream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 640 }, height: { ideal: 480 } },
        });
        const vTrack = camStream.getVideoTracks()[0];
        if (stream) {
          stream.addTrack(vTrack);
        } else {
          stream = camStream;
          localStreamRef.current = stream;
        }
        clientRef.current?.setLocalStream(stream);
        setLocalStream(new MediaStream(stream.getTracks()));
        await clientRef.current?.replaceVideoTrack(vTrack);
        setCamOn(true);
        clientRef.current?.sendMediaState(micOn, true, screenSharing);
        return;
      } catch {
        setBannerNotice('Không thể bật Camera (kiểm tra quyền truy cập thiết bị).');
        return;
      }
    }
    const next = !camOn;
    stream?.getVideoTracks().forEach((t) => (t.enabled = next));
    setCamOn(next);
    clientRef.current?.sendMediaState(micOn, next, screenSharing);
  }, [micOn, camOn, screenSharing]);

  // Keyboard shortcuts Ctrl+D (Mic), Ctrl+E (Cam) like Google Meet
  useEffect(() => {
    if (phase !== 'in-call') return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        toggleMic();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'e') {
        e.preventDefault();
        toggleCam();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, toggleMic, toggleCam]);

  const toggleScreenShare = async () => {
    if (screenSharing) {
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
      const camTrack = localStreamRef.current?.getVideoTracks()[0] ?? null;
      await clientRef.current?.replaceVideoTrack(camTrack);
      setLocalStream(localStreamRef.current ? new MediaStream(localStreamRef.current.getTracks()) : null);
      setScreenSharing(false);
      clientRef.current?.sendMediaState(micOn, camOn, false);
      return;
    }

    if (!navigator.mediaDevices?.getDisplayMedia) {
      setBannerNotice('Trình duyệt hiện tại không hỗ trợ chia sẻ màn hình.');
      return;
    }
    try {
      const display = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      const screenTrack = display.getVideoTracks()[0];
      screenStreamRef.current = display;
      await clientRef.current?.replaceVideoTrack(screenTrack);
      setLocalStream(display);
      setScreenSharing(true);
      clientRef.current?.sendMediaState(micOn, true, true);
      screenTrack.onended = () => {
        screenStreamRef.current = null;
        const camTrack = localStreamRef.current?.getVideoTracks()[0] ?? null;
        void clientRef.current?.replaceVideoTrack(camTrack);
        setLocalStream(localStreamRef.current ? new MediaStream(localStreamRef.current.getTracks()) : null);
        setScreenSharing(false);
        const { micOn: latestMic, camOn: latestCam } = mediaStateRef.current;
        clientRef.current?.sendMediaState(latestMic, latestCam, false);
      };
    } catch {
      // User cancelled share picker
    }
  };

  const handleJoinRoom = async () => {
    setJoining(true);
    setErrorMsg(null);
    try {
      const tokenRes = await meetApi.issueJoinToken(roomCode, passcode.trim() || undefined);
      setRoom(tokenRes.room);
      setIsHost(tokenRes.isHost);

      const history = await meetApi.getRecentChat(roomCode).catch(() => []);
      setChatMessages(history);

      const client = new MeetWebRtcClient({
        onPeersChanged: (nextPeers) => setPeers(nextPeers),
        onChatMessage: (msg) => {
          setChatMessages((prev) => [...prev, msg]);
          if (sidePanelRef.current !== 'chat') {
            setUnreadChat((c) => c + 1);
          }
        },
        onReaction: (r) => {
          setReactions((prev) => [...prev.slice(-12), r]);
          window.setTimeout(() => {
            setReactions((prev) => prev.filter((item) => item.id !== r.id));
          }, 3000);
        },
        onHostMuted: (by) => {
          localStreamRef.current?.getAudioTracks().forEach((t) => (t.enabled = false));
          setMicOn(false);
          setBannerNotice(`${by} đã tắt micro của bạn.`);
        },
        onKicked: (reason) => {
          stopAllTracks();
          setErrorMsg(reason);
          setPhase('ended');
        },
        onRoomEnded: (reason) => {
          stopAllTracks();
          setErrorMsg(reason);
          setPhase('ended');
        },
        onConnectionState: () => {},
      });
      clientRef.current = client;
      client.connect(tokenRes.wsPath, localStreamRef.current, { micOn, camOn });
      setPhase('in-call');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Không thể tham gia phòng học');
    } finally {
      setJoining(false);
    }
  };

  const handleLeaveOnly = () => {
    clientRef.current?.disconnect();
    stopAllTracks();
    onExit();
  };

  const handleEndForAll = async () => {
    try {
      await meetApi.endRoom(roomCode);
    } catch {
      // ignore
    } finally {
      clientRef.current?.disconnect();
      stopAllTracks();
      setPhase('ended');
      setShowLeaveConfirm(false);
    }
  };

  const loadAttendance = useCallback(async () => {
    if (!isHost) return;
    setLoadingAttendance(true);
    try {
      const list = await meetApi.getAttendance(roomCode);
      setAttendance(list);
    } catch {
      setAttendance([]);
    } finally {
      setLoadingAttendance(false);
    }
  }, [isHost, roomCode]);

  useEffect(() => {
    if (sidePanel === 'attendance' && isHost) {
      loadAttendance();
    }
  }, [sidePanel, isHost, loadAttendance]);

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    const text = chatInput.trim();
    if (!text) return;
    clientRef.current?.sendChat(text);
    setChatInput('');
  };

  const copyMeetingLink = () => {
    const fullUrl = `${window.location.origin}/#/meet/${roomCode}`;
    navigator.clipboard.writeText(fullUrl);
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 2000);
  };

  const formatTimer = (sec: number) => {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    const pad = (n: number) => String(n).padStart(2, '0');
    return h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
  };

  // ==================== LOADING / ERROR / ENDED ====================
  if (phase === 'loading') {
    return (
      <div className="min-h-screen bg-[#202124] text-white flex flex-col items-center justify-center gap-3">
        <Loader2 size={28} className="animate-spin text-primary" />
        <p className="text-sm text-white/75">Đang chuẩn bị phòng học trực tuyến...</p>
      </div>
    );
  }

  if (phase === 'error' || phase === 'ended') {
    return (
      <div className="min-h-screen bg-[#202124] text-white flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl bg-[#2d2f33] border border-white/10 p-7 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-primary/20 text-primary mx-auto flex items-center justify-center">
            <VideoOff size={26} />
          </div>
          <h2 className="text-xl font-extrabold">
            {phase === 'ended' ? 'Buổi học đã kết thúc' : 'Không thể vào phòng học'}
          </h2>
          <p className="text-xs text-white/70 leading-relaxed">
            {errorMsg || 'Phiên học trực tuyến đã đóng hoặc bạn không có quyền truy cập.'}
          </p>
          <button
            type="button"
            onClick={onExit}
            className="px-5 py-2.5 rounded-xl bg-primary text-white text-xs font-bold cursor-pointer hover:opacity-95"
          >
            ← Quay lại NipponMaster
          </button>
        </div>
      </div>
    );
  }

  // ==================== STEP 1: PRE-JOIN LOBBY ====================
  if (phase === 'lobby' && room) {
    return (
      <div className="min-h-screen bg-[#202124] text-white flex flex-col">
        <header className="px-6 py-4 flex items-center justify-between border-b border-white/10">
          <button
            type="button"
            onClick={handleLeaveOnly}
            className="inline-flex items-center gap-2 text-xs font-bold text-white/80 hover:text-white cursor-pointer"
          >
            <ArrowLeft size={16} /> Quay lại
          </button>
          <span className="text-xs font-mono text-white/60">Phòng: {room.roomCode}</span>
        </header>

        <div className="flex-1 flex items-center justify-center p-6">
          <div className="max-w-4xl w-full grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            {/* Camera Preview */}
            <div className="lg:col-span-7 space-y-4">
              <div className="aspect-video rounded-2xl overflow-hidden shadow-2xl">
                <VideoStreamTile
                  stream={localStream}
                  muted
                  mirrored
                  name={`${user?.fullName || user?.username || 'Bạn'} (Xem trước)`}
                  isHost={isHost}
                  micOn={micOn}
                  camOn={camOn}
                />
              </div>

              <div className="flex items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={toggleMic}
                  className={`p-3.5 rounded-full cursor-pointer transition-colors ${
                    micOn ? 'bg-[#3c4043] hover:bg-[#4a4e52]' : 'bg-red-600 hover:bg-red-700'
                  }`}
                  title={micOn ? 'Tắt Micro' : 'Bật Micro'}
                >
                  {micOn ? <Mic size={20} /> : <MicOff size={20} />}
                </button>
                <button
                  type="button"
                  onClick={toggleCam}
                  className={`p-3.5 rounded-full cursor-pointer transition-colors ${
                    camOn ? 'bg-[#3c4043] hover:bg-[#4a4e52]' : 'bg-red-600 hover:bg-red-700'
                  }`}
                  title={camOn ? 'Tắt Camera' : 'Bật Camera'}
                >
                  {camOn ? <Video size={20} /> : <VideoOff size={20} />}
                </button>
              </div>

              {mediaNotice && (
                <p className="text-center text-xs text-amber-300/90">{mediaNotice}</p>
              )}
            </div>

            {/* Join Info Card */}
            <div className="lg:col-span-5 rounded-2xl bg-[#2d2f33] border border-white/10 p-6 space-y-4">
              <div className="space-y-1">
                {room.classroomName && (
                  <span className="inline-block px-2.5 py-0.5 rounded-full bg-primary/20 text-rose-300 text-[11px] font-bold">
                    {room.classroomName}
                  </span>
                )}
                <h1 className="text-xl font-extrabold leading-snug">{room.title}</h1>
                <p className="text-xs text-white/70">
                  Giảng viên phụ trách: <strong className="text-white">{room.hostName}</strong>
                </p>
              </div>

              <div className="text-xs text-white/75 flex items-center gap-2">
                <Users size={15} className="text-emerald-400" />
                {room.activeParticipants > 0
                  ? `${room.activeParticipants} người đang ở trong phòng học`
                  : 'Bạn sẽ là người đầu tiên vào phòng học này'}
              </div>

              {room.hasPasscode && !isHost && (
                <div>
                  <label className="block text-xs font-bold text-white/80 mb-1 flex items-center gap-1">
                    <Lock size={12} /> Mật khẩu phòng học
                  </label>
                  <input
                    type="password"
                    value={passcode}
                    onChange={(e) => setPasscode(e.target.value)}
                    placeholder="Nhập mật khẩu do giảng viên cấp..."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#202124] border border-white/15 text-sm text-white focus:outline-none focus:border-primary"
                  />
                </div>
              )}

              {errorMsg && (
                <div className="px-3 py-2 rounded-xl bg-red-500/20 border border-red-400/40 text-xs text-red-200">
                  {errorMsg}
                </div>
              )}

              <div className="space-y-2 pt-2">
                <button
                  type="button"
                  disabled={joining}
                  onClick={handleJoinRoom}
                  className="w-full py-3 rounded-xl bg-primary hover:opacity-95 text-white text-sm font-extrabold cursor-pointer disabled:opacity-50"
                >
                  {joining
                    ? 'Đang kết nối...'
                    : isHost
                      ? 'Bắt đầu buổi học ngay'
                      : 'Tham gia phòng học ngay'}
                </button>
                <button
                  type="button"
                  onClick={copyMeetingLink}
                  className="w-full py-2.5 rounded-xl bg-white/8 hover:bg-white/14 text-white/85 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {copiedLink ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} />}
                  {copiedLink ? 'Đã sao chép đường dẫn phòng!' : 'Sao chép đường dẫn phòng học'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ==================== STEP 2: ACTIVE GOOGLE MEET STUDIO ====================
  const selfName = `${user?.fullName || user?.username || 'Bạn'} (Bạn)`;
  const totalCount = peers.length + 1;
  const raisedHandsCount = peers.filter((p) => p.handRaised).length + (handRaised ? 1 : 0);
  const pinnedPeer = pinnedPeerId ? peers.find((p) => p.peerId === pinnedPeerId) : null;
  const screenPeer = peers.find((p) => p.screenSharing);
  const spotlightPeer = pinnedPeer || screenPeer || null;

  const gridColsClass =
    totalCount <= 1
      ? 'grid-cols-1 w-full max-w-4xl mx-auto'
      : totalCount === 2
        ? 'grid-cols-1 md:grid-cols-2 w-full'
        : totalCount <= 4
          ? 'grid-cols-1 sm:grid-cols-2 w-full'
          : 'grid-cols-2 lg:grid-cols-3 w-full';

  const sortedPeersForRoster = [...peers].sort((a, b) => Number(b.handRaised) - Number(a.handRaised));

  return (
    <div className="h-screen bg-[#202124] text-white flex flex-col overflow-hidden relative">
      {/* Top Studio Bar */}
      <header className="px-4 md:px-6 py-3 flex items-center justify-between gap-3 border-b border-white/10 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-red-600/20 border border-red-500/40 text-red-300 text-xs font-extrabold shrink-0">
            <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
            LIVE {formatTimer(elapsedSec)}
          </span>
          <div className="min-w-0">
            <h1 className="text-sm font-bold truncate">{room?.title}</h1>
            <p className="text-[11px] text-white/60 truncate">
              {room?.classroomName ? `${room.classroomName} • ` : ''}GV: {room?.hostName}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={copyMeetingLink}
            className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            {copiedLink ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} />}
            <span className="hidden sm:inline">{copiedLink ? 'Đã chép link' : 'Chép link'}</span>
          </button>
          <span className="px-2.5 py-1.5 rounded-lg bg-white/10 text-xs font-bold inline-flex items-center gap-1.5">
            <Users size={14} /> {totalCount}
          </span>
        </div>
      </header>

      {bannerNotice && (
        <div className="bg-amber-500/20 border-b border-amber-400/30 px-4 py-2 text-xs text-amber-200 flex items-center justify-between">
          <span>{bannerNotice}</span>
          <button type="button" onClick={() => setBannerNotice(null)} className="cursor-pointer">
            <X size={14} />
          </button>
        </div>
      )}

      {/* Floating Reactions Overlay */}
      <div className="pointer-events-none fixed bottom-24 left-6 z-40 flex flex-col-reverse gap-2">
        {reactions.map((r) => (
          <div
            key={r.id}
            className="px-3 py-1.5 rounded-full bg-black/65 backdrop-blur-xs text-sm font-bold flex items-center gap-2 animate-bounce shadow-lg"
          >
            <span className="text-xl">{r.emoji}</span>
            <span className="text-xs text-white/90">{r.fullName}</span>
          </div>
        ))}
      </div>

      {/* Main Stage + Optional Side Panel */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Video Stage */}
        <div className="flex-1 p-4 overflow-y-auto flex flex-col">
          {spotlightPeer ? (
            <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-3 min-h-0">
              <div className="lg:col-span-9 min-h-[320px]">
                <VideoStreamTile
                  stream={spotlightPeer.stream}
                  name={spotlightPeer.fullName}
                  isHost={spotlightPeer.isHost}
                  micOn={spotlightPeer.micOn}
                  camOn={spotlightPeer.camOn || spotlightPeer.screenSharing}
                  handRaised={spotlightPeer.handRaised}
                  pinned={pinnedPeerId === spotlightPeer.peerId}
                  onTogglePin={() => setPinnedPeerId(null)}
                />
              </div>
              <div className="lg:col-span-3 flex lg:flex-col gap-3 overflow-auto">
                <div className="min-w-[200px] h-40">
                  <VideoStreamTile
                    stream={localStream}
                    muted
                    mirrored={!screenSharing}
                    name={selfName}
                    isHost={isHost}
                    micOn={micOn}
                    camOn={camOn || screenSharing}
                    handRaised={handRaised}
                  />
                </div>
                {peers
                  .filter((p) => p.peerId !== spotlightPeer.peerId)
                  .map((p) => (
                    <div key={p.peerId} className="min-w-[200px] h-40">
                      <VideoStreamTile
                        stream={p.stream}
                        name={p.fullName}
                        isHost={p.isHost}
                        micOn={p.micOn}
                        camOn={p.camOn || p.screenSharing}
                        handRaised={p.handRaised}
                        onTogglePin={() => setPinnedPeerId(p.peerId)}
                      />
                    </div>
                  ))}
              </div>
            </div>
          ) : (
            <div
              className={`w-full flex-1 grid ${gridColsClass} gap-3 ${
                totalCount <= 1 ? 'place-items-center' : 'auto-rows-fr'
              }`}
            >
              <div className={totalCount <= 1 ? 'w-full aspect-video max-h-[calc(100vh-180px)]' : 'w-full h-full min-h-[220px]'}>
                <VideoStreamTile
                  stream={localStream}
                  muted
                  mirrored={!screenSharing}
                  name={selfName}
                  isHost={isHost}
                  micOn={micOn}
                  camOn={camOn || screenSharing}
                  handRaised={handRaised}
                />
              </div>
              {peers.map((p) => (
                <div key={p.peerId} className="w-full h-full min-h-[220px]">
                  <VideoStreamTile
                    stream={p.stream}
                    name={p.fullName}
                    isHost={p.isHost}
                    micOn={p.micOn}
                    camOn={p.camOn || p.screenSharing}
                    handRaised={p.handRaised}
                    pinned={pinnedPeerId === p.peerId}
                    onTogglePin={() => setPinnedPeerId((prev) => (prev === p.peerId ? null : p.peerId))}
                  />
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right Side Panel (Chat / People / Attendance) */}
        {sidePanel !== 'none' && (
          <aside className="w-80 md:w-96 bg-[#292b2f] border-l border-white/10 flex flex-col shrink-0">
            <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setSidePanel('chat');
                    setUnreadChat(0);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                    sidePanel === 'chat' ? 'bg-primary text-white' : 'text-white/70 hover:bg-white/10'
                  }`}
                >
                  Chat
                </button>
                <button
                  type="button"
                  onClick={() => setSidePanel('people')}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                    sidePanel === 'people' ? 'bg-primary text-white' : 'text-white/70 hover:bg-white/10'
                  }`}
                >
                  Thành viên ({totalCount})
                </button>
                {isHost && (
                  <button
                    type="button"
                    onClick={() => setSidePanel('attendance')}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                      sidePanel === 'attendance' ? 'bg-primary text-white' : 'text-white/70 hover:bg-white/10'
                    }`}
                  >
                    Điểm danh
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSidePanel('none')}
                className="p-1 text-white/60 hover:text-white cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            {/* Tab: Chat */}
            {sidePanel === 'chat' && (
              <>
                <div className="flex-1 overflow-y-auto p-4 space-y-3">
                  {chatMessages.length === 0 ? (
                    <p className="text-xs text-white/50 text-center py-8">
                      Chưa có tin nhắn nào trong buổi học.
                    </p>
                  ) : (
                    chatMessages.map((m) => (
                      <div key={m.id} className="space-y-0.5">
                        <div className="flex items-center gap-1.5 text-[11px]">
                          <strong className={m.isHost ? 'text-rose-300' : 'text-white/90'}>
                            {m.senderName}
                          </strong>
                          {m.isHost && (
                            <span className="px-1.5 py-0.2 rounded bg-primary/30 text-rose-200 text-[9px] font-bold">
                              GV
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-white/85 bg-white/8 rounded-xl px-3 py-2 break-words whitespace-pre-wrap">
                          {m.content}
                        </p>
                      </div>
                    ))
                  )}
                </div>
                <form onSubmit={handleSendChat} className="p-3 border-t border-white/10 flex gap-2">
                  <input
                    type="text"
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder="Gửi tin nhắn cho cả lớp..."
                    className="flex-1 px-3 py-2 rounded-xl bg-[#202124] border border-white/15 text-xs text-white focus:outline-none focus:border-primary"
                  />
                  <button
                    type="submit"
                    disabled={!chatInput.trim()}
                    className="p-2 rounded-xl bg-primary text-white disabled:opacity-40 cursor-pointer"
                  >
                    <Send size={15} />
                  </button>
                </form>
              </>
            )}

            {/* Tab: People + Host Controls */}
            {sidePanel === 'people' && (
              <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
                <div className="p-2.5 rounded-xl bg-white/8 flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-bold truncate">{selfName}</span>
                    {isHost && <span className="px-1.5 py-0.5 rounded bg-primary/30 text-[10px]">Host</span>}
                    {handRaised && <span>✋</span>}
                  </div>
                  <span>{micOn ? <Mic size={14} className="text-emerald-400" /> : <MicOff size={14} className="text-red-400" />}</span>
                </div>

                {sortedPeersForRoster.map((p) => (
                  <div
                    key={p.peerId}
                    className="p-2.5 rounded-xl bg-white/6 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0 flex items-center gap-1.5">
                      {p.handRaised && <span title="Đang giơ tay">✋</span>}
                      <span className="font-semibold truncate">{p.fullName}</span>
                      {p.isHost && <span className="px-1.5 py-0.5 rounded bg-primary/30 text-[10px]">GV</span>}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {isHost && !p.isHost && (
                        <>
                          <button
                            type="button"
                            onClick={() => clientRef.current?.sendHostAction('MUTE_USER', p.peerId)}
                            title="Tắt mic học viên"
                            className="p-1.5 rounded-lg bg-white/10 hover:bg-amber-500/30 text-white/80 cursor-pointer"
                          >
                            <MicOff size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (window.confirm(`Mời "${p.fullName}" ra khỏi phòng học?`)) {
                                clientRef.current?.sendHostAction('KICK_USER', p.peerId);
                              }
                            }}
                            title="Mời ra khỏi phòng"
                            className="p-1.5 rounded-lg bg-white/10 hover:bg-red-500/30 text-red-300 cursor-pointer"
                          >
                            <UserX size={13} />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Tab: Auto-Attendance (Host Only) */}
            {sidePanel === 'attendance' && isHost && (
              <div className="flex-1 flex flex-col min-h-0">
                <div className="p-3 border-b border-white/10 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={loadAttendance}
                    className="text-xs font-bold text-rose-300 hover:underline cursor-pointer"
                  >
                    Làm mới danh sách
                  </button>
                  <button
                    type="button"
                    onClick={() => meetApi.downloadAttendanceCsv(roomCode)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-xs font-bold cursor-pointer"
                  >
                    <Download size={12} /> Xuất CSV
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto p-3 space-y-2">
                  {loadingAttendance ? (
                    <div className="py-10 flex justify-center">
                      <Loader2 size={18} className="animate-spin text-primary" />
                    </div>
                  ) : attendance.length === 0 ? (
                    <p className="text-xs text-white/50 text-center py-6">Chưa có dữ liệu điểm danh.</p>
                  ) : (
                    attendance.map((row) => (
                      <div
                        key={row.userId}
                        className="p-2.5 rounded-xl bg-white/6 space-y-1.5 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-bold truncate">{row.fullName}</div>
                            <div className="text-[10px] text-white/55 truncate">{row.email}</div>
                          </div>
                          <select
                            value={row.attendanceStatus}
                            onChange={async (e) => {
                              try {
                                const updated = await meetApi.updateAttendance(roomCode, row.userId, e.target.value);
                                setAttendance(updated);
                              } catch {
                                // ignore
                              }
                            }}
                            className="px-2 py-1 rounded-lg bg-[#202124] border border-white/20 text-[11px] font-bold text-white"
                          >
                            <option value="PRESENT">Có mặt</option>
                            <option value="LATE">Đi muộn</option>
                            <option value="EXCUSED">Có phép</option>
                            <option value="ABSENT">Vắng</option>
                          </select>
                        </div>
                        <div className="text-[10px] text-white/60">
                          Thời lượng ghi nhận: {Math.max(0, Math.round(row.durationSeconds / 60))} phút
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </aside>
        )}
      </div>

      {/* Bottom Google Meet Control Bar */}
      <footer className="px-4 py-3.5 bg-[#1b1c1f] border-t border-white/10 flex items-center justify-center gap-2.5 md:gap-3 shrink-0 relative">
        {showReactionBar && (
          <div className="absolute bottom-full mb-2 px-3 py-2 rounded-full bg-[#2d2f33] border border-white/15 shadow-2xl flex items-center gap-2">
            {REACTIONS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => {
                  clientRef.current?.sendReaction(emoji);
                  setShowReactionBar(false);
                }}
                className="text-xl hover:scale-125 transition-transform cursor-pointer px-1"
              >
                {emoji}
              </button>
            ))}
          </div>
        )}

        <button
          type="button"
          onClick={toggleMic}
          title="Bật/tắt Micro (Ctrl+D)"
          className={`p-3 rounded-full cursor-pointer transition-colors ${
            micOn ? 'bg-[#3c4043] hover:bg-[#4c5054]' : 'bg-red-600 hover:bg-red-700'
          }`}
        >
          {micOn ? <Mic size={19} /> : <MicOff size={19} />}
        </button>

        <button
          type="button"
          onClick={toggleCam}
          title="Bật/tắt Camera (Ctrl+E)"
          className={`p-3 rounded-full cursor-pointer transition-colors ${
            camOn ? 'bg-[#3c4043] hover:bg-[#4c5054]' : 'bg-red-600 hover:bg-red-700'
          }`}
        >
          {camOn ? <Video size={19} /> : <VideoOff size={19} />}
        </button>

        <button
          type="button"
          onClick={toggleScreenShare}
          title={screenSharing ? 'Dừng chia sẻ màn hình' : 'Chia sẻ màn hình'}
          className={`p-3 rounded-full cursor-pointer transition-colors ${
            screenSharing ? 'bg-sky-500 text-slate-950' : 'bg-[#3c4043] hover:bg-[#4c5054]'
          }`}
        >
          <MonitorUp size={19} />
        </button>

        <button
          type="button"
          onClick={() => {
            const next = !handRaised;
            setHandRaised(next);
            clientRef.current?.sendRaiseHand(next);
          }}
          title={handRaised ? 'Hạ tay xuống' : 'Giơ tay phát biểu'}
          className={`p-3 rounded-full cursor-pointer transition-colors ${
            handRaised ? 'bg-amber-400 text-slate-950' : 'bg-[#3c4043] hover:bg-[#4c5054]'
          }`}
        >
          <Hand size={19} />
        </button>

        <button
          type="button"
          onClick={() => setShowReactionBar((v) => !v)}
          title="Gửi biểu cảm nhanh"
          className={`p-3 rounded-full cursor-pointer transition-colors ${
            showReactionBar ? 'bg-primary' : 'bg-[#3c4043] hover:bg-[#4c5054]'
          }`}
        >
          <Smile size={19} />
        </button>

        <button
          type="button"
          onClick={() => {
            setSidePanel((p) => (p === 'chat' ? 'none' : 'chat'));
            setUnreadChat(0);
          }}
          title="Chat trong phòng"
          className={`p-3 rounded-full cursor-pointer transition-colors relative ${
            sidePanel === 'chat' ? 'bg-primary' : 'bg-[#3c4043] hover:bg-[#4c5054]'
          }`}
        >
          <MessageSquare size={19} />
          {unreadChat > 0 && (
            <span className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-red-600 text-[10px] font-extrabold flex items-center justify-center">
              {unreadChat > 9 ? '9+' : unreadChat}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setSidePanel((p) => (p === 'people' ? 'none' : 'people'))}
          title="Danh sách thành viên"
          className={`p-3 rounded-full cursor-pointer transition-colors relative ${
            sidePanel === 'people' ? 'bg-primary' : 'bg-[#3c4043] hover:bg-[#4c5054]'
          }`}
        >
          <Users size={19} />
          {raisedHandsCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-amber-400 text-slate-950 text-[10px] font-extrabold flex items-center justify-center">
              {raisedHandsCount}
            </span>
          )}
        </button>

        {isHost && (
          <button
            type="button"
            onClick={() => setSidePanel((p) => (p === 'attendance' ? 'none' : 'attendance'))}
            title="Điểm danh tự động"
            className={`p-3 rounded-full cursor-pointer transition-colors ${
              sidePanel === 'attendance' ? 'bg-emerald-600' : 'bg-[#3c4043] hover:bg-[#4c5054]'
            }`}
          >
            <ClipboardCheck size={19} />
          </button>
        )}

        <button
          type="button"
          onClick={() => (isHost ? setShowLeaveConfirm(true) : handleLeaveOnly())}
          title="Rời phòng học"
          className="px-5 py-3 rounded-full bg-red-600 hover:bg-red-700 text-white font-bold inline-flex items-center gap-2 cursor-pointer ml-1"
        >
          <PhoneOff size={19} />
          <span className="hidden sm:inline text-xs">Rời phòng</span>
        </button>
      </footer>

      {/* Host Leave vs End For All Dialog */}
      {showLeaveConfirm && isHost && createPortal(
        <div
          className="fixed inset-0 z-[100] bg-black/65 flex items-center justify-center p-4"
          onClick={() => setShowLeaveConfirm(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-sm w-full rounded-2xl bg-[#2d2f33] border border-white/15 p-6 space-y-4 text-center text-white"
          >
            <h3 className="text-base font-extrabold">Bạn muốn rời hay kết thúc buổi học?</h3>
            <p className="text-xs text-white/70">
              Kết thúc buổi học sẽ đóng phòng cho tất cả học viên và chốt thời lượng điểm danh.
            </p>
            <div className="space-y-2">
              <button
                type="button"
                onClick={handleEndForAll}
                className="w-full py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-extrabold cursor-pointer"
              >
                Kết thúc buổi học cho tất cả
              </button>
              <button
                type="button"
                onClick={handleLeaveOnly}
                className="w-full py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-bold cursor-pointer"
              >
                Chỉ rời phòng (giữ phòng mở)
              </button>
              <button
                type="button"
                onClick={() => setShowLeaveConfirm(false)}
                className="w-full py-2 text-xs text-white/60 hover:text-white cursor-pointer"
              >
                Hủy
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
