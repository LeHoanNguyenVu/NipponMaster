import { create } from 'zustand';
import type { ScreenType } from '../App';
import { socialApi, type SocialNotificationItem } from '../api/socialApi';

export interface NotificationItem {
  id: string;
  remoteId?: number;
  icon: string;
  avatarUrl?: string | null;
  title: string;
  desc: string;
  time: string;
  screen?: ScreenType;
  targetHash?: string;
  createdAt: number;
}

const DEFAULT_NOTIFICATIONS: NotificationItem[] = [
  {
    id: 'notif-jlpt-exam',
    icon: '📝',
    title: 'Đề Thi Thử JLPT Mới',
    desc: 'Đề thi thử JLPT các cấp độ N5 - N1 đã sẵn sàng để bạn thử sức.',
    time: 'Hệ thống',
    screen: 'exams',
    createdAt: Date.now() - 60 * 60 * 1000,
  },
];

const NOTIF_LIST_KEY = 'nippon_notifications_list_v2';
const NOTIF_READ_KEY = 'nippon_notifications_read_v2';

function formatNotifRelativeTime(iso: string): string {
  const diffSec = Math.max(1, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return 'Vừa xong';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} phút trước`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} giờ trước`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay} ngày trước`;
}

function mapRemoteNotification(n: SocialNotificationItem): NotificationItem {
  const actor = n.actorName || 'Một học viên';
  let icon = '🔔';
  let title = `${actor} vừa tương tác với bạn`;
  let desc = n.previewText || '';
  let targetHash = '#/dashboard';

  switch (n.type) {
    case 'POST_REACTION':
      icon = '❤️';
      title = `${actor} đã bày tỏ cảm xúc bài viết của bạn`;
      desc = n.previewText ? `"${n.previewText}"` : 'Nhấn để xem trên Bảng tin';
      break;
    case 'POST_COMMENT':
      icon = '💬';
      title = `${actor} đã bình luận bài viết của bạn`;
      desc = n.previewText ? `"${n.previewText}"` : 'Nhấn để xem bình luận';
      break;
    case 'COMMENT_REPLY':
      icon = '↩️';
      title = `${actor} đã trả lời bình luận của bạn`;
      desc = n.previewText ? `"${n.previewText}"` : 'Nhấn để xem phản hồi';
      break;
    case 'FRIEND_REQUEST':
      icon = '👋';
      title = `${actor} đã gửi lời mời kết bạn`;
      desc = 'Mở mục Bạn bè để Chấp nhận hoặc Xóa lời mời.';
      targetHash = '#/dashboard/friends';
      break;
    case 'FRIEND_ACCEPTED':
      icon = '🤝';
      title = `${actor} đã chấp nhận lời mời kết bạn`;
      desc = 'Hai bạn đã có thể nhắn tin và cùng học trên Bảng tin.';
      targetHash = '#/dashboard/friends';
      break;
    case 'VIDEO_LIKE':
      icon = '🎬';
      title = `${actor} đã thích thước phim của bạn`;
      desc = 'Mở Bảng tin để xem thước phim.';
      break;
    case 'VIDEO_COMMENT':
      icon = '💬';
      title = `${actor} đã bình luận thước phim của bạn`;
      desc = n.previewText ? `"${n.previewText}"` : 'Mở Bảng tin để xem bình luận.';
      break;
    default:
      break;
  }

  return {
    id: `social-${n.id}`,
    remoteId: n.id,
    icon,
    avatarUrl: n.actorAvatarUrl,
    title,
    desc,
    time: formatNotifRelativeTime(n.createdAt),
    screen: 'dashboard',
    targetHash,
    createdAt: new Date(n.createdAt).getTime(),
  };
}

interface NotificationState {
  notifications: NotificationItem[];
  readIds: string[];
  addNotification: (item: Omit<NotificationItem, 'createdAt'>) => void;
  syncRemoteNotifications: () => Promise<void>;
  markAsRead: (id: string) => void;
  markAllAsRead: () => void;
  getUnreadCount: () => number;
}

export const useNotificationStore = create<NotificationState>((set, get) => {
  let initialLocalList = DEFAULT_NOTIFICATIONS;
  try {
    const storedList = localStorage.getItem(NOTIF_LIST_KEY);
    if (storedList) {
      const parsed: NotificationItem[] = (JSON.parse(storedList) as NotificationItem[]).filter(
        (n) =>
          !n.id.startsWith('social-') &&
          n.id !== 'notif-listening-200' &&
          (n.screen as string) !== 'listening'
      );
      const ids = new Set(parsed.map((n) => n.id));
      initialLocalList = [...parsed, ...DEFAULT_NOTIFICATIONS.filter((n) => !ids.has(n.id))];
    }
  } catch {}

  let initialReadIds: string[] = [];
  try {
    const storedRead = localStorage.getItem(NOTIF_READ_KEY);
    if (storedRead) initialReadIds = JSON.parse(storedRead);
  } catch {}

  return {
    notifications: initialLocalList,
    readIds: initialReadIds,

    addNotification: (item) => {
      const newItem: NotificationItem = {
        ...item,
        createdAt: Date.now(),
      };
      set((state) => {
        const filtered = state.notifications.filter((n) => n.id !== item.id);
        const updated = [newItem, ...filtered];
        const updatedRead = state.readIds.filter((id) => id !== item.id);
        try {
          const localOnly = updated.filter((n) => !n.remoteId).slice(0, 15);
          localStorage.setItem(NOTIF_LIST_KEY, JSON.stringify(localOnly));
          localStorage.setItem(NOTIF_READ_KEY, JSON.stringify(updatedRead.filter((id) => !id.startsWith('social-'))));
        } catch {}
        return { notifications: updated, readIds: updatedRead };
      });
    },

    syncRemoteNotifications: async () => {
      try {
        const remote = await socialApi.listNotifications(20);
        const mapped = remote.map(mapRemoteNotification);
        const remoteReadIds = remote.filter((r) => r.read).map((r) => `social-${r.id}`);
        set((state) => {
          const localOnly = state.notifications.filter((n) => !n.remoteId);
          const localReadOnly = state.readIds.filter((id) => !id.startsWith('social-'));
          return {
            notifications: [...mapped, ...localOnly],
            readIds: Array.from(new Set([...localReadOnly, ...remoteReadIds])),
          };
        });
      } catch {
        // Giữ thông báo cục bộ nếu backend chưa restart để nạp bảng V42
      }
    },

    markAsRead: (id: string) => {
      const target = get().notifications.find((n) => n.id === id);
      if (target?.remoteId) {
        socialApi.markNotificationRead(target.remoteId).catch(() => {});
      }
      set((state) => {
        if (state.readIds.includes(id)) return state;
        const updated = [...state.readIds, id];
        try {
          localStorage.setItem(
            NOTIF_READ_KEY,
            JSON.stringify(updated.filter((rid) => !rid.startsWith('social-')))
          );
        } catch {}
        return { readIds: updated };
      });
    },

    markAllAsRead: () => {
      socialApi.markAllNotificationsRead().catch(() => {});
      set((state) => {
        const allIds = state.notifications.map((n) => n.id);
        try {
          localStorage.setItem(
            NOTIF_READ_KEY,
            JSON.stringify(allIds.filter((rid) => !rid.startsWith('social-')))
          );
        } catch {}
        return { readIds: allIds };
      });
    },

    getUnreadCount: () => {
      const { notifications, readIds } = get();
      return notifications.filter((n) => !readIds.includes(n.id)).length;
    },
  };
});
