import { create } from 'zustand';
import {
  socialApi,
  type CreatePostPayload,
  type FuriganaToken,
  type PollSummary,
  type ReactionType,
  type SocialComment,
  type SocialFeedTab,
  type SocialPost,
  type UpdatePostPayload,
} from '../api/socialApi';

interface CommentsState {
  items: SocialComment[];
  nextCursor: number | null;
  hasMore: boolean;
  isLoading: boolean;
  loaded: boolean;
}

interface SocialState {
  posts: SocialPost[];
  nextCursor: number | null;
  hasMore: boolean;
  isLoading: boolean;
  isLoadingMore: boolean;
  error: string | null;

  tab: SocialFeedTab;
  jlptTag: string | null;
  topicTag: string | null;
  searchQuery: string;
  requestSeq: number;

  commentsByPost: Record<number, CommentsState>;
  furiganaByPost: Record<number, FuriganaToken[][]>;

  setFilters: (patch: {
    tab?: SocialFeedTab;
    jlptTag?: string | null;
    topicTag?: string | null;
    searchQuery?: string;
  }) => Promise<void>;
  fetchFeed: (reset?: boolean) => Promise<void>;
  loadMore: () => Promise<void>;
  createPost: (payload: CreatePostPayload) => Promise<SocialPost>;
  updatePost: (postId: number, payload: UpdatePostPayload) => Promise<SocialPost>;
  deletePost: (postId: number) => Promise<void>;
  reactToPost: (postId: number, type: ReactionType) => Promise<void>;
  toggleSavePost: (postId: number) => Promise<void>;
  votePoll: (postId: number, optionIdx: number) => Promise<PollSummary>;

  loadComments: (postId: number, loadMore?: boolean) => Promise<void>;
  addComment: (postId: number, content: string, parentId?: number | null) => Promise<void>;
  removeComment: (postId: number, commentId: number) => Promise<void>;
  loadFurigana: (postId: number) => Promise<FuriganaToken[][]>;
}

