import { useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowRight,
  Check,
  Clock,
  Hash,
  Loader2,
  MessageCircle,
  Newspaper,
  Plus,
  UserPlus,
  Users,
  UsersRound,
  X,
} from 'lucide-react';
import type { ScreenType } from '../../../App';
import type { ReadingArticleCard } from '../../../api/readingApi';
import type { ChatRoom, FriendUser, SocialAuthor } from '../../../api/socialApi';
import MiniCalendarWidget from '../../../components/calendar/MiniCalendarWidget';

interface RightSocialRailProps {
  recommendedArticle: ReadingArticleCard | null;
  activeJlpt: string | null;
  friends: FriendUser[];
  incomingRequests: FriendUser[];
  chatRooms: ChatRoom[];
  unreadByKey: Record<string, number>;
  onSelectJlpt: (jlpt: string | null) => void;
  onOpenFriends: () => void;
  onSelectAuthor: (author: SocialAuthor) => void;
  onOpenChat: (friend: FriendUser) => void;
  onOpenRoomChat: (room: ChatRoom) => void;
  onCreateChatRoom: (name: string, memberIds: number[]) => Promise<void>;
  onAcceptRequest: (userId: number) => Promise<void>;
  onDeclineRequest: (userId: number) => Promise<void>;
  onNavigate: (screen: ScreenType) => void;
}

const JLPT_CHIPS = ['STARTER', 'N5', 'N4', 'N3', 'N2', 'N1'];

function toAuthor(u: FriendUser): SocialAuthor {
  return {
    id: u.id,
    fullName: u.fullName,
    avatarUrl: u.avatarUrl,
    jlptLevel: u.jlptLevel,
    role: u.role,
  };
}

