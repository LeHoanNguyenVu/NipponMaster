import { useRef, useState } from 'react';
import {
  BarChart3,
  Check,
  Globe,
  HelpCircle,
  Image as ImageIcon,
  Loader2,
  NotebookPen,
  Plus,
  Send,
  Users,
  X,
} from 'lucide-react';
import { useAuthStore, resolveUserAvatar } from '../../../store/useAuthStore';
import { useSocialStore } from '../../../store/useSocialStore';
import { socialApi, type PostType, type PostVisibility, type SocialMediaItem, type SocialPost } from '../../../api/socialApi';

const JLPT_OPTIONS = ['STARTER', 'N5', 'N4', 'N3', 'N2', 'N1'];

interface PostComposerProps {
  onPostCreated?: (post: SocialPost) => void;
}

export default function PostComposer({ onPostCreated }: PostComposerProps) {
  const { user } = useAuthStore();
  const { createPost } = useSocialStore();

  const [expanded, setExpanded] = useState(false);
  const [content, setContent] = useState('');
  const [postType, setPostType] = useState<PostType>('TEXT');
  const [jlptTag, setJlptTag] = useState<string>('');
  const [visibility, setVisibility] = useState<PostVisibility>('PUBLIC');
  const [images, setImages] = useState<SocialMediaItem[]>([]);
  const [pollOptions, setPollOptions] = useState<string[]>(['', '']);
  const [correctOptionIdx, setCorrectOptionIdx] = useState<number | null>(null);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const displayName = user?.fullName || user?.username || 'Bạn';
  const myAvatarUrl = resolveUserAvatar(user);
  const initial = displayName.trim()[0]?.toUpperCase() || 'U';

  const openWithPreset = (presetType: PostType) => {
    setPostType(presetType);
    setExpanded(true);
  };

  const handleSelectFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    const remaining = 4 - images.length;
    if (remaining <= 0) {
      setError('Mỗi bài viết chỉ đính kèm tối đa 4 ảnh.');
      return;
    }

    const picked = files.slice(0, remaining);
    setError(null);
    setUploading(true);
    try {
      const uploaded: SocialMediaItem[] = [];
      for (const file of picked) {
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
          throw new Error('Chỉ hỗ trợ ảnh JPEG, PNG hoặc WEBP.');
        }
        if (file.size > 5 * 1024 * 1024) {
          throw new Error('Mỗi ảnh không được vượt quá 5MB.');
        }
        const res = await socialApi.uploadImage(file, 'posts');
        uploaded.push({ url: res.url, alt: file.name });
      }
      setImages((prev) => [...prev, ...uploaded]);
      setExpanded(true);
    } catch (err: any) {
      setError(err?.message || 'Tải ảnh lên thất bại.');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim() || submitting || uploading) return;

    let metadata: Record<string, unknown> | undefined;
    if (postType === 'POLL') {
      const cleaned = pollOptions.map((o) => o.trim()).filter(Boolean);
      if (cleaned.length < 2) {
        setError('Cuộc bình chọn / Mini-quiz cần ít nhất 2 phương án.');
        return;
      }
      metadata = {
        question: content.trim().slice(0, 220),
        options: cleaned.map((text, idx) => ({ idx, text })),
        ...(correctOptionIdx !== null && correctOptionIdx < cleaned.length
          ? { correctOptionIdx }
          : {}),
      };
    }

    setSubmitting(true);
    setError(null);
    try {
      const created = await createPost({
        postType,
        content: content.trim(),
        jlptTag: jlptTag || null,
        topicTag: null,
        visibility,
        mediaUrls: images,
        metadata,
      });
      onPostCreated?.(created);
      setContent('');
      setImages([]);
      setPollOptions(['', '']);
      setCorrectOptionIdx(null);
      setJlptTag('');
      setPostType('TEXT');
      setVisibility('PUBLIC');
      setExpanded(false);
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Không thể đăng bài viết.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="bg-surface-container-lowest border border-outline-variant/70 shadow-flat-sm p-4 space-y-3"
      style={{ borderRadius: '2px' }}
    >
      <input
        ref={fileRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        onChange={handleSelectFiles}
        className="hidden"
      />

      {/* Row 1: Avatar + Input trigger */}
      <div className="flex items-start gap-3">
        {myAvatarUrl ? (
          <img
            src={myAvatarUrl}
            alt={displayName}
            className="w-10 h-10 object-cover shrink-0 border border-outline-variant/60"
            style={{ borderRadius: '2px' }}
          />
        ) : (
          <div
            className="w-10 h-10 bg-primary text-on-primary font-bold flex items-center justify-center shrink-0 font-serif text-sm"
            style={{ borderRadius: '2px' }}
          >
            {initial}
          </div>
        )}

        {!expanded ? (
          <button
            type="button"
            onClick={() => setExpanded(true)}
            className="flex-1 text-left px-3.5 py-2.5 bg-surface-container-low hover:bg-surface-container border border-outline-variant/50 text-sm text-on-surface-variant transition-colors cursor-pointer"
            style={{ borderRadius: '2px' }}
          >
            {displayName} ơi, hôm nay bạn học được từ mới hay có câu hỏi tiếng Nhật nào không?
          </button>
        ) : (
          <form onSubmit={handleSubmit} className="flex-1 space-y-3 min-w-0">
            <textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              rows={4}
              maxLength={3000}
              autoFocus
              placeholder="Chia sẻ nhật ký tiếng Nhật, mẹo nhớ Kanji, hoặc đặt câu hỏi cho cộng đồng..."
              className="w-full bg-surface-container-low border border-outline-variant/70 p-3 text-sm text-on-surface placeholder:text-outline focus:outline-none focus:border-primary resize-y"
              style={{ borderRadius: '2px' }}
            />

            {/* Preview ảnh đã tải */}
            {images.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {images.map((img, idx) => (
                  <div key={img.url} className="relative aspect-square border border-outline-variant/60 overflow-hidden bg-surface-container">
                    <img src={img.url} alt={img.alt || ''} className="w-full h-full object-cover" />
                    <button
                      type="button"
                      onClick={() => setImages((prev) => prev.filter((_, i) => i !== idx))}
                      aria-label="Xóa ảnh"
                      className="absolute top-1 right-1 p-1 bg-black/65 text-white hover:bg-rose-600 cursor-pointer"
                      style={{ borderRadius: '2px' }}
                    >
                      <X size={12} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Bộ soạn Poll / Mini-Quiz tiếng Nhật (2-4 phương án) */}
            {postType === 'POLL' && (
              <div
                className="p-3 bg-surface-container-low/80 border border-outline-variant/70 space-y-2"
                style={{ borderRadius: '3px' }}
              >
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-bold text-primary inline-flex items-center gap-1">
                    <BarChart3 size={13} />
                    Phương án bình chọn / Mini-Quiz (2–4 lựa chọn)
                  </span>
                  <span className="text-outline">Bấm ✓ để đánh dấu đáp án đúng (tùy chọn)</span>
                </div>
                <div className="space-y-1.5">
                  {pollOptions.map((opt, idx) => {
                    const isCorrect = correctOptionIdx === idx;
                    return (
                      <div key={idx} className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setCorrectOptionIdx(isCorrect ? null : idx)}
                          title={isCorrect ? 'Bỏ đánh dấu đáp án đúng' : 'Đánh dấu là đáp án đúng (chế độ Quiz)'}
                          className={`w-7 h-7 shrink-0 border flex items-center justify-center cursor-pointer transition-colors ${
                            isCorrect
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-surface-container-lowest text-outline border-outline-variant/70 hover:border-emerald-500 hover:text-emerald-600'
                          }`}
                          style={{ borderRadius: '2px' }}
                        >
                          <Check size={13} />
                        </button>
                        <input
                          type="text"
                          value={opt}
                          onChange={(e) =>
                            setPollOptions((prev) =>
                              prev.map((v, i) => (i === idx ? e.target.value : v))
                            )
                          }
                          maxLength={140}
                          placeholder={`Lựa chọn ${idx + 1}...`}
                          className="flex-1 bg-surface-container-lowest border border-outline-variant/70 px-2.5 py-1.5 text-xs text-on-surface focus:outline-none focus:border-primary"
                          style={{ borderRadius: '2px' }}
                        />
                        {pollOptions.length > 2 && (
                          <button
                            type="button"
                            onClick={() => {
                              setPollOptions((prev) => prev.filter((_, i) => i !== idx));
                              if (correctOptionIdx === idx) setCorrectOptionIdx(null);
                              else if (correctOptionIdx !== null && correctOptionIdx > idx) {
                                setCorrectOptionIdx(correctOptionIdx - 1);
                              }
                            }}
                            aria-label="Xóa lựa chọn"
                            className="p-1 text-outline hover:text-rose-600 cursor-pointer"
                          >
                            <X size={13} />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
                {pollOptions.length < 4 && (
                  <button
                    type="button"
                    onClick={() => setPollOptions((prev) => [...prev, ''])}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-primary hover:underline cursor-pointer"
                  >
                    <Plus size={12} />
                    <span>Thêm lựa chọn</span>
                  </button>
                )}
              </div>
            )}

            {/* Tags & Quyền riêng tư */}
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <select
                value={jlptTag}
                onChange={(e) => setJlptTag(e.target.value)}
                aria-label="Chọn cấp độ JLPT"
                className="bg-surface-container-low border border-outline-variant/60 px-2.5 py-1.5 text-xs text-on-surface focus:outline-none focus:border-primary"
                style={{ borderRadius: '2px' }}
              >
                <option value="">Cấp độ JLPT (tùy chọn)</option>
                {JLPT_OPTIONS.map((lv) => (
                  <option key={lv} value={lv}>
                    {lv}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => setVisibility((v) => (v === 'PUBLIC' ? 'FRIENDS' : 'PUBLIC'))}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-surface-container-low border border-outline-variant/60 text-on-surface-variant hover:text-on-surface cursor-pointer"
                style={{ borderRadius: '2px' }}
              >
                {visibility === 'PUBLIC' ? <Globe size={13} /> : <Users size={13} />}
                <span>{visibility === 'PUBLIC' ? 'Công khai' : 'Chỉ bạn bè'}</span>
              </button>

              <span className="ml-auto text-[11px] font-mono text-outline">
                {content.length}/3000
              </span>
            </div>

            {error && (
              <div className="text-xs text-rose-700 bg-rose-500/10 border border-rose-500/25 px-3 py-2">
                {error}
              </div>
            )}

            <div className="flex items-center justify-between pt-2 border-t border-outline-variant/40">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  disabled={uploading || images.length >= 4}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-on-surface-variant hover:bg-surface-container hover:text-primary cursor-pointer disabled:opacity-40"
                  style={{ borderRadius: '2px' }}
                >
                  {uploading ? <Loader2 size={14} className="animate-spin" /> : <ImageIcon size={14} className="text-emerald-600" />}
                  <span>Ảnh ({images.length}/4)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPostType((t) => (t === 'QUESTION' ? 'TEXT' : 'QUESTION'))}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold cursor-pointer ${
                    postType === 'QUESTION'
                      ? 'bg-primary/10 text-primary'
                      : 'text-on-surface-variant hover:bg-surface-container'
                  }`}
                  style={{ borderRadius: '2px' }}
                >
                  <HelpCircle size={14} />
                  <span>Hỏi đáp</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPostType((t) => (t === 'POLL' ? 'TEXT' : 'POLL'))}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold cursor-pointer ${
                    postType === 'POLL'
                      ? 'bg-primary/10 text-primary'
                      : 'text-on-surface-variant hover:bg-surface-container'
                  }`}
                  style={{ borderRadius: '2px' }}
                >
                  <BarChart3 size={14} />
                  <span>Trắc nghiệm</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setExpanded(false);
                    setError(null);
                  }}
                  className="px-3 py-1.5 text-xs font-semibold text-on-surface-variant hover:bg-surface-container cursor-pointer"
                  style={{ borderRadius: '2px' }}
                >
                  Thu gọn
                </button>
                <button
                  type="submit"
                  disabled={!content.trim() || submitting || uploading}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 bg-primary text-on-primary text-xs font-bold hover:opacity-95 disabled:opacity-45 cursor-pointer shadow-flat-sm"
                  style={{ borderRadius: '2px' }}
                >
                  {submitting ? <Loader2 size={14} className="animate-spin" /> : <Send size={13} />}
                  <span>Đăng bài</span>
                </button>
              </div>
            </div>
          </form>
        )}
      </div>

      {/* Quick composer action bar (khi đang thu gọn — giống Facebook) */}
      {!expanded && (
        <div className="grid grid-cols-4 gap-1 pt-2 border-t border-outline-variant/40">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="flex items-center justify-center gap-1.5 py-2 text-xs font-semibold text-on-surface-variant hover:bg-surface-container transition-colors cursor-pointer"
            style={{ borderRadius: '2px' }}
          >
            <ImageIcon size={15} className="text-emerald-600" />
            <span className="truncate">Ảnh</span>
          </button>
          <button
            type="button"
            onClick={() => openWithPreset('POLL')}
            className="flex items-center justify-center gap-1.5 py-2 text-xs font-semibold text-on-surface-variant hover:bg-surface-container transition-colors cursor-pointer"
            style={{ borderRadius: '2px' }}
          >
            <BarChart3 size={15} className="text-sky-600" />
            <span className="truncate">Trắc nghiệm</span>
          </button>
          <button
            type="button"
            onClick={() => openWithPreset('QUESTION')}
            className="flex items-center justify-center gap-1.5 py-2 text-xs font-semibold text-on-surface-variant hover:bg-surface-container transition-colors cursor-pointer"
            style={{ borderRadius: '2px' }}
          >
            <HelpCircle size={15} className="text-amber-600" />
            <span className="truncate">Hỏi đáp</span>
          </button>
          <button
            type="button"
            onClick={() => openWithPreset('TEXT')}
            className="flex items-center justify-center gap-1.5 py-2 text-xs font-semibold text-on-surface-variant hover:bg-surface-container transition-colors cursor-pointer"
            style={{ borderRadius: '2px' }}
          >
            <NotebookPen size={15} className="text-primary" />
            <span className="truncate">Nhật ký</span>
          </button>
        </div>
      )}
    </div>
  );
}
