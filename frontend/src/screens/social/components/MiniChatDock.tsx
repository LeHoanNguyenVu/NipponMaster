import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Clock,
  Film,
  ImagePlus,
  Loader2,
  LogOut,
  MessageCircle,
  Minus,
  RotateCw,
  Send,
  Smile,
  UserPlus,
  UsersRound,
  WifiOff,
  X,
} from 'lucide-react';
import {
  socialApi,
  type ChatMessage,
  type ChatRoom,
  type FriendUser,
} from '../../../api/socialApi';
import { useAuthStore } from '../../../store/useAuthStore';
import {
  isSocialRealtimeConnected,
  subscribeSocialEvents,
} from '../../../utils/socialRealtime';
import ImageLightboxModal from './ImageLightboxModal';

export type ChatTarget =
  | { kind: 'DM'; key: string; friend: FriendUser }
  | { kind: 'ROOM'; key: string; room: ChatRoom };

interface MiniChatDockProps {
  openChats: ChatTarget[];
  allFriends: FriendUser[];
  unreadByKey: Record<string, number>;
  expandSignalByKey: Record<string, number>;
  onCloseChat: (chatKey: string) => void;
  onMarkedRead: (chatKey: string) => void;
  onRoomUpdated: (room: ChatRoom) => void;
  onRoomLeft: (roomId: number) => void;
}

interface PendingAttachment {
  mediaType: 'IMAGE' | 'VIDEO';
  previewUrl: string;
  uploadedUrl?: string;
  file?: File;
}

interface QueuedChatMessage {
  localId: string;
  content: string;
  mediaType?: 'IMAGE' | 'VIDEO' | null;
  mediaUrl?: string | null;
  localPreviewUrl?: string | null;
  createdAt: string;
  status: 'sending' | 'failed';
  errorMsg?: string;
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

function isRetryableNetworkError(err: any): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  if (!err?.response) return true; // ERR_NETWORK, timeout, server unreachable
  const status = Number(err.response.status || 0);
  // Không auto-retry 429 (rate-limit) để tránh bão request; chỉ auto-retry lỗi mạng / 408 / 5xx
  return status === 0 || status === 408 || status >= 500;
}

function outboxStorageKey(userId: number | undefined, chatKey: string): string {
  return `nippon_chat_outbox_${userId || 'me'}_${chatKey}`;
}

function loadOutbox(userId: number | undefined, chatKey: string): QueuedChatMessage[] {
  try {
    const raw = localStorage.getItem(outboxStorageKey(userId, chatKey));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((item: QueuedChatMessage) => ({
      ...item,
      status: item.status === 'failed' ? 'failed' : 'sending',
    }));
  } catch {
    return [];
  }
}

function saveOutbox(userId: number | undefined, chatKey: string, items: QueuedChatMessage[]) {
  try {
    // Chỉ lưu các mục không phụ thuộc vào File trong RAM (blob URL sẽ mất sau reload)
    const serializable = items
      .filter((it) => !it.localPreviewUrl || Boolean(it.mediaUrl))
      .map((it) => ({
        localId: it.localId,
        content: it.content,
        mediaType: it.mediaType ?? null,
        mediaUrl: it.mediaUrl ?? null,
        createdAt: it.createdAt,
        status: it.status,
        errorMsg: it.errorMsg,
      }));
    if (serializable.length === 0) {
      localStorage.removeItem(outboxStorageKey(userId, chatKey));
    } else {
      localStorage.setItem(outboxStorageKey(userId, chatKey), JSON.stringify(serializable));
    }
  } catch {}
}

