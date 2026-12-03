import { useState } from 'react';
import { ArrowLeft, Check, Plus, Search, UserPlus, Users, UsersRound } from 'lucide-react';

interface SubViewProps {
  onBackToFeed: () => void;
}

interface DemoBuddy {
  id: number;
  name: string;
  jlpt: string;
  streak: number;
  online: boolean;
  bio: string;
  status: 'SUGGESTED' | 'PENDING' | 'FRIEND';
}

const INITIAL_BUDDIES: DemoBuddy[] = [
  { id: 101, name: 'Minh Quân', jlpt: 'N4', streak: 14, online: true, bio: 'Ôn thi JLPT N4 tháng 7 · Mê đọc báo NHK', status: 'FRIEND' },
  { id: 102, name: 'Sakura Linh', jlpt: 'N3', streak: 21, online: true, bio: 'Luyện nghe & kaiwa mỗi tối 20h', status: 'FRIEND' },
  { id: 103, name: 'Hoàng Anh', jlpt: 'N5', streak: 6, online: false, bio: 'Mới tốt nghiệp Nhập Môn, đang cày 214 bộ thủ', status: 'SUGGESTED' },
  { id: 104, name: 'Yuki Mai', jlpt: 'N2', streak: 32, online: true, bio: 'Chia sẻ mẹo đọc hiểu N2 & ngữ pháp gần nghĩa', status: 'SUGGESTED' },
  { id: 105, name: 'Kenji Tanaka', jlpt: 'N1', streak: 48, online: false, bio: 'Sensei hỗ trợ sửa phát âm & pitch accent', status: 'SUGGESTED' },
];

