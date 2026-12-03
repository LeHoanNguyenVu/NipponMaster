import axiosClient from './axiosClient';

export type ReactionType = 'LIKE' | 'LOVE' | 'HAHA' | 'SAD' | 'WOW' | 'ANGRY';
export type SocialFeedTab = 'ALL' | 'FRIENDS' | 'SAVED';
export type PostVisibility = 'PUBLIC' | 'FRIENDS';
export type PostType = 'TEXT' | 'QUESTION' | 'ACHIEVEMENT' | 'POLL' | 'RESOURCE_SHARE';

export interface SocialAuthor {
  id: number;
  fullName: string;
  avatarUrl?: string | null;
  jlptLevel?: string | null;
  role?: string | null;
}

export interface SocialMediaItem {
  url: string;
  width?: number | null;
  height?: number | null;
  alt?: string | null;
}

export interface SocialPost {
  id: number;
  author: SocialAuthor;
  postType: PostType | string;
  content: string;
  jlptTag?: string | null;
  topicTag?: string | null;
  visibility: PostVisibility | string;
  mediaUrls: SocialMediaItem[];
  metadata?: Record<string, unknown>;
  reactionCount: number;
  reactionCounts: Record<string, number>;
  commentCount: number;
  pinned: boolean;
  myReaction?: ReactionType | null;
  saved: boolean;
  owner: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SocialComment {
  id: number;
  postId: number;
  parentId?: number | null;
  author: SocialAuthor;
  content: string;
  owner: boolean;
  canDelete: boolean;
  createdAt: string;
  replies: SocialComment[];
}

export interface CursorPage<T> {
  items: T[];
  nextCursor: number | null;
  hasMore: boolean;
}

export interface FuriganaToken {
  s: string;
  r: string | null;
}

export interface FuriganaResponse {
  postId: number;
  lines: FuriganaToken[][];
}

export interface ReactionResult {
  postId: number;
  myReaction: ReactionType | null;
  reactionCount: number;
  reactionCounts: Record<string, number>;
}

export interface UploadedMediaResult {
  url: string;
  contentType: string;
  sizeBytes: number;
}

export interface SubtitleCue {
  startSec: number;
  endSec: number;
  textJa: string;
  textVi: string;
}

export interface ShortVideo {
  id: number;
  author: SocialAuthor;
  title: string;
  description?: string | null;
  videoUrl: string;
  thumbnailUrl?: string | null;
  durationSec: number;
  jlptTag?: string | null;
  category: string;
  subtitles: SubtitleCue[];
  viewCount: number;
  likeCount: number;
  commentCount: number;
  liked: boolean;
  owner: boolean;
  createdAt: string;
}

export interface VideoComment {
  id: number;
  videoId: number;
  author: SocialAuthor;
  content: string;
  owner: boolean;
  canDelete: boolean;
  createdAt: string;
}

export interface ListPostsParams {
  tab?: SocialFeedTab;
  jlpt?: string | null;
  topic?: string | null;
  q?: string | null;
  authorId?: number | null;
  cursor?: number | null;
  limit?: number;
}

export interface CreatePostPayload {
  postType?: PostType;
  content: string;
  jlptTag?: string | null;
  topicTag?: string | null;
  visibility?: PostVisibility;
  mediaUrls?: SocialMediaItem[];
  metadata?: Record<string, unknown>;
}

export interface UpdatePostPayload {
  content: string;
  jlptTag?: string | null;
  topicTag?: string | null;
  visibility?: PostVisibility;
}

function unwrap<T>(res: unknown): T {
  const obj = res as { data?: T } | null;
  if (obj && typeof obj === 'object' && 'data' in obj && obj.data !== undefined) {
    return obj.data;
  }
  return res as T;
}

function normalizePost(raw: any): SocialPost {
  return {
    ...raw,
    mediaUrls: Array.isArray(raw?.mediaUrls) ? raw.mediaUrls : [],
    reactionCounts: raw?.reactionCounts || {},
    pinned: Boolean(raw?.pinned ?? raw?.isPinned),
    saved: Boolean(raw?.saved ?? raw?.isSaved),
    owner: Boolean(raw?.owner ?? raw?.isOwner),
  };
}

function normalizeComment(raw: any): SocialComment {
  return {
    ...raw,
    owner: Boolean(raw?.owner ?? raw?.isOwner),
    canDelete: Boolean(raw?.canDelete),
    replies: Array.isArray(raw?.replies) ? raw.replies.map(normalizeComment) : [],
  };
}

export const socialApi = {
  async listPosts(params: ListPostsParams = {}): Promise<CursorPage<SocialPost>> {
    const query: Record<string, string | number> = {
      tab: params.tab || 'ALL',
      limit: params.limit || 10,
    };
    if (params.jlpt) query.jlpt = params.jlpt;
    if (params.topic) query.topic = params.topic;
    if (params.q && params.q.trim()) query.q = params.q.trim();
    if (params.authorId) query.authorId = params.authorId;
    if (params.cursor) query.cursor = params.cursor;

    const res = await axiosClient.get('/social/posts', { params: query });
    const page = unwrap<CursorPage<any>>(res);
    return {
      items: (page?.items || []).map(normalizePost),
      nextCursor: page?.nextCursor ?? null,
      hasMore: Boolean(page?.hasMore),
    };
  },

  async createPost(payload: CreatePostPayload): Promise<SocialPost> {
    const res = await axiosClient.post('/social/posts', payload);
    return normalizePost(unwrap<any>(res));
  },

  async updatePost(postId: number, payload: UpdatePostPayload): Promise<SocialPost> {
    const res = await axiosClient.put(`/social/posts/${postId}`, payload);
    return normalizePost(unwrap<any>(res));
  },

  async deletePost(postId: number): Promise<void> {
    await axiosClient.delete(`/social/posts/${postId}`);
  },

  async reactToPost(postId: number, type: ReactionType | null): Promise<ReactionResult> {
    const res = await axiosClient.put(`/social/posts/${postId}/reaction`, { type });
    return unwrap<ReactionResult>(res);
  },

  async toggleSavePost(postId: number): Promise<{ postId: number; saved: boolean }> {
    const res = await axiosClient.post(`/social/posts/${postId}/save`);
    return unwrap<{ postId: number; saved: boolean }>(res);
  },

  async listComments(
    postId: number,
    cursor?: number | null,
    limit = 20
  ): Promise<CursorPage<SocialComment>> {
    const params: Record<string, number> = { limit };
    if (cursor) params.cursor = cursor;
    const res = await axiosClient.get(`/social/posts/${postId}/comments`, { params });
    const page = unwrap<CursorPage<any>>(res);
    return {
      items: (page?.items || []).map(normalizeComment),
      nextCursor: page?.nextCursor ?? null,
      hasMore: Boolean(page?.hasMore),
    };
  },

  async createComment(
    postId: number,
    content: string,
    parentId?: number | null
  ): Promise<SocialComment> {
    const res = await axiosClient.post(`/social/posts/${postId}/comments`, {
      content,
      parentId: parentId ?? null,
    });
    return normalizeComment(unwrap<any>(res));
  },

  async deleteComment(commentId: number): Promise<void> {
    await axiosClient.delete(`/social/comments/${commentId}`);
  },

  async getFurigana(postId: number): Promise<FuriganaResponse> {
    const res = await axiosClient.post(`/social/posts/${postId}/furigana`);
    return unwrap<FuriganaResponse>(res);
  },

  async uploadImage(file: File, folder: 'posts' | 'stories' = 'posts'): Promise<UploadedMediaResult> {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('folder', folder);
    const res = await axiosClient.post('/social/media/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return unwrap<UploadedMediaResult>(res);
  },

  async listVideos(params: { jlpt?: string | null; category?: string | null; cursor?: number | null; limit?: number } = {}): Promise<CursorPage<ShortVideo>> {
    const query: Record<string, string | number> = { limit: params.limit || 12 };
    if (params.jlpt) query.jlpt = params.jlpt;
    if (params.category) query.category = params.category;
    if (params.cursor) query.cursor = params.cursor;
    const res = await axiosClient.get('/social/videos', { params: query });
    const page = unwrap<CursorPage<any>>(res);
    return {
      items: (page?.items || []).map((v: any) => ({
        ...v,
        subtitles: Array.isArray(v?.subtitles) ? v.subtitles : [],
        liked: Boolean(v?.liked),
        owner: Boolean(v?.owner),
      })),
      nextCursor: page?.nextCursor ?? null,
      hasMore: Boolean(page?.hasMore),
    };
  },

  async uploadVideo(payload: {
    video: File;
    thumbnail?: Blob | null;
    title: string;
    description?: string;
    durationSec: number;
    jlptTag?: string;
    category: string;
    subtitles?: SubtitleCue[];
  }): Promise<ShortVideo> {
    const fd = new FormData();
    fd.append('video', payload.video);
    if (payload.thumbnail) {
      fd.append('thumbnail', payload.thumbnail, 'thumbnail.jpg');
    }
    fd.append('title', payload.title);
    if (payload.description) fd.append('description', payload.description);
    fd.append('durationSec', String(Math.round(payload.durationSec || 0)));
    if (payload.jlptTag) fd.append('jlptTag', payload.jlptTag);
    fd.append('category', payload.category);
    if (payload.subtitles && payload.subtitles.length > 0) {
      fd.append('subtitlesJson', JSON.stringify(payload.subtitles));
    }
    const res = await axiosClient.post('/social/videos', fd, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 120000,
    });
    const v = unwrap<any>(res);
    return {
      ...v,
      subtitles: Array.isArray(v?.subtitles) ? v.subtitles : [],
      liked: Boolean(v?.liked),
      owner: Boolean(v?.owner),
    };
  },

  async deleteVideo(videoId: number): Promise<void> {
    await axiosClient.delete(`/social/videos/${videoId}`);
  },

  async recordVideoView(videoId: number): Promise<{ videoId: number; viewCount: number; incremented: boolean }> {
    const res = await axiosClient.post(`/social/videos/${videoId}/view`);
    return unwrap(res);
  },

  async toggleVideoLike(videoId: number): Promise<{ videoId: number; liked: boolean; likeCount: number }> {
    const res = await axiosClient.post(`/social/videos/${videoId}/like`);
    return unwrap(res);
  },

  async listVideoComments(videoId: number, cursor?: number | null, limit = 20): Promise<CursorPage<VideoComment>> {
    const params: Record<string, number> = { limit };
    if (cursor) params.cursor = cursor;
    const res = await axiosClient.get(`/social/videos/${videoId}/comments`, { params });
    const page = unwrap<CursorPage<any>>(res);
    return {
      items: (page?.items || []).map((c: any) => ({
        ...c,
        owner: Boolean(c?.owner),
        canDelete: Boolean(c?.canDelete),
      })),
      nextCursor: page?.nextCursor ?? null,
      hasMore: Boolean(page?.hasMore),
    };
  },

  async addVideoComment(videoId: number, content: string): Promise<VideoComment> {
    const res = await axiosClient.post(`/social/videos/${videoId}/comments`, { content });
    const c = unwrap<any>(res);
    return { ...c, owner: Boolean(c?.owner), canDelete: Boolean(c?.canDelete) };
  },

  async deleteVideoComment(commentId: number): Promise<void> {
    await axiosClient.delete(`/social/videos/comments/${commentId}`);
  },
};
