import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, Flag, Loader2, X } from 'lucide-react';
import { socialApi, type ReportReason, type ReportTargetType } from '../../../api/socialApi';

interface ReportModalProps {
  targetType: ReportTargetType;
  targetId: number;
  targetLabel?: string;
  onClose: () => void;
}

const REASONS: { id: ReportReason; label: string }[] = [
  { id: 'SPAM', label: 'Spam / Quảng cáo rác' },
  { id: 'INAPPROPRIATE', label: 'Nội dung không phù hợp / Phản cảm' },
  { id: 'HARASSMENT', label: 'Quấy rối / Công kích cá nhân' },
  { id: 'MISINFORMATION', label: 'Thông tin sai lệch về tiếng Nhật / JLPT' },
  { id: 'OTHER', label: 'Lý do khác' },
];

export default function ReportModal({
  targetType,
  targetId,
  targetLabel = 'nội dung này',
  onClose,
}: ReportModalProps) {
  const [reason, setReason] = useState<ReportReason>('SPAM');
  const [detail, setDetail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const closeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
      }
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await socialApi.submitReport({
        targetType,
        targetId,
        reason,
        detail: detail.trim() || undefined,
      });
      setDone(true);
      closeTimerRef.current = window.setTimeout(() => onClose(), 1300);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Không thể gửi báo cáo lúc này.');
    } finally {
      setSubmitting(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[230] bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={() => !submitting && onClose()}
      role="dialog"
      aria-modal="true"
      aria-label="Báo cáo vi phạm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-surface-container-lowest border border-outline-variant shadow-2xl overflow-hidden"
        style={{ borderRadius: '6px' }}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-outline-variant/60">
          <div className="flex items-center gap-2">
            <Flag size={15} className="text-rose-600" />
            <h3 className="text-sm font-bold text-on-surface font-serif">
              Báo cáo {targetLabel}
            </h3>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Đóng"
            className="p-1 text-outline hover:text-on-surface cursor-pointer disabled:opacity-40"
          >
            <X size={16} />
          </button>
        </div>

        {done ? (
          <div className="p-6 text-center space-y-2">
            <CheckCircle2 size={32} className="mx-auto text-emerald-600" />
            <p className="text-sm font-bold text-on-surface">Đã gửi báo cáo thành công</p>
            <p className="text-xs text-outline">
              Quản trị viên NipponMaster sẽ xem xét và xử lý sớm nhất.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-4 space-y-3">
            <p className="text-xs text-on-surface-variant">
              Chọn lý do báo cáo vi phạm (thông tin người báo cáo được giữ bảo mật):
            </p>

            <div className="space-y-1.5">
              {REASONS.map((r) => (
                <label
                  key={r.id}
                  className={`flex items-center gap-2.5 px-3 py-2 border text-xs cursor-pointer transition-colors ${
                    reason === r.id
                      ? 'border-primary bg-primary/8 text-on-surface font-bold'
                      : 'border-outline-variant/60 bg-surface-container-low/50 text-on-surface-variant hover:border-outline'
                  }`}
                  style={{ borderRadius: '4px' }}
                >
                  <input
                    type="radio"
                    name="report-reason"
                    checked={reason === r.id}
                    onChange={() => setReason(r.id)}
                    className="accent-primary"
                  />
                  <span>{r.label}</span>
                </label>
              ))}
            </div>

            <textarea
              value={detail}
              onChange={(e) => setDetail(e.target.value)}
              maxLength={400}
              rows={2}
              placeholder="Mô tả chi tiết thêm (tùy chọn, tối đa 400 ký tự)..."
              className="w-full bg-surface-container-low border border-outline-variant/70 px-3 py-2 text-xs text-on-surface focus:outline-none focus:border-primary resize-none"
              style={{ borderRadius: '4px' }}
            />

            {error && <p className="text-xs text-rose-600 font-medium">{error}</p>}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={submitting}
                onClick={onClose}
                className="px-3 py-1.5 text-xs font-bold text-on-surface-variant hover:bg-surface-container cursor-pointer disabled:opacity-40"
                style={{ borderRadius: '3px' }}
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-1.5 text-xs font-bold bg-rose-600 text-white hover:bg-rose-700 cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5"
                style={{ borderRadius: '3px' }}
              >
                {submitting && <Loader2 size={13} className="animate-spin" />}
                <span>Gửi báo cáo</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>,
    document.body
  );
}
