import axiosClient from './axiosClient';
import type { TeacherRevenueSummary } from './courseApi';

export type PaymentMethodOption = 'WALLET' | 'VNPAY_SANDBOX' | 'DEV_SIMULATOR';

export interface WalletTransaction {
  id: number;
  walletId: number;
  txType: string;
  direction: 'CREDIT' | 'DEBIT' | 'SETTLE';
  amountVnd: number;
  balanceAfterVnd: number;
  referenceType?: string | null;
  referenceId?: number | null;
  description: string;
  createdAt: string;
}

export interface WalletSummary {
  walletId: number;
  ownerType: 'USER' | 'PLATFORM';
  userId: number | null;
  balanceVnd: number;
  lockedBalanceVnd: number;
  totalDepositedVnd: number;
  totalEarnedVnd: number;
  totalSpentVnd: number;
  totalWithdrawnVnd: number;
  commissionRate: number;
  minTopupVnd: number;
  maxTopupVnd: number;
  minPayoutVnd: number;
  vnpayConfigured: boolean;
  sandboxSimulatorEnabled: boolean;
  sepayConfigured?: boolean;
  sepayBankCode?: string | null;
  sepayBankAccount?: string | null;
  sepayAccountName?: string | null;
  recentTransactions: WalletTransaction[];
}

export interface PaymentOrder {
  id: number;
  txnRef: string;
  orderType: 'WALLET_TOPUP' | 'COURSE_DIRECT' | 'SUBSCRIPTION_DIRECT';
  targetId?: number | null;
  amountVnd: number;
  gateway: 'VNPAY_SANDBOX' | 'DEV_SIMULATOR' | 'SEPAY_VIETQR';
  status: 'PENDING' | 'PAID' | 'FAILED' | 'EXPIRED' | 'CANCELLED';
  bankCode?: string | null;
  gatewayTransactionNo?: string | null;
  responseCode?: string | null;
  paidAt?: string | null;
  expiresAt?: string | null;
  createdAt: string;
  paymentUrl?: string | null;
}

export interface BankAccount {
  id: number;
  teacherId: number;
  bankCode: string;
  bankName: string;
  accountNumber: string;
  accountHolderName: string;
  branchName?: string | null;
  updatedAt?: string | null;
}

export interface PayoutRequest {
  id: number;
  teacherId: number;
  teacherName: string;
  teacherEmail?: string | null;
  amountVnd: number;
  bankCode: string;
  bankName: string;
  accountNumber: string;
  accountHolderName: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  teacherNote?: string | null;
  adminNote?: string | null;
  transferRef?: string | null;
  reviewedBy?: number | null;
  reviewedAt?: string | null;
  createdAt: string;
}

export interface TeacherWalletDashboard {
  wallet: WalletSummary;
  bankAccount: BankAccount | null;
  revenueSummary: TeacherRevenueSummary;
  payouts: PayoutRequest[];
}

export interface AdminPaymentOverview {
  platformWalletBalanceVnd: number;
  subscriptionRevenueVnd: number;
  subscriptionOrdersCount: number;
  courseCommissionVnd: number;
  courseGrossVolumeVnd: number;
  courseOrdersCount: number;
  totalTeacherEarnedVnd: number;
  totalTopUpVnd: number;
  totalWithdrawnVnd: number;
  pendingPayoutCount: number;
  pendingPayoutVnd: number;
  platformCommissionRate: number;
  minTopupVnd: number;
  maxTopupVnd: number;
  minPayoutVnd: number;
  sandboxSimulatorEnabled?: boolean;
}

export interface AdminLedgerItem {
  id: number;
  walletId: number;
  ownerType: string;
  userId?: number | null;
  userName: string;
  userEmail: string;
  userRole: string;
  txType: string;
  direction: 'CREDIT' | 'DEBIT' | 'SETTLE';
  amountVnd: number;
  balanceAfterVnd: number;
  referenceType?: string | null;
  referenceId?: number | null;
  description: string;
  createdAt: string;
}

function unwrap<T>(res: any): T {
  if (res && typeof res === 'object' && 'data' in res) {
    return res.data as T;
  }
  return res as T;
}

export function formatVnd(amount?: number | null): string {
  return `${Math.round(amount ?? 0).toLocaleString('vi-VN')}đ`;
}

export function notifyWalletChanged(): void {
  window.dispatchEvent(new Event('nippon:wallet-updated'));
}

