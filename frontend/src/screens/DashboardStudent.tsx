import { useEffect, useState, useMemo, useCallback } from 'react';
import { useAuthStore, resolveUserAvatar } from '../store/useAuthStore';
import axiosClient from '../api/axiosClient';
import type { ScreenType } from '../App';
import { type FlashcardItem } from '../data/flashcardMnemonics';
import { loadStreakState, recordFlashcardReviewed, type StreakState } from '../utils/streakManager';
import { loadAllModulesProgress } from '../utils/moduleProgressManager';
import { getDaily10CardsDeck, clearDailyDeckCache, getCumulativeFallbackCards } from '../utils/srsCardManager';
import { isBeginnerGraduated, getBeginnerCourseSummary } from '../utils/beginnerProgressManager';
import { getUserScope } from '../utils/userScope';
import { useTranslation } from 'react-i18next';
import { readingApi, type ReadingArticleCard } from '../api/readingApi';
import SocialDashboard from './social/SocialDashboard';

interface Stats {
  jlptLevel: string;
  targetLevel: string;
  vocabLearned: number;
  vocabTotal: number;
  kanjiLearned: number;
  kanjiTotal: number;
  grammarLearned: number;
  grammarTotal: number;
  readingCompleted?: number;
  readingTotal?: number;
  weeklyStudyMinutes: number;
  dueCardCount: number;
  streakDays: number;
}

interface DashboardStudentProps {
  onStartStudy?: () => void;
  onOpenBeginnerCourse?: () => void;
  onNavigate?: (screen: ScreenType) => void;
  username?: string;
}

const STATS_CACHE_KEY = 'nippon_student_stats_v3';

