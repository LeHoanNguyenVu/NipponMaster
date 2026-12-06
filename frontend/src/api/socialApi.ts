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
  pollSummary?: PollSummary | null;
  createdAt: string;
  updatedAt: string;
}

export interface PollOptionResult {
  idx: number;
  text: string;
  votes: number;
  percent: number;
}

export interface PollSummary {
  question?: string | null;
  options: PollOptionResult[];
  totalVotes: number;
  myVoteOptionIdx?: number | null;
  correctOptionIdx?: number | null;
  quizMode: boolean;
}

export type SocialNotificationType =
  | 'POST_REACTION'
  | 'POST_COMMENT'
  | 'COMMENT_REPLY'
  | 'FRIEND_REQUEST'
  | 'FRIEND_ACCEPTED'
  | 'VIDEO_LIKE'
  | 'VIDEO_COMMENT';

export interface SocialNotificationItem {
  id: number;
  type: SocialNotificationType | string;
  targetType?: string | null;
  targetId?: number | null;
  previewText?: string | null;
  read: boolean;
  createdAt: string;
  actorId: number;
  actorName: string;
  actorAvatarUrl?: string | null;
  actorJlptLevel?: string | null;
}

export interface ChatMessage {
  id: number;
  senderId: number;
  senderName?: string | null;
  senderAvatarUrl?: string | null;
  receiverId?: number | null;
  roomId?: number | null;
  content: string;
  mediaType?: 'IMAGE' | 'VIDEO' | null;
  mediaUrl?: string | null;
  read: boolean;
  fromMe: boolean;
  createdAt: string;
}

export interface ChatRoomMember {
  id: number;
  fullName: string;
  avatarUrl?: string | null;
  jlptLevel?: string | null;
  role: string;
  online: boolean;
}

export interface ChatRoom {
  id: number;
  name: string;
  creatorId: number;
  memberCount: number;
  members: ChatRoomMember[];
  lastMessage?: string | null;
  lastSenderName?: string | null;
  lastMessageAt?: string | null;
  unreadCount: number;
}

export type ReportTargetType = 'POST' | 'COMMENT' | 'VIDEO' | 'STORY';
export type ReportReason = 'SPAM' | 'INAPPROPRIATE' | 'HARASSMENT' | 'MISINFORMATION' | 'OTHER';

export interface SocialReportItem {
  id: number;
  reporterId: number;
  reporterName: string;
  targetType: ReportTargetType | string;
  targetId: number;
  targetAuthorId?: number | null;
  targetAuthorName?: string | null;
  targetPreview?: string | null;
  reason: ReportReason | string;
  detail?: string | null;
  status: 'PENDING' | 'RESOLVED_HIDDEN' | 'DISMISSED' | string;
  reviewedBy?: number | null;
  reviewedAt?: string | null;
  createdAt: string;
}

export interface ModerationStats {
  pendingReports: number;
  resolvedHidden: number;
  dismissedReports: number;
  activePosts: number;
  activeVideos: number;
}

export interface AdminSocialPostSummary {
  id: number;
  authorId: number;
  authorName: string;
  authorRole?: string | null;
  postType: string;
  contentPreview: string;
  jlptTag?: string | null;
  reactionCount: number;
  commentCount: number;
  pinned: boolean;
  status: string;
  createdAt: string;
}

export interface AdminTargetDetail {
  targetType: ReportTargetType | string;
  targetId: number;
  status: string;
  authorId: number;
  authorName: string;
  authorAvatarUrl?: string | null;
  authorRole?: string | null;
  authorJlptLevel?: string | null;
  title?: string | null;
  content?: string | null;
  postType?: string | null;
  jlptTag?: string | null;
  visibility?: string | null;
  pinned: boolean;
  imageUrls: string[];
  videoUrl?: string | null;
  thumbnailUrl?: string | null;
  pollOptions: string[];
  parentPostPreview?: string | null;
  reactionCount: number;
  commentCount: number;
  viewCount: number;
  createdAt: string;
}

export interface UploadedChatMedia {
  url: string;
  mediaType: 'IMAGE' | 'VIDEO';
  contentType: string;
  sizeBytes: number;
}

