import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Bookmark,
  CheckCircle2,
  Flag,
  Globe,
  Loader2,
  MessageCircle,
  MoreHorizontal,
  Pencil,
  Pin,
  Sparkles,
  ThumbsUp,
  Trash2,
  Users,
  XCircle,
} from 'lucide-react';
import type { ScreenType } from '../../../App';
import type { PostVisibility, ReactionType, SocialAuthor, SocialPost } from '../../../api/socialApi';
import { useSocialStore } from '../../../store/useSocialStore';
import { formatRelativeTime } from '../../reading/components/NewspaperVisual';
import CommentSection from './CommentSection';
import ImageLightboxModal from './ImageLightboxModal';
import ReportModal from './ReportModal';

interface PostCardProps {
  post: SocialPost;
  onClickTag?: (type: 'jlpt' | 'topic', value: string) => void;
  onClickAuthor?: (author: SocialAuthor) => void;
  onNavigate?: (screen: ScreenType) => void;
}

const TOPIC_LABELS: Record<string, string> = {
  QA: '#HỏiĐáp',
  TIP: '#MẹoHọc',
  STUDY_LOG: '#NhậtKýJP',
  CULTURE: '#VănHóa',
  MILESTONE: '#ThànhTích',
};

const REACTION_ORDER: ReactionType[] = ['LIKE', 'LOVE', 'HAHA', 'SAD', 'WOW', 'ANGRY'];

const REACTION_META: Record<
  ReactionType,
  { label: string; emoji: string; colorCls: string }
> = {
  LIKE: { label: 'Thích', emoji: '👍', colorCls: 'text-sky-600 font-bold' },
  LOVE: { label: 'Yêu thích', emoji: '❤️', colorCls: 'text-rose-600 font-bold' },
  HAHA: { label: 'Haha', emoji: '😂', colorCls: 'text-amber-600 font-bold' },
  SAD: { label: 'Buồn', emoji: '😢', colorCls: 'text-amber-600 font-bold' },
  WOW: { label: 'Wow', emoji: '😮', colorCls: 'text-amber-600 font-bold' },
  ANGRY: { label: 'Phẫn nộ', emoji: '😡', colorCls: 'text-orange-600 font-bold' },
};

function hasKanji(text: string): boolean {
  return /[\u4E00-\u9FAF\u3400-\u4DBF]/.test(text);
}

