import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  Check,
  Flame,
  Image as ImageIcon,
  Loader2,
  Mail,
  Pencil,
  Target,
  User as UserIcon,
} from 'lucide-react';
import { socialApi, type SocialAuthor, type SocialMediaItem, type SocialPost } from '../../../api/socialApi';
import { useAuthStore, resolveUserAvatar } from '../../../store/useAuthStore';
import type { StreakState } from '../../../utils/streakManager';
import PostComposer from './PostComposer';
import PostCard from './PostCard';
import ImageLightboxModal from './ImageLightboxModal';

interface UserProfileViewProps {
  viewingAuthor?: SocialAuthor | null; // null = trang cá nhân của chính user đang đăng nhập
  streakState: StreakState;
  onBackToFeed: () => void;
  onSelectAuthor: (author: SocialAuthor) => void;
}

type ProfileTab = 'posts' | 'photos' | 'about';

interface LocalProfileExtras {
  coverUrl?: string;
  bio?: string;
  studyGoal?: string;
}

function getExtrasKey(userId?: number) {
  return `nippon_social_profile_extras_${userId || 'me'}`;
}

function loadProfileExtras(userId?: number): LocalProfileExtras {
  try {
    const raw = localStorage.getItem(getExtrasKey(userId));
    if (raw) return JSON.parse(raw);
  } catch {}
  return {};
}