export interface ChatConversation {
  friendId: number;
  friendName: string;
  friendAvatarUrl?: string | null;
  friendJlptLevel?: string | null;
  online: boolean;
  lastMessage?: string | null;
  lastMessageAt?: string | null;
  unreadCount: number;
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

export type FriendshipStatus =
  | 'NONE'
  | 'PENDING_SENT'
  | 'PENDING_RECEIVED'
  | 'ACCEPTED'
  | 'BLOCKED'
  | 'SELF';

export interface FriendUser {
  id: number;
  fullName: string;
  avatarUrl?: string | null;
  jlptLevel?: string | null;
  targetLevel?: string | null;
  role?: string | null;
  bio?: string | null;
  online: boolean;
  friendshipStatus: FriendshipStatus;
  connectedAt?: string | null;
}

export interface FriendRequestsResponse {
  incoming: FriendUser[];
  outgoing: FriendUser[];
}

export interface UserProfile {
  id: number;
  fullName: string;
  avatarUrl?: string | null;
  jlptLevel?: string | null;
  targetLevel?: string | null;
  role?: string | null;
  coverUrl?: string | null;
  bio?: string | null;
  studyGoal?: string | null;
  friendCount: number;
  postCount: number;
  online: boolean;
  friendshipStatus: FriendshipStatus;
}

export interface StudyGroup {
  id: number;
  name: string;
  description?: string | null;
  jlptTag: string;
  creatorId: number;
  creatorName: string;
  memberCount: number;
  joined: boolean;
  owner: boolean;
  createdAt: string;
}

export type StoryType = 'STREAK_CHECKIN' | 'PHOTO' | 'QUOTE' | 'MILESTONE';
export type StoryTheme = 'WASHI_CRIMSON' | 'MATCHA_ZEN' | 'INDIGO_NIGHT' | 'SAKURA_DAWN';

export interface SocialStory {
  id: number;
  author: SocialAuthor;
  storyType: StoryType | string;
  caption?: string | null;
  imageUrl?: string | null;
  bgTheme: StoryTheme | string;
  metadata?: Record<string, unknown>;
  viewCount: number;
  viewedByMe: boolean;
  owner: boolean;
  expiresAt: string;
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

  // --- Phase 4: Presence, Friends, Profiles, Groups & Stories ---

  async sendHeartbeat(): Promise<void> {
    await axiosClient.post('/social/presence/heartbeat');
  },

  async listFriends(): Promise<FriendUser[]> {
    const res = await axiosClient.get('/social/friends');
    return unwrap<FriendUser[]>(res) || [];
  },

  async listFriendRequests(): Promise<FriendRequestsResponse> {
    const res = await axiosClient.get('/social/friends/requests');
    const data = unwrap<FriendRequestsResponse>(res);
    return {
      incoming: data?.incoming || [],
      outgoing: data?.outgoing || [],
    };
  },

  async listSuggestions(limit = 8): Promise<FriendUser[]> {
    const res = await axiosClient.get('/social/friends/suggestions', { params: { limit } });
    return unwrap<FriendUser[]>(res) || [];
  },

  async searchUsers(q: string): Promise<FriendUser[]> {
    const res = await axiosClient.get('/social/users/search', { params: { q } });
    return unwrap<FriendUser[]>(res) || [];
  },

  async sendFriendRequest(targetUserId: number): Promise<void> {
    await axiosClient.post(`/social/friends/request/${targetUserId}`);
  },

  async acceptFriendRequest(requesterId: number): Promise<void> {
    await axiosClient.post(`/social/friends/accept/${requesterId}`);
  },

  async removeOrCancelFriend(otherUserId: number): Promise<void> {
    await axiosClient.delete(`/social/friends/${otherUserId}`);
  },

  async blockUser(targetUserId: number): Promise<void> {
    await axiosClient.post(`/social/friends/block/${targetUserId}`);
  },

  async getUserProfile(userId: number): Promise<UserProfile> {
    const res = await axiosClient.get(`/social/users/${userId}/profile`);
    return unwrap<UserProfile>(res);
  },

  async updateOwnProfile(payload: {
    coverUrl?: string | null;
    bio?: string | null;
    studyGoal?: string | null;
  }): Promise<UserProfile> {
    const res = await axiosClient.put('/social/profile', payload);
    return unwrap<UserProfile>(res);
  },

