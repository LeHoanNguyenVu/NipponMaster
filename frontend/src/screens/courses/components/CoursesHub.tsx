import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BookOpen,
  Compass,
  CreditCard,
  KeyRound,
  LayoutGrid,
  List,
  Loader2,
  Lock,
  Plus,
  Search,
  Star,
  Users,
  X,
} from 'lucide-react';
import { courseApi, type CourseCard, type UpsertCoursePayload } from '../../../api/courseApi';
import {
  formatVnd,
  notifyWalletChanged,
  paymentApi,
  type PaymentMethodOption,
  type WalletSummary,
} from '../../../api/paymentApi';
import { useAuthStore } from '../../../store/useAuthStore';

export function formatCoursePrice(priceVnd?: number | null): string {
  const n = Number(priceVnd || 0);
  if (n <= 0) return 'Miễn phí';
  return `${n.toLocaleString('vi-VN')}đ`;
}

export const COVER_THEMES: Record<string, { label: string; gradient: string; pattern: string }> = {
  emerald: {
    label: 'Ngọc lục bảo',
    gradient: 'from-emerald-500 via-teal-500 to-cyan-600',
    pattern: 'radial-gradient(circle at 20% 25%, rgba(255,255,255,0.22) 0 18px, transparent 19px), radial-gradient(circle at 80% 75%, rgba(255,255,255,0.16) 0 26px, transparent 27px)',
  },
  crimson: {
    label: 'Đỏ Nhật Bản',
    gradient: 'from-rose-600 via-red-600 to-pink-700',
    pattern: 'linear-gradient(135deg, rgba(255,255,255,0.16) 25%, transparent 25%, transparent 50%, rgba(255,255,255,0.16) 50%, rgba(255,255,255,0.16) 75%, transparent 75%)',
  },
  indigo: {
    label: 'Chàm Indigo',
    gradient: 'from-indigo-500 via-blue-600 to-sky-500',
    pattern: 'radial-gradient(circle at 75% 25%, rgba(255,255,255,0.2) 0 22px, transparent 23px), radial-gradient(circle at 25% 80%, rgba(255,255,255,0.15) 0 18px, transparent 19px)',
  },
  violet: {
    label: 'Tím Fuji',
    gradient: 'from-violet-500 via-purple-600 to-fuchsia-600',
    pattern: 'linear-gradient(45deg, rgba(255,255,255,0.14) 25%, transparent 25%, transparent 75%, rgba(255,255,255,0.14) 75%)',
  },
  amber: {
    label: 'Vàng Thu',
    gradient: 'from-amber-500 via-orange-500 to-rose-500',
    pattern: 'radial-gradient(circle at 30% 30%, rgba(255,255,255,0.22) 0 20px, transparent 21px)',
  },
  teal: {
    label: 'Xanh Biển',
    gradient: 'from-teal-600 via-cyan-600 to-sky-600',
    pattern: 'linear-gradient(120deg, rgba(255,255,255,0.14) 30%, transparent 30%)',
  },
  slate: {
    label: 'Mực Sumi',
    gradient: 'from-slate-700 via-zinc-700 to-stone-800',
    pattern: 'radial-gradient(circle at 70% 30%, rgba(255,255,255,0.14) 0 24px, transparent 25px)',
  },
};

export function formatCourseDisplayTitle(course: CourseCard): string {
  const parts: string[] = [];
  const nameLower = (course.name || '').toLowerCase();
  if (course.semester && !nameLower.includes(`[${course.semester.toLowerCase()}]`)) {
    parts.push(`[${course.semester}]`);
  }
  if (course.courseCode && !nameLower.includes(`[${course.courseCode.toLowerCase()}]`)) {
    parts.push(`[${course.courseCode}]`);
  }
  parts.push(course.name);
  return parts.join(' - ');
}

interface CoursesHubProps {
  onOpenCourse: (courseId: number) => void;
}

