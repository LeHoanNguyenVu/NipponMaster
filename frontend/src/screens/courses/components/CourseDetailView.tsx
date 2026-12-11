import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BookOpen,
  Calendar as CalendarIcon,
  Check,
  ChevronDown,
  ClipboardCheck,
  Clock,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  Link2,
  Loader2,
  Megaphone,
  Music,
  Pencil,
  Plus,
  Settings,
  Trash2,
  UserPlus,
  Users,
  Video,
  X,
} from 'lucide-react';
import type { ScreenType } from '../../../App';
import { calendarApi, type CalendarEvent } from '../../../api/calendarApi';
import { meetApi } from '../../../api/meetApi';
import {
  courseApi,
  type CourseDetail,
  type CourseItem,
  type CourseSection,
  type UpsertCoursePayload,
} from '../../../api/courseApi';
import { useAuthStore } from '../../../store/useAuthStore';
import MiniCalendarWidget from '../../../components/calendar/MiniCalendarWidget';
import ScheduleEditorModal from '../../../components/calendar/ScheduleEditorModal';
import { COVER_THEMES, formatCourseDisplayTitle, formatCoursePrice } from './CoursesHub';
import CourseItemEditorModal from './CourseItemEditorModal';
import CourseQuizPlayerModal from './CourseQuizPlayerModal';
import CourseAssignmentModal from './CourseAssignmentModal';
import CourseGradesTab from './CourseGradesTab';
import CourseAnalyticsPanel from './CourseAnalyticsPanel';

interface CourseDetailViewProps {
  courseId: number;
  onBack: () => void;
  onNavigate: (screen: ScreenType) => void;
}

type DetailTab = 'course' | 'grades' | 'schedule' | 'participants';

function getItemVisual(item: CourseItem) {
  switch (item.itemType) {
    case 'ANNOUNCEMENT':
      return { icon: Megaphone, badge: 'THÔNG BÁO', bg: 'bg-sky-500/12 text-sky-700 border-sky-500/25' };
    case 'FILE': {
      const ext = (item.fileExt || 'FILE').toUpperCase();
      if (ext === 'XLSX') {
        return { icon: FileSpreadsheet, badge: ext, bg: 'bg-emerald-500/12 text-emerald-700 border-emerald-500/25' };
      }
      if (['MP3', 'WAV', 'M4A', 'WEBM'].includes(ext)) {
        return { icon: Music, badge: ext, bg: 'bg-violet-500/12 text-violet-700 border-violet-500/25' };
      }
      return { icon: FileText, badge: ext, bg: 'bg-rose-500/12 text-rose-700 border-rose-500/25' };
    }
    case 'MEET_LINK':
      return { icon: Video, badge: 'PHÒNG HỌC', bg: 'bg-primary/12 text-primary border-primary/25' };
    case 'QUIZ':
      return { icon: ClipboardCheck, badge: 'QUIZ', bg: 'bg-violet-500/12 text-violet-700 border-violet-500/25' };
    case 'ASSIGNMENT':
      return { icon: FileCheck2, badge: 'BÀI TẬP', bg: 'bg-orange-500/12 text-orange-800 border-orange-500/25' };
    case 'SYSTEM_RESOURCE':
      return {
        icon: BookOpen,
        badge: item.linkedEntityType || 'HỌC LIỆU',
        bg: 'bg-amber-500/12 text-amber-800 border-amber-500/25',
      };
    default:
      return { icon: Link2, badge: 'LINK', bg: 'bg-indigo-500/12 text-indigo-700 border-indigo-500/25' };
  }
}

/** Định dạng khung giờ ngắn cho tab Lịch học của khóa học */
function formatEventTimeRange(startIso: string, endIso: string): string {
  const opts: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit', hour12: false };
  return `${new Date(startIso).toLocaleTimeString('vi-VN', opts)} – ${new Date(endIso).toLocaleTimeString('vi-VN', opts)}`;
}