  async listGroups(q?: string): Promise<StudyGroup[]> {
    const res = await axiosClient.get('/social/groups', { params: q ? { q } : undefined });
    return unwrap<StudyGroup[]>(res) || [];
  },

  async createGroup(payload: { name: string; description?: string; jlptTag: string }): Promise<StudyGroup> {
    const res = await axiosClient.post('/social/groups', payload);
    return unwrap<StudyGroup>(res);
  },

  async joinGroup(groupId: number): Promise<StudyGroup> {
    const res = await axiosClient.post(`/social/groups/${groupId}/join`);
    return unwrap<StudyGroup>(res);
  },

  async leaveGroup(groupId: number): Promise<StudyGroup> {
    const res = await axiosClient.delete(`/social/groups/${groupId}/leave`);
    return unwrap<StudyGroup>(res);
  },

  async listStories(): Promise<SocialStory[]> {
    const res = await axiosClient.get('/social/stories');
    return unwrap<SocialStory[]>(res) || [];
  },

  async createStory(payload: {
    storyType: StoryType;
    caption?: string | null;
    imageUrl?: string | null;
    bgTheme?: StoryTheme;
    metadata?: Record<string, unknown>;
  }): Promise<SocialStory> {
    const res = await axiosClient.post('/social/stories', payload);
    return unwrap<SocialStory>(res);
  },

  async markStoryViewed(storyId: number): Promise<{ storyId: number; viewCount: number; viewedByMe: boolean }> {
    const res = await axiosClient.post(`/social/stories/${storyId}/view`);
    return unwrap(res);
  },

  async deleteStory(storyId: number): Promise<void> {
    await axiosClient.delete(`/social/stories/${storyId}`);
  },

  // --- Phase 5: Polls, Real Notifications & 1-1 Friend Mini-Chat ---

  async votePoll(postId: number, optionIdx: number): Promise<PollSummary> {
    const res = await axiosClient.post(`/social/posts/${postId}/vote`, { optionIdx });
    return unwrap<PollSummary>(res);
  },

  async listNotifications(limit = 20): Promise<SocialNotificationItem[]> {
    const res = await axiosClient.get('/social/notifications', { params: { limit } });
    return unwrap<SocialNotificationItem[]>(res) || [];
  },

  async getNotificationUnreadCount(): Promise<number> {
    const res = await axiosClient.get('/social/notifications/unread-count');
    const data = unwrap<{ unreadCount: number }>(res);
    return data?.unreadCount ?? 0;
  },

  async markNotificationRead(notificationId: number): Promise<void> {
    await axiosClient.put(`/social/notifications/${notificationId}/read`);
  },

  async markAllNotificationsRead(): Promise<void> {
    await axiosClient.put('/social/notifications/read-all');
  },

  async listChatConversations(): Promise<ChatConversation[]> {
    const res = await axiosClient.get('/social/chat/conversations');
    return unwrap<ChatConversation[]>(res) || [];
  },

  async listChatMessages(
    friendId: number,
    cursor?: number | null,
    limit = 30
  ): Promise<CursorPage<ChatMessage>> {
    const params: Record<string, number> = { limit };
    if (cursor) params.cursor = cursor;
    const res = await axiosClient.get(`/social/chat/messages/${friendId}`, { params });
    const page = unwrap<CursorPage<ChatMessage>>(res);
    return {
      items: page?.items || [],
      nextCursor: page?.nextCursor ?? null,
      hasMore: Boolean(page?.hasMore),
    };
  },

  async sendChatMessage(
    friendId: number,
    content: string,
    media?: { mediaType: 'IMAGE' | 'VIDEO'; mediaUrl: string } | null
  ): Promise<ChatMessage> {
    const res = await axiosClient.post(`/social/chat/messages/${friendId}`, {
      content,
      mediaType: media?.mediaType ?? null,
      mediaUrl: media?.mediaUrl ?? null,
    });
    return unwrap<ChatMessage>(res);
  },

