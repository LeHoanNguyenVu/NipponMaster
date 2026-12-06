import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Film,
  ImagePlus,
  Loader2,
  MessageCircle,
  Minus,
  Send,
  Smile,
  X,
} from 'lucide-react';
import {
  socialApi,
  type ChatMessage,
  type FriendUser,
  type UploadedChatMedia,
} from '../../../api/socialApi';
import ImageLightboxModal from './ImageLightboxModal';

interface MiniChatDockProps {
  openFriends: FriendUser[];
  unreadByFriend: Record<number, number>;
  expandSignalByFriend: Record<number, number>;
  onCloseFriend: (friendId: number) => void;
  onMarkedRead: (friendId: number) => void;
}

const CHAT_EMOJIS = [
  '👍', '❤️', '😂', '😮', '😢', '😡', '🔥', '✨',
  '🎉', '👏', '🙏', '💪', '🙌', '🥳', '🤝', '💡',
  '📚', '📝', '🎧', '🌸', '🇯🇵', '⛩️', '🗻', '🍜',
  '🍵', '🐱', '🐶', '👋',
];

function formatMsgTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

function MiniChatWindow({
  friend,
  unreadCount,
  expandSignal,
  onClose,
  onMarkedRead,
}: {
  friend: FriendUser;
  unreadCount: number;
  expandSignal: number;
  onClose: () => void;
  onMarkedRead: (friendId: number) => void;
}) {
  const [minimized, setMinimized] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [nextCursor, setNextCursor] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [draft, setDraft] = useState('');
  const [pendingMedia, setPendingMedia] = useState<UploadedChatMedia | null>(null);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [lightboxImageUrl, setLightboxImageUrl] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const windowRef = useRef<HTMLDivElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const prevLastMsgIdRef = useRef<number | null>(null);
  const stickToBottomRef = useRef<boolean>(true);
  const onMarkedReadRef = useRef(onMarkedRead);
  const minimizedRef = useRef(minimized);
  const unreadRef = useRef(unreadCount);

  const scrollToBottom = useCallback((smooth = false) => {
    requestAnimationFrame(() => {
      const el = scrollContainerRef.current;
      if (!el) return;
      if (smooth) {
        el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
      } else {
        el.scrollTop = el.scrollHeight;
      }
    });
  }, []);

  useEffect(() => {
    onMarkedReadRef.current = onMarkedRead;
  }, [onMarkedRead]);

  useEffect(() => {
    minimizedRef.current = minimized;
  }, [minimized]);

  useEffect(() => {
    unreadRef.current = unreadCount;
  }, [unreadCount]);

  // Tự mở rộng lại khung chat nếu đang thu nhỏ mà có tin nhắn mới đến
  useEffect(() => {
    if (expandSignal > 0) {
      setMinimized(false);
      stickToBottomRef.current = true;
      scrollToBottom(false);
    }
  }, [expandSignal, scrollToBottom]);

  const markReadNow = useCallback(() => {
    if (unreadRef.current <= 0) return;
    socialApi
      .markChatRead(friend.id)
      .then(() => onMarkedReadRef.current(friend.id))
      .catch(() => {});
  }, [friend.id]);

  // Chỉ chạy tải ngầm — tuyệt đối không bật lại spinner loading khi Alt-Tab hay poll định kỳ
  const fetchLatest = useCallback(
    async (isInitial = false) => {
      try {
        const page = await socialApi.listChatMessages(friend.id, null, 30);
        setMessages((prev) => {
          if (isInitial || prev.length === 0) return page.items;
          const map = new Map<number, ChatMessage>();
          for (const m of prev) map.set(m.id, m);
          for (const m of page.items) map.set(m.id, m);
          return Array.from(map.values()).sort((a, b) => a.id - b.id);
        });
        if (isInitial) {
          setHasMore(page.hasMore);
          setNextCursor(page.nextCursor);
        }
        setError(null);
        // Chỉ tự đánh dấu đã đọc khi người dùng đang focus trực tiếp trong khung chat
        const isFocusedInside =
          !minimizedRef.current &&
          document.hasFocus() &&
          windowRef.current?.contains(document.activeElement);
        if (isFocusedInside && page.items.some((m) => !m.fromMe && !m.read)) {
          socialApi
            .markChatRead(friend.id)
            .then(() => onMarkedReadRef.current(friend.id))
            .catch(() => {});
        }
      } catch (err: any) {
        if (isInitial) {
          setError(err?.response?.data?.message || 'Không thể tải tin nhắn với bạn học này.');
        }
      } finally {
        if (isInitial) setLoading(false);
      }
    },
    [friend.id]
  );

  // Chỉ bật loading lần đầu khi mở mới friend.id; poll ngầm mỗi 4s không bao giờ gây nháy
  // shortcut: polling 4s when chat window is open; upgrade to STOMP WebSocket above 500 concurrent users
  useEffect(() => {
    setLoading(true);
    prevLastMsgIdRef.current = null;
    stickToBottomRef.current = true;
    fetchLatest(true);

    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible' && !minimizedRef.current) {
        fetchLatest(false);
      }
    }, 4000);

    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible' && !minimizedRef.current) {
        fetchLatest(false);
      }
    };
    document.addEventListener('visibilitychange', onFocusOrVisible);
    window.addEventListener('focus', onFocusOrVisible);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
      window.removeEventListener('focus', onFocusOrVisible);
    };
  }, [fetchLatest]);

  // Tự cuộn ngay tới tin nhắn mới nhất khi mở khung chat, mở rộng lại, hoặc có tin mới đến
  const lastMsgId = messages.length > 0 ? messages[messages.length - 1].id : null;
  useEffect(() => {
    if (minimized || loading || lastMsgId === null) return;
    const isFirstPaint = prevLastMsgIdRef.current === null;
    if (isFirstPaint || lastMsgId !== prevLastMsgIdRef.current) {
      stickToBottomRef.current = true;
      scrollToBottom(!isFirstPaint);
      prevLastMsgIdRef.current = lastMsgId;
    }
  }, [lastMsgId, minimized, loading, scrollToBottom]);

  // Khi vừa tải xong lần đầu hoặc mở lại từ trạng thái thu nhỏ -> cuộn thẳng xuống tin mới nhất
  useEffect(() => {
    if (!minimized && !loading) {
      stickToBottomRef.current = true;
      scrollToBottom(false);
    }
  }, [minimized, loading, scrollToBottom]);

  const handleLoadOlder = async () => {
    if (!hasMore || !nextCursor || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const page = await socialApi.listChatMessages(friend.id, nextCursor, 30);
      setMessages((prev) => {
        const ids = new Set(prev.map((m) => m.id));
        const older = page.items.filter((m) => !ids.has(m.id));
        return [...older, ...prev];
      });
      setHasMore(page.hasMore);
      setNextCursor(page.nextCursor);
    } finally {
      setLoadingOlder(false);
    }
  };

  const handleSelectMedia = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const isVideo = file.type.startsWith('video/');
    const isImage = file.type.startsWith('image/');
    if (!isImage && !isVideo) {
      setError('Chỉ hỗ trợ gửi ảnh (JPEG, PNG, WEBP) hoặc video (MP4, WebM).');
      return;
    }
    if (isImage && file.size > 5 * 1024 * 1024) {
      setError('Ảnh gửi trong chat không được vượt quá 5MB.');
      return;
    }
    if (isVideo && file.size > 30 * 1024 * 1024) {
      setError('Video gửi trong chat không được vượt quá 30MB.');
      return;
    }

    setUploadingMedia(true);
    setError(null);
    try {
      const uploaded = await socialApi.uploadChatMedia(file);
      setPendingMedia(uploaded);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Tải ảnh/video thất bại.');
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if ((!text && !pendingMedia) || sending || uploadingMedia) return;
    setSending(true);
    setError(null);
    try {
      const sent = await socialApi.sendChatMessage(
        friend.id,
        text,
        pendingMedia ? { mediaType: pendingMedia.mediaType, mediaUrl: pendingMedia.url } : null
      );
      setMessages((prev) => (prev.some((m) => m.id === sent.id) ? prev : [...prev, sent]));
      setDraft('');
      setPendingMedia(null);
      setShowEmojiPicker(false);
      markReadNow();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Gửi tin nhắn thất bại.');
    } finally {
      setSending(false);
    }
  };

  const handleInsertEmoji = (emoji: string) => {
    setDraft((prev) => (prev + emoji).slice(0, 1000));
    inputRef.current?.focus();
  };

  const initial = (friend.fullName || 'U')[0].toUpperCase();

  return (
    <>
      <div
        ref={windowRef}
        onMouseDown={markReadNow}
        onFocus={markReadNow}
        data-testid={`mini-chat-${friend.id}`}
        className="w-[310px] sm:w-[332px] bg-surface-container-lowest border border-outline-variant shadow-2xl flex flex-col overflow-hidden"
        style={{ borderRadius: '6px 6px 0 0' }}
      >
        {/* Header */}
        <div className="px-3 py-2 bg-primary text-on-primary flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setMinimized((v) => !v)}
            className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
          >
            <div className="relative shrink-0">
              {friend.avatarUrl ? (
                <img
                  src={friend.avatarUrl}
                  alt={friend.fullName}
                  className="w-7 h-7 rounded-full object-cover border border-white/50"
                />
              ) : (
                <div className="w-7 h-7 rounded-full bg-white/20 text-white font-bold text-xs flex items-center justify-center font-serif">
                  {initial}
                </div>
              )}
              <span
                className={`absolute bottom-0 right-0 w-2 h-2 rounded-full border border-primary ${
                  friend.online ? 'bg-emerald-400' : 'bg-white/40'
                }`}
              />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <p className="text-xs font-bold truncate leading-tight">{friend.fullName}</p>
                {unreadCount > 0 && (
                  <span
                    className="w-2.5 h-2.5 rounded-full bg-rose-400 ring-2 ring-white shrink-0"
                    aria-label={`${unreadCount} tin nhắn mới`}
                  />
                )}
              </div>
              <p className="text-[10px] text-white/80 font-mono">
                {friend.jlptLevel || 'N5'} · {friend.online ? 'Đang hoạt động' : 'Ngoại tuyến'}
              </p>
            </div>
          </button>

          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={() => setMinimized((v) => !v)}
              aria-label={minimized ? 'Mở rộng chat' : 'Thu nhỏ chat'}
              className="p-1 hover:bg-white/15 rounded cursor-pointer"
            >
              <Minus size={14} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng khung chat"
              className="p-1 hover:bg-white/15 rounded cursor-pointer"
            >
              <X size={14} />
            </button>
          </div>
        </div>

        {/* Body */}
        {!minimized && (
          <>
            <div
              ref={scrollContainerRef}
              onScroll={() => {
                const el = scrollContainerRef.current;
                if (!el) return;
                stickToBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
              }}
              className="h-[300px] overflow-y-auto p-3 space-y-2.5 bg-surface-container-low/50"
            >
              {hasMore && (
                <div className="text-center pb-1">
                  <button
                    type="button"
                    disabled={loadingOlder}
                    onClick={handleLoadOlder}
                    className="text-[11px] font-bold text-primary hover:underline cursor-pointer disabled:opacity-50"
                  >
                    {loadingOlder ? 'Đang tải...' : 'Xem tin nhắn cũ hơn'}
                  </button>
                </div>
              )}

              {loading ? (
                <div className="h-full flex items-center justify-center text-outline text-xs gap-1.5">
                  <Loader2 size={14} className="animate-spin text-primary" />
                  <span>Đang tải hội thoại...</span>
                </div>
              ) : messages.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center px-4 gap-1.5 text-outline">
                  <MessageCircle size={22} className="text-primary/50" />
                  <p className="text-xs font-medium text-on-surface-variant">
                    Bắt đầu trò chuyện với {friend.fullName}
                  </p>
                  <p className="text-[11px]">
                    Thử chào bằng tiếng Nhật: 「こんにちは！一緒に勉強しましょう！」
                  </p>
                </div>
              ) : (
                messages.map((m) => (
                  <div
                    key={m.id}
                    className={`flex flex-col ${m.fromMe ? 'items-end' : 'items-start'}`}
                  >
                    {m.mediaUrl && m.mediaType === 'IMAGE' && (
                      <button
                        type="button"
                        onClick={() => setLightboxImageUrl(m.mediaUrl!)}
                        className="mb-1 max-w-[82%] overflow-hidden rounded border border-outline-variant/60 bg-surface-container cursor-pointer"
                      >
                        <img
                          src={m.mediaUrl}
                          alt="Ảnh tin nhắn"
                          loading="lazy"
                          onLoad={() => {
                            if (stickToBottomRef.current) scrollToBottom(false);
                          }}
                          className="max-h-48 w-auto object-cover"
                        />
                      </button>
                    )}

                    {m.mediaUrl && m.mediaType === 'VIDEO' && (
                      <div className="mb-1 max-w-[85%] overflow-hidden rounded border border-outline-variant/60 bg-black">
                        <video
                          src={m.mediaUrl}
                          controls
                          preload="metadata"
                          playsInline
                          onLoadedMetadata={() => {
                            if (stickToBottomRef.current) scrollToBottom(false);
                          }}
                          className="max-h-52 w-full"
                        />
                      </div>
                    )}

                    {m.content && (
                      <div
                        className={`max-w-[82%] px-3 py-1.5 text-xs leading-relaxed whitespace-pre-wrap break-words ${
                          m.fromMe
                            ? 'bg-primary text-on-primary'
                            : 'bg-surface-container-lowest border border-outline-variant/60 text-on-surface'
                        }`}
                        style={{
                          borderRadius: m.fromMe
                            ? '10px 10px 2px 10px'
                            : '10px 10px 10px 2px',
                        }}
                      >
                        {m.content}
                      </div>
                    )}

                    <span className="text-[9px] text-outline mt-0.5 px-1 font-mono">
                      {formatMsgTime(m.createdAt)}
                    </span>
                  </div>
                ))
              )}
            </div>

            {error && (
              <div className="px-3 py-1 bg-rose-500/10 text-rose-700 text-[11px] border-t border-rose-500/20">
                {error}
              </div>
            )}

            {/* Preview ảnh/video sắp gửi (gọn, không hiện dung lượng MB) */}
            {pendingMedia && (
              <div className="px-2.5 py-2 bg-surface-container-low border-t border-outline-variant/60 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  {pendingMedia.mediaType === 'IMAGE' ? (
                    <img
                      src={pendingMedia.url}
                      alt="Preview"
                      className="w-11 h-11 rounded object-cover border border-outline-variant/60 shrink-0"
                    />
                  ) : (
                    <div className="w-11 h-11 rounded bg-on-surface text-surface flex items-center justify-center shrink-0">
                      <Film size={18} />
                    </div>
                  )}
                  <p className="text-[11px] font-bold text-on-surface truncate">
                    {pendingMedia.mediaType === 'IMAGE' ? 'Ảnh sẵn sàng gửi' : 'Video sẵn sàng gửi'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPendingMedia(null)}
                  aria-label="Gỡ tệp đính kèm"
                  className="p-1 text-outline hover:text-rose-600 cursor-pointer"
                >
                  <X size={14} />
                </button>
              </div>
            )}

            {/* Emoji Picker Popover */}
            {showEmojiPicker && (
              <div className="px-2.5 py-2 bg-surface-container-lowest border-t border-outline-variant/60 grid grid-cols-7 gap-1">
                {CHAT_EMOJIS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => handleInsertEmoji(emoji)}
                    className="h-7 rounded hover:bg-surface-container flex items-center justify-center text-base leading-none cursor-pointer transition-transform hover:scale-110"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            )}

            {/* Input bar: Media + Emoji + Text + Send */}
            <form
              onSubmit={handleSend}
              className="p-2 bg-surface-container-lowest border-t border-outline-variant/60 flex items-center gap-1"
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"
                onChange={handleSelectMedia}
                className="hidden"
              />
              <button
                type="button"
                disabled={uploadingMedia || sending}
                onClick={() => fileInputRef.current?.click()}
                aria-label="Gửi ảnh hoặc video"
                title="Gửi ảnh / video"
                className="p-1.5 text-on-surface-variant hover:text-primary hover:bg-surface-container cursor-pointer disabled:opacity-45 shrink-0"
                style={{ borderRadius: '4px' }}
              >
                {uploadingMedia ? (
                  <Loader2 size={15} className="animate-spin text-primary" />
                ) : (
                  <ImagePlus size={15} />
                )}
              </button>

              <button
                type="button"
                onClick={() => setShowEmojiPicker((v) => !v)}
                aria-label="Chọn biểu tượng cảm xúc"
                title="Icon / Emoji"
                className={`p-1.5 hover:bg-surface-container cursor-pointer shrink-0 ${
                  showEmojiPicker ? 'text-primary bg-primary/10' : 'text-on-surface-variant hover:text-primary'
                }`}
                style={{ borderRadius: '4px' }}
              >
                <Smile size={15} />
              </button>

              <input
                ref={inputRef}
                type="text"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onFocus={markReadNow}
                maxLength={1000}
                placeholder="Nhắn tin..."
                className="flex-1 min-w-0 bg-surface-container-low border border-outline-variant/60 px-2.5 py-1.5 text-xs text-on-surface focus:outline-none focus:border-primary"
                style={{ borderRadius: '4px' }}
              />
              <button
                type="submit"
                disabled={(!draft.trim() && !pendingMedia) || sending || uploadingMedia}
                aria-label="Gửi tin nhắn"
                className="p-1.5 bg-primary text-on-primary hover:opacity-95 disabled:opacity-45 cursor-pointer shrink-0"
                style={{ borderRadius: '4px' }}
              >
                {sending ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
              </button>
            </form>
          </>
        )}
      </div>

      {lightboxImageUrl && (
        <ImageLightboxModal
          images={[{ url: lightboxImageUrl, alt: 'Ảnh tin nhắn' }]}
          index={0}
          onChangeIndex={() => {}}
          onClose={() => setLightboxImageUrl(null)}
        />
      )}
    </>
  );
}

export default function MiniChatDock({
  openFriends,
  unreadByFriend,
  expandSignalByFriend,
  onCloseFriend,
  onMarkedRead,
}: MiniChatDockProps) {
  if (openFriends.length === 0) return null;

  return createPortal(
    <div className="fixed bottom-0 right-4 sm:right-40 z-[170] flex items-end gap-3 pointer-events-none">
      {openFriends.map((friend, idx) => (
        <div
          key={friend.id}
          className={`pointer-events-auto ${idx > 0 ? 'hidden md:block' : ''}`}
        >
          <MiniChatWindow
            friend={friend}
            unreadCount={unreadByFriend[friend.id] || 0}
            expandSignal={expandSignalByFriend[friend.id] || 0}
            onClose={() => onCloseFriend(friend.id)}
            onMarkedRead={onMarkedRead}
          />
        </div>
      ))}
    </div>,
    document.body
  );
}
