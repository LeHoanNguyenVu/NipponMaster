import { create } from 'zustand';
import type { ScreenType } from '../App';
import { socialApi, type SocialNotificationItem } from '../api/socialApi';
import { getUserScope } from '../utils/userScope';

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

function loadScopedLocalNotifications(scope: string): { list: NotificationItem[]; readIds: string[] } {
  let list = DEFAULT_NOTIFICATIONS;
  try {
    const storedList = localStorage.getItem(`${scope}${NOTIF_LIST_KEY}`);
    if (storedList) {
      const parsed: NotificationItem[] = (JSON.parse(storedList) as NotificationItem[]).filter(
        (n) =>
          !n.id.startsWith('social-') &&
          n.id !== 'notif-listening-200' &&
          (n.screen as string) !== 'listening'
      );
      const ids = new Set(parsed.map((n) => n.id));
      list = [...parsed, ...DEFAULT_NOTIFICATIONS.filter((n) => !ids.has(n.id))];
    }
  } catch {}

  let readIds: string[] = [];
  try {
    const storedRead = localStorage.getItem(`${scope}${NOTIF_READ_KEY}`);
    if (storedRead) readIds = JSON.parse(storedRead);
  } catch {}

  return { list, readIds };
}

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
  let screen: ScreenType = 'dashboard';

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
    case 'COURSE_NEW_MATERIAL':
      icon = '📚';
      title = `${actor} đã đăng học liệu mới`;
      desc = n.previewText || 'Mở khóa học để xem tài liệu mới.';
      screen = 'courses';
      targetHash = n.targetId ? `#/courses/${n.targetId}` : '#/courses';
      break;
    case 'COURSE_NEW_QUIZ':
      icon = '📝';
      title = `${actor} đã tạo bài Quiz mới`;
      desc = n.previewText || 'Mở khóa học để làm bài kiểm tra.';
      screen = 'courses';
      targetHash = n.targetId ? `#/courses/${n.targetId}` : '#/courses';
      break;
    case 'COURSE_NEW_ASSIGNMENT':
      icon = '📤';
      title = `${actor} đã giao bài tập mới`;
      desc = n.previewText || 'Mở khóa học để xem yêu cầu và hạn nộp.';
      screen = 'courses';
      targetHash = n.targetId ? `#/courses/${n.targetId}` : '#/courses';
      break;
    case 'COURSE_ASSIGNMENT_GRADED':
      icon = '🎓';
      title = `${actor} đã chấm bài tập của bạn`;
      desc = n.previewText || 'Mở tab Bảng điểm (Grades) để xem điểm và nhận xét.';
      screen = 'courses';
      targetHash = n.targetId ? `#/courses/${n.targetId}` : '#/courses';
      break;
    case 'COURSE_SCHEDULE_UPDATED':
      icon = '📅';
      title = `${actor} đã cập nhật lịch học`;
      desc = n.previewText || 'Kiểm tra lịch học mới trên hộp Lịch.';
      screen = 'courses';
      targetHash = n.targetId ? `#/courses/${n.targetId}` : '#/courses';
      break;
    case 'COURSE_REMINDER':
      icon = '⏰';
      title = `${actor} gửi lời nhắc học tập`;
      desc = n.previewText || 'Hãy kiểm tra tiến độ khóa học và hoàn thành bài tập đúng hạn nhé!';
      screen = 'courses';
      targetHash = n.targetId ? `#/courses/${n.targetId}` : '#/courses';
      break;
    case 'COURSE_NEW_ENROLLMENT':
      icon = '💰';
      title = `${actor} vừa đăng ký khóa học của bạn`;
      desc = n.previewText || 'Xem chi tiết doanh thu và danh sách học viên.';
      screen = 'courses';
      targetHash = n.targetId ? `#/courses/${n.targetId}` : '#/courses';
      break;
    case 'COURSE_MEETING_STARTED': {
      icon = '🎥';
      title = `${actor} vừa mở phòng học Online`;
      const raw = n.previewText || '';
      if (raw.startsWith('ROOM:') && raw.includes('|')) {
        const idx = raw.indexOf('|');
        const roomCode = raw.slice(5, idx).trim();
        desc = raw.slice(idx + 1).trim() || 'Nhấn để tham gia phòng học ngay';
        screen = 'meet';
        targetHash = roomCode ? `#/meet/${roomCode}` : '#/meet';
      } else {
        desc = raw || 'Nhấn để tham gia phòng học ngay';
        screen = 'meet';
        targetHash = '#/meet';
      }
      break;
    }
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
    screen,
    targetHash,
    createdAt: new Date(n.createdAt).getTime(),
  };
}

