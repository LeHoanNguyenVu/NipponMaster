import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Bookmark,
  Flame,
  Home,
  Layers,
  Loader2,
  RefreshCw,
  Search,
  User as UserIcon,
  Users,
  UsersRound,
  X,
} from 'lucide-react';
import type { ScreenType } from '../../App';
import type { ReadingArticleCard } from '../../api/readingApi';
import { socialApi, type ChatRoom, type FriendUser, type SocialAuthor } from '../../api/socialApi';
import {
  isSocialRealtimeConnected,
  subscribeSocialEvents,
} from '../../utils/socialRealtime';
import type { FlashcardItem } from '../../data/flashcardMnemonics';
import type { StreakState } from '../../utils/streakManager';
import { useSocialStore } from '../../store/useSocialStore';
import QuickFlashcardWidget from '../../components/dashboard/QuickFlashcardWidget';
import LeftStudyRail, { type SocialViewMode } from './components/LeftStudyRail';
import StoriesBar from './components/StoriesBar';
import PostComposer from './components/PostComposer';
import ReelsStrip from './components/ReelsStrip';
import PostCard from './components/PostCard';
import RightSocialRail from './components/RightSocialRail';
import UserProfileView from './components/UserProfileView';
import { FriendsHubView, GroupsHubView } from './components/FriendsAndGroupsViews';
import MiniChatDock, { type ChatTarget } from './components/MiniChatDock';

interface SocialDashboardProps {
  fullName: string;
  avatarUrl?: string | null;
  levelDisplay: string;
  overallMastery: number;
  streakState: StreakState;
  isStarter: boolean;
  beginnerCompletedCount: number;
  recommendedArticle: ReadingArticleCard | null;
  daily10Cards: FlashcardItem[];
  onCardReviewed: (cardIndex: number) => void;
  onRefreshDeck: () => void;
  onNavigate: (screen: ScreenType) => void;
}

function parseViewFromHash(): SocialViewMode {
  const hash = window.location.hash.toLowerCase();
  if (hash.startsWith('#/dashboard/profile') || hash.startsWith('#/social/profile')) return 'profile';
  if (hash.startsWith('#/dashboard/friends') || hash.startsWith('#/social/friends')) return 'friends';
  if (hash.startsWith('#/dashboard/saved') || hash.startsWith('#/social/saved')) return 'saved';
  if (hash.startsWith('#/dashboard/groups') || hash.startsWith('#/social/groups')) return 'groups';
  return 'feed';
}