export const useSocialStore = create<SocialState>((set, get) => ({
  posts: [],
  nextCursor: null,
  hasMore: false,
  isLoading: false,
  isLoadingMore: false,
  error: null,

  tab: 'ALL',
  jlptTag: null,
  topicTag: null,
  searchQuery: '',
  requestSeq: 0,

  commentsByPost: {},
  furiganaByPost: {},

  setFilters: async (patch) => {
    set((state) => ({
      tab: patch.tab !== undefined ? patch.tab : state.tab,
      jlptTag: patch.jlptTag !== undefined ? patch.jlptTag : state.jlptTag,
      topicTag: patch.topicTag !== undefined ? patch.topicTag : state.topicTag,
      searchQuery: patch.searchQuery !== undefined ? patch.searchQuery : state.searchQuery,
    }));
    await get().fetchFeed(true);
  },

  fetchFeed: async (reset = true) => {
    const seq = get().requestSeq + 1;
    const { tab, jlptTag, topicTag, searchQuery } = get();
    set({
      requestSeq: seq,
      isLoading: reset,
      error: null,
      ...(reset ? { nextCursor: null } : {}),
    });

    try {
      const page = await socialApi.listPosts({
        tab,
        jlpt: jlptTag,
        topic: topicTag,
        q: searchQuery,
        limit: 10,
      });
      if (get().requestSeq !== seq) return;
      set({
        posts: page.items,
        nextCursor: page.nextCursor,
        hasMore: page.hasMore,
        isLoading: false,
      });
    } catch (err: any) {
      if (get().requestSeq !== seq) return;
      set({
        isLoading: false,
        error: err?.message || 'Không thể tải bảng tin cộng đồng.',
      });
    }
  },

  loadMore: async () => {
    const { hasMore, isLoadingMore, nextCursor, tab, jlptTag, topicTag, searchQuery, requestSeq } = get();
    if (!hasMore || isLoadingMore || !nextCursor) return;

    set({ isLoadingMore: true });
    try {
      const page = await socialApi.listPosts({
        tab,
        jlpt: jlptTag,
        topic: topicTag,
        q: searchQuery,
        cursor: nextCursor,
        limit: 10,
      });
      if (get().requestSeq !== requestSeq) return;
      set((state) => {
        const existingIds = new Set(state.posts.map((p) => p.id));
        const merged = [...state.posts, ...page.items.filter((p) => !existingIds.has(p.id))];
        return {
          posts: merged,
          nextCursor: page.nextCursor,
          hasMore: page.hasMore,
          isLoadingMore: false,
        };
      });
    } catch {
      set({ isLoadingMore: false });
    }
  },

  createPost: async (payload) => {
    const created = await socialApi.createPost(payload);
    set((state) => {
      // Đặt bài mới ngay dưới bài ghim (nếu có) trên tab ALL/FRIENDS
      if (state.tab === 'SAVED') return state;
      const pinned = state.posts.filter((p) => p.pinned);
      const unpinned = state.posts.filter((p) => !p.pinned);
      return { posts: [...pinned, created, ...unpinned] };
    });
    return created;
  },

  updatePost: async (postId, payload) => {
    const updated = await socialApi.updatePost(postId, payload);
    set((state) => {
      const nextFuri = { ...state.furiganaByPost };
      delete nextFuri[postId];
      return {
        posts: state.posts.map((p) => (p.id === postId ? updated : p)),
        furiganaByPost: nextFuri,
      };
    });
    return updated;
  },

  deletePost: async (postId) => {
    await socialApi.deletePost(postId);
    set((state) => ({
      posts: state.posts.filter((p) => p.id !== postId),
    }));
  },

  reactToPost: async (postId, type) => {
    const prevPosts = get().posts;
    // Optimistic update
    set((state) => ({
      posts: state.posts.map((p) => {
        if (p.id !== postId) return p;
        const nextCounts = { ...p.reactionCounts };
        let nextTotal = p.reactionCount;
        let nextMy: ReactionType | null = type;

        if (p.myReaction === type) {
          // Toggle off
          nextMy = null;
          nextTotal = Math.max(0, nextTotal - 1);
          nextCounts[type] = Math.max(0, (nextCounts[type] || 1) - 1);
          if (nextCounts[type] === 0) delete nextCounts[type];
        } else {
          if (p.myReaction) {
            nextCounts[p.myReaction] = Math.max(0, (nextCounts[p.myReaction] || 1) - 1);
            if (nextCounts[p.myReaction] === 0) delete nextCounts[p.myReaction];
          } else {
            nextTotal += 1;
          }
          nextCounts[type] = (nextCounts[type] || 0) + 1;
        }
        return { ...p, myReaction: nextMy, reactionCount: nextTotal, reactionCounts: nextCounts };
      }),
    }));

    try {
      const res = await socialApi.reactToPost(postId, type);
      set((state) => ({
        posts: state.posts.map((p) =>
          p.id === postId
            ? {
                ...p,
                myReaction: res.myReaction,
                reactionCount: res.reactionCount,
                reactionCounts: res.reactionCounts,
              }
            : p
        ),
      }));
    } catch {
      set({ posts: prevPosts });
    }
  },

  toggleSavePost: async (postId) => {
    const prevPosts = get().posts;
    const isSavedTab = get().tab === 'SAVED';
    set((state) => ({
      posts: state.posts.map((p) => (p.id === postId ? { ...p, saved: !p.saved } : p)),
    }));
    try {
      const res = await socialApi.toggleSavePost(postId);
      set((state) => ({
        posts:
          isSavedTab && !res.saved
            ? state.posts.filter((p) => p.id !== postId)
            : state.posts.map((p) => (p.id === postId ? { ...p, saved: res.saved } : p)),
      }));
    } catch {
      set({ posts: prevPosts });
    }
  },

  votePoll: async (postId, optionIdx) => {
    const summary = await socialApi.votePoll(postId, optionIdx);
    set((state) => ({
      posts: state.posts.map((p) => (p.id === postId ? { ...p, pollSummary: summary } : p)),
    }));
    return summary;
  },

  loadComments: async (postId, loadMore = false) => {
    const current = get().commentsByPost[postId];
    if (current?.isLoading) return;
    if (loadMore && (!current?.hasMore || !current?.nextCursor)) return;

    set((state) => ({
      commentsByPost: {
        ...state.commentsByPost,
        [postId]: {
          items: current?.items || [],
          nextCursor: current?.nextCursor ?? null,
          hasMore: current?.hasMore ?? false,
          loaded: current?.loaded ?? false,
          isLoading: true,
        },
      },
    }));

    try {
      const page = await socialApi.listComments(postId, loadMore ? current?.nextCursor : null, 20);
      set((state) => {
        const prevItems = loadMore ? state.commentsByPost[postId]?.items || [] : [];
        const ids = new Set(prevItems.map((c) => c.id));
        return {
          commentsByPost: {
            ...state.commentsByPost,
            [postId]: {
              items: [...prevItems, ...page.items.filter((c) => !ids.has(c.id))],
              nextCursor: page.nextCursor,
              hasMore: page.hasMore,
              isLoading: false,
              loaded: true,
            },
          },
        };
      });
    } catch {
      set((state) => ({
        commentsByPost: {
          ...state.commentsByPost,
          [postId]: {
            items: current?.items || [],
            nextCursor: current?.nextCursor ?? null,
            hasMore: current?.hasMore ?? false,
            isLoading: false,
            loaded: true,
          },
        },
      }));
    }
  },

  addComment: async (postId, content, parentId = null) => {
    const created = await socialApi.createComment(postId, content, parentId);
    set((state) => {
      const existing = state.commentsByPost[postId] || {
        items: [],
        nextCursor: null,
        hasMore: false,
        isLoading: false,
        loaded: true,
      };
      let nextItems: SocialComment[];
      if (created.parentId) {
        nextItems = existing.items.map((root) =>
          root.id === created.parentId
            ? { ...root, replies: [...root.replies, created] }
            : root
        );
      } else {
        nextItems = [...existing.items, created];
      }
      return {
        commentsByPost: {
          ...state.commentsByPost,
          [postId]: { ...existing, items: nextItems, loaded: true },
        },
        posts: state.posts.map((p) =>
          p.id === postId ? { ...p, commentCount: p.commentCount + 1 } : p
        ),
      };
    });
  },

  removeComment: async (postId, commentId) => {
    await socialApi.deleteComment(commentId);
    set((state) => {
      const existing = state.commentsByPost[postId];
      if (!existing) return state;
      let removedCount = 0;
      const nextItems: SocialComment[] = [];
      for (const root of existing.items) {
        if (root.id === commentId) {
          removedCount += 1 + root.replies.length;
          continue;
        }
        const filteredReplies = root.replies.filter((r) => r.id !== commentId);
        if (filteredReplies.length !== root.replies.length) {
          removedCount += root.replies.length - filteredReplies.length;
        }
        nextItems.push({ ...root, replies: filteredReplies });
      }
      return {
        commentsByPost: {
          ...state.commentsByPost,
          [postId]: { ...existing, items: nextItems },
        },
        posts: state.posts.map((p) =>
          p.id === postId
            ? { ...p, commentCount: Math.max(0, p.commentCount - Math.max(1, removedCount)) }
            : p
        ),
      };
    });
  },

  loadFurigana: async (postId) => {
    const cached = get().furiganaByPost[postId];
    if (cached) return cached;
    const res = await socialApi.getFurigana(postId);
    set((state) => ({
      furiganaByPost: { ...state.furiganaByPost, [postId]: res.lines },
    }));
    return res.lines;
  },
}));