export default function UserProfileView({
  viewingAuthor,
  streakState,
  onBackToFeed,
  onSelectAuthor,
}: UserProfileViewProps) {
  const { user, updateUserAvatar } = useAuthStore();
  const isSelf = !viewingAuthor || viewingAuthor.id === user?.id;
  const profileId = isSelf ? user?.id : viewingAuthor?.id;
  const displayName = isSelf
    ? user?.fullName || user?.username || 'Học viên'
    : viewingAuthor?.fullName || 'Thành viên';
  const avatarUrl = isSelf ? resolveUserAvatar(user) : viewingAuthor?.avatarUrl;
  const jlptLevel = (isSelf ? user?.jlptLevel : viewingAuthor?.jlptLevel) || 'STARTER';
  const roleLabel = isSelf ? user?.role : viewingAuthor?.role;

  const [activeTab, setActiveTab] = useState<ProfileTab>('posts');
  const [extras, setExtras] = useState<LocalProfileExtras>(() => loadProfileExtras(profileId));
  const [editingBio, setEditingBio] = useState(false);
  const [bioDraft, setBioDraft] = useState(extras.bio || '');
  const [goalDraft, setGoalDraft] = useState(extras.studyGoal || '');

  const [posts, setPosts] = useState<SocialPost[]>([]);
  const [loadingPosts, setLoadingPosts] = useState(true);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);

  const coverInputRef = useRef<HTMLInputElement>(null);
  const avatarInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const loaded = loadProfileExtras(profileId);
    setExtras(loaded);
    setBioDraft(loaded.bio || '');
    setGoalDraft(loaded.studyGoal || '');
    setActiveTab('posts');
  }, [profileId]);

  const fetchProfilePosts = async () => {
    if (!profileId) return;
    setLoadingPosts(true);
    try {
      const page = await socialApi.listPosts({ tab: 'ALL', authorId: profileId, limit: 25 });
      setPosts(page.items);
    } finally {
      setLoadingPosts(false);
    }
  };

  useEffect(() => {
    fetchProfilePosts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profileId, isSelf]);

  const saveExtras = (patch: Partial<LocalProfileExtras>) => {
    const next = { ...extras, ...patch };
    setExtras(next);
    try {
      localStorage.setItem(getExtrasKey(profileId), JSON.stringify(next));
    } catch {}
  };

  const handleUploadCover = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadError(null);
    setUploadingCover(true);
    try {
      const res = await socialApi.uploadImage(file, 'posts');
      saveExtras({ coverUrl: res.url });
    } catch (err: any) {
      setUploadError(err?.message || 'Không thể tải ảnh bìa.');
    } finally {
      setUploadingCover(false);
    }
  };

  const handleUploadAvatar = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadError(null);
    setUploadingAvatar(true);
    try {
      const res = await socialApi.uploadImage(file, 'posts');
      await updateUserAvatar(res.url);
    } catch (err: any) {
      setUploadError(err?.message || 'Không thể cập nhật ảnh đại diện.');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSaveBio = () => {
    saveExtras({ bio: bioDraft.trim(), studyGoal: goalDraft.trim() });
    setEditingBio(false);
  };

  // Gom toàn bộ ảnh user đã đăng trong các bài viết
  const allPhotos: SocialMediaItem[] = posts.flatMap((p) => p.mediaUrls || []);
  const initial = (displayName || 'U').trim()[0]?.toUpperCase() || 'U';

  return (
    <div className="space-y-4">
      {/* Top back bar */}
      <button
        type="button"
        onClick={onBackToFeed}
        className="inline-flex items-center gap-1.5 text-xs font-bold text-on-surface-variant hover:text-primary cursor-pointer"
      >
        <ArrowLeft size={14} />
        <span>Quay lại Bảng tin</span>
      </button>

      {/* Facebook-style Cover + Avatar Header Card */}
      <div
        className="bg-surface-container-lowest border border-outline-variant/70 shadow-flat-sm overflow-hidden"
        style={{ borderRadius: '4px' }}
      >
        <input
          ref={coverInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={handleUploadCover}
          className="hidden"
        />
        <input
          ref={avatarInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={handleUploadAvatar}
          className="hidden"
        />

        {/* Cover photo */}
        <div className="relative h-44 sm:h-56 bg-gradient-to-r from-[#2c1e1e] via-[#5c1f24] to-[#231919] overflow-hidden">
          {extras.coverUrl ? (
            <img src={extras.coverUrl} alt="Ảnh bìa" className="w-full h-full object-cover" />
          ) : (
            <div className="w-full h-full flex items-center justify-center opacity-20 select-none">
              <span className="font-jp text-7xl sm:text-8xl font-black text-white tracking-widest">
                日本語
              </span>
            </div>
          )}

          {isSelf && (
            <button
              type="button"
              onClick={() => coverInputRef.current?.click()}
              disabled={uploadingCover}
              className="absolute bottom-3 right-3 px-3 py-1.5 bg-black/65 hover:bg-black/80 text-white text-xs font-bold inline-flex items-center gap-1.5 backdrop-blur-xs cursor-pointer disabled:opacity-60"
              style={{ borderRadius: '4px' }}
            >
              {uploadingCover ? <Loader2 size={13} className="animate-spin" /> : <Camera size={13} />}
              <span>{extras.coverUrl ? 'Đổi ảnh bìa' : 'Thêm ảnh bìa'}</span>
            </button>
          )}
        </div>

        {/* Avatar + Name + Quick Actions */}
        <div className="px-5 pb-4 pt-3">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 relative z-10">
            <div className="flex items-end gap-4">
              <div className="relative shrink-0 -mt-14 sm:-mt-16">
                {avatarUrl ? (
                  <img
                    src={avatarUrl}
                    alt={displayName}
                    className="w-24 h-24 sm:w-28 sm:h-28 rounded-full object-cover border-4 border-surface-container-lowest shadow-md bg-surface-container"
                  />
                ) : (
                  <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-full bg-primary text-on-primary border-4 border-surface-container-lowest shadow-md flex items-center justify-center font-serif font-bold text-3xl">
                    {initial}
                  </div>
                )}
                {isSelf && (
                  <button
                    type="button"
                    onClick={() => avatarInputRef.current?.click()}
                    disabled={uploadingAvatar}
                    title="Đổi ảnh đại diện"
                    className="absolute bottom-1 right-1 w-8 h-8 rounded-full bg-surface-container-lowest border border-outline-variant text-on-surface hover:text-primary shadow-sm flex items-center justify-center cursor-pointer"
                  >
                    {uploadingAvatar ? <Loader2 size={14} className="animate-spin" /> : <Camera size={14} />}
                  </button>
                )}
              </div>

              <div className="pb-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-xl sm:text-2xl font-bold text-on-surface font-serif truncate">
                    {displayName}
                  </h2>
                  <span className="px-2 py-0.5 text-[11px] font-mono font-bold bg-primary/10 text-primary border border-primary/25">
                    {jlptLevel}
                  </span>
                  {roleLabel?.toUpperCase() === 'TEACHER' && (
                    <span className="px-2 py-0.5 text-[11px] font-bold bg-amber-500/15 text-amber-800 border border-amber-500/30">
                      Sensei
                    </span>
                  )}
                </div>
                <p className="text-xs text-outline mt-1">
                  {posts.length} bài viết · {allPhotos.length} ảnh
                  {isSelf ? ` · 🔥 Streak ${streakState.currentStreak} ngày` : ''}
                </p>
              </div>
            </div>

            {isSelf && !editingBio && (
              <button
                type="button"
                onClick={() => setEditingBio(true)}
                className="px-3.5 py-1.5 bg-surface-container-low hover:bg-surface-container border border-outline-variant text-xs font-bold text-on-surface inline-flex items-center gap-1.5 self-start sm:self-end cursor-pointer"
                style={{ borderRadius: '4px' }}
              >
                <Pencil size={13} />
                <span>Chỉnh sửa trang cá nhân</span>
              </button>
            )}
          </div>

          {uploadError && (
            <p className="mt-2 text-xs text-rose-600">{uploadError}</p>
          )}

          {/* Bio display or inline editor */}
          {editingBio ? (
            <div className="mt-4 p-3.5 bg-surface-container-low border border-outline-variant/60 space-y-2.5">
              <div>
                <label className="block text-[11px] font-bold text-on-surface-variant mb-1">
                  Tiểu sử ngắn
                </label>
                <textarea
                  value={bioDraft}
                  onChange={(e) => setBioDraft(e.target.value)}
                  maxLength={200}
                  rows={2}
                  placeholder="Ví dụ: Đang ôn JLPT N3, thích đọc báo NHK và luyện kaiwa mỗi tối..."
                  className="w-full bg-surface-container-lowest border border-outline-variant/70 px-3 py-2 text-xs text-on-surface focus:outline-none focus:border-primary"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-on-surface-variant mb-1">
                  Mục tiêu học tiếng Nhật
                </label>
                <input
                  type="text"
                  value={goalDraft}
                  onChange={(e) => setGoalDraft(e.target.value)}
                  maxLength={120}
                  placeholder="Ví dụ: Đỗ JLPT N3 kỳ tháng 7"
                  className="w-full bg-surface-container-lowest border border-outline-variant/70 px-3 py-1.5 text-xs text-on-surface focus:outline-none focus:border-primary"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingBio(false)}
                  className="px-3 py-1 text-xs font-semibold text-on-surface-variant hover:bg-surface-container cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  onClick={handleSaveBio}
                  className="px-3.5 py-1 bg-primary text-on-primary text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Check size={13} />
                  <span>Lưu hồ sơ</span>
                </button>
              </div>
            </div>
          ) : (
            (extras.bio || extras.studyGoal) && (
              <div className="mt-3 space-y-1 text-xs text-on-surface-variant">
                {extras.bio && <p className="leading-relaxed">{extras.bio}</p>}
                {extras.studyGoal && (
                  <p className="inline-flex items-center gap-1.5 text-primary font-semibold">
                    <Target size={13} /> Mục tiêu: {extras.studyGoal}
                  </p>
                )}
              </div>
            )
          )}

          {/* Profile Navigation Tabs (chỉ gồm Bài viết đã đăng, Ảnh, Giới thiệu) */}
          <div className="mt-4 pt-2 border-t border-outline-variant/40 flex items-center gap-1 overflow-x-auto">
            {(
              [
                { id: 'posts', label: `Bài viết (${posts.length})` },
                { id: 'photos', label: `Ảnh (${allPhotos.length})` },
                { id: 'about', label: 'Giới thiệu' },
              ] as { id: ProfileTab; label: string }[]
            ).map((tabItem) => (
              <button
                key={tabItem.id}
                type="button"
                onClick={() => setActiveTab(tabItem.id)}
                className={`px-3.5 py-2 text-xs font-bold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                  activeTab === tabItem.id
                    ? 'border-primary text-primary'
                    : 'border-transparent text-on-surface-variant hover:bg-surface-container'
                }`}
              >
                {tabItem.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Tab Content */}
      {activeTab === 'posts' && (
        <div className="space-y-4">
          {isSelf && (
            <PostComposer onPostCreated={(created) => setPosts((prev) => [created, ...prev])} />
          )}
          {loadingPosts ? (
            <div className="py-10 flex items-center justify-center gap-2 text-xs text-outline">
              <Loader2 size={18} className="animate-spin text-primary" />
              <span>Đang tải bài viết...</span>
            </div>
          ) : posts.length === 0 ? (
            <div className="bg-surface-container-lowest border border-outline-variant/60 p-8 text-center text-xs text-on-surface-variant">
              Chưa có bài viết nào trên trang cá nhân này.
            </div>
          ) : (
            posts.map((post) => (
              <PostCard key={post.id} post={post} onClickAuthor={onSelectAuthor} />
            ))
          )}
        </div>
      )}

      {activeTab === 'photos' && (
        <div
          className="bg-surface-container-lowest border border-outline-variant/70 p-4 space-y-3"
          style={{ borderRadius: '4px' }}
        >
          <div className="flex items-center gap-2 text-sm font-bold text-on-surface font-serif">
            <ImageIcon size={16} className="text-primary" />
            <span>Thư viện ảnh ({allPhotos.length})</span>
          </div>
          {allPhotos.length === 0 ? (
            <p className="text-xs text-outline py-6 text-center">
              Chưa có ảnh nào được đăng. Các ảnh bạn đăng kèm bài viết sẽ tự động hiển thị tại đây.
            </p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {allPhotos.map((photo, idx) => (
                <button
                  key={photo.url + idx}
                  type="button"
                  onClick={() => setLightboxIdx(idx)}
                  className="aspect-square overflow-hidden border border-outline-variant/50 bg-surface-container cursor-pointer group"
                >
                  <img
                    src={photo.url}
                    alt={photo.alt || `Ảnh ${idx + 1}`}
                    loading="lazy"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                  />
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === 'about' && (
        <div
          className="bg-surface-container-lowest border border-outline-variant/70 p-5 space-y-3 text-xs"
          style={{ borderRadius: '4px' }}
        >
          <h3 className="text-sm font-bold text-on-surface font-serif">Thông tin học tập</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-3 bg-surface-container-low border border-outline-variant/50 flex items-center gap-2.5">
              <UserIcon size={15} className="text-primary shrink-0" />
              <div>
                <p className="text-[10px] uppercase text-outline font-bold">Cấp độ hiện tại</p>
                <p className="font-bold text-on-surface">{jlptLevel}</p>
              </div>
            </div>
            <div className="p-3 bg-surface-container-low border border-outline-variant/50 flex items-center gap-2.5">
              <Target size={15} className="text-emerald-600 shrink-0" />
              <div>
                <p className="text-[10px] uppercase text-outline font-bold">Mục tiêu JLPT</p>
                <p className="font-bold text-on-surface">
                  {extras.studyGoal || (isSelf ? user?.targetLevel : null) || 'Chưa cập nhật'}
                </p>
              </div>
            </div>
            {isSelf && user?.email && (
              <div className="p-3 bg-surface-container-low border border-outline-variant/50 flex items-center gap-2.5">
                <Mail size={15} className="text-sky-600 shrink-0" />
                <div className="min-w-0">
                  <p className="text-[10px] uppercase text-outline font-bold">Email tài khoản</p>
                  <p className="font-bold text-on-surface truncate">{user.email}</p>
                </div>
              </div>
            )}
            {isSelf && (
              <div className="p-3 bg-surface-container-low border border-outline-variant/50 flex items-center gap-2.5">
                <Flame size={15} className="text-orange-500 shrink-0" />
                <div>
                  <p className="text-[10px] uppercase text-outline font-bold">Chuỗi Streak</p>
                  <p className="font-bold text-on-surface">{streakState.currentStreak} ngày liên tiếp</p>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {lightboxIdx !== null && (
        <ImageLightboxModal
          images={allPhotos}
          index={lightboxIdx}
          onChangeIndex={setLightboxIdx}
          onClose={() => setLightboxIdx(null)}
        />
      )}
    </div>
  );
}
