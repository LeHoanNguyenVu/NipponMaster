import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  Flame,
  ImagePlus,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  socialApi,
  type SocialAuthor,
  type SocialStory,
  type StoryTheme,
  type StoryType,
} from '../../../api/socialApi';
import { useAuthStore, resolveUserAvatar } from '../../../store/useAuthStore';

interface StoriesBarProps {
  streakDays: number;
  levelDisplay: string;
  onSelectAuthor: (author: SocialAuthor) => void;
}

const THEME_STYLES: Record<StoryTheme, { label: string; bg: string; swatch: string }> = {
  WASHI_CRIMSON: {
    label: 'Hanko Đỏ',
    bg: 'bg-gradient-to-br from-[#8f1d2c] via-[#b02638] to-[#4a0e17]',
    swatch: '#a32132',
  },
  MATCHA_ZEN: {
    label: 'Matcha Zen',
    bg: 'bg-gradient-to-br from-[#1f4d3a] via-[#2f6f54] to-[#132c22]',
    swatch: '#2f6f54',
  },
  INDIGO_NIGHT: {
    label: 'Chàm Đêm',
    bg: 'bg-gradient-to-br from-[#1b294b] via-[#2a4374] to-[#0f172a]',
    swatch: '#2a4374',
  },
  SAKURA_DAWN: {
    label: 'Sakura',
    bg: 'bg-gradient-to-br from-[#b85a77] via-[#d47a93] to-[#6e2d45]',
    swatch: '#c86985',
  },
};