  async uploadChatMedia(file: File): Promise<UploadedChatMedia> {
    const formData = new FormData();
    formData.append('file', file);
    const res = await axiosClient.post('/social/chat/media', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return unwrap<UploadedChatMedia>(res);
  },

  async markChatRead(friendId: number): Promise<void> {
    await axiosClient.put(`/social/chat/messages/${friendId}/read`);
  },

  // --- Multi-User Group Chat Rooms ---

  async listChatRooms(): Promise<ChatRoom[]> {
    const res = await axiosClient.get('/social/chat/rooms');
    return unwrap<ChatRoom[]>(res) || [];
  },

  async createChatRoom(payload: { name: string; memberIds: number[] }): Promise<ChatRoom> {
    const res = await axiosClient.post('/social/chat/rooms', payload);
    return unwrap<ChatRoom>(res);
  },

  async addChatRoomMember(roomId: number, userId: number): Promise<ChatRoom> {
    const res = await axiosClient.post(`/social/chat/rooms/${roomId}/members`, { userId });
    return unwrap<ChatRoom>(res);
  },

  async leaveChatRoom(roomId: number): Promise<void> {
    await axiosClient.delete(`/social/chat/rooms/${roomId}/leave`);
  },

  async listRoomMessages(
    roomId: number,
    cursor?: number | null,
    limit = 30
  ): Promise<CursorPage<ChatMessage>> {
    const params: Record<string, number> = { limit };
    if (cursor) params.cursor = cursor;
    const res = await axiosClient.get(`/social/chat/rooms/${roomId}/messages`, { params });
    const page = unwrap<CursorPage<ChatMessage>>(res);
    return {
      items: page?.items || [],
      nextCursor: page?.nextCursor ?? null,
      hasMore: Boolean(page?.hasMore),
    };
  },

  async sendRoomMessage(
    roomId: number,
    content: string,
    media?: { mediaType: 'IMAGE' | 'VIDEO'; mediaUrl: string } | null
  ): Promise<ChatMessage> {
    const res = await axiosClient.post(`/social/chat/rooms/${roomId}/messages`, {
      content,
      mediaType: media?.mediaType ?? null,
      mediaUrl: media?.mediaUrl ?? null,
    });
    return unwrap<ChatMessage>(res);
  },

  async markRoomRead(roomId: number): Promise<void> {
    await axiosClient.put(`/social/chat/rooms/${roomId}/read`);
  },

  // --- Phase 6: Reports & Admin Moderation ---

  async submitReport(payload: {
    targetType: ReportTargetType;
    targetId: number;
    reason: ReportReason;
    detail?: string;
  }): Promise<{ reportId: number }> {
    const res = await axiosClient.post('/social/reports', payload);
    return unwrap<{ reportId: number }>(res);
  },

  async adminGetModerationStats(): Promise<ModerationStats> {
    const res = await axiosClient.get('/admin/social/stats');
    return unwrap<ModerationStats>(res);
  },

  async adminListReports(status = 'PENDING', limit = 40): Promise<SocialReportItem[]> {
    const res = await axiosClient.get('/admin/social/reports', { params: { status, limit } });
    return unwrap<SocialReportItem[]>(res) || [];
  },

  async adminHideReportTarget(reportId: number): Promise<void> {
    await axiosClient.post(`/admin/social/reports/${reportId}/hide`);
  },

  async adminDismissReport(reportId: number): Promise<void> {
    await axiosClient.post(`/admin/social/reports/${reportId}/dismiss`);
  },

  async adminListRecentPosts(limit = 30): Promise<AdminSocialPostSummary[]> {
    const res = await axiosClient.get('/admin/social/posts', { params: { limit } });
    return unwrap<AdminSocialPostSummary[]>(res) || [];
  },

  async adminTogglePinPost(postId: number): Promise<{ postId: number; pinned: boolean }> {
    const res = await axiosClient.post(`/admin/social/posts/${postId}/pin`);
    return unwrap<{ postId: number; pinned: boolean }>(res);
  },

  async adminHidePost(postId: number): Promise<void> {
    await axiosClient.post(`/admin/social/posts/${postId}/hide`);
  },

  async adminGetTargetDetail(targetType: string, targetId: number): Promise<AdminTargetDetail> {
    const res = await axiosClient.get(`/admin/social/targets/${targetType}/${targetId}`);
    return unwrap<AdminTargetDetail>(res);
  },
};
