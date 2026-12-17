import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  Download,
  Filter,
  Loader2,
  Send,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import {
  courseAnalyticsApi,
  type CourseAnalyticsData,
  type StudentAnalyticsRow,
} from '../../../api/courseAnalyticsApi';

interface CourseAnalyticsPanelProps {
  classroomId: number;
}

export default function CourseAnalyticsPanel({ classroomId }: CourseAnalyticsPanelProps) {
  const [data, setData] = useState<CourseAnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [onlyAtRisk, setOnlyAtRisk] = useState(false);
  const [exporting, setExporting] = useState(false);

  // Remind dialog state
  const [remindTarget, setRemindTarget] = useState<StudentAnalyticsRow | null>(null);
  const [remindMessage, setRemindMessage] = useState('');
  const [sendingRemind, setSendingRemind] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const showToast = (type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    window.setTimeout(() => setToast(null), 4000);
  };

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await courseAnalyticsApi.getCourseAnalytics(classroomId);
      setData(res);
    } catch (err: any) {
      setError(err?.message || 'Không thể tải báo cáo chuyên cần & At-Risk Radar');
    } finally {
      setLoading(false);
    }
  }, [classroomId]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  const rows = useMemo(() => {
    if (!data) return [];
    return onlyAtRisk ? data.students.filter((s) => s.atRisk) : data.students;
  }, [data, onlyAtRisk]);

  const handleSendRemind = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!remindTarget) return;
    setSendingRemind(true);
    try {
      await courseAnalyticsApi.remindStudent(classroomId, remindTarget.studentId, remindMessage.trim());
      showToast('success', `Đã gửi lời nhắc học tập tới ${remindTarget.studentName}`);
      setRemindTarget(null);
      setRemindMessage('');
    } catch (err: any) {
      showToast('error', err?.message || 'Không thể gửi nhắc nhở (có thể đã chạm giới hạn 3 lần/ngày)');
    } finally {
      setSendingRemind(false);
    }
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      await courseAnalyticsApi.downloadAnalyticsCsv(classroomId);
    } finally {
      setExporting(false);
    }
  };

  if (loading) {
    return (
      <div className="p-6 rounded-2xl bg-surface-container-lowest border border-outline-variant/50 flex justify-center">
        <Loader2 size={22} className="animate-spin text-primary" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="p-5 rounded-2xl bg-surface-container-lowest border border-outline-variant/50 text-xs text-error font-semibold">
        {error || 'Chưa có dữ liệu phân tích lớp học.'}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {toast && (
        <div
          className={`px-4 py-2.5 rounded-xl text-xs font-bold border ${
            toast.type === 'success'
              ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-800'
              : 'bg-error/12 border-error/30 text-error'
          }`}
        >
          {toast.text}
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-4 rounded-2xl bg-surface-container-lowest border border-outline-variant/50">
          <div className="text-[11px] font-bold text-on-surface-variant flex items-center gap-1.5">
            <Users size={14} className="text-primary" /> Sĩ số lớp
          </div>
          <div className="text-2xl font-extrabold text-on-surface mt-1">{data.totalStudents}</div>
        </div>
        <div className="p-4 rounded-2xl bg-surface-container-lowest border border-outline-variant/50">
          <div className="text-[11px] font-bold text-on-surface-variant flex items-center gap-1.5">
            <TrendingUp size={14} className="text-emerald-600" /> Tiến độ TB
          </div>
          <div className="text-2xl font-extrabold text-on-surface mt-1">{data.averageCompletionPercent}%</div>
        </div>
        <div className="p-4 rounded-2xl bg-surface-container-lowest border border-outline-variant/50">
          <div className="text-[11px] font-bold text-on-surface-variant flex items-center gap-1.5">
            <CheckCircle2 size={14} className="text-sky-600" /> Chuyên cần TB
          </div>
          <div className="text-2xl font-extrabold text-on-surface mt-1">
            {data.averageAttendancePercent}%
            <span className="text-[11px] font-normal text-outline ml-1">({data.totalSessions} buổi)</span>
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-surface-container-lowest border border-rose-500/30">
          <div className="text-[11px] font-bold text-rose-700 flex items-center gap-1.5">
            <AlertTriangle size={14} /> Cần hỗ trợ (At-Risk)
          </div>
          <div className="text-2xl font-extrabold text-rose-600 mt-1">{data.atRiskCount}</div>
        </div>
      </div>

      {/* At-Risk Radar Table */}
      <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant/50 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-outline-variant/40 flex flex-wrap items-center justify-between gap-2.5">
          <div>
            <h3 className="text-sm font-extrabold text-on-surface flex items-center gap-1.5">
              <AlertTriangle size={16} className="text-rose-600" />
              At-Risk Radar & Báo cáo Chuyên cần
            </h3>
            <p className="text-[11px] text-on-surface-variant">
              Tự động gắn cờ học viên có tiến độ &lt; 40%, vắng ≥ 2 buổi hoặc điểm TB &lt; 50%.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setOnlyAtRisk((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer border ${
                onlyAtRisk
                  ? 'bg-rose-600 text-white border-rose-600'
                  : 'bg-surface border-outline-variant text-on-surface-variant hover:border-rose-400'
              }`}
            >
              <Filter size={13} />
              Chỉ xem học viên cần hỗ trợ ({data.atRiskCount})
            </button>
            <button
              type="button"
              disabled={exporting}
              onClick={handleExport}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-primary text-on-primary text-xs font-bold cursor-pointer hover:opacity-95 disabled:opacity-50"
            >
              {exporting ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
              Xuất CSV
            </button>
          </div>
        </div>

        {rows.length === 0 ? (
          <div className="p-8 text-center text-xs text-on-surface-variant">
            {onlyAtRisk
              ? 'Tuyệt vời! Hiện không có học viên nào nằm trong nhóm cần hỗ trợ.'
              : 'Chưa có học viên nào đăng ký lớp này.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-surface-container-low text-on-surface-variant border-b border-outline-variant/40">
                  <th className="py-2.5 px-4 font-bold">Học viên</th>
                  <th className="py-2.5 px-3 font-bold">Hoàn thành</th>
                  <th className="py-2.5 px-3 font-bold text-center">Điểm TB</th>
                  <th className="py-2.5 px-3 font-bold text-center">Chuyên cần</th>
                  <th className="py-2.5 px-3 font-bold">Trạng thái</th>
                  <th className="py-2.5 px-4 font-bold text-right">Hành động</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/30">
                {rows.map((s) => (
                  <tr key={s.studentId} className="hover:bg-surface-container-low/40">
                    <td className="py-3 px-4">
                      <div className="font-bold text-on-surface">{s.studentName}</div>
                      <div className="text-[11px] text-outline">{s.studentEmail}</div>
                    </td>
                    <td className="py-3 px-3">
                      <div className="flex items-center gap-2">
                        <div className="w-20 h-1.5 rounded-full bg-surface-container-high overflow-hidden">
                          <div
                            className={`h-full rounded-full ${s.completionPercent < 40 ? 'bg-rose-500' : 'bg-emerald-600'}`}
                            style={{ width: `${s.completionPercent}%` }}
                          />
                        </div>
                        <span className="font-bold">{s.completionPercent}%</span>
                      </div>
                    </td>
                    <td className="py-3 px-3 text-center font-extrabold">
                      {s.averageScorePercent !== null ? `${s.averageScorePercent}%` : '—'}
                    </td>
                    <td className="py-3 px-3 text-center text-on-surface-variant">
                      <strong>{s.attendedSessions}/{s.totalSessions}</strong> ({s.attendancePercent}%)
                    </td>
                    <td className="py-3 px-3">
                      {s.atRisk ? (
                        <div className="space-y-0.5">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-700 text-[10px] font-extrabold">
                            <AlertTriangle size={11} /> Cần hỗ trợ
                          </span>
                          <div className="text-[10px] text-rose-700/90">{s.riskReasons.join(' • ')}</div>
                        </div>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 text-[10px] font-extrabold">
                          <CheckCircle2 size={11} /> Ổn định
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setRemindTarget(s);
                          setRemindMessage(
                            s.atRisk
                              ? `Nhắc nhở: ${s.riskReasons.join(', ')}. Em cố gắng hoàn thành sớm nhé!`
                              : ''
                          );
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-primary/40 bg-primary/8 text-primary hover:bg-primary/15 text-[11px] font-bold cursor-pointer"
                      >
                        <BellRing size={12} /> Nhắc nhở
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Remind Modal */}
      {remindTarget && createPortal(
        <div
          className="fixed inset-0 z-[100] bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !sendingRemind && setRemindTarget(null)}
        >
          <form
            onSubmit={handleSendRemind}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-surface-container-lowest border border-outline-variant/60 shadow-2xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-extrabold text-on-surface flex items-center gap-1.5">
                <BellRing size={16} className="text-primary" />
                Gửi nhắc nhở tới {remindTarget.studentName}
              </h4>
              <button type="button" onClick={() => setRemindTarget(null)} className="text-outline cursor-pointer">
                <X size={16} />
              </button>
            </div>
            <p className="text-xs text-on-surface-variant">
              Thông báo sẽ bật chấm đỏ real-time trên chuông TopBar của học viên (tối đa 3 lần/ngày).
            </p>
            <textarea
              rows={3}
              maxLength={120}
              value={remindMessage}
              onChange={(e) => setRemindMessage(e.target.value)}
              placeholder="Nhập lời nhắn động viên hoặc nhắc hạn nộp bài..."
              className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-xs text-on-surface"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRemindTarget(null)}
                className="px-3.5 py-1.5 rounded-xl border border-outline-variant text-xs font-semibold cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={sendingRemind}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-primary text-on-primary text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {sendingRemind ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}
                Gửi thông báo
              </button>
            </div>
          </form>
        </div>,
        document.body
      )}
    </div>
  );
}