interface NotificationState {
  activeScope: string;
  notifications: NotificationItem[];
  readIds: string[];
  addNotification: (item: Omit<NotificationItem, 'createdAt'>) => void;
  syncRemoteNotifications: () => Promise<void>;
  markAsRead: (id: string) => void;
  markAllAsRead: () => void;
  getUnreadCount: () => number;
}

export const useNotificationStore = create<NotificationState>((set, get) => {
  const initialScope = getUserScope();
  const initial = loadScopedLocalNotifications(initialScope);

  return {
    activeScope: initialScope,
    notifications: initial.list,
    readIds: initial.readIds,

    addNotification: (item) => {
      const scope = getUserScope();
      const newItem: NotificationItem = {
        ...item,
        createdAt: Date.now(),
      };
      set((state) => {
        const baseList = state.activeScope === scope ? state.notifications : loadScopedLocalNotifications(scope).list;
        const baseRead = state.activeScope === scope ? state.readIds : loadScopedLocalNotifications(scope).readIds;
        const filtered = baseList.filter((n) => n.id !== item.id);
        const updated = [newItem, ...filtered];
        const updatedRead = baseRead.filter((id) => id !== item.id);
        try {
          const localOnly = updated.filter((n) => !n.remoteId).slice(0, 15);
          localStorage.setItem(`${scope}${NOTIF_LIST_KEY}`, JSON.stringify(localOnly));
          localStorage.setItem(`${scope}${NOTIF_READ_KEY}`, JSON.stringify(updatedRead.filter((id) => !id.startsWith('social-'))));
        } catch {}
        return { activeScope: scope, notifications: updated, readIds: updatedRead };
      });
    },

    syncRemoteNotifications: async () => {
      const scope = getUserScope();
      const scopedLocal = loadScopedLocalNotifications(scope);
      try {
        const remote = await socialApi.listNotifications(20);
        const mapped = remote.map(mapRemoteNotification);
        const remoteReadIds = remote.filter((r) => r.read).map((r) => `social-${r.id}`);
        set((state) => {
          const localOnly = state.activeScope === scope
            ? state.notifications.filter((n) => !n.remoteId)
            : scopedLocal.list;
          const localReadOnly = state.activeScope === scope
            ? state.readIds.filter((id) => !id.startsWith('social-'))
            : scopedLocal.readIds.filter((id) => !id.startsWith('social-'));
          return {
            activeScope: scope,
            notifications: [...mapped, ...localOnly],
            readIds: Array.from(new Set([...localReadOnly, ...remoteReadIds])),
          };
        });
      } catch {
        // Khi đổi tài khoản vẫn làm mới thông báo cục bộ theo scope mới để không lộ thông báo user trước
        if (get().activeScope !== scope) {
          set({ activeScope: scope, notifications: scopedLocal.list, readIds: scopedLocal.readIds });
        }
      }
    },

    markAsRead: (id: string) => {
      const scope = getUserScope();
      const target = get().notifications.find((n) => n.id === id);
      if (target?.remoteId) {
        socialApi.markNotificationRead(target.remoteId).catch(() => {});
      }
      set((state) => {
        if (state.readIds.includes(id)) return state;
        const updated = [...state.readIds, id];
        try {
          localStorage.setItem(
            `${scope}${NOTIF_READ_KEY}`,
            JSON.stringify(updated.filter((rid) => !rid.startsWith('social-')))
          );
        } catch {}
        return { activeScope: scope, readIds: updated };
      });
    },

    markAllAsRead: () => {
      const scope = getUserScope();
      socialApi.markAllNotificationsRead().catch(() => {});
      set((state) => {
        const allIds = state.notifications.map((n) => n.id);
        try {
          localStorage.setItem(
            `${scope}${NOTIF_READ_KEY}`,
            JSON.stringify(allIds.filter((rid) => !rid.startsWith('social-')))
          );
        } catch {}
        return { activeScope: scope, readIds: allIds };
      });
    },

    getUnreadCount: () => {
      const { notifications, readIds } = get();
      return notifications.filter((n) => !readIds.includes(n.id)).length;
    },
  };
});
