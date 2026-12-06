import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  Flag,
  Heart,
  Loader2,
  MessageCircle,
  Play,
  Plus,
  Send,
  Subtitles,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { socialApi, type ShortVideo, type VideoComment } from '../../../api/socialApi';
import { useAuthStore, resolveUserAvatar } from '../../../store/useAuthStore';
import { formatRelativeTime } from '../../reading/components/NewspaperVisual';
import UploadShortVideoModal from './UploadShortVideoModal';
import ReportModal from './ReportModal';

const FALLBACK_VIDEOS: ShortVideo[] = [
  {
    id: -1,
    author: { id: 101, fullName: 'Minh Quân', jlptLevel: 'N4', role: 'STUDENT' },
    title: 'Chùa Byodoin ở Uji · Từ vựng đền chùa ⛩️',
    videoUrl: 'https://upload.wikimedia.org/wikipedia/commons/a/ac/Japan%2C_Uji_-_Byodoin_2014.webm',
    thumbnailUrl: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ac/Japan%2C_Uji_-_Byodoin_2014.webm/500px-Japan%2C_Uji_-_Byodoin_2014.webm.jpg',
    durationSec: 28,
    jlptTag: 'N4',
    category: 'CULTURE',
    subtitles: [{ startSec: 0, endSec: 28, textJa: 'ここは京都の宇治にある平等院です。十円玉の建物ですよ。', textVi: 'Đây là chùa Byodoin ở Uji, Kyoto — ngôi chùa in trên đồng 10 yên đấy!' }],
    viewCount: 124,
    likeCount: 86,
    commentCount: 0,
    liked: false,
    owner: false,
    createdAt: new Date().toISOString(),
  },
  {
    id: -2,
    author: { id: 102, fullName: 'Sakura Linh', jlptLevel: 'N3', role: 'STUDENT' },
    title: 'Shinkansen ga Tokyo · Nghe thông báo ga 🚅',
    videoUrl: 'https://upload.wikimedia.org/wikipedia/commons/5/59/Shinkansen_N700_Series_Bullet_Train_Tokyo_Station_by_Don_Ramey_Logan.webm',
    thumbnailUrl: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/5/59/Shinkansen_N700_Series_Bullet_Train_Tokyo_Station_by_Don_Ramey_Logan.webm/500px-Shinkansen_N700_Series_Bullet_Train_Tokyo_Station_by_Don_Ramey_Logan.webm.jpg',
    durationSec: 24,
    jlptTag: 'N3',
    category: 'KAIWA',
    subtitles: [{ startSec: 0, endSec: 24, textJa: 'まもなく東京駅を出発します。次は品川に停まります。', textVi: 'Tàu sắp rời ga Tokyo. Điểm dừng tiếp theo là ga Shinagawa.' }],
    viewCount: 215,
    likeCount: 154,
    commentCount: 0,
    liked: false,
    owner: false,
    createdAt: new Date().toISOString(),
  },
];

