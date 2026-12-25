import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  BookMarked,
  CheckCircle2,
  Crown,
  Landmark,
  Loader2,
  ShieldCheck,
  Wallet,
  XCircle,
} from 'lucide-react';
import { formatVnd, notifyWalletChanged, paymentApi, type PaymentOrder } from '../../api/paymentApi';
import { useAuthStore } from '../../store/useAuthStore';
import type { ScreenType } from '../../App';

interface PaymentResultScreenProps {
  onNavigate: (screen: ScreenType) => void;
}

function parsePaymentHashParams(): { txnRef: string; statusHint: string; mode: string } {
  const hash = window.location.hash || '';
  const qIdx = hash.indexOf('?');
  if (qIdx < 0) return { txnRef: '', statusHint: '', mode: '' };
  const params = new URLSearchParams(hash.slice(qIdx + 1));
  return {
    txnRef: params.get('txnRef') || '',
    statusHint: params.get('status') || '',
    mode: params.get('mode') || '',
  };
}

export default function PaymentResultScreen({ onNavigate }: PaymentResultScreenProps) {
  const [hashParams, setHashParams] = useState(parsePaymentHashParams);
  const { txnRef, statusHint } = hashParams;
  const [order, setOrder] = useState<PaymentOrder | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Dev Simulator OTP state
  const [otp, setOtp] = useState('123456');
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    const onHashChange = () => setHashParams(parsePaymentHashParams());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const loadOrder = useCallback(async () => {
    if (!txnRef) {
      setLoading(false);
      setError('Thiếu mã giao dịch thanh toán.');
      return;
    }
    try {
      setLoading(true);
      setError(null);
      const data = await paymentApi.getOrderStatus(txnRef);
      setOrder(data);
      if (data.status === 'PAID') {
        notifyWalletChanged();
        if (data.orderType === 'SUBSCRIPTION_DIRECT') {
          useAuthStore.getState().fetchMe().catch(() => {});
        }
      }
    } catch (err: any) {
      setError(err?.message || 'Không thể tra cứu trạng thái giao dịch.');
    } finally {
      setLoading(false);
    }
  }, [txnRef]);

  useEffect(() => {
    loadOrder();
  }, [loadOrder]);

  const handleConfirmSimulator = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!txnRef) return;
    setConfirming(true);
    setError(null);
    try {
      const updated = await paymentApi.confirmSandboxOrder(txnRef, otp);
      setOrder(updated);
      if (updated.status === 'PAID' && updated.orderType === 'SUBSCRIPTION_DIRECT') {
        useAuthStore.getState().fetchMe().catch(() => {});
      }
    } catch (err: any) {
      setError(err?.message || 'Xác nhận OTP thất bại.');
    } finally {
      setConfirming(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center p-6 gap-3">
        <Loader2 size={32} className="animate-spin text-primary" />
        <p className="text-sm font-semibold text-on-surface-variant">Đang xác minh giao dịch từ máy chủ...</p>
      </div>
    );
  }

  // Màn hình nhập OTP cho Dev Sandbox Simulator (chỉ khi đơn đang PENDING & gateway = DEV_SIMULATOR)
  if (order && order.status === 'PENDING' && order.gateway === 'DEV_SIMULATOR') {
    return (
      <div className="max-w-md mx-auto px-4 py-12 font-sans">
        <form
          onSubmit={handleConfirmSimulator}
          className="rounded-3xl bg-surface-container-lowest border border-outline-variant/60 shadow-xl p-6 space-y-5"
        >
          <div className="text-center space-y-2">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-sky-500/15 text-sky-700 flex items-center justify-center">
              <Landmark size={24} />
            </div>
            <h2 className="text-lg font-extrabold text-on-surface">Xác nhận thanh toán nhanh</h2>
            <p className="text-xs text-on-surface-variant">
              Mã giao dịch: <strong className="font-mono text-on-surface">{order.txnRef}</strong>
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-surface-container-low border border-outline-variant/50 flex items-center justify-between">
            <span className="text-xs font-semibold text-on-surface-variant">Số tiền thanh toán</span>
            <span className="text-xl font-black text-primary">{formatVnd(order.amountVnd)}</span>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-error-container/30 border border-error/40 text-xs font-semibold text-error">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-on-surface mb-1.5">Nhập mã xác nhận giao dịch</label>
            <input
              type="text"
              required
              value={otp}
              onChange={(e) => setOtp(e.target.value)}
              className="w-full px-4 py-3 rounded-xl border border-outline-variant bg-surface text-center text-lg font-mono font-extrabold tracking-widest text-on-surface"
            />
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => onNavigate('wallet')}
              className="flex-1 py-2.5 rounded-xl border border-outline-variant text-xs font-bold text-on-surface-variant cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={confirming}
              className="flex-1 py-2.5 rounded-xl bg-primary text-on-primary text-xs font-extrabold cursor-pointer disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
            >
              {confirming ? <Loader2 size={14} className="animate-spin" /> : <ShieldCheck size={15} />}
              {confirming ? 'Đang xác nhận...' : 'Xác nhận thanh toán'}
            </button>
          </div>
        </form>
      </div>
    );
  }

  const isPaid = order?.status === 'PAID';
  const orderTypeLabel =
    order?.orderType === 'COURSE_DIRECT'
      ? 'Thanh toán Khóa học Giảng viên'
      : order?.orderType === 'SUBSCRIPTION_DIRECT'
        ? 'Mua Gói Level JLPT Hệ thống'
        : 'Nạp tiền vào Ví NipponMaster';

  return (
    <div className="max-w-lg mx-auto px-4 py-12 font-sans">
      <div className="rounded-3xl bg-surface-container-lowest border border-outline-variant/60 shadow-xl p-7 text-center space-y-5">
        <div
          className={`w-16 h-16 mx-auto rounded-2xl flex items-center justify-center ${
            isPaid
              ? 'bg-emerald-500/15 text-emerald-600'
              : 'bg-rose-500/15 text-rose-600'
          }`}
        >
          {isPaid ? <CheckCircle2 size={36} /> : <XCircle size={36} />}
        </div>

        <div className="space-y-1">
          <h2 className="text-2xl font-serif font-extrabold text-on-surface">
            {isPaid ? 'Thanh toán thành công!' : 'Giao dịch chưa hoàn tất'}
          </h2>
          <p className="text-xs text-on-surface-variant">
            {error
              || (isPaid
                ? 'Hệ thống đã xác nhận thanh toán và cập nhật quyền lợi tức thì.'
                : `Trạng thái: ${order?.status || statusHint || 'FAILED'}. Không có khoản tiền nào bị trừ.`)}
          </p>
        </div>

        {order && (
          <div className="p-4 rounded-2xl bg-surface-container-low border border-outline-variant/50 text-left space-y-2 text-xs">
            <div className="flex justify-between">
              <span className="text-on-surface-variant">Nội dung:</span>
              <span className="font-bold text-on-surface">{orderTypeLabel}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-on-surface-variant">Mã đơn hàng:</span>
              <span className="font-mono font-bold text-on-surface">{order.txnRef}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-on-surface-variant">Cổng thanh toán:</span>
              <span className="font-semibold text-on-surface">
                {order.gateway === 'VNPAY_SANDBOX' ? 'Cổng VNPay' : 'Thanh toán nội bộ'}{' '}
                {order.bankCode && order.bankCode !== 'NCB_SIM' ? `(${order.bankCode})` : ''}
              </span>
            </div>
            {order.gatewayTransactionNo && (
              <div className="flex justify-between">
                <span className="text-on-surface-variant">Mã giao dịch NH:</span>
                <span className="font-mono text-on-surface">{order.gatewayTransactionNo}</span>
              </div>
            )}
            <div className="flex justify-between pt-2 border-t border-outline-variant/40 text-sm">
              <span className="font-bold text-on-surface">Số tiền:</span>
              <span className="font-black text-primary">{formatVnd(order.amountVnd)}</span>
            </div>
          </div>
        )}

        <div className="flex flex-wrap justify-center gap-2.5 pt-2">
          <button
            type="button"
            onClick={() => onNavigate('wallet')}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-primary text-on-primary text-xs font-extrabold cursor-pointer hover:opacity-95"
          >
            <Wallet size={14} /> Về Ví của tôi
          </button>
          {order?.orderType === 'COURSE_DIRECT' && (
            <button
              type="button"
              onClick={() => onNavigate('courses')}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-outline-variant bg-surface text-xs font-bold text-on-surface cursor-pointer"
            >
              <BookMarked size={14} /> Vào Khóa học ngay
            </button>
          )}
          {order?.orderType === 'SUBSCRIPTION_DIRECT' && (
            <button
              type="button"
              onClick={() => onNavigate('pricing')}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-outline-variant bg-surface text-xs font-bold text-on-surface cursor-pointer"
            >
              <Crown size={14} /> Xem Gói JLPT
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('dashboard')}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-outline-variant text-xs font-semibold text-on-surface-variant cursor-pointer"
          >
            <ArrowLeft size={14} /> Trang chủ
          </button>
        </div>
      </div>
    </div>
  );
}
