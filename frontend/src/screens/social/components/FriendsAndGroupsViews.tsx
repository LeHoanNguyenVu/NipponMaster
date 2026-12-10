import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Loader2,
  Plus,
  Search,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  UsersRound,
  X,
} from 'lucide-react';
import {
  socialApi,
  type FriendUser,
  type SocialAuthor,
  type StudyGroup,
} from '../../../api/socialApi';

interface FriendsHubViewProps {
  onBackToFeed: () => void;
  onSelectAuthor: (author: SocialAuthor) => void;
  onFriendsChanged?: () => void;
}

interface GroupsHubViewProps {
  onBackToFeed: () => void;
}

function toAuthor(u: FriendUser): SocialAuthor {
  return {
    id: u.id,
    fullName: u.fullName,
    avatarUrl: u.avatarUrl,
    jlptLevel: u.jlptLevel,
    role: u.role,
  };
}

function UserAvatar({ u }: { u: FriendUser }) {
  return (
    <div className="relative shrink-0">
      {u.avatarUrl ? (
        <img
          src={u.avatarUrl}
          alt={u.fullName}
          className="w-10 h-10 rounded-full object-cover border border-outline-variant/60"
        />
      ) : (
        <div className="w-10 h-10 rounded-full bg-primary/15 text-primary font-bold flex items-center justify-center font-serif">
          {(u.fullName || 'U')[0]?.toUpperCase()}
        </div>
      )}
      <span
        className={`absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 border-surface-container-lowest ${
          u.online ? 'bg-emerald-500' : 'bg-outline/40'
        }`}
        title={u.online ? 'Đang hoạt động' : 'Ngoại tuyến'}
      />
    </div>
  );
}

