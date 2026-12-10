import {
  ArrowRight,
  Bookmark,
  Flame,
  GraduationCap,
  Home,
  Layers,
  Users,
  UsersRound,
} from 'lucide-react';
import type { ScreenType } from '../../../App';
import type { StreakState } from '../../../utils/streakManager';

export type SocialViewMode = 'feed' | 'profile' | 'friends' | 'saved' | 'groups';

interface LeftStudyRailProps {
  fullName: string;
  avatarUrl?: string | null;
  levelDisplay: string;
  streakState: StreakState;
  isStarter: boolean;
  beginnerCompletedCount: number;
  pendingFriendRequestCount?: number;
  activeView: SocialViewMode;
  onSelectView: (view: SocialViewMode) => void;
  onOpenFlashcardModal: () => void;
  onNavigate: (screen: ScreenType) => void;
}

export default function LeftStudyRail({
  fullName,
  avatarUrl,
  levelDisplay,
  streakState,
  isStarter,
  beginnerCompletedCount,
  pendingFriendRequestCount = 0,
  activeView,
  onSelectView,
  onOpenFlashcardModal,
  onNavigate,
}: LeftStudyRailProps) {
  const initial = (fullName || 'U').trim()[0]?.toUpperCase() || 'U';
  const reviewedCount = streakState.todayReviewedCards.length;
  const goalCount = streakState.todayGoalCards || 10;

  const shortcuts: {
    id: SocialViewMode;
    label: string;
    description: string;
    icon: typeof Users;
    iconBg: string;
    iconColor: string;
  }[] = [
    {
      id: 'feed',
      label: 'Bảng tin',
      description: 'Bảng tin cộng đồng',
      icon: Home,
      iconBg: 'bg-primary/12',
      iconColor: 'text-primary',
    },
    {
      id: 'friends',
      label: 'Bạn bè',
      description: 'Kết nối bạn học',
      icon: Users,
      iconBg: 'bg-sky-500/15',
      iconColor: 'text-sky-600',
    },
    {
      id: 'saved',
      label: 'Đã lưu',
      description: 'Bài viết đã lưu',
      icon: Bookmark,
      iconBg: 'bg-fuchsia-500/15',
      iconColor: 'text-fuchsia-600',
    },
    {
      id: 'groups',
      label: 'Nhóm',
      description: 'Nhóm thảo luận',
      icon: UsersRound,
      iconBg: 'bg-emerald-500/15',
      iconColor: 'text-emerald-600',
    },
  ];

  return (
    <aside className="space-y-3 sticky top-4">
      {/* 1. Lối tắt Phong cách Facebook (Trang cá nhân + Bạn bè + Đã lưu + Nhóm) */}
      <div
        className="bg-surface-container-lowest border border-outline-variant/60 shadow-flat-sm p-2 space-y-1"
        style={{ borderRadius: '4px' }}
      >
        {/* Hàng Avatar + Tên + Level (bấm vào để mở Trang cá nhân giống Facebook) */}
        <div className="relative group">
          <button
            type="button"
            onClick={() => onSelectView('profile')}
            className={`w-full flex items-center gap-3 px-2.5 py-2.5 text-left transition-colors cursor-pointer ${
              activeView === 'profile'
                ? 'bg-primary/10 text-primary font-bold'
                : 'hover:bg-surface-container text-on-surface'
            }`}
            style={{ borderRadius: '4px' }}
          >
            {avatarUrl ? (
              <img
                src={avatarUrl}
                alt={fullName}
                className="w-9 h-9 rounded-full object-cover border border-outline-variant/60 shrink-0"
              />
            ) : (
              <div className="w-9 h-9 rounded-full bg-primary text-on-primary font-bold flex items-center justify-center shrink-0 font-serif text-sm">
                {initial}
              </div>
            )}
            <div className="min-w-0 flex-1 flex items-center justify-between gap-1.5">
              <p className="text-sm font-bold truncate leading-tight">{fullName}</p>
              <span className="px-1.5 py-0.5 text-[10px] font-mono font-bold bg-primary/10 text-primary shrink-0">
                {levelDisplay.replace(' Level', '')}
              </span>
            </div>
          </button>

          <div
            role="tooltip"
            className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-150 absolute left-full top-1/2 -translate-y-1/2 ml-2 z-40 whitespace-nowrap px-2.5 py-1 bg-on-surface text-surface text-[11px] font-semibold shadow-lg"
            style={{ borderRadius: '4px' }}
          >
            Trang cá nhân
          </div>
        </div>

        <div className="border-t border-outline-variant/35 my-1" />

        {/* Các lối tắt chính (chỉ dùng 1 tooltip duy nhất khi hover, không trùng native title) */}
        {shortcuts.map((item) => {
          const Icon = item.icon;
          const isActive = activeView === item.id;
          return (
            <div key={item.id} className="relative group">
              <button
                type="button"
                onClick={() => onSelectView(item.id)}
                className={`w-full flex items-center gap-3 px-2.5 py-2.5 text-sm font-semibold transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-primary/10 text-primary font-bold'
                    : 'text-on-surface hover:bg-surface-container'
                }`}
                style={{ borderRadius: '4px' }}
              >
                <span
                  className={`relative w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${item.iconBg} ${item.iconColor}`}
                >
                  <Icon size={18} />
                  {item.id === 'friends' && pendingFriendRequestCount > 0 && (
                    <span
                      aria-label={`${pendingFriendRequestCount} lời mời kết bạn`}
                      className="absolute top-0 right-0 w-2.5 h-2.5 rounded-full bg-rose-600 ring-2 ring-surface-container-lowest"
                    />
                  )}
                </span>
                <span className="truncate">{item.label}</span>
              </button>

              {/* Tooltip mô tả ngắn gọn 1 dòng */}
              <div
                role="tooltip"
                className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-150 absolute left-full top-1/2 -translate-y-1/2 ml-2 z-40 whitespace-nowrap px-2.5 py-1 bg-on-surface text-surface text-[11px] font-semibold shadow-lg"
                style={{ borderRadius: '4px' }}
              >
                {item.description}
              </div>
            </div>
          );
        })}
      </div>

      {/* 2. Thẻ Streak & Ôn 10 Flashcard gọn (bảo toàn động lực học mỗi ngày) */}
      <div
        className="bg-surface-container-lowest border border-outline-variant/60 shadow-flat-sm p-3.5 space-y-3"
        style={{ borderRadius: '4px' }}
      >
        <div className="flex items-center justify-between text-xs">
          <span className="inline-flex items-center gap-1.5 font-bold text-on-surface">
            <Flame size={15} className="text-orange-500" />
            <span>Streak {streakState.currentStreak} ngày</span>
          </span>
          <span className="font-mono font-bold text-primary">
            {Math.min(reviewedCount, goalCount)}/{goalCount} thẻ
          </span>
        </div>

        {isStarter && (
          <button
            type="button"
            onClick={() => onNavigate('beginner')}
            className="w-full p-2 bg-amber-500/10 border border-amber-500/30 text-left hover:bg-amber-500/15 transition-colors cursor-pointer space-y-1"
            style={{ borderRadius: '3px' }}
          >
            <div className="flex items-center justify-between text-[11px] font-bold text-amber-900">
              <span className="inline-flex items-center gap-1">
                <GraduationCap size={13} />
                Nhập Môn ({beginnerCompletedCount}/5)
              </span>
              <ArrowRight size={12} />
            </div>
            <div className="w-full h-1.5 bg-amber-500/20 overflow-hidden">
              <div
                className="h-full bg-amber-600 transition-all"
                style={{ width: `${Math.min(100, (beginnerCompletedCount / 5) * 100)}%` }}
              />
            </div>
          </button>
        )}

        <button
          type="button"
          onClick={onOpenFlashcardModal}
          className="w-full py-2 px-3 bg-primary text-on-primary text-xs font-bold hover:opacity-95 transition-opacity flex items-center justify-center gap-1.5 cursor-pointer shadow-flat-sm"
          style={{ borderRadius: '3px' }}
        >
          <Layers size={14} />
          <span>{streakState.checkedInToday ? 'Ôn thêm Flashcard' : 'Ôn 10 Flashcard hôm nay'}</span>
        </button>
      </div>
    </aside>
  );
}
