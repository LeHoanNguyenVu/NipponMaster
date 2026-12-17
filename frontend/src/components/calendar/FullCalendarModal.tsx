import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  Loader2,
  Pencil,
  Plus,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import { calendarApi, type CalendarEvent } from '../../api/calendarApi';
import ScheduleEditorModal from './ScheduleEditorModal';

interface FullCalendarModalProps {
  classroomId?: number;
  canManage?: boolean;
  onClose: () => void;
  onChanged?: () => void;
}

function dateKeyLocal(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formatTimeRange(startIso: string, endIso: string): string {
  const opts: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit', hour12: false };
  return `${new Date(startIso).toLocaleTimeString('vi-VN', opts)} – ${new Date(endIso).toLocaleTimeString('vi-VN', opts)}`;
}

export default function FullCalendarModal({
  classroomId,
  canManage = false,
  onClose,
  onChanged,
}: FullCalendarModalProps) {
  const [cursor, setCursor] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedDayKey, setSelectedDayKey] = useState<string>(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  });
  const [editorState, setEditorState] = useState<{ open: boolean; editing?: CalendarEvent | null; date?: Date }>({
    open: false,
  });

  const year = cursor.getFullYear();
  const month = cursor.getMonth();

  const loadMonth = useCallback(async () => {
    setLoading(true);
    try {
      const from = new Date(year, month, 1, 0, 0, 0).toISOString();
      const to = new Date(year, month + 1, 0, 23, 59, 59).toISOString();
      const list = await calendarApi.getEvents({ from, to, classroomId });
      setEvents(list);
    } catch {
      setEvents([]);
    } finally {
      setLoading(false);
    }
  }, [year, month, classroomId]);

  useEffect(() => {
    loadMonth();
  }, [loadMonth]);

  const eventsByDay = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    for (const ev of events) {
      const k = dateKeyLocal(ev.startTime);
      const arr = map.get(k) ?? [];
      arr.push(ev);
      map.set(k, arr);
    }
    return map;
  }, [events]);

  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstDayMon = (new Date(year, month, 1).getDay() + 6) % 7;
  const cells: (number | null)[] = [
    ...Array.from({ length: firstDayMon }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];

  const selectedEvents = eventsByDay.get(selectedDayKey) ?? [];

  const handleDelete = async (ev: CalendarEvent) => {
    const deleteSeries = ev.recurrenceGroupId
      ? window.confirm('Buổi này nằm trong chuỗi lịch lặp.\nBấm OK để xóa CẢ CHUỖI, hoặc Hủy để chỉ xóa buổi này?')
      : false;
    if (!ev.recurrenceGroupId && !window.confirm(`Xóa buổi học "${ev.title}"?`)) {
      return;
    }
    try {
      await calendarApi.deleteSchedule(ev.id, deleteSeries);
      await loadMonth();
      onChanged?.();
    } catch {
      // ignore
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[100] bg-black/55 backdrop-blur-xs flex items-start sm:items-center justify-center p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl rounded-2xl bg-surface-container-lowest border border-outline-variant/60 shadow-2xl overflow-hidden my-6"
      >
        {/* Header */}
        <div className="px-6 py-4 bg-surface-container-low border-b border-outline-variant/40 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <CalendarIcon size={20} className="text-primary" />
            <h2 className="text-base md:text-lg font-extrabold text-on-surface">
              Lịch học & Giảng dạy chi tiết
            </h2>
          </div>
          <div className="flex items-center gap-2">
            {canManage && (
              <button
                type="button"
                onClick={() => setEditorState({ open: true, editing: null, date: new Date(selectedDayKey + 'T19:00:00') })}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-primary text-on-primary text-xs font-bold cursor-pointer"
              >
                <Plus size={14} /> Tạo lịch mới
              </button>
            )}
            <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-surface-container cursor-pointer">
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 divide-y md:divide-y-0 md:divide-x divide-outline-variant/40">
          {/* Left: Monthly Grid */}
          <div className="md:col-span-7 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => setCursor(new Date(year, month - 1, 1))}
                className="p-1.5 rounded-lg hover:bg-surface-container cursor-pointer"
              >
                <ChevronLeft size={16} />
              </button>
              <span className="text-sm font-extrabold text-on-surface capitalize">
                {cursor.toLocaleDateString('vi-VN', { month: 'long', year: 'numeric' })}
              </span>
              <button
                type="button"
                onClick={() => setCursor(new Date(year, month + 1, 1))}
                className="p-1.5 rounded-lg hover:bg-surface-container cursor-pointer"
              >
                <ChevronRight size={16} />
              </button>
            </div>

            {loading ? (
              <div className="py-20 flex justify-center">
                <Loader2 size={22} className="animate-spin text-primary" />
              </div>
            ) : (
              <div className="grid grid-cols-7 gap-1.5 text-center">
                {['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((d) => (
                  <div key={d} className="text-[11px] font-bold text-on-surface-variant py-1">
                    {d}
                  </div>
                ))}
                {cells.map((day, idx) => {
                  if (day === null) return <div key={idx} className="h-12" />;
                  const key = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
                  const dayEvents = eventsByDay.get(key) ?? [];
                  const isSelected = selectedDayKey === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setSelectedDayKey(key)}
                      className={`h-12 rounded-xl border flex flex-col items-center justify-center gap-0.5 transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-primary text-on-primary border-primary font-extrabold shadow-xs'
                          : dayEvents.length > 0
                            ? 'bg-primary/5 border-primary/25 text-on-surface font-bold hover:border-primary'
                            : 'bg-surface border-outline-variant/30 text-on-surface hover:bg-surface-container-low'
                      }`}
                    >
                      <span className="text-xs">{day}</span>
                      {dayEvents.length > 0 && (
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${isSelected ? 'bg-white' : 'bg-red-600'}`}
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right: Selected Day Detail */}
          <div className="md:col-span-5 p-5 bg-surface-container-low/40 space-y-3 max-h-[480px] overflow-y-auto">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-on-surface-variant">
              Lịch ngày {selectedDayKey.split('-').reverse().join('/')} ({selectedEvents.length})
            </h3>

            {selectedEvents.length === 0 ? (
              <p className="text-xs text-outline py-8 text-center">
                Không có buổi học nào trong ngày này.
              </p>
            ) : (
              selectedEvents.map((ev) => {
                const isDeadline = ev.eventType === 'ASSIGNMENT_DUE' || ev.eventType === 'QUIZ_DUE';
                return (
                <div
                  key={`${ev.eventType}-${ev.id}`}
                  className="p-3.5 rounded-xl bg-surface-container-lowest border border-outline-variant/50 space-y-2 shadow-2xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className={`inline-flex items-center gap-1 text-[11px] font-bold ${isDeadline ? 'text-amber-700' : 'text-primary'}`}>
                        <Clock size={12} /> {isDeadline ? `Hạn chót ${new Date(ev.startTime).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', hour12: false })}` : formatTimeRange(ev.startTime, ev.endTime)}
                      </span>
                      <h4 className="text-xs font-extrabold text-on-surface mt-0.5">{ev.title}</h4>
                    </div>
                    {canManage && !isDeadline && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => setEditorState({ open: true, editing: ev })}
                          className="p-1 rounded hover:bg-surface-container text-on-surface-variant hover:text-primary cursor-pointer"
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(ev)}
                          className="p-1 rounded hover:bg-error/10 text-on-surface-variant hover:text-error cursor-pointer"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="text-[11px] text-on-surface-variant space-y-0.5">
                    <div>
                      Lớp: <strong className="text-on-surface">{ev.classroomName}</strong>
                      {ev.jlptLevel ? ` (${ev.jlptLevel})` : ''}
                    </div>
                    <div>
                      Giảng viên: <strong className="text-on-surface">{ev.teacherName}</strong>
                    </div>
                    {ev.location && <div>Địa điểm: {ev.location}</div>}
                    {ev.description && <p className="pt-1 leading-relaxed">{ev.description}</p>}
                  </div>

                  {isDeadline ? (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        window.location.hash = `#/courses/${ev.classroomId}`;
                      }}
                      className="w-full py-1.5 rounded-lg bg-amber-600 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      {ev.eventType === 'QUIZ_DUE' ? 'Mở khóa học làm Quiz →' : 'Mở khóa học nộp bài →'}
                    </button>
                  ) : ev.meetingRoomCode ? (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        window.location.hash = `#/meet/${ev.meetingRoomCode}`;
                      }}
                      className="w-full py-1.5 rounded-lg bg-primary text-on-primary text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Video size={13} /> Vào phòng học Online
                    </button>
                  ) : ev.meetingUrl ? (
                    <a
                      href={ev.meetingUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full py-1.5 rounded-lg bg-primary text-on-primary text-xs font-bold flex items-center justify-center gap-1.5"
                    >
                      <ExternalLink size={13} /> Mở link phòng học
                    </a>
                  ) : (
                    <div className="text-[11px] italic text-outline">Chưa gắn link phòng học</div>
                  )}
                </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {editorState.open && (
        <ScheduleEditorModal
          defaultClassroomId={classroomId}
          defaultDate={editorState.date}
          editingEvent={editorState.editing}
          onClose={() => setEditorState({ open: false })}
          onSaved={() => {
            loadMonth();
            onChanged?.();
          }}
        />
      )}
    </div>,
    document.body
  );
}
