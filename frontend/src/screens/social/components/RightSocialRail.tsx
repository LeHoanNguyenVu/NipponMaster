import { ArrowRight, Clock, Hash, Newspaper, Users } from 'lucide-react';
import type { ScreenType } from '../../../App';
import type { ReadingArticleCard } from '../../../api/readingApi';

interface RightSocialRailProps {
  recommendedArticle: ReadingArticleCard | null;
  activeJlpt: string | null;
  onSelectJlpt: (jlpt: string | null) => void;
  onOpenFriends: () => void;
  onNavigate: (screen: ScreenType) => void;
}

const JLPT_CHIPS = ['STARTER', 'N5', 'N4', 'N3', 'N2', 'N1'];

const ONLINE_FRIENDS_PREVIEW = [
  { id: 101, name: 'Minh Quân', jlpt: 'N4', streak: 14, online: true },
  { id: 102, name: 'Sakura Linh', jlpt: 'N3', streak: 21, online: true },
  { id: 104, name: 'Yuki Mai', jlpt: 'N2', streak: 32, online: true },
  { id: 103, name: 'Hoàng Anh', jlpt: 'N5', streak: 6, online: false },
];

export default function RightSocialRail({
  recommendedArticle,
  activeJlpt,
  onSelectJlpt,
  onOpenFriends,
  onNavigate,
}: RightSocialRailProps) {
  return (
    <aside className="space-y-3.5 sticky top-4">
      {/* 1. Bài báo Luyện Đọc gợi ý hôm nay */}
      {recommendedArticle && (
        <div
          data-testid="recommended-reading-banner"
          className="bg-surface-container-lowest border border-outline-variant/60 border-t-2 border-t-primary shadow-flat-sm p-3.5 space-y-2"
          style={{ borderRadius: '4px' }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-widest text-primary">
              <Newspaper size={13} />
              Đọc báo hôm nay
            </span>
            <span className="px-1.5 py-0.5 text-[10px] font-mono font-bold bg-primary/10 text-primary border border-primary/25">
              {recommendedArticle.jlptLevel}
            </span>
          </div>

          <h3 className="font-jp text-sm font-bold text-on-surface leading-snug line-clamp-2">
            {recommendedArticle.titleJa}
          </h3>
          {recommendedArticle.titleVi && (
            <p className="text-xs text-on-surface-variant line-clamp-2 leading-relaxed">
              {recommendedArticle.titleVi}
            </p>
          )}

          <div className="flex items-center justify-between pt-1">
            <span className="inline-flex items-center gap-1 text-[11px] text-outline">
              <Clock size={12} />
              {recommendedArticle.estimatedMinutes} phút đọc
            </span>
            <button
              type="button"
              onClick={() => {
                try {
                  sessionStorage.setItem(
                    'nippon_reading_open_version',
                    String(recommendedArticle.versionId)
                  );
                } catch {}
                onNavigate('reading');
              }}
              className="inline-flex items-center gap-1 text-xs font-bold text-primary hover:underline cursor-pointer"
            >
              <span>Đọc ngay</span>
              <ArrowRight size={13} />
            </button>
          </div>
        </div>
      )}

      {/* 2. Lọc nhanh theo Cấp độ JLPT */}
      <div
        className="bg-surface-container-lowest border border-outline-variant/60 shadow-flat-sm p-3.5 space-y-2.5"
        style={{ borderRadius: '4px' }}
      >
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-outline font-serif">
            <Hash size={13} className="text-primary" />
            Lọc theo cấp độ
          </span>
          {activeJlpt && (
            <button
              type="button"
              onClick={() => onSelectJlpt(null)}
              className="text-[11px] text-primary hover:underline cursor-pointer font-semibold"
            >
              Bỏ lọc
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {JLPT_CHIPS.map((lv) => {
            const active = activeJlpt === lv;
            return (
              <button
                key={lv}
                type="button"
                onClick={() => onSelectJlpt(active ? null : lv)}
                className={`px-2 py-1 text-xs font-mono font-bold border transition-colors cursor-pointer ${
                  active
                    ? 'bg-primary text-on-primary border-primary'
                    : 'bg-surface-container-low text-on-surface-variant border-outline-variant/60 hover:border-primary hover:text-primary'
                }`}
                style={{ borderRadius: '3px' }}
              >
                #{lv}
              </button>
            );
          })}
        </div>
      </div>

      {/* 3. Danh sách Bạn bè đang hoạt động (kiểu cột phải Facebook) */}
      <div
        className="bg-surface-container-lowest border border-outline-variant/60 shadow-flat-sm p-3.5 space-y-2.5"
        style={{ borderRadius: '4px' }}
      >
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-outline font-serif">
            <Users size={13} className="text-emerald-600" />
            Bạn bè đang học
          </span>
          <button
            type="button"
            onClick={onOpenFriends}
            className="text-[11px] font-bold text-primary hover:underline cursor-pointer"
          >
            Xem tất cả
          </button>
        </div>

        <ul className="space-y-1">
          {ONLINE_FRIENDS_PREVIEW.map((f) => (
            <li key={f.id}>
              <button
                type="button"
                onClick={onOpenFriends}
                className="w-full flex items-center gap-2.5 px-2 py-1.5 hover:bg-surface-container transition-colors cursor-pointer text-left"
                style={{ borderRadius: '4px' }}
              >
                <div className="relative shrink-0">
                  <div className="w-8 h-8 rounded-full bg-primary/12 text-primary font-bold text-xs flex items-center justify-center font-serif">
                    {f.name[0]}
                  </div>
                  <span
                    className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full border-2 border-surface-container-lowest ${
                      f.online ? 'bg-emerald-500' : 'bg-outline/40'
                    }`}
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-on-surface truncate">{f.name}</p>
                  <p className="text-[10px] text-outline font-mono">
                    {f.jlpt} · 🔥{f.streak} ngày
                  </p>
                </div>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </aside>
  );
}
