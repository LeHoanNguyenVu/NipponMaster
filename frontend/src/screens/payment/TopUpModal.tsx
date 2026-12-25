import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Landmark,
  Loader2,
  QrCode,
  RefreshCw,
  Search,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { formatVnd, notifyWalletChanged, paymentApi, type PaymentOrder } from '../../api/paymentApi';
import { subscribeSocialEvents } from '../../utils/socialRealtime';
import { useAuthStore } from '../../store/useAuthStore';
import { BankBrandIcon, MoMoIcon, POPULAR_BANKS } from './BankIcons';

interface TopUpModalProps {
  isOpen: boolean;
  onClose: () => void;
  vnpayConfigured: boolean;
  sandboxSimulatorEnabled: boolean;
  sepayConfigured?: boolean;
  sepayBankCode?: string | null;
  sepayBankAccount?: string | null;
  sepayAccountName?: string | null;
  minTopupVnd?: number;
  maxTopupVnd?: number;
  suggestedAmount?: number;
}

const PRESET_AMOUNTS = [50_000, 100_000, 200_000, 500_000, 1_000_000, 2_000_000];

export default function TopUpModal({
  isOpen,
  onClose,
  vnpayConfigured,
  sepayConfigured = false,
  sepayBankCode,
  sepayBankAccount,
  sepayAccountName,
  minTopupVnd = 10_000,
  maxTopupVnd = 50_000_000,
  suggestedAmount,
}: TopUpModalProps) {
  const { user } = useAuthStore();
  const [amountText, setAmountText] = useState<string>(
    suggestedAmount && suggestedAmount >= minTopupVnd ? String(suggestedAmount) : '500000'
  );
  const [method, setMethod] = useState<'QR' | 'BANK'>('QR');
  const [selectedBankCode, setSelectedBankCode] = useState<string>('VCB');
  const [bankQuery, setBankQuery] = useState<string>('');
  const [qrOrder, setQrOrder] = useState<PaymentOrder | null>(null);
  const [fallbackQrMemo, setFallbackQrMemo] = useState<string>('');
  const [showQrPopup, setShowQrPopup] = useState<boolean>(false);
  const [qrPaid, setQrPaid] = useState<boolean>(false);
  const [qrExpired, setQrExpired] = useState<boolean>(false);
  const [secondsLeft, setSecondsLeft] = useState<number>(600);
  const [copiedMemo, setCopiedMemo] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const amount = amountText ? parseInt(amountText, 10) : 0;

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setBankQuery('');
    setShowQrPopup(false);
    setQrOrder(null);
    setQrPaid(false);
    setQrExpired(false);
    setSecondsLeft(600);
    setCopiedMemo(false);
    if (suggestedAmount && suggestedAmount >= minTopupVnd) {
      setAmountText(String(suggestedAmount));
    }
  }, [isOpen, suggestedAmount, minTopupVnd]);

  // Đếm ngược hiệu lực mã QR đúng 10 phút (600 giây)
  useEffect(() => {
    if (!showQrPopup || qrPaid || qrExpired) return;
    const deadlineMs = qrOrder?.expiresAt
      ? Math.min(new Date(qrOrder.expiresAt).getTime(), Date.now() + 600_000)
      : Date.now() + 600_000;

    const tick = () => {
      const remain = Math.max(0, Math.ceil((deadlineMs - Date.now()) / 1000));
      setSecondsLeft(remain);
      if (remain <= 0) {
        setQrExpired(true);
        if (qrOrder) {
          paymentApi.getOrderStatus(qrOrder.txnRef).catch(() => {});
        }
      }
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [showQrPopup, qrOrder, qrPaid, qrExpired]);

  // Lắng nghe realtime (SSE + poll dự phòng 3s) khi đang mở pop-up VietQR SePay
  useEffect(() => {
    if (!showQrPopup || !qrOrder || qrPaid || qrExpired) return;
    let active = true;

    const markPaid = () => {
      if (!active) return;
      setQrPaid(true);
      notifyWalletChanged();
    };

    const checkStatus = async () => {
      try {
        const latest = await paymentApi.getOrderStatus(qrOrder.txnRef);
        if (latest.status === 'PAID') {
          markPaid();
        } else if (latest.status === 'EXPIRED' || latest.status === 'FAILED' || latest.status === 'CANCELLED') {
          if (active) setQrExpired(true);
        }
      } catch {
        // Bỏ qua lỗi mạng tạm thời, vòng tiếp theo kiểm tra lại
      }
    };

    const unsubSse = subscribeSocialEvents((evt) => {
      if (evt.type === 'WALLET_UPDATED') {
        checkStatus();
      }
    });

    const pollTimer = window.setInterval(checkStatus, 3000);
    return () => {
      active = false;
      unsubSse();
      window.clearInterval(pollTimer);
    };
  }, [showQrPopup, qrOrder, qrPaid, qrExpired]);

  const filteredBanks = useMemo(() => {
    const q = bankQuery.trim().toLowerCase();
    if (!q) return POPULAR_BANKS;
    return POPULAR_BANKS.filter(
      (b) =>
        b.shortName.toLowerCase().includes(q) ||
        b.name.toLowerCase().includes(q) ||
        b.code.toLowerCase().includes(q)
    );
  }, [bankQuery]);

  if (!isOpen) return null;

  const handleAmountInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const digitsOnly = e.target.value.replace(/\D/g, '');
    setAmountText(digitsOnly.replace(/^0+/, ''));
  };

  const activeMemo = qrOrder?.txnRef || fallbackQrMemo;

  const handleCopyMemo = () => {
    if (!activeMemo) return;
    navigator.clipboard?.writeText(activeMemo).catch(() => {});
    setCopiedMemo(true);
    setTimeout(() => setCopiedMemo(false), 1800);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleanAmount = amountText ? parseInt(amountText, 10) : 0;
    if (!cleanAmount || cleanAmount < minTopupVnd || cleanAmount > maxTopupVnd) {
      setError(`Số tiền nạp phải từ ${formatVnd(minTopupVnd)} đến ${formatVnd(maxTopupVnd)}.`);
      return;
    }

    if (method === 'QR') {
      if (sepayConfigured) {
        setSubmitting(true);
        try {
          const order = await paymentApi.createTopUp(cleanAmount, 'SEPAY_VIETQR');
          setQrOrder(order);
          setQrPaid(false);
          setQrExpired(false);
          setSecondsLeft(600);
          setShowQrPopup(true);
        } catch (err: any) {
          setError(err?.message || 'Không thể tạo mã QR thanh toán. Vui lòng thử lại.');
        } finally {
          setSubmitting(false);
        }
        return;
      }
      // Dự phòng nếu chưa cấu hình SePay trên máy chủ
      const codeSuffix = String(Date.now()).slice(-6);
      setFallbackQrMemo(`NMNAP${user?.id ?? ''}${codeSuffix}`);
      setQrOrder(null);
      setQrPaid(false);
      setQrExpired(false);
      setSecondsLeft(600);
      setShowQrPopup(true);
      return;
    }

    if (!vnpayConfigured) {
      setError('Cổng thanh toán ngân hàng hiện chưa sẵn sàng. Vui lòng chọn Quét mã QR.');
      return;
    }

    setSubmitting(true);
    try {
      const order = await paymentApi.createTopUp(cleanAmount, 'VNPAY_SANDBOX', selectedBankCode || undefined);
      if (order.paymentUrl) {
        window.location.href = order.paymentUrl;
        return;
      }
      setError('Không thể mở cổng thanh toán ngân hàng. Vui lòng thử lại.');
    } catch (err: any) {
      setError(err?.message || 'Không thể khởi tạo giao dịch nạp tiền.');
    } finally {
      setSubmitting(false);
    }
  };

  // Pop-up QR Thanh toán (VietQR động tự xác nhận realtime qua SePay / hiệu lực 10 phút)
  if (showQrPopup) {
    const isDynamicVietQr = Boolean(qrOrder?.paymentUrl);
    const displayAmount = qrOrder?.amountVnd ?? amount;
    const mins = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
    const secs = String(secondsLeft % 60).padStart(2, '0');
    const isLowTime = secondsLeft <= 120;

    return createPortal(
      <div
        className="fixed inset-0 z-[120] bg-black/65 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
        onClick={() => {
          if (qrPaid) {
            onClose();
          } else {
            setShowQrPopup(false);
          }
        }}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-md rounded-2xl bg-surface-container-lowest border border-outline-variant/60 shadow-2xl overflow-hidden my-auto"
        >
          <div className="px-5 py-4 border-b border-outline-variant/40 bg-[#A50064]/8 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <MoMoIcon size={34} />
              <div>
                <h3 className="text-base font-extrabold text-on-surface">
                  {qrPaid
                    ? 'Nạp tiền thành công!'
                    : qrExpired
                      ? 'Giao dịch đã hết hạn'
                      : 'Quét mã QR thanh toán'}
                </h3>
                <p className="text-[11px] text-on-surface-variant">
                  {qrPaid
                    ? 'Số dư đã được cộng tự động vào Ví NipponMaster'
                    : qrExpired
                      ? 'Mã QR đã quá thời hạn 10 phút và không còn hiệu lực'
                      : 'Dùng ứng dụng MoMo hoặc ứng dụng Ngân hàng bất kỳ để quét'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => (qrPaid ? onClose() : setShowQrPopup(false))}
              className="p-1.5 rounded-lg text-outline hover:text-on-surface cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>

          {qrPaid ? (
            <div className="p-7 text-center space-y-4">
              <div className="w-16 h-16 mx-auto rounded-2xl bg-emerald-500/15 text-emerald-600 flex items-center justify-center">
                <CheckCircle2 size={38} />
              </div>
              <div>
                <p className="text-2xl font-black text-emerald-700 dark:text-emerald-400">
                  +{formatVnd(displayAmount)}
                </p>
                <p className="text-xs text-on-surface-variant mt-1">
                  Giao dịch <strong className="font-mono text-on-surface">{activeMemo}</strong> đã được xác nhận tự động.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer"
              >
                Hoàn tất & Xem số dư Ví
              </button>
            </div>
          ) : qrExpired ? (
            <div className="p-7 text-center space-y-4">
              <div className="w-16 h-16 mx-auto rounded-2xl bg-rose-500/15 text-rose-600 flex items-center justify-center">
                <XCircle size={38} />
              </div>
              <div className="space-y-1">
                <p className="text-lg font-extrabold text-on-surface">Thanh toán thất bại — Hết thời gian</p>
                <p className="text-xs text-on-surface-variant leading-relaxed">
                  Mã QR cho giao dịch <strong className="font-mono text-on-surface">{activeMemo}</strong> đã hết hiệu lực sau 10 phút. Vui lòng không chuyển khoản vào mã cũ này.
                </p>
              </div>
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="flex-1 py-2.5 rounded-xl border border-outline-variant text-xs font-bold text-on-surface-variant hover:text-on-surface cursor-pointer"
                >
                  Đóng
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setQrExpired(false);
                    setQrOrder(null);
                    setShowQrPopup(false);
                  }}
                  className="flex-1 py-2.5 rounded-xl bg-primary text-on-primary text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer hover:opacity-95"
                >
                  <RefreshCw size={14} /> Tạo mã QR mới
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="p-5 space-y-3.5 text-center">
                {/* Thanh đếm ngược 10 phút */}
                <div
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold border ${
                    isLowTime
                      ? 'bg-rose-500/12 border-rose-500/35 text-rose-700 dark:text-rose-300'
                      : 'bg-sky-500/10 border-sky-500/30 text-sky-800 dark:text-sky-300'
                  }`}
                >
                  <Clock size={13} />
                  <span>Mã QR hết hạn sau:</span>
                  <span className="font-mono">{mins}:{secs}</span>
                </div>

                <div className="mx-auto w-64 max-w-full rounded-2xl border border-outline-variant/60 bg-white p-3 shadow-sm">
                  <img
                    src={isDynamicVietQr ? qrOrder!.paymentUrl! : '/images/momo-qr.jpg'}
                    alt="Mã QR chuyển khoản thanh toán"
                    className="w-full h-auto rounded-xl object-contain"
                  />
                </div>

                <div className="rounded-xl bg-surface-container-low border border-outline-variant/60 p-3.5 text-left space-y-2 text-xs">
                  {isDynamicVietQr && sepayBankCode && sepayBankAccount && (
                    <div className="flex items-center justify-between gap-2 pb-2 border-b border-outline-variant/40">
                      <span className="text-on-surface-variant">Tài khoản nhận:</span>
                      <div className="text-right">
                        <div className="font-bold text-on-surface">
                          {sepayBankCode} • <span className="font-mono">{sepayBankAccount}</span>
                        </div>
                        {sepayAccountName && (
                          <div className="text-[10px] font-semibold text-on-surface-variant">{sepayAccountName}</div>
                        )}
                      </div>
                    </div>
                  )}
                  <div className="flex items-center justify-between">
                    <span className="text-on-surface-variant">Số tiền cần chuyển:</span>
                    <span className="text-base font-black text-[#A50064]">{formatVnd(displayAmount)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-outline-variant/40">
                    <span className="text-on-surface-variant">Nội dung chuyển khoản:</span>
                    <div className="flex items-center gap-1.5">
                      <strong className="font-mono text-on-surface">{activeMemo}</strong>
                      <button
                        type="button"
                        onClick={handleCopyMemo}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#A50064]/10 text-[#A50064] text-[11px] font-bold cursor-pointer hover:bg-[#A50064]/20"
                      >
                        {copiedMemo ? <Check size={12} /> : <Copy size={12} />}
                        {copiedMemo ? 'Đã chép' : 'Chép'}
                      </button>
                    </div>
                  </div>
                </div>

                {isDynamicVietQr ? (
                  <div className="inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl bg-amber-500/12 border border-amber-500/30 text-amber-800 dark:text-amber-300 text-[11px] font-bold">
                    <Loader2 size={13} className="animate-spin shrink-0" />
                    <span>Đang chờ chuyển khoản... Ví sẽ tự cộng ngay sau khi nhận được tiền.</span>
                  </div>
                ) : (
                  <p className="text-[11px] text-on-surface-variant leading-relaxed">
                    Vui lòng giữ nguyên <strong>nội dung chuyển khoản</strong>. Số dư sẽ được cộng vào Ví sau khi giao dịch được xác nhận.
                  </p>
                )}
              </div>

              <div className="px-5 py-3.5 border-t border-outline-variant/40 bg-surface-container-low/50 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setShowQrPopup(false)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-outline-variant text-xs font-bold text-on-surface-variant hover:text-on-surface cursor-pointer"
                >
                  <ArrowLeft size={14} /> Đổi phương thức
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl bg-[#A50064] hover:opacity-95 text-white text-xs font-extrabold cursor-pointer"
                >
                  Đóng cửa sổ
                </button>
              </div>
            </>
          )}
        </div>
      </div>,
      document.body
    );
  }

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
              <p className="text-[11px] text-on-surface-variant">Chọn mệnh giá và phương thức thanh toán phù hợp</p>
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
                  onClick={() => setAmountText(String(val))}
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

          {/* Nhập số tiền tùy chỉnh (xóa trống hoàn toàn) */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-on-surface-variant mb-1.5">
              Hoặc nhập số tiền khác (từ {formatVnd(minTopupVnd)})
            </label>
            <div className="relative">
              <input
                type="text"
                inputMode="numeric"
                value={amountText}
                onChange={handleAmountInputChange}
                placeholder="Nhập số tiền muốn nạp (VD: 500000)"
                className="w-full px-4 py-2.5 pr-16 rounded-xl border border-outline-variant bg-surface text-base font-extrabold text-on-surface focus:outline-none focus:border-primary"
              />
              {amountText && (
                <button
                  type="button"
                  onClick={() => setAmountText('')}
                  aria-label="Xóa số tiền"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-outline hover:text-on-surface cursor-pointer"
                >
                  Xóa
                </button>
              )}
            </div>
            {amount > 0 && (
              <p className="text-[11px] text-on-surface-variant mt-1">
                Số tiền nạp: <strong className="text-primary">{formatVnd(amount)}</strong>
              </p>
            )}
          </div>

          {/* ĐÚNG 2 PHƯƠNG THỨC THANH TOÁN: 1. Quét QR MoMo/VietQR  2. Tùy chọn ngân hàng */}
          <div className="space-y-2.5">
            <label className="block text-xs font-bold uppercase tracking-wider text-on-surface-variant">
              Chọn phương thức thanh toán
            </label>

            {/* Option 1: Thanh toán qua MoMo / VietQR */}
            <label
              className={`flex items-center gap-3 p-3.5 rounded-xl border cursor-pointer transition-all ${
                method === 'QR'
                  ? 'border-[#A50064] bg-[#A50064]/5'
                  : 'border-outline-variant/60 bg-surface hover:border-[#A50064]/50'
              }`}
            >
              <input
                type="radio"
                name="topupMethod"
                checked={method === 'QR'}
                onChange={() => setMethod('QR')}
                className="accent-[#A50064]"
              />
              <MoMoIcon size={36} />
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-extrabold text-on-surface">Thanh toán qua MoMo / VietQR</span>
                  <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 text-[10px] font-bold">
                    {sepayConfigured ? 'Tự động cộng Ví' : 'VietQR'}
                  </span>
                </div>
                <p className="text-[11px] text-on-surface-variant mt-0.5">
                  Quét mã QR bằng app MoMo hoặc app ngân hàng bất kỳ — tự động xác nhận ngay sau khi chuyển khoản.
                </p>
              </div>
            </label>

            {/* Option 2: Tùy chọn ngân hàng */}
            <label
              className={`flex items-center gap-3 p-3.5 rounded-xl border cursor-pointer transition-all ${
                method === 'BANK'
                  ? 'border-primary bg-primary/5'
                  : 'border-outline-variant/60 bg-surface hover:border-primary/40'
              }`}
            >
              <input
                type="radio"
                name="topupMethod"
                checked={method === 'BANK'}
                onChange={() => setMethod('BANK')}
                className="accent-primary"
              />
              <div className="w-9 h-9 rounded-xl bg-sky-500/15 text-sky-700 flex items-center justify-center shrink-0">
                <Building2 size={20} />
              </div>
              <div className="flex-1 min-w-0">
                <span className="text-sm font-extrabold text-on-surface">Tùy chọn ngân hàng</span>
                <p className="text-[11px] text-on-surface-variant mt-0.5">
                  Chọn ngân hàng nội địa quen thuộc để thanh toán qua thẻ ATM hoặc tài khoản ngân hàng.
                </p>
              </div>
            </label>
          </div>

          {/* Danh sách ngân hàng quen thuộc có ICON + thanh tìm kiếm */}
          {method === 'BANK' && (
            <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant/60 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-on-surface flex items-center gap-1.5">
                  <Building2 size={14} className="text-primary" /> Chọn ngân hàng
                </span>
                {selectedBankCode && (
                  <span className="text-[11px] font-bold text-primary">
                    {POPULAR_BANKS.find((b) => b.code === selectedBankCode)?.shortName || selectedBankCode}
                  </span>
                )}
              </div>

              <div className="relative">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-outline" />
                <input
                  type="text"
                  value={bankQuery}
                  onChange={(e) => setBankQuery(e.target.value)}
                  placeholder="Tìm ngân hàng (VD: Vietcombank, MB, Techcombank, NCB...)"
                  className="w-full pl-9 pr-8 py-2 rounded-xl border border-outline-variant bg-surface text-xs text-on-surface focus:outline-none focus:border-primary"
                />
                {bankQuery && (
                  <button
                    type="button"
                    onClick={() => setBankQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-outline hover:text-on-surface cursor-pointer"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2 max-h-52 overflow-y-auto pr-1">
                {filteredBanks.length === 0 ? (
                  <p className="col-span-full py-4 text-center text-xs text-on-surface-variant">
                    Không tìm thấy ngân hàng phù hợp.
                  </p>
                ) : (
                  filteredBanks.map((bank) => {
                    const isSelected = selectedBankCode === bank.code;
                    return (
                      <button
                        key={bank.code}
                        type="button"
                        onClick={() => setSelectedBankCode(bank.code)}
                        title={bank.name}
                        className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer flex items-center gap-2.5 ${
                          isSelected
                            ? 'border-primary bg-primary/10 text-primary shadow-xs'
                            : 'border-outline-variant/50 bg-surface hover:border-primary/40 text-on-surface'
                        }`}
                      >
                        <BankBrandIcon code={bank.code} size={32} />
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-extrabold truncate">{bank.shortName}</div>
                          <div className="text-[10px] text-on-surface-variant truncate">{bank.name}</div>
                        </div>
                        {isSelected && <Check size={14} className="shrink-0 text-primary" />}
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>

        <div className="px-6 py-4 border-t border-outline-variant/40 bg-surface-container-low/50 flex items-center justify-between gap-3">
          <div className="text-xs text-on-surface-variant flex items-center gap-1.5">
            <ShieldCheck size={15} className="text-emerald-600 shrink-0" />
            <span>Giao dịch an toàn • Bảo mật thanh toán</span>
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
              disabled={submitting || amount <= 0}
              className={`inline-flex items-center gap-1.5 px-5 py-2 rounded-xl text-white text-xs font-bold cursor-pointer hover:opacity-95 disabled:opacity-50 ${
                method === 'QR' ? 'bg-[#A50064]' : 'bg-primary text-on-primary'
              }`}
            >
              {submitting ? (
                <Loader2 size={14} className="animate-spin" />
              ) : method === 'QR' ? (
                <QrCode size={14} />
              ) : (
                <ExternalLink size={14} />
              )}
              {submitting
                ? 'Đang tạo giao dịch...'
                : method === 'QR'
                  ? 'Hiện mã QR thanh toán'
                  : amount > 0
                    ? `Nạp ${formatVnd(amount)}`
                    : 'Nạp tiền'}
            </button>
          </div>
        </div>
      </form>
    </div>,
    document.body
  );
}
