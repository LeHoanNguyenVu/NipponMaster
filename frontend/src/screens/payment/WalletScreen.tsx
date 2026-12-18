import { useCallback, useEffect, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  BookMarked,
  Crown,
  Loader2,
  Plus,
  RefreshCw,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { formatVnd, paymentApi, type WalletSummary, type WalletTransaction } from '../../api/paymentApi';
import { subscribeSocialEvents } from '../../utils/socialRealtime';
import { useAuthStore } from '../../store/useAuthStore';
import type { ScreenType } from '../../App';
import TopUpModal from './TopUpModal';
import TeacherWalletConsole from '../teacher/TeacherWalletConsole';

interface WalletScreenProps {
  onNavigate?: (screen: ScreenType) => void;
}

const TX_TYPE_LABELS: Record<string, string> = {
  TOP_UP: 'Nạp tiền',
  COURSE_PURCHASE: 'Mua khóa học',
  SUBSCRIPTION_PURCHASE: 'Mua gói JLPT',
  TEACHER_EARNING: 'Doanh thu giảng dạy',
  PLATFORM_COMMISSION: 'Hoa hồng nền tảng',
  SUBSCRIPTION_REVENUE: 'Doanh thu gói JLPT',
  PAYOUT_LOCK: 'Tạm giữ rút tiền',
  PAYOUT_COMPLETED: 'Đã giải ngân rút tiền',
  PAYOUT_REFUND: 'Hoàn tiền rút',
  ADMIN_ADJUSTMENT: 'Điều chỉnh Sandbox',
};

export default function WalletScreen({ onNavigate }: WalletScreenProps) {
  const { user } = useAuthStore();
  const isTeacher = (user?.role || '').toLowerCase() === 'teacher';

  if (isTeacher) {
    return (
      <div className="max-w-6xl mx-auto px-4 md:px-8 py-6 pb-20">
        <TeacherWalletConsole />
      </div>
    );
  }

  return <StudentWalletView onNavigate={onNavigate} />;
}

function StudentWalletView({ onNavigate }: WalletScreenProps) {
  const isTeacher = false;

  const [wallet, setWallet] = useState<WalletSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [txFilter, setTxFilter] = useState<'ALL' | 'TOP_UP' | 'SPEND' | 'EARN'>('ALL');
  const [showTopUp, setShowTopUp] = useState(false);

  const loadWallet = useCallback(async () => {
    try {
      setError(null);
      const data = await paymentApi.getMyWallet();
      setWallet(data);
    } catch (err: any) {
      setError(err?.message || 'Không thể tải thông tin ví.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadWallet();
    const unsubSse = subscribeSocialEvents((evt) => {
      if (evt.type === 'WALLET_UPDATED') {
        loadWallet();
      }
    });
    const onLocalUpdate = () => loadWallet();
    window.addEventListener('nippon:wallet-updated', onLocalUpdate);
    return () => {
      unsubSse();
      window.removeEventListener('nippon:wallet-updated', onLocalUpdate);
    };
  }, [loadWallet]);

  const filteredTx: WalletTransaction[] = (wallet?.recentTransactions || []).filter((tx) => {
    if (txFilter === 'ALL') return true;
    if (txFilter === 'TOP_UP') return tx.txType === 'TOP_UP' || tx.txType === 'ADMIN_ADJUSTMENT';
    if (txFilter === 'SPEND') return tx.txType === 'COURSE_PURCHASE' || tx.txType === 'SUBSCRIPTION_PURCHASE';
    return tx.txType === 'TEACHER_EARNING' || tx.txType.startsWith('PAYOUT');
  });

  return (
    <div className="max-w-6xl mx-auto px-4 md:px-8 py-6 pb-20 space-y-6 font-sans">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-primary/10 text-primary text-[11px] font-extrabold uppercase tracking-wider mb-1">
            <Wallet size={13} /> Ví điện tử NipponMaster
          </div>
          <h1 className="text-2xl md:text-3xl font-serif font-extrabold text-on-surface">
            Ví & Lịch sử Thanh toán
          </h1>
          <p className="text-sm text-on-surface-variant mt-0.5">
            {isTeacher
              ? 'Quản lý số dư ví cá nhân, doanh thu tự động từ học viên và lịch sử giao dịch.'
              : 'Nạp tiền qua VNPay Sandbox (NCB) để mua khóa học Giảng viên hoặc mở khóa gói JLPT hệ thống.'}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={loadWallet}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-outline-variant bg-surface-container-lowest text-xs font-bold text-on-surface-variant hover:text-on-surface cursor-pointer"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Làm mới
          </button>
          <button
            type="button"
            onClick={() => setShowTopUp(true)}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-primary text-on-primary text-xs font-extrabold shadow-sm hover:opacity-95 cursor-pointer"
          >
            <Plus size={16} /> Nạp tiền vào Ví
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-2xl bg-error-container/30 border border-error/40 text-xs font-semibold text-error">
          {error}
        </div>
      )}

      {loading && !wallet ? (
        <div className="py-20 flex justify-center">
          <Loader2 size={28} className="animate-spin text-primary" />
        </div>
      ) : wallet ? (
        <>
          {/* KPI Summary Cards */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="md:col-span-2 rounded-2xl bg-gradient-to-br from-primary via-rose-700 to-rose-900 text-white p-6 shadow-lg flex flex-col justify-between gap-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs uppercase tracking-widest text-white/75 font-bold">Số dư khả dụng</p>
                  <p className="text-3xl md:text-4xl font-black tracking-tight mt-1">
                    {formatVnd(wallet.balanceVnd)}
                  </p>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-white/15 text-[11px] font-bold inline-flex items-center gap-1">
                  <ShieldCheck size={13} />
                  {wallet.vnpayConfigured ? 'VNPay Sandbox sẵn sàng' : 'Dev Simulator'}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-white/15">
                <button
                  type="button"
                  onClick={() => setShowTopUp(true)}
                  className="px-4 py-2 rounded-xl bg-white text-primary text-xs font-extrabold hover:bg-white/90 cursor-pointer"
                >
                  + Nạp tiền ngay
                </button>
                {!isTeacher && onNavigate && (
                  <>
                    <button
                      type="button"
                      onClick={() => onNavigate('courses')}
                      className="px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <BookMarked size={14} /> Khóa học Giảng viên
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigate('pricing')}
                      className="px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Crown size={14} /> Gói Level JLPT
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="rounded-2xl bg-surface-container-lowest border border-outline-variant/60 p-5 flex flex-col justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
                {isTeacher ? 'Tổng doanh thu ròng' : 'Tổng tiền đã nạp'}
              </span>
              <p className="text-2xl font-black text-emerald-700 dark:text-emerald-400 mt-2">
                {formatVnd(isTeacher ? wallet.totalEarnedVnd : wallet.totalDepositedVnd)}
              </p>
              <p className="text-[11px] text-on-surface-variant mt-2">
                {isTeacher
                  ? `Tỷ lệ chia nền tảng hiện tại: ${wallet.commissionRate}%`
                  : 'Qua cổng VNPay Sandbox (NCB)'}
              </p>
            </div>

            <div className="rounded-2xl bg-surface-container-lowest border border-outline-variant/60 p-5 flex flex-col justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
                {isTeacher ? 'Đang chờ rút (Locked)' : 'Tổng đã chi tiêu'}
              </span>
              <p className="text-2xl font-black text-on-surface mt-2">
                {formatVnd(isTeacher ? wallet.lockedBalanceVnd : wallet.totalSpentVnd)}
              </p>
              <p className="text-[11px] text-on-surface-variant mt-2">
                {isTeacher
                  ? `Đã rút thành công: ${formatVnd(wallet.totalWithdrawnVnd)}`
                  : 'Khóa học & gói JLPT đã mua'}
              </p>
            </div>
          </div>

          {/* Transaction Ledger */}
          <div className="rounded-2xl bg-surface-container-lowest border border-outline-variant/60 overflow-hidden shadow-xs">
            <div className="px-5 py-4 border-b border-outline-variant/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-extrabold text-on-surface">Sổ lịch sử giao dịch Ví</h2>
                <p className="text-xs text-on-surface-variant">Hiển thị 30 biến động số dư gần nhất</p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: 'ALL', label: 'Tất cả' },
                  { id: 'TOP_UP', label: 'Nạp tiền' },
                  { id: 'SPEND', label: 'Mua học liệu' },
                  ...(isTeacher ? [{ id: 'EARN', label: 'Doanh thu / Rút' }] : []),
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setTxFilter(f.id as any)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                      txFilter === f.id
                        ? 'bg-primary text-on-primary'
                        : 'bg-surface-container-low text-on-surface-variant hover:text-on-surface'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {filteredTx.length === 0 ? (
              <div className="py-14 text-center space-y-3">
                <p className="text-sm text-on-surface-variant">Chưa có giao dịch nào trong mục này.</p>
                <button
                  type="button"
                  onClick={() => setShowTopUp(true)}
                  className="px-4 py-2 rounded-xl bg-primary/10 text-primary text-xs font-bold hover:bg-primary/20 cursor-pointer"
                >
                  + Nạp tiền thử nghiệm ngay
                </button>
              </div>
            ) : (
              <div className="divide-y divide-outline-variant/30">
                {filteredTx.map((tx) => {
                  const isCredit = tx.direction === 'CREDIT';
                  return (
                    <div
                      key={tx.id}
                      className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-surface-container-low/40 transition-colors"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <div
                          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                            isCredit
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                              : 'bg-rose-500/15 text-rose-700 dark:text-rose-400'
                          }`}
                        >
                          {isCredit ? <ArrowDownLeft size={16} /> : <ArrowUpRight size={16} />}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-bold text-on-surface truncate">{tx.description}</span>
                            <span className="px-2 py-0.5 rounded-full bg-surface-container text-[10px] font-bold text-on-surface-variant">
                              {TX_TYPE_LABELS[tx.txType] || tx.txType}
                            </span>
                          </div>
                          <p className="text-[11px] text-outline mt-0.5 font-mono">
                            {new Date(tx.createdAt).toLocaleString('vi-VN')} • Số dư sau GD: {formatVnd(tx.balanceAfterVnd)}
                          </p>
                        </div>
                      </div>
                      <div
                        className={`text-sm font-black font-mono shrink-0 ${
                          isCredit ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {isCredit ? '+' : '-'}
                        {formatVnd(tx.amountVnd)}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      ) : null}

      <TopUpModal
        isOpen={showTopUp}
        onClose={() => setShowTopUp(false)}
        vnpayConfigured={wallet?.vnpayConfigured ?? true}
        sandboxSimulatorEnabled={wallet?.sandboxSimulatorEnabled ?? true}
        minTopupVnd={wallet?.minTopupVnd}
        maxTopupVnd={wallet?.maxTopupVnd}
      />
    </div>
  );
}