export function FriendsHubView({
  onBackToFeed,
  onSelectAuthor,
  onFriendsChanged,
}: FriendsHubViewProps) {
  const [friends, setFriends] = useState<FriendUser[]>([]);
  const [incoming, setIncoming] = useState<FriendUser[]>([]);
  const [outgoing, setOutgoing] = useState<FriendUser[]>([]);
  const [suggestions, setSuggestions] = useState<FriendUser[]>([]);
  const [searchResults, setSearchResults] = useState<FriendUser[] | null>(null);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [fr, reqs, sugg] = await Promise.all([
        socialApi.listFriends(),
        socialApi.listFriendRequests(),
        socialApi.listSuggestions(8),
      ]);
      setFriends(fr);
      setIncoming(reqs.incoming);
      setOutgoing(reqs.outgoing);
      setSuggestions(sugg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) {
      setSearchResults(null);
      return;
    }
    const res = await socialApi.searchUsers(query.trim());
    setSearchResults(res);
  };

  const runAction = async (userId: number, fn: () => Promise<void>) => {
    setBusyId(userId);
    try {
      await fn();
      await loadAll();
      if (query.trim()) {
        setSearchResults(await socialApi.searchUsers(query.trim()));
      }
      onFriendsChanged?.();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBackToFeed}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-on-surface-variant hover:text-primary cursor-pointer"
        >
          <ArrowLeft size={14} />
          <span>Quay lại Bảng tin</span>
        </button>

        <form onSubmit={handleSearch} className="relative w-full sm:w-64">
          <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-outline" />
          <input
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              if (!e.target.value.trim()) setSearchResults(null);
            }}
            placeholder="Tìm người học theo tên, JLPT..."
            className="w-full bg-surface-container-lowest border border-outline-variant/70 pl-8 pr-7 py-1.5 text-xs text-on-surface focus:outline-none focus:border-primary"
            style={{ borderRadius: '4px' }}
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setSearchResults(null);
              }}
              aria-label="Xóa tìm kiếm"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-outline hover:text-on-surface cursor-pointer"
            >
              <X size={12} />
            </button>
          )}
        </form>
      </div>

      {/* Kết quả tìm kiếm người học */}
      {searchResults !== null && (
        <div
          className="bg-surface-container-lowest border border-primary/35 p-4 space-y-3"
          style={{ borderRadius: '4px' }}
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-on-surface font-serif">
              Kết quả tìm kiếm "{query}" ({searchResults.length})
            </h3>
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setSearchResults(null);
              }}
              className="text-xs text-primary font-semibold hover:underline cursor-pointer"
            >
              Đóng
            </button>
          </div>
          {searchResults.length === 0 ? (
            <p className="text-xs text-outline">Không tìm thấy người học phù hợp.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {searchResults.map((u) => (
                <div
                  key={u.id}
                  className="p-3 border border-outline-variant/50 bg-surface-container-low/40 flex items-center justify-between gap-2"
                  style={{ borderRadius: '4px' }}
                >
                  <button
                    type="button"
                    onClick={() => onSelectAuthor(toAuthor(u))}
                    className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
                  >
                    <UserAvatar u={u} />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-on-surface truncate hover:text-primary">
                        {u.fullName}
                      </p>
                      <p className="text-[10px] font-mono text-outline">{u.jlptLevel || 'STARTER'}</p>
                    </div>
                  </button>

                  {u.friendshipStatus === 'NONE' && (
                    <button
                      type="button"
                      disabled={busyId === u.id}
                      onClick={() => runAction(u.id, () => socialApi.sendFriendRequest(u.id))}
                      className="px-2.5 py-1.5 bg-primary text-on-primary text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                      style={{ borderRadius: '3px' }}
                    >
                      <UserPlus size={12} /> Kết bạn
                    </button>
                  )}
                  {u.friendshipStatus === 'PENDING_SENT' && (
                    <button
                      type="button"
                      disabled={busyId === u.id}
                      onClick={() => runAction(u.id, () => socialApi.removeOrCancelFriend(u.id))}
                      className="px-2.5 py-1.5 bg-surface-container text-on-surface-variant border border-outline-variant text-[11px] font-bold cursor-pointer shrink-0"
                      style={{ borderRadius: '3px' }}
                    >
                      Hủy lời mời
                    </button>
                  )}
                  {u.friendshipStatus === 'PENDING_RECEIVED' && (
                    <button
                      type="button"
                      disabled={busyId === u.id}
                      onClick={() => runAction(u.id, () => socialApi.acceptFriendRequest(u.id))}
                      className="px-2.5 py-1.5 bg-emerald-600 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                      style={{ borderRadius: '3px' }}
                    >
                      <Check size={12} /> Chấp nhận
                    </button>
                  )}
                  {u.friendshipStatus === 'ACCEPTED' && (
                    <span className="px-2 py-1 text-[10px] font-bold text-emerald-700 bg-emerald-500/12 border border-emerald-500/25 inline-flex items-center gap-1 shrink-0">
                      <UserCheck size={11} /> Bạn bè
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {loading ? (
        <div className="py-10 flex items-center justify-center gap-2 text-xs text-outline">
          <Loader2 size={18} className="animate-spin text-primary" />
          <span>Đang tải danh sách kết nối...</span>
        </div>
      ) : (
        <>
          {/* Lời mời kết bạn đang chờ */}
          {incoming.length > 0 && (
            <div
              className="bg-surface-container-lowest border border-primary/35 p-4 space-y-3"
              style={{ borderRadius: '4px' }}
            >
              <h3 className="text-sm font-bold text-primary font-serif">
                Lời mời kết bạn ({incoming.length})
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {incoming.map((u) => (
                  <div
                    key={u.id}
                    className="p-3 border border-outline-variant/50 bg-surface-container-low/50 flex items-center justify-between gap-2"
                    style={{ borderRadius: '4px' }}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectAuthor(toAuthor(u))}
                      className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
                    >
                      <UserAvatar u={u} />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-on-surface truncate hover:text-primary">
                          {u.fullName}
                        </p>
                        <p className="text-[10px] font-mono text-outline">{u.jlptLevel || 'STARTER'}</p>
                      </div>
                    </button>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={busyId === u.id}
                        onClick={() => runAction(u.id, () => socialApi.acceptFriendRequest(u.id))}
                        className="px-2.5 py-1.5 bg-primary text-on-primary text-[11px] font-bold cursor-pointer"
                        style={{ borderRadius: '3px' }}
                      >
                        Chấp nhận
                      </button>
                      <button
                        type="button"
                        disabled={busyId === u.id}
                        onClick={() => runAction(u.id, () => socialApi.removeOrCancelFriend(u.id))}
                        className="px-2 py-1.5 bg-surface-container text-on-surface-variant text-[11px] font-semibold cursor-pointer"
                        style={{ borderRadius: '3px' }}
                      >
                        Xóa
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Danh sách bạn bè thật */}
          <div
            className="bg-surface-container-lowest border border-outline-variant/70 p-4 space-y-3"
            style={{ borderRadius: '4px' }}
          >
            <div className="flex items-center gap-2 text-sm font-bold text-on-surface font-serif">
              <Users size={16} className="text-sky-600" />
              <span>Bạn bè của bạn ({friends.length})</span>
            </div>
            {friends.length === 0 ? (
              <p className="text-xs text-outline">
                Bạn chưa kết bạn với ai. Hãy gửi lời mời cho các Study Buddy bên dưới để cùng học nhé!
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {friends.map((f) => (
                  <div
                    key={f.id}
                    className="p-3 border border-outline-variant/50 bg-surface-container-low/60 flex items-center justify-between gap-2"
                    style={{ borderRadius: '4px' }}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectAuthor(toAuthor(f))}
                      className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
                    >
                      <UserAvatar u={f} />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-bold text-on-surface truncate hover:text-primary">
                            {f.fullName}
                          </span>
                          <span className="px-1.5 py-0.2 text-[10px] font-mono font-bold bg-primary/10 text-primary">
                            {f.jlptLevel || 'STARTER'}
                          </span>
                        </div>
                        <p className="text-[11px] text-outline mt-0.5 truncate">
                          {f.online ? 'Đang trực tuyến' : f.bio || 'Bạn học cùng hệ thống'}
                        </p>
                      </div>
                    </button>
                    <button
                      type="button"
                      disabled={busyId === f.id}
                      onClick={() => {
                        if (window.confirm(`Hủy kết bạn với ${f.fullName}?`)) {
                          runAction(f.id, () => socialApi.removeOrCancelFriend(f.id));
                        }
                      }}
                      title="Hủy kết bạn"
                      className="p-1.5 text-outline hover:text-rose-600 hover:bg-rose-500/10 cursor-pointer shrink-0"
                    >
                      <UserMinus size={14} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Lời mời đã gửi */}
          {outgoing.length > 0 && (
            <div
              className="bg-surface-container-lowest border border-outline-variant/60 p-4 space-y-2.5"
              style={{ borderRadius: '4px' }}
            >
              <h3 className="text-xs font-bold uppercase tracking-wider text-outline">
                Lời mời đã gửi ({outgoing.length})
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {outgoing.map((u) => (
                  <div
                    key={u.id}
                    className="p-2.5 border border-outline-variant/40 bg-surface-container-low/40 flex items-center justify-between gap-2"
                    style={{ borderRadius: '4px' }}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectAuthor(toAuthor(u))}
                      className="flex items-center gap-2 min-w-0 text-left cursor-pointer"
                    >
                      <UserAvatar u={u} />
                      <span className="text-xs font-bold text-on-surface truncate hover:text-primary">
                        {u.fullName}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={busyId === u.id}
                      onClick={() => runAction(u.id, () => socialApi.removeOrCancelFriend(u.id))}
                      className="px-2.5 py-1 text-[11px] font-semibold bg-surface-container text-on-surface-variant hover:text-rose-600 cursor-pointer shrink-0"
                    >
                      Hủy lời mời
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Gợi ý Study Buddy cùng cấp độ JLPT */}
          <div
            className="bg-surface-container-lowest border border-outline-variant/70 p-4 space-y-3"
            style={{ borderRadius: '4px' }}
          >
            <h3 className="text-sm font-bold text-on-surface font-serif">
              Gợi ý Study Buddy cùng cấp độ
            </h3>
            {suggestions.length === 0 ? (
              <p className="text-xs text-outline">Hiện chưa có thêm gợi ý mới.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {suggestions.map((u) => (
                  <div
                    key={u.id}
                    className="p-3 border border-outline-variant/50 bg-surface-container-low/40 flex items-center justify-between gap-2.5"
                    style={{ borderRadius: '4px' }}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectAuthor(toAuthor(u))}
                      className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
                    >
                      <UserAvatar u={u} />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-bold text-on-surface truncate hover:text-primary">
                            {u.fullName}
                          </span>
                          <span className="px-1.5 py-0.2 text-[10px] font-mono font-bold bg-surface-container text-on-surface-variant">
                            {u.jlptLevel || 'STARTER'}
                          </span>
                        </div>
                        <p className="text-[11px] text-on-surface-variant mt-0.5 line-clamp-1">
                          {u.bio || (u.role === 'TEACHER' ? 'Giảng viên NipponMaster' : 'Học viên tiếng Nhật')}
                        </p>
                      </div>
                    </button>
                    <button
                      type="button"
                      disabled={busyId === u.id}
                      onClick={() => runAction(u.id, () => socialApi.sendFriendRequest(u.id))}
                      className="px-2.5 py-1.5 bg-primary text-on-primary text-[11px] font-bold shrink-0 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      style={{ borderRadius: '3px' }}
                    >
                      <UserPlus size={12} />
                      <span>Kết bạn</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

export function GroupsHubView({ onBackToFeed }: GroupsHubViewProps) {
  const [groups, setGroups] = useState<StudyGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('');
  const [newJlpt, setNewJlpt] = useState('N3');
  const [newDesc, setNewDesc] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    socialApi
      .listGroups()
      .then((list) => {
        if (active) setGroups(list);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const toggleJoin = async (g: StudyGroup) => {
    if (g.owner) return;
    setBusyId(g.id);
    setError(null);
    try {
      const updated = g.joined ? await socialApi.leaveGroup(g.id) : await socialApi.joinGroup(g.id);
      setGroups((prev) => prev.map((item) => (item.id === g.id ? updated : item)));
    } catch (err: any) {
      setError(err?.message || 'Không thể cập nhật thành viên nhóm.');
    } finally {
      setBusyId(null);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const created = await socialApi.createGroup({
        name: newName.trim(),
        jlptTag: newJlpt,
        description: newDesc.trim() || undefined,
      });
      setGroups((prev) => [created, ...prev]);
      setNewName('');
      setNewDesc('');
      setShowCreate(false);
    } catch (err: any) {
      setError(err?.message || 'Không thể tạo nhóm mới.');
    } finally {
      setSubmitting(false);
    }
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

      {error && (
        <div className="p-2.5 bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700">
          {error}
        </div>
      )}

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
              maxLength={120}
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
            maxLength={400}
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
              disabled={submitting || !newName.trim()}
              className="px-4 py-1.5 bg-primary text-on-primary text-xs font-bold cursor-pointer disabled:opacity-45"
            >
              {submitting ? 'Đang tạo...' : 'Tạo nhóm'}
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

        {loading ? (
          <div className="py-8 flex items-center justify-center gap-2 text-xs text-outline">
            <Loader2 size={16} className="animate-spin text-primary" />
            <span>Đang tải nhóm học...</span>
          </div>
        ) : (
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
                      {g.jlptTag}
                    </span>
                  </div>
                  <p className="text-[11px] text-on-surface-variant leading-relaxed">
                    {g.description || 'Cộng đồng thảo luận học tiếng Nhật.'}
                  </p>
                </div>
                <div className="flex items-center justify-between pt-1 border-t border-outline-variant/30">
                  <span className="text-[11px] text-outline font-mono">
                    {g.memberCount} thành viên · {g.creatorName}
                  </span>
                  {g.owner ? (
                    <span className="px-2.5 py-1 text-[10px] font-bold bg-primary/10 text-primary border border-primary/25">
                      Trưởng nhóm
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={busyId === g.id}
                      onClick={() => toggleJoin(g)}
                      className={`px-3 py-1 text-[11px] font-bold cursor-pointer disabled:opacity-50 ${
                        g.joined
                          ? 'bg-emerald-500/15 text-emerald-700 border border-emerald-500/30'
                          : 'bg-primary text-on-primary'
                      }`}
                      style={{ borderRadius: '3px' }}
                    >
                      {g.joined ? 'Đã tham gia' : 'Tham gia'}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
