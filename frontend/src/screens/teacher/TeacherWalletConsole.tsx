import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  Clock,
  Landmark,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Send,
  Wallet,
  XCircle,
} from 'lucide-react';
import {
  formatVnd,
  paymentApi,
  type TeacherWalletDashboard,
} from '../../api/paymentApi';
import { subscribeSocialEvents } from '../../utils/socialRealtime';
import TopUpModal from '../payment/TopUpModal';

const VN_BANKS = [
  { code: 'NCB', name: 'Ngân hàng TMCP Quốc Dân (NCB)' },
  { code: 'VCB', name: 'Vietcombank — TMCP Ngoại Thương VN' },
  { code: 'TCB', name: 'Techcombank — TMCP Kỹ Thương VN' },
  { code: 'MB', name: 'MB Bank — TMCP Quân Đội' },
  { code: 'ACB', name: 'ACB — TMCP Á Châu' },
  { code: 'BIDV', name: 'BIDV — Đầu tư và Phát triển VN' },
  { code: 'VTB', name: 'VietinBank — Công Thương VN' },
  { code: 'VPB', name: 'VPBank — Việt Nam Thịnh Vượng' },
  { code: 'TPB', name: 'TPBank — Tiên Phong' },
  { code: 'STB', name: 'Sacombank — Sài Gòn Thương Tín' },
];