export const paymentApi = {
  async getMyWallet(): Promise<WalletSummary> {
    const res = await axiosClient.get('/wallet/me');
    return unwrap<WalletSummary>(res);
  },

  async createTopUp(
    amountVnd: number,
    gateway?: 'VNPAY_SANDBOX' | 'DEV_SIMULATOR' | 'SEPAY_VIETQR',
    bankCode?: string
  ): Promise<PaymentOrder> {
    const res = await axiosClient.post('/wallet/topup', {
      amountVnd,
      gateway,
      bankCode: bankCode || undefined,
    });
    return unwrap<PaymentOrder>(res);
  },

  async getOrderStatus(txnRef: string): Promise<PaymentOrder> {
    const res = await axiosClient.get(`/payments/orders/${encodeURIComponent(txnRef)}`);
    return unwrap<PaymentOrder>(res);
  },

  async confirmSandboxOrder(txnRef: string, otp: string): Promise<PaymentOrder> {
    const res = await axiosClient.post('/payments/sandbox/confirm', { txnRef, otp });
    const order = unwrap<PaymentOrder>(res);
    notifyWalletChanged();
    return order;
  },

  async checkoutPlan(planId: number, paymentMethod: PaymentMethodOption = 'WALLET'): Promise<any> {
    const res = await axiosClient.post('/payments/checkout', { planId, paymentMethod });
    const data = unwrap<any>(res);
    if (data?.mode === 'WALLET') {
      notifyWalletChanged();
    }
    return data;
  },

  // --- Teacher Revenue Wallet & Payouts ---
  async getTeacherWallet(): Promise<TeacherWalletDashboard> {
    const res = await axiosClient.get('/teacher/wallet');
    return unwrap<TeacherWalletDashboard>(res);
  },

  async saveTeacherBankAccount(payload: {
    bankCode: string;
    bankName: string;
    accountNumber: string;
    accountHolderName: string;
    branchName?: string;
  }): Promise<BankAccount> {
    const res = await axiosClient.put('/teacher/wallet/bank-account', payload);
    return unwrap<BankAccount>(res);
  },

  async createTeacherPayout(amountVnd: number, teacherNote?: string): Promise<PayoutRequest> {
    const res = await axiosClient.post('/teacher/wallet/payouts', { amountVnd, teacherNote });
    const created = unwrap<PayoutRequest>(res);
    notifyWalletChanged();
    return created;
  },

  // --- Admin Treasury, Payouts & Commission ---
  async getAdminOverview(): Promise<AdminPaymentOverview> {
    const res = await axiosClient.get('/admin/payments/overview');
    return unwrap<AdminPaymentOverview>(res);
  },

  async getAdminPayouts(status = 'ALL'): Promise<PayoutRequest[]> {
    const res = await axiosClient.get('/admin/payments/payouts', { params: { status } });
    return unwrap<PayoutRequest[]>(res) ?? [];
  },

  async approveAdminPayout(payoutId: number, transferRef?: string, adminNote?: string): Promise<PayoutRequest> {
    const res = await axiosClient.post(`/admin/payments/payouts/${payoutId}/approve`, { transferRef, adminNote });
    return unwrap<PayoutRequest>(res);
  },

  async rejectAdminPayout(payoutId: number, adminNote: string): Promise<PayoutRequest> {
    const res = await axiosClient.post(`/admin/payments/payouts/${payoutId}/reject`, { adminNote });
    return unwrap<PayoutRequest>(res);
  },

  async updateAdminSettings(payload: {
    platformCommissionRate: number;
    minTopupVnd: number;
    maxTopupVnd: number;
    minPayoutVnd: number;
  }): Promise<AdminPaymentOverview> {
    const res = await axiosClient.put('/admin/payments/settings', payload);
    return unwrap<AdminPaymentOverview>(res);
  },

  async getAdminTransactions(params?: { txType?: string; q?: string; limit?: number }): Promise<AdminLedgerItem[]> {
    const res = await axiosClient.get('/admin/payments/transactions', { params });
    return unwrap<AdminLedgerItem[]>(res) ?? [];
  },

  async downloadAdminTransactionsCsv(txType = 'ALL', q = ''): Promise<void> {
    const res = await axiosClient.get('/admin/payments/transactions/export', {
      params: { txType, q: q || undefined },
      responseType: 'blob',
    });
    const blob = res instanceof Blob ? res : new Blob([res as any], { type: 'text/csv;charset=utf-8;' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'nipponmaster_ledger.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
  },

  async adminSandboxCredit(targetEmail: string, amountVnd: number, reason: string): Promise<any> {
    const res = await axiosClient.post('/admin/payments/sandbox-credit', { targetEmail, amountVnd, reason });
    return unwrap<any>(res);
  },
};