export default function ReelsStrip() {
  const { user } = useAuthStore();
  const [videos, setVideos] = useState<ShortVideo[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const [showUpload, setShowUpload] = useState(false);
  const [reportingVideoId, setReportingVideoId] = useState<number | null>(null);

  const [muted, setMuted] = useState(false);
  const [showSubs, setShowSubs] = useState(true);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);

  // Comments drawer inside Reels viewer
  const [showComments, setShowComments] = useState(false);
  const [comments, setComments] = useState<VideoComment[]>([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [sendingComment, setSendingComment] = useState(false);

  const stripRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const viewedIdsRef = useRef<Set<number>>(new Set());

  const activeVideo = activeIdx !== null ? videos[activeIdx] : null;

  useEffect(() => {
    let active = true;
    setLoading(true);
    socialApi
      .listVideos({ limit: 12 })
      .then((page) => {
        if (!active) return;
        setVideos(page.items.length > 0 ? page.items : FALLBACK_VIDEOS);
      })
      .catch(() => {
        if (active) setVideos(FALLBACK_VIDEOS);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate, activeIdx]);

  // Ghi nhận lượt xem thật sau 3 giây xem video
  useEffect(() => {
    setShowComments(false);
    setComments([]);
    setCurrentTimeSec(0);
    if (!activeVideo || activeVideo.id <= 0 || viewedIdsRef.current.has(activeVideo.id)) return;
    const vid = activeVideo.id;
    const timer = window.setTimeout(() => {
      viewedIdsRef.current.add(vid);
      socialApi
        .recordVideoView(vid)
        .then((res) => {
          if (res.incremented) {
            setVideos((prev) =>
              prev.map((v) => (v.id === vid ? { ...v, viewCount: res.viewCount } : v))
            );
          }
        })
        .catch(() => {});
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [activeVideo?.id]);

  // Tải bình luận khi mở drawer comment
  useEffect(() => {
    if (!showComments || !activeVideo || activeVideo.id <= 0) return;
    let active = true;
    setLoadingComments(true);
    socialApi
      .listVideoComments(activeVideo.id)
      .then((page) => {
        if (active) setComments(page.items);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingComments(false);
      });
    return () => {
      active = false;
    };
  }, [showComments, activeVideo?.id]);

  useEffect(() => {
    if (activeIdx === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveIdx(null);
      if (showComments) return;
      if ((e.key === 'ArrowRight' || e.key === 'ArrowDown') && activeIdx < videos.length - 1) {
        setActiveIdx(activeIdx + 1);
      }
      if ((e.key === 'ArrowLeft' || e.key === 'ArrowUp') && activeIdx > 0) {
        setActiveIdx(activeIdx - 1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeIdx, videos.length, showComments]);

  const scrollStrip = (dir: 'left' | 'right') => {
    stripRef.current?.scrollBy({ left: dir === 'right' ? 320 : -320, behavior: 'smooth' });
  };

  const handleToggleLike = async (vid: ShortVideo) => {
    if (vid.id <= 0) {
      setVideos((prev) =>
        prev.map((v) =>
          v.id === vid.id
            ? { ...v, liked: !v.liked, likeCount: v.likeCount + (v.liked ? -1 : 1) }
            : v
        )
      );
      return;
    }
    try {
      const res = await socialApi.toggleVideoLike(vid.id);
      setVideos((prev) =>
        prev.map((v) =>
          v.id === vid.id ? { ...v, liked: res.liked, likeCount: res.likeCount } : v
        )
      );
    } catch {}
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeVideo || activeVideo.id <= 0 || !commentText.trim() || sendingComment) return;
    setSendingComment(true);
    try {
      const created = await socialApi.addVideoComment(activeVideo.id, commentText.trim());
      setComments((prev) => [...prev, created]);
      setVideos((prev) =>
        prev.map((v) => (v.id === activeVideo.id ? { ...v, commentCount: v.commentCount + 1 } : v))
      );
      setCommentText('');
    } finally {
      setSendingComment(false);
    }
  };

  const handleDeleteComment = async (commentId: number) => {
    if (!activeVideo) return;
    try {
      await socialApi.deleteVideoComment(commentId);
      setComments((prev) => prev.filter((c) => c.id !== commentId));
      setVideos((prev) =>
        prev.map((v) =>
          v.id === activeVideo.id ? { ...v, commentCount: Math.max(0, v.commentCount - 1) } : v
        )
      );
    } catch {}
  };

  const handleDeleteVideo = async (videoId: number) => {
    if (videoId <= 0) return;
    if (!window.confirm('Bạn có chắc muốn xóa thước phim này?')) return;
    try {
      await socialApi.deleteVideo(videoId);
      setVideos((prev) => prev.filter((v) => v.id !== videoId));
      setActiveIdx(null);
    } catch {}
  };

  const myName = user?.fullName || user?.username || 'Bạn';
  const myAvatarUrl = resolveUserAvatar(user);
  const myInitial = myName.trim()[0]?.toUpperCase() || 'B';

  const activeCue =
    activeVideo?.subtitles?.find(
      (c) => currentTimeSec >= c.startSec && (c.endSec <= 0 || currentTimeSec <= c.endSec)
    ) || activeVideo?.subtitles?.[0];

  return (
    <div className="relative group/strip">
      {/* Horizontal Facebook-style Short Videos Card Grid */}
      <div
        ref={stripRef}
        className="flex gap-2.5 overflow-x-auto no-scrollbar py-0.5 scroll-smooth"
      >
        {/* Card 0: Tạo thước phim ngắn (dùng đúng avatar hiện tại của user) */}
        <button
          type="button"
          onClick={() => setShowUpload(true)}
          className="relative w-[116px] sm:w-[124px] h-[196px] shrink-0 overflow-hidden bg-surface-container-lowest border border-outline-variant/70 shadow-flat-sm flex flex-col cursor-pointer group hover:border-primary/60 transition-colors"
          style={{ borderRadius: '8px' }}
        >
          <div className="h-[60%] w-full bg-surface-container overflow-hidden flex items-center justify-center">
            {myAvatarUrl ? (
              <img
                src={myAvatarUrl}
                alt={myName}
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
              />
            ) : (
              <div className="w-full h-full bg-gradient-to-br from-primary/80 to-primary flex items-center justify-center text-white font-serif font-bold text-3xl">
                {myInitial}
              </div>
            )}
          </div>
          <div className="relative flex-1 bg-surface-container-lowest flex flex-col items-center justify-end pt-5 pb-2.5 px-1.5">
            <span className="absolute -top-4 w-8 h-8 rounded-full bg-primary text-on-primary border-2 border-surface-container-lowest flex items-center justify-center shadow-sm">
              <Plus size={16} strokeWidth={2.5} />
            </span>
            <span className="text-[11px] font-bold text-on-surface text-center leading-tight">
              Tạo thước phim
            </span>
          </div>
        </button>

        {loading && videos.length === 0 ? (
          Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="w-[116px] sm:w-[124px] h-[196px] shrink-0 bg-surface-container animate-pulse border border-outline-variant/40"
              style={{ borderRadius: '8px' }}
            />
          ))
        ) : (
          videos.map((video, idx) => {
            const authorInitial = (video.author.fullName || 'U').trim()[0]?.toUpperCase() || 'U';
            return (
              <button
                key={video.id}
                type="button"
                onClick={() => setActiveIdx(idx)}
                className="relative w-[116px] sm:w-[124px] h-[196px] shrink-0 overflow-hidden bg-[#18181b] border border-outline-variant/60 shadow-flat-sm cursor-pointer group text-left"
                style={{ borderRadius: '8px' }}
              >
                {video.thumbnailUrl ? (
                  <img
                    src={video.thumbnailUrl}
                    alt={video.title}
                    loading="lazy"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                ) : (
                  <video
                    src={video.videoUrl}
                    muted
                    preload="metadata"
                    className="w-full h-full object-cover"
                  />
                )}

                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-black/35" />

                <div className="absolute top-2 left-2 right-2 flex items-center justify-between">
                  {video.author.avatarUrl ? (
                    <img
                      src={video.author.avatarUrl}
                      alt={video.author.fullName}
                      className="w-8 h-8 rounded-full object-cover ring-2 ring-primary ring-offset-1 ring-offset-black/40"
                    />
                  ) : (
                    <span className="w-8 h-8 rounded-full bg-primary text-white text-xs font-bold font-serif flex items-center justify-center ring-2 ring-primary ring-offset-1 ring-offset-black/40 shadow-sm">
                      {authorInitial}
                    </span>
                  )}
                  {video.jlptTag && (
                    <span className="px-1.5 py-0.5 text-[9px] font-mono font-bold bg-black/65 text-white rounded-sm">
                      {video.jlptTag}
                    </span>
                  )}
                </div>

                <span className="absolute inset-0 flex items-center justify-center pointer-events-none">
                  <span className="w-9 h-9 rounded-full bg-black/50 text-white flex items-center justify-center opacity-85 group-hover:opacity-100 group-hover:scale-110 transition-all backdrop-blur-[1px]">
                    <Play size={16} className="ml-0.5 fill-current" />
                  </span>
                </span>

                <div className="absolute bottom-2 left-2 right-2 space-y-0.5">
                  <p className="text-[10px] text-white/85 line-clamp-2 leading-tight drop-shadow-xs">
                    {video.title}
                  </p>
                  <div className="flex items-center justify-between gap-1">
                    <p className="text-[11px] font-bold text-white truncate drop-shadow-xs">
                      {video.author.fullName}
                    </p>
                    <span className="inline-flex items-center gap-0.5 text-[9px] text-white/80 font-mono shrink-0">
                      <Eye size={9} />
                      {video.viewCount}
                    </span>
                  </div>
                </div>
              </button>
            );
          })
        )}
      </div>

      {/* Scroll Left / Right Arrows */}
      <button
        type="button"
        onClick={() => scrollStrip('left')}
        aria-label="Cuộn trái"
        className="hidden sm:flex absolute left-1.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-surface-container-lowest/95 border border-outline-variant shadow-md items-center justify-center text-on-surface hover:text-primary cursor-pointer opacity-0 group-hover/strip:opacity-100 transition-opacity"
      >
        <ChevronLeft size={18} />
      </button>
      <button
        type="button"
        onClick={() => scrollStrip('right')}
        aria-label="Cuộn phải"
        className="hidden sm:flex absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-surface-container-lowest/95 border border-outline-variant shadow-md items-center justify-center text-on-surface hover:text-primary cursor-pointer"
      >
        <ChevronRight size={18} />
      </button>

      {/* Upload Modal */}
      {showUpload && (
        <UploadShortVideoModal
          onClose={() => setShowUpload(false)}
          onUploaded={(created) => {
            setVideos((prev) => [created, ...prev.filter((v) => v.id > 0)]);
            setActiveIdx(0);
          }}
        />
      )}

      {reportingVideoId !== null && (
        <ReportModal
          targetType="VIDEO"
          targetId={reportingVideoId}
          targetLabel="thước phim"
          onClose={() => setReportingVideoId(null)}
        />
      )}

      {/* Fullscreen Portal Reels Viewer Modal */}
      {activeVideo &&
        activeIdx !== null &&
        createPortal(
          <div
            className="fixed inset-0 z-[210] bg-black/92 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 gap-4"
            onClick={() => setActiveIdx(null)}
            role="dialog"
            aria-modal="true"
            aria-label={activeVideo.title}
          >
            <button
              type="button"
              onClick={() => setActiveIdx(null)}
              aria-label="Đóng trình phát video"
              className="absolute top-4 right-4 p-2.5 rounded-full bg-white/15 hover:bg-white/25 text-white cursor-pointer z-20"
            >
              <X size={20} />
            </button>

            {activeIdx > 0 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setActiveIdx(activeIdx - 1);
                }}
                aria-label="Video trước"
                className="hidden sm:flex absolute left-6 p-3 rounded-full bg-white/15 hover:bg-white/25 text-white cursor-pointer z-20"
              >
                <ChevronLeft size={24} />
              </button>
            )}

            {/* Video Stage */}
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-[420px] h-[82vh] max-h-[760px] bg-black rounded-xl overflow-hidden shadow-2xl border border-white/15 flex flex-col justify-center shrink-0"
            >
              <video
                ref={videoRef}
                key={activeVideo.id}
                src={activeVideo.videoUrl}
                poster={activeVideo.thumbnailUrl || undefined}
                autoPlay
                loop
                muted={muted}
                playsInline
                controls
                onTimeUpdate={(e) => setCurrentTimeSec(e.currentTarget.currentTime)}
                className="w-full h-full object-contain bg-black"
              />

              {/* Top Overlay */}
              <div className="absolute top-0 inset-x-0 p-3.5 bg-gradient-to-b from-black/80 to-transparent flex items-center justify-between gap-2 pointer-events-none">
                <div className="flex items-center gap-2.5 min-w-0">
                  {activeVideo.author.avatarUrl ? (
                    <img
                      src={activeVideo.author.avatarUrl}
                      alt={activeVideo.author.fullName}
                      className="w-9 h-9 rounded-full object-cover shrink-0 border border-white/30"
                    />
                  ) : (
                    <span className="w-9 h-9 rounded-full bg-primary text-white font-bold font-serif text-sm flex items-center justify-center shrink-0">
                      {(activeVideo.author.fullName || 'U')[0]}
                    </span>
                  )}
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-bold text-white truncate">
                        {activeVideo.author.fullName}
                      </span>
                      {activeVideo.jlptTag && (
                        <span className="px-1.5 py-0.2 text-[10px] font-mono font-bold bg-primary text-white rounded-xs">
                          {activeVideo.jlptTag}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-white/80 truncate">{activeVideo.title}</p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 pointer-events-auto">
                  <button
                    type="button"
                    onClick={() =>
                      setPlaybackRate((r) => (r === 1 ? 0.75 : r === 0.75 ? 1.25 : 1))
                    }
                    title="Đổi tốc độ nghe tiếng Nhật"
                    className="px-2 py-1 rounded-full bg-black/60 hover:bg-black/80 text-white text-[11px] font-mono font-bold cursor-pointer"
                  >
                    {playbackRate}×
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowSubs((s) => !s)}
                    title="Bật/tắt phụ đề JP–VI"
                    className={`p-1.5 rounded-full cursor-pointer ${
                      showSubs ? 'bg-primary text-white' : 'bg-black/60 text-white/75'
                    }`}
                  >
                    <Subtitles size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setMuted((m) => !m)}
                    title={muted ? 'Bật tiếng' : 'Tắt tiếng'}
                    className="p-1.5 rounded-full bg-black/60 hover:bg-black/80 text-white cursor-pointer"
                  >
                    {muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
                  </button>
                </div>
              </div>

              {/* Right Vertical Action Rail: Like, Comment, Views, Delete */}
              <div className="absolute right-3 bottom-24 flex flex-col items-center gap-3 z-10">
                <div className="flex flex-col items-center gap-0.5">
                  <button
                    type="button"
                    onClick={() => handleToggleLike(activeVideo)}
                    aria-label="Thích thước phim"
                    className={`w-10 h-10 rounded-full flex items-center justify-center backdrop-blur-xs cursor-pointer transition-transform hover:scale-110 ${
                      activeVideo.liked
                        ? 'bg-rose-600 text-white'
                        : 'bg-black/55 text-white hover:bg-black/75'
                    }`}
                  >
                    <Heart size={18} className={activeVideo.liked ? 'fill-current' : ''} />
                  </button>
                  <span className="text-[11px] font-mono font-bold text-white drop-shadow-xs">
                    {activeVideo.likeCount}
                  </span>
                </div>

                {activeVideo.id > 0 && (
                  <div className="flex flex-col items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() => setShowComments((v) => !v)}
                      aria-label="Bình luận thước phim"
                      className={`w-10 h-10 rounded-full flex items-center justify-center backdrop-blur-xs cursor-pointer transition-transform hover:scale-110 ${
                        showComments ? 'bg-primary text-white' : 'bg-black/55 text-white hover:bg-black/75'
                      }`}
                    >
                      <MessageCircle size={18} />
                    </button>
                    <span className="text-[11px] font-mono font-bold text-white drop-shadow-xs">
                      {activeVideo.commentCount}
                    </span>
                  </div>
                )}

                <div className="flex flex-col items-center gap-0.5 text-white/85">
                  <Eye size={16} />
                  <span className="text-[10px] font-mono font-bold">{activeVideo.viewCount}</span>
                </div>

                {activeVideo.owner && activeVideo.id > 0 && (
                  <button
                    type="button"
                    onClick={() => handleDeleteVideo(activeVideo.id)}
                    title="Xóa thước phim của bạn"
                    className="w-9 h-9 rounded-full bg-black/55 hover:bg-rose-600 text-white flex items-center justify-center cursor-pointer"
                  >
                    <Trash2 size={15} />
                  </button>
                )}

                {!activeVideo.owner && activeVideo.id > 0 && (
                  <button
                    type="button"
                    onClick={() => setReportingVideoId(activeVideo.id)}
                    title="Báo cáo thước phim"
                    aria-label="Báo cáo thước phim"
                    className="w-9 h-9 rounded-full bg-black/55 hover:bg-rose-600 text-white flex items-center justify-center cursor-pointer"
                  >
                    <Flag size={14} />
                  </button>
                )}
              </div>

              {/* Bilingual JP/VI Learning Subtitles Overlay */}
              {showSubs && activeCue && (activeCue.textJa || activeCue.textVi) && (
                <div className="absolute bottom-14 left-3 right-14 px-3 py-2 bg-black/70 backdrop-blur-xs rounded-md space-y-0.5 pointer-events-none">
                  {activeCue.textJa && (
                    <p className="font-jp text-xs sm:text-sm font-bold text-white leading-snug">
                      {activeCue.textJa}
                    </p>
                  )}
                  {activeCue.textVi && (
                    <p className="text-[11px] text-amber-200 leading-snug">
                      {activeCue.textVi}
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Side Comments Panel inside Reels Modal */}
            {showComments && activeVideo.id > 0 && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-[340px] h-[82vh] max-h-[760px] bg-surface-container-lowest border border-outline-variant rounded-xl flex flex-col overflow-hidden shadow-2xl"
              >
                <div className="px-4 py-3 border-b border-outline-variant/50 flex items-center justify-between">
                  <span className="text-xs font-bold text-on-surface">
                    Bình luận ({activeVideo.commentCount})
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowComments(false)}
                    className="p-1 text-outline hover:text-on-surface cursor-pointer"
                  >
                    <X size={16} />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
                  {loadingComments ? (
                    <div className="flex items-center gap-2 text-xs text-outline">
                      <Loader2 size={14} className="animate-spin" />
                      <span>Đang tải bình luận...</span>
                    </div>
                  ) : comments.length === 0 ? (
                    <p className="text-xs text-outline italic">Chưa có bình luận nào cho thước phim này.</p>
                  ) : (
                    comments.map((c) => (
                      <div key={c.id} className="space-y-1 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-on-surface">{c.author.fullName}</span>
                          <div className="flex items-center gap-2 text-[10px] text-outline">
                            <span>{formatRelativeTime(c.createdAt, 'vi')}</span>
                            {c.canDelete && (
                              <button
                                type="button"
                                onClick={() => handleDeleteComment(c.id)}
                                className="hover:text-rose-600 cursor-pointer"
                              >
                                Xóa
                              </button>
                            )}
                          </div>
                        </div>
                        <p className="text-on-surface-variant whitespace-pre-wrap break-words leading-relaxed">
                          {c.content}
                        </p>
                      </div>
                    ))
                  )}
                </div>

                <form
                  onSubmit={handleAddComment}
                  className="p-3 border-t border-outline-variant/50 flex items-center gap-2"
                >
                  <input
                    type="text"
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                    maxLength={500}
                    placeholder="Viết bình luận..."
                    className="flex-1 bg-surface-container-low border border-outline-variant/70 px-3 py-2 text-xs text-on-surface focus:outline-none focus:border-primary"
                  />
                  <button
                    type="submit"
                    disabled={!commentText.trim() || sendingComment}
                    className="p-2 bg-primary text-on-primary disabled:opacity-45 cursor-pointer"
                  >
                    {sendingComment ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                  </button>
                </form>
              </div>
            )}

            {activeIdx < videos.length - 1 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setActiveIdx(activeIdx + 1);
                }}
                aria-label="Video tiếp theo"
                className="hidden sm:flex absolute right-6 p-3 rounded-full bg-white/15 hover:bg-white/25 text-white cursor-pointer z-20"
              >
                <ChevronRight size={24} />
              </button>
            )}
          </div>,
          document.body
        )}
    </div>
  );
}