export function FriendsHubView({ onBackToFeed }: SubViewProps) {
  const [buddies, setBuddies] = useState<DemoBuddy[]>(INITIAL_BUDDIES);
  const [query, setQuery] = useState('');

  const filtered = buddies.filter(
    (b) =>
      !query.trim() ||
      b.name.toLowerCase().includes(query.toLowerCase()) ||
      b.jlpt.toLowerCase().includes(query.toLowerCase())
  );
  const friends = filtered.filter((b) => b.status === 'FRIEND');
  const suggestions = filtered.filter((b) => b.status !== 'FRIEND');

  const toggleRequest = (id: number) => {
    setBuddies((prev) =>
      prev.map((b) =>
        b.id === id ? { ...b, status: b.status === 'PENDING' ? 'SUGGESTED' : 'PENDING' } : b
      )
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBackToFeed}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-on-surface-variant hover:text-primary cursor-pointer"
        >
          <ArrowLeft size={14} />
          <span>Quay lại Bảng tin</span>
        </button>
        <div className="relative w-56">
          <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-outline" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm bạn học theo tên, JLPT..."
            className="w-full bg-surface-container-lowest border border-outline-variant/70 pl-8 pr-3 py-1.5 text-xs text-on-surface focus:outline-none focus:border-primary"
            style={{ borderRadius: '4px' }}
          />
        </div>
      </div>

      {/* Bạn bè hiện tại */}
      <div
        className="bg-surface-container-lowest border border-outline-variant/70 p-4 space-y-3"
        style={{ borderRadius: '4px' }}
      >
        <div className="flex items-center gap-2 text-sm font-bold text-on-surface font-serif">
          <Users size={16} className="text-sky-600" />
          <span>Bạn bè của bạn ({friends.length})</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {friends.map((f) => (
            <div
              key={f.id}
              className="p-3 border border-outline-variant/50 bg-surface-container-low/60 flex items-start gap-3"
              style={{ borderRadius: '4px' }}
            >
              <div className="relative shrink-0">
                <div className="w-10 h-10 rounded-full bg-primary/15 text-primary font-bold flex items-center justify-center font-serif">
                  {f.name[0]}
                </div>
                <span
                  className={`absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 border-surface-container-lowest ${
                    f.online ? 'bg-emerald-500' : 'bg-outline/40'
                  }`}
                />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-bold text-on-surface truncate">{f.name}</span>
                  <span className="px-1.5 py-0.2 text-[10px] font-mono font-bold bg-primary/10 text-primary">
                    {f.jlpt}
                  </span>
                  <span className="text-[10px] font-mono text-orange-600">🔥{f.streak}</span>
                </div>
                <p className="text-[11px] text-on-surface-variant mt-0.5 line-clamp-1">{f.bio}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Gợi ý Study Buddy */}
      <div
        className="bg-surface-container-lowest border border-outline-variant/70 p-4 space-y-3"
        style={{ borderRadius: '4px' }}
      >
        <h3 className="text-sm font-bold text-on-surface font-serif">Gợi ý Study Buddy cùng học</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {suggestions.map((u) => (
            <div
              key={u.id}
              className="p-3 border border-outline-variant/50 bg-surface-container-low/40 flex items-start justify-between gap-2.5"
              style={{ borderRadius: '4px' }}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-bold text-on-surface truncate">{u.name}</span>
                  <span className="px-1.5 py-0.2 text-[10px] font-mono font-bold bg-surface-container text-on-surface-variant">
                    {u.jlpt}
                  </span>
                </div>
                <p className="text-[11px] text-on-surface-variant mt-0.5 line-clamp-2">{u.bio}</p>
              </div>
              <button
                type="button"
                onClick={() => toggleRequest(u.id)}
                className={`px-2.5 py-1.5 text-[11px] font-bold shrink-0 inline-flex items-center gap-1 cursor-pointer ${
                  u.status === 'PENDING'
                    ? 'bg-surface-container text-on-surface-variant border border-outline-variant'
                    : 'bg-primary text-on-primary'
                }`}
                style={{ borderRadius: '3px' }}
              >
                {u.status === 'PENDING' ? <Check size={12} /> : <UserPlus size={12} />}
                <span>{u.status === 'PENDING' ? 'Đã gửi' : 'Kết bạn'}</span>
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

interface StudyGroup {
  id: number;
  name: string;
  jlpt: string;
  members: number;
  desc: string;
  joined: boolean;
}

const INITIAL_GROUPS: StudyGroup[] = [
  { id: 1, name: 'Chinh phục JLPT N3 trong 6 tháng', jlpt: 'N3', members: 142, desc: 'Thảo luận đọc hiểu, chia sẻ bài tập ngữ pháp và lịch ôn mỗi tuần.', joined: true },
  { id: 2, name: 'Luyện Kaiwa & Phát âm Pitch Accent', jlpt: 'ALL', members: 98, desc: 'Lập cặp nói chuyện tiếng Nhật, sửa phát âm và chia sẻ thước phim shadowing.', joined: false },
  { id: 3, name: 'Hội Cày 214 Bộ Thủ Kanji N5–N4', jlpt: 'N5', members: 215, desc: 'Chia sẻ câu chuyện nhớ Kanji vui, kiểm tra chéo từ vựng hằng ngày.', joined: false },
  { id: 4, name: 'Đọc báo NHK mỗi sáng 10 phút', jlpt: 'N2', members: 76, desc: 'Cùng đọc và phân tích câu khó trong tin thời sự Nhật Bản.', joined: false },
];

export function GroupsHubView({ onBackToFeed }: SubViewProps) {
  const [groups, setGroups] = useState<StudyGroup[]>(INITIAL_GROUPS);
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('');
  const [newJlpt, setNewJlpt] = useState('N3');
  const [newDesc, setNewDesc] = useState('');

  const toggleJoin = (id: number) => {
    setGroups((prev) =>
      prev.map((g) =>
        g.id === id
          ? { ...g, joined: !g.joined, members: g.joined ? g.members - 1 : g.members + 1 }
          : g
      )
    );
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setGroups((prev) => [
      {
        id: Date.now(),
        name: newName.trim(),
        jlpt: newJlpt,
        members: 1,
        desc: newDesc.trim() || 'Nhóm học tiếng Nhật mới thành lập.',
        joined: true,
      },
      ...prev,
    ]);
    setNewName('');
    setNewDesc('');
    setShowCreate(false);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBackToFeed}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-on-surface-variant hover:text-primary cursor-pointer"
        >
          <ArrowLeft size={14} />
          <span>Quay lại Bảng tin</span>
        </button>
        <button
          type="button"
          onClick={() => setShowCreate((v) => !v)}
          className="px-3 py-1.5 bg-primary text-on-primary text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          style={{ borderRadius: '4px' }}
        >
          <Plus size={14} />
          <span>Tạo nhóm mới</span>
        </button>
      </div>

      {showCreate && (
        <form
          onSubmit={handleCreate}
          className="bg-surface-container-lowest border border-primary/40 p-4 space-y-3"
          style={{ borderRadius: '4px' }}
        >
          <h3 className="text-sm font-bold text-on-surface font-serif">Thành lập nhóm học mới</h3>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Tên nhóm (vd: Luyện đọc báo N4 mỗi tối)..."
              required
              className="flex-1 bg-surface-container-low border border-outline-variant/70 px-3 py-2 text-xs text-on-surface focus:outline-none focus:border-primary"
            />
            <select
              value={newJlpt}
              onChange={(e) => setNewJlpt(e.target.value)}
              className="bg-surface-container-low border border-outline-variant/70 px-3 py-2 text-xs text-on-surface"
            >
              {['ALL', 'STARTER', 'N5', 'N4', 'N3', 'N2', 'N1'].map((lv) => (
                <option key={lv} value={lv}>
                  {lv === 'ALL' ? 'Mọi cấp độ' : lv}
                </option>
              ))}
            </select>
          </div>
          <textarea
            value={newDesc}
            onChange={(e) => setNewDesc(e.target.value)}
            rows={2}
            placeholder="Mô tả ngắn chủ đề thảo luận của nhóm..."
            className="w-full bg-surface-container-low border border-outline-variant/70 px-3 py-2 text-xs text-on-surface focus:outline-none focus:border-primary"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="px-3 py-1.5 text-xs text-on-surface-variant cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 bg-primary text-on-primary text-xs font-bold cursor-pointer"
            >
              Tạo nhóm
            </button>
          </div>
        </form>
      )}

      <div
        className="bg-surface-container-lowest border border-outline-variant/70 p-4 space-y-3"
        style={{ borderRadius: '4px' }}
      >
        <div className="flex items-center gap-2 text-sm font-bold text-on-surface font-serif">
          <UsersRound size={16} className="text-emerald-600" />
          <span>Nhóm học tiếng Nhật ({groups.length})</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {groups.map((g) => (
            <div
              key={g.id}
              className="p-3.5 border border-outline-variant/50 bg-surface-container-low/40 flex flex-col justify-between gap-3"
              style={{ borderRadius: '4px' }}
            >
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-on-surface">{g.name}</span>
                  <span className="px-1.5 py-0.5 text-[10px] font-mono font-bold bg-primary/10 text-primary shrink-0">
                    {g.jlpt}
                  </span>
                </div>
                <p className="text-[11px] text-on-surface-variant leading-relaxed">{g.desc}</p>
              </div>
              <div className="flex items-center justify-between pt-1 border-t border-outline-variant/30">
                <span className="text-[11px] text-outline font-mono">{g.members} thành viên</span>
                <button
                  type="button"
                  onClick={() => toggleJoin(g.id)}
                  className={`px-3 py-1 text-[11px] font-bold cursor-pointer ${
                    g.joined
                      ? 'bg-emerald-500/15 text-emerald-700 border border-emerald-500/30'
                      : 'bg-primary text-on-primary'
                  }`}
                  style={{ borderRadius: '3px' }}
                >
                  {g.joined ? 'Đã tham gia' : 'Tham gia'}
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
