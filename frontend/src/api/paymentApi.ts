import axiosClient from './axiosClient';

export type PaymentMethodOption = 'WALLET' | 'VNPAY_SANDBOX' | 'DEV_SIMULATOR';

export interface WalletTransaction {
  id: number;
  walletId: number;
  txType: string;
  direction: 'CREDIT' | 'DEBIT';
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
  recentTransactions: WalletTransaction[];
}

export interface PaymentOrder {
  id: number;
  txnRef: string;
  orderType: 'WALLET_TOPUP' | 'COURSE_DIRECT' | 'SUBSCRIPTION_DIRECT';
  targetId?: number | null;
  amountVnd: number;
  gateway: 'VNPAY_SANDBOX' | 'DEV_SIMULATOR';
  status: 'PENDING' | 'PAID' | 'FAILED' | 'EXPIRED' | 'CANCELLED';
  bankCode?: string | null;
  gatewayTransactionNo?: string | null;
  responseCode?: string | null;
  paidAt?: string | null;
  expiresAt?: string | null;
  createdAt: string;
  paymentUrl?: string | null;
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

  async createTopUp(amountVnd: number, gateway?: 'VNPAY_SANDBOX' | 'DEV_SIMULATOR'): Promise<PaymentOrder> {
    const res = await axiosClient.post('/wallet/topup', { amountVnd, gateway });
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
};
