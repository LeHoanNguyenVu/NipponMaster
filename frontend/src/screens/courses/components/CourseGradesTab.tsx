import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileCheck2,
  GraduationCap,
  Loader2,
  Search,
  Users,
} from 'lucide-react';
import { assessmentApi, type CourseGradesDto } from '../../../api/assessmentApi';

interface CourseGradesTabProps {
  courseId: number;
  previewAsStudent?: boolean;
  onOpenQuiz: (quizId: number) => void;
  onOpenAssignment: (assignmentId: number) => void;
}

function statusBadge(status: string) {
  switch (status) {
    case 'PASSED':
    case 'GRADED':
      return { label: status === 'PASSED' ? 'Đạt' : 'Đã chấm', cls: 'bg-emerald-500/15 text-emerald-700' };
    case 'FAILED':
      return { label: 'Chưa đạt', cls: 'bg-rose-500/15 text-rose-700' };
    case 'SUBMITTED':
      return { label: 'Chờ chấm', cls: 'bg-sky-500/15 text-sky-700' };
    case 'LATE':
      return { label: 'Nộp muộn', cls: 'bg-amber-500/15 text-amber-800' };
    default:
      return { label: 'Chưa nộp', cls: 'bg-surface-container-high text-outline' };
  }
}

export default function CourseGradesTab({
  courseId,
  previewAsStudent,
  onOpenQuiz,
  onOpenAssignment,
}: CourseGradesTabProps) {
  const [grades, setGrades] = useState<CourseGradesDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [exporting, setExporting] = useState(false);

  const loadGrades = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await assessmentApi.getCourseGrades(courseId);
      setGrades(data);
    } catch (err: any) {
      setError(err?.message || 'Không thể tải bảng điểm khóa học');
    } finally {
      setLoading(false);
    }
  }, [courseId]);

  useEffect(() => {
    loadGrades();
  }, [loadGrades]);

  const filteredRows = useMemo(() => {
    if (!grades) return [];
    const q = search.trim().toLowerCase();
    if (!q) return grades.rows;
    return grades.rows.filter(
      (r) =>
        r.studentName.toLowerCase().includes(q) ||
        (r.studentEmail || '').toLowerCase().includes(q)
    );
  }, [grades, search]);

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      await assessmentApi.downloadGradesCsv(courseId);
    } finally {
      setExporting(false);
    }
  };

  if (loading) {
    return (
      <div className="py-16 flex justify-center">
        <Loader2 size={24} className="animate-spin text-primary" />
      </div>
    );
  }

  if (error || !grades) {
    return (
      <div className="p-8 rounded-2xl bg-surface-container-lowest border border-outline-variant/50 text-center space-y-3">
        <p className="text-sm font-semibold text-error">{error || 'Không có dữ liệu bảng điểm'}</p>
        <button
          type="button"
          onClick={loadGrades}
          className="px-4 py-2 rounded-xl bg-primary text-on-primary text-xs font-bold cursor-pointer"
        >
          Thử lại
        </button>
      </div>
    );
  }

  const showTeacherMatrix = grades.isTeacherView && !previewAsStudent;

  // --- STUDENT MOODLE-STYLE GRADES TABLE ---
  if (!showTeacherMatrix) {
    return (
      <div className="space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="p-4 rounded-2xl bg-surface-container-lowest border border-outline-variant/50">
            <div className="text-xs font-bold text-on-surface-variant flex items-center gap-1.5">
              <Award size={15} className="text-primary" /> Điểm trung bình
            </div>
            <div className="text-2xl font-extrabold text-on-surface mt-1">
              {grades.myAveragePercent !== null ? `${grades.myAveragePercent}%` : '—'}
            </div>
          </div>
          <div className="p-4 rounded-2xl bg-surface-container-lowest border border-outline-variant/50">
            <div className="text-xs font-bold text-on-surface-variant flex items-center gap-1.5">
              <CheckCircle2 size={15} className="text-emerald-600" /> Tiến độ học liệu
            </div>
            <div className="text-2xl font-extrabold text-on-surface mt-1">{grades.myCompletionPercent}%</div>
          </div>
          <div className="p-4 rounded-2xl bg-surface-container-lowest border border-outline-variant/50">
            <div className="text-xs font-bold text-on-surface-variant flex items-center gap-1.5">
              <Users size={15} className="text-sky-600" /> Chuyên cần phòng Online
            </div>
            <div className="text-2xl font-extrabold text-on-surface mt-1">{grades.myAttendedSessions} buổi</div>
          </div>
        </div>

        <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant/50 overflow-hidden shadow-xs">
          <div className="px-5 py-4 border-b border-outline-variant/40 flex items-center justify-between">
            <h2 className="text-base font-extrabold text-on-surface flex items-center gap-2">
              <GraduationCap size={18} className="text-primary" />
              Bảng điểm cá nhân ({grades.myItems.length} đầu điểm)
            </h2>
          </div>

          {grades.myItems.length === 0 ? (
            <div className="p-10 text-center text-xs text-on-surface-variant">
              Khóa học này chưa có bài Quiz hay Bài tập chấm điểm nào.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-surface-container-low text-on-surface-variant border-b border-outline-variant/40">
                    <th className="py-3 px-4 font-bold">Mục đánh giá</th>
                    <th className="py-3 px-3 font-bold">Loại</th>
                    <th className="py-3 px-3 font-bold">Trạng thái</th>
                    <th className="py-3 px-3 font-bold text-right">Điểm số</th>
                    <th className="py-3 px-3 font-bold text-right">Tỷ lệ</th>
                    <th className="py-3 px-4 font-bold">Nhận xét của Giảng viên</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/30">
                  {grades.myItems.map((item) => {
                    const badge = statusBadge(item.status);
                    return (
                      <tr key={item.key} className="hover:bg-surface-container-low/40">
                        <td className="py-3 px-4">
                          <button
                            type="button"
                            onClick={() =>
                              item.kind === 'QUIZ' ? onOpenQuiz(item.entityId) : onOpenAssignment(item.entityId)
                            }
                            className="font-bold text-primary hover:underline text-left cursor-pointer"
                          >
                            {item.title}
                          </button>
                          {item.dueAt && (
                            <div className="text-[11px] text-outline mt-0.5">
                              Hạn: {new Date(item.dueAt).toLocaleString('vi-VN')}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-surface-container-high font-bold text-[10px]">
                            {item.kind === 'QUIZ' ? <ClipboardCheck size={11} /> : <FileCheck2 size={11} />}
                            {item.kind === 'QUIZ' ? 'Quiz' : 'Bài tập'}
                          </span>
                        </td>
                        <td className="py-3 px-3">
                          <span className={`px-2 py-0.5 rounded-full font-bold text-[10px] ${badge.cls}`}>
                            {badge.label}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right font-extrabold text-on-surface">
                          {item.score !== null ? `${item.score} / ${item.maxScore}` : `— / ${item.maxScore}`}
                        </td>
                        <td className="py-3 px-3 text-right font-bold text-primary">
                          {item.percent !== null ? `${item.percent}%` : '—'}
                        </td>
                        <td className="py-3 px-4 text-on-surface-variant max-w-xs">
                          {item.teacherFeedback || <span className="italic text-outline">—</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  }

  // --- TEACHER CLASS GRADEBOOK MATRIX ---
  return (
    <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant/50 shadow-xs overflow-hidden">
      <div className="p-5 border-b border-outline-variant/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-extrabold text-on-surface flex items-center gap-2">
            <GraduationCap size={18} className="text-primary" />
            Bảng điểm tổng hợp lớp ({grades.rows.length} học viên • {grades.columns.length} đầu điểm)
          </h2>
          <p className="text-xs text-on-surface-variant mt-0.5">
            Tự động tổng hợp điểm cao nhất các bài Quiz, điểm chấm Bài tập, tiến độ hoàn thành và chuyên cần Meet.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-outline" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm học viên..."
              className="pl-8 pr-3 py-1.5 rounded-xl border border-outline-variant bg-surface text-xs text-on-surface"
            />
          </div>
          <button
            type="button"
            disabled={exporting}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-primary text-on-primary text-xs font-bold cursor-pointer hover:opacity-95 disabled:opacity-50"
          >
            {exporting ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
            Xuất CSV
          </button>
        </div>
      </div>

      {filteredRows.length === 0 ? (
        <div className="p-10 text-center text-xs text-on-surface-variant">
          Chưa có học viên nào trong bảng điểm.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-surface-container-low text-on-surface-variant border-b border-outline-variant/40">
                <th className="py-3 px-4 font-bold sticky left-0 bg-surface-container-low z-10 min-w-[180px]">
                  Học viên
                </th>
                <th className="py-3 px-3 font-bold text-center">Tiến độ</th>
                <th className="py-3 px-3 font-bold text-center">Chuyên cần</th>
                {grades.columns.map((col) => (
                  <th key={col.key} className="py-3 px-3 font-bold text-center min-w-[120px]">
                    <button
                      type="button"
                      onClick={() =>
                        col.kind === 'QUIZ' ? onOpenQuiz(col.entityId) : onOpenAssignment(col.entityId)
                      }
                      className="text-primary hover:underline cursor-pointer line-clamp-1"
                      title={col.title}
                    >
                      {col.title}
                    </button>
                    <div className="text-[10px] font-normal text-outline">/{col.maxScore}đ</div>
                  </th>
                ))}
                <th className="py-3 px-4 font-bold text-right">TB (%)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant/30">
              {filteredRows.map((row) => (
                <tr key={row.studentId} className="hover:bg-surface-container-low/40">
                  <td className="py-3 px-4 sticky left-0 bg-surface-container-lowest z-10">
                    <div className="font-bold text-on-surface">{row.studentName}</div>
                    <div className="text-[11px] text-outline">{row.studentEmail}</div>
                  </td>
                  <td className="py-3 px-3 text-center">
                    <span className="font-bold text-on-surface">{row.completionPercent}%</span>
                  </td>
                  <td className="py-3 px-3 text-center text-on-surface-variant">
                    {row.attendedSessions} buổi
                  </td>
                  {grades.columns.map((col) => {
                    const sc = row.scores[col.key];
                    const st = row.statuses[col.key] || 'NOT_SUBMITTED';
                    const badge = statusBadge(st);
                    return (
                      <td key={col.key} className="py-3 px-3 text-center">
                        {sc !== null && sc !== undefined ? (
                          <span className="font-extrabold text-on-surface">{sc}</span>
                        ) : (
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${badge.cls}`}>
                            {badge.label}
                          </span>
                        )}
                      </td>
                    );
                  })}
                  <td className="py-3 px-4 text-right font-extrabold text-primary">
                    {row.averagePercent !== null ? `${row.averagePercent}%` : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
