import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy, CreditCard, ExternalLink, Landmark, Loader2, ShieldCheck, X } from 'lucide-react';
import { formatVnd, paymentApi } from '../../api/paymentApi';

interface TopUpModalProps {
  isOpen: boolean;
  onClose: () => void;
  vnpayConfigured: boolean;
  sandboxSimulatorEnabled: boolean;
  minTopupVnd?: number;
  maxTopupVnd?: number;
  suggestedAmount?: number;
}

const PRESET_AMOUNTS = [50_000, 100_000, 200_000, 500_000, 1_000_000, 2_000_000];

export default function TopUpModal({
  isOpen,
  onClose,
  vnpayConfigured,
  sandboxSimulatorEnabled,
  minTopupVnd = 10_000,
  maxTopupVnd = 50_000_000,
  suggestedAmount,
}: TopUpModalProps) {
  const [amount, setAmount] = useState<number>(suggestedAmount && suggestedAmount >= minTopupVnd ? suggestedAmount : 500_000);
  const [gateway, setGateway] = useState<'VNPAY_SANDBOX' | 'DEV_SIMULATOR'>(
    vnpayConfigured ? 'VNPAY_SANDBOX' : 'DEV_SIMULATOR'
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedCard, setCopiedCard] = useState(false);

  const hasAnyGateway = vnpayConfigured || sandboxSimulatorEnabled;

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    if (suggestedAmount && suggestedAmount >= minTopupVnd) {
      setAmount(suggestedAmount);
    }
    setGateway((prev) => {
      if (prev === 'VNPAY_SANDBOX' && !vnpayConfigured && sandboxSimulatorEnabled) return 'DEV_SIMULATOR';
      if (prev === 'DEV_SIMULATOR' && !sandboxSimulatorEnabled && vnpayConfigured) return 'VNPAY_SANDBOX';
      return vnpayConfigured ? prev : 'DEV_SIMULATOR';
    });
  }, [isOpen, vnpayConfigured, sandboxSimulatorEnabled, suggestedAmount, minTopupVnd]);

  if (!isOpen) return null;

  const handleCopyCard = () => {
    navigator.clipboard.writeText('9704198526191432198');
    setCopiedCard(true);
    setTimeout(() => setCopiedCard(false), 1800);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleanAmount = Math.round(Number(amount) || 0);
    if (cleanAmount < minTopupVnd || cleanAmount > maxTopupVnd) {
      setError(`Số tiền nạp phải từ ${formatVnd(minTopupVnd)} đến ${formatVnd(maxTopupVnd)}.`);
      return;
    }

    setSubmitting(true);
    try {
      const order = await paymentApi.createTopUp(cleanAmount, gateway);
      if (order.gateway === 'VNPAY_SANDBOX' && order.paymentUrl) {
        window.location.href = order.paymentUrl;
        return;
      }
      onClose();
      window.location.hash = `#/payment-result?txnRef=${encodeURIComponent(order.txnRef)}&mode=simulator`;
    } catch (err: any) {
      setError(err?.message || 'Không thể khởi tạo phiên nạp tiền.');
    } finally {
      setSubmitting(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[110] bg-black/60 backdrop-blur-xs flex items-start sm:items-center justify-center p-4 overflow-y-auto"
      onClick={() => !submitting && onClose()}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-2xl bg-surface-container-lowest border border-outline-variant/60 shadow-2xl overflow-hidden my-auto"
      >
        <div className="px-6 py-4 border-b border-outline-variant/40 bg-surface-container-low/60 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
              <Landmark size={18} />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-on-surface">Nạp tiền vào Ví NipponMaster</h3>
              <p className="text-[11px] text-on-surface-variant">Cộng số dư tự động ngay sau khi cổng Sandbox xác nhận</p>
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="p-1.5 rounded-lg text-outline hover:text-on-surface cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[80vh] overflow-y-auto">
          {error && (
            <div className="p-3 rounded-xl bg-error-container/30 border border-error/40 text-xs font-semibold text-error">
              {error}
            </div>
          )}

          {/* Mệnh giá nhanh */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-on-surface-variant mb-2">
              Chọn nhanh mệnh giá (VND)
            </label>
            <div className="grid grid-cols-3 gap-2">
              {PRESET_AMOUNTS.map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setAmount(val)}
                  className={`py-2.5 px-3 rounded-xl border text-xs font-extrabold transition-all cursor-pointer ${
                    amount === val
                      ? 'bg-primary text-on-primary border-primary shadow-sm'
                      : 'bg-surface border-outline-variant/60 text-on-surface hover:border-primary/50'
                  }`}
                >
                  {formatVnd(val)}
                </button>
              ))}
            </div>
          </div>

          {/* Nhập số tiền tùy chỉnh */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-on-surface-variant mb-1.5">
              Hoặc nhập số tiền khác (từ {formatVnd(minTopupVnd)})
            </label>
            <input
              type="number"
              min={minTopupVnd}
              max={maxTopupVnd}
              step={1000}
              required
              value={amount}
              onChange={(e) => setAmount(Number(e.target.value))}
              className="w-full px-4 py-2.5 rounded-xl border border-outline-variant bg-surface text-base font-extrabold text-on-surface focus:outline-none focus:border-primary"
            />
          </div>

          {/* Chọn cổng thanh toán */}
          <div className="space-y-2">
            <label className="block text-xs font-bold uppercase tracking-wider text-on-surface-variant">
              Chọn cổng thanh toán Sandbox
            </label>

            {vnpayConfigured && (
              <label
                className={`flex items-start gap-3 p-3.5 rounded-xl border cursor-pointer transition-all ${
                  gateway === 'VNPAY_SANDBOX'
                    ? 'border-primary bg-primary/5'
                    : 'border-outline-variant/60 bg-surface hover:border-primary/40'
                }`}
              >
                <input
                  type="radio"
                  name="topupGateway"
                  checked={gateway === 'VNPAY_SANDBOX'}
                  onChange={() => setGateway('VNPAY_SANDBOX')}
                  className="mt-1 accent-primary"
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-extrabold text-on-surface">VNPay Sandbox (Ngân hàng NCB)</span>
                    <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 text-[10px] font-bold">
                      HMAC-SHA512
                    </span>
                  </div>
                  <p className="text-[11px] text-on-surface-variant mt-0.5">
                    Chuyển hướng sang cổng thanh toán VNPay Sandbox chính thức để nhập thẻ test NCB và OTP.
                  </p>
                </div>
              </label>
            )}

            {sandboxSimulatorEnabled && (
              <label
                className={`flex items-start gap-3 p-3.5 rounded-xl border cursor-pointer transition-all ${
                  gateway === 'DEV_SIMULATOR'
                    ? 'border-primary bg-primary/5'
                    : 'border-outline-variant/60 bg-surface hover:border-primary/40'
                }`}
              >
                <input
                  type="radio"
                  name="topupGateway"
                  checked={gateway === 'DEV_SIMULATOR'}
                  onChange={() => setGateway('DEV_SIMULATOR')}
                  className="mt-1 accent-primary"
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-extrabold text-on-surface">Giả lập NCB nội bộ (Dev Simulator)</span>
                    <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-800 text-[10px] font-bold">
                      OTP 123456
                    </span>
                  </div>
                  <p className="text-[11px] text-on-surface-variant mt-0.5">
                    Xác thực OTP giả lập ngay trên ứng dụng không cần rời trang (chỉ khả dụng ở môi trường dev).
                  </p>
                </div>
              </label>
            )}
          </div>

          {/* Thông tin thẻ test NCB chính thức của VNPay */}
          {gateway === 'VNPAY_SANDBOX' && (
            <div className="p-3.5 rounded-xl bg-sky-500/10 border border-sky-500/30 space-y-1.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-extrabold text-sky-900 dark:text-sky-200 flex items-center gap-1.5">
                  <CreditCard size={14} /> Thẻ test Ngân hàng NCB (VNPay Sandbox)
                </span>
                <button
                  type="button"
                  onClick={handleCopyCard}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-sky-600/15 text-sky-800 dark:text-sky-200 text-[11px] font-bold cursor-pointer hover:bg-sky-600/25"
                >
                  {copiedCard ? <Check size={12} /> : <Copy size={12} />}
                  {copiedCard ? 'Đã chép số thẻ' : 'Chép số thẻ'}
                </button>
              </div>
              <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-[11px] text-on-surface-variant">
                <span>Ngân hàng: <strong className="text-on-surface">NCB</strong></span>
                <span>Số thẻ: <strong className="font-mono text-on-surface">9704198526191432198</strong></span>
                <span>Chủ thẻ: <strong className="text-on-surface">NGUYEN VAN A</strong></span>
                <span>Ngày PH: <strong className="text-on-surface">07/15</strong> • OTP: <strong className="text-on-surface">123456</strong></span>
              </div>
            </div>
          )}
        </div>

        <div className="px-6 py-4 border-t border-outline-variant/40 bg-surface-container-low/50 flex items-center justify-between gap-3">
          <div className="text-xs text-on-surface-variant flex items-center gap-1.5">
            <ShieldCheck size={15} className="text-emerald-600 shrink-0" />
            <span>Sổ cái bất biến • Chống cộng trùng</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-outline-variant text-xs font-semibold text-on-surface-variant cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={submitting || !hasAnyGateway}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-primary text-on-primary text-xs font-bold cursor-pointer hover:opacity-95 disabled:opacity-50"
            >
              {submitting ? <Loader2 size={14} className="animate-spin" /> : <ExternalLink size={14} />}
              {submitting ? 'Đang chuyển cổng...' : `Nạp ${formatVnd(amount)}`}
            </button>
          </div>
        </div>
      </form>
    </div>,
    document.body
  );
}