export default function CoursesHub({ onOpenCourse }: CoursesHubProps) {
  const { user } = useAuthStore();
  const role = (user?.role || '').toLowerCase();
  const isTeacher = role === 'teacher';
  const isAdmin = role === 'admin' || role === 'system';
  const canCreateCourse = isTeacher || isAdmin;

  const [activeTab, setActiveTab] = useState<'my' | 'catalog'>('my');
  const [filter, setFilter] = useState<'all' | 'starred'>('all');
  const [levelFilter, setLevelFilter] = useState<string>('ALL');
  const [sort, setSort] = useState<'recent' | 'name'>('recent');
  const [layout, setLayout] = useState<'list' | 'grid'>('list');
  const [searchDraft, setSearchDraft] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  const [myCourses, setMyCourses] = useState<CourseCard[]>([]);
  const [catalogCourses, setCatalogCourses] = useState<CourseCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Join by code modal
  const [showJoinModal, setShowJoinModal] = useState(false);
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [joiningCode, setJoiningCode] = useState(false);

  // Paid course checkout modal (Wallet or VNPay Sandbox — auto 85% Teacher / 15% Platform)
  const [checkoutTarget, setCheckoutTarget] = useState<CourseCard | null>(null);
  const [checkoutJoinCode, setCheckoutJoinCode] = useState('');
  const [checkoutMethod, setCheckoutMethod] = useState<PaymentMethodOption>('WALLET');
  const [checkoutWallet, setCheckoutWallet] = useState<WalletSummary | null>(null);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [checkingOut, setCheckingOut] = useState(false);

  useEffect(() => {
    if (!checkoutTarget) return;
    let active = true;
    setCheckoutMethod('WALLET');
    setCheckoutError(null);
    paymentApi.getMyWallet().then((w) => {
      if (active) setCheckoutWallet(w);
    }).catch(() => {});
    return () => { active = false; };
  }, [checkoutTarget]);

  // Create course modal (Teacher/Admin)
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState<UpsertCoursePayload>({
    name: '',
    description: '',
    courseCode: '',
    semester: 'HK1-2026',
    jlptLevel: 'N5',
    coverTheme: 'emerald',
    enrollmentMode: 'PUBLIC',
    status: 'PUBLISHED',
    maxStudents: 50,
    defaultMeetUrl: '',
    priceVnd: 0,
  });

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedSearch(searchDraft.trim()), 300);
    return () => window.clearTimeout(t);
  }, [searchDraft]);

  const showToast = (type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
    window.setTimeout(() => setFeedback(null), 4000);
  };

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      if (activeTab === 'my') {
        const [myList, catList] = await Promise.all([
          courseApi.listMyCourses({
            filter,
            q: debouncedSearch || undefined,
            sort,
          }),
          // Luôn tải thêm danh mục lớp mở cho học viên để thấy ngay lớp mới Giảng viên vừa tạo
          !canCreateCourse
            ? courseApi.listCatalog({ q: debouncedSearch || undefined, page: 0, size: 30 }).catch(() => [])
            : Promise.resolve([]),
        ]);
        setMyCourses(myList);
        if (!canCreateCourse) {
          setCatalogCourses(catList);
        }
      } else {
        const list = await courseApi.listCatalog({
          q: debouncedSearch || undefined,
          level: levelFilter !== 'ALL' ? levelFilter : undefined,
          page: 0,
          size: 30,
        });
        setCatalogCourses(list);
      }
    } catch (err: any) {
      showToast('error', err?.message || 'Không thể tải danh sách khóa học');
    } finally {
      setLoading(false);
    }
  }, [activeTab, filter, debouncedSearch, sort, levelFilter, canCreateCourse]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleToggleStar = async (e: React.MouseEvent, courseId: number) => {
    e.stopPropagation();
    setBusyId(courseId);
    try {
      const nextStar = await courseApi.toggleStar(courseId);
      setMyCourses((prev) =>
        prev.map((c) => (c.id === courseId ? { ...c, isStarred: nextStar } : c))
      );
    } catch (err: any) {
      showToast('error', err?.message || 'Không thể cập nhật gắn sao');
    } finally {
      setBusyId(null);
    }
  };

  const handleEnrollPublic = async (course: CourseCard) => {
    if ((course.priceVnd || 0) > 0) {
      setCheckoutTarget(course);
      setCheckoutJoinCode('');
      return;
    }
    if (course.enrollmentMode === 'CODE_ONLY') {
      setShowJoinModal(true);
      return;
    }
    setBusyId(course.id);
    try {
      const enrolled = await courseApi.enrollPublic(course.id);
      showToast('success', `Đã đăng ký khóa học "${course.name}" thành công!`);
      setCatalogCourses((prev) =>
        prev.map((c) => (c.id === course.id ? { ...c, enrolled: true, studentCount: c.studentCount + 1 } : c))
      );
      setMyCourses((prev) => (prev.some((c) => c.id === enrolled.id) ? prev : [enrolled, ...prev]));
    } catch (err: any) {
      showToast('error', err?.message || 'Không thể đăng ký khóa học');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkoutTarget) return;
    setCheckingOut(true);
    setCheckoutError(null);
    try {
      const res = await courseApi.checkoutCourse(checkoutTarget.id, {
        joinCode: checkoutTarget.enrollmentMode === 'CODE_ONLY' ? checkoutJoinCode.trim() : undefined,
        paymentMethod: checkoutMethod,
      });
      if (res.mode === 'REDIRECT' && res.paymentUrl) {
        if (res.paymentUrl.startsWith('http') && !res.paymentUrl.includes('#/payment-result')) {
          window.location.href = res.paymentUrl;
          return;
        }
        setCheckoutTarget(null);
        window.location.hash = `#/payment-result?txnRef=${encodeURIComponent(res.txnRef || '')}&mode=simulator`;
        return;
      }
      notifyWalletChanged();
      setCheckoutTarget(null);
      setCheckoutJoinCode('');
      setCheckoutError(null);
      showToast('success', res.message || `Đã thanh toán & đăng ký "${checkoutTarget.name}" thành công!`);
      onOpenCourse(res.course.id);
    } catch (err: any) {
      const msg = err?.message || 'Thanh toán khóa học thất bại';
      setCheckoutError(msg);
      showToast('error', msg);
    } finally {
      setCheckingOut(false);
    }
  };

  const handleJoinByCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinCodeInput.trim()) return;
    setJoiningCode(true);
    try {
      const joined = await courseApi.enrollByCode(joinCodeInput.trim());
      setShowJoinModal(false);
      setJoinCodeInput('');
      showToast('success', `Đã tham gia lớp "${joined.name}"!`);
      onOpenCourse(joined.id);
    } catch (err: any) {
      showToast('error', err?.message || 'Mã lớp không hợp lệ hoặc đã đóng đăng ký');
    } finally {
      setJoiningCode(false);
    }
  };

  const handleCreateCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    setCreating(true);
    try {
      const created = await courseApi.createCourse({
        ...form,
        name: form.name.trim(),
        description: form.description?.trim() || undefined,
        courseCode: form.courseCode?.trim() || undefined,
        semester: form.semester?.trim() || undefined,
        defaultMeetUrl: form.defaultMeetUrl?.trim() || undefined,
      });
      setShowCreateModal(false);
      setForm({
        name: '',
        description: '',
        courseCode: '',
        semester: 'HK1-2026',
        jlptLevel: 'N5',
        coverTheme: 'emerald',
        enrollmentMode: 'PUBLIC',
        status: 'PUBLISHED',
        maxStudents: 50,
        defaultMeetUrl: '',
        priceVnd: 0,
      });
      showToast('success', `Đã tạo khóa học "${created.name}" thành công!`);
      onOpenCourse(created.id);
    } catch (err: any) {
      showToast('error', err?.message || 'Không thể tạo khóa học');
    } finally {
      setCreating(false);
    }
  };

  const displayList = activeTab === 'my' ? myCourses : catalogCourses;

  return (
    <div className="min-h-full bg-surface font-sans">
      {/* Top Editorial Banner (inspired by UTH Elearning header, styled in NipponMaster Washi) */}
      <div className="bg-gradient-to-r from-primary/8 via-surface-container-low to-secondary/10 border-b border-outline-variant/50">
        <div className="max-w-[1160px] mx-auto px-4 md:px-8 py-7 md:py-9">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <div className="text-xs font-medium text-on-surface-variant mb-1.5 flex items-center gap-1.5">
                <span>NipponMaster LMS</span>
                <span>•</span>
                <span className="text-primary font-semibold">
                  {isTeacher ? 'Khóa học giảng dạy' : 'Khóa học của tôi'}
                </span>
              </div>
              <h1 className="text-2xl md:text-3xl font-extrabold text-on-surface font-serif tracking-tight">
                {isTeacher ? 'Quản lý Khóa học & Lớp học' : 'Khóa học của tôi'}
              </h1>
              <p className="text-sm text-on-surface-variant mt-1">
                Chào bạn, <strong className="text-on-surface">{user?.fullName || user?.username || 'Học viên'}</strong>!{' '}
                {isTeacher
                  ? 'Tạo khóa học, xây dựng học liệu theo chương và theo dõi tiến độ lớp học.'
                  : 'Theo dõi các lớp đã đăng ký, tải học liệu và hoàn thành mục tiêu từng tuần.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {!isTeacher && (
                <button
                  type="button"
                  onClick={() => setShowJoinModal(true)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-primary/40 bg-surface-container-lowest text-primary hover:bg-primary/5 text-xs font-bold transition-colors cursor-pointer"
                >
                  <KeyRound size={15} />
                  Nhập mã tham gia lớp
                </button>
              )}
              {canCreateCourse && (
                <button
                  type="button"
                  onClick={() => setShowCreateModal(true)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary text-on-primary hover:opacity-95 text-xs font-bold shadow-xs transition-opacity cursor-pointer"
                >
                  <Plus size={16} />
                  Tạo khóa học mới
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Main Content Card */}
      <div className="max-w-[1160px] mx-auto px-4 md:px-8 py-6 space-y-5">
        {feedback && (
          <div
            className={`px-4 py-3 rounded-xl border text-xs font-semibold flex items-center justify-between ${
              feedback.type === 'success'
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700'
                : 'bg-error-container/30 border-error/40 text-error'
            }`}
          >
            <span>{feedback.text}</span>
            <button type="button" onClick={() => setFeedback(null)} className="cursor-pointer p-0.5">
              <X size={14} />
            </button>
          </div>
        )}

        {/* Tabs: Khóa học của tôi | Khám phá lớp mở */}
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div className="inline-flex bg-surface-container-low p-1 rounded-xl border border-outline-variant/50">
            <button
              type="button"
              onClick={() => setActiveTab('my')}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'my'
                  ? 'bg-primary text-on-primary shadow-xs'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <BookOpen size={14} />
              {isTeacher ? 'Lớp tôi phụ trách' : 'Khóa học của tôi'}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('catalog')}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'catalog'
                  ? 'bg-primary text-on-primary shadow-xs'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <Compass size={14} />
              Khám phá & Đăng ký lớp mở
            </button>
          </div>

          <div className="inline-flex items-center gap-1 bg-surface-container-low p-1 rounded-lg border border-outline-variant/50">
            <button
              type="button"
              onClick={() => setLayout('list')}
              title="Hiển thị dạng danh sách"
              className={`p-1.5 rounded-md cursor-pointer ${
                layout === 'list' ? 'bg-surface-container-lowest text-primary shadow-2xs' : 'text-on-surface-variant'
              }`}
            >
              <List size={15} />
            </button>
            <button
              type="button"
              onClick={() => setLayout('grid')}
              title="Hiển thị dạng lưới"
              className={`p-1.5 rounded-md cursor-pointer ${
                layout === 'grid' ? 'bg-surface-container-lowest text-primary shadow-2xs' : 'text-on-surface-variant'
              }`}
            >
              <LayoutGrid size={15} />
            </button>
          </div>
        </div>

        {/* Course Overview Container (UTH-inspired toolbar + clean list) */}
        <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant/50 shadow-xs p-5 md:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-outline-variant/40">
            <h2 className="text-base font-bold text-on-surface">
              {activeTab === 'my' ? 'Tổng quan về khóa học' : 'Các lớp học đang mở đăng ký'}
            </h2>

            {/* Filter / Search / Sort Controls */}
            <div className="flex flex-wrap items-center gap-2">
              {activeTab === 'my' && !isTeacher && (
                <select
                  aria-label="Lọc khóa học"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value as 'all' | 'starred')}
                  className="px-3 py-1.5 rounded-lg border border-outline-variant/70 bg-surface text-xs font-medium text-on-surface focus:outline-none focus:border-primary"
                >
                  <option value="all">Tất cả khóa học</option>
                  <option value="starred">Đã gắn sao (★ Starred)</option>
                </select>
              )}

              {activeTab === 'catalog' && (
                <select
                  aria-label="Lọc cấp độ JLPT"
                  value={levelFilter}
                  onChange={(e) => setLevelFilter(e.target.value)}
                  className="px-3 py-1.5 rounded-lg border border-outline-variant/70 bg-surface text-xs font-medium text-on-surface focus:outline-none focus:border-primary"
                >
                  <option value="ALL">Mọi cấp độ JLPT</option>
                  <option value="STARTER">Starter (Nhập môn)</option>
                  <option value="N5">JLPT N5</option>
                  <option value="N4">JLPT N4</option>
                  <option value="N3">JLPT N3</option>
                  <option value="N2">JLPT N2</option>
                  <option value="N1">JLPT N1</option>
                </select>
              )}

              <div className="relative">
                <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-outline" />
                <input
                  type="text"
                  value={searchDraft}
                  onChange={(e) => setSearchDraft(e.target.value)}
                  placeholder="Tìm kiếm khóa học, mã lớp..."
                  className="pl-8 pr-3 py-1.5 w-52 rounded-lg border border-outline-variant/70 bg-surface text-xs text-on-surface placeholder:text-outline focus:outline-none focus:border-primary"
                />
              </div>

              {activeTab === 'my' && (
                <select
                  aria-label="Sắp xếp khóa học"
                  value={sort}
                  onChange={(e) => setSort(e.target.value as 'recent' | 'name')}
                  className="px-3 py-1.5 rounded-lg border border-outline-variant/70 bg-surface text-xs font-medium text-on-surface focus:outline-none focus:border-primary"
                >
                  <option value="recent">Sắp xếp: Mới nhất</option>
                  <option value="name">Sắp xếp: Theo tên (A–Z)</option>
                </select>
              )}
            </div>
          </div>

          {loading ? (
            <div className="py-16 flex flex-col items-center justify-center gap-2 text-on-surface-variant text-xs">
              <Loader2 size={24} className="animate-spin text-primary" />
              <span>Đang tải danh sách khóa học...</span>
            </div>
          ) : displayList.length === 0 ? (
            <div className="py-14 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-surface-container-low border border-outline-variant/50 mx-auto flex items-center justify-center text-outline">
                <BookOpen size={22} />
              </div>
              <p className="text-sm font-semibold text-on-surface">
                {activeTab === 'my'
                  ? filter === 'starred'
                    ? 'Chưa có khóa học nào được gắn sao.'
                    : isTeacher
                      ? 'Bạn chưa tạo khóa học nào.'
                      : 'Bạn chưa đăng ký khóa học nào.'
                  : 'Không tìm thấy lớp học phù hợp.'}
              </p>
              <div className="flex items-center justify-center gap-2 pt-1">
                {activeTab === 'my' && !isTeacher && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('catalog')}
                    className="px-4 py-2 rounded-xl bg-primary text-on-primary text-xs font-bold cursor-pointer hover:opacity-95"
                  >
                    Khám phá lớp đang mở
                  </button>
                )}
                {canCreateCourse && activeTab === 'my' && (
                  <button
                    type="button"
                    onClick={() => setShowCreateModal(true)}
                    className="px-4 py-2 rounded-xl bg-primary text-on-primary text-xs font-bold cursor-pointer hover:opacity-95"
                  >
                    + Tạo khóa học đầu tiên
                  </button>
                )}
              </div>
            </div>
          ) : layout === 'list' ? (
            <div className="divide-y divide-outline-variant/40">
              {displayList.map((course) => {
                const theme = COVER_THEMES[course.coverTheme] || COVER_THEMES.emerald;
                const canEnter = course.enrolled || course.isOwner || isAdmin;
                return (
                  <div
                    key={course.id}
                    onClick={() => canEnter && onOpenCourse(course.id)}
                    className={`py-4 first:pt-1 last:pb-1 flex flex-col sm:flex-row sm:items-center gap-4 group transition-colors rounded-xl px-2 -mx-2 ${
                      canEnter ? 'hover:bg-surface-container-low/70 cursor-pointer' : ''
                    }`}
                  >
                    {/* Geometric Cover Thumbnail (like UTH screenshot) */}
                    <div
                      className={`w-full sm:w-44 h-24 rounded-xl bg-gradient-to-br ${theme.gradient} shrink-0 relative overflow-hidden flex flex-col justify-between p-3 text-white shadow-2xs`}
                      style={{ backgroundImage: `${theme.pattern}` }}
                    >
                      <div className="flex items-center justify-between">
                        <span className="px-2 py-0.5 rounded-md bg-black/25 backdrop-blur-xs text-[10px] font-extrabold tracking-wide">
                          {course.jlptLevel}
                        </span>
                        {course.status === 'DRAFT' && (
                          <span className="px-2 py-0.5 rounded-md bg-amber-400 text-slate-900 text-[10px] font-extrabold">
                            NHÁP
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] font-mono font-bold opacity-90 truncate">
                        {course.courseCode || course.joinCode || `#${course.id}`}
                      </span>
                    </div>

                    {/* Course Info */}
                    <div className="flex-1 min-w-0 space-y-1.5">
                      <div className="flex items-start gap-2">
                        {course.enrolled && !course.isOwner && (
                          <button
                            type="button"
                            disabled={busyId === course.id}
                            onClick={(e) => handleToggleStar(e, course.id)}
                            title={course.isStarred ? 'Bỏ gắn sao' : 'Gắn sao khóa học'}
                            className="mt-0.5 shrink-0 cursor-pointer transition-transform hover:scale-110"
                          >
                            <Star
                              size={16}
                              className={
                                course.isStarred
                                  ? 'fill-amber-400 text-amber-500'
                                  : 'text-outline hover:text-amber-500'
                              }
                            />
                          </button>
                        )}
                        <h3 className="text-sm md:text-base font-bold text-on-surface group-hover:text-primary transition-colors leading-snug">
                          {formatCourseDisplayTitle(course)}
                        </h3>
                      </div>

                      {course.description && (
                        <p className="text-xs text-on-surface-variant line-clamp-1">{course.description}</p>
                      )}

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-on-surface-variant">
                        <span>
                          Giảng viên: <strong className="text-on-surface">{course.teacherName}</strong>
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Users size={13} />
                          {course.studentCount}/{course.maxStudents} học viên
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-extrabold ${
                            (course.priceVnd || 0) > 0
                              ? 'bg-amber-500/15 text-amber-800'
                              : 'bg-emerald-500/15 text-emerald-700'
                          }`}
                        >
                          <CreditCard size={11} />
                          {formatCoursePrice(course.priceVnd)}
                        </span>
                        {course.enrollmentMode === 'CODE_ONLY' && (
                          <span className="inline-flex items-center gap-1 text-amber-700 font-semibold">
                            <Lock size={12} /> Cần mã lớp
                          </span>
                        )}
                      </div>

                      {/* Progress bar for enrolled students */}
                      {course.enrolled && !course.isOwner && course.totalItems > 0 && (
                        <div className="flex items-center gap-2.5 pt-1 max-w-xs">
                          <div className="flex-1 h-1.5 rounded-full bg-surface-container-high overflow-hidden">
                            <div
                              className="h-full bg-secondary rounded-full transition-all"
                              style={{ width: `${course.progressPercent}%` }}
                            />
                          </div>
                          <span className="text-[11px] font-semibold text-on-surface-variant shrink-0">
                            {course.completedItems}/{course.totalItems} mục ({course.progressPercent}%)
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Right CTA */}
                    <div className="shrink-0 flex items-center gap-2">
                      {canEnter ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenCourse(course.id);
                          }}
                          className="px-4 py-2 rounded-xl border border-primary/35 text-primary hover:bg-primary hover:text-on-primary text-xs font-bold transition-colors cursor-pointer"
                        >
                          {course.isOwner ? 'Quản lý lớp →' : 'Vào học →'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={busyId === course.id || course.studentCount >= course.maxStudents}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleEnrollPublic(course);
                          }}
                          className="px-4 py-2 rounded-xl bg-primary text-on-primary hover:opacity-95 disabled:opacity-50 text-xs font-bold transition-opacity cursor-pointer"
                        >
                          {busyId === course.id
                            ? 'Đang xử lý...'
                            : course.studentCount >= course.maxStudents
                              ? 'Đã đủ sĩ số'
                              : (course.priceVnd || 0) > 0
                                ? `Đăng ký • ${formatCoursePrice(course.priceVnd)}`
                                : course.enrollmentMode === 'CODE_ONLY'
                                  ? 'Nhập mã lớp'
                                  : 'Đăng ký miễn phí'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {displayList.map((course) => {
                const theme = COVER_THEMES[course.coverTheme] || COVER_THEMES.emerald;
                const canEnter = course.enrolled || course.isOwner || isAdmin;
                return (
                  <div
                    key={course.id}
                    onClick={() => canEnter && onOpenCourse(course.id)}
                    className={`rounded-2xl border border-outline-variant/50 bg-surface overflow-hidden flex flex-col transition-all ${
                      canEnter ? 'hover:border-primary/50 hover:shadow-md cursor-pointer' : ''
                    }`}
                  >
                    <div
                      className={`h-28 bg-gradient-to-br ${theme.gradient} p-3.5 text-white flex flex-col justify-between`}
                      style={{ backgroundImage: `${theme.pattern}` }}
                    >
                      <div className="flex items-center justify-between">
                        <span className="px-2 py-0.5 rounded-md bg-black/25 text-[10px] font-extrabold">
                          {course.jlptLevel}
                        </span>
                        {course.enrolled && !course.isOwner && (
                          <button
                            type="button"
                            onClick={(e) => handleToggleStar(e, course.id)}
                            className="p-1 rounded-full bg-black/20 hover:bg-black/35 cursor-pointer"
                          >
                            <Star
                              size={14}
                              className={course.isStarred ? 'fill-amber-300 text-amber-300' : 'text-white'}
                            />
                          </button>
                        )}
                      </div>
                      <span className="text-[11px] font-mono font-bold opacity-90">
                        {course.semester ? `${course.semester} • ` : ''}
                        {course.courseCode || `#${course.id}`}
                      </span>
                    </div>

                    <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                      <div className="space-y-1.5">
                        <h3 className="text-sm font-bold text-on-surface line-clamp-2">{course.name}</h3>
                        <p className="text-xs text-on-surface-variant">GV: {course.teacherName}</p>
                        <p className="text-[11px] text-on-surface-variant flex items-center gap-1">
                          <Users size={12} /> {course.studentCount}/{course.maxStudents} học viên
                        </p>
                      </div>

                      {canEnter ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenCourse(course.id);
                          }}
                          className="w-full py-2 rounded-xl border border-primary/40 text-primary hover:bg-primary hover:text-on-primary text-xs font-bold transition-colors cursor-pointer"
                        >
                          {course.isOwner ? 'Quản lý lớp →' : `Vào học (${course.progressPercent}%) →`}
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={busyId === course.id || course.studentCount >= course.maxStudents}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleEnrollPublic(course);
                          }}
                          className="w-full py-2 rounded-xl bg-primary text-on-primary text-xs font-bold hover:opacity-95 disabled:opacity-50 cursor-pointer"
                        >
                          {course.enrollmentMode === 'CODE_ONLY' ? 'Nhập mã lớp' : 'Đăng ký ngay'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Danh sách Khóa học đang mở đăng ký hiển thị ngay cho Học viên khi ở tab "Khóa học của tôi" */}
      {!canCreateCourse && activeTab === 'my' && catalogCourses.some((c) => !c.enrolled) && (
        <div className="max-w-6xl mx-auto px-5 md:px-8 pb-10">
          <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant/50 shadow-xs p-5 md:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-extrabold text-on-surface flex items-center gap-2">
                  <Compass size={17} className="text-primary" />
                  Khóa học đang mở đăng ký ({catalogCourses.filter((c) => !c.enrolled).length})
                </h2>
                <p className="text-xs text-on-surface-variant">
                  Các lớp học Giảng viên vừa mở — bấm đăng ký để tham gia học ngay.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('catalog')}
                className="text-xs font-bold text-primary hover:underline cursor-pointer"
              >
                Xem tất cả →
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {catalogCourses
                .filter((c) => !c.enrolled)
                .slice(0, 6)
                .map((course) => {
                  const theme = COVER_THEMES[course.coverTheme] || COVER_THEMES.emerald;
                  return (
                    <div
                      key={course.id}
                      className="p-3.5 rounded-xl border border-outline-variant/50 bg-surface flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-14 h-14 rounded-xl bg-gradient-to-br ${theme.gradient} shrink-0 flex items-center justify-center text-white font-extrabold text-xs`}
                        >
                          {course.jlptLevel}
                        </div>
                        <div className="min-w-0 space-y-0.5">
                          <div className="text-sm font-bold text-on-surface truncate">
                            {formatCourseDisplayTitle(course)}
                          </div>
                          <div className="text-xs text-on-surface-variant truncate">
                            GV: <strong>{course.teacherName}</strong> • {course.studentCount}/{course.maxStudents} HV
                          </div>
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                              (course.priceVnd || 0) > 0
                                ? 'bg-amber-500/15 text-amber-800'
                                : 'bg-emerald-500/15 text-emerald-700'
                            }`}
                          >
                            <CreditCard size={10} />
                            {formatCoursePrice(course.priceVnd)}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={busyId === course.id || course.studentCount >= course.maxStudents}
                        onClick={() => handleEnrollPublic(course)}
                        className="shrink-0 px-3.5 py-2 rounded-xl bg-primary text-on-primary text-xs font-bold cursor-pointer hover:opacity-95 disabled:opacity-50"
                      >
                        {busyId === course.id
                          ? 'Đang xử lý...'
                          : (course.priceVnd || 0) > 0
                            ? 'Đăng ký học'
                            : 'Tham gia'}
                      </button>
                    </div>
                  );
                })}
            </div>
          </div>
        </div>
      )}

      {/* Modal: Xác nhận thanh toán khóa học có phí */}
      {checkoutTarget &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => !checkingOut && setCheckoutTarget(null)}
          >
            <form
              onSubmit={handleConfirmCheckout}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-2xl bg-surface-container-lowest border border-outline-variant/60 shadow-2xl p-6 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-extrabold text-on-surface flex items-center gap-2">
                  <CreditCard size={18} className="text-primary" />
                  Đăng ký khóa học có phí
                </h3>
                <button
                  type="button"
                  onClick={() => setCheckoutTarget(null)}
                  className="text-outline hover:text-on-surface cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="p-4 rounded-xl bg-surface-container-low border border-outline-variant/50 space-y-2 text-xs">
                <div className="text-sm font-extrabold text-on-surface">{checkoutTarget.name}</div>
                <div className="text-on-surface-variant">
                  Giảng viên: <strong className="text-on-surface">{checkoutTarget.teacherName}</strong> • Cấp độ:{' '}
                  <strong>{checkoutTarget.jlptLevel}</strong>
                </div>
                <div className="pt-2 border-t border-outline-variant/40 flex items-center justify-between text-sm">
                  <span className="font-semibold text-on-surface-variant">Học phí trọn khóa:</span>
                  <span className="text-lg font-extrabold text-primary">
                    {formatCoursePrice(checkoutTarget.priceVnd)}
                  </span>
                </div>
              </div>

              {checkoutError && (
                <div className="p-3 rounded-xl bg-error-container/30 border border-error/40 text-xs font-semibold text-error">
                  {checkoutError}
                </div>
              )}

              {checkoutTarget.enrollmentMode === 'CODE_ONLY' && (
                <div>
                  <label className="block text-xs font-bold text-on-surface mb-1">Mã tham gia lớp *</label>
                  <input
                    type="text"
                    required
                    value={checkoutJoinCode}
                    onChange={(e) => setCheckoutJoinCode(e.target.value)}
                    placeholder="VD: CLASS-N3-ABC123"
                    className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-sm font-mono uppercase"
                  />
                </div>
              )}

              <div className="space-y-2">
                <label className="block text-xs font-bold uppercase tracking-wider text-on-surface-variant">
                  Chọn phương thức thanh toán
                </label>

                <label
                  className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer ${
                    checkoutMethod === 'WALLET' ? 'border-primary bg-primary/5' : 'border-outline-variant/60 bg-surface'
                  }`}
                >
                  <input
                    type="radio"
                    name="coursePayMethod"
                    checked={checkoutMethod === 'WALLET'}
                    onChange={() => setCheckoutMethod('WALLET')}
                    className="mt-1 accent-primary"
                  />
                  <div className="flex-1 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-extrabold text-on-surface">Số dư Ví NipponMaster</span>
                      <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                        {checkoutWallet ? formatVnd(checkoutWallet.balanceVnd) : '...'}
                      </span>
                    </div>
                    {checkoutWallet && checkoutWallet.balanceVnd < (checkoutTarget.priceVnd || 0) && (
                      <div className="mt-1 flex items-center justify-between text-[11px] text-error font-semibold">
                        <span>Thiếu {formatVnd((checkoutTarget.priceVnd || 0) - checkoutWallet.balanceVnd)}</span>
                        <button
                          type="button"
                          onClick={() => {
                            setCheckoutTarget(null);
                            window.location.hash = '#/wallet';
                          }}
                          className="underline text-primary font-bold cursor-pointer"
                        >
                          Nạp tiền ngay →
                        </button>
                      </div>
                    )}
                  </div>
                </label>

                {(checkoutWallet?.vnpayConfigured ?? true) && (
                  <label
                    className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer ${
                      checkoutMethod === 'VNPAY_SANDBOX' ? 'border-primary bg-primary/5' : 'border-outline-variant/60 bg-surface'
                    }`}
                  >
                    <input
                      type="radio"
                      name="coursePayMethod"
                      checked={checkoutMethod === 'VNPAY_SANDBOX'}
                      onChange={() => setCheckoutMethod('VNPAY_SANDBOX')}
                      className="mt-1 accent-primary"
                    />
                    <div className="text-xs">
                      <span className="font-extrabold text-on-surface">VNPay Sandbox (Ngân hàng NCB)</span>
                      <p className="text-[11px] text-on-surface-variant mt-0.5">Thanh toán trực tiếp bằng thẻ test NCB (OTP 123456).</p>
                    </div>
                  </label>
                )}

                {checkoutWallet?.sandboxSimulatorEnabled && (
                  <label
                    className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer ${
                      checkoutMethod === 'DEV_SIMULATOR' ? 'border-primary bg-primary/5' : 'border-outline-variant/60 bg-surface'
                    }`}
                  >
                    <input
                      type="radio"
                      name="coursePayMethod"
                      checked={checkoutMethod === 'DEV_SIMULATOR'}
                      onChange={() => setCheckoutMethod('DEV_SIMULATOR')}
                      className="mt-1 accent-primary"
                    />
                    <div className="text-xs">
                      <span className="font-extrabold text-on-surface">Giả lập NCB nội bộ (Dev Simulator)</span>
                      <p className="text-[11px] text-on-surface-variant mt-0.5">Nhập OTP 123456 trực tiếp trên ứng dụng.</p>
                    </div>
                  </label>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-outline-variant/40">
                <button
                  type="button"
                  disabled={checkingOut}
                  onClick={() => setCheckoutTarget(null)}
                  className="px-4 py-2 rounded-xl border border-outline-variant text-xs font-semibold text-on-surface-variant cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={
                    checkingOut ||
                    (checkoutMethod === 'WALLET' &&
                      !!checkoutWallet &&
                      checkoutWallet.balanceVnd < (checkoutTarget.priceVnd || 0))
                  }
                  className="px-5 py-2 rounded-xl bg-primary text-on-primary text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {checkingOut
                    ? 'Đang xử lý...'
                    : checkoutMethod === 'WALLET'
                      ? `Thanh toán Ví (${formatCoursePrice(checkoutTarget.priceVnd)})`
                      : `Qua cổng Sandbox (${formatCoursePrice(checkoutTarget.priceVnd)})`}
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}

      {/* Modal: Nhập mã tham gia lớp */}
      {showJoinModal &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => !joiningCode && setShowJoinModal(false)}
          >
          <form
            onSubmit={handleJoinByCode}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-surface-container-lowest border border-outline-variant/60 shadow-2xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-on-surface flex items-center gap-2">
                <KeyRound size={18} className="text-primary" />
                Tham gia lớp bằng mã
              </h3>
              <button type="button" onClick={() => setShowJoinModal(false)} className="text-outline hover:text-on-surface cursor-pointer">
                <X size={18} />
              </button>
            </div>
            <p className="text-xs text-on-surface-variant">
              Nhập mã lớp do giảng viên cung cấp (ví dụ: <code className="font-mono font-bold text-primary">CLASS-N3-1234</code>).
            </p>
            <input
              type="text"
              required
              autoFocus
              value={joinCodeInput}
              onChange={(e) => setJoinCodeInput(e.target.value)}
              placeholder="Nhập mã lớp học..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-outline-variant bg-surface text-sm font-mono uppercase text-on-surface focus:outline-none focus:border-primary"
            />
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowJoinModal(false)}
                className="px-4 py-2 rounded-xl border border-outline-variant text-xs font-semibold text-on-surface-variant cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={joiningCode || !joinCodeInput.trim()}
                className="px-4 py-2 rounded-xl bg-primary text-on-primary text-xs font-bold disabled:opacity-50 cursor-pointer"
              >
                {joiningCode ? 'Đang tham gia...' : 'Tham gia ngay'}
              </button>
            </div>
          </form>
          </div>,
          document.body
        )}

      {/* Modal: Tạo khóa học mới (Teacher/Admin) */}
      {showCreateModal &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => !creating && setShowCreateModal(false)}
          >
            <form
              onSubmit={handleCreateCourse}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg max-h-[90vh] flex flex-col rounded-2xl bg-surface-container-lowest border border-outline-variant/60 shadow-2xl overflow-hidden"
            >
              <div className="px-6 py-4 border-b border-outline-variant/40 flex items-center justify-between shrink-0">
                <h3 className="text-lg font-extrabold text-on-surface">Tạo khóa học mới</h3>
                <button type="button" onClick={() => setShowCreateModal(false)} className="text-outline hover:text-on-surface cursor-pointer">
                  <X size={18} />
                </button>
              </div>

              <div className="p-6 space-y-3 overflow-y-auto flex-1">
              <div>
                <label className="block text-xs font-bold text-on-surface mb-1">Tên khóa học *</label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="VD: Luyện Đọc & Ngữ Pháp JLPT N3 - Khóa K12"
                  className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-sm text-on-surface focus:outline-none focus:border-primary"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-on-surface mb-1">Học kỳ / Đợt học</label>
                  <input
                    type="text"
                    value={form.semester || ''}
                    onChange={(e) => setForm({ ...form, semester: e.target.value })}
                    placeholder="VD: HK1-2026"
                    className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-sm text-on-surface focus:outline-none focus:border-primary"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-on-surface mb-1">Mã môn / Mã lớp (tùy chọn)</label>
                  <input
                    type="text"
                    value={form.courseCode || ''}
                    onChange={(e) => setForm({ ...form, courseCode: e.target.value })}
                    placeholder="Để trống để tự sinh"
                    className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-sm text-on-surface focus:outline-none focus:border-primary"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-on-surface mb-1">Trình độ JLPT</label>
                  <select
                    value={form.jlptLevel}
                    onChange={(e) => setForm({ ...form, jlptLevel: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-sm text-on-surface"
                  >
                    <option value="STARTER">STARTER</option>
                    <option value="N5">N5</option>
                    <option value="N4">N4</option>
                    <option value="N3">N3</option>
                    <option value="N2">N2</option>
                    <option value="N1">N1</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-on-surface mb-1">Chế độ đăng ký</label>
                  <select
                    value={form.enrollmentMode}
                    onChange={(e) => setForm({ ...form, enrollmentMode: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-sm text-on-surface"
                  >
                    <option value="PUBLIC">Mở tự đăng ký</option>
                    <option value="CODE_ONLY">Chỉ qua mã lớp</option>
                    <option value="CLOSED">Đóng đăng ký</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-on-surface mb-1">Sĩ số tối đa</label>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={form.maxStudents ?? 50}
                    onChange={(e) => setForm({ ...form, maxStudents: Number(e.target.value) || 50 })}
                    className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-sm text-on-surface"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-on-surface mb-1">Màu chủ đề thẻ khóa học</label>
                <div className="flex flex-wrap gap-2">
                  {Object.entries(COVER_THEMES).map(([key, t]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setForm({ ...form, coverTheme: key })}
                      className={`h-7 px-3 rounded-lg bg-gradient-to-r ${t.gradient} text-white text-[11px] font-bold cursor-pointer transition-transform ${
                        form.coverTheme === key ? 'ring-2 ring-offset-2 ring-primary scale-105' : 'opacity-75 hover:opacity-100'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-on-surface mb-1">Mô tả khóa học</label>
                <textarea
                  rows={3}
                  value={form.description || ''}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="Mục tiêu khóa học, giáo trình sử dụng, lịch học dự kiến..."
                  className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-sm text-on-surface focus:outline-none focus:border-primary"
                />
              </div>

              {/* Học phí khóa học & Minh bạch chiết khấu 15% hệ thống / 85% Giảng viên */}
              <div className="p-3.5 rounded-xl bg-amber-500/8 border border-amber-500/25 space-y-2">
                <label className="block text-xs font-bold text-on-surface">
                  Học phí khóa học (VNĐ — nhập 0 nếu miễn phí)
                </label>
                <input
                  type="number"
                  min={0}
                  max={50000000}
                  step={10000}
                  value={form.priceVnd ?? 0}
                  onChange={(e) => setForm({ ...form, priceVnd: Math.max(0, Number(e.target.value) || 0) })}
                  placeholder="VD: 299000"
                  className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-sm font-bold text-on-surface"
                />
                {(form.priceVnd || 0) > 0 ? (() => {
                  const rate = checkoutWallet?.commissionRate ?? 15;
                  const feeVnd = Math.round((form.priceVnd || 0) * (rate / 100));
                  const netVnd = (form.priceVnd || 0) - feeVnd;
                  return (
                    <div className="text-[11px] text-on-surface-variant flex flex-wrap justify-between gap-2">
                      <span>
                        Phí hệ thống ({rate}%):{' '}
                        <strong className="text-rose-700">{feeVnd.toLocaleString('vi-VN')}đ</strong>/HV
                      </span>
                      <span>
                        Giảng viên thực nhận ({100 - rate}%):{' '}
                        <strong className="text-emerald-700">{netVnd.toLocaleString('vi-VN')}đ</strong>/HV
                      </span>
                    </div>
                  );
                })() : (
                  <div className="text-[11px] text-emerald-700 font-semibold">
                    Khóa học miễn phí — Học viên có thể tự đăng ký ngay không cần thanh toán.
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-on-surface mb-1">Link phòng học mặc định (tùy chọn)</label>
                <input
                  type="text"
                  value={form.defaultMeetUrl || ''}
                  onChange={(e) => setForm({ ...form, defaultMeetUrl: e.target.value })}
                  placeholder="https://meet.google.com/... hoặc để trống"
                  className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-sm text-on-surface focus:outline-none focus:border-primary"
                />
              </div>
            </div>

            <div className="px-6 py-4 flex justify-end gap-2 border-t border-outline-variant/40 bg-surface-container-low/40 shrink-0">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="px-4 py-2 rounded-xl border border-outline-variant text-xs font-semibold text-on-surface-variant cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={creating || !form.name.trim()}
                className="px-5 py-2 rounded-xl bg-primary text-on-primary text-xs font-bold disabled:opacity-50 cursor-pointer"
              >
                {creating ? 'Đang tạo...' : 'Tạo khóa học'}
              </button>
            </div>
          </form>
        </div>,
        document.body
      )}
    </div>
  );
}
