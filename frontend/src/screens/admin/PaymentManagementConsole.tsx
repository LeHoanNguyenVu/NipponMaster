import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Crown,
  Download,
  Landmark,
  Loader2,
  Percent,
  PlusCircle,
  RefreshCw,
  Search,
  Settings,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import {
  formatVnd,
  paymentApi,
  type AdminLedgerItem,
  type AdminPaymentOverview,
  type PayoutRequest,
} from '../../api/paymentApi';

export default function PaymentManagementConsole() {
  const [subTab, setSubTab] = useState<'payouts' | 'ledger' | 'settings'>('payouts');
  const [overview, setOverview] = useState<AdminPaymentOverview | null>(null);
  const [payouts, setPayouts] = useState<PayoutRequest[]>([]);
  const [payoutStatusFilter, setPayoutStatusFilter] = useState<'ALL' | 'PENDING' | 'APPROVED' | 'REJECTED'>('ALL');
  const [ledger, setLedger] = useState<AdminLedgerItem[]>([]);
  const [ledgerType, setLedgerType] = useState('ALL');
  const [ledgerSearch, setLedgerSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Action modal (Approve / Reject payout)
  const [modalPayout, setModalPayout] = useState<{ payout: PayoutRequest; action: 'approve' | 'reject' } | null>(null);
  const [transferRef, setTransferRef] = useState('');
  const [adminNote, setAdminNote] = useState('');
  const [processingDecision, setProcessingDecision] = useState(false);

  // Settings form
  const settingsInitializedRef = useRef(false);
  const ledgerReqSeqRef = useRef(0);
  const [commissionRate, setCommissionRate] = useState(15);
  const [minTopup, setMinTopup] = useState(10_000);
  const [maxTopup, setMaxTopup] = useState(50_000_000);
  const [minPayout, setMinPayout] = useState(50_000);
  const [savingSettings, setSavingSettings] = useState(false);

  // Sandbox credit form
  const [creditEmail, setCreditEmail] = useState('');
  const [creditAmount, setCreditAmount] = useState(500_000);
  const [creditReason, setCreditReason] = useState('Nạp thử nghiệm kiểm thử Sandbox');
  const [crediting, setCrediting] = useState(false);

  const loadOverview = useCallback(async (syncSettings = false) => {
    const ov = await paymentApi.getAdminOverview();
    setOverview(ov);
    if (!settingsInitializedRef.current || syncSettings) {
      settingsInitializedRef.current = true;
      setCommissionRate(Number(ov.platformCommissionRate ?? 15));
      setMinTopup(ov.minTopupVnd);
      setMaxTopup(ov.maxTopupVnd);
      setMinPayout(ov.minPayoutVnd);
    }
  }, []);

  const loadPayouts = useCallback(async () => {
    const po = await paymentApi.getAdminPayouts(payoutStatusFilter);
    setPayouts(po);
  }, [payoutStatusFilter]);

  const loadLedger = useCallback(async (typeVal: string, searchVal: string) => {
    const seq = ++ledgerReqSeqRef.current;
    const lg = await paymentApi.getAdminTransactions({
      txType: typeVal,
      q: searchVal.trim() || undefined,
      limit: 150,
    });
    if (seq === ledgerReqSeqRef.current) {
      setLedger(lg);
    }
  }, []);

  const loadAll = useCallback(async (syncSettings = false) => {
    setLoading(true);
    try {
      await Promise.all([
        loadOverview(syncSettings),
        loadPayouts(),
        loadLedger(ledgerType, ledgerSearch),
      ]);
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Không thể tải dữ liệu Tài chính Hệ thống.' });
    } finally {
      setLoading(false);
    }
  }, [loadOverview, loadPayouts, loadLedger, ledgerType, ledgerSearch]);

  useEffect(() => {
    setLoading(true);
    loadOverview(false)
      .catch((err: any) => setFeedback({ type: 'error', text: err?.message || 'Không thể tải dữ liệu Tài chính Hệ thống.' }))
      .finally(() => setLoading(false));
  }, [loadOverview]);

  useEffect(() => {
    loadPayouts().catch((err: any) =>
      setFeedback({ type: 'error', text: err?.message || 'Không thể tải danh sách rút tiền.' })
    );
  }, [loadPayouts]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      loadLedger(ledgerType, ledgerSearch).catch((err: any) =>
        setFeedback({ type: 'error', text: err?.message || 'Không thể tải sổ cái giao dịch.' })
      );
    }, ledgerSearch ? 300 : 0);
    return () => window.clearTimeout(timer);
  }, [ledgerType, ledgerSearch, loadLedger]);

  const handleDecisionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalPayout) return;
    setProcessingDecision(true);
    setFeedback(null);
    try {
      if (modalPayout.action === 'approve') {
        await paymentApi.approveAdminPayout(
          modalPayout.payout.id,
          transferRef.trim() || undefined,
          adminNote.trim() || undefined
        );
        setFeedback({ type: 'success', text: `Đã duyệt & giải ngân phiếu rút #${modalPayout.payout.id}!` });
      } else {
        await paymentApi.rejectAdminPayout(modalPayout.payout.id, adminNote.trim());
        setFeedback({ type: 'success', text: `Đã từ chối phiếu rút #${modalPayout.payout.id} và hoàn số dư về Ví Giảng viên.` });
      }
      setModalPayout(null);
      setTransferRef('');
      setAdminNote('');
      await loadAll();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Không thể xử lý phiếu rút tiền.' });
    } finally {
      setProcessingDecision(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    setFeedback(null);
    try {
      await paymentApi.updateAdminSettings({
        platformCommissionRate: Number(commissionRate),
        minTopupVnd: Number(minTopup),
        maxTopupVnd: Number(maxTopup),
        minPayoutVnd: Number(minPayout),
      });
      setFeedback({ type: 'success', text: `Đã cập nhật tỷ lệ ăn chia: Hệ thống ${commissionRate}% / Giảng viên ${100 - commissionRate}%!` });
      await loadAll(true);
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Không thể lưu cấu hình.' });
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSandboxCredit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCrediting(true);
    setFeedback(null);
    try {
      await paymentApi.adminSandboxCredit(creditEmail.trim(), Number(creditAmount), creditReason.trim());
      setFeedback({ type: 'success', text: `Đã cộng ${formatVnd(creditAmount)} vào ví ${creditEmail.trim()}!` });
      setCreditEmail('');
      await loadAll();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Không thể cộng số dư Sandbox.' });
    } finally {
      setCrediting(false);
    }
  };

  const previewPlatform = Math.round(1_000_000 * (Number(commissionRate) / 100));
  const previewTeacher = 1_000_000 - previewPlatform;

  return (
    <div className="space-y-6 font-sans">
      {/* Header Banner */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-gradient-to-r from-primary/10 via-surface-container-low to-emerald-500/10 p-6 rounded-3xl border border-outline-variant/40">
        <div>
          <div className="text-xs font-extrabold uppercase tracking-wider text-primary flex items-center gap-1.5 mb-1">
            <Landmark size={15} /> Kho bạc Hệ thống & Quản lý Thanh toán (Admin Treasury)
          </div>
          <h2 className="text-2xl font-serif font-extrabold text-on-surface">
            Đối soát Doanh thu, Tự động Chia % & Duyệt Rút tiền
          </h2>
          <p className="text-xs text-on-surface-variant mt-1">
            Gói JLPT hệ thống cộng <strong>100%</strong> vào Kho bạc (không chia %) • Khóa học Teacher tự động chia{' '}
            <strong>{overview?.platformCommissionRate ?? 15}%</strong> Hệ thống /{' '}
            <strong>{100 - (overview?.platformCommissionRate ?? 15)}%</strong> Giảng viên.
          </p>
        </div>

        <button
          type="button"
          onClick={() => loadAll(false)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-outline-variant bg-surface-container-lowest text-xs font-bold text-on-surface cursor-pointer self-start md:self-auto"
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Cập nhật số liệu
        </button>
      </div>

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

      {/* 4 Treasury KPI Cards */}
      {overview && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-2xl bg-gradient-to-br from-primary via-rose-700 to-rose-900 text-white p-5 shadow-md">
            <div className="flex items-center justify-between text-white/80 text-[11px] font-bold uppercase tracking-wider">
              <span>Ví Kho bạc Hệ thống</span>
              <Wallet size={16} />
            </div>
            <p className="text-2xl font-black mt-2">{formatVnd(overview.platformWalletBalanceVnd)}</p>
            <p className="text-[11px] text-white/75 mt-2">
              Tổng nạp Sandbox toàn sàn: {formatVnd(overview.totalTopUpVnd)}
            </p>
          </div>

          <div className="rounded-2xl bg-surface-container-lowest border border-outline-variant/60 p-5">
            <div className="flex items-center justify-between text-on-surface-variant text-[11px] font-bold uppercase tracking-wider">
              <span>Gói JLPT Hệ thống (100%)</span>
              <Crown size={16} className="text-amber-600" />
            </div>
            <p className="text-2xl font-black text-emerald-700 dark:text-emerald-400 mt-2">
              {formatVnd(overview.subscriptionRevenueVnd)}
            </p>
            <p className="text-[11px] text-on-surface-variant mt-2">
              {overview.subscriptionOrdersCount} đơn • <strong>0% chia Teacher</strong>
            </p>
          </div>

          <div className="rounded-2xl bg-surface-container-lowest border border-outline-variant/60 p-5">
            <div className="flex items-center justify-between text-on-surface-variant text-[11px] font-bold uppercase tracking-wider">
              <span>Hoa hồng Lớp Teacher ({overview.platformCommissionRate}%)</span>
              <Percent size={16} className="text-primary" />
            </div>
            <p className="text-2xl font-black text-primary mt-2">{formatVnd(overview.courseCommissionVnd)}</p>
            <p className="text-[11px] text-on-surface-variant mt-2">
              GMV lớp học: {formatVnd(overview.courseGrossVolumeVnd)} ({overview.courseOrdersCount} lượt)
            </p>
          </div>

          <div className="rounded-2xl bg-surface-container-lowest border border-outline-variant/60 p-5">
            <div className="flex items-center justify-between text-on-surface-variant text-[11px] font-bold uppercase tracking-wider">
              <span>Đã tự động chia cho Teachers</span>
              <Landmark size={16} className="text-sky-600" />
            </div>
            <p className="text-2xl font-black text-on-surface mt-2">{formatVnd(overview.totalTeacherEarnedVnd)}</p>
            <p className="text-[11px] text-amber-700 dark:text-amber-400 font-semibold mt-2">
              Chờ duyệt rút: {overview.pendingPayoutCount} phiếu ({formatVnd(overview.pendingPayoutVnd)})
            </p>
          </div>
        </div>
      )}

      {/* Sub-Tabs */}
      <div className="flex flex-wrap gap-2 bg-surface-container-lowest p-1.5 rounded-2xl border border-outline-variant/50">
        <button
          type="button"
          onClick={() => setSubTab('payouts')}
          className={`px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-2 cursor-pointer ${
            subTab === 'payouts' ? 'bg-primary text-on-primary' : 'text-on-surface-variant hover:bg-surface-container-low'
          }`}
        >
          <Landmark size={15} /> Duyệt Rút tiền Giảng viên
          {(overview?.pendingPayoutCount ?? 0) > 0 && (
            <span className="px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-mono">
              {overview?.pendingPayoutCount}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setSubTab('ledger')}
          className={`px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-2 cursor-pointer ${
            subTab === 'ledger' ? 'bg-primary text-on-primary' : 'text-on-surface-variant hover:bg-surface-container-low'
          }`}
        >
          <Wallet size={15} /> Sổ cái Giao dịch Toàn hệ thống
        </button>
        <button
          type="button"
          onClick={() => setSubTab('settings')}
          className={`px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-2 cursor-pointer ${
            subTab === 'settings' ? 'bg-primary text-on-primary' : 'text-on-surface-variant hover:bg-surface-container-low'
          }`}
        >
          <Settings size={15} /> Cấu hình % Ăn chia & Nạp Sandbox
        </button>
      </div>

      {/* SUB-TAB 1: PAYOUT APPROVAL QUEUE */}
      {subTab === 'payouts' && (
        <div className="rounded-2xl bg-surface-container-lowest border border-outline-variant/60 overflow-hidden">
          <div className="px-5 py-4 border-b border-outline-variant/40 flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-base font-extrabold text-on-surface">Danh sách Yêu cầu Rút tiền</h3>
            <div className="flex gap-1.5">
              {(['ALL', 'PENDING', 'APPROVED', 'REJECTED'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setPayoutStatusFilter(st)}
                  className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                    payoutStatusFilter === st
                      ? 'bg-primary text-on-primary'
                      : 'bg-surface-container-low text-on-surface-variant'
                  }`}
                >
                  {st === 'ALL' ? 'Tất cả' : st === 'PENDING' ? 'Chờ duyệt' : st === 'APPROVED' ? 'Đã duyệt' : 'Từ chối'}
                </button>
              ))}
            </div>
          </div>

          {payouts.length === 0 ? (
            <p className="py-12 text-center text-xs text-on-surface-variant">Không có phiếu rút tiền nào trong bộ lọc này.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-surface-container-low text-on-surface-variant uppercase text-[10px]">
                  <tr>
                    <th className="text-left px-4 py-2.5">Mã</th>
                    <th className="text-left px-4 py-2.5">Giảng viên</th>
                    <th className="text-left px-4 py-2.5">Tài khoản nhận</th>
                    <th className="text-right px-4 py-2.5">Số tiền</th>
                    <th className="text-left px-4 py-2.5">Trạng thái</th>
                    <th className="text-right px-4 py-2.5">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/30">
                  {payouts.map((p) => (
                    <tr key={p.id} className="hover:bg-surface-container-low/40">
                      <td className="px-4 py-3 font-mono font-bold">#{p.id}</td>
                      <td className="px-4 py-3">
                        <div className="font-bold text-on-surface">{p.teacherName}</div>
                        <div className="text-[10px] text-outline">{p.teacherEmail}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-bold text-on-surface">
                          [{p.bankCode}] {p.accountNumber}
                        </div>
                        <div className="text-[10px] text-outline">{p.accountHolderName}</div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-black text-primary">
                        {formatVnd(p.amountVnd)}
                      </td>
                      <td className="px-4 py-3">
                        {p.status === 'PENDING' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-800 font-bold text-[10px]">
                            <Clock size={11} /> Chờ duyệt
                          </span>
                        )}
                        {p.status === 'APPROVED' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 font-bold text-[10px]">
                            <CheckCircle2 size={11} /> Đã duyệt ({p.transferRef})
                          </span>
                        )}
                        {p.status === 'REJECTED' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-700 font-bold text-[10px]">
                            <XCircle size={11} /> Từ chối
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {p.status === 'PENDING' ? (
                          <div className="inline-flex gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setModalPayout({ payout: p, action: 'approve' });
                                setTransferRef(`FT${Date.now().toString().slice(-8)}`);
                                setAdminNote('Đã chuyển khoản thành công');
                              }}
                              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer"
                            >
                              Duyệt
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setModalPayout({ payout: p, action: 'reject' });
                                setAdminNote('');
                              }}
                              className="px-3 py-1.5 rounded-lg bg-rose-600/15 hover:bg-rose-600 hover:text-white text-rose-700 text-[11px] font-bold cursor-pointer"
                            >
                              Từ chối
                            </button>
                          </div>
                        ) : (
                          <span className="text-[11px] text-outline">{p.adminNote || 'Đã xử lý'}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 2: GLOBAL LEDGER & CSV EXPORT */}
      {subTab === 'ledger' && (
        <div className="rounded-2xl bg-surface-container-lowest border border-outline-variant/60 overflow-hidden">
          <div className="px-5 py-4 border-b border-outline-variant/40 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-outline" />
                <input
                  type="text"
                  value={ledgerSearch}
                  onChange={(e) => setLedgerSearch(e.target.value)}
                  placeholder="Tìm theo email, tên, mô tả..."
                  className="pl-8 pr-3 py-1.5 rounded-xl border border-outline-variant bg-surface text-xs text-on-surface w-60"
                />
              </div>
              <select
                value={ledgerType}
                onChange={(e) => setLedgerType(e.target.value)}
                className="px-3 py-1.5 rounded-xl border border-outline-variant bg-surface text-xs font-bold text-on-surface"
              >
                <option value="ALL">Tất cả loại GD</option>
                <option value="TOP_UP">Nạp tiền VNPay (TOP_UP)</option>
                <option value="SUBSCRIPTION_REVENUE">Doanh thu 100% Gói JLPT</option>
                <option value="PLATFORM_COMMISSION">Hoa hồng {overview?.platformCommissionRate ?? 15}% Khóa học</option>
                <option value="TEACHER_EARNING">Chia tự động cho Teacher</option>
                <option value="COURSE_PURCHASE">Student mua Khóa học</option>
                <option value="SUBSCRIPTION_PURCHASE">Student mua Gói JLPT</option>
                <option value="PAYOUT_LOCK">Tạm giữ yêu cầu rút tiền</option>
                <option value="PAYOUT_COMPLETED">Đã giải ngân Payout</option>
                <option value="PAYOUT_REFUND">Hoàn tiền rút bị từ chối</option>
                <option value="ADMIN_ADJUSTMENT">Admin điều chỉnh Sandbox</option>
              </select>
            </div>

            <button
              type="button"
              onClick={async () => {
                try {
                  await paymentApi.downloadAdminTransactionsCsv(ledgerType, ledgerSearch.trim());
                } catch (err: any) {
                  setFeedback({ type: 'error', text: err?.message || 'Không thể xuất file CSV sổ cái.' });
                }
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer self-start md:self-auto"
            >
              <Download size={14} /> Xuất Sổ cái (.CSV)
            </button>
          </div>

          {ledger.length === 0 ? (
            <p className="py-12 text-center text-xs text-on-surface-variant">Chưa có giao dịch phù hợp.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-surface-container-low text-on-surface-variant uppercase text-[10px]">
                  <tr>
                    <th className="text-left px-4 py-2.5">Chủ ví</th>
                    <th className="text-left px-4 py-2.5">Loại GD</th>
                    <th className="text-left px-4 py-2.5">Mô tả</th>
                    <th className="text-right px-4 py-2.5">Biến động</th>
                    <th className="text-right px-4 py-2.5">Số dư sau GD</th>
                    <th className="text-right px-4 py-2.5">Thời gian</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/30">
                  {ledger.map((tx) => {
                    const isCredit = tx.direction === 'CREDIT';
                    const isSettle = tx.direction === 'SETTLE';
                    return (
                      <tr key={tx.id} className="hover:bg-surface-container-low/40">
                        <td className="px-4 py-2.5">
                          <div className="font-bold text-on-surface">{tx.userName}</div>
                          <div className="text-[10px] text-outline">
                            {tx.userEmail} • <span className="font-bold">{tx.userRole}</span>
                          </div>
                        </td>
                        <td className="px-4 py-2.5">
                          <span className="px-2 py-0.5 rounded-full bg-surface-container text-[10px] font-mono font-bold">
                            {tx.txType}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-on-surface-variant max-w-xs truncate">{tx.description}</td>
                        <td
                          className={`px-4 py-2.5 text-right font-mono font-black ${
                            isCredit ? 'text-emerald-700' : isSettle ? 'text-sky-700' : 'text-rose-600'
                          }`}
                        >
                          <span className="inline-flex items-center gap-0.5">
                            {isCredit ? <ArrowDownLeft size={12} /> : <ArrowUpRight size={12} />}
                            {isCredit ? '+' : isSettle ? 'Giải ngân ' : '-'}
                            {formatVnd(tx.amountVnd)}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-on-surface">
                          {formatVnd(tx.balanceAfterVnd)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-outline">
                          {new Date(tx.createdAt).toLocaleString('vi-VN')}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 3: COMMISSION SETTINGS & ADMIN SANDBOX TOP-UP */}
      {subTab === 'settings' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form
            onSubmit={handleSaveSettings}
            className="rounded-2xl bg-surface-container-lowest border border-outline-variant/60 p-6 space-y-4"
          >
            <h3 className="text-base font-extrabold text-on-surface flex items-center gap-2">
              <Percent size={18} className="text-primary" /> Cấu hình Tỷ lệ Ăn chia & Hạn mức
            </h3>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-on-surface mb-1">
                  Tỷ lệ Hoa hồng Hệ thống (% — áp dụng cho Khóa học Teacher, 0–50%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={50}
                  step={0.5}
                  required
                  value={commissionRate}
                  onChange={(e) => setCommissionRate(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-outline-variant bg-surface text-base font-black text-primary"
                />
                <p className="text-[11px] text-on-surface-variant mt-1.5 p-2.5 rounded-xl bg-surface-container-low">
                  Ví dụ khóa học <strong>1.000.000đ</strong>: Hệ thống nhận{' '}
                  <strong className="text-primary">{formatVnd(previewPlatform)}</strong> ({commissionRate}%) • Giảng viên thực nhận{' '}
                  <strong className="text-emerald-700">{formatVnd(previewTeacher)}</strong> ({100 - commissionRate}%).
                </p>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-on-surface mb-1">Nạp tối thiểu</label>
                  <input
                    type="number"
                    min={1000}
                    step={1000}
                    value={minTopup}
                    onChange={(e) => setMinTopup(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-on-surface mb-1">Nạp tối đa</label>
                  <input
                    type="number"
                    min={10000}
                    step={10000}
                    value={maxTopup}
                    onChange={(e) => setMaxTopup(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-on-surface mb-1">Rút tối thiểu</label>
                  <input
                    type="number"
                    min={1000}
                    step={1000}
                    value={minPayout}
                    onChange={(e) => setMinPayout(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-xs font-mono"
                  />
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={savingSettings}
              className="w-full py-2.5 rounded-xl bg-primary text-on-primary text-xs font-extrabold cursor-pointer hover:opacity-95 disabled:opacity-50"
            >
              {savingSettings ? 'Đang lưu...' : 'Lưu cấu hình tài chính'}
            </button>
          </form>

          {overview?.sandboxSimulatorEnabled !== false && (
          <form
            onSubmit={handleSandboxCredit}
            className="rounded-2xl bg-surface-container-lowest border border-outline-variant/60 p-6 space-y-4"
          >
            <h3 className="text-base font-extrabold text-on-surface flex items-center gap-2">
              <PlusCircle size={18} className="text-emerald-600" /> Nạp / Cấp tiền Ví Sandbox (Admin Audit)
            </h3>
            <p className="text-xs text-on-surface-variant">
              Dùng để nạp nhanh tiền thử nghiệm cho tài khoản Student, Teacher hoặc nhập <code className="font-mono font-bold">PLATFORM</code> để nạp vào Kho bạc Hệ thống (mọi thao tác được ghi vào sổ cái).
            </p>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-on-surface mb-1">Email người nhận (hoặc PLATFORM) *</label>
                <input
                  type="text"
                  required
                  value={creditEmail}
                  onChange={(e) => setCreditEmail(e.target.value)}
                  placeholder="VD: student_qa_demo@nipponmaster.local"
                  className="w-full px-3 py-2.5 rounded-xl border border-outline-variant bg-surface text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-on-surface mb-1">Số tiền cộng (VND) *</label>
                <input
                  type="number"
                  min={1000}
                  max={100_000_000}
                  step={1000}
                  required
                  value={creditAmount}
                  onChange={(e) => setCreditAmount(Number(e.target.value))}
                  className="w-full px-3 py-2.5 rounded-xl border border-outline-variant bg-surface text-sm font-black"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-on-surface mb-1">Lý do điều chỉnh (bắt buộc ghi audit) *</label>
                <input
                  type="text"
                  required
                  maxLength={200}
                  value={creditReason}
                  onChange={(e) => setCreditReason(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-outline-variant bg-surface text-xs"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={crediting}
              className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer disabled:opacity-50"
            >
              {crediting ? 'Đang xử lý...' : `Cộng ${formatVnd(creditAmount)} vào Ví`}
            </button>
          </form>
          )}
        </div>
      )}

      {/* Modal Approve / Reject Payout */}
      {modalPayout && createPortal(
        <div
          className="fixed inset-0 z-[110] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !processingDecision && setModalPayout(null)}
        >
          <form
            onSubmit={handleDecisionSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-surface-container-lowest border border-outline-variant/60 shadow-2xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-on-surface">
                {modalPayout.action === 'approve'
                  ? `Duyệt & Giải ngân phiếu #${modalPayout.payout.id}`
                  : `Từ chối phiếu rút #${modalPayout.payout.id}`}
              </h3>
              <button type="button" onClick={() => setModalPayout(null)} className="text-outline cursor-pointer">
                <X size={18} />
              </button>
            </div>

            <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant/40 text-xs space-y-1">
              <div>
                Giảng viên: <strong>{modalPayout.payout.teacherName}</strong>
              </div>
              <div>
                Tài khoản: <strong>[{modalPayout.payout.bankCode}] {modalPayout.payout.accountNumber}</strong> — {modalPayout.payout.accountHolderName}
              </div>
              <div>
                Số tiền: <strong className="text-primary text-sm">{formatVnd(modalPayout.payout.amountVnd)}</strong>
              </div>
            </div>

            {modalPayout.action === 'approve' && (
              <div>
                <label className="block text-xs font-bold text-on-surface mb-1">Mã giao dịch chuyển khoản (Transfer Ref)</label>
                <input
                  type="text"
                  value={transferRef}
                  onChange={(e) => setTransferRef(e.target.value)}
                  placeholder="VD: FT2612180001"
                  className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-xs font-mono"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-on-surface mb-1">
                {modalPayout.action === 'approve' ? 'Ghi chú (tùy chọn)' : 'Lý do từ chối (bắt buộc) *'}
              </label>
              <textarea
                rows={3}
                required={modalPayout.action === 'reject'}
                value={adminNote}
                onChange={(e) => setAdminNote(e.target.value)}
                placeholder={
                  modalPayout.action === 'approve'
                    ? 'Đã chuyển khoản qua NCB...'
                    : 'VD: Thông tin chủ tài khoản chưa khớp, vui lòng cập nhật lại.'
                }
                className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-xs"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={processingDecision}
                onClick={() => setModalPayout(null)}
                className="px-4 py-2 rounded-xl border border-outline-variant text-xs font-semibold cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={processingDecision}
                className={`px-5 py-2 rounded-xl text-white text-xs font-extrabold cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5 ${
                  modalPayout.action === 'approve' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-rose-600 hover:bg-rose-700'
                }`}
              >
                {processingDecision && <Loader2 size={13} className="animate-spin" />}
                {modalPayout.action === 'approve' ? 'Xác nhận đã chuyển khoản' : 'Từ chối & Hoàn về Ví'}
              </button>
            </div>
          </form>
        </div>,
        document.body
      )}
    </div>
  );
}
