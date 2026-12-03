import { useEffect, useRef, useState } from 'react';
import { CornerDownRight, Loader2, Send, Trash2, X } from 'lucide-react';
import { useSocialStore } from '../../../store/useSocialStore';
import type { SocialComment } from '../../../api/socialApi';
import { formatRelativeTime } from '../../reading/components/NewspaperVisual';

interface CommentSectionProps {
  postId: number;
}

function AuthorAvatar({ name, avatarUrl, size = 'sm' }: { name: string; avatarUrl?: string | null; size?: 'sm' | 'xs' }) {
  const cls = size === 'xs' ? 'w-6 h-6 text-[10px]' : 'w-8 h-8 text-xs';
  const letter = (name || 'U').trim()[0]?.toUpperCase() || 'U';
  if (avatarUrl) {
    return (
      <img
        src={avatarUrl}
        alt={name}
        className={`${cls} object-cover shrink-0 border border-outline-variant/60`}
        style={{ borderRadius: '2px' }}
      />
    );
  }
  return (
    <div
      className={`${cls} bg-primary/15 text-primary font-bold flex items-center justify-center shrink-0 border border-primary/25 font-serif`}
      style={{ borderRadius: '2px' }}
    >
      {letter}
    </div>
  );
}

export default function CommentSection({ postId }: CommentSectionProps) {
  const { commentsByPost, loadComments, addComment, removeComment } = useSocialStore();
  const state = commentsByPost[postId];
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState<{ id: number; authorName: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!state?.loaded && !state?.isLoading) {
      loadComments(postId);
    }
  }, [postId, state?.loaded, state?.isLoading, loadComments]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || submitting) return;
    setSubmitting(true);
    setErr(null);
    try {
      await addComment(postId, trimmed, replyTo?.id ?? null);
      setText('');
      setReplyTo(null);
    } catch (error: any) {
      setErr(error?.message || 'Không thể gửi bình luận.');
    } finally {
      setSubmitting(false);
    }
  };

  const startReply = (comment: SocialComment) => {
    setReplyTo({ id: comment.id, authorName: comment.author.fullName });
    setTimeout(() => inputRef.current?.focus(), 0);
  };

  return (
    <div className="border-t border-outline-variant/50 bg-surface-container-low/50 px-4 py-3 space-y-3">
      {state?.isLoading && !state.loaded ? (
        <div className="flex items-center gap-2 text-xs text-outline py-2">
          <Loader2 size={14} className="animate-spin" />
          <span>Đang tải bình luận...</span>
        </div>
      ) : (
        <div className="space-y-3">
          {(state?.items || []).length === 0 ? (
            <p className="text-xs text-outline italic">Chưa có bình luận nào. Hãy là người đầu tiên chia sẻ suy nghĩ!</p>
          ) : (
            (state?.items || []).map((comment) => (
              <div key={comment.id} className="space-y-2">
                <div className="flex items-start gap-2.5">
                  <AuthorAvatar name={comment.author.fullName} avatarUrl={comment.author.avatarUrl} />
                  <div className="flex-1 min-w-0">
                    <div
                      className="bg-surface-container-lowest border border-outline-variant/50 px-3 py-2"
                      style={{ borderRadius: '2px' }}
                    >
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-bold text-on-surface">{comment.author.fullName}</span>
                        {comment.author.role === 'TEACHER' && (
                          <span className="px-1.5 py-0.2 text-[9px] font-bold bg-amber-500/15 text-amber-800 border border-amber-500/30">
                            Sensei
                          </span>
                        )}
                        {comment.author.jlptLevel && (
                          <span className="px-1.5 py-0.2 text-[9px] font-mono font-bold bg-primary/10 text-primary">
                            {comment.author.jlptLevel}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-on-surface mt-1 whitespace-pre-wrap break-words leading-relaxed">
                        {comment.content}
                      </p>
                    </div>
                    <div className="flex items-center gap-3 mt-1 pl-1 text-[11px] text-outline">
                      <span>{formatRelativeTime(comment.createdAt, 'vi')}</span>
                      <button
                        type="button"
                        onClick={() => startReply(comment)}
                        className="font-semibold hover:text-primary cursor-pointer"
                      >
                        Phản hồi
                      </button>
                      {comment.canDelete && (
                        <button
                          type="button"
                          onClick={() => removeComment(postId, comment.id)}
                          className="inline-flex items-center gap-0.5 hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 size={11} />
                          Xóa
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Replies cấp 2 */}
                {comment.replies.length > 0 && (
                  <div className="ml-8 pl-3 border-l-2 border-outline-variant/50 space-y-2">
                    {comment.replies.map((reply) => (
                      <div key={reply.id} className="flex items-start gap-2">
                        <AuthorAvatar name={reply.author.fullName} avatarUrl={reply.author.avatarUrl} size="xs" />
                        <div className="flex-1 min-w-0">
                          <div
                            className="bg-surface-container-lowest border border-outline-variant/40 px-2.5 py-1.5"
                            style={{ borderRadius: '2px' }}
                          >
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-xs font-bold text-on-surface">{reply.author.fullName}</span>
                              {reply.author.jlptLevel && (
                                <span className="px-1 py-0.2 text-[9px] font-mono font-bold bg-primary/10 text-primary">
                                  {reply.author.jlptLevel}
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-on-surface mt-0.5 whitespace-pre-wrap break-words leading-relaxed">
                              {reply.content}
                            </p>
                          </div>
                          <div className="flex items-center gap-3 mt-0.5 pl-1 text-[10px] text-outline">
                            <span>{formatRelativeTime(reply.createdAt, 'vi')}</span>
                            <button
                              type="button"
                              onClick={() => startReply(comment)}
                              className="font-semibold hover:text-primary cursor-pointer"
                            >
                              Phản hồi
                            </button>
                            {reply.canDelete && (
                              <button
                                type="button"
                                onClick={() => removeComment(postId, reply.id)}
                                className="inline-flex items-center gap-0.5 hover:text-rose-600 cursor-pointer"
                              >
                                <Trash2 size={10} />
                                Xóa
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))
          )}

          {state?.hasMore && (
            <button
              type="button"
              onClick={() => loadComments(postId, true)}
              disabled={state.isLoading}
              className="text-xs font-semibold text-primary hover:underline cursor-pointer disabled:opacity-50"
            >
              {state.isLoading ? 'Đang tải...' : 'Xem thêm bình luận'}
            </button>
          )}
        </div>
      )}

      {/* Form nhập bình luận / phản hồi */}
      <form onSubmit={handleSubmit} className="space-y-1.5 pt-1">
        {replyTo && (
          <div className="flex items-center justify-between text-[11px] text-primary bg-primary/8 px-2.5 py-1 border border-primary/20">
            <span className="inline-flex items-center gap-1">
              <CornerDownRight size={12} />
              Đang phản hồi <strong>{replyTo.authorName}</strong>
            </span>
            <button
              type="button"
              onClick={() => setReplyTo(null)}
              className="text-outline hover:text-on-surface cursor-pointer"
              aria-label="Hủy phản hồi"
            >
              <X size={13} />
            </button>
          </div>
        )}
        {err && <p className="text-[11px] text-rose-600">{err}</p>}
        <div className="flex items-center gap-2">
          <input
            ref={inputRef}
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={1000}
            placeholder={replyTo ? `Trả lời ${replyTo.authorName}...` : 'Viết bình luận bằng tiếng Việt hoặc tiếng Nhật...'}
            className="flex-1 bg-surface-container-lowest border border-outline-variant/70 px-3 py-2 text-xs text-on-surface placeholder:text-outline focus:outline-none focus:border-primary"
            style={{ borderRadius: '2px' }}
          />
          <button
            type="submit"
            disabled={!text.trim() || submitting}
            aria-label="Gửi bình luận"
            className="px-3 py-2 bg-primary text-on-primary text-xs font-bold inline-flex items-center gap-1 hover:opacity-95 disabled:opacity-40 cursor-pointer shrink-0"
            style={{ borderRadius: '2px' }}
          >
            {submitting ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
          </button>
        </div>
      </form>
    </div>
  );
}