function MiniChatWindow({
  target,
  allFriends,
  unreadCount,
  expandSignal,
  onClose,
  onMarkedRead,
  onRoomUpdated,
  onRoomLeft,
}: {
  target: ChatTarget;
  allFriends: FriendUser[];
  unreadCount: number;
  expandSignal: number;
  onClose: () => void;
  onMarkedRead: (chatKey: string) => void;
  onRoomUpdated: (room: ChatRoom) => void;
  onRoomLeft: (roomId: number) => void;
}) {
  const currentUserId = useAuthStore((s) => s.user?.id);
  const chatKey = target.key;

  const [minimized, setMinimized] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [pendingQueue, setPendingQueue] = useState<QueuedChatMessage[]>(() =>
    loadOutbox(currentUserId, chatKey)
  );
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [hasMore, setHasMore] = useState(false);
  const [nextCursor, setNextCursor] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [draft, setDraft] = useState('');
  const [pendingMedia, setPendingMedia] = useState<PendingAttachment | null>(null);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showAddMember, setShowAddMember] = useState(false);
  const [addingMemberId, setAddingMemberId] = useState<number | null>(null);
  const [lightboxImageUrl, setLightboxImageUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const windowRef = useRef<HTMLDivElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const prevLastItemKeyRef = useRef<string | null>(null);
  const stickToBottomRef = useRef<boolean>(true);
  const onMarkedReadRef = useRef(onMarkedRead);
  const minimizedRef = useRef(minimized);
  const unreadRef = useRef(unreadCount);
  const targetRef = useRef(target);
  const pendingQueueRef = useRef<QueuedChatMessage[]>(pendingQueue);
  const pendingFilesRef = useRef<Map<string, File>>(new Map());
  const flushingRef = useRef<boolean>(false);
  const isMountedRef = useRef<boolean>(true);
  const hasLoadedHistoryRef = useRef<boolean>(false);
  const currentUserIdRef = useRef<number | undefined>(currentUserId);
  const pendingMediaRef = useRef<PendingAttachment | null>(pendingMedia);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (pendingMediaRef.current?.previewUrl?.startsWith('blob:')) {
        URL.revokeObjectURL(pendingMediaRef.current.previewUrl);
      }
      for (const q of pendingQueueRef.current) {
        if (q.localPreviewUrl?.startsWith('blob:')) {
          URL.revokeObjectURL(q.localPreviewUrl);
        }
      }
    };
  }, []);

  useEffect(() => {
    pendingMediaRef.current = pendingMedia;
  }, [pendingMedia]);

  // Helper đồng bộ duy nhất cho Ref + localStorage + State (tránh race duplicate & giữ bền kể cả khi unmount)
  const mutateQueue = useCallback(
    (updater: (prev: QueuedChatMessage[]) => QueuedChatMessage[]) => {
      const next = updater(pendingQueueRef.current);
      pendingQueueRef.current = next;
      if (currentUserIdRef.current) {
        saveOutbox(currentUserIdRef.current, chatKey, next);
      }
      if (isMountedRef.current) {
        setPendingQueue(next);
      }
      return next;
    },
    [chatKey]
  );

  // Nạp lại outbox nếu currentUserId hydrate sau mount mà không ghi đè xóa dữ liệu đã lưu
  useEffect(() => {
    const prevId = currentUserIdRef.current;
    currentUserIdRef.current = currentUserId;
    if (!prevId && currentUserId) {
      const stored = loadOutbox(currentUserId, chatKey);
      if (stored.length > 0) {
        mutateQueue((curr) => {
          const existingIds = new Set(curr.map((c) => c.localId));
          return [...stored.filter((s) => !existingIds.has(s.localId)), ...curr];
        });
      }
    }
  }, [currentUserId, chatKey, mutateQueue]);

  useEffect(() => {
    onMarkedReadRef.current = onMarkedRead;
  }, [onMarkedRead]);

  useEffect(() => {
    minimizedRef.current = minimized;
  }, [minimized]);

  useEffect(() => {
    unreadRef.current = unreadCount;
  }, [unreadCount]);

  useEffect(() => {
    targetRef.current = target;
  }, [target]);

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
    const t = targetRef.current;
    const req =
      t.kind === 'DM'
        ? socialApi.markChatRead(t.friend.id)
        : socialApi.markRoomRead(t.room.id);
    req.then(() => onMarkedReadRef.current(t.key)).catch(() => {});
  }, []);

  // Xử lý hàng đợi tin nhắn chờ (Outbox FIFO): tự gửi ngay khi mạng ổn định lại
  const flushOutbox = useCallback(async () => {
    if (flushingRef.current) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;

    flushingRef.current = true;
    try {
      while (true) {
        if (typeof navigator !== 'undefined' && !navigator.onLine) break;
        const item = pendingQueueRef.current.find((it) => it.status === 'sending');
        if (!item) break;

        const currentTarget = targetRef.current;
        try {
          let mediaUrl = item.mediaUrl || null;
          let mediaType = item.mediaType || null;
          const queuedFile = pendingFilesRef.current.get(item.localId);
          if (!mediaUrl && queuedFile) {
            const uploaded = await socialApi.uploadChatMedia(queuedFile);
            mediaUrl = uploaded.url;
            mediaType = uploaded.mediaType;
            // Lưu ngay URL đã upload vào item để nếu bước send fail thì lần retry sau không upload lại 30MB
            pendingFilesRef.current.delete(item.localId);
            if (item.localPreviewUrl?.startsWith('blob:')) {
              URL.revokeObjectURL(item.localPreviewUrl);
            }
            mutateQueue((prev) =>
              prev.map((q) =>
                q.localId === item.localId
                  ? { ...q, mediaUrl, mediaType, localPreviewUrl: null }
                  : q
              )
            );
          }

          const mediaPayload =
            mediaUrl && mediaType ? { mediaType, mediaUrl } : null;

          const sent =
            currentTarget.kind === 'DM'
              ? await socialApi.sendChatMessage(
                  currentTarget.friend.id,
                  item.content,
                  mediaPayload
                )
              : await socialApi.sendRoomMessage(
                  currentTarget.room.id,
                  item.content,
                  mediaPayload
                );

          // Thành công -> cập nhật đồng bộ localStorage + xóa khỏi hàng đợi ngay cả khi component đã unmount
          mutateQueue((prev) => prev.filter((q) => q.localId !== item.localId));
          pendingFilesRef.current.delete(item.localId);
          if (item.localPreviewUrl?.startsWith('blob:')) {
            URL.revokeObjectURL(item.localPreviewUrl);
          }
          if (isMountedRef.current) {
            setMessages((prev) => (prev.some((m) => m.id === sent.id) ? prev : [...prev, sent]));
            setError(null);
          }
        } catch (err: any) {
          if (isRetryableNetworkError(err)) {
            break;
          }
          const msg = err?.response?.data?.message || 'Không thể gửi tin nhắn này.';
          mutateQueue((prev) =>
            prev.map((q) =>
              q.localId === item.localId ? { ...q, status: 'failed', errorMsg: msg } : q
            )
          );
        }
      }
    } finally {
      flushingRef.current = false;
    }
  }, [mutateQueue]);

  // Theo dõi trạng thái mạng online/offline + tự flush outbox định kỳ
  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      flushOutbox();
    };
    const onOffline = () => {
      setIsOnline(false);
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    const retryTimer = window.setInterval(() => {
      if (navigator.onLine && pendingQueueRef.current.some((q) => q.status === 'sending')) {
        flushOutbox();
      }
    }, 3500);

    // Thử gửi ngay các tin còn sót từ localStorage nếu đang có mạng
    if (navigator.onLine) {
      flushOutbox();
    }

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.clearInterval(retryTimer);
    };
  }, [flushOutbox]);

  // Chỉ chạy tải ngầm — không bật lại spinner loading khi Alt-Tab hay poll định kỳ
  const fetchLatest = useCallback(async (isInitial = false) => {
    const t = targetRef.current;
    try {
      const page =
        t.kind === 'DM'
          ? await socialApi.listChatMessages(t.friend.id, null, 30)
          : await socialApi.listRoomMessages(t.room.id, null, 30);

      setMessages((prev) => {
        if (isInitial || prev.length === 0) return page.items;
        const map = new Map<number, ChatMessage>();
        for (const m of prev) map.set(m.id, m);
        for (const m of page.items) map.set(m.id, m);
        return Array.from(map.values()).sort((a, b) => a.id - b.id);
      });
      if (isInitial || !hasLoadedHistoryRef.current) {
        hasLoadedHistoryRef.current = true;
        setHasMore(page.hasMore);
        setNextCursor(page.nextCursor);
      }
      setError(null);

      const isFocusedInside =
        !minimizedRef.current &&
        document.hasFocus() &&
        windowRef.current?.contains(document.activeElement);
      if (isFocusedInside && (unreadRef.current > 0 || page.items.some((m) => !m.fromMe && !m.read))) {
        const req =
          t.kind === 'DM'
            ? socialApi.markChatRead(t.friend.id)
            : socialApi.markRoomRead(t.room.id);
        req.then(() => onMarkedReadRef.current(t.key)).catch(() => {});
      }
    } catch (err: any) {
      if (isInitial && !isRetryableNetworkError(err)) {
        setError(err?.response?.data?.message || 'Không thể tải tin nhắn.');
      }
    } finally {
      if (isInitial) setLoading(false);
    }
  }, []);

  // Nhận tin nhắn mới tức thì qua SSE push; chỉ poll dự phòng 10s nếu SSE tạm ngắt
  useEffect(() => {
    setLoading(true);
    hasLoadedHistoryRef.current = false;
    prevLastItemKeyRef.current = null;
    stickToBottomRef.current = true;
    fetchLatest(true);

    const unsubscribe = subscribeSocialEvents((evt) => {
      const t = targetRef.current;
      if (
        evt.type === 'CHAT_DM' &&
        t.kind === 'DM' &&
        Number(evt.data?.friendId) === t.friend.id
      ) {
        fetchLatest(false);
      } else if (
        evt.type === 'CHAT_ROOM' &&
        t.kind === 'ROOM' &&
        Number(evt.data?.roomId) === t.room.id
      ) {
        fetchLatest(false);
      }
    });

    const fallbackTimer = window.setInterval(() => {
      if (
        document.visibilityState === 'visible' &&
        !minimizedRef.current &&
        navigator.onLine &&
        !isSocialRealtimeConnected()
      ) {
        fetchLatest(false);
      }
    }, 10_000);

    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible' && !minimizedRef.current && navigator.onLine) {
        fetchLatest(false);
        flushOutbox();
      }
    };
    document.addEventListener('visibilitychange', onFocusOrVisible);
    window.addEventListener('focus', onFocusOrVisible);

    return () => {
      unsubscribe();
      window.clearInterval(fallbackTimer);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
      window.removeEventListener('focus', onFocusOrVisible);
    };
  }, [chatKey, fetchLatest, flushOutbox]);

  // Tự cuộn ngay tới tin nhắn mới nhất (tính cả tin đang chờ gửi trong outbox)
  const lastItemKey =
    pendingQueue.length > 0
      ? `q:${pendingQueue[pendingQueue.length - 1].localId}`
      : messages.length > 0
        ? `m:${messages[messages.length - 1].id}`
        : null;

  useEffect(() => {
    if (minimized || loading || lastItemKey === null) return;
    const isFirstPaint = prevLastItemKeyRef.current === null;
    if (isFirstPaint || lastItemKey !== prevLastItemKeyRef.current) {
      const isOwnLatest =
        pendingQueue.length > 0 || (messages.length > 0 && messages[messages.length - 1].fromMe);
      if (isFirstPaint || stickToBottomRef.current || isOwnLatest) {
        stickToBottomRef.current = true;
        scrollToBottom(!isFirstPaint);
      }
      prevLastItemKeyRef.current = lastItemKey;
    }
  }, [lastItemKey, minimized, loading, scrollToBottom, pendingQueue.length, messages]);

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
      const t = targetRef.current;
      const page =
        t.kind === 'DM'
          ? await socialApi.listChatMessages(t.friend.id, nextCursor, 30)
          : await socialApi.listRoomMessages(t.room.id, nextCursor, 30);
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

    const mediaType: 'IMAGE' | 'VIDEO' = isVideo ? 'VIDEO' : 'IMAGE';
    const localUrl = URL.createObjectURL(file);
    if (pendingMediaRef.current?.previewUrl?.startsWith('blob:')) {
      URL.revokeObjectURL(pendingMediaRef.current.previewUrl);
    }
    setError(null);

    // Nếu đang mất mạng -> giữ file cục bộ để chờ mạng có lại sẽ tự upload & gửi
    if (!navigator.onLine) {
      setPendingMedia({ mediaType, previewUrl: localUrl, file });
      return;
    }

    setUploadingMedia(true);
    try {
      const uploaded = await socialApi.uploadChatMedia(file);
      URL.revokeObjectURL(localUrl);
      setPendingMedia({
        mediaType: uploaded.mediaType,
        previewUrl: uploaded.url,
        uploadedUrl: uploaded.url,
      });
    } catch (err: any) {
      if (isRetryableNetworkError(err)) {
        setPendingMedia({ mediaType, previewUrl: localUrl, file });
      } else {
        URL.revokeObjectURL(localUrl);
        setError(err?.response?.data?.message || 'Tải ảnh/video thất bại.');
      }
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if ((!text && !pendingMedia) || uploadingMedia) return;

    const localId = `outbox-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const queued: QueuedChatMessage = {
      localId,
      content: text,
      mediaType: pendingMedia?.mediaType ?? null,
      mediaUrl: pendingMedia?.uploadedUrl ?? null,
      localPreviewUrl: pendingMedia?.uploadedUrl ? null : pendingMedia?.previewUrl ?? null,
      createdAt: new Date().toISOString(),
      status: 'sending',
    };
    if (pendingMedia?.file && !pendingMedia.uploadedUrl) {
      pendingFilesRef.current.set(localId, pendingMedia.file);
    }

    // Đưa ngay vào bong bóng "Đang gửi..." giống Messenger, xóa ô nhập ngay lập tức
    mutateQueue((prev) => [...prev, queued]);
    setDraft('');
    setPendingMedia(null);
    setShowEmojiPicker(false);
    setError(null);
    markReadNow();

    flushOutbox();
  };

  const handleRetryQueued = (localId: string) => {
    mutateQueue((prev) =>
      prev.map((q) =>
        q.localId === localId ? { ...q, status: 'sending' as const, errorMsg: undefined } : q
      )
    );
    flushOutbox();
  };

  const handleRemoveQueued = (localId: string) => {
    const targetItem = pendingQueueRef.current.find((q) => q.localId === localId);
    if (targetItem?.localPreviewUrl?.startsWith('blob:')) {
      URL.revokeObjectURL(targetItem.localPreviewUrl);
    }
    pendingFilesRef.current.delete(localId);
    mutateQueue((prev) => prev.filter((q) => q.localId !== localId));
  };

  const handleInsertEmoji = (emoji: string) => {
    setDraft((prev) => (prev + emoji).slice(0, 1000));
    inputRef.current?.focus();
  };

  const handleAddMember = async (friendId: number) => {
    if (target.kind !== 'ROOM') return;
    setAddingMemberId(friendId);
    try {
      const updated = await socialApi.addChatRoomMember(target.room.id, friendId);
      onRoomUpdated(updated);
      setShowAddMember(false);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Không thể thêm thành viên.');
    } finally {
      setAddingMemberId(null);
    }
  };

  const handleLeaveRoom = async () => {
    if (target.kind !== 'ROOM') return;
    if (!window.confirm(`Bạn có chắc muốn rời nhóm "${target.room.name}"?`)) return;
    try {
      await socialApi.leaveChatRoom(target.room.id);
      onRoomLeft(target.room.id);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Không thể rời nhóm.');
    }
  };

  const isRoom = target.kind === 'ROOM';
  const title = isRoom ? target.room.name : target.friend.fullName;
  const subtitle = isRoom
    ? `${target.room.memberCount} thành viên`
    : `${target.friend.jlptLevel || 'N5'} · ${target.friend.online ? 'Đang hoạt động' : 'Ngoại tuyến'}`;

  const existingMemberIds = isRoom
    ? new Set(target.room.members.map((m) => m.id))
    : new Set<number>();
  const invitableFriends = isRoom
    ? allFriends.filter((f) => !existingMemberIds.has(f.id))
    : [];

  return (
    <>
      <div
        ref={windowRef}
        onMouseDown={markReadNow}
        onFocus={markReadNow}
        data-testid={`mini-chat-${chatKey}`}
        className="w-[314px] sm:w-[336px] bg-surface-container-lowest border border-outline-variant shadow-2xl flex flex-col overflow-hidden"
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
              {isRoom ? (
                <div className="w-7 h-7 rounded-full bg-white/20 text-white flex items-center justify-center border border-white/40">
                  <UsersRound size={14} />
                </div>
              ) : target.friend.avatarUrl ? (
                <img
                  src={target.friend.avatarUrl}
                  alt={target.friend.fullName}
                  className="w-7 h-7 rounded-full object-cover border border-white/50"
                />
              ) : (
                <div className="w-7 h-7 rounded-full bg-white/20 text-white font-bold text-xs flex items-center justify-center font-serif">
                  {(target.friend.fullName || 'U')[0].toUpperCase()}
                </div>
              )}
              {!isRoom && (
                <span
                  className={`absolute bottom-0 right-0 w-2 h-2 rounded-full border border-primary ${
                    target.friend.online ? 'bg-emerald-400' : 'bg-white/40'
                  }`}
                />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <p className="text-xs font-bold truncate leading-tight">{title}</p>
                {unreadCount > 0 && (
                  <span
                    className="w-2.5 h-2.5 rounded-full bg-rose-400 ring-2 ring-white shrink-0"
                    aria-label={`${unreadCount} tin nhắn mới`}
                  />
                )}
              </div>
              <p className="text-[10px] text-white/80 font-mono truncate">{subtitle}</p>
            </div>
          </button>

          <div className="flex items-center gap-0.5 shrink-0">
            {isRoom && !minimized && (
              <>
                <button
                  type="button"
                  onClick={() => setShowAddMember((v) => !v)}
                  aria-label="Thêm thành viên"
                  title="Thêm bạn vào nhóm"
                  className="p-1 hover:bg-white/15 rounded cursor-pointer"
                >
                  <UserPlus size={13} />
                </button>
                <button
                  type="button"
                  onClick={handleLeaveRoom}
                  aria-label="Rời nhóm chat"
                  title="Rời nhóm"
                  className="p-1 hover:bg-white/15 rounded cursor-pointer"
                >
                  <LogOut size={13} />
                </button>
              </>
            )}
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
            {/* Banner mất mạng */}
            {!isOnline && (
              <div className="px-3 py-1.5 bg-amber-500/15 border-b border-amber-500/30 text-amber-900 text-[11px] font-medium flex items-center gap-1.5">
                <WifiOff size={12} className="shrink-0" />
                <span>Đang mất mạng — tin nhắn sẽ tự gửi khi có kết nối lại</span>
              </div>
            )}

            {/* Panel thêm thành viên nhanh cho nhóm chat */}
            {isRoom && showAddMember && (
              <div className="px-3 py-2 bg-surface-container border-b border-outline-variant/60 space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-bold text-on-surface">
                  <span>Thêm bạn vào nhóm</span>
                  <button
                    type="button"
                    onClick={() => setShowAddMember(false)}
                    className="text-outline hover:text-on-surface cursor-pointer"
                  >
                    <X size={12} />
                  </button>
                </div>
                {invitableFriends.length === 0 ? (
                  <p className="text-[11px] text-outline">
                    Tất cả bạn bè của bạn đều đã ở trong nhóm này.
                  </p>
                ) : (
                  <div className="max-h-28 overflow-y-auto space-y-1">
                    {invitableFriends.map((f) => (
                      <div key={f.id} className="flex items-center justify-between gap-2 text-xs">
                        <span className="truncate text-on-surface">{f.fullName}</span>
                        <button
                          type="button"
                          disabled={addingMemberId === f.id}
                          onClick={() => handleAddMember(f.id)}
                          className="px-2 py-0.5 text-[10px] font-bold bg-primary text-on-primary cursor-pointer disabled:opacity-50"
                          style={{ borderRadius: '3px' }}
                        >
                          {addingMemberId === f.id ? '...' : '+ Thêm'}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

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
              ) : messages.length === 0 && pendingQueue.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center px-4 gap-1.5 text-outline">
                  <MessageCircle size={22} className="text-primary/50" />
                  <p className="text-xs font-medium text-on-surface-variant">
                    {isRoom
                      ? `Chào mừng tới nhóm "${target.room.name}"`
                      : `Bắt đầu trò chuyện với ${target.friend.fullName}`}
                  </p>
                  <p className="text-[11px]">
                    Thử chào bằng tiếng Nhật: 「こんにちは！一緒に勉強しましょう！」
                  </p>
                </div>
              ) : (
                <>
                  {messages.map((m) => (
                    <div
                      key={m.id}
                      className={`flex flex-col ${m.fromMe ? 'items-end' : 'items-start'}`}
                    >
                      {/* Hiện tên người gửi trong nhóm chat */}
                      {isRoom && !m.fromMe && m.senderName && (
                        <div className="flex items-center gap-1.5 mb-0.5 px-0.5">
                          {m.senderAvatarUrl ? (
                            <img
                              src={m.senderAvatarUrl}
                              alt={m.senderName}
                              className="w-4 h-4 rounded-full object-cover"
                            />
                          ) : (
                            <span className="w-4 h-4 rounded-full bg-primary/15 text-primary text-[9px] font-bold flex items-center justify-center">
                              {m.senderName[0].toUpperCase()}
                            </span>
                          )}
                          <span className="text-[10px] font-semibold text-on-surface-variant">
                            {m.senderName}
                          </span>
                        </div>
                      )}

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
                  ))}

                  {/* Tin nhắn đang chờ gửi / offline outbox */}
                  {pendingQueue.map((q) => {
                    const previewMediaUrl = q.mediaUrl || q.localPreviewUrl;
                    return (
                      <div key={q.localId} className="flex flex-col items-end opacity-80">
                        {previewMediaUrl && q.mediaType === 'IMAGE' && (
                          <div className="mb-1 max-w-[82%] overflow-hidden rounded border border-primary/40 bg-surface-container">
                            <img
                              src={previewMediaUrl}
                              alt="Ảnh đang gửi"
                              className="max-h-48 w-auto object-cover"
                            />
                          </div>
                        )}
                        {previewMediaUrl && q.mediaType === 'VIDEO' && (
                          <div className="mb-1 max-w-[85%] overflow-hidden rounded border border-primary/40 bg-black">
                            <video src={previewMediaUrl} muted playsInline className="max-h-44 w-full" />
                          </div>
                        )}
                        {q.content && (
                          <div
                            className="max-w-[82%] px-3 py-1.5 text-xs leading-relaxed whitespace-pre-wrap break-words bg-primary/70 text-on-primary"
                            style={{ borderRadius: '10px 10px 2px 10px' }}
                          >
                            {q.content}
                          </div>
                        )}
                        <div className="flex items-center gap-1.5 mt-0.5 px-1 text-[10px]">
                          {q.status === 'sending' ? (
                            <span className="inline-flex items-center gap-1 text-outline">
                              <Clock size={10} className="animate-pulse" />
                              <span>{isOnline ? 'Đang gửi...' : 'Đang chờ mạng...'}</span>
                            </span>
                          ) : (
                            <>
                              <span className="text-rose-600 font-medium">
                                {q.errorMsg || 'Gửi thất bại'}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleRetryQueued(q.localId)}
                                className="inline-flex items-center gap-0.5 text-primary font-bold hover:underline cursor-pointer"
                              >
                                <RotateCw size={10} /> Thử lại
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRemoveQueued(q.localId)}
                                className="text-outline hover:text-rose-600 cursor-pointer"
                              >
                                Xóa
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </>
              )}
            </div>

            {error && (
              <div className="px-3 py-1 bg-rose-500/10 text-rose-700 text-[11px] border-t border-rose-500/20">
                {error}
              </div>
            )}

            {/* Preview ảnh/video sắp gửi */}
            {pendingMedia && (
              <div className="px-2.5 py-2 bg-surface-container-low border-t border-outline-variant/60 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  {pendingMedia.mediaType === 'IMAGE' ? (
                    <img
                      src={pendingMedia.previewUrl}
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
                  onClick={() => {
                    if (pendingMedia.previewUrl.startsWith('blob:')) {
                      URL.revokeObjectURL(pendingMedia.previewUrl);
                    }
                    setPendingMedia(null);
                  }}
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

            {/* Input bar */}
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
                disabled={uploadingMedia}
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
                placeholder={isOnline ? 'Nhắn tin...' : 'Nhắn tin (sẽ tự gửi khi có mạng)...'}
                className="flex-1 min-w-0 bg-surface-container-low border border-outline-variant/60 px-2.5 py-1.5 text-xs text-on-surface focus:outline-none focus:border-primary"
                style={{ borderRadius: '4px' }}
              />
              <button
                type="submit"
                disabled={(!draft.trim() && !pendingMedia) || uploadingMedia}
                aria-label="Gửi tin nhắn"
                className="p-1.5 bg-primary text-on-primary hover:opacity-95 disabled:opacity-45 cursor-pointer shrink-0"
                style={{ borderRadius: '4px' }}
              >
                <Send size={14} />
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
  openChats,
  allFriends,
  unreadByKey,
  expandSignalByKey,
  onCloseChat,
  onMarkedRead,
  onRoomUpdated,
  onRoomLeft,
}: MiniChatDockProps) {
  if (openChats.length === 0) return null;

  return createPortal(
    <div className="fixed bottom-0 right-4 sm:right-40 z-[170] flex items-end gap-3 pointer-events-none">
      {openChats.map((chat, idx) => (
        <div
          key={chat.key}
          className={`pointer-events-auto ${idx > 0 ? 'hidden md:block' : ''}`}
        >
          <MiniChatWindow
            target={chat}
            allFriends={allFriends}
            unreadCount={unreadByKey[chat.key] || 0}
            expandSignal={expandSignalByKey[chat.key] || 0}
            onClose={() => onCloseChat(chat.key)}
            onMarkedRead={onMarkedRead}
            onRoomUpdated={onRoomUpdated}
            onRoomLeft={onRoomLeft}
          />
        </div>
      ))}
    </div>,
    document.body
  );
}
