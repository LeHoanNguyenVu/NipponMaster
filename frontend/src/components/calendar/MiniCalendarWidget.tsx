import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  Plus,
  Video,
} from 'lucide-react';
import { calendarApi, type CalendarEvent } from '../../api/calendarApi';
import FullCalendarModal from './FullCalendarModal';
import ScheduleEditorModal from './ScheduleEditorModal';

interface MiniCalendarWidgetProps {
  classroomId?: number;
  canManage?: boolean;
  title?: string;
  compact?: boolean;
  refreshSignal?: number;
  onScheduleChanged?: () => void;
}

function dateKeyLocal(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function todayKeyLocal(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function formatTimeRange(startIso: string, endIso: string): string {
  const opts: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit', hour12: false };
  return `${new Date(startIso).toLocaleTimeString('vi-VN', opts)} – ${new Date(endIso).toLocaleTimeString('vi-VN', opts)}`;
}

/**
 * Widget Lịch gọn dùng chung cho Social Dashboard, Trang Chi tiết Khóa học và DashboardTeacher.
 * Ngày có lịch học/dạy hiển thị chấm đỏ; bấm vào chấm đỏ hiện ngay đầy đủ lớp, GV, giờ & link phòng học.
 */
export default function MiniCalendarWidget({
  classroomId,
  canManage = false,
  title = 'Lịch học',
  compact = false,
  refreshSignal = 0,
  onScheduleChanged,
}: MiniCalendarWidgetProps) {
  const [cursor, setCursor] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [selectedDayKey, setSelectedDayKey] = useState<string | null>(null);
  const [showFullModal, setShowFullModal] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);

  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  const todayKey = todayKeyLocal();

  const loadMonthEvents = useCallback(async () => {
    try {
      const from = new Date(year, month, 1, 0, 0, 0).toISOString();
      const to = new Date(year, month + 1, 0, 23, 59, 59).toISOString();
      const list = await calendarApi.getEvents({ from, to, classroomId });
      setEvents(list);
    } catch {
      // Giữ lịch hiển thị sạch nếu backend chưa khởi động lại nạp V49
      setEvents([]);
    }
  }, [year, month, classroomId]);

  useEffect(() => {
    loadMonthEvents();
  }, [loadMonthEvents, refreshSignal]);

  const eventsByDay = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    for (const ev of events) {
      if (ev.status === 'CANCELLED') continue;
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

  const selectedEvents = selectedDayKey ? (eventsByDay.get(selectedDayKey) ?? []) : [];
  const totalMonthEvents = Array.from(eventsByDay.values()).reduce((sum, arr) => sum + arr.length, 0);

  return (
    <>
      <div
        data-testid="mini-calendar-widget"
        className={`bg-surface-container-lowest border border-outline-variant/60 shadow-flat-sm space-y-2.5 ${
          compact ? 'p-3.5' : 'p-4 rounded-2xl'
        }`}
        style={compact ? { borderRadius: '4px' } : undefined}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-primary">
            <CalendarIcon size={13} />
            {title}
            {totalMonthEvents > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-red-600 text-white text-[10px] font-bold">
                {totalMonthEvents}
              </span>
            )}
          </span>
          {canManage && (
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="inline-flex items-center gap-1 text-[11px] font-bold text-primary hover:underline cursor-pointer"
            >
              <Plus size={12} /> Tạo lịch
            </button>
          )}
        </div>

        {/* Month Navigation */}
        <div className="flex items-center justify-between text-xs font-bold text-on-surface">
          <button
            type="button"
            aria-label="Tháng trước"
            onClick={() => {
              setSelectedDayKey(null);
              setCursor(new Date(year, month - 1, 1));
            }}
            className="p-1 rounded-lg hover:bg-surface-container cursor-pointer"
          >
            <ChevronLeft size={14} />
          </button>
          <span className="capitalize">
            {cursor.toLocaleDateString('vi-VN', { month: 'long', year: 'numeric' })}
          </span>
          <button
            type="button"
            aria-label="Tháng sau"
            onClick={() => {
              setSelectedDayKey(null);
              setCursor(new Date(year, month + 1, 1));
            }}
            className="p-1 rounded-lg hover:bg-surface-container cursor-pointer"
          >
            <ChevronRight size={14} />
          </button>
        </div>

        {/* Days Grid */}
        <div className="grid grid-cols-7 gap-0.5 text-center text-[11px]">
          {['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((d) => (
            <div key={d} className="font-bold text-on-surface-variant py-0.5 text-[10px]">
              {d}
            </div>
          ))}

          {cells.map((day, idx) => {
            if (day === null) return <div key={idx} className="h-7" />;
            const key = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
            const hasEvents = (eventsByDay.get(key)?.length ?? 0) > 0;
            const isToday = key === todayKey;
            const isSelected = key === selectedDayKey;

            return (
              <button
                key={key}
                type="button"
                onClick={() => setSelectedDayKey((prev) => (prev === key ? null : key))}
                title={hasEvents ? `Có ${eventsByDay.get(key)!.length} buổi học — Bấm để xem chi tiết` : undefined}
                className={`h-8 rounded-lg flex flex-col items-center justify-center transition-colors cursor-pointer relative ${
                  isSelected
                    ? 'bg-primary text-on-primary font-extrabold'
                    : isToday
                      ? 'bg-primary/12 text-primary font-extrabold ring-1 ring-primary/40'
                      : hasEvents
                        ? 'text-on-surface font-bold hover:bg-primary/10'
                        : 'text-on-surface-variant hover:bg-surface-container-low'
                }`}
              >
                <span className="leading-none">{day}</span>
                {/* Chấm đỏ nhỏ báo hiệu ngày có lịch học/dạy */}
                {hasEvents && (
                  <span
                    className={`w-1.5 h-1.5 rounded-full mt-0.5 ${
                      isSelected ? 'bg-white' : 'bg-red-600'
                    }`}
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Selected Day Details Panel (hiện ngay khi ấn vào ngày có chấm đỏ) */}
        {selectedDayKey && (
          <div className="pt-2.5 border-t border-outline-variant/50 space-y-2">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-extrabold text-on-surface">
                Ngày {selectedDayKey.split('-').reverse().join('/')}
              </span>
              <span className="text-on-surface-variant">{selectedEvents.length} lịch</span>
            </div>

            {selectedEvents.length === 0 ? (
              <p className="text-[11px] text-outline italic">Không có lịch học trong ngày này.</p>
            ) : (
              <div className="space-y-2 max-h-56 overflow-y-auto pr-0.5">
                {selectedEvents.map((ev) => {
                  const isDeadline = ev.eventType === 'ASSIGNMENT_DUE' || ev.eventType === 'QUIZ_DUE';
                  return (
                  <div
                    key={`${ev.eventType}-${ev.id}`}
                    className="p-2.5 rounded-lg bg-surface-container-low border border-outline-variant/50 space-y-1 text-[11px]"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className={`inline-flex items-center gap-1 font-extrabold ${isDeadline ? 'text-amber-700' : 'text-primary'}`}>
                        <Clock size={11} /> {isDeadline ? `Hạn chót ${new Date(ev.startTime).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', hour12: false })}` : formatTimeRange(ev.startTime, ev.endTime)}
                      </span>
                      <span className={`px-1.5 py-0.2 rounded font-bold text-[10px] ${
                        ev.eventType === 'ASSIGNMENT_DUE'
                          ? 'bg-amber-500/15 text-amber-800'
                          : ev.eventType === 'QUIZ_DUE'
                            ? 'bg-violet-500/15 text-violet-800'
                            : 'bg-primary/10 text-primary'
                      }`}>
                        {ev.eventType === 'ASSIGNMENT_DUE' ? 'Bài tập' : ev.eventType === 'QUIZ_DUE' ? 'Quiz' : (ev.jlptLevel || 'Lớp học')}
                      </span>
                    </div>
                    <div className="font-bold text-on-surface leading-snug">{ev.title}</div>
                    <div className="text-on-surface-variant">
                      Lớp: <strong className="text-on-surface">{ev.classroomName}</strong>
                    </div>
                    <div className="text-on-surface-variant">
                      GV: <strong className="text-on-surface">{ev.teacherName}</strong>
                    </div>
                    {isDeadline ? (
                      <button
                        type="button"
                        onClick={() => {
                          window.location.hash = `#/courses/${ev.classroomId}`;
                        }}
                        className="mt-1 w-full py-1.5 rounded-md bg-amber-600 text-white font-bold flex items-center justify-center gap-1 cursor-pointer hover:opacity-95"
                      >
                        Mở khóa học →
                      </button>
                    ) : ev.meetingRoomCode ? (
                      <button
                        type="button"
                        onClick={() => {
                          window.location.hash = `#/meet/${ev.meetingRoomCode}`;
                        }}
                        className="mt-1 w-full py-1.5 rounded-md bg-primary text-on-primary font-bold flex items-center justify-center gap-1 cursor-pointer hover:opacity-95"
                      >
                        <Video size={12} /> Vào phòng học Online
                      </button>
                    ) : ev.meetingUrl ? (
                      <a
                        href={ev.meetingUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-1 w-full py-1.5 rounded-md bg-primary text-on-primary font-bold flex items-center justify-center gap-1 hover:opacity-95"
                      >
                        <ExternalLink size={12} /> Mở link phòng học
                      </a>
                    ) : (
                      <div className="text-[10px] italic text-outline">Chưa gắn link phòng học</div>
                    )}
                  </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Footer */}
        <div className="pt-2 border-t border-outline-variant/40 flex items-center justify-between">
          <button
            type="button"
            onClick={() => setShowFullModal(true)}
            className="text-[11px] font-bold text-primary hover:underline cursor-pointer"
          >
            Xem lịch đầy đủ →
          </button>
          <span className="inline-flex items-center gap-1 text-[10px] text-on-surface-variant">
            <span className="w-1.5 h-1.5 rounded-full bg-red-600 inline-block" /> Có lịch
          </span>
        </div>
      </div>

      {showFullModal && (
        <FullCalendarModal
          classroomId={classroomId}
          canManage={canManage}
          onClose={() => setShowFullModal(false)}
          onChanged={() => {
            loadMonthEvents();
            onScheduleChanged?.();
          }}
        />
      )}

      {showCreateModal && (
        <ScheduleEditorModal
          defaultClassroomId={classroomId}
          defaultDate={selectedDayKey ? new Date(selectedDayKey + 'T19:00:00') : new Date()}
          onClose={() => setShowCreateModal(false)}
          onSaved={() => {
            loadMonthEvents();
            onScheduleChanged?.();
          }}
        />
      )}
    </>
  );
}