export default function SocialDashboard({
  fullName,
  avatarUrl,
  levelDisplay,
  streakState,
  isStarter,
  beginnerCompletedCount,
  recommendedArticle,
  daily10Cards,
  onCardReviewed,
  onRefreshDeck,
  onNavigate,
}: SocialDashboardProps) {
  const {
    posts,
    hasMore,
    isLoading,
    isLoadingMore,
    error,
    tab,
    jlptTag,
    searchQuery,
    setFilters,
    fetchFeed,
    loadMore,
  } = useSocialStore();

  const [activeView, setActiveView] = useState<SocialViewMode>(() => parseViewFromHash());
  const [viewingAuthor, setViewingAuthor] = useState<SocialAuthor | null>(null);
  const [searchDraft, setSearchDraft] = useState(searchQuery);
  const [showFlashcardModal, setShowFlashcardModal] = useState(false);
  const [friends, setFriends] = useState<FriendUser[]>([]);
  const [incomingRequests, setIncomingRequests] = useState<FriendUser[]>([]);
  const [chatRooms, setChatRooms] = useState<ChatRoom[]>([]);
  const [openChats, setOpenChats] = useState<ChatTarget[]>([]);
  const [unreadByKey, setUnreadByKey] = useState<Record<string, number>>({});
  const [expandSignalByKey, setExpandSignalByKey] = useState<Record<string, number>>({});
  const prevChatStateRef = useRef<Map<string, { unread: number; lastAt: string | null }>>(new Map());
  const autoOpenedInitialRef = useRef(false);

  const openChatTarget = useCallback((target: ChatTarget) => {
    setOpenChats((prev) => {
      const exists = prev.find((c) => c.key === target.key);
      if (exists) {
        return prev.map((c) => (c.key === target.key ? target : c));
      }
      // Giữ tối đa 2 khung chat song song trên desktop
      return [target, ...prev].slice(0, 2);
    });
    setExpandSignalByKey((prev) => ({ ...prev, [target.key]: (prev[target.key] || 0) + 1 }));
  }, []);

  const handleOpenChat = useCallback(
    (friend: FriendUser) => {
      openChatTarget({ kind: 'DM', key: `dm:${friend.id}`, friend });
    },
    [openChatTarget]
  );

  const handleOpenRoomChat = useCallback(
    (room: ChatRoom) => {
      openChatTarget({ kind: 'ROOM', key: `room:${room.id}`, room });
    },
    [openChatTarget]
  );

  const handleCloseChat = useCallback((chatKey: string) => {
    setOpenChats((prev) => prev.filter((c) => c.key !== chatKey));
  }, []);

  const handleMarkedChatRead = useCallback((chatKey: string) => {
    setUnreadByKey((prev) => {
      if (!prev[chatKey]) return prev;
      const next = { ...prev };
      delete next[chatKey];
      return next;
    });
    const prevEntry = prevChatStateRef.current.get(chatKey);
    if (prevEntry) {
      prevChatStateRef.current.set(chatKey, { ...prevEntry, unread: 0 });
    }
  }, []);

  const handleCreateChatRoom = useCallback(
    async (name: string, memberIds: number[]) => {
      const created = await socialApi.createChatRoom({ name, memberIds });
      setChatRooms((prev) => [created, ...prev.filter((r) => r.id !== created.id)]);
      handleOpenRoomChat(created);
    },
    [handleOpenRoomChat]
  );

  const handleRoomUpdated = useCallback((updated: ChatRoom) => {
    setChatRooms((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
    setOpenChats((prev) =>
      prev.map((c) =>
        c.kind === 'ROOM' && c.room.id === updated.id
          ? { kind: 'ROOM', key: `room:${updated.id}`, room: updated }
          : c
      )
    );
  }, []);

  const handleRoomLeft = useCallback((roomId: number) => {
    const key = `room:${roomId}`;
    setChatRooms((prev) => prev.filter((r) => r.id !== roomId));
    setOpenChats((prev) => prev.filter((c) => c.key !== key));
    setUnreadByKey((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }, []);

  // Poll cả hội thoại 1-1 lẫn nhóm chat mỗi 4s: cập nhật chấm đỏ & tự bật khung chat khi có tin mới đến
  const pollConversations = useCallback(async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    try {
      const [convs, rooms] = await Promise.all([
        socialApi.listChatConversations().catch(() => []),
        socialApi.listChatRooms().catch(() => []),
      ]);
      setChatRooms(rooms);

      const nextUnread: Record<string, number> = {};
      const toAutoOpen: ChatTarget[] = [];

      for (const c of convs) {
        const key = `dm:${c.friendId}`;
        if (c.unreadCount > 0) nextUnread[key] = c.unreadCount;
        const prev = prevChatStateRef.current.get(key);
        const hasNewMessage =
          c.unreadCount > 0 &&
          ((!autoOpenedInitialRef.current && toAutoOpen.length === 0) ||
            (autoOpenedInitialRef.current &&
              (c.unreadCount > (prev?.unread ?? 0) ||
                (Boolean(c.lastMessageAt) && c.lastMessageAt !== prev?.lastAt))));

        if (hasNewMessage) {
          toAutoOpen.push({
            kind: 'DM',
            key,
            friend: {
              id: c.friendId,
              fullName: c.friendName,
              avatarUrl: c.friendAvatarUrl,
              jlptLevel: c.friendJlptLevel,
              online: c.online,
              friendshipStatus: 'ACCEPTED',
            },
          });
        }
        prevChatStateRef.current.set(key, {
          unread: c.unreadCount,
          lastAt: c.lastMessageAt ?? null,
        });
      }

      for (const r of rooms) {
        const key = `room:${r.id}`;
        if (r.unreadCount > 0) nextUnread[key] = r.unreadCount;
        const prev = prevChatStateRef.current.get(key);
        const hasNewMessage =
          r.unreadCount > 0 &&
          ((!autoOpenedInitialRef.current && toAutoOpen.length === 0) ||
            (autoOpenedInitialRef.current &&
              (r.unreadCount > (prev?.unread ?? 0) ||
                (Boolean(r.lastMessageAt) && r.lastMessageAt !== prev?.lastAt))));

        if (hasNewMessage) {
          toAutoOpen.push({ kind: 'ROOM', key, room: r });
        }
        prevChatStateRef.current.set(key, {
          unread: r.unreadCount,
          lastAt: r.lastMessageAt ?? null,
        });
      }

      autoOpenedInitialRef.current = true;
      setUnreadByKey(nextUnread);

      for (const target of toAutoOpen) {
        openChatTarget(target);
      }
    } catch {
      // Bỏ qua nhẹ nhàng nếu mất mạng tạm thời
    }
  }, [openChatTarget]);

  const refreshFriends = useCallback(async () => {
    try {
      const [friendList, reqRes] = await Promise.all([
        socialApi.listFriends(),
        socialApi.listFriendRequests(),
      ]);
      setFriends(friendList);
      setIncomingRequests(reqRes.incoming);
    } catch {
      // Nếu backend chưa migrate V41, giữ danh sách rỗng để không vỡ bảng tin
    }
  }, []);

  // Dùng SSE Push cho tin nhắn mới & lời mời kết bạn (giảm >90% polling DB ở 1,000 CCU);
  // Chỉ giữ polling dự phòng 60s khi SSE sống (hoặc 12s khi SSE tạm ngắt).
  useEffect(() => {
    pollConversations();

    const unsubscribe = subscribeSocialEvents((evt) => {
      if (evt.type === 'CHAT_DM' || evt.type === 'CHAT_ROOM') {
        pollConversations();
      } else if (evt.type === 'FRIEND_UPDATE') {
        refreshFriends();
      }
    });

    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible' && !isSocialRealtimeConnected()) {
        pollConversations();
      }
    }, 12_000);

    const safetySyncTimer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        pollConversations();
      }
    }, 60_000);

    const onActive = () => {
      if (document.visibilityState === 'visible') {
        pollConversations();
      }
    };
    document.addEventListener('visibilitychange', onActive);
    window.addEventListener('focus', onActive);
    window.addEventListener('online', onActive);
    return () => {
      unsubscribe();
      window.clearInterval(timer);
      window.clearInterval(safetySyncTimer);
      document.removeEventListener('visibilitychange', onActive);
      window.removeEventListener('focus', onActive);
      window.removeEventListener('online', onActive);
    };
  }, [pollConversations, refreshFriends]);

  // Presence Heartbeat mỗi 45s (tự dừng khi tab ẩn để tiết kiệm tài nguyên) + làm mới trạng thái online bạn bè
  useEffect(() => {
    const ping = () => {
      if (document.visibilityState === 'visible') {
        socialApi.sendHeartbeat().catch(() => {});
      }
    };
    ping();
    refreshFriends();

    const heartbeatTimer = window.setInterval(ping, 45_000);
    const presenceRefreshTimer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        refreshFriends();
      }
    }, 60_000);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        ping();
        refreshFriends();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.clearInterval(heartbeatTimer);
      window.clearInterval(presenceRefreshTimer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [refreshFriends]);

  // Đồng bộ view với URL hash để nút Back/Forward của trình duyệt & chuột hoạt động mượt
  useEffect(() => {
    const onHash = () => {
      const next = parseViewFromHash();
      setActiveView(next);
      if (next === 'saved') {
        setFilters({ tab: 'SAVED', topicTag: null });
      } else if (next === 'feed') {
        setViewingAuthor(null);
        if (useSocialStore.getState().tab === 'SAVED') {
          setFilters({ tab: 'ALL', topicTag: null });
        }
      }
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [setFilters]);

  useEffect(() => {
    if (activeView === 'saved') {
      setFilters({ tab: 'SAVED', topicTag: null });
    } else if (activeView === 'feed') {
      fetchFeed(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const switchView = (view: SocialViewMode, author: SocialAuthor | null = null) => {
    setActiveView(view);
    setViewingAuthor(author);
    const baseHash = window.location.hash.toLowerCase().startsWith('#/social') ? '#/social' : '#/dashboard';
    const targetHash = view === 'feed' ? baseHash : `${baseHash}/${view}`;
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    }
    if (view === 'saved') {
      setFilters({ tab: 'SAVED', topicTag: null });
    } else if (view === 'feed') {
      setFilters({ tab: 'ALL', topicTag: null });
    }
  };

  const handleOpenAuthorProfile = (author: SocialAuthor) => {
    switchView('profile', author);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFilters({ searchQuery: searchDraft });
  };

  const isFeedOrSaved = activeView === 'feed' || activeView === 'saved';

  return (
    <div className="w-full px-3 sm:px-5 py-4 pb-16 font-sans">
      {/* Mobile / Tablet Shortcut Strip (khi cột trái ẩn dưới xl) */}
      <div className="xl:hidden mb-4 flex items-center justify-between gap-2 flex-wrap bg-surface-container-lowest border border-outline-variant/70 px-3 py-2 shadow-flat-sm">
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
          {(
            [
              { id: 'feed', label: 'Bảng tin', icon: Home },
              { id: 'profile', label: 'Cá nhân', icon: UserIcon },
              { id: 'friends', label: 'Bạn bè', icon: Users },
              { id: 'saved', label: 'Đã lưu', icon: Bookmark },
              { id: 'groups', label: 'Nhóm', icon: UsersRound },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => switchView(item.id)}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold cursor-pointer whitespace-nowrap ${
                  activeView === item.id
                    ? 'bg-primary text-on-primary'
                    : 'text-on-surface-variant hover:bg-surface-container'
                }`}
                style={{ borderRadius: '3px' }}
              >
                <span className="relative inline-flex">
                  <Icon size={13} />
                  {item.id === 'friends' && incomingRequests.length > 0 && (
                    <span
                      aria-label={`${incomingRequests.length} lời mời kết bạn`}
                      className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full bg-rose-600"
                    />
                  )}
                </span>
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => setShowFlashcardModal(true)}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-primary/10 text-primary border border-primary/25 text-xs font-bold cursor-pointer"
          style={{ borderRadius: '3px' }}
        >
          <Flame size={13} className="text-orange-500" />
          <span>{streakState.currentStreak}d</span>
          <span>·</span>
          <Layers size={13} />
          <span>Ôn thẻ</span>
        </button>
      </div>

      {/* Bố cục 3 cột sát rìa 2 bên chuẩn Facebook — cột 1 sát trái, cột 3 sát phải, cột 2 rộng thoáng ở giữa */}
      <div className="w-full flex items-start justify-between gap-4 lg:gap-6">
        {/* CỘT 1 (sát rìa trái): Lối tắt Facebook (Cá nhân, Bạn bè, Đã lưu, Nhóm) + Streak */}
        <div className="hidden xl:block w-[248px] shrink-0">
          <LeftStudyRail
            fullName={fullName}
            avatarUrl={avatarUrl}
            levelDisplay={levelDisplay}
            streakState={streakState}
            isStarter={isStarter}
            beginnerCompletedCount={beginnerCompletedCount}
            pendingFriendRequestCount={incomingRequests.length}
            activeView={activeView}
            onSelectView={(v) => switchView(v, null)}
            onOpenFlashcardModal={() => setShowFlashcardModal(true)}
            onNavigate={onNavigate}
          />
        </div>

        {/* CỘT 2 (giữa rộng thoáng, không bị ép): Feed / Profile / Friends / Groups */}
        <div className="flex-1 min-w-0 flex justify-center">
          <section className="w-full max-w-[680px] space-y-4 min-w-0">
            {activeView === 'profile' && (
              <UserProfileView
                viewingAuthor={viewingAuthor}
                streakState={streakState}
                onBackToFeed={() => switchView('feed')}
                onSelectAuthor={handleOpenAuthorProfile}
                onFriendsChanged={refreshFriends}
                onOpenChat={handleOpenChat}
              />
            )}

            {activeView === 'friends' && (
              <FriendsHubView
                onBackToFeed={() => switchView('feed')}
                onSelectAuthor={handleOpenAuthorProfile}
                onFriendsChanged={refreshFriends}
              />
            )}

            {activeView === 'groups' && (
              <GroupsHubView onBackToFeed={() => switchView('feed')} />
            )}

            {isFeedOrSaved && (
              <>
                {activeView === 'saved' ? (
                  <div
                    className="bg-surface-container-lowest border border-outline-variant/70 p-4 flex items-center justify-between"
                    style={{ borderRadius: '4px' }}
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="w-9 h-9 rounded-full bg-fuchsia-500/15 text-fuchsia-600 flex items-center justify-center">
                        <Bookmark size={18} />
                      </span>
                      <div>
                        <h2 className="text-base font-bold text-on-surface font-serif">
                          Bài viết đã lưu
                        </h2>
                        <p className="text-xs text-outline">
                          Lưu trữ trên tài khoản của bạn để xem lại bất kỳ lúc nào
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => switchView('feed')}
                      className="text-xs font-bold text-primary hover:underline cursor-pointer"
                    >
                      Về Bảng tin
                    </button>
                  </div>
                ) : (
                  <>
                    {/* 0. Study Stories 24h */}
                    <StoriesBar
                      streakDays={streakState.currentStreak}
                      levelDisplay={levelDisplay}
                      onSelectAuthor={handleOpenAuthorProfile}
                    />

                    {/* 1. Post Composer */}
                    <PostComposer />

                    {/* 2. Dải Short Videos / Thước phim kiểu Facebook */}
                    <ReelsStrip />

                    {/* 3. Feed Tabs + Search Bar */}
                    <div
                      className="bg-surface-container-lowest border border-outline-variant/70 shadow-flat-sm p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                      style={{ borderRadius: '4px' }}
                    >
                      <div className="flex items-center gap-1">
                        {(
                          [
                            { id: 'ALL', label: 'Mới nhất' },
                            { id: 'FRIENDS', label: 'Bạn bè' },
                            { id: 'SAVED', label: 'Đã lưu' },
                          ] as const
                        ).map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              if (item.id === 'SAVED') {
                                switchView('saved');
                              } else {
                                setFilters({ tab: item.id, topicTag: null });
                              }
                            }}
                            className={`px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                              tab === item.id
                                ? 'bg-primary text-on-primary'
                                : 'text-on-surface-variant hover:bg-surface-container'
                            }`}
                            style={{ borderRadius: '3px' }}
                          >
                            {item.label}
                          </button>
                        ))}
                      </div>

                      <form
                        onSubmit={handleSearchSubmit}
                        className="flex items-center gap-1.5 flex-1 sm:max-w-[250px]"
                      >
                        <div className="relative flex-1">
                          <Search
                            size={13}
                            className="absolute left-2.5 top-1/2 -translate-y-1/2 text-outline"
                          />
                          <input
                            type="text"
                            value={searchDraft}
                            onChange={(e) => setSearchDraft(e.target.value)}
                            placeholder="Tìm bài viết, từ khóa..."
                            className="w-full bg-surface-container-low border border-outline-variant/60 pl-8 pr-7 py-1.5 text-xs text-on-surface placeholder:text-outline focus:outline-none focus:border-primary"
                            style={{ borderRadius: '3px' }}
                          />
                          {searchDraft && (
                            <button
                              type="button"
                              onClick={() => {
                                setSearchDraft('');
                                setFilters({ searchQuery: '' });
                              }}
                              aria-label="Xóa tìm kiếm"
                              className="absolute right-2 top-1/2 -translate-y-1/2 text-outline hover:text-on-surface cursor-pointer"
                            >
                              <X size={12} />
                            </button>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => fetchFeed(true)}
                          aria-label="Làm mới bảng tin"
                          className="p-1.5 border border-outline-variant/60 bg-surface-container-low text-on-surface-variant hover:text-primary cursor-pointer"
                          style={{ borderRadius: '3px' }}
                        >
                          <RefreshCw size={13} className={isLoading ? 'animate-spin' : ''} />
                        </button>
                      </form>
                    </div>
                  </>
                )}

                {/* Active filter pills */}
                {(jlptTag || searchQuery) && (
                  <div className="flex items-center gap-2 flex-wrap text-xs">
                    <span className="text-outline">Đang lọc:</span>
                    {jlptTag && (
                      <button
                        type="button"
                        onClick={() => setFilters({ jlptTag: null })}
                        className="inline-flex items-center gap-1 px-2 py-0.5 bg-primary/10 text-primary font-mono font-bold border border-primary/25 cursor-pointer"
                      >
                        #{jlptTag} <X size={11} />
                      </button>
                    )}
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => {
                          setSearchDraft('');
                          setFilters({ searchQuery: '' });
                        }}
                        className="inline-flex items-center gap-1 px-2 py-0.5 bg-surface-container text-on-surface border border-outline-variant cursor-pointer"
                      >
                        "{searchQuery}" <X size={11} />
                      </button>
                    )}
                  </div>
                )}

                {/* Error state */}
                {error && (
                  <div className="p-4 bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700 flex items-center justify-between">
                    <span>{error}</span>
                    <button
                      type="button"
                      onClick={() => fetchFeed(true)}
                      className="font-bold underline cursor-pointer"
                    >
                      Thử lại
                    </button>
                  </div>
                )}

                {/* Feed List */}
                {isLoading ? (
                  <div className="py-12 flex flex-col items-center justify-center gap-2 text-outline text-xs">
                    <Loader2 size={22} className="animate-spin text-primary" />
                    <span>Đang tải bảng tin cộng đồng...</span>
                  </div>
                ) : posts.length === 0 ? (
                  <div
                    className="bg-surface-container-lowest border border-outline-variant/60 p-10 text-center space-y-2"
                    style={{ borderRadius: '4px' }}
                  >
                    <p className="text-sm font-bold text-on-surface font-serif">
                      {activeView === 'saved' || tab === 'SAVED'
                        ? 'Bạn chưa lưu bài viết nào'
                        : 'Chưa có bài viết phù hợp với bộ lọc hiện tại'}
                    </p>
                    <p className="text-xs text-on-surface-variant">
                      {activeView === 'saved' || tab === 'SAVED'
                        ? 'Nhấn nút "Lưu bài" dưới bất kỳ bài viết nào trên Bảng tin để lưu vào đây.'
                        : 'Hãy đăng chia sẻ đầu tiên hoặc bỏ bớt bộ lọc để xem toàn bộ bảng tin nhé!'}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {posts.map((post) => (
                      <PostCard
                        key={post.id}
                        post={post}
                        onClickTag={(type, val) =>
                          type === 'jlpt'
                            ? setFilters({ jlptTag: val })
                            : setFilters({ topicTag: val })
                        }
                        onClickAuthor={handleOpenAuthorProfile}
                        onNavigate={onNavigate}
                      />
                    ))}

                    {hasMore && (
                      <div className="text-center pt-1">
                        <button
                          type="button"
                          onClick={loadMore}
                          disabled={isLoadingMore}
                          className="px-5 py-2 bg-surface-container-lowest border border-outline-variant/70 text-xs font-bold text-on-surface hover:border-primary hover:text-primary cursor-pointer disabled:opacity-50 inline-flex items-center gap-2"
                          style={{ borderRadius: '4px' }}
                        >
                          {isLoadingMore && <Loader2 size={13} className="animate-spin" />}
                          <span>{isLoadingMore ? 'Đang tải thêm...' : 'Xem thêm bài viết'}</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </section>
        </div>

        {/* CỘT 3 (sát rìa phải): Đọc báo hôm nay + Lọc JLPT + Bạn bè đang học */}
        <div className="hidden lg:block w-[276px] shrink-0">
          <RightSocialRail
            recommendedArticle={recommendedArticle}
            activeJlpt={jlptTag}
            friends={friends}
            incomingRequests={incomingRequests}
            chatRooms={chatRooms}
            unreadByKey={unreadByKey}
            onSelectJlpt={(next) => {
              if (activeView !== 'feed') switchView('feed');
              setFilters({ jlptTag: next });
            }}
            onOpenFriends={() => switchView('friends')}
            onSelectAuthor={handleOpenAuthorProfile}
            onOpenChat={handleOpenChat}
            onOpenRoomChat={handleOpenRoomChat}
            onCreateChatRoom={handleCreateChatRoom}
            onAcceptRequest={async (userId) => {
              await socialApi.acceptFriendRequest(userId);
              await refreshFriends();
            }}
            onDeclineRequest={async (userId) => {
              await socialApi.removeOrCancelFriend(userId);
              await refreshFriends();
            }}
            onNavigate={onNavigate}
          />
        </div>
      </div>

      {/* Mini-Chat 1-1 & Group Chat Dock góc phải dưới */}
      <MiniChatDock
        openChats={openChats}
        allFriends={friends}
        unreadByKey={unreadByKey}
        expandSignalByKey={expandSignalByKey}
        onCloseChat={handleCloseChat}
        onMarkedRead={handleMarkedChatRead}
        onRoomUpdated={handleRoomUpdated}
        onRoomLeft={handleRoomLeft}
      />

      {/* Quick Flashcard Modal (Portal vào document.body để không bị cắt bởi transform của <main>) */}
      {showFlashcardModal &&
        createPortal(
          <div
            className="fixed inset-0 z-[190] bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => setShowFlashcardModal(false)}
            role="dialog"
            aria-modal="true"
            aria-label="Ôn nhanh 10 Flashcard"
          >
            <div
              className="w-full max-w-4xl max-h-[90vh] overflow-y-auto bg-surface border border-outline-variant shadow-2xl p-4 sm:p-5 relative"
              style={{ borderRadius: '4px' }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between pb-3 mb-3 border-b border-outline-variant/50">
                <span className="text-sm font-bold text-on-surface font-serif">
                  Ôn nhanh 10 Flashcard hôm nay ({levelDisplay})
                </span>
                <button
                  type="button"
                  onClick={() => setShowFlashcardModal(false)}
                  aria-label="Đóng"
                  className="p-1.5 text-outline hover:text-on-surface hover:bg-surface-container cursor-pointer"
                  style={{ borderRadius: '4px' }}
                >
                  <X size={18} />
                </button>
              </div>
              <QuickFlashcardWidget
                currentDeck={daily10Cards}
                levelDisplay={levelDisplay}
                onNavigate={(screen) => {
                  setShowFlashcardModal(false);
                  onNavigate(screen);
                }}
                todayReviewedCards={streakState.todayReviewedCards}
                todayGoalCards={streakState.todayGoalCards}
                checkedInToday={streakState.checkedInToday}
                onCardReviewed={onCardReviewed}
                onRefreshDeck={onRefreshDeck}
              />
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
