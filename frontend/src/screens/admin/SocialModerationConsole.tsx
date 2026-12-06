import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BarChart3,
  CheckCircle2,
  Eye,
  EyeOff,
  Film,
  Flag,
  Loader2,
  MessageSquare,
  Pin,
  PinOff,
  RefreshCw,
  ShieldAlert,
  X,
  XCircle,
} from 'lucide-react';
import {
  socialApi,
  type AdminSocialPostSummary,
  type AdminTargetDetail,
  type ModerationStats,
  type SocialReportItem,
} from '../../api/socialApi';
import ImageLightboxModal from '../social/components/ImageLightboxModal';

type SubTab = 'reports' | 'posts';
type ReportFilter = 'PENDING' | 'RESOLVED_HIDDEN' | 'DISMISSED' | 'ALL';

interface DetailModalContext {
  targetType: string;
  targetId: number;
  report?: SocialReportItem;
  postSummary?: AdminSocialPostSummary;
}

const REASON_LABELS: Record<string, string> = {
  SPAM: 'Spam / Quảng cáo',
  INAPPROPRIATE: 'Nội dung không phù hợp',
  HARASSMENT: 'Quấy rối / Công kích',
  MISINFORMATION: 'Thông tin sai lệch',
  OTHER: 'Khác',
};

const TARGET_LABELS: Record<string, string> = {
  POST: 'Bài viết',
  COMMENT: 'Bình luận',
  VIDEO: 'Thước phim',
  STORY: 'Study Story',
};

function formatTime(iso?: string | null): string {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleString('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
      day: '2-digit',
      month: '2-digit',
    });
  } catch {
    return iso;
  }
}