export default function TeacherWalletConsole() {
  const [data, setData] = useState<TeacherWalletDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [showTopUp, setShowTopUp] = useState(false);

  // Bank Account Form
  const bankInitializedRef = useRef(false);
  const [bankCode, setBankCode] = useState('NCB');
  const [bankSearch, setBankSearch] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [accountHolderName, setAccountHolderName] = useState('');
  const [branchName, setBranchName] = useState('');
  const [savingBank, setSavingBank] = useState(false);

  // Payout Request Form (dạng string để hỗ trợ xóa trống hoàn toàn)
  const [payoutAmountText, setPayoutAmountText] = useState<string>('100000');
  const payoutAmount = payoutAmountText ? parseInt(payoutAmountText, 10) : 0;
  const [payoutNote, setPayoutNote] = useState('');
  const [submittingPayout, setSubmittingPayout] = useState(false);

  const filteredBanks = useMemo(() => {
    const q = bankSearch.trim().toLowerCase();
    if (!q) return VN_BANKS;
    return VN_BANKS.filter(
      (b) => b.code.toLowerCase().includes(q) || b.name.toLowerCase().includes(q)
    );
  }, [bankSearch]);

  const loadDashboard = useCallback(async (opts?: { showSpinner?: boolean; syncBankForm?: boolean }) => {
    try {
      if (opts?.showSpinner) setLoading(true);
      setError(null);
      const res = await paymentApi.getTeacherWallet();
      setData(res);
      if (res.bankAccount && (!bankInitializedRef.current || opts?.syncBankForm)) {
        bankInitializedRef.current = true;
        setBankCode(res.bankAccount.bankCode);
        setAccountNumber(res.bankAccount.accountNumber);
        setAccountHolderName(res.bankAccount.accountHolderName);
        setBranchName(res.bankAccount.branchName || '');
      }
      if (res.wallet.balanceVnd >= res.wallet.minPayoutVnd) {
        setPayoutAmountText((prevText) => {
          const prev = prevText ? parseInt(prevText, 10) : 0;
          return prev < res.wallet.minPayoutVnd || prev > res.wallet.balanceVnd
            ? String(res.wallet.balanceVnd)
            : prevText;
        });
      }
    } catch (err: any) {
      setError(err?.message || 'Không thể tải dữ liệu Ví doanh thu Giảng viên.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
    const unsub = subscribeSocialEvents((evt) => {
      if (evt.type === 'WALLET_UPDATED') {
        loadDashboard();
      }
    });
    const onLocal = () => loadDashboard();
    window.addEventListener('nippon:wallet-updated', onLocal);
    return () => {
      unsub();
      window.removeEventListener('nippon:wallet-updated', onLocal);
    };
  }, [loadDashboard]);

  const handleSaveBank = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingBank(true);
    setFeedback(null);
    try {
      const bankObj = VN_BANKS.find((b) => b.code === bankCode) || VN_BANKS[0];
      await paymentApi.saveTeacherBankAccount({
        bankCode: bankObj.code,
        bankName: bankObj.name,
        accountNumber: accountNumber.trim(),
        accountHolderName: accountHolderName.trim().toUpperCase(),
        branchName: branchName.trim() || undefined,
      });
      setFeedback({ type: 'success', text: 'Đã lưu tài khoản ngân hàng nhận tiền thành công!' });
      await loadDashboard({ syncBankForm: true });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Không thể lưu tài khoản ngân hàng.' });
    } finally {
      setSavingBank(false);
    }
  };

  const handleRequestPayout = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingPayout(true);
    setFeedback(null);
    try {
      await paymentApi.createTeacherPayout(Math.round(Number(payoutAmount) || 0), payoutNote.trim() || undefined);
      setPayoutNote('');
      setFeedback({
        type: 'success',
        text: `Đã gửi yêu cầu rút ${formatVnd(payoutAmount)} tới Quản trị viên (số tiền đã tạm khóa chờ duyệt).`,
      });
      await loadDashboard();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Không thể tạo yêu cầu rút tiền.' });
    } finally {
      setSubmittingPayout(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="py-20 flex justify-center">
        <Loader2 size={28} className="animate-spin text-primary" />
      </div>
    );
  }

  const wallet = data?.wallet;
  const rev = data?.revenueSummary;
  const commissionRate = wallet?.commissionRate ?? 15;
  const teacherKeepRate = Math.max(0, 100 - commissionRate);

  return (
    <div className="space-y-6 font-sans">
      {/* Banner Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-gradient-to-r from-primary/10 via-surface-container-low to-emerald-500/10 p-6 rounded-3xl border border-outline-variant/50">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-primary mb-1">
            <Wallet size={14} /> Ví Doanh thu & Đối soát Giảng viên
          </div>
          <h2 className="text-2xl font-serif font-extrabold text-on-surface">
            Tài chính Giảng dạy ({teacherKeepRate}% Thực nhận / {commissionRate}% Hệ thống)
          </h2>
          <p className="text-xs text-on-surface-variant mt-1">
            Mỗi khi học viên mua khóa học của bạn, {teacherKeepRate}% học phí tự động cộng ngay vào Số dư khả dụng.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => loadDashboard({ showSpinner: true })}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-outline-variant bg-surface-container-lowest text-xs font-bold text-on-surface-variant hover:text-on-surface cursor-pointer"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Làm mới
          </button>
          <button
            type="button"
            onClick={() => setShowTopUp(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-on-primary text-xs font-extrabold cursor-pointer hover:opacity-95"
          >
            <Plus size={15} /> Nạp tiền vào Ví
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-2xl bg-error-container/30 border border-error/40 text-xs font-semibold text-error">
          {error}
        </div>
      )}

      {feedback && (
        <div
          className={`p-3.5 rounded-2xl border text-xs font-bold flex items-center justify-between ${
            feedback.type === 'success'
              ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-800 dark:text-emerald-300'
              : 'bg-error-container/30 border-error/40 text-error'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} className="underline cursor-pointer">
            Đóng
          </button>
        </div>
      )}

      {wallet && (
        <>
          {/* 4 KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-800 text-white p-5 shadow-md">
              <p className="text-[11px] uppercase tracking-wider text-white/80 font-bold">Số dư khả dụng (Rút ngay)</p>
              <p className="text-2xl font-black mt-1.5">{formatVnd(wallet.balanceVnd)}</p>
              <p className="text-[11px] text-white/75 mt-2">Tối thiểu mỗi lần rút: {formatVnd(wallet.minPayoutVnd)}</p>
            </div>

            <div className="rounded-2xl bg-surface-container-lowest border border-outline-variant/60 p-5">
              <p className="text-[11px] uppercase tracking-wider text-on-surface-variant font-bold">Đang chờ duyệt rút (Locked)</p>
              <p className="text-2xl font-black text-amber-600 mt-1.5">{formatVnd(wallet.lockedBalanceVnd)}</p>
              <p className="text-[11px] text-on-surface-variant mt-2">
                {(data?.payouts || []).filter((p) => p.status === 'PENDING').length} phiếu đang chờ Admin chuyển
              </p>
            </div>

            <div className="rounded-2xl bg-surface-container-lowest border border-outline-variant/60 p-5">
              <p className="text-[11px] uppercase tracking-wider text-on-surface-variant font-bold">Tổng thu nhập ròng ({teacherKeepRate}%)</p>
              <p className="text-2xl font-black text-primary mt-1.5">{formatVnd(wallet.totalEarnedVnd)}</p>
              <p className="text-[11px] text-on-surface-variant mt-2">
                Tổng học phí gốc: {formatVnd(rev?.grossRevenueVnd || 0)} • {rev?.totalPaidEnrollments || 0} lượt mua
              </p>
            </div>

            <div className="rounded-2xl bg-surface-container-lowest border border-outline-variant/60 p-5">
              <p className="text-[11px] uppercase tracking-wider text-on-surface-variant font-bold">Tổng đã giải ngân về NH</p>
              <p className="text-2xl font-black text-on-surface mt-1.5">{formatVnd(wallet.totalWithdrawnVnd)}</p>
              <p className="text-[11px] text-on-surface-variant mt-2">Đã nạp cá nhân: {formatVnd(wallet.totalDepositedVnd)}</p>
            </div>
          </div>

          {/* Bank Account + Payout Request Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Form 1: Cài đặt tài khoản ngân hàng */}
            <form
              onSubmit={handleSaveBank}
              className="rounded-2xl bg-surface-container-lowest border border-outline-variant/60 p-6 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-extrabold text-on-surface flex items-center gap-2">
                  <Building2 size={18} className="text-primary" /> Tài khoản Ngân hàng nhận tiền
                </h3>
                {data?.bankAccount && (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 text-[10px] font-bold">
                    Đã liên kết
                  </span>
                )}
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-bold text-on-surface mb-1">Ngân hàng *</label>
                  <div className="relative mb-1.5">
                    <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-outline" />
                    <input
                      type="text"
                      value={bankSearch}
                      onChange={(e) => setBankSearch(e.target.value)}
                      placeholder="Tìm kiếm ngân hàng (VD: Vietcombank, MB, NCB...)"
                      className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-outline-variant/70 bg-surface text-xs text-on-surface focus:outline-none focus:border-primary"
                    />
                  </div>
                  <select
                    value={bankCode}
                    onChange={(e) => setBankCode(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-outline-variant bg-surface text-xs font-semibold text-on-surface"
                  >
                    {(filteredBanks.length > 0 ? filteredBanks : VN_BANKS).map((b) => (
                      <option key={b.code} value={b.code}>
                        [{b.code}] {b.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-on-surface mb-1">Số tài khoản *</label>
                    <input
                      type="text"
                      required
                      minLength={6}
                      maxLength={30}
                      value={accountNumber}
                      onChange={(e) => setAccountNumber(e.target.value)}
                      placeholder="VD: 9704198526191432198"
                      className="w-full px-3 py-2.5 rounded-xl border border-outline-variant bg-surface text-xs font-mono text-on-surface"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-on-surface mb-1">Tên chủ tài khoản (Không dấu) *</label>
                    <input
                      type="text"
                      required
                      value={accountHolderName}
                      onChange={(e) => setAccountHolderName(e.target.value.toUpperCase())}
                      placeholder="VD: TRAN GIANG VIEN"
                      className="w-full px-3 py-2.5 rounded-xl border border-outline-variant bg-surface text-xs font-bold uppercase text-on-surface"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-on-surface mb-1">Chi nhánh (tùy chọn)</label>
                  <input
                    type="text"
                    value={branchName}
                    onChange={(e) => setBranchName(e.target.value)}
                    placeholder="VD: Chi nhánh TP.HCM"
                    className="w-full px-3 py-2.5 rounded-xl border border-outline-variant bg-surface text-xs text-on-surface"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={savingBank}
                className="w-full py-2.5 rounded-xl bg-surface-container-high hover:bg-primary hover:text-on-primary text-on-surface text-xs font-extrabold transition-colors cursor-pointer disabled:opacity-50"
              >
                {savingBank ? 'Đang lưu...' : 'Lưu thông tin tài khoản ngân hàng'}
              </button>
            </form>

            {/* Form 2: Tạo yêu cầu rút tiền */}
            <form
              onSubmit={handleRequestPayout}
              className="rounded-2xl bg-surface-container-lowest border border-outline-variant/60 p-6 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-extrabold text-on-surface flex items-center gap-2">
                  <Landmark size={18} className="text-emerald-600" /> Gửi yêu cầu rút tiền
                </h3>
                <button
                  type="button"
                  disabled={wallet.balanceVnd < wallet.minPayoutVnd}
                  onClick={() => setPayoutAmountText(String(wallet.balanceVnd))}
                  className="text-[11px] font-bold text-primary hover:underline cursor-pointer disabled:opacity-40"
                >
                  Rút toàn bộ ({formatVnd(wallet.balanceVnd)})
                </button>
              </div>

              {!data?.bankAccount && (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-800 dark:text-amber-300 font-semibold">
                  Bạn cần lưu tài khoản ngân hàng bên trái trước khi tạo phiếu rút tiền.
                </div>
              )}

              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-bold text-on-surface mb-1">
                    Số tiền muốn rút (VND, tối thiểu {formatVnd(wallet.minPayoutVnd)}) *
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    value={payoutAmountText}
                    onChange={(e) => setPayoutAmountText(e.target.value.replace(/\D/g, '').replace(/^0+/, ''))}
                    placeholder="Nhập số tiền muốn rút"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-outline-variant bg-surface text-base font-black text-on-surface"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-on-surface mb-1">Ghi chú cho Quản trị viên (tùy chọn)</label>
                  <input
                    type="text"
                    maxLength={300}
                    value={payoutNote}
                    onChange={(e) => setPayoutNote(e.target.value)}
                    placeholder="VD: Đối soát doanh thu lớp N3 đợt tháng 12..."
                    className="w-full px-3 py-2.5 rounded-xl border border-outline-variant bg-surface text-xs text-on-surface"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submittingPayout || !data?.bankAccount || wallet.balanceVnd < wallet.minPayoutVnd}
                className="w-full py-2.5 rounded-xl bg-primary text-on-primary text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer hover:opacity-95 disabled:opacity-45"
              >
                {submittingPayout ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                {submittingPayout ? 'Đang gửi yêu cầu...' : `Gửi yêu cầu rút ${formatVnd(payoutAmount)}`}
              </button>
            </form>
          </div>

          {/* Payout History */}
          <div className="rounded-2xl bg-surface-container-lowest border border-outline-variant/60 overflow-hidden">
            <div className="px-5 py-4 border-b border-outline-variant/40">
              <h3 className="text-base font-extrabold text-on-surface">Lịch sử Yêu cầu Rút tiền</h3>
            </div>
            {(data?.payouts || []).length === 0 ? (
              <p className="py-10 text-center text-xs text-on-surface-variant">Chưa có phiếu yêu cầu rút tiền nào.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-surface-container-low text-on-surface-variant uppercase text-[10px]">
                    <tr>
                      <th className="text-left px-4 py-2.5">Mã phiếu</th>
                      <th className="text-left px-4 py-2.5">Ngân hàng nhận</th>
                      <th className="text-right px-4 py-2.5">Số tiền</th>
                      <th className="text-left px-4 py-2.5">Trạng thái</th>
                      <th className="text-left px-4 py-2.5">Mã chuyển / Ghi chú Admin</th>
                      <th className="text-right px-4 py-2.5">Ngày tạo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline-variant/30">
                    {(data?.payouts || []).map((p) => (
                      <tr key={p.id} className="hover:bg-surface-container-low/40">
                        <td className="px-4 py-3 font-mono font-bold text-on-surface">#{p.id}</td>
                        <td className="px-4 py-3">
                          <div className="font-bold text-on-surface">
                            [{p.bankCode}] {p.accountNumber}
                          </div>
                          <div className="text-[10px] text-outline">{p.accountHolderName}</div>
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-black text-on-surface">
                          {formatVnd(p.amountVnd)}
                        </td>
                        <td className="px-4 py-3">
                          {p.status === 'APPROVED' && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 font-bold text-[10px]">
                              <CheckCircle2 size={11} /> Đã chuyển khoản
                            </span>
                          )}
                          {p.status === 'PENDING' && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-800 font-bold text-[10px]">
                              <Clock size={11} /> Chờ Admin duyệt
                            </span>
                          )}
                          {p.status === 'REJECTED' && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-700 font-bold text-[10px]">
                              <XCircle size={11} /> Từ chối (Đã hoàn ví)
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-on-surface-variant">
                          {p.transferRef && <span className="font-mono font-bold text-emerald-700 mr-2">Ref: {p.transferRef}</span>}
                          {p.adminNote || p.teacherNote || '—'}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-outline">
                          {new Date(p.createdAt).toLocaleString('vi-VN')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Course Payment Breakdown (85% / 15%) */}
          {rev && rev.recentPayments.length > 0 && (
            <div className="rounded-2xl bg-surface-container-lowest border border-outline-variant/60 overflow-hidden">
              <div className="px-5 py-4 border-b border-outline-variant/40">
                <h3 className="text-base font-extrabold text-on-surface">Chi tiết Đơn Học viên mua Khóa học (Ăn chia tự động)</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-surface-container-low text-on-surface-variant uppercase text-[10px]">
                    <tr>
                      <th className="text-left px-4 py-2.5">Học viên</th>
                      <th className="text-left px-4 py-2.5">Khóa học</th>
                      <th className="text-right px-4 py-2.5">Giá gốc (100%)</th>
                      <th className="text-right px-4 py-2.5">Phí hệ thống</th>
                      <th className="text-right px-4 py-2.5">Thực nhận vào Ví</th>
                      <th className="text-right px-4 py-2.5">Thời gian</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline-variant/30">
                    {rev.recentPayments.map((pm) => (
                      <tr key={pm.id}>
                        <td className="px-4 py-2.5 font-bold text-on-surface">{pm.studentName}</td>
                        <td className="px-4 py-2.5 text-on-surface-variant">{pm.classroomName}</td>
                        <td className="px-4 py-2.5 text-right font-mono">{formatVnd(pm.amountVnd)}</td>
                        <td className="px-4 py-2.5 text-right font-mono text-rose-600">
                          -{formatVnd(pm.platformFeeVnd)} ({pm.platformFeeRate}%)
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono font-black text-emerald-700">
                          +{formatVnd(pm.teacherNetVnd)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-outline">
                          {pm.createdAt ? new Date(pm.createdAt).toLocaleString('vi-VN') : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Wallet Ledger */}
          <div className="rounded-2xl bg-surface-container-lowest border border-outline-variant/60 overflow-hidden">
            <div className="px-5 py-4 border-b border-outline-variant/40">
              <h3 className="text-base font-extrabold text-on-surface">Sổ biến động Ví Giảng viên</h3>
            </div>
            {wallet.recentTransactions.length === 0 ? (
              <p className="py-10 text-center text-xs text-on-surface-variant">Chưa có biến động số dư nào.</p>
            ) : (
              <div className="divide-y divide-outline-variant/30">
                {wallet.recentTransactions.map((tx) => {
                  const isCredit = tx.direction === 'CREDIT';
                  const isSettle = tx.direction === 'SETTLE';
                  return (
                    <div key={tx.id} className="px-5 py-3 flex items-center justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <div
                          className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                            isCredit
                              ? 'bg-emerald-500/15 text-emerald-700'
                              : isSettle
                                ? 'bg-sky-500/15 text-sky-700'
                                : 'bg-rose-500/15 text-rose-700'
                          }`}
                        >
                          {isCredit ? <ArrowDownLeft size={15} /> : <ArrowUpRight size={15} />}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-on-surface truncate">{tx.description}</p>
                          <p className="text-[10px] font-mono text-outline">
                            {new Date(tx.createdAt).toLocaleString('vi-VN')} • Số dư sau GD: {formatVnd(tx.balanceAfterVnd)}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`text-xs font-black font-mono shrink-0 ${
                          isCredit ? 'text-emerald-700' : isSettle ? 'text-sky-700' : 'text-rose-600'
                        }`}
                      >
                        {isCredit ? '+' : isSettle ? 'Giải ngân ' : '-'}
                        {formatVnd(tx.amountVnd)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}

      <TopUpModal
        isOpen={showTopUp}
        onClose={() => setShowTopUp(false)}
        vnpayConfigured={wallet?.vnpayConfigured ?? true}
        sandboxSimulatorEnabled={wallet?.sandboxSimulatorEnabled ?? true}
        sepayConfigured={wallet?.sepayConfigured ?? false}
        sepayBankCode={wallet?.sepayBankCode}
        sepayBankAccount={wallet?.sepayBankAccount}
        sepayAccountName={wallet?.sepayAccountName}
        minTopupVnd={wallet?.minTopupVnd}
        maxTopupVnd={wallet?.maxTopupVnd}
      />
    </div>
  );
}