function formatTimeAgo(iso: string): string {
  const diffMin = Math.max(1, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
  if (diffMin < 60) return `${diffMin} phút trước`;
  const diffHr = Math.floor(diffMin / 60);
  return `${diffHr} giờ trước`;
}

export default function StoriesBar({
  streakDays,
  levelDisplay,
  onSelectAuthor,
}: StoriesBarProps) {
  const currentUser = useAuthStore((s) => s.user);
  const myAvatar = resolveUserAvatar(currentUser);

  const [stories, setStories] = useState<SocialStory[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [progress, setProgress] = useState(0);
  const [showCreateModal, setShowCreateModal] = useState(false);

  // Create story modal state
  const [storyType, setStoryType] = useState<StoryType>('STREAK_CHECKIN');
  const [caption, setCaption] = useState('');
  const [bgTheme, setBgTheme] = useState<StoryTheme>('WASHI_CRIMSON');
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [uploadingImg, setUploadingImg] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const viewedIdsRef = useRef<Set<number>>(new Set());

  const loadStories = useCallback(async () => {
    try {
      const list = await socialApi.listStories();
      setStories(list);
    } catch {
      // Nếu backend chưa restart để migrate V41, giữ trống thanh story nhẹ nhàng
      setStories([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStories();
  }, [loadStories]);

  const activeStory = activeIndex !== null ? stories[activeIndex] ?? null : null;

  // Đánh dấu đã xem khi mở story
  useEffect(() => {
    if (!activeStory) return;
    if (activeStory.viewedByMe || viewedIdsRef.current.has(activeStory.id)) return;
    viewedIdsRef.current.add(activeStory.id);
    socialApi
      .markStoryViewed(activeStory.id)
      .then((res) => {
        setStories((prev) =>
          prev.map((s) =>
            s.id === activeStory.id
              ? { ...s, viewedByMe: true, viewCount: res.viewCount }
              : s
          )
        );
      })
      .catch(() => {});
  }, [activeStory]);

  // Thanh tiến trình tự động 5 giây cho mỗi story
  useEffect(() => {
    if (activeIndex === null || !activeStory) return;
    setProgress(0);
    const stepMs = 50;
    const totalMs = 5000;
    const timer = window.setInterval(() => {
      setProgress((prev) => {
        const next = prev + (stepMs / totalMs) * 100;
        if (next >= 100) {
          if (activeIndex < stories.length - 1) {
            setActiveIndex(activeIndex + 1);
          } else {
            setActiveIndex(null);
          }
          return 0;
        }
        return next;
      });
    }, stepMs);
    return () => window.clearInterval(timer);
  }, [activeIndex, activeStory, stories.length]);

  // Đóng viewer bằng phím ESC / điều hướng trái phải
  useEffect(() => {
    if (activeIndex === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveIndex(null);
      else if (e.key === 'ArrowRight') {
        setActiveIndex((idx) => (idx !== null && idx < stories.length - 1 ? idx + 1 : null));
      } else if (e.key === 'ArrowLeft') {
        setActiveIndex((idx) => (idx !== null && idx > 0 ? idx - 1 : idx));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeIndex, stories.length]);

  const handleOpenCreate = () => {
    setStoryType('STREAK_CHECKIN');
    setCaption(`🔥 Duy trì Streak ${streakDays} ngày học tiếng Nhật (${levelDisplay})!`);
    setBgTheme('WASHI_CRIMSON');
    setImageUrl(null);
    setCreateError(null);
    setShowCreateModal(true);
  };

  const handleSelectImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImg(true);
    setCreateError(null);
    try {
      const res = await socialApi.uploadImage(file, 'stories');
      setImageUrl(res.url);
      setStoryType('PHOTO');
    } catch (err: any) {
      setCreateError(err?.response?.data?.message || 'Tải ảnh thất bại (tối đa 5MB)');
    } finally {
      setUploadingImg(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!caption.trim() && !imageUrl) {
      setCreateError('Nhập nội dung check-in hoặc chọn 1 ảnh');
      return;
    }
    setSubmitting(true);
    setCreateError(null);
    try {
      const created = await socialApi.createStory({
        storyType,
        caption: caption.trim() || null,
        imageUrl,
        bgTheme,
        metadata: { streakDays, levelDisplay },
      });
      setStories((prev) => [created, ...prev]);
      setShowCreateModal(false);
      setActiveIndex(0);
    } catch (err: any) {
      setCreateError(err?.response?.data?.message || 'Không thể đăng tin 24h lúc này');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteStory = async (storyId: number) => {
    try {
      await socialApi.deleteStory(storyId);
      setStories((prev) => prev.filter((s) => s.id !== storyId));
      setActiveIndex(null);
    } catch {
      // ignore
    }
  };

  const presets = [
    {
      label: `🔥 Streak ${streakDays} ngày`,
      type: 'STREAK_CHECKIN' as StoryType,
      text: `🔥 Duy trì Streak ${streakDays} ngày học tiếng Nhật (${levelDisplay})!`,
      theme: 'WASHI_CRIMSON' as StoryTheme,
    },
    {
      label: '📰 Đọc báo NHK',
      type: 'MILESTONE' as StoryType,
      text: '📰 Vừa đọc xong 1 bài báo tiếng Nhật hôm nay — thêm được kha khá từ mới!',
      theme: 'MATCHA_ZEN' as StoryTheme,
    },
    {
      label: '🎴 Xong 10 Flashcard',
      type: 'MILESTONE' as StoryType,
      text: '🎴 Đã hoàn thành mục tiêu 10 thẻ Flashcard hôm nay! 頑張ろう！',
      theme: 'INDIGO_NIGHT' as StoryTheme,
    },
  ];

  return (
    <>
      <div
        data-testid="stories-bar"
        className="bg-surface-container-lowest border border-outline-variant/70 shadow-flat-sm px-3 py-2.5"
        style={{ borderRadius: '4px' }}
      >
        <div className="flex items-center gap-3 overflow-x-auto no-scrollbar">
          {/* Nút Check-in 24h của bản thân */}
          <button
            type="button"
            onClick={handleOpenCreate}
            className="flex flex-col items-center gap-1 shrink-0 w-[68px] group cursor-pointer"
          >
            <div className="relative w-12 h-12 rounded-full p-[2px] border-2 border-dashed border-primary/70 group-hover:border-primary transition-colors">
              {myAvatar ? (
                <img
                  src={myAvatar}
                  alt={currentUser?.fullName || 'Bạn'}
                  className="w-full h-full rounded-full object-cover"
                />
              ) : (
                <div className="w-full h-full rounded-full bg-primary/12 text-primary font-bold text-sm flex items-center justify-center font-serif">
                  {(currentUser?.fullName || 'B')[0].toUpperCase()}
                </div>
              )}
              <span className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-primary text-on-primary border-2 border-surface-container-lowest flex items-center justify-center">
                <Plus size={12} strokeWidth={3} />
              </span>
            </div>
            <span className="text-[11px] font-bold text-on-surface truncate w-full text-center">
              Check-in
            </span>
          </button>

          {/* Dải Story 24h */}
          {loading ? (
            <div className="flex items-center gap-2 text-xs text-outline pl-2">
              <Loader2 size={14} className="animate-spin text-primary" />
              <span>Đang tải tin học tập 24h...</span>
            </div>
          ) : stories.length === 0 ? (
            <button
              type="button"
              onClick={handleOpenCreate}
              className="flex items-center gap-2.5 px-3 py-2 bg-surface-container-low/80 border border-outline-variant/50 hover:border-primary/50 transition-colors cursor-pointer text-left"
              style={{ borderRadius: '4px' }}
            >
              <Sparkles size={16} className="text-primary shrink-0" />
              <div>
                <p className="text-xs font-bold text-on-surface">
                  Chia sẻ Study Story 24h đầu tiên hôm nay
                </p>
                <p className="text-[11px] text-outline">
                  Check-in chuỗi Streak {streakDays} ngày hoặc ảnh góc học tiếng Nhật (tự ẩn sau 24h)
                </p>
              </div>
            </button>
          ) : (
            stories.map((story, idx) => {
              const avatar = story.author.avatarUrl;
              const initial = (story.author.fullName || 'U')[0].toUpperCase();
              return (
                <button
                  key={story.id}
                  type="button"
                  onClick={() => setActiveIndex(idx)}
                  className="flex flex-col items-center gap-1 shrink-0 w-[68px] group cursor-pointer"
                >
                  <div
                    className={`w-12 h-12 rounded-full p-[2px] transition-transform group-hover:scale-105 ${
                      story.viewedByMe
                        ? 'border-2 border-outline-variant'
                        : 'border-2 border-primary'
                    }`}
                  >
                    {avatar ? (
                      <img
                        src={avatar}
                        alt={story.author.fullName}
                        className="w-full h-full rounded-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full rounded-full bg-primary/12 text-primary font-bold text-sm flex items-center justify-center font-serif">
                        {initial}
                      </div>
                    )}
                  </div>
                  <span className="text-[11px] font-medium text-on-surface-variant truncate w-full text-center">
                    {story.owner ? 'Tin của bạn' : story.author.fullName.split(' ').slice(-1)[0]}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Modal tạo Story 24h (Portal) */}
      {showCreateModal &&
        createPortal(
          <div
            className="fixed inset-0 z-[200] bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => !submitting && setShowCreateModal(false)}
            role="dialog"
            aria-modal="true"
            aria-label="Tạo Study Story 24h"
          >
            <form
              onSubmit={handleCreateSubmit}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-surface-container-lowest border border-outline-variant shadow-2xl overflow-hidden"
              style={{ borderRadius: '6px' }}
            >
              <div className="flex items-center justify-between px-4 py-3 border-b border-outline-variant/60">
                <div className="flex items-center gap-2">
                  <Flame size={16} className="text-primary" />
                  <h3 className="text-sm font-bold text-on-surface font-serif">
                    Check-in Study Story (24h)
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  aria-label="Đóng"
                  className="p-1 text-outline hover:text-on-surface cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="p-4 space-y-3">
                {/* Preview card */}
                <div
                  className={`relative w-full h-44 rounded overflow-hidden flex items-center justify-center p-5 text-center text-white ${
                    THEME_STYLES[bgTheme].bg
                  }`}
                >
                  {imageUrl && (
                    <img
                      src={imageUrl}
                      alt="Story preview"
                      className="absolute inset-0 w-full h-full object-cover opacity-80"
                    />
                  )}
                  <div className="relative z-10 bg-black/30 backdrop-blur-[1px] px-3.5 py-2.5 rounded">
                    <p className="text-sm font-bold leading-relaxed whitespace-pre-wrap">
                      {caption.trim() || 'Nhập trạng thái học tiếng Nhật hôm nay...'}
                    </p>
                  </div>
                  {imageUrl && (
                    <button
                      type="button"
                      onClick={() => setImageUrl(null)}
                      aria-label="Gỡ ảnh"
                      className="absolute top-2 right-2 z-20 p-1 rounded-full bg-black/60 text-white hover:bg-black cursor-pointer"
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>

                {/* Quick presets */}
                <div className="flex flex-wrap gap-1.5">
                  {presets.map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => {
                        setStoryType(p.type);
                        setCaption(p.text);
                        setBgTheme(p.theme);
                      }}
                      className="px-2.5 py-1 text-[11px] font-semibold bg-surface-container-low border border-outline-variant/60 hover:border-primary hover:text-primary cursor-pointer"
                      style={{ borderRadius: '3px' }}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>

                <textarea
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  maxLength={280}
                  rows={2}
                  placeholder="Hôm nay bạn học được gì? (tối đa 280 ký tự)"
                  className="w-full bg-surface-container-low border border-outline-variant/70 px-3 py-2 text-xs text-on-surface focus:outline-none focus:border-primary resize-none"
                  style={{ borderRadius: '4px' }}
                />

                {/* Theme & photo row */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    {(Object.keys(THEME_STYLES) as StoryTheme[]).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setBgTheme(t)}
                        aria-label={THEME_STYLES[t].label}
                        className={`w-6 h-6 rounded-full cursor-pointer border-2 transition-transform ${
                          bgTheme === t ? 'border-on-surface scale-110' : 'border-transparent'
                        }`}
                        style={{ backgroundColor: THEME_STYLES[t].swatch }}
                      />
                    ))}
                  </div>

                  <div>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleSelectImage}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={uploadingImg}
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-bold border border-outline-variant/70 bg-surface-container-low hover:border-primary text-on-surface cursor-pointer disabled:opacity-50"
                      style={{ borderRadius: '3px' }}
                    >
                      {uploadingImg ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : (
                        <ImagePlus size={13} />
                      )}
                      <span>{imageUrl ? 'Đổi ảnh' : 'Thêm ảnh'}</span>
                    </button>
                  </div>
                </div>

                {createError && (
                  <p className="text-xs text-rose-600 font-medium">{createError}</p>
                )}

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowCreateModal(false)}
                    className="px-3 py-1.5 text-xs font-bold text-on-surface-variant hover:bg-surface-container cursor-pointer"
                    style={{ borderRadius: '3px' }}
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    disabled={submitting || uploadingImg}
                    className="px-4 py-1.5 text-xs font-bold bg-primary text-on-primary hover:opacity-95 cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5"
                    style={{ borderRadius: '3px' }}
                  >
                    {submitting && <Loader2 size={13} className="animate-spin" />}
                    <span>Đăng tin 24h</span>
                  </button>
                </div>
              </div>
            </form>
          </div>,
          document.body
        )}

      {/* Fullscreen Story Viewer Modal (Portal) */}
      {activeIndex !== null &&
        activeStory &&
        createPortal(
          <div
            className="fixed inset-0 z-[210] bg-black/90 flex items-center justify-center p-4"
            onClick={() => setActiveIndex(null)}
            role="dialog"
            aria-modal="true"
            aria-label="Xem Study Story"
          >
            {activeIndex > 0 && (
              <button
                type="button"
                aria-label="Tin trước"
                onClick={(e) => {
                  e.stopPropagation();
                  setActiveIndex(activeIndex - 1);
                }}
                className="hidden sm:flex items-center justify-center w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white mr-4 cursor-pointer"
              >
                <ChevronLeft size={22} />
              </button>
            )}

            <div
              onClick={(e) => e.stopPropagation()}
              className={`relative w-full max-w-[380px] aspect-[9/16] max-h-[86vh] rounded-lg overflow-hidden shadow-2xl flex flex-col justify-between text-white ${
                THEME_STYLES[(activeStory.bgTheme as StoryTheme) || 'WASHI_CRIMSON']?.bg ||
                THEME_STYLES.WASHI_CRIMSON.bg
              }`}
            >
              {activeStory.imageUrl && (
                <img
                  src={activeStory.imageUrl}
                  alt={activeStory.caption || 'Study Story'}
                  className="absolute inset-0 w-full h-full object-cover"
                />
              )}
              <div className="absolute inset-0 bg-gradient-to-b from-black/60 via-transparent to-black/75 pointer-events-none" />

              {/* Progress + Header */}
              <div className="relative z-10 p-3.5 space-y-2.5">
                <div className="flex gap-1">
                  {stories.map((s, i) => (
                    <div
                      key={s.id}
                      className="h-1 flex-1 rounded-full bg-white/30 overflow-hidden"
                    >
                      <div
                        className="h-full bg-white transition-all duration-75"
                        style={{
                          width:
                            i < activeIndex ? '100%' : i === activeIndex ? `${progress}%` : '0%',
                        }}
                      />
                    </div>
                  ))}
                </div>

                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const author = activeStory.author;
                      setActiveIndex(null);
                      onSelectAuthor(author);
                    }}
                    className="flex items-center gap-2 text-left cursor-pointer hover:opacity-90 min-w-0"
                  >
                    {activeStory.author.avatarUrl ? (
                      <img
                        src={activeStory.author.avatarUrl}
                        alt={activeStory.author.fullName}
                        className="w-8 h-8 rounded-full object-cover border border-white/60 shrink-0"
                      />
                    ) : (
                      <div className="w-8 h-8 rounded-full bg-white/20 font-bold text-xs flex items-center justify-center shrink-0">
                        {(activeStory.author.fullName || 'U')[0].toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-bold truncate">{activeStory.author.fullName}</p>
                      <p className="text-[10px] text-white/80 font-mono">
                        {activeStory.author.jlptLevel || 'N5'} · {formatTimeAgo(activeStory.createdAt)}
                      </p>
                    </div>
                  </button>

                  <div className="flex items-center gap-1">
                    {activeStory.owner && (
                      <button
                        type="button"
                        onClick={() => handleDeleteStory(activeStory.id)}
                        aria-label="Xóa tin"
                        className="p-1.5 rounded-full bg-black/40 hover:bg-rose-600 text-white cursor-pointer"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setActiveIndex(null)}
                      aria-label="Đóng"
                      className="p-1.5 rounded-full bg-black/40 hover:bg-black/70 text-white cursor-pointer"
                    >
                      <X size={16} />
                    </button>
                  </div>
                </div>
              </div>

              {/* Center / Bottom caption */}
              <div className="relative z-10 p-5 space-y-3">
                {activeStory.caption && (
                  <p className="text-base font-bold leading-relaxed drop-shadow text-center whitespace-pre-wrap">
                    {activeStory.caption}
                  </p>
                )}
                <div className="flex items-center justify-between text-[11px] text-white/85 pt-2 border-t border-white/20">
                  <span className="inline-flex items-center gap-1 font-mono">
                    <Eye size={13} />
                    {activeStory.viewCount} lượt xem
                  </span>
                  <span className="text-[10px] uppercase tracking-wider font-mono">
                    {activeStory.storyType.replace('_', ' ')}
                  </span>
                </div>
              </div>
            </div>

            {activeIndex < stories.length - 1 && (
              <button
                type="button"
                aria-label="Tin tiếp theo"
                onClick={(e) => {
                  e.stopPropagation();
                  setActiveIndex(activeIndex + 1);
                }}
                className="hidden sm:flex items-center justify-center w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white ml-4 cursor-pointer"
              >
                <ChevronRight size={22} />
              </button>
            )}
          </div>,
          document.body
        )}
    </>
  );
}