export default function RightSocialRail({
  recommendedArticle,
  activeJlpt,
  friends,
  incomingRequests,
  chatRooms,
  unreadByKey,
  onSelectJlpt,
  onOpenFriends,
  onSelectAuthor,
  onOpenChat,
  onOpenRoomChat,
  onCreateChatRoom,
  onAcceptRequest,
  onDeclineRequest,
  onNavigate,
}: RightSocialRailProps) {
  const [busyId, setBusyId] = useState<number | null>(null);
  const [showCreateRoom, setShowCreateRoom] = useState(false);
  const [roomName, setRoomName] = useState('');
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [creatingRoom, setCreatingRoom] = useState(false);
  const [roomError, setRoomError] = useState<string | null>(null);

  const sortedFriends = [...friends]
    .sort((a, b) => Number(b.online) - Number(a.online))
    .slice(0, 8);
  const onlineCount = friends.filter((f) => f.online).length;

  const handleRequestAction = async (userId: number, action: 'accept' | 'decline') => {
    setBusyId(userId);
    try {
      if (action === 'accept') await onAcceptRequest(userId);
      else await onDeclineRequest(userId);
    } finally {
      setBusyId(null);
    }
  };

  const toggleMember = (id: number) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleCreateRoomSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roomName.trim()) {
      setRoomError('Vui lòng nhập tên nhóm chat');
      return;
    }
    if (selectedIds.length === 0) {
      setRoomError('Chọn ít nhất 1 người bạn để tạo nhóm chat');
      return;
    }
    setCreatingRoom(true);
    setRoomError(null);
    try {
      await onCreateChatRoom(roomName.trim(), selectedIds);
      setRoomName('');
      setSelectedIds([]);
      setShowCreateRoom(false);
    } catch (err: any) {
      setRoomError(err?.response?.data?.message || 'Không thể tạo nhóm chat lúc này');
    } finally {
      setCreatingRoom(false);
    }
  };

  return (
    <>
      <aside className="space-y-3.5 sticky top-4">
        {/* 0. Box Lịch học (chấm đỏ khi có buổi học/lịch dạy trong ngày) */}
        <MiniCalendarWidget compact title="Lịch học" />

        {/* 1. Bài báo Luyện Đọc gợi ý hôm nay */}
        {recommendedArticle && (
          <div
            data-testid="recommended-reading-banner"
            className="bg-surface-container-lowest border border-outline-variant/60 border-t-2 border-t-primary shadow-flat-sm p-3.5 space-y-2"
            style={{ borderRadius: '4px' }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-widest text-primary">
                <Newspaper size={13} />
                Đọc báo hôm nay
              </span>
              <span className="px-1.5 py-0.5 text-[10px] font-mono font-bold bg-primary/10 text-primary border border-primary/25">
                {recommendedArticle.jlptLevel}
              </span>
            </div>

            <h3 className="font-jp text-sm font-bold text-on-surface leading-snug line-clamp-2">
              {recommendedArticle.titleJa}
            </h3>
            {recommendedArticle.titleVi && (
              <p className="text-xs text-on-surface-variant line-clamp-2 leading-relaxed">
                {recommendedArticle.titleVi}
              </p>
            )}

            <div className="flex items-center justify-between pt-1">
              <span className="inline-flex items-center gap-1 text-[11px] text-outline">
                <Clock size={12} />
                {recommendedArticle.estimatedMinutes} phút đọc
              </span>
              <button
                type="button"
                onClick={() => {
                  try {
                    sessionStorage.setItem(
                      'nippon_reading_open_version',
                      String(recommendedArticle.versionId)
                    );
                  } catch {}
                  onNavigate('reading');
                }}
                className="inline-flex items-center gap-1 text-xs font-bold text-primary hover:underline cursor-pointer"
              >
                <span>Đọc ngay</span>
                <ArrowRight size={13} />
              </button>
            </div>
          </div>
        )}

        {/* 2. Lọc nhanh theo Cấp độ JLPT */}
        <div
          className="bg-surface-container-lowest border border-outline-variant/60 shadow-flat-sm p-3.5 space-y-2.5"
          style={{ borderRadius: '4px' }}
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-outline font-serif">
              <Hash size={13} className="text-primary" />
              Lọc theo cấp độ
            </span>
            {activeJlpt && (
              <button
                type="button"
                onClick={() => onSelectJlpt(null)}
                className="text-[11px] text-primary hover:underline cursor-pointer font-semibold"
              >
                Bỏ lọc
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {JLPT_CHIPS.map((lv) => {
              const active = activeJlpt === lv;
              return (
                <button
                  key={lv}
                  type="button"
                  onClick={() => onSelectJlpt(active ? null : lv)}
                  className={`px-2 py-1 text-xs font-mono font-bold border transition-colors cursor-pointer ${
                    active
                      ? 'bg-primary text-on-primary border-primary'
                      : 'bg-surface-container-low text-on-surface-variant border-outline-variant/60 hover:border-primary hover:text-primary'
                  }`}
                  style={{ borderRadius: '3px' }}
                >
                  #{lv}
                </button>
              );
            })}
          </div>
        </div>

        {/* 3. Lời mời kết bạn đến (nếu có) */}
        {incomingRequests.length > 0 && (
          <div
            className="bg-surface-container-lowest border border-outline-variant/60 shadow-flat-sm p-3.5 space-y-2.5"
            style={{ borderRadius: '4px' }}
          >
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-primary font-serif">
                <UserPlus size={13} />
                Lời mời ({incomingRequests.length})
              </span>
              <button
                type="button"
                onClick={onOpenFriends}
                className="text-[11px] font-bold text-primary hover:underline cursor-pointer"
              >
                Xem tất cả
              </button>
            </div>
            <ul className="space-y-2">
              {incomingRequests.slice(0, 3).map((req) => (
                <li key={req.id} className="space-y-1.5">
                  <button
                    type="button"
                    onClick={() => onSelectAuthor(toAuthor(req))}
                    className="w-full flex items-center gap-2 text-left cursor-pointer hover:opacity-85"
                  >
                    {req.avatarUrl ? (
                      <img
                        src={req.avatarUrl}
                        alt={req.fullName}
                        className="w-8 h-8 rounded-full object-cover shrink-0"
                      />
                    ) : (
                      <div className="w-8 h-8 rounded-full bg-primary/12 text-primary font-bold text-xs flex items-center justify-center font-serif shrink-0">
                        {(req.fullName || 'U')[0].toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-on-surface truncate">{req.fullName}</p>
                      <p className="text-[10px] text-outline font-mono">{req.jlptLevel || 'N5'}</p>
                    </div>
                  </button>
                  <div className="flex items-center gap-1.5 pl-10">
                    <button
                      type="button"
                      disabled={busyId === req.id}
                      onClick={() => handleRequestAction(req.id, 'accept')}
                      className="flex-1 inline-flex items-center justify-center gap-1 py-1 text-[11px] font-bold bg-primary text-on-primary cursor-pointer disabled:opacity-50"
                      style={{ borderRadius: '3px' }}
                    >
                      <Check size={12} />
                      <span>Chấp nhận</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyId === req.id}
                      onClick={() => handleRequestAction(req.id, 'decline')}
                      className="px-2 py-1 text-[11px] font-bold border border-outline-variant/70 text-on-surface-variant hover:bg-surface-container cursor-pointer disabled:opacity-50"
                      style={{ borderRadius: '3px' }}
                      aria-label="Từ chối"
                    >
                      <X size={12} />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* 4. Danh sách Bạn bè thật từ DB + Trạng thái Online Redis + Chấm đỏ tin nhắn */}
        <div
          className="bg-surface-container-lowest border border-outline-variant/60 shadow-flat-sm p-3.5 space-y-2.5"
          style={{ borderRadius: '4px' }}
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-outline font-serif">
              <Users size={13} className="text-emerald-600" />
              Bạn bè {onlineCount > 0 ? `(${onlineCount} online)` : ''}
            </span>
            <button
              type="button"
              onClick={onOpenFriends}
              className="text-[11px] font-bold text-primary hover:underline cursor-pointer"
            >
              Xem tất cả
            </button>
          </div>

          {sortedFriends.length === 0 ? (
            <div className="py-3 text-center space-y-2">
              <p className="text-xs text-outline">
                Chưa có bạn học nào. Kết nối Study Buddy để cùng ôn JLPT nhé!
              </p>
              <button
                type="button"
                onClick={onOpenFriends}
                className="px-3 py-1.5 text-xs font-bold bg-primary/10 text-primary border border-primary/25 hover:bg-primary hover:text-on-primary transition-colors cursor-pointer"
                style={{ borderRadius: '3px' }}
              >
                Tìm bạn học
              </button>
            </div>
          ) : (
            <ul className="space-y-1">
              {sortedFriends.map((f) => {
                const dmUnread = unreadByKey[`dm:${f.id}`] || 0;
                return (
                  <li key={f.id} className="flex items-center gap-1 group">
                    <button
                      type="button"
                      onClick={() => onSelectAuthor(toAuthor(f))}
                      className="flex-1 min-w-0 flex items-center gap-2.5 px-2 py-1.5 hover:bg-surface-container transition-colors cursor-pointer text-left"
                      style={{ borderRadius: '4px' }}
                    >
                      <div className="relative shrink-0">
                        {f.avatarUrl ? (
                          <img
                            src={f.avatarUrl}
                            alt={f.fullName}
                            className="w-8 h-8 rounded-full object-cover"
                          />
                        ) : (
                          <div className="w-8 h-8 rounded-full bg-primary/12 text-primary font-bold text-xs flex items-center justify-center font-serif">
                            {(f.fullName || 'U')[0].toUpperCase()}
                          </div>
                        )}
                        <span
                          className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full border-2 border-surface-container-lowest ${
                            f.online ? 'bg-emerald-500' : 'bg-outline/40'
                          }`}
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-on-surface truncate">{f.fullName}</p>
                        <p className="text-[10px] text-outline font-mono">
                          {f.jlptLevel || 'N5'} · {f.online ? 'Đang hoạt động' : 'Ngoại tuyến'}
                        </p>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenChat(f)}
                      aria-label={`Nhắn tin cho ${f.fullName}`}
                      title="Nhắn tin 1-1"
                      className="relative p-1.5 text-outline hover:text-primary hover:bg-primary/10 transition-colors cursor-pointer shrink-0"
                      style={{ borderRadius: '4px' }}
                    >
                      <MessageCircle size={15} />
                      {dmUnread > 0 && (
                        <span
                          aria-label={`${dmUnread} tin nhắn chưa đọc`}
                          className="absolute top-0.5 right-0.5 w-2.5 h-2.5 rounded-full bg-rose-600 ring-2 ring-surface-container-lowest"
                        />
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* 5. Nhóm chat nhiều người */}
        <div
          className="bg-surface-container-lowest border border-outline-variant/60 shadow-flat-sm p-3.5 space-y-2.5"
          style={{ borderRadius: '4px' }}
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-outline font-serif">
              <UsersRound size={13} className="text-primary" />
              Nhóm chat
            </span>
            <button
              type="button"
              onClick={() => {
                setRoomError(null);
                setRoomName('');
                setSelectedIds([]);
                setShowCreateRoom(true);
              }}
              className="inline-flex items-center gap-0.5 text-[11px] font-bold text-primary hover:underline cursor-pointer"
            >
              <Plus size={12} />
              <span>Tạo nhóm</span>
            </button>
          </div>

          {chatRooms.length === 0 ? (
            <p className="text-xs text-outline py-1">
              Chưa có nhóm chat nào. Bấm <strong>+ Tạo nhóm</strong> để trò chuyện cùng nhiều bạn học!
            </p>
          ) : (
            <ul className="space-y-1">
              {chatRooms.map((room) => {
                const roomUnread = unreadByKey[`room:${room.id}`] || 0;
                return (
                  <li key={room.id}>
                    <button
                      type="button"
                      onClick={() => onOpenRoomChat(room)}
                      className="w-full flex items-center gap-2.5 px-2 py-1.5 hover:bg-surface-container transition-colors cursor-pointer text-left"
                      style={{ borderRadius: '4px' }}
                    >
                      <div className="relative w-8 h-8 rounded-full bg-primary/12 text-primary flex items-center justify-center shrink-0">
                        <UsersRound size={15} />
                        {roomUnread > 0 && (
                          <span
                            aria-label={`${roomUnread} tin nhắn nhóm chưa đọc`}
                            className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-rose-600 ring-2 ring-surface-container-lowest"
                          />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-on-surface truncate">{room.name}</p>
                        <p className="text-[10px] text-outline truncate">
                          {room.lastMessage
                            ? `${room.lastSenderName ? `${room.lastSenderName}: ` : ''}${room.lastMessage}`
                            : `${room.memberCount} thành viên`}
                        </p>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </aside>

      {/* Modal tạo nhóm chat mới (Portal) */}
      {showCreateRoom &&
        createPortal(
          <div
            className="fixed inset-0 z-[200] bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => !creatingRoom && setShowCreateRoom(false)}
            role="dialog"
            aria-modal="true"
            aria-label="Tạo nhóm chat mới"
          >
            <form
              onSubmit={handleCreateRoomSubmit}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-surface-container-lowest border border-outline-variant shadow-2xl overflow-hidden"
              style={{ borderRadius: '6px' }}
            >
              <div className="flex items-center justify-between px-4 py-3 border-b border-outline-variant/60">
                <div className="flex items-center gap-2">
                  <UsersRound size={16} className="text-primary" />
                  <h3 className="text-sm font-bold text-on-surface font-serif">
                    Tạo nhóm chat mới
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowCreateRoom(false)}
                  aria-label="Đóng"
                  className="p-1 text-outline hover:text-on-surface cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="p-4 space-y-3">
                <div>
                  <label className="block text-xs font-bold text-on-surface mb-1">
                    Tên nhóm chat
                  </label>
                  <input
                    type="text"
                    value={roomName}
                    onChange={(e) => setRoomName(e.target.value)}
                    maxLength={100}
                    autoFocus
                    placeholder="VD: Team Luyện Thi N3 Tháng 12..."
                    className="w-full bg-surface-container-low border border-outline-variant/70 px-3 py-2 text-xs text-on-surface focus:outline-none focus:border-primary"
                    style={{ borderRadius: '4px' }}
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-on-surface mb-1.5">
                    Chọn bạn bè tham gia ({selectedIds.length} đã chọn)
                  </label>
                  {friends.length === 0 ? (
                    <p className="text-xs text-outline bg-surface-container-low p-3 border border-outline-variant/50">
                      Bạn cần kết bạn với ít nhất 1 học viên trước khi tạo nhóm chat.
                    </p>
                  ) : (
                    <div className="max-h-52 overflow-y-auto border border-outline-variant/60 divide-y divide-outline-variant/30">
                      {friends.map((f) => {
                        const checked = selectedIds.includes(f.id);
                        return (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => toggleMember(f.id)}
                            className={`w-full flex items-center justify-between gap-2.5 px-3 py-2 text-left transition-colors cursor-pointer ${
                              checked ? 'bg-primary/10' : 'hover:bg-surface-container'
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              {f.avatarUrl ? (
                                <img
                                  src={f.avatarUrl}
                                  alt={f.fullName}
                                  className="w-7 h-7 rounded-full object-cover shrink-0"
                                />
                              ) : (
                                <div className="w-7 h-7 rounded-full bg-primary/12 text-primary font-bold text-xs flex items-center justify-center shrink-0">
                                  {(f.fullName || 'U')[0].toUpperCase()}
                                </div>
                              )}
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-on-surface truncate">
                                  {f.fullName}
                                </p>
                                <p className="text-[10px] text-outline font-mono">
                                  {f.jlptLevel || 'N5'}
                                </p>
                              </div>
                            </div>
                            <span
                              className={`w-5 h-5 rounded flex items-center justify-center border shrink-0 ${
                                checked
                                  ? 'bg-primary border-primary text-on-primary'
                                  : 'border-outline-variant'
                              }`}
                            >
                              {checked && <Check size={12} />}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {roomError && <p className="text-xs text-rose-600 font-medium">{roomError}</p>}

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowCreateRoom(false)}
                    className="px-3 py-1.5 text-xs font-bold text-on-surface-variant hover:bg-surface-container cursor-pointer"
                    style={{ borderRadius: '3px' }}
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    disabled={creatingRoom || friends.length === 0}
                    className="px-4 py-1.5 text-xs font-bold bg-primary text-on-primary hover:opacity-95 cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5"
                    style={{ borderRadius: '3px' }}
                  >
                    {creatingRoom && <Loader2 size={13} className="animate-spin" />}
                    <span>Tạo nhóm chat</span>
                  </button>
                </div>
              </div>
            </form>
          </div>,
          document.body
        )}
    </>
  );
}
