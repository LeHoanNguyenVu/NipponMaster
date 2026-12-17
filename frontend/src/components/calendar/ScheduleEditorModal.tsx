import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Calendar as CalendarIcon, Loader2, Repeat, Sparkles, Video, X } from 'lucide-react';
import { calendarApi, type CalendarEvent } from '../../api/calendarApi';
import { courseApi, type CourseCard } from '../../api/courseApi';
import { meetApi } from '../../api/meetApi';

interface ScheduleEditorModalProps {
  defaultClassroomId?: number;
  defaultDate?: Date;
  editingEvent?: CalendarEvent | null;
  onClose: () => void;
  onSaved: () => void;
}

const WEEKDAYS = [
  { iso: 1, label: 'T2' },
  { iso: 2, label: 'T3' },
  { iso: 3, label: 'T4' },
  { iso: 4, label: 'T5' },
  { iso: 5, label: 'T6' },
  { iso: 6, label: 'T7' },
  { iso: 7, label: 'CN' },
];

function toDateInputValue(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function toTimeInputValue(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function ScheduleEditorModal({
  defaultClassroomId,
  defaultDate,
  editingEvent,
  onClose,
  onSaved,
}: ScheduleEditorModalProps) {
  const [courses, setCourses] = useState<CourseCard[]>([]);
  const [loadingCourses, setLoadingCourses] = useState(!defaultClassroomId && !editingEvent);
  const [classroomId, setClassroomId] = useState<number>(
    editingEvent?.classroomId ?? defaultClassroomId ?? 0
  );

  const initialStart = editingEvent ? new Date(editingEvent.startTime) : (defaultDate ?? new Date());
  const initialEnd = editingEvent ? new Date(editingEvent.endTime) : new Date(initialStart.getTime() + 90 * 60_000);

  const [title, setTitle] = useState(editingEvent?.title || '');
  const [description, setDescription] = useState(editingEvent?.description || '');
  const [dateStr, setDateStr] = useState(toDateInputValue(initialStart));
  const [startTimeStr, setStartTimeStr] = useState(editingEvent ? toTimeInputValue(initialStart) : '19:00');
  const [endTimeStr, setEndTimeStr] = useState(editingEvent ? toTimeInputValue(initialEnd) : '20:30');
  const [meetingRoomCode, setMeetingRoomCode] = useState(editingEvent?.meetingRoomCode || '');
  const [meetingUrl, setMeetingUrl] = useState(editingEvent?.meetingUrl || '');
  const [location, setLocation] = useState(editingEvent?.location || '');
  const [status, setStatus] = useState(editingEvent?.status || 'SCHEDULED');

  // Repeat weekly (create mode only)
  const [enableRepeat, setEnableRepeat] = useState(false);
  const [repeatDays, setRepeatDays] = useState<number[]>([((initialStart.getDay() + 6) % 7) + 1]);
  const [repeatWeeks, setRepeatWeeks] = useState(4);

  const [saving, setSaving] = useState(false);
  const [creatingMeet, setCreatingMeet] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleQuickCreateMeet = async () => {
    setCreatingMeet(true);
    setError(null);
    try {
      const room = await meetApi.createRoom({
        title: title.trim() || 'Phòng học trực tuyến',
        classroomId: classroomId || undefined,
        accessMode: classroomId ? 'CLASS_ONLY' : 'AUTHENTICATED',
      });
      setMeetingRoomCode(room.roomCode);
    } catch (err: any) {
      setError(err?.message || 'Không thể tạo nhanh phòng Meet');
    } finally {
      setCreatingMeet(false);
    }
  };

  useEffect(() => {
    if (defaultClassroomId && !editingEvent) {
      setClassroomId(defaultClassroomId);
      return;
    }
    if (editingEvent) return;
    setLoadingCourses(true);
    courseApi
      .listMyCourses({ filter: 'all', sort: 'recent' })
      .then((list) => {
        setCourses(list);
        if (list.length > 0) {
          setClassroomId((prev) => prev || list[0].id);
        }
      })
      .catch(() => {})
      .finally(() => setLoadingCourses(false));
  }, [defaultClassroomId, editingEvent]);

  const toggleRepeatDay = (iso: number) => {
    setRepeatDays((prev) =>
      prev.includes(iso) ? prev.filter((d) => d !== iso) : [...prev, iso].sort((a, b) => a - b)
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!classroomId) {
      setError('Vui lòng chọn lớp học');
      return;
    }
    if (!title.trim()) {
      setError('Vui lòng nhập tiêu đề buổi học');
      return;
    }

    const startDt = new Date(`${dateStr}T${startTimeStr}:00`);
    const endDt = new Date(`${dateStr}T${endTimeStr}:00`);
    if (Number.isNaN(startDt.getTime()) || Number.isNaN(endDt.getTime()) || endDt <= startDt) {
      setError('Giờ kết thúc phải sau giờ bắt đầu');
      return;
    }

    setSaving(true);
    try {
      if (editingEvent) {
        await calendarApi.updateSchedule(editingEvent.id, {
          title: title.trim(),
          description: description.trim(),
          startTime: startDt.toISOString(),
          endTime: endDt.toISOString(),
          meetingRoomCode: meetingRoomCode.trim(),
          meetingUrl: meetingUrl.trim(),
          location: location.trim(),
          status,
        });
      } else {
        await calendarApi.createSchedules(classroomId, {
          title: title.trim(),
          description: description.trim() || undefined,
          startTime: startDt.toISOString(),
          endTime: endDt.toISOString(),
          meetingRoomCode: meetingRoomCode.trim() || undefined,
          meetingUrl: meetingUrl.trim() || undefined,
          location: location.trim() || undefined,
          repeatDaysOfWeek: enableRepeat ? repeatDays : undefined,
          repeatWeeks: enableRepeat ? repeatWeeks : undefined,
        });
      }
      onSaved();
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Không thể lưu lịch học');
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[110] bg-black/55 backdrop-blur-xs flex items-start sm:items-center justify-center p-4 overflow-y-auto"
      onClick={() => !saving && onClose()}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-2xl bg-surface-container-lowest border border-outline-variant/60 shadow-2xl p-6 space-y-4 my-8"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-base font-extrabold text-on-surface flex items-center gap-2">
            <CalendarIcon size={18} className="text-primary" />
            {editingEvent ? 'Chỉnh sửa buổi học' : 'Tạo lịch học / giảng dạy mới'}
          </h3>
          <button type="button" onClick={onClose} className="text-outline hover:text-on-surface cursor-pointer">
            <X size={18} />
          </button>
        </div>

        {error && (
          <div className="px-3.5 py-2.5 rounded-xl bg-error-container/30 border border-error/40 text-xs font-semibold text-error">
            {error}
          </div>
        )}

        <div className="space-y-3">
          {!defaultClassroomId && !editingEvent && (
            <div>
              <label className="block text-xs font-bold text-on-surface mb-1">Chọn lớp học *</label>
              <select
                value={classroomId}
                onChange={(e) => setClassroomId(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-sm text-on-surface"
              >
                {loadingCourses && <option value={0}>Đang tải danh sách lớp...</option>}
                {!loadingCourses && courses.length === 0 && <option value={0}>Chưa có lớp học nào</option>}
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    [{c.jlptLevel}] {c.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-on-surface mb-1">Chủ đề / Tiêu đề buổi học *</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="VD: Buổi 1 — Ngữ pháp ～わけにはいかない & Luyện đọc"
              className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-sm text-on-surface"
            />
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label className="block text-xs font-bold text-on-surface mb-1">Ngày học *</label>
              <input
                type="date"
                required
                value={dateStr}
                onChange={(e) => setDateStr(e.target.value)}
                className="w-full px-2.5 py-2 rounded-xl border border-outline-variant bg-surface text-xs text-on-surface"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-on-surface mb-1">Bắt đầu *</label>
              <input
                type="time"
                required
                value={startTimeStr}
                onChange={(e) => setStartTimeStr(e.target.value)}
                className="w-full px-2.5 py-2 rounded-xl border border-outline-variant bg-surface text-xs text-on-surface"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-on-surface mb-1">Kết thúc *</label>
              <input
                type="time"
                required
                value={endTimeStr}
                onChange={(e) => setEndTimeStr(e.target.value)}
                className="w-full px-2.5 py-2 rounded-xl border border-outline-variant bg-surface text-xs text-on-surface"
              />
            </div>
          </div>

          {/* Weekly Repeat */}
          {!editingEvent && (
            <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/40 space-y-2.5">
              <label className="inline-flex items-center gap-2 text-xs font-bold text-on-surface cursor-pointer">
                <input
                  type="checkbox"
                  checked={enableRepeat}
                  onChange={(e) => setEnableRepeat(e.target.checked)}
                  className="accent-primary"
                />
                <Repeat size={14} className="text-primary" />
                Tạo lịch lặp hàng tuần
              </label>

              {enableRepeat && (
                <div className="space-y-2 pt-1">
                  <div className="flex flex-wrap gap-1.5">
                    {WEEKDAYS.map((d) => {
                      const selected = repeatDays.includes(d.iso);
                      return (
                        <button
                          key={d.iso}
                          type="button"
                          onClick={() => toggleRepeatDay(d.iso)}
                          className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer border ${
                            selected
                              ? 'bg-primary text-on-primary border-primary'
                              : 'bg-surface border-outline-variant text-on-surface-variant'
                          }`}
                        >
                          {d.label}
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-on-surface-variant font-medium">Lặp trong:</span>
                    <input
                      type="number"
                      min={2}
                      max={24}
                      value={repeatWeeks}
                      onChange={(e) => setRepeatWeeks(Math.max(2, Math.min(24, Number(e.target.value) || 2)))}
                      className="w-16 px-2 py-1 rounded-lg border border-outline-variant bg-surface text-xs font-bold text-center"
                    />
                    <span className="text-on-surface-variant">tuần (tối đa 24 buổi)</span>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Meeting Link (optional — teacher can attach Meet room, external link, or leave blank) */}
          <div className="p-3 rounded-xl bg-surface-container-low/70 border border-outline-variant/40 space-y-2.5">
            <div className="text-xs font-bold text-on-surface flex items-center gap-1.5">
              <Video size={14} className="text-primary" />
              Phòng học Online (gán link có sẵn hoặc để trống)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-semibold text-on-surface-variant">
                    Mã phòng Meet nội bộ
                  </label>
                  <button
                    type="button"
                    disabled={creatingMeet}
                    onClick={handleQuickCreateMeet}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-primary hover:underline cursor-pointer disabled:opacity-50"
                  >
                    {creatingMeet ? <Loader2 size={11} className="animate-spin" /> : <Sparkles size={11} />}
                    Tạo nhanh
                  </button>
                </div>
                <input
                  type="text"
                  value={meetingRoomCode}
                  onChange={(e) => setMeetingRoomCode(e.target.value)}
                  placeholder="VD: nippon-abc123"
                  className="w-full px-3 py-1.5 rounded-lg border border-outline-variant bg-surface text-xs font-mono text-on-surface"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-on-surface-variant mb-1">
                  Hoặc link ngoài (Google Meet / Zoom)
                </label>
                <input
                  type="text"
                  value={meetingUrl}
                  onChange={(e) => setMeetingUrl(e.target.value)}
                  placeholder="https://meet.google.com/..."
                  className="w-full px-3 py-1.5 rounded-lg border border-outline-variant bg-surface text-xs text-on-surface"
                />
              </div>
            </div>
            <input
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Địa điểm / Ghi chú phòng học (tùy chọn, VD: Online qua Meet / Phòng B204)"
              className="w-full px-3 py-1.5 rounded-lg border border-outline-variant bg-surface text-xs text-on-surface"
            />
          </div>

          {editingEvent && (
            <div>
              <label className="block text-xs font-bold text-on-surface mb-1">Trạng thái buổi học</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-xs text-on-surface"
              >
                <option value="SCHEDULED">Sắp diễn ra (SCHEDULED)</option>
                <option value="LIVE">Đang diễn ra (LIVE)</option>
                <option value="COMPLETED">Đã kết thúc (COMPLETED)</option>
                <option value="CANCELLED">Đã hủy (CANCELLED)</option>
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-on-surface mb-1">Nội dung chuẩn bị (tùy chọn)</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Học viên xem trước từ vựng bài 3 trước khi vào lớp..."
              className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-xs text-on-surface"
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-outline-variant/40">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-outline-variant text-xs font-semibold text-on-surface-variant cursor-pointer"
          >
            Hủy
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 rounded-xl bg-primary text-on-primary text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            {saving ? 'Đang lưu...' : editingEvent ? 'Cập nhật lịch' : 'Lưu lịch học'}
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
}
