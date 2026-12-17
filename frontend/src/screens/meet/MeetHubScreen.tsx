import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  Copy,
  KeyRound,
  Loader2,
  Plus,
  Radio,
  Users,
  Video,
  X,
} from 'lucide-react';
import { meetApi, type MeetingRoom } from '../../api/meetApi';
import { courseApi, type CourseCard } from '../../api/courseApi';
import { useAuthStore } from '../../store/useAuthStore';

interface MeetHubScreenProps {
  onEnterRoom: (roomCode: string) => void;
}

export default function MeetHubScreen({ onEnterRoom }: MeetHubScreenProps) {
  const { user } = useAuthStore();
  const role = (user?.role || '').toLowerCase();
  const canCreate = role === 'teacher' || role === 'admin' || role === 'system';

  const [rooms, setRooms] = useState<MeetingRoom[]>([]);
  const [courses, setCourses] = useState<CourseCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [joinInput, setJoinInput] = useState('');
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);

  // Create form
  const [title, setTitle] = useState('');
  const [classroomId, setClassroomId] = useState<number>(0);
  const [accessMode, setAccessMode] = useState<'CLASS_ONLY' | 'AUTHENTICATED'>('AUTHENTICATED');
  const [passcode, setPasscode] = useState('');
  const [setDefault, setSetDefault] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadRooms = useCallback(async () => {
    setLoading(true);
    try {
      const list = await meetApi.listRooms();
      setRooms(list);
    } catch {
      setRooms([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRooms();
    if (canCreate) {
      courseApi.listMyCourses().then(setCourses).catch(() => {});
    }
  }, [loadRooms, canCreate]);

  const handleJoinByInput = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = joinInput.trim();
    if (!raw) return;
    // Cho phép dán nguyên URL https://.../meet/nippon-xxxx-xxxx hoặc chỉ mã phòng
    const match = /meet\/([a-zA-Z0-9_-]{4,64})/i.exec(raw);
    const code = match ? match[1] : raw;
    onEnterRoom(code);
  };

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setCreating(true);
    setError(null);
    try {
      const created = await meetApi.createRoom({
        title: title.trim(),
        classroomId: classroomId > 0 ? classroomId : null,
        accessMode: classroomId > 0 ? accessMode : 'AUTHENTICATED',
        passcode: passcode.trim() || undefined,
        setAsClassroomDefault: classroomId > 0 ? setDefault : false,
      });
      setShowCreate(false);
      setTitle('');
      setPasscode('');
      onEnterRoom(created.roomCode);
    } catch (err: any) {
      setError(err?.message || 'Không thể tạo phòng học trực tuyến');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="min-h-full bg-surface font-sans">
      <div className="max-w-[1120px] mx-auto px-4 md:px-8 py-8 space-y-8">
        {/* Hero */}
        <div className="rounded-3xl bg-gradient-to-br from-[#202124] via-[#2b2d31] to-[#3b1b24] text-white p-7 md:p-10 shadow-lg flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-3 max-w-xl">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary/25 text-rose-200 text-xs font-bold uppercase tracking-wider">
              <Video size={14} /> NipponMaster Live Meet
            </span>
            <h1 className="text-2xl md:text-3xl font-extrabold font-serif tracking-tight">
              Phòng học trực tuyến cho lớp tiếng Nhật
            </h1>
            <p className="text-sm text-white/75 leading-relaxed">
              Video/Audio trực tiếp, chia sẻ màn hình, giơ tay phát biểu, chat lớp học và điểm danh tự động gắn liền với Lịch dạy.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            {canCreate && (
              <button
                type="button"
                onClick={() => setShowCreate(true)}
                className="px-5 py-3 rounded-xl bg-primary hover:opacity-95 text-white text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer shadow-md"
              >
                <Plus size={16} /> Tạo phòng học mới
              </button>
            )}

            <form onSubmit={handleJoinByInput} className="flex items-center gap-2">
              <div className="relative">
                <KeyRound size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/50" />
                <input
                  type="text"
                  value={joinInput}
                  onChange={(e) => setJoinInput(e.target.value)}
                  placeholder="Nhập mã phòng hoặc dán link..."
                  className="pl-9 pr-3 py-3 rounded-xl bg-white/10 border border-white/20 text-xs text-white placeholder:text-white/50 w-56 focus:outline-none focus:border-primary"
                />
              </div>
              <button
                type="submit"
                disabled={!joinInput.trim()}
                className="px-4 py-3 rounded-xl bg-white text-slate-900 text-xs font-extrabold disabled:opacity-40 cursor-pointer"
              >
                Tham gia
              </button>
            </form>
          </div>
        </div>

        {/* Room List */}
        <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant/50 shadow-xs p-5 md:p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-extrabold text-on-surface flex items-center gap-2">
              <Radio size={18} className="text-primary" />
              {canCreate ? 'Phòng học bạn đã tạo' : 'Phòng học đang mở trong các lớp của bạn'}
            </h2>
            <button
              type="button"
              onClick={loadRooms}
              className="text-xs font-bold text-primary hover:underline cursor-pointer"
            >
              Làm mới
            </button>
          </div>

          {loading ? (
            <div className="py-12 flex justify-center">
              <Loader2 size={22} className="animate-spin text-primary" />
            </div>
          ) : rooms.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <p className="text-sm font-semibold text-on-surface-variant">
                {canCreate
                  ? 'Bạn chưa tạo phòng học trực tuyến nào.'
                  : 'Hiện chưa có phòng học nào đang mở trong các lớp của bạn.'}
              </p>
              <p className="text-xs text-outline">
                Bạn cũng có thể dán trực tiếp link hoặc mã phòng do giảng viên gửi vào ô phía trên.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {rooms.map((r) => {
                const isLive = r.status === 'LIVE';
                const fullUrl = `${window.location.origin}/#/meet/${r.roomCode}`;
                return (
                  <div
                    key={r.id}
                    className="p-4 rounded-2xl border border-outline-variant/50 bg-surface flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                            isLive
                              ? 'bg-emerald-500/15 text-emerald-700'
                              : 'bg-outline-variant/30 text-on-surface-variant'
                          }`}
                        >
                          {isLive ? '● ĐANG MỞ' : 'ĐÃ KẾT THÚC'}
                        </span>
                        <span className="text-[11px] font-mono text-outline">{r.roomCode}</span>
                      </div>
                      <h3 className="text-sm font-extrabold text-on-surface">{r.title}</h3>
                      <div className="text-xs text-on-surface-variant flex flex-wrap items-center gap-3">
                        {r.classroomName && <span>Lớp: <strong>{r.classroomName}</strong></span>}
                        <span>GV: {r.hostName}</span>
                        {isLive && (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                            <Users size={12} /> {r.activeParticipants} đang trong phòng
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-outline-variant/40">
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(fullUrl);
                          setCopiedCode(r.roomCode);
                          window.setTimeout(() => setCopiedCode(null), 1800);
                        }}
                        className="px-3 py-1.5 rounded-lg border border-outline-variant/70 text-xs font-bold text-on-surface-variant hover:text-primary inline-flex items-center gap-1 cursor-pointer"
                      >
                        {copiedCode === r.roomCode ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
                        {copiedCode === r.roomCode ? 'Đã chép link' : 'Chép link'}
                      </button>

                      {isLive && (
                        <button
                          type="button"
                          onClick={() => onEnterRoom(r.roomCode)}
                          className="px-4 py-1.5 rounded-lg bg-primary text-on-primary text-xs font-bold cursor-pointer hover:opacity-95"
                        >
                          Vào phòng →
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

      {/* Create Room Modal */}
      {showCreate && createPortal(
        <div
          className="fixed inset-0 z-[100] bg-black/55 backdrop-blur-xs flex items-start sm:items-center justify-center p-4 overflow-y-auto"
          onClick={() => !creating && setShowCreate(false)}
        >
          <form
            onSubmit={handleCreateRoom}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-surface-container-lowest border border-outline-variant/60 shadow-2xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-on-surface flex items-center gap-2">
                <Video size={18} className="text-primary" /> Tạo phòng học trực tuyến
              </h3>
              <button type="button" onClick={() => setShowCreate(false)} className="text-outline cursor-pointer">
                <X size={18} />
              </button>
            </div>

            {error && (
              <div className="px-3 py-2 rounded-xl bg-error-container/30 border border-error/40 text-xs text-error">
                {error}
              </div>
            )}

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-on-surface mb-1">Tên buổi học / phòng *</label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="VD: Buổi 4 — Luyện Kaiwa & Ngữ pháp N3"
                  className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-sm text-on-surface"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-on-surface mb-1">Gắn với lớp học (tùy chọn)</label>
                <select
                  value={classroomId}
                  onChange={(e) => {
                    const id = Number(e.target.value);
                    setClassroomId(id);
                    setAccessMode(id > 0 ? 'CLASS_ONLY' : 'AUTHENTICATED');
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-xs text-on-surface"
                >
                  <option value={0}>Phòng độc lập (ai có link đều vào được)</option>
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      [{c.jlptLevel}] {c.name}
                    </option>
                  ))}
                </select>
              </div>

              {classroomId > 0 && (
                <>
                  <div>
                    <label className="block text-xs font-bold text-on-surface mb-1">Quyền vào phòng</label>
                    <select
                      value={accessMode}
                      onChange={(e) => setAccessMode(e.target.value as 'CLASS_ONLY' | 'AUTHENTICATED')}
                      className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-xs text-on-surface"
                    >
                      <option value="CLASS_ONLY">Chỉ học viên đã đăng ký lớp này</option>
                      <option value="AUTHENTICATED">Mọi tài khoản NipponMaster có link</option>
                    </select>
                  </div>

                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-on-surface cursor-pointer">
                    <input
                      type="checkbox"
                      checked={setDefault}
                      onChange={(e) => setSetDefault(e.target.checked)}
                      className="accent-primary"
                    />
                    Gắn làm link phòng học mặc định của lớp này
                  </label>
                </>
              )}

              <div>
                <label className="block text-xs font-bold text-on-surface mb-1">Mật khẩu phòng (tùy chọn)</label>
                <input
                  type="password"
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  placeholder="Để trống nếu không yêu cầu mật khẩu (4–32 ký tự)"
                  className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-xs text-on-surface"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-outline-variant/40">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="px-4 py-2 rounded-xl border border-outline-variant text-xs font-semibold text-on-surface-variant cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={creating || !title.trim()}
                className="px-5 py-2 rounded-xl bg-primary text-on-primary text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {creating ? 'Đang tạo...' : 'Tạo & Vào phòng ngay'}
              </button>
            </div>
          </form>
        </div>,
        document.body
      )}
    </div>
  );
}