export default function PostCard({ post, onClickTag, onClickAuthor, onNavigate }: PostCardProps) {
  const {
    reactToPost,
    toggleSavePost,
    votePoll,
    updatePost,
    deletePost,
    loadFurigana,
    furiganaByPost,
  } = useSocialStore();

  const [showComments, setShowComments] = useState(false);
  const [showReactionPicker, setShowReactionPicker] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
  const [showReportModal, setShowReportModal] = useState(false);
  const [votingOption, setVotingOption] = useState<number | null>(null);
  const [pollError, setPollError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    if (!showMenu) return;
    const onOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setShowMenu(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowMenu(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onKey);
    };
  }, [showMenu]);

  // Furigana toggle
  const [showFurigana, setShowFurigana] = useState(false);
  const [loadingFurigana, setLoadingFurigana] = useState(false);

  // Inline edit
  const [isEditing, setIsEditing] = useState(false);
  const [editContent, setEditContent] = useState(post.content);
  const [savingEdit, setSavingEdit] = useState(false);

  const canShowFurigana = hasKanji(post.content);
  const furiganaLines = furiganaByPost[post.id];

  const handleToggleFurigana = async () => {
    if (showFurigana) {
      setShowFurigana(false);
      return;
    }
    if (!furiganaLines) {
      setLoadingFurigana(true);
      try {
        await loadFurigana(post.id);
      } catch {
        setLoadingFurigana(false);
        return;
      }
      setLoadingFurigana(false);
    }
    setShowFurigana(true);
  };

  const handleSaveEdit = async () => {
    if (!editContent.trim() || savingEdit) return;
    setSavingEdit(true);
    setActionError(null);
    try {
      await updatePost(post.id, {
        content: editContent.trim(),
        jlptTag: post.jlptTag ?? null,
        topicTag: post.topicTag ?? null,
        visibility: (post.visibility as PostVisibility) || 'PUBLIC',
      });
      setIsEditing(false);
      setShowFurigana(false);
    } catch (err: any) {
      setActionError(err?.response?.data?.message || 'Không thể lưu chỉnh sửa bài viết.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDelete = async () => {
    setShowMenu(false);
    if (!window.confirm('Bạn có chắc muốn xóa bài viết này?')) return;
    setActionError(null);
    try {
      await deletePost(post.id);
    } catch (err: any) {
      setActionError(err?.response?.data?.message || 'Không thể xóa bài viết lúc này.');
    }
  };

  const activeReaction = post.myReaction ? REACTION_META[post.myReaction] : null;
  const authorInitial = (post.author.fullName || 'U').trim()[0]?.toUpperCase() || 'U';
  const activeReactionTypes = REACTION_ORDER.filter(
    (k) => (post.reactionCounts?.[k] || 0) > 0
  );

  return (
    <article
      className="bg-surface-container-lowest border border-outline-variant/70 shadow-flat-sm"
      style={{ borderRadius: '2px' }}
    >
      {/* Pinned banner */}
      {post.pinned && (
        <div className="px-4 py-1.5 bg-primary/8 border-b border-primary/15 flex items-center gap-1.5 text-[11px] font-bold text-primary">
          <Pin size={12} />
          <span>Ghim từ NipponMaster</span>
        </div>
      )}

      {/* Header */}
      <div className="px-4 pt-3.5 pb-2 flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => onClickAuthor?.(post.author)}
            className="shrink-0 cursor-pointer hover:opacity-90 transition-opacity"
            title={`Xem trang cá nhân ${post.author.fullName}`}
          >
            {post.author.avatarUrl ? (
              <img
                src={post.author.avatarUrl}
                alt={post.author.fullName}
                className="w-10 h-10 object-cover border border-outline-variant/60"
                style={{ borderRadius: '2px' }}
              />
            ) : (
              <div
                className="w-10 h-10 bg-primary/15 text-primary font-bold flex items-center justify-center font-serif text-sm border border-primary/25"
                style={{ borderRadius: '2px' }}
              >
                {authorInitial}
              </div>
            )}
          </button>

          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => onClickAuthor?.(post.author)}
                className="text-sm font-bold text-on-surface hover:text-primary hover:underline leading-tight cursor-pointer text-left"
              >
                {post.author.fullName}
              </button>
              {post.author.role === 'TEACHER' && (
                <span className="px-1.5 py-0.5 text-[10px] font-bold bg-amber-500/15 text-amber-800 border border-amber-500/30">
                  Sensei
                </span>
              )}
              {post.author.role === 'ADMIN' && (
                <span className="px-1.5 py-0.5 text-[10px] font-bold bg-primary/12 text-primary border border-primary/25">
                  Admin
                </span>
              )}
              {post.author.jlptLevel && post.author.role !== 'ADMIN' && (
                <span className="px-1.5 py-0.5 text-[10px] font-mono font-bold bg-surface-container text-on-surface-variant border border-outline-variant/50">
                  {post.author.jlptLevel}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 text-[11px] text-outline mt-0.5 flex-wrap">
              <span>{formatRelativeTime(post.createdAt, 'vi')}</span>
              <span>·</span>
              <span className="inline-flex items-center gap-0.5" title={post.visibility === 'FRIENDS' ? 'Chỉ bạn bè' : 'Công khai'}>
                {post.visibility === 'FRIENDS' ? <Users size={11} /> : <Globe size={11} />}
              </span>
              {post.jlptTag && (
                <button
                  type="button"
                  onClick={() => onClickTag?.('jlpt', post.jlptTag!)}
                  className="px-1.5 py-0.2 bg-primary/10 text-primary font-mono font-bold text-[10px] hover:bg-primary/20 cursor-pointer"
                >
                  #{post.jlptTag}
                </button>
              )}
              {post.topicTag && (
                <button
                  type="button"
                  onClick={() => onClickTag?.('topic', post.topicTag!)}
                  className="px-1.5 py-0.2 bg-surface-container text-on-surface-variant font-semibold text-[10px] hover:text-primary cursor-pointer"
                >
                  {TOPIC_LABELS[post.topicTag] || `#${post.topicTag}`}
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Right actions: Furigana + Menu */}
        <div ref={menuRef} className="flex items-center gap-1 shrink-0 relative">
          {canShowFurigana && !isEditing && (
            <button
              type="button"
              onClick={handleToggleFurigana}
              disabled={loadingFurigana}
              title="Bật/tắt phiên âm Hiragana (Furigana) cho chữ Kanji"
              className={`px-2 py-1 text-[11px] font-bold border transition-colors cursor-pointer inline-flex items-center gap-1 ${
                showFurigana
                  ? 'bg-primary text-on-primary border-primary'
                  : 'bg-surface-container-low text-on-surface-variant border-outline-variant/60 hover:border-primary hover:text-primary'
              }`}
              style={{ borderRadius: '2px' }}
            >
              {loadingFurigana ? <Loader2 size={12} className="animate-spin" /> : <span className="font-jp">あ</span>}
              <span className="hidden sm:inline">Furigana</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowMenu((v) => !v)}
            aria-label="Tùy chọn bài viết"
            className="p-1.5 text-outline hover:text-on-surface hover:bg-surface-container cursor-pointer"
            style={{ borderRadius: '2px' }}
          >
            <MoreHorizontal size={16} />
          </button>

          {showMenu && (
            <div
              className="absolute right-0 top-8 z-30 w-44 bg-surface-container-lowest border border-outline-variant shadow-lg py-1 text-xs"
              style={{ borderRadius: '2px' }}
            >
              <button
                type="button"
                onClick={() => {
                  setShowMenu(false);
                  toggleSavePost(post.id);
                }}
                className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-surface-container text-on-surface cursor-pointer"
              >
                <Bookmark size={13} />
                <span>{post.saved ? 'Bỏ lưu bài viết' : 'Lưu bài viết'}</span>
              </button>
              {post.owner ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setShowMenu(false);
                      setEditContent(post.content);
                      setIsEditing(true);
                    }}
                    className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-surface-container text-on-surface cursor-pointer"
                  >
                    <Pencil size={13} />
                    <span>Chỉnh sửa</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDelete}
                    className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-rose-500/10 text-rose-600 cursor-pointer"
                  >
                    <Trash2 size={13} />
                    <span>Xóa bài viết</span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setShowMenu(false);
                    setShowReportModal(true);
                  }}
                  className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-rose-500/10 text-rose-600 cursor-pointer"
                >
                  <Flag size={13} />
                  <span>Báo cáo bài viết</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Content / Inline Edit */}
      <div className="px-4 pb-3">
        {isEditing ? (
          <div className="space-y-2">
            <textarea
              value={editContent}
              onChange={(e) => setEditContent(e.target.value)}
              rows={4}
              maxLength={3000}
              className="w-full bg-surface-container-low border border-outline-variant p-2.5 text-sm text-on-surface focus:outline-none focus:border-primary"
              style={{ borderRadius: '2px' }}
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsEditing(false)}
                className="px-3 py-1 text-xs font-semibold text-on-surface-variant hover:bg-surface-container cursor-pointer"
                style={{ borderRadius: '2px' }}
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={handleSaveEdit}
                disabled={savingEdit || !editContent.trim()}
                className="px-3 py-1 bg-primary text-on-primary text-xs font-bold hover:opacity-95 disabled:opacity-45 cursor-pointer"
                style={{ borderRadius: '2px' }}
              >
                {savingEdit ? 'Đang lưu...' : 'Lưu thay đổi'}
              </button>
            </div>
          </div>
        ) : showFurigana && furiganaLines ? (
          <div className="text-sm text-on-surface leading-[2.1] space-y-1 font-jp break-words">
            {furiganaLines.map((line, lineIdx) => (
              <p key={lineIdx} className="min-h-[1rem]">
                {line.map((tk, tkIdx) =>
                  tk.r ? (
                    <ruby key={tkIdx} className="mx-[1px]">
                      {tk.s}
                      <rt className="text-[10px] text-primary font-normal select-none">{tk.r}</rt>
                    </ruby>
                  ) : (
                    <span key={tkIdx}>{tk.s}</span>
                  )
                )}
              </p>
            ))}
          </div>
        ) : (
          <p className="text-sm text-on-surface whitespace-pre-wrap break-words leading-relaxed">
            {post.content}
          </p>
        )}

        {/* Interactive Poll / Mini-Quiz Tiếng Nhật */}
        {post.postType === 'POLL' && post.pollSummary && post.pollSummary.options.length > 0 && (
          <div
            className="mt-3 p-3 bg-surface-container-low/80 border border-outline-variant/70 space-y-2"
            style={{ borderRadius: '4px' }}
          >
            <div className="flex items-center justify-between text-[11px] text-outline">
              <span className="inline-flex items-center gap-1 font-bold text-primary uppercase tracking-wider">
                <BarChart3 size={12} />
                {post.pollSummary.quizMode ? 'Mini-Quiz Tiếng Nhật' : 'Bình chọn cộng đồng'}
              </span>
              <span className="font-mono">{post.pollSummary.totalVotes} lượt chọn</span>
            </div>

            <div className="space-y-1.5">
              {post.pollSummary.options.map((opt) => {
                const summary = post.pollSummary!;
                const hasVoted = summary.myVoteOptionIdx !== null && summary.myVoteOptionIdx !== undefined;
                const isMyChoice = summary.myVoteOptionIdx === opt.idx;
                const showResults = hasVoted || post.owner;
                const isCorrect = summary.correctOptionIdx === opt.idx;
                const isWrongChoice =
                  hasVoted &&
                  summary.quizMode &&
                  isMyChoice &&
                  summary.correctOptionIdx !== null &&
                  summary.correctOptionIdx !== undefined &&
                  summary.correctOptionIdx !== opt.idx;
                const disabled =
                  votingOption !== null || (summary.quizMode && hasVoted);

                return (
                  <button
                    key={opt.idx}
                    type="button"
                    disabled={disabled}
                    onClick={async () => {
                      setPollError(null);
                      setVotingOption(opt.idx);
                      try {
                        await votePoll(post.id, opt.idx);
                      } catch (err: any) {
                        setPollError(err?.response?.data?.message || 'Không thể ghi nhận bình chọn');
                      } finally {
                        setVotingOption(null);
                      }
                    }}
                    className={`relative w-full text-left overflow-hidden border px-3 py-2 text-xs transition-colors cursor-pointer disabled:cursor-default ${
                      isCorrect && showResults
                        ? 'border-emerald-500/70 bg-emerald-500/10'
                        : isWrongChoice
                          ? 'border-rose-500/70 bg-rose-500/10'
                          : isMyChoice
                            ? 'border-primary bg-primary/8'
                            : 'border-outline-variant/60 bg-surface-container-lowest hover:border-primary/60'
                    }`}
                    style={{ borderRadius: '3px' }}
                  >
                    {showResults && (
                      <div
                        className={`absolute inset-y-0 left-0 transition-all duration-300 pointer-events-none ${
                          isCorrect
                            ? 'bg-emerald-500/20'
                            : isWrongChoice
                              ? 'bg-rose-500/15'
                              : 'bg-primary/12'
                        }`}
                        style={{ width: `${opt.percent}%` }}
                      />
                    )}
                    <div className="relative z-10 flex items-center justify-between gap-2">
                      <span className="font-medium text-on-surface flex items-center gap-1.5">
                        {showResults && isCorrect && (
                          <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />
                        )}
                        {isWrongChoice && (
                          <XCircle size={14} className="text-rose-600 shrink-0" />
                        )}
                        <span>{opt.text}</span>
                      </span>
                      {showResults && (
                        <span className="font-mono font-bold text-[11px] text-on-surface-variant shrink-0">
                          {opt.percent}%
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            {pollError && <p className="text-[11px] text-rose-600 font-medium">{pollError}</p>}
          </div>
        )}

        {actionError && (
          <p className="mt-2 text-xs text-rose-600 font-medium">{actionError}</p>
        )}

        {/* Shared Learning Resource Card (Bài báo Luyện Đọc / Kanji / Ngữ pháp) */}
        {post.postType === 'RESOURCE_SHARE' && post.metadata && Boolean(post.metadata.resourceType) && (
          <div
            className="mt-3 p-3.5 bg-surface-container-low border border-outline-variant/70 border-l-4 border-l-primary flex items-center justify-between gap-3"
            style={{ borderRadius: '3px' }}
          >
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-1.5">
                <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-primary">
                  <BookOpen size={12} />
                  {String(post.metadata.resourceType) === 'READING'
                    ? 'Bài báo Luyện Đọc'
                    : String(post.metadata.resourceType) === 'KANJI'
                      ? 'Thẻ Kanji'
                      : 'Tài liệu học tập'}
                </span>
                {Boolean(post.metadata.jlptLevel) && (
                  <span className="px-1.5 py-0.5 text-[10px] font-mono font-bold bg-primary/10 text-primary">
                    {String(post.metadata.jlptLevel)}
                  </span>
                )}
              </div>
              <p className="text-sm font-bold text-on-surface font-jp truncate">
                {String(post.metadata.title || 'Tài liệu tiếng Nhật')}
              </p>
              {Boolean(post.metadata.subtitle) && (
                <p className="text-xs text-on-surface-variant line-clamp-2">
                  {String(post.metadata.subtitle)}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                const rType = String(post.metadata?.resourceType || '');
                const rId = post.metadata?.resourceId;
                if (rType === 'READING') {
                  if (rId) {
                    try {
                      sessionStorage.setItem('nippon_reading_open_version', String(rId));
                    } catch {}
                  }
                  if (onNavigate) onNavigate('reading');
                  else window.location.hash = '#/reading';
                } else if (rType === 'KANJI') {
                  if (onNavigate) onNavigate('kanji');
                  else window.location.hash = '#/kanji';
                } else if (onNavigate) {
                  onNavigate('grammar');
                }
              }}
              className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold bg-primary text-on-primary hover:opacity-95 cursor-pointer"
              style={{ borderRadius: '3px' }}
            >
              <span>Mở học ngay</span>
              <ArrowRight size={13} />
            </button>
          </div>
        )}

        {/* Nút "Hỏi Sensei AI" trên bài Hỏi đáp */}
        {(post.postType === 'QUESTION' || post.topicTag === 'QA') && !isEditing && (
          <div className="mt-2.5 flex justify-end">
            <button
              type="button"
              onClick={() => {
                window.dispatchEvent(
                  new CustomEvent('nippon:ask-sensei', {
                    detail: {
                      context: `Câu hỏi trên Bảng tin (${post.jlptTag || 'Tiếng Nhật'})`,
                      prompt: `Hãy giúp mình giải thích câu hỏi tiếng Nhật sau một cách dễ hiểu kèm ví dụ:\n\n${post.content}`,
                    },
                  })
                );
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-bold bg-primary/10 text-primary border border-primary/25 hover:bg-primary hover:text-on-primary transition-colors cursor-pointer"
              style={{ borderRadius: '3px' }}
            >
              <Sparkles size={12} />
              <span>Hỏi Sensei AI</span>
            </button>
          </div>
        )}
      </div>

      {/* Media Grid (1 ảnh hiển thị trọn khung chuẩn Facebook không cắt đầu; 2-4 ảnh dạng lưới đều) */}
      {post.mediaUrls.length > 0 && (
        post.mediaUrls.length === 1 ? (
          <div className="px-4 pb-3">
            <button
              type="button"
              onClick={() => setLightboxIdx(0)}
              className="w-full overflow-hidden border border-outline-variant/50 bg-surface-container/70 flex items-center justify-center cursor-pointer group"
              style={{ borderRadius: '2px' }}
            >
              <img
                src={post.mediaUrls[0].url}
                alt={post.mediaUrls[0].alt || 'Ảnh bài viết'}
                loading="lazy"
                className="w-full max-h-[520px] object-contain transition-transform duration-300 group-hover:scale-[1.01]"
              />
            </button>
          </div>
        ) : (
          <div className="px-4 pb-3 grid grid-cols-2 gap-1.5">
            {post.mediaUrls.map((img, idx) => (
              <button
                key={img.url + idx}
                type="button"
                onClick={() => setLightboxIdx(idx)}
                className={`overflow-hidden border border-outline-variant/50 bg-surface-container cursor-pointer group ${
                  post.mediaUrls.length === 3 && idx === 0 ? 'col-span-2 aspect-[16/9]' : 'aspect-[4/3]'
                }`}
                style={{ borderRadius: '2px' }}
              >
                <img
                  src={img.url}
                  alt={img.alt || `Ảnh ${idx + 1}`}
                  loading="lazy"
                  className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                />
              </button>
            ))}
          </div>
        )
      )}

      {/* Stats Summary Row */}
      {(post.reactionCount > 0 || post.commentCount > 0) && (
        <div className="px-4 py-1.5 flex items-center justify-between text-xs text-outline border-t border-outline-variant/30">
          <div className="flex items-center gap-1.5">
            {post.reactionCount > 0 && (
              <>
                <span className="inline-flex items-center -space-x-0.5 text-sm">
                  {activeReactionTypes.map((t) => (
                    <span key={t}>{REACTION_META[t]?.emoji}</span>
                  ))}
                </span>
                <span className="font-mono text-on-surface-variant">{post.reactionCount}</span>
              </>
            )}
          </div>
          {post.commentCount > 0 && (
            <button
              type="button"
              onClick={() => setShowComments((v) => !v)}
              className="hover:underline cursor-pointer"
            >
              {post.commentCount} bình luận
            </button>
          )}
        </div>
      )}

      {/* Action Bar (Icon-only floating Reaction pill kiểu Facebook + Comment + Save) */}
      <div className="px-2 py-1 border-t border-outline-variant/40 grid grid-cols-3 gap-1 relative">
        <div
          className="relative"
          onMouseEnter={() => setShowReactionPicker(true)}
          onMouseLeave={() => setShowReactionPicker(false)}
        >
          {showReactionPicker && (
            <div className="absolute bottom-full left-0 pb-2 z-40">
              <div
                className="flex items-center gap-1 px-2 py-1.5 rounded-full bg-surface-container-lowest border border-outline-variant/80 w-max whitespace-nowrap"
                style={{ boxShadow: '0 6px 20px rgba(0, 0, 0, 0.16)' }}
              >
                {REACTION_ORDER.map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => {
                      setShowReactionPicker(false);
                      reactToPost(post.id, type);
                    }}
                    title={REACTION_META[type].label}
                    aria-label={REACTION_META[type].label}
                    className={`w-9 h-9 rounded-full flex items-center justify-center text-xl leading-none transition-transform duration-150 hover:scale-125 cursor-pointer ${
                      post.myReaction === type
                        ? 'bg-primary/15 ring-2 ring-primary/40'
                        : 'hover:bg-surface-container'
                    }`}
                  >
                    {REACTION_META[type].emoji}
                  </button>
                ))}
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={() => reactToPost(post.id, post.myReaction || 'LIKE')}
            className={`w-full py-2 flex items-center justify-center gap-1.5 text-xs hover:bg-surface-container transition-colors cursor-pointer ${
              activeReaction ? activeReaction.colorCls : 'text-on-surface-variant font-semibold'
            }`}
            style={{ borderRadius: '2px' }}
          >
            {activeReaction ? (
              <span className="text-sm leading-none">{activeReaction.emoji}</span>
            ) : (
              <ThumbsUp size={15} />
            )}
            <span>{activeReaction ? activeReaction.label : 'Thích'}</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => setShowComments((v) => !v)}
          className={`w-full py-2 flex items-center justify-center gap-1.5 text-xs font-semibold hover:bg-surface-container transition-colors cursor-pointer ${
            showComments ? 'text-primary' : 'text-on-surface-variant'
          }`}
          style={{ borderRadius: '2px' }}
        >
          <MessageCircle size={15} />
          <span>Bình luận</span>
        </button>

        <button
          type="button"
          onClick={() => toggleSavePost(post.id)}
          className={`w-full py-2 flex items-center justify-center gap-1.5 text-xs font-semibold hover:bg-surface-container transition-colors cursor-pointer ${
            post.saved ? 'text-primary' : 'text-on-surface-variant'
          }`}
          style={{ borderRadius: '2px' }}
        >
          <Bookmark size={15} className={post.saved ? 'fill-current' : ''} />
          <span>{post.saved ? 'Đã lưu' : 'Lưu bài'}</span>
        </button>
      </div>

      {showComments && <CommentSection postId={post.id} />}

      {lightboxIdx !== null && (
        <ImageLightboxModal
          images={post.mediaUrls}
          index={lightboxIdx}
          onChangeIndex={setLightboxIdx}
          onClose={() => setLightboxIdx(null)}
        />
      )}

      {showReportModal && (
        <ReportModal
          targetType="POST"
          targetId={post.id}
          targetLabel="bài viết"
          onClose={() => setShowReportModal(false)}
        />
      )}
    </article>
  );
}