export default function CourseDetailView({ courseId, onBack, onNavigate }: CourseDetailViewProps) {
  const { user } = useAuthStore();
  const role = (user?.role || '').toLowerCase();
  const isAdmin = role === 'admin' || role === 'system';

  const [detail, setDetail] = useState<CourseDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<DetailTab>('course');
  const [editMode, setEditMode] = useState(false);
  const [previewAsStudent, setPreviewAsStudent] = useState(false);
  const [collapsedIds, setCollapsedIds] = useState<Set<number>>(new Set());
  const [togglingItemId, setTogglingItemId] = useState<number | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Section modal
  const [sectionModal, setSectionModal] = useState<{ open: boolean; editing?: CourseSection | null }>({ open: false });
  const [sectionTitle, setSectionTitle] = useState('');
  const [sectionSummary, setSectionSummary] = useState('');
  const [sectionVisible, setSectionVisible] = useState(true);
  const [savingSection, setSavingSection] = useState(false);

  // Item modal
  const [itemModal, setItemModal] = useState<{ open: boolean; sectionId: number; editing?: CourseItem | null } | null>(null);
  const [activeQuizId, setActiveQuizId] = useState<number | null>(null);
  const [activeAssignmentId, setActiveAssignmentId] = useState<number | null>(null);

  // Edit course settings modal
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [settingsForm, setSettingsForm] = useState<UpsertCoursePayload | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);

  // Participants add email
  const [addEmail, setAddEmail] = useState('');
  const [addingStudent, setAddingStudent] = useState(false);

  // Course schedules (Phase 3)
  const [courseEvents, setCourseEvents] = useState<CalendarEvent[]>([]);
  const [loadingSchedules, setLoadingSchedules] = useState(false);
  const [scheduleRefresh, setScheduleRefresh] = useState(0);
  const [scheduleEditor, setScheduleEditor] = useState<{ open: boolean; editing?: CalendarEvent | null }>({ open: false });
  const [openingMeet, setOpeningMeet] = useState(false);

  const handleCreateClassMeet = async () => {
    if (!detail) return;
    setOpeningMeet(true);
    try {
      const room = await meetApi.createRoom({
        title: `Phòng học: ${detail.course.name}`,
        classroomId: courseId,
        accessMode: 'CLASS_ONLY',
        setAsClassroomDefault: true,
      });
      window.location.hash = `#/meet/${room.roomCode}`;
    } catch (err: any) {
      showToast('error', err?.message || 'Không thể khởi tạo phòng học trực tuyến');
    } finally {
      setOpeningMeet(false);
    }
  };

  const loadCourseSchedules = useCallback(async () => {
    setLoadingSchedules(true);
    try {
      const now = new Date();
      const from = new Date(now.getFullYear(), now.getMonth() - 1, 1).toISOString();
      const to = new Date(now.getFullYear(), now.getMonth() + 4, 0, 23, 59, 59).toISOString();
      const list = await calendarApi.getEvents({ from, to, classroomId: courseId });
      setCourseEvents(list);
    } catch {
      setCourseEvents([]);
    } finally {
      setLoadingSchedules(false);
    }
  }, [courseId]);

  useEffect(() => {
    if (activeTab === 'schedule') {
      loadCourseSchedules();
    }
  }, [activeTab, loadCourseSchedules, scheduleRefresh]);

  const showToast = (type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    window.setTimeout(() => setToast(null), 4000);
  };

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await courseApi.getCourseDetail(courseId, previewAsStudent);
      setDetail(data);
    } catch (err: any) {
      setError(err?.message || 'Không thể tải chi tiết khóa học');
    } finally {
      setLoading(false);
    }
  }, [courseId, previewAsStudent]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  const canManage = Boolean(detail && (detail.course.isOwner || isAdmin));
  const effectiveEditMode = canManage && editMode && !previewAsStudent;

  const allCollapsed = useMemo(() => {
    if (!detail || detail.sections.length === 0) return false;
    return detail.sections.every((s) => collapsedIds.has(s.id));
  }, [detail, collapsedIds]);

  const toggleCollapseAll = () => {
    if (!detail) return;
    if (allCollapsed) {
      setCollapsedIds(new Set());
    } else {
      setCollapsedIds(new Set(detail.sections.map((s) => s.id)));
    }
  };

  const toggleSectionCollapse = (sectionId: number) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(sectionId)) next.delete(sectionId);
      else next.add(sectionId);
      return next;
    });
  };

  const handleToggleDone = async (item: CourseItem) => {
    setTogglingItemId(item.id);
    const nextCompleted = !item.completed;
    try {
      await courseApi.toggleItemCompletion(item.id, nextCompleted);
      setDetail((prev) => {
        if (!prev) return prev;
        const delta = nextCompleted ? 1 : -1;
        const nextCompletedCount = Math.max(0, prev.course.completedItems + delta);
        const total = prev.course.totalItems;
        return {
          ...prev,
          course: {
            ...prev.course,
            completedItems: nextCompletedCount,
            progressPercent: total > 0 ? Math.round((nextCompletedCount * 100) / total) : 0,
          },
          sections: prev.sections.map((s) => ({
            ...s,
            items: s.items.map((it) => (it.id === item.id ? { ...it, completed: nextCompleted } : it)),
          })),
        };
      });
    } catch (err: any) {
      showToast('error', err?.message || 'Không thể cập nhật tiến độ mục này');
    } finally {
      setTogglingItemId(null);
    }
  };

  const openSectionModal = (editing?: CourseSection | null) => {
    setSectionTitle(editing?.title || '');
    setSectionSummary(editing?.summary || '');
    setSectionVisible(editing ? editing.visible : true);
    setSectionModal({ open: true, editing });
  };

  const handleSaveSection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sectionTitle.trim()) return;
    setSavingSection(true);
    try {
      if (sectionModal.editing) {
        await courseApi.updateSection(sectionModal.editing.id, {
          title: sectionTitle.trim(),
          summary: sectionSummary.trim() || undefined,
          visible: sectionVisible,
        });
        showToast('success', 'Đã cập nhật chương học');
      } else {
        await courseApi.createSection(courseId, {
          title: sectionTitle.trim(),
          summary: sectionSummary.trim() || undefined,
          visible: sectionVisible,
        });
        showToast('success', 'Đã thêm chương mới');
      }
      setSectionModal({ open: false });
      loadDetail();
    } catch (err: any) {
      showToast('error', err?.message || 'Lỗi lưu chương học');
    } finally {
      setSavingSection(false);
    }
  };

  const handleDeleteSection = async (section: CourseSection) => {
    if (!window.confirm(`Xóa chương "${section.title}" cùng toàn bộ học liệu bên trong?`)) return;
    try {
      await courseApi.deleteSection(section.id);
      showToast('success', 'Đã xóa chương học');
      loadDetail();
    } catch (err: any) {
      showToast('error', err?.message || 'Không thể xóa chương học');
    }
  };

  const handleMoveSection = async (index: number, delta: -1 | 1) => {
    if (!detail) return;
    const target = index + delta;
    if (target < 0 || target >= detail.sections.length) return;
    const ordered = [...detail.sections];
    const [moved] = ordered.splice(index, 1);
    ordered.splice(target, 0, moved);
    setDetail({ ...detail, sections: ordered });
    try {
      await courseApi.reorderSections(courseId, ordered.map((s) => s.id));
    } catch {
      loadDetail();
    }
  };

  const handleDeleteItem = async (item: CourseItem) => {
    if (!window.confirm(`Xóa học liệu "${item.title}"?`)) return;
    try {
      await courseApi.deleteItem(item.id);
      showToast('success', 'Đã xóa học liệu');
      loadDetail();
    } catch (err: any) {
      showToast('error', err?.message || 'Không thể xóa học liệu');
    }
  };

  const handleMoveItem = async (section: CourseSection, index: number, delta: -1 | 1) => {
    if (!detail) return;
    const target = index + delta;
    if (target < 0 || target >= section.items.length) return;
    const ordered = [...section.items];
    const [moved] = ordered.splice(index, 1);
    ordered.splice(target, 0, moved);
    setDetail({
      ...detail,
      sections: detail.sections.map((s) => (s.id === section.id ? { ...s, items: ordered } : s)),
    });
    try {
      await courseApi.reorderItems(section.id, ordered.map((it) => it.id));
    } catch {
      loadDetail();
    }
  };

  const openCourseSettings = () => {
    if (!detail) return;
    const c = detail.course;
    setSettingsForm({
      name: c.name,
      description: c.description || '',
      courseCode: c.courseCode || '',
      semester: c.semester || '',
      jlptLevel: c.jlptLevel,
      coverTheme: c.coverTheme,
      enrollmentMode: c.enrollmentMode,
      status: c.status,
      maxStudents: c.maxStudents,
      defaultMeetUrl: c.defaultMeetUrl || '',
      priceVnd: c.priceVnd ?? 0,
    });
    setShowSettingsModal(true);
  };

  const handleSaveCourseSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settingsForm || !settingsForm.name.trim()) return;
    setSavingSettings(true);
    try {
      await courseApi.updateCourse(courseId, {
        ...settingsForm,
        name: settingsForm.name.trim(),
        description: settingsForm.description?.trim() || undefined,
        courseCode: settingsForm.courseCode?.trim() || undefined,
        semester: settingsForm.semester?.trim() || undefined,
        defaultMeetUrl: settingsForm.defaultMeetUrl?.trim() || undefined,
      });
      setShowSettingsModal(false);
      showToast('success', 'Đã cập nhật thông tin khóa học');
      loadDetail();
    } catch (err: any) {
      showToast('error', err?.message || 'Không thể cập nhật khóa học');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleAddParticipant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addEmail.trim()) return;
    setAddingStudent(true);
    try {
      const updated = await courseApi.addParticipant(courseId, addEmail.trim());
      setDetail((prev) => (prev ? { ...prev, participants: updated, course: { ...prev.course, studentCount: updated.length } } : prev));
      setAddEmail('');
      showToast('success', 'Đã thêm học viên vào lớp');
    } catch (err: any) {
      showToast('error', err?.message || 'Không tìm thấy email học viên hoặc lớp đã đủ sĩ số');
    } finally {
      setAddingStudent(false);
    }
  };

  const handleRemoveParticipant = async (studentId: number, fullName: string) => {
    if (!window.confirm(`Xóa học viên "${fullName}" khỏi lớp?`)) return;
    try {
      await courseApi.removeParticipant(courseId, studentId);
      setDetail((prev) =>
        prev
          ? {
              ...prev,
              participants: prev.participants.filter((p) => p.studentId !== studentId),
              course: { ...prev.course, studentCount: Math.max(0, prev.course.studentCount - 1) },
            }
          : prev
      );
      showToast('success', `Đã xóa ${fullName} khỏi lớp`);
    } catch (err: any) {
      showToast('error', err?.message || 'Không thể xóa học viên');
    }
  };

  const handleOpenSystemResource = (item: CourseItem) => {
    if (item.externalUrl && item.externalUrl.startsWith('#/')) {
      window.location.hash = item.externalUrl;
      return;
    }
    const type = (item.linkedEntityType || '').toUpperCase();
    if (type === 'READING') onNavigate('reading');
    else if (type === 'EXAM') onNavigate('exams');
    else if (type === 'GRAMMAR') onNavigate('grammar');
    else if (type === 'KANJI') onNavigate('kanji');
  };

  if (loading) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center gap-3 text-on-surface-variant text-xs">
        <Loader2 size={26} className="animate-spin text-primary" />
        <span>Đang tải nội dung khóa học...</span>
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="max-w-xl mx-auto my-14 p-6 rounded-2xl bg-surface-container-lowest border border-outline-variant/60 text-center space-y-4">
        <p className="text-sm font-bold text-error">{error || 'Không tìm thấy khóa học'}</p>
        <button
          type="button"
          onClick={onBack}
          className="px-4 py-2 rounded-xl bg-primary text-on-primary text-xs font-bold cursor-pointer"
        >
          ← Quay lại danh sách khóa học
        </button>
      </div>
    );
  }

  const { course, sections, participants } = detail;

  return (
    <div className="min-h-full bg-surface font-sans">
      {/* Preview as Student Banner */}
      {canManage && previewAsStudent && (
        <div className="bg-amber-500 text-slate-950 px-4 py-2 text-xs font-bold flex items-center justify-center gap-3">
          <Eye size={15} />
          <span>Bạn đang ở chế độ Xem thử như Học viên (các chương/học liệu ẩn đã được giấu).</span>
          <button
            type="button"
            onClick={() => setPreviewAsStudent(false)}
            className="px-2.5 py-1 rounded-lg bg-slate-950 text-white text-[11px] font-bold cursor-pointer"
          >
            Thoát chế độ xem thử
          </button>
        </div>
      )}

      {/* Breadcrumb & Course Header (UTH Elearning inspired) */}
      <div className="bg-surface-container-lowest border-b border-outline-variant/50">
        <div className="max-w-[1160px] mx-auto px-4 md:px-8 pt-5 pb-0 space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-on-surface-variant hover:text-primary cursor-pointer"
            >
              <ArrowLeft size={14} />
              Khóa học của tôi
              <span className="text-outline">/</span>
              <span className="text-on-surface font-bold truncate max-w-[300px] sm:max-w-[500px]">
                {course.courseCode || course.name}
              </span>
            </button>

            {/* Teacher Controls */}
            {canManage && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setPreviewAsStudent((v) => !v);
                    setEditMode(false);
                    setActiveTab('course');
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                    previewAsStudent
                      ? 'bg-amber-500/15 border-amber-500 text-amber-800'
                      : 'bg-surface border-outline-variant/70 text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  <Eye size={14} />
                  {previewAsStudent ? 'Đang xem như HV' : 'Xem như học viên'}
                </button>

                {!previewAsStudent && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setEditMode((v) => !v);
                        setActiveTab('course');
                      }}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                        editMode
                          ? 'bg-primary text-on-primary shadow-xs'
                          : 'bg-primary/10 text-primary border border-primary/30 hover:bg-primary/15'
                      }`}
                    >
                      <Edit3 size={14} />
                      {editMode ? 'Đang bật Chỉnh sửa' : 'Chế độ chỉnh sửa'}
                    </button>

                    <button
                      type="button"
                      onClick={openCourseSettings}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-outline-variant/70 bg-surface text-xs font-bold text-on-surface-variant hover:text-on-surface cursor-pointer"
                    >
                      <Settings size={14} />
                      Cài đặt
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2 py-0.5 rounded-md bg-primary/10 text-primary text-[11px] font-extrabold">
                {course.jlptLevel}
              </span>
              {course.status === 'DRAFT' && (
                <span className="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-800 text-[11px] font-extrabold">
                  Bản nháp (Chưa công bố)
                </span>
              )}
              <span className="text-xs text-on-surface-variant">
                GV: <strong className="text-on-surface">{course.teacherName}</strong>
              </span>
            </div>
            <h1 className="text-xl md:text-2xl font-extrabold text-on-surface font-serif tracking-tight">
              {formatCourseDisplayTitle(course)}
            </h1>
          </div>

          {/* UTH-style bottom-border tabs */}
          <div className="flex items-center gap-6 overflow-x-auto pt-1">
            {[
              { id: 'course', label: 'Khóa học (Course)' },
              { id: 'grades', label: 'Bảng điểm (Grades)' },
              { id: 'schedule', label: 'Lịch học (Schedule)' },
              ...(canManage && !previewAsStudent
                ? [{ id: 'participants', label: `Học viên (${participants.length})` }]
                : []),
            ].map((t) => {
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id as DetailTab)}
                  className={`pb-3 text-xs md:text-sm font-bold whitespace-nowrap border-b-2 transition-colors cursor-pointer ${
                    active
                      ? 'border-primary text-primary'
                      : 'border-transparent text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Main 2-Column Body */}
      <div className="max-w-[1160px] mx-auto px-4 md:px-8 py-6">
        {toast && (
          <div
            className={`mb-4 px-4 py-3 rounded-xl border text-xs font-semibold flex items-center justify-between ${
              toast.type === 'success'
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700'
                : 'bg-error-container/30 border-error/40 text-error'
            }`}
          >
            <span>{toast.text}</span>
            <button type="button" onClick={() => setToast(null)} className="cursor-pointer">
              <X size={14} />
            </button>
          </div>
        )}

        {activeTab === 'course' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* LEFT: Course Sections & Items */}
            <div className="lg:col-span-8 space-y-4">
              <div className="flex items-center justify-between">
                <div className="text-xs font-semibold text-on-surface-variant">
                  {sections.length} chương / phần học • {course.totalItems} học liệu
                </div>
                <div className="flex items-center gap-2">
                  {effectiveEditMode && (
                    <button
                      type="button"
                      onClick={() => openSectionModal(null)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-primary text-on-primary text-xs font-bold cursor-pointer hover:opacity-95"
                    >
                      <Plus size={14} />
                      Thêm chương mới
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={toggleCollapseAll}
                    className="text-xs font-bold text-primary hover:underline cursor-pointer"
                  >
                    {allCollapsed ? 'Mở rộng tất cả' : 'Thu gọn tất cả'}
                  </button>
                </div>
              </div>

              {sections.length === 0 ? (
                <div className="p-10 rounded-2xl bg-surface-container-lowest border border-dashed border-outline-variant text-center space-y-3">
                  <p className="text-sm font-semibold text-on-surface-variant">
                    Khóa học chưa có chương học nào.
                  </p>
                  {canManage && !previewAsStudent && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditMode(true);
                        openSectionModal(null);
                      }}
                      className="px-4 py-2 rounded-xl bg-primary text-on-primary text-xs font-bold cursor-pointer"
                    >
                      + Thêm chương đầu tiên
                    </button>
                  )}
                </div>
              ) : (
                sections.map((section, secIdx) => {
                  const collapsed = collapsedIds.has(section.id);
                  return (
                    <div
                      key={section.id}
                      className={`rounded-2xl bg-surface-container-lowest border shadow-xs overflow-hidden ${
                        section.visible ? 'border-outline-variant/50' : 'border-amber-400/60 opacity-80'
                      }`}
                    >
                      {/* Section Header */}
                      <div className="px-5 py-3.5 bg-surface-container-low/50 border-b border-outline-variant/40 flex items-center justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => toggleSectionCollapse(section.id)}
                          className="flex items-center gap-2 text-left min-w-0 flex-1 cursor-pointer"
                        >
                          <ChevronDown
                            size={17}
                            className={`text-primary shrink-0 transition-transform ${collapsed ? '-rotate-90' : ''}`}
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <h2 className="text-sm md:text-base font-extrabold text-on-surface truncate">
                                {section.title}
                              </h2>
                              {!section.visible && (
                                <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-800 text-[10px] font-bold">
                                  Đang ẩn
                                </span>
                              )}
                            </div>
                            {section.summary && !collapsed && (
                              <p className="text-xs text-on-surface-variant mt-0.5">{section.summary}</p>
                            )}
                          </div>
                        </button>

                        {effectiveEditMode && (
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              disabled={secIdx === 0}
                              onClick={() => handleMoveSection(secIdx, -1)}
                              title="Đưa lên trên"
                              className="p-1.5 rounded-lg hover:bg-surface-container text-on-surface-variant disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowUp size={14} />
                            </button>
                            <button
                              type="button"
                              disabled={secIdx === sections.length - 1}
                              onClick={() => handleMoveSection(secIdx, 1)}
                              title="Đưa xuống dưới"
                              className="p-1.5 rounded-lg hover:bg-surface-container text-on-surface-variant disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowDown size={14} />
                            </button>
                            <button
                              type="button"
                              onClick={() => openSectionModal(section)}
                              title="Sửa chương"
                              className="p-1.5 rounded-lg hover:bg-surface-container text-on-surface-variant hover:text-primary cursor-pointer"
                            >
                              <Pencil size={14} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteSection(section)}
                              title="Xóa chương"
                              className="p-1.5 rounded-lg hover:bg-error/10 text-on-surface-variant hover:text-error cursor-pointer"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Section Items */}
                      {!collapsed && (
                        <div className="p-4 space-y-3">
                          {section.items.length === 0 ? (
                            <p className="text-xs text-outline italic px-1 py-2">
                              Chưa có học liệu nào trong chương này.
                            </p>
                          ) : (
                            section.items.map((item, itemIdx) => {
                              const vis = getItemVisual(item);
                              const Icon = vis.icon;
                              return (
                                <div
                                  key={item.id}
                                  className={`p-4 rounded-xl border transition-colors ${
                                    item.visible
                                      ? 'border-outline-variant/50 bg-surface hover:border-primary/35'
                                      : 'border-amber-400/50 bg-amber-50/40 opacity-75'
                                  }`}
                                >
                                  <div className="flex items-start justify-between gap-3">
                                    <div className="flex items-start gap-3 min-w-0 flex-1">
                                      <div className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 mt-0.5 ${vis.bg}`}>
                                        <Icon size={17} />
                                      </div>

                                      <div className="min-w-0 flex-1 space-y-1.5">
                                        <div className="flex items-center gap-2 flex-wrap">
                                          {item.itemType === 'FILE' && item.fileUrl ? (
                                            <a
                                              href={item.fileUrl}
                                              target="_blank"
                                              rel="noopener noreferrer"
                                              className="text-sm font-bold text-on-surface hover:text-primary hover:underline"
                                            >
                                              {item.title}
                                            </a>
                                          ) : (item.itemType === 'LINK' || item.itemType === 'MEET_LINK') && item.externalUrl ? (
                                            item.externalUrl.startsWith('#/') ? (
                                              <button
                                                type="button"
                                                onClick={() => {
                                                  window.location.hash = item.externalUrl!;
                                                }}
                                                className="text-sm font-bold text-primary hover:underline text-left cursor-pointer"
                                              >
                                                {item.title}
                                              </button>
                                            ) : (
                                              <a
                                                href={item.externalUrl}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="text-sm font-bold text-primary hover:underline inline-flex items-center gap-1"
                                              >
                                                {item.title}
                                                <ExternalLink size={13} />
                                              </a>
                                            )
                                          ) : item.itemType === 'SYSTEM_RESOURCE' ? (
                                            <button
                                              type="button"
                                              onClick={() => handleOpenSystemResource(item)}
                                              className="text-sm font-bold text-primary hover:underline text-left cursor-pointer"
                                            >
                                              {item.title}
                                            </button>
                                          ) : item.itemType === 'QUIZ' && item.linkedEntityId ? (
                                            <button
                                              type="button"
                                              onClick={() => setActiveQuizId(item.linkedEntityId ?? null)}
                                              className="text-sm font-bold text-primary hover:underline text-left cursor-pointer"
                                            >
                                              {item.title}
                                            </button>
                                          ) : item.itemType === 'ASSIGNMENT' && item.linkedEntityId ? (
                                            <button
                                              type="button"
                                              onClick={() => setActiveAssignmentId(item.linkedEntityId ?? null)}
                                              className="text-sm font-bold text-primary hover:underline text-left cursor-pointer"
                                            >
                                              {item.title}
                                            </button>
                                          ) : (
                                            <span className="text-sm font-bold text-on-surface">{item.title}</span>
                                          )}

                                          <span className={`px-1.5 py-0.5 rounded text-[10px] font-extrabold border ${vis.bg}`}>
                                            {vis.badge}
                                          </span>

                                          {!item.visible && (
                                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-800">
                                              <EyeOff size={11} /> Ẩn với HV
                                            </span>
                                          )}
                                        </div>

                                        {item.content && (
                                          <p className="text-xs text-on-surface-variant whitespace-pre-line leading-relaxed">
                                            {item.content}
                                          </p>
                                        )}

                                        {/* Action links under item */}
                                        <div className="flex flex-wrap items-center gap-3 pt-0.5">
                                          {item.itemType === 'FILE' && item.fileUrl && (
                                            <a
                                              href={item.fileUrl}
                                              target="_blank"
                                              rel="noopener noreferrer"
                                              className="inline-flex items-center gap-1.5 text-xs font-bold text-primary hover:underline"
                                            >
                                              <Download size={13} />
                                              Mở / Tải tệp ({item.fileName || item.fileExt || 'File'})
                                            </a>
                                          )}

                                          {item.itemType === 'SYSTEM_RESOURCE' && (
                                            <button
                                              type="button"
                                              onClick={() => handleOpenSystemResource(item)}
                                              className="inline-flex items-center gap-1 text-xs font-bold text-primary hover:underline cursor-pointer"
                                            >
                                              Mở học ngay →
                                            </button>
                                          )}

                                          {item.itemType === 'QUIZ' && item.linkedEntityId && (
                                            <button
                                              type="button"
                                              onClick={() => setActiveQuizId(item.linkedEntityId ?? null)}
                                              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-violet-600/12 text-violet-800 hover:bg-violet-600/20 text-xs font-bold cursor-pointer"
                                            >
                                              <ClipboardCheck size={13} />
                                              {canManage && !previewAsStudent ? 'Xem đề / Thử làm Quiz →' : 'Làm bài Quiz →'}
                                            </button>
                                          )}

                                          {item.itemType === 'ASSIGNMENT' && item.linkedEntityId && (
                                            <button
                                              type="button"
                                              onClick={() => setActiveAssignmentId(item.linkedEntityId ?? null)}
                                              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-orange-500/15 text-orange-900 hover:bg-orange-500/25 text-xs font-bold cursor-pointer"
                                            >
                                              <FileCheck2 size={13} />
                                              {canManage && !previewAsStudent ? 'Xem & Chấm bài nộp →' : 'Xem đề & Nộp bài →'}
                                            </button>
                                          )}

                                          {(item.itemType === 'LINK' || item.itemType === 'MEET_LINK') && item.externalUrl && (
                                            <span className="text-[11px] text-outline truncate max-w-md">
                                              {item.externalUrl}
                                            </span>
                                          )}
                                        </div>
                                      </div>
                                    </div>

                                    {/* Right side: Mark as done button OR Edit controls */}
                                    <div className="shrink-0 flex items-center gap-1.5">
                                      {effectiveEditMode ? (
                                        <>
                                          <button
                                            type="button"
                                            disabled={itemIdx === 0}
                                            onClick={() => handleMoveItem(section, itemIdx, -1)}
                                            className="p-1.5 rounded-lg hover:bg-surface-container text-on-surface-variant disabled:opacity-30 cursor-pointer"
                                            title="Lên"
                                          >
                                            <ArrowUp size={13} />
                                          </button>
                                          <button
                                            type="button"
                                            disabled={itemIdx === section.items.length - 1}
                                            onClick={() => handleMoveItem(section, itemIdx, 1)}
                                            className="p-1.5 rounded-lg hover:bg-surface-container text-on-surface-variant disabled:opacity-30 cursor-pointer"
                                            title="Xuống"
                                          >
                                            <ArrowDown size={13} />
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => setItemModal({ open: true, sectionId: section.id, editing: item })}
                                            className="p-1.5 rounded-lg hover:bg-surface-container text-on-surface-variant hover:text-primary cursor-pointer"
                                            title="Chỉnh sửa"
                                          >
                                            <Pencil size={13} />
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => handleDeleteItem(item)}
                                            className="p-1.5 rounded-lg hover:bg-error/10 text-on-surface-variant hover:text-error cursor-pointer"
                                            title="Xóa"
                                          >
                                            <Trash2 size={13} />
                                          </button>
                                        </>
                                      ) : (
                                        <button
                                          type="button"
                                          disabled={togglingItemId === item.id}
                                          onClick={() => handleToggleDone(item)}
                                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-bold transition-all cursor-pointer ${
                                            item.completed
                                              ? 'bg-emerald-600 text-white border-emerald-600 shadow-2xs'
                                              : 'bg-surface-container-lowest border-outline-variant text-on-surface-variant hover:border-primary hover:text-primary'
                                          }`}
                                        >
                                          {item.completed && <Check size={13} />}
                                          {item.completed ? 'Done' : 'Mark as done'}
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              );
                            })
                          )}

                          {effectiveEditMode && (
                            <button
                              type="button"
                              onClick={() => setItemModal({ open: true, sectionId: section.id, editing: null })}
                              className="w-full py-2.5 rounded-xl border border-dashed border-primary/50 text-primary hover:bg-primary/5 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                            >
                              <Plus size={14} />
                              Thêm học liệu / hoạt động vào "{section.title}"
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* RIGHT STICKY RAIL: Live Calendar + Progress + Teacher/JoinCode Card */}
            <aside className="lg:col-span-4 space-y-4 lg:sticky lg:top-6">
              <MiniCalendarWidget
                classroomId={courseId}
                canManage={canManage && !previewAsStudent}
                title="Lịch khóa học"
                refreshSignal={scheduleRefresh}
                onScheduleChanged={() => setScheduleRefresh((n) => n + 1)}
              />

              {/* Progress Card */}
              <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant/50 shadow-xs p-4 space-y-3">
                <div className="flex items-center justify-between text-xs font-bold text-on-surface">
                  <span>Tiến độ hoàn thành</span>
                  <span className="text-primary">{course.progressPercent}%</span>
                </div>
                <div className="w-full h-2 rounded-full bg-surface-container-high overflow-hidden">
                  <div
                    className="h-full bg-secondary rounded-full transition-all duration-300"
                    style={{ width: `${course.progressPercent}%` }}
                  />
                </div>
                <p className="text-xs text-on-surface-variant">
                  Đã đánh dấu xong <strong>{course.completedItems}/{course.totalItems}</strong> học liệu.
                </p>
              </div>

              {/* Instructor & Class Access Info */}
              <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant/50 shadow-xs p-4 space-y-3">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-on-surface-variant">
                  Thông tin lớp học
                </h3>
                <div className="space-y-1.5 text-xs text-on-surface-variant">
                  <div className="flex justify-between gap-2">
                    <span>Giảng viên:</span>
                    <strong className="text-on-surface">{course.teacherName}</strong>
                  </div>
                  {course.teacherEmail && (
                    <div className="flex justify-between gap-2">
                      <span>Email:</span>
                      <span className="font-mono text-[11px] truncate">{course.teacherEmail}</span>
                    </div>
                  )}
                  <div className="flex justify-between gap-2">
                    <span>Sĩ số:</span>
                    <strong className="text-on-surface">
                      {course.studentCount}/{course.maxStudents} học viên
                    </strong>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span>Học phí:</span>
                    <strong className={(course.priceVnd || 0) > 0 ? 'text-amber-700' : 'text-emerald-700'}>
                      {formatCoursePrice(course.priceVnd)}
                    </strong>
                  </div>
                </div>

                {course.joinCode && (
                  <div className="p-2.5 rounded-xl bg-surface-container-low border border-outline-variant/40 flex items-center justify-between gap-2">
                    <div>
                      <div className="text-[10px] uppercase font-bold text-outline">Mã tham gia lớp</div>
                      <div className="text-xs font-mono font-extrabold text-primary">{course.joinCode}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(course.joinCode!);
                        setCopiedCode(true);
                        window.setTimeout(() => setCopiedCode(false), 1800);
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-surface-container-lowest border border-outline-variant text-xs font-bold text-on-surface hover:text-primary cursor-pointer inline-flex items-center gap-1"
                    >
                      {copiedCode ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
                      {copiedCode ? 'Đã chép' : 'Chép'}
                    </button>
                  </div>
                )}

                {course.defaultMeetUrl && (
                  <a
                    href={course.defaultMeetUrl}
                    target={course.defaultMeetUrl.startsWith('#/') ? undefined : '_blank'}
                    rel="noopener noreferrer"
                    className="w-full py-2.5 rounded-xl bg-primary text-on-primary text-xs font-bold flex items-center justify-center gap-2 hover:opacity-95"
                  >
                    <Video size={15} />
                    Vào phòng học trực tuyến
                  </a>
                )}

                {canManage && !previewAsStudent && (
                  <button
                    type="button"
                    disabled={openingMeet}
                    onClick={handleCreateClassMeet}
                    className="w-full py-2 rounded-xl border border-primary/40 bg-primary/8 text-primary hover:bg-primary/15 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {openingMeet ? <Loader2 size={14} className="animate-spin" /> : <Video size={14} />}
                    {course.defaultMeetUrl ? 'Tạo phòng Meet mới cho lớp' : 'Mở phòng học Online'}
                  </button>
                )}
              </div>
            </aside>
          </div>
        )}

        {activeTab === 'grades' && (
          <CourseGradesTab
            courseId={courseId}
            previewAsStudent={previewAsStudent}
            onOpenQuiz={(id) => setActiveQuizId(id)}
            onOpenAssignment={(id) => setActiveAssignmentId(id)}
          />
        )}

        {activeTab === 'schedule' && (
          <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant/50 shadow-xs p-5 md:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-outline-variant/40">
              <div>
                <h2 className="text-base font-extrabold text-on-surface flex items-center gap-2">
                  <CalendarIcon size={18} className="text-primary" />
                  Lịch học của lớp ({courseEvents.length} buổi)
                </h2>
                <p className="text-xs text-on-surface-variant mt-0.5">
                  Tất cả buổi học sẽ tự động hiện chấm đỏ trên hộp Lịch ở Social Dashboard của học viên.
                </p>
              </div>
              {canManage && !previewAsStudent && (
                <button
                  type="button"
                  onClick={() => setScheduleEditor({ open: true, editing: null })}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-on-primary text-xs font-bold cursor-pointer hover:opacity-95"
                >
                  <Plus size={14} /> Tạo lịch học mới
                </button>
              )}
            </div>

            {loadingSchedules ? (
              <div className="py-12 flex justify-center">
                <Loader2 size={22} className="animate-spin text-primary" />
              </div>
            ) : courseEvents.length === 0 ? (
              <div className="py-10 text-center space-y-2">
                <p className="text-sm font-semibold text-on-surface-variant">Chưa có buổi học nào được lên lịch.</p>
                {canManage && !previewAsStudent && (
                  <button
                    type="button"
                    onClick={() => setScheduleEditor({ open: true, editing: null })}
                    className="px-4 py-2 rounded-xl bg-primary text-on-primary text-xs font-bold cursor-pointer"
                  >
                    + Tạo buổi học đầu tiên
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                {courseEvents.map((ev) => {
                  const isDeadline = ev.eventType === 'ASSIGNMENT_DUE' || ev.eventType === 'QUIZ_DUE';
                  const d = new Date(ev.startTime);
                  const dateLabel = d.toLocaleDateString('vi-VN', {
                    weekday: 'long',
                    day: '2-digit',
                    month: '2-digit',
                    year: 'numeric',
                  });
                  return (
                    <div
                      key={`${ev.eventType}-${ev.id}`}
                      className="p-4 rounded-xl border border-outline-variant/50 bg-surface flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-extrabold text-primary capitalize">{dateLabel}</span>
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-bold ${
                            isDeadline ? 'bg-amber-500/15 text-amber-800' : 'bg-primary/10 text-primary'
                          }`}>
                            <Clock size={12} />{' '}
                            {isDeadline
                              ? `Hạn chót ${d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', hour12: false })}`
                              : formatEventTimeRange(ev.startTime, ev.endTime)}
                          </span>
                          {ev.eventType === 'ASSIGNMENT_DUE' && (
                            <span className="px-2 py-0.5 rounded bg-orange-500/15 text-orange-800 font-bold text-[10px]">
                              HẠN BÀI TẬP
                            </span>
                          )}
                          {ev.eventType === 'QUIZ_DUE' && (
                            <span className="px-2 py-0.5 rounded bg-violet-500/15 text-violet-800 font-bold text-[10px]">
                              HẠN QUIZ
                            </span>
                          )}
                          {ev.status === 'CANCELLED' && (
                            <span className="px-2 py-0.5 rounded bg-error/15 text-error font-bold text-[10px]">
                              ĐÃ HỦY
                            </span>
                          )}
                        </div>
                        <h4 className="text-sm font-bold text-on-surface">{ev.title}</h4>
                        {ev.description && (
                          <p className="text-xs text-on-surface-variant">{ev.description}</p>
                        )}
                        <div className="text-xs text-on-surface-variant">
                          GV: <strong className="text-on-surface">{ev.teacherName}</strong>
                          {ev.location ? ` • ${ev.location}` : ''}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {isDeadline ? (
                          <button
                            type="button"
                            onClick={() => {
                              if (ev.eventType === 'QUIZ_DUE') setActiveQuizId(ev.id);
                              else setActiveAssignmentId(ev.id);
                            }}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-600 text-white text-xs font-bold cursor-pointer hover:opacity-95"
                          >
                            {ev.eventType === 'QUIZ_DUE' ? 'Mở Quiz →' : 'Mở Bài tập →'}
                          </button>
                        ) : ev.meetingRoomCode ? (
                          <button
                            type="button"
                            onClick={() => {
                              window.location.hash = `#/meet/${ev.meetingRoomCode}`;
                            }}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-primary text-on-primary text-xs font-bold cursor-pointer"
                          >
                            <Video size={14} /> Vào phòng Online
                          </button>
                        ) : ev.meetingUrl ? (
                          <a
                            href={ev.meetingUrl}
                            target={ev.meetingUrl.startsWith('#/') ? undefined : '_blank'}
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-primary text-on-primary text-xs font-bold"
                          >
                            <ExternalLink size={14} /> Mở link phòng học
                          </a>
                        ) : (
                          <span className="text-xs italic text-outline px-2">Chưa gắn link</span>
                        )}

                        {canManage && !previewAsStudent && !isDeadline && (
                          <>
                            <button
                              type="button"
                              onClick={() => setScheduleEditor({ open: true, editing: ev })}
                              className="p-2 rounded-lg border border-outline-variant/60 hover:text-primary cursor-pointer"
                              title="Chỉnh sửa buổi học"
                            >
                              <Pencil size={14} />
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                const delSeries = ev.recurrenceGroupId
                                  ? window.confirm('Buổi này nằm trong chuỗi lịch lặp.\nBấm OK xóa CẢ CHUỖI, hoặc Hủy để chỉ xóa buổi này?')
                                  : false;
                                if (!ev.recurrenceGroupId && !window.confirm(`Xóa buổi "${ev.title}"?`)) return;
                                try {
                                  await calendarApi.deleteSchedule(ev.id, delSeries);
                                  setScheduleRefresh((n) => n + 1);
                                  showToast('success', 'Đã xóa buổi học');
                                } catch (err: any) {
                                  showToast('error', err?.message || 'Không thể xóa buổi học');
                                }
                              }}
                              className="p-2 rounded-lg border border-outline-variant/60 hover:text-error cursor-pointer"
                              title="Xóa buổi học"
                            >
                              <Trash2 size={14} />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {activeTab === 'participants' && canManage && !previewAsStudent && (
          <div className="space-y-5">
            <CourseAnalyticsPanel classroomId={courseId} />

            <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant/50 shadow-xs p-5 md:p-6 space-y-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-outline-variant/40">
              <div>
                <h2 className="text-base font-extrabold text-on-surface flex items-center gap-2">
                  <Users size={18} className="text-primary" />
                  Danh sách Học viên ({participants.length}/{course.maxStudents})
                </h2>
                <p className="text-xs text-on-surface-variant mt-0.5">
                  Chia sẻ mã lớp <code className="font-mono font-bold text-primary">{course.joinCode}</code> hoặc thêm trực tiếp bằng email.
                </p>
              </div>

              <form onSubmit={handleAddParticipant} className="flex items-center gap-2">
                <input
                  type="email"
                  required
                  value={addEmail}
                  onChange={(e) => setAddEmail(e.target.value)}
                  placeholder="Nhập email học viên..."
                  className="px-3 py-2 rounded-xl border border-outline-variant bg-surface text-xs w-60 text-on-surface focus:outline-none focus:border-primary"
                />
                <button
                  type="submit"
                  disabled={addingStudent}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-on-primary text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  <UserPlus size={14} />
                  {addingStudent ? 'Đang thêm...' : 'Thêm vào lớp'}
                </button>
              </form>
            </div>

            {participants.length === 0 ? (
              <p className="text-xs text-outline text-center py-8">Chưa có học viên nào đăng ký lớp này.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-outline-variant/40 text-on-surface-variant uppercase text-[11px]">
                      <th className="py-2.5 pr-4">Học viên</th>
                      <th className="py-2.5 pr-4">Cấp độ</th>
                      <th className="py-2.5 pr-4">Tiến độ học liệu</th>
                      <th className="py-2.5 text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline-variant/30">
                    {participants.map((p) => (
                      <tr key={p.studentId} className="hover:bg-surface-container-low/50">
                        <td className="py-3 pr-4">
                          <div className="font-bold text-on-surface">{p.fullName}</div>
                          <div className="text-[11px] text-on-surface-variant">{p.email}</div>
                        </td>
                        <td className="py-3 pr-4">
                          <span className="px-2 py-0.5 rounded bg-surface-container-high font-bold">
                            {p.jlptLevel || 'STARTER'}
                          </span>
                        </td>
                        <td className="py-3 pr-4">
                          <div className="flex items-center gap-2 max-w-[200px]">
                            <div className="flex-1 h-1.5 rounded-full bg-surface-container-high overflow-hidden">
                              <div
                                className="h-full bg-secondary rounded-full"
                                style={{ width: `${p.progressPercent}%` }}
                              />
                            </div>
                            <span className="font-semibold text-on-surface-variant">
                              {p.completedItems}/{p.totalItems} ({p.progressPercent}%)
                            </span>
                          </div>
                        </td>
                        <td className="py-3 text-right">
                          <button
                            type="button"
                            onClick={() => handleRemoveParticipant(p.studentId, p.fullName)}
                            className="px-2.5 py-1 rounded-lg text-error hover:bg-error/10 font-bold cursor-pointer"
                          >
                            Xóa khỏi lớp
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
          </div>
        )}
      </div>

      {/* Modal: Create/Edit Section */}
      {sectionModal.open &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => !savingSection && setSectionModal({ open: false })}
          >
            <form
              onSubmit={handleSaveSection}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl bg-surface-container-lowest border border-outline-variant/60 shadow-2xl p-6 space-y-4"
            >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-on-surface">
                {sectionModal.editing ? 'Chỉnh sửa chương/phần' : 'Thêm chương/phần mới'}
              </h3>
              <button type="button" onClick={() => setSectionModal({ open: false })} className="text-outline cursor-pointer">
                <X size={18} />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-on-surface mb-1">Tên chương / tuần học *</label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={sectionTitle}
                  onChange={(e) => setSectionTitle(e.target.value)}
                  placeholder="VD: Tuần 1 — Ngữ pháp ～わけにはいかない"
                  className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-sm text-on-surface"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-on-surface mb-1">Mô tả ngắn (tùy chọn)</label>
                <textarea
                  rows={2}
                  value={sectionSummary}
                  onChange={(e) => setSectionSummary(e.target.value)}
                  placeholder="Mục tiêu cần đạt của chương này..."
                  className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-sm text-on-surface"
                />
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-on-surface cursor-pointer">
                <input
                  type="checkbox"
                  checked={sectionVisible}
                  onChange={(e) => setSectionVisible(e.target.checked)}
                  className="accent-primary"
                />
                Hiển thị chương này cho học viên
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSectionModal({ open: false })}
                className="px-4 py-2 rounded-xl border border-outline-variant text-xs font-semibold text-on-surface-variant cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={savingSection}
                className="px-4 py-2 rounded-xl bg-primary text-on-primary text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {savingSection ? 'Đang lưu...' : 'Lưu chương'}
              </button>
            </div>
          </form>
        </div>,
        document.body
      )}

      {/* Modal: Create/Edit Course Item */}
      {itemModal?.open && (
        <CourseItemEditorModal
          classroomId={courseId}
          sectionId={itemModal.sectionId}
          editingItem={itemModal.editing}
          onClose={() => setItemModal(null)}
          onSaved={() => {
            showToast('success', itemModal.editing ? 'Đã cập nhật học liệu' : 'Đã thêm học liệu mới');
            loadDetail();
            setScheduleRefresh((n) => n + 1);
          }}
        />
      )}

      {/* Modal: Edit Course Settings */}
      {showSettingsModal && settingsForm &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => !savingSettings && setShowSettingsModal(false)}
          >
            <form
              onSubmit={handleSaveCourseSettings}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg max-h-[90vh] flex flex-col rounded-2xl bg-surface-container-lowest border border-outline-variant/60 shadow-2xl overflow-hidden"
            >
              <div className="px-6 py-4 border-b border-outline-variant/40 flex items-center justify-between shrink-0">
                <h3 className="text-base font-extrabold text-on-surface">Cài đặt khóa học</h3>
                <button type="button" onClick={() => setShowSettingsModal(false)} className="text-outline cursor-pointer">
                  <X size={18} />
                </button>
              </div>
              <div className="p-6 space-y-3 overflow-y-auto flex-1">
              <div>
                <label className="block text-xs font-bold text-on-surface mb-1">Tên khóa học *</label>
                <input
                  type="text"
                  required
                  value={settingsForm.name}
                  onChange={(e) => setSettingsForm({ ...settingsForm, name: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-sm text-on-surface"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-on-surface mb-1">Học kỳ</label>
                  <input
                    type="text"
                    value={settingsForm.semester || ''}
                    onChange={(e) => setSettingsForm({ ...settingsForm, semester: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-sm text-on-surface"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-on-surface mb-1">Mã lớp</label>
                  <input
                    type="text"
                    value={settingsForm.courseCode || ''}
                    onChange={(e) => setSettingsForm({ ...settingsForm, courseCode: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-sm text-on-surface"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-on-surface mb-1">Chế độ đăng ký</label>
                  <select
                    value={settingsForm.enrollmentMode}
                    onChange={(e) => setSettingsForm({ ...settingsForm, enrollmentMode: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-xs text-on-surface"
                  >
                    <option value="PUBLIC">Mở tự đăng ký</option>
                    <option value="CODE_ONLY">Chỉ qua mã lớp</option>
                    <option value="CLOSED">Đóng đăng ký</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-on-surface mb-1">Trạng thái</label>
                  <select
                    value={settingsForm.status}
                    onChange={(e) => setSettingsForm({ ...settingsForm, status: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-xs text-on-surface"
                  >
                    <option value="PUBLISHED">Công bố</option>
                    <option value="DRAFT">Bản nháp</option>
                    <option value="ARCHIVED">Lưu trữ</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-on-surface mb-1">Sĩ số tối đa</label>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={settingsForm.maxStudents ?? 50}
                    onChange={(e) => setSettingsForm({ ...settingsForm, maxStudents: Number(e.target.value) || 50 })}
                    className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-xs text-on-surface"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-on-surface mb-1">Màu chủ đề</label>
                <div className="flex flex-wrap gap-1.5">
                  {Object.entries(COVER_THEMES).map(([key, t]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setSettingsForm({ ...settingsForm, coverTheme: key })}
                      className={`h-7 px-2.5 rounded-lg bg-gradient-to-r ${t.gradient} text-white text-[11px] font-bold cursor-pointer ${
                        settingsForm.coverTheme === key ? 'ring-2 ring-offset-2 ring-primary' : 'opacity-70'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-amber-500/8 border border-amber-500/25 space-y-1.5">
                <label className="block text-xs font-bold text-on-surface">
                  Học phí khóa học (VNĐ — 0 nếu miễn phí)
                </label>
                <input
                  type="number"
                  min={0}
                  max={50000000}
                  step={10000}
                  value={settingsForm.priceVnd ?? 0}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, priceVnd: Math.max(0, Number(e.target.value) || 0) })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-sm font-bold text-on-surface"
                />
                {(settingsForm.priceVnd || 0) > 0 && (
                  <div className="text-[11px] text-on-surface-variant flex justify-between">
                    <span>
                      Hệ thống (15%):{' '}
                      <strong className="text-rose-700">
                        {Math.round((settingsForm.priceVnd || 0) * 0.15).toLocaleString('vi-VN')}đ
                      </strong>
                    </span>
                    <span>
                      GV nhận (85%):{' '}
                      <strong className="text-emerald-700">
                        {((settingsForm.priceVnd || 0) - Math.round((settingsForm.priceVnd || 0) * 0.15)).toLocaleString('vi-VN')}đ
                      </strong>
                    </span>
                  </div>
                )}
              </div>
              <div>
                <label className="block text-xs font-bold text-on-surface mb-1">Link phòng học mặc định</label>
                <input
                  type="text"
                  value={settingsForm.defaultMeetUrl || ''}
                  onChange={(e) => setSettingsForm({ ...settingsForm, defaultMeetUrl: e.target.value })}
                  placeholder="https://... hoặc #/meet/..."
                  className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-sm text-on-surface"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-on-surface mb-1">Mô tả</label>
                <textarea
                  rows={3}
                  value={settingsForm.description || ''}
                  onChange={(e) => setSettingsForm({ ...settingsForm, description: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-sm text-on-surface"
                />
              </div>
            </div>
            <div className="px-6 py-4 flex justify-end gap-2 border-t border-outline-variant/40 bg-surface-container-low/40 shrink-0">
              <button
                type="button"
                onClick={() => setShowSettingsModal(false)}
                className="px-4 py-2 rounded-xl border border-outline-variant text-xs font-semibold text-on-surface-variant cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={savingSettings}
                className="px-5 py-2 rounded-xl bg-primary text-on-primary text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {savingSettings ? 'Đang lưu...' : 'Lưu cài đặt'}
              </button>
            </div>
          </form>
        </div>,
        document.body
      )}

      {scheduleEditor.open && (
        <ScheduleEditorModal
          defaultClassroomId={courseId}
          editingEvent={scheduleEditor.editing}
          onClose={() => setScheduleEditor({ open: false })}
          onSaved={() => {
            setScheduleRefresh((n) => n + 1);
            showToast('success', scheduleEditor.editing ? 'Đã cập nhật buổi học' : 'Đã tạo lịch học thành công');
          }}
        />
      )}

      {activeQuizId !== null && (
        <CourseQuizPlayerModal
          quizId={activeQuizId}
          previewAsStudent={previewAsStudent}
          onClose={() => setActiveQuizId(null)}
          onCompleted={() => {
            loadDetail();
            showToast('success', 'Đã nộp bài Quiz và tự động đánh dấu hoàn thành!');
          }}
        />
      )}

      {activeAssignmentId !== null && (
        <CourseAssignmentModal
          assignmentId={activeAssignmentId}
          previewAsStudent={previewAsStudent}
          onClose={() => setActiveAssignmentId(null)}
          onUpdated={() => {
            loadDetail();
          }}
        />
      )}
    </div>
  );
}