export default function SocialModerationConsole() {
  const [subTab, setSubTab] = useState<SubTab>('reports');
  const [reportFilter, setReportFilter] = useState<ReportFilter>('PENDING');
  const [stats, setStats] = useState<ModerationStats | null>(null);
  const [reports, setReports] = useState<SocialReportItem[]>([]);
  const [posts, setPosts] = useState<AdminSocialPostSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const requestSeqRef = useRef(0);

  // State cho Modal xem chi tiết nội dung (ảnh, video, poll, văn bản đầy đủ)
  const [detailCtx, setDetailCtx] = useState<DetailModalContext | null>(null);
  const [detailData, setDetailData] = useState<AdminTargetDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);

  const loadData = useCallback(
    async (clearBanner = false) => {
      const seq = ++requestSeqRef.current;
      setLoading(true);
      if (clearBanner) setFeedback(null);
      try {
        const [stRes, repRes, postRes] = await Promise.allSettled([
          socialApi.adminGetModerationStats(),
          socialApi.adminListReports(reportFilter, 50),
          socialApi.adminListRecentPosts(40),
        ]);
        if (seq !== requestSeqRef.current) return;

        let hadError = false;
        if (stRes.status === 'fulfilled') setStats(stRes.value);
        else hadError = true;
        if (repRes.status === 'fulfilled') setReports(repRes.value);
        else hadError = true;
        if (postRes.status === 'fulfilled') setPosts(postRes.value);
        else hadError = true;

        if (hadError) {
          setFeedback(
            'Một số dữ liệu kiểm duyệt chưa tải được (hãy kiểm tra backend đã khởi động lại với V45).'
          );
        }
      } finally {
        if (seq === requestSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [reportFilter]
  );

  useEffect(() => {
    loadData(true);
  }, [loadData]);

  // Đóng modal chi tiết bằng ESC
  useEffect(() => {
    if (!detailCtx || lightboxIdx !== null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDetailCtx(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [detailCtx, lightboxIdx]);

  const openTargetDetail = async (ctx: DetailModalContext) => {
    setDetailCtx(ctx);
    setDetailData(null);
    setDetailError(null);
    setDetailLoading(true);
    try {
      const data = await socialApi.adminGetTargetDetail(ctx.targetType, ctx.targetId);
      setDetailData(data);
    } catch (err: any) {
      setDetailError(
        err?.response?.data?.message ||
          'Không thể tải chi tiết nội dung (có thể nội dung đã bị xóa hoặc backend chưa khởi động lại).'
      );
    } finally {
      setDetailLoading(false);
    }
  };

  const handleHideReport = async (reportId: number) => {
    setBusyId(`hide-${reportId}`);
    setFeedback(null);
    try {
      await socialApi.adminHideReportTarget(reportId);
      setFeedback('Đã ẩn nội dung vi phạm khỏi cộng đồng.');
      setDetailCtx(null);
      await loadData();
    } catch (err: any) {
      setFeedback(err?.response?.data?.message || 'Thao tác ẩn nội dung thất bại.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDismissReport = async (reportId: number) => {
    setBusyId(`dismiss-${reportId}`);
    setFeedback(null);
    try {
      await socialApi.adminDismissReport(reportId);
      setFeedback('Đã bỏ qua báo cáo.');
      setDetailCtx(null);
      await loadData();
    } catch (err: any) {
      setFeedback(err?.response?.data?.message || 'Thao tác bỏ qua thất bại.');
    } finally {
      setBusyId(null);
    }
  };

  const handleTogglePin = async (postId: number) => {
    setBusyId(`pin-${postId}`);
    setFeedback(null);
    try {
      const res = await socialApi.adminTogglePinPost(postId);
      setFeedback(res.pinned ? 'Đã ghim bài viết lên đầu Bảng tin.' : 'Đã bỏ ghim bài viết.');
      if (detailData && detailData.targetType === 'POST' && detailData.targetId === postId) {
        setDetailData({ ...detailData, pinned: res.pinned });
      }
      await loadData();
    } catch (err: any) {
      setFeedback(err?.response?.data?.message || 'Không thể thay đổi trạng thái ghim.');
    } finally {
      setBusyId(null);
    }
  };

  const handleHidePost = async (postId: number) => {
    if (!window.confirm('Bạn có chắc muốn ẩn bài viết này khỏi Bảng tin cộng đồng?')) return;
    setBusyId(`hidepost-${postId}`);
    setFeedback(null);
    try {
      await socialApi.adminHidePost(postId);
      setFeedback('Đã ẩn bài viết khỏi Bảng tin.');
      setDetailCtx(null);
      await loadData();
    } catch (err: any) {
      setFeedback(err?.response?.data?.message || 'Ẩn bài viết thất bại.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & KPI row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-on-surface flex items-center gap-2">
            <ShieldAlert size={22} className="text-primary" />
            Kiểm Duyệt Cộng Đồng (Social Dashboard)
          </h2>
          <p className="text-xs text-on-surface-variant mt-0.5">
            Xem chi tiết nội dung (kèm ảnh/video), xử lý báo cáo vi phạm và ghim bài viết quan trọng.
          </p>
        </div>
        <button
          type="button"
          onClick={() => loadData(true)}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-surface-container-lowest border border-outline-variant/60 text-xs font-bold text-on-surface hover:border-primary cursor-pointer"
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          <span>Làm mới</span>
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="p-4 rounded-2xl bg-surface-container-lowest border border-rose-500/30">
          <div className="flex items-center justify-between text-xs text-rose-600 font-bold">
            <span>Chờ xử lý</span>
            <Flag size={15} />
          </div>
          <p className="text-2xl font-extrabold text-on-surface mt-1.5 font-mono">
            {stats?.pendingReports ?? 0}
          </p>
        </div>
        <div className="p-4 rounded-2xl bg-surface-container-lowest border border-outline-variant/40">
          <div className="flex items-center justify-between text-xs text-amber-700 font-bold">
            <span>Đã ẩn vi phạm</span>
            <EyeOff size={15} />
          </div>
          <p className="text-2xl font-extrabold text-on-surface mt-1.5 font-mono">
            {stats?.resolvedHidden ?? 0}
          </p>
        </div>
        <div className="p-4 rounded-2xl bg-surface-container-lowest border border-outline-variant/40">
          <div className="flex items-center justify-between text-xs text-outline font-bold">
            <span>Đã bỏ qua</span>
            <CheckCircle2 size={15} />
          </div>
          <p className="text-2xl font-extrabold text-on-surface mt-1.5 font-mono">
            {stats?.dismissedReports ?? 0}
          </p>
        </div>
        <div className="p-4 rounded-2xl bg-surface-container-lowest border border-outline-variant/40">
          <div className="flex items-center justify-between text-xs text-primary font-bold">
            <span>Bài viết đang mở</span>
            <MessageSquare size={15} />
          </div>
          <p className="text-2xl font-extrabold text-on-surface mt-1.5 font-mono">
            {stats?.activePosts ?? 0}
          </p>
        </div>
        <div className="p-4 rounded-2xl bg-surface-container-lowest border border-outline-variant/40">
          <div className="flex items-center justify-between text-xs text-emerald-700 font-bold">
            <span>Thước phim mở</span>
            <Film size={15} />
          </div>
          <p className="text-2xl font-extrabold text-on-surface mt-1.5 font-mono">
            {stats?.activeVideos ?? 0}
          </p>
        </div>
      </div>

      {feedback && (
        <div className="px-4 py-2.5 rounded-xl bg-primary/10 border border-primary/25 text-xs font-semibold text-primary">
          {feedback}
        </div>
      )}

      {/* Sub-tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex bg-surface-container-lowest p-1 rounded-xl border border-outline-variant/50 gap-1">
          <button
            type="button"
            onClick={() => setSubTab('reports')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
              subTab === 'reports'
                ? 'bg-primary text-on-primary'
                : 'text-on-surface-variant hover:bg-surface-container'
            }`}
          >
            Báo cáo vi phạm ({stats?.pendingReports ?? 0})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('posts')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
              subTab === 'posts'
                ? 'bg-primary text-on-primary'
                : 'text-on-surface-variant hover:bg-surface-container'
            }`}
          >
            Quản lý & Ghim bài viết ({posts.length})
          </button>
        </div>

        {subTab === 'reports' && (
          <div className="flex items-center gap-1.5 text-xs">
            {(
              [
                { id: 'PENDING', label: 'Chờ xử lý' },
                { id: 'RESOLVED_HIDDEN', label: 'Đã ẩn' },
                { id: 'DISMISSED', label: 'Đã bỏ qua' },
                { id: 'ALL', label: 'Tất cả' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setReportFilter(f.id)}
                className={`px-2.5 py-1 rounded-lg font-bold border cursor-pointer ${
                  reportFilter === f.id
                    ? 'bg-on-surface text-surface border-on-surface'
                    : 'bg-surface-container-lowest text-on-surface-variant border-outline-variant/60 hover:border-primary'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Content */}
      {loading ? (
        <div className="py-12 flex items-center justify-center gap-2 text-xs text-outline">
          <Loader2 size={18} className="animate-spin text-primary" />
          <span>Đang tải danh sách kiểm duyệt...</span>
        </div>
      ) : subTab === 'reports' ? (
        reports.length === 0 ? (
          <div className="p-10 rounded-2xl bg-surface-container-lowest border border-outline-variant/40 text-center space-y-1.5">
            <CheckCircle2 size={28} className="mx-auto text-emerald-600" />
            <p className="text-sm font-bold text-on-surface">Không có báo cáo nào trong mục này</p>
            <p className="text-xs text-outline">Cộng đồng đang hoạt động an toàn và lành mạnh.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {reports.map((rep) => (
              <div
                key={rep.id}
                className="p-4 rounded-2xl bg-surface-container-lowest border border-outline-variant/50 flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="space-y-1.5 min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap text-xs">
                    <span className="px-2 py-0.5 rounded bg-rose-500/12 text-rose-700 font-bold">
                      {REASON_LABELS[rep.reason] || rep.reason}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-surface-container text-on-surface-variant font-mono font-bold">
                      {TARGET_LABELS[rep.targetType] || rep.targetType} #{rep.targetId}
                    </span>
                    <span className="text-outline">
                      Báo cáo bởi <strong>{rep.reporterName}</strong> · {formatTime(rep.createdAt)}
                    </span>
                  </div>

                  <p className="text-xs text-on-surface bg-surface-container-low px-3 py-2 rounded-lg border border-outline-variant/40">
                    <span className="font-bold text-primary">
                      {rep.targetAuthorName || 'Tác giả'}:{' '}
                    </span>
                    {rep.targetPreview || '(Nội dung đã bị xóa hoặc không còn hiển thị)'}
                  </p>

                  {rep.detail && (
                    <p className="text-xs text-on-surface-variant italic">
                      Chi tiết từ người báo cáo: "{rep.detail}"
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2 flex-wrap shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      openTargetDetail({
                        targetType: rep.targetType,
                        targetId: rep.targetId,
                        report: rep,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant text-on-surface hover:border-primary hover:text-primary text-xs font-bold cursor-pointer"
                  >
                    <Eye size={14} />
                    <span>Xem chi tiết</span>
                  </button>

                  {rep.status === 'PENDING' ? (
                    <>
                      <button
                        type="button"
                        disabled={busyId !== null}
                        onClick={() => handleHideReport(rep.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700 cursor-pointer disabled:opacity-50"
                      >
                        <EyeOff size={14} />
                        <span>Ẩn nội dung</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyId !== null}
                        onClick={() => handleDismissReport(rep.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-outline-variant text-on-surface-variant hover:bg-surface-container text-xs font-bold cursor-pointer disabled:opacity-50"
                      >
                        <XCircle size={14} />
                        <span>Bỏ qua</span>
                      </button>
                    </>
                  ) : (
                    <span className="text-xs font-bold px-2.5 py-1.5 rounded-lg bg-surface-container text-outline">
                      {rep.status === 'RESOLVED_HIDDEN' ? 'Đã ẩn vi phạm' : 'Đã bỏ qua'}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )
      ) : (
        <div className="space-y-2.5">
          {posts.map((p) => (
            <div
              key={p.id}
              className="p-4 rounded-2xl bg-surface-container-lowest border border-outline-variant/50 flex flex-col md:flex-row md:items-center justify-between gap-3"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center gap-2 flex-wrap text-xs">
                  {p.pinned && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-primary/12 text-primary font-bold">
                      <Pin size={11} /> Đang ghim
                    </span>
                  )}
                  <span className="font-bold text-on-surface">{p.authorName}</span>
                  {p.jlptTag && (
                    <span className="px-1.5 py-0.5 rounded bg-surface-container font-mono text-[10px] font-bold">
                      #{p.jlptTag}
                    </span>
                  )}
                  <span className="text-outline">
                    · {p.reactionCount} cảm xúc · {p.commentCount} bình luận · {formatTime(p.createdAt)}
                  </span>
                </div>
                <p className="text-xs text-on-surface-variant line-clamp-2">{p.contentPreview}</p>
              </div>

              <div className="flex items-center gap-2 flex-wrap shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    openTargetDetail({
                      targetType: 'POST',
                      targetId: p.id,
                      postSummary: p,
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface-container-low border border-outline-variant text-on-surface hover:border-primary hover:text-primary text-xs font-bold cursor-pointer"
                >
                  <Eye size={13} />
                  <span>Xem chi tiết</span>
                </button>
                <button
                  type="button"
                  disabled={busyId !== null}
                  onClick={() => handleTogglePin(p.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer disabled:opacity-50 ${
                    p.pinned
                      ? 'bg-primary text-on-primary border-primary'
                      : 'bg-surface-container-low text-on-surface border-outline-variant hover:border-primary'
                  }`}
                >
                  {p.pinned ? <PinOff size={13} /> : <Pin size={13} />}
                  <span>{p.pinned ? 'Bỏ ghim' : 'Ghim lên đầu'}</span>
                </button>
                <button
                  type="button"
                  disabled={busyId !== null}
                  onClick={() => handleHidePost(p.id)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-rose-500/40 text-rose-600 hover:bg-rose-500/10 text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  <EyeOff size={13} />
                  <span>Ẩn bài</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modal xem chi tiết bài viết / thước phim / bình luận / story kèm ảnh & video (Portal) */}
      {detailCtx &&
        createPortal(
          <div
            className="fixed inset-0 z-[220] bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => setDetailCtx(null)}
            role="dialog"
            aria-modal="true"
            aria-label="Chi tiết nội dung kiểm duyệt"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-2xl max-h-[88vh] bg-surface-container-lowest border border-outline-variant shadow-2xl flex flex-col overflow-hidden"
              style={{ borderRadius: '8px' }}
            >
              {/* Header */}
              <div className="px-5 py-3.5 border-b border-outline-variant/60 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <Eye size={16} className="text-primary shrink-0" />
                  <h3 className="text-sm font-bold text-on-surface font-serif truncate">
                    Chi tiết {TARGET_LABELS[detailCtx.targetType] || detailCtx.targetType} #{detailCtx.targetId}
                  </h3>
                  {detailData?.status && (
                    <span
                      className={`px-2 py-0.5 text-[10px] font-mono font-bold rounded ${
                        detailData.status === 'ACTIVE'
                          ? 'bg-emerald-500/15 text-emerald-700'
                          : 'bg-rose-500/15 text-rose-700'
                      }`}
                    >
                      {detailData.status}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setDetailCtx(null)}
                  aria-label="Đóng"
                  className="p-1 text-outline hover:text-on-surface cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Body */}
              <div className="p-5 overflow-y-auto space-y-4 flex-1">
                {/* Banner thông tin báo cáo (nếu mở từ tab Báo cáo vi phạm) */}
                {detailCtx.report && (
                  <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 space-y-1 text-xs">
                    <p className="font-bold text-rose-700">
                      Lý do báo cáo: {REASON_LABELS[detailCtx.report.reason] || detailCtx.report.reason}
                    </p>
                    <p className="text-on-surface-variant">
                      Người báo cáo: <strong>{detailCtx.report.reporterName}</strong> ·{' '}
                      {formatTime(detailCtx.report.createdAt)}
                    </p>
                    {detailCtx.report.detail && (
                      <p className="text-on-surface italic">"{detailCtx.report.detail}"</p>
                    )}
                  </div>
                )}

                {detailLoading ? (
                  <div className="py-12 flex items-center justify-center gap-2 text-xs text-outline">
                    <Loader2 size={18} className="animate-spin text-primary" />
                    <span>Đang tải đầy đủ nội dung & media...</span>
                  </div>
                ) : detailError || !detailData ? (
                  <div className="p-6 text-center text-xs text-rose-600 bg-rose-500/10 rounded-xl border border-rose-500/25">
                    {detailError || 'Không tìm thấy nội dung.'}
                  </div>
                ) : (
                  <>
                    {/* Tác giả & metadata */}
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {detailData.authorAvatarUrl ? (
                          <img
                            src={detailData.authorAvatarUrl}
                            alt={detailData.authorName}
                            className="w-10 h-10 rounded-full object-cover border border-outline-variant/60 shrink-0"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-full bg-primary/15 text-primary font-bold flex items-center justify-center font-serif shrink-0">
                            {(detailData.authorName || 'U')[0].toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <p className="text-sm font-bold text-on-surface">{detailData.authorName}</p>
                            {detailData.authorJlptLevel && (
                              <span className="px-1.5 py-0.5 text-[10px] font-mono font-bold bg-surface-container border border-outline-variant/60">
                                {detailData.authorJlptLevel}
                              </span>
                            )}
                            {detailData.jlptTag && (
                              <span className="px-1.5 py-0.5 text-[10px] font-mono font-bold bg-primary/10 text-primary">
                                #{detailData.jlptTag}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-outline">
                            {formatTime(detailData.createdAt)}
                            {detailData.visibility ? ` · ${detailData.visibility}` : ''}
                            {detailData.postType ? ` · ${detailData.postType}` : ''}
                          </p>
                        </div>
                      </div>

                      <div className="text-[11px] font-mono text-outline shrink-0">
                        {detailData.targetType === 'VIDEO' || detailData.targetType === 'STORY'
                          ? `${detailData.viewCount} lượt xem`
                          : `${detailData.reactionCount} cảm xúc · ${detailData.commentCount} bình luận`}
                      </div>
                    </div>

                    {/* Bài gốc nếu đang xem chi tiết Bình luận */}
                    {detailData.parentPostPreview && (
                      <div className="p-2.5 rounded-lg bg-surface-container-low border border-outline-variant/50 text-xs text-outline">
                        <span className="font-bold text-on-surface-variant">Bài viết gốc: </span>
                        {detailData.parentPostPreview}
                      </div>
                    )}

                    {/* Tiêu đề video (nếu là VIDEO) */}
                    {detailData.title && (
                      <h4 className="text-base font-bold text-on-surface">{detailData.title}</h4>
                    )}

                    {/* Toàn bộ nội dung chữ */}
                    {detailData.content && (
                      <div className="p-3.5 rounded-xl bg-surface-container-low/70 border border-outline-variant/50 text-sm text-on-surface whitespace-pre-wrap break-words leading-relaxed">
                        {detailData.content}
                      </div>
                    )}

                    {/* Các phương án bình chọn (nếu là POLL) */}
                    {detailData.pollOptions && detailData.pollOptions.length > 0 && (
                      <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/60 space-y-1.5">
                        <p className="text-[11px] font-bold text-primary inline-flex items-center gap-1">
                          <BarChart3 size={13} /> Các phương án bình chọn / Mini-Quiz
                        </p>
                        <ul className="space-y-1 text-xs text-on-surface">
                          {detailData.pollOptions.map((opt, idx) => (
                            <li
                              key={idx}
                              className="px-2.5 py-1.5 bg-surface-container-lowest border border-outline-variant/50 rounded"
                            >
                              {idx + 1}. {opt}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {/* Ảnh đính kèm (bấm vào để phóng to Lightbox) */}
                    {detailData.imageUrls && detailData.imageUrls.length > 0 && (
                      <div className="space-y-2">
                        <p className="text-xs font-bold text-on-surface">
                          Ảnh đính kèm ({detailData.imageUrls.length})
                        </p>
                        <div
                          className={`grid gap-2 ${
                            detailData.imageUrls.length === 1 ? 'grid-cols-1' : 'grid-cols-2'
                          }`}
                        >
                          {detailData.imageUrls.map((url, idx) => (
                            <button
                              key={url + idx}
                              type="button"
                              onClick={() => setLightboxIdx(idx)}
                              className="overflow-hidden rounded-lg border border-outline-variant/60 bg-surface-container flex items-center justify-center cursor-pointer hover:opacity-95"
                            >
                              <img
                                src={url}
                                alt={`Ảnh đính kèm ${idx + 1}`}
                                className={`w-full ${
                                  detailData.imageUrls.length === 1
                                    ? 'max-h-[420px] object-contain'
                                    : 'aspect-[4/3] object-cover'
                                }`}
                              />
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Video đính kèm (nếu là Thước phim / VIDEO) */}
                    {detailData.videoUrl && (
                      <div className="space-y-2">
                        <p className="text-xs font-bold text-on-surface">Video đính kèm</p>
                        <div className="rounded-xl overflow-hidden bg-black border border-outline-variant/60 flex justify-center">
                          <video
                            src={detailData.videoUrl}
                            poster={detailData.thumbnailUrl || undefined}
                            controls
                            playsInline
                            preload="metadata"
                            className="w-full max-h-[420px]"
                          />
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>

              {/* Footer Actions */}
              <div className="px-5 py-3 border-t border-outline-variant/60 bg-surface-container-low/50 flex items-center justify-between gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => setDetailCtx(null)}
                  className="px-3.5 py-1.5 rounded-xl border border-outline-variant text-xs font-bold text-on-surface-variant hover:bg-surface-container cursor-pointer"
                >
                  Đóng
                </button>

                <div className="flex items-center gap-2">
                  {detailCtx.report && detailCtx.report.status === 'PENDING' && (
                    <>
                      <button
                        type="button"
                        disabled={busyId !== null}
                        onClick={() => handleDismissReport(detailCtx.report!.id)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-outline-variant text-on-surface-variant hover:bg-surface-container text-xs font-bold cursor-pointer disabled:opacity-50"
                      >
                        <XCircle size={14} />
                        <span>Bỏ qua báo cáo</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyId !== null}
                        onClick={() => handleHideReport(detailCtx.report!.id)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-rose-600 text-white hover:bg-rose-700 text-xs font-bold cursor-pointer disabled:opacity-50"
                      >
                        <EyeOff size={14} />
                        <span>Ẩn nội dung vi phạm</span>
                      </button>
                    </>
                  )}

                  {!detailCtx.report && detailData?.targetType === 'POST' && detailData.status === 'ACTIVE' && (
                    <>
                      <button
                        type="button"
                        disabled={busyId !== null}
                        onClick={() => handleTogglePin(detailData.targetId)}
                        className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold border cursor-pointer disabled:opacity-50 ${
                          detailData.pinned
                            ? 'bg-primary text-on-primary border-primary'
                            : 'bg-surface-container-lowest text-on-surface border-outline-variant hover:border-primary'
                        }`}
                      >
                        {detailData.pinned ? <PinOff size={13} /> : <Pin size={13} />}
                        <span>{detailData.pinned ? 'Bỏ ghim' : 'Ghim lên đầu'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyId !== null}
                        onClick={() => handleHidePost(detailData.targetId)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-rose-600 text-white hover:bg-rose-700 text-xs font-bold cursor-pointer disabled:opacity-50"
                      >
                        <EyeOff size={14} />
                        <span>Ẩn bài viết</span>
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Lightbox phóng to ảnh khi Admin bấm vào ảnh đính kèm trong modal chi tiết */}
      {lightboxIdx !== null && detailData && detailData.imageUrls.length > 0 && (
        <ImageLightboxModal
          images={detailData.imageUrls.map((url, i) => ({ url, alt: `Ảnh đính kèm ${i + 1}` }))}
          index={lightboxIdx}
          onChangeIndex={setLightboxIdx}
          onClose={() => setLightboxIdx(null)}
        />
      )}
    </div>
  );
}