export default function DashboardStudent({
  onStartStudy,
  onOpenBeginnerCourse,
  onNavigate,
  username,
}: DashboardStudentProps) {
  const { t } = useTranslation(['dashboard', 'common']);
  const { user, updateUserLevel } = useAuthStore();

  // 1. Quản lý trạng thái Streak vô hạn chuẩn Duolingo (cô lập theo User Scope)
  const [streakState, setStreakState] = useState<StreakState>(() => loadStreakState());

  // Đồng bộ lại streak khi đăng nhập tài khoản khác
  useEffect(() => {
    setStreakState(loadStreakState());
  }, [user?.id, user?.email, user?.username]);

  // 2. Kiểm tra tiến độ 5 chương Nhập Môn và trạng thái tốt nghiệp
  const isGraduated = isBeginnerGraduated();
  const [beginnerSummary, setBeginnerSummary] = useState(() => getBeginnerCourseSummary());

  useEffect(() => {
    setBeginnerSummary(getBeginnerCourseSummary());
  }, []);

  // Tự động nâng cấp lên N5 khi người dùng đã hoàn thành xuất sắc 5 chương & nhận bằng
  useEffect(() => {
    const currentStored = (user?.jlptLevel || localStorage.getItem('nippon_user_level') || 'STARTER').toUpperCase();
    if (isGraduated && currentStored === 'STARTER') {
      updateUserLevel('N5');
    }
  }, [isGraduated, user?.jlptLevel, updateUserLevel]);

  // Stale-While-Revalidate Stats (cô lập theo từng tài khoản để không nháy số liệu user trước)
  const scopedStatsKey = `${getUserScope()}${STATS_CACHE_KEY}`;
  const [stats, setStats] = useState<Stats>(() => {
    try {
      const cached = localStorage.getItem(`${getUserScope()}${STATS_CACHE_KEY}`);
      if (cached) return JSON.parse(cached);
    } catch {}
    return {
      jlptLevel: user?.jlptLevel || 'STARTER',
      targetLevel: user?.targetLevel || '',
      vocabLearned: 0,
      vocabTotal: 100,
      kanjiLearned: 0,
      kanjiTotal: 214,
      grammarLearned: 0,
      grammarTotal: 50,
      readingCompleted: 0,
      readingTotal: 0,
      weeklyStudyMinutes: 30,
      dueCardCount: 0,
      streakDays: streakState.currentStreak,
    };
  });

  const [recommendedArticle, setRecommendedArticle] = useState<ReadingArticleCard | null>(null);
  const [cards, setCards] = useState<FlashcardItem[]>(() => {
    const scope = getUserScope();
    const currentLvl = (user?.jlptLevel || localStorage.getItem('nippon_user_level') || 'STARTER').toUpperCase();
    try {
      const cached = localStorage.getItem(`${scope}nippon_quick_cards_cache_v2_${currentLvl}`);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    return getCumulativeFallbackCards(currentLvl);
  });

  // User's strict JLPT Level (STARTER, N5, N4, N3, N2, N1)
  const isTeacher = (user?.role || '').toLowerCase() === 'teacher';
  const rawLevel = (user?.jlptLevel || stats.jlptLevel || localStorage.getItem('nippon_user_level') || 'STARTER').toUpperCase();
  const isStarter = !isTeacher && rawLevel === 'STARTER';
  const normalizedLevelKey = isStarter ? 'STARTER' : rawLevel;
  const [deckVersion, setDeckVersion] = useState<number>(0);

  // Fetch quick practice cards strictly from API for this level
  useEffect(() => {
    let active = true;
    const fetchQuickPracticeCards = async () => {
      try {
        const res = await axiosClient.get('/flashcards/quick-practice', {
          params: { level: normalizedLevelKey, limit: 200 },
        });
        const raw = res as any;
        const data = Array.isArray(raw) ? raw : (Array.isArray(raw?.data) ? raw.data : (raw?.data?.data ?? []));
        if (active && Array.isArray(data) && data.length > 0) {
          // Hợp nhất với thẻ fallback theo cấp độ để đảm bảo mọi cấp độ trong tỉ lệ đều đủ thẻ
          const existingKeys = new Set(data.map((c: any) => `${(c.jlptLevel || normalizedLevelKey).toUpperCase()}:${c.kanji || c.kana}`));
          const cumulative = getCumulativeFallbackCards(normalizedLevelKey);
          const extra = cumulative.filter(c => !existingKeys.has(`${(c.jlptLevel || normalizedLevelKey).toUpperCase()}:${c.kanji || c.kana}`));
          const finalCards = [...data, ...extra];

          setCards(finalCards);
          try {
            const scope = getUserScope();
            localStorage.setItem(`${scope}nippon_quick_cards_cache_v2_${normalizedLevelKey}`, JSON.stringify(finalCards));
          } catch {}
        }
      } catch (err) {
        console.warn('Could not fetch quick practice cards from backend, using fallback', err);
        if (active) {
          setCards(getCumulativeFallbackCards(normalizedLevelKey));
        }
      }
    };

    fetchQuickPracticeCards();
    return () => {
      active = false;
    };
  }, [normalizedLevelKey]);

  // Fetch updated stats from backend
  useEffect(() => {
    let active = true;
    const fetchStats = async () => {
      try {
        const res = await axiosClient.get('/dashboard/stats');
        const data = res.data.data ?? res.data;
        if (active && data) {
          setStats(data);
          try {
            localStorage.setItem(scopedStatsKey, JSON.stringify(data));
          } catch {}
        }
      } catch (err) {
        console.warn('Silent fallback for dashboard stats', err);
      }
    };

    fetchStats();
    return () => {
      active = false;
    };
  }, [scopedStatsKey]);

  // Fetch bài đọc gợi ý hôm nay (chỉ áp dụng cho học viên từ N5 trở lên)
  useEffect(() => {
    if (isStarter) {
      setRecommendedArticle(null);
      return;
    }
    let active = true;
    readingApi
      .getRecommended(rawLevel)
      .then((card) => {
        if (active) setRecommendedArticle(card);
      })
      .catch(() => {
        if (active) setRecommendedArticle(null);
      });
    return () => {
      active = false;
    };
  }, [isStarter, rawLevel]);

  // Xử lý khi học viên lật/xem 1 thẻ flashcard
  const handleCardReviewed = useCallback((cardIndex: number) => {
    const { justCheckedIn, state: updatedState } = recordFlashcardReviewed(cardIndex);
    setStreakState(updatedState);

    if (justCheckedIn) {
      console.log('🎉 Đã hoàn thành 10/10 flashcard và giữ lửa chuỗi streak hôm nay!');
    }
  }, []);

  // Xử lý khi học viên bấm nút "Đổi bộ 10 thẻ mới"
  const handleRefreshDeck = useCallback(() => {
    clearDailyDeckCache(isStarter ? 'STARTER' : rawLevel);
    setDeckVersion((prev) => prev + 1);
  }, [isStarter, rawLevel]);

  const navigateTo = (screen: ScreenType) => {
    if (onNavigate) {
      onNavigate(screen);
    } else if (screen === 'kanji' && onStartStudy) {
      onStartStudy();
    } else if (screen === 'beginner' && onOpenBeginnerCourse) {
      onOpenBeginnerCourse();
    }
  };

  const levelDisplay = isTeacher
    ? 'Giảng Viên'
    : isStarter
      ? t('dashboard:level.starter', 'Starter Course')
      : `${rawLevel} Level`;

  // 10 Cards Daily Deck - Bốc theo thuật toán Spaced Repetition (SRS) & Trọng số cấp độ JLPT:
  // - N5: 100% N5
  // - N4: 80% N4, 20% N5
  // - N3: 80% N3, 15% N4, 5% N5
  // - N2: 80% N2, 12% N3, 5% N4, 3% N5
  // - N1: 80% N1, 10% N2, 5% N3, 3% N4, 2% N5
  const daily10Cards = useMemo(() => {
    return getDaily10CardsDeck(cards, undefined, isStarter ? 'STARTER' : rawLevel, deckVersion > 0);
  }, [cards, rawLevel, isStarter, deckVersion]);

  // Tiến độ tích lũy thực tế của 4 Module Cốt lõi (Nhập môn, 214 Bộ thủ, Ngữ pháp, Luyện Đọc)
  const modulesProgress = useMemo(() => {
    return loadAllModulesProgress({
      kanjiLearned: stats.kanjiLearned,
      grammarLearned: stats.grammarLearned,
      readingCompleted: stats.readingCompleted ?? 0,
      readingTotal: stats.readingTotal ?? 0,
    });
  }, [stats.kanjiLearned, stats.grammarLearned, stats.readingCompleted, stats.readingTotal]);

  const overallMastery = modulesProgress.overallMasteryPercent;

  return (
    <SocialDashboard
      fullName={user?.fullName || username || t('dashboard:greetings.studentFallback', 'Student')}
      avatarUrl={resolveUserAvatar(user)}
      levelDisplay={levelDisplay}
      overallMastery={overallMastery}
      streakState={streakState}
      isStarter={isStarter}
      beginnerCompletedCount={beginnerSummary.completedCount}
      recommendedArticle={recommendedArticle}
      daily10Cards={daily10Cards}
      onCardReviewed={handleCardReviewed}
      onRefreshDeck={handleRefreshDeck}
      onNavigate={navigateTo}
    />
  );
}
