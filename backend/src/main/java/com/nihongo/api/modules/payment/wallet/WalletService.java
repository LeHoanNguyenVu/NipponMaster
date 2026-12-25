package com.nihongo.api.modules.payment.wallet;

import com.nihongo.api.common.exception.BusinessException;
import com.nihongo.api.modules.payment.gateway.SePayConfig;
import com.nihongo.api.modules.payment.gateway.VnPayConfig;
import com.nihongo.api.modules.payment.wallet.WalletDtos.WalletSummaryDto;
import com.nihongo.api.modules.payment.wallet.WalletDtos.WalletTransactionDto;
import com.nihongo.api.modules.payment.wallet.WalletRepository.WalletRow;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.List;

@Service
@RequiredArgsConstructor
public class WalletService {

    public static final String SETTING_COMMISSION_RATE = "platform_commission_rate";
    public static final String SETTING_MIN_TOPUP = "min_topup_vnd";
    public static final String SETTING_MAX_TOPUP = "max_topup_vnd";
    public static final String SETTING_MIN_PAYOUT = "min_payout_vnd";

    private final WalletRepository walletRepository;
    private final VnPayConfig vnPayConfig;

    @Autowired(required = false)
    private SePayConfig sePayConfig;

    @Transactional
    public WalletSummaryDto getMyWallet(Long userId) {
        WalletRow wallet = walletRepository.getOrCreateUserWallet(userId);
        List<WalletTransactionDto> recent = walletRepository.findRecentTransactions(wallet.id(), 30);
        boolean sepayReady = sePayConfig != null && sePayConfig.isConfigured();
        return new WalletSummaryDto(
                wallet.id(),
                wallet.ownerType(),
                wallet.userId(),
                wallet.balanceVnd(),
                wallet.lockedBalanceVnd(),
                wallet.totalDepositedVnd(),
                wallet.totalEarnedVnd(),
                wallet.totalSpentVnd(),
                wallet.totalWithdrawnVnd(),
                getCommissionRate(),
                getMinTopupVnd(),
                getMaxTopupVnd(),
                getMinPayoutVnd(),
                vnPayConfig.isVnPayConfigured(),
                vnPayConfig.isSimulatorAllowed(),
                sepayReady,
                sepayReady ? sePayConfig.getBankCode() : null,
                sepayReady ? sePayConfig.getBankAccount() : null,
                sepayReady ? sePayConfig.getAccountName() : null,
                recent
        );
    }

    @Transactional
    public WalletRow getOrCreateUserWallet(Long userId) {
        return walletRepository.getOrCreateUserWallet(userId);
    }

    @Transactional
    public WalletRow getOrCreatePlatformWallet() {
        return walletRepository.getOrCreatePlatformWallet();
    }

    /**
     * Cộng tiền vào ví an toàn dưới khóa FOR UPDATE + idempotency_key chống cộng lặp.
     * Trả về true nếu vừa cộng mới, false nếu giao dịch đã được ghi sổ trước đó.
     */
    @Transactional
    public boolean credit(
            Long walletId,
            long amountVnd,
            String txType,
            String referenceType,
            Long referenceId,
            String idempotencyKey,
            String description
    ) {
        if (amountVnd <= 0) {
            throw new BusinessException("Số tiền giao dịch phải lớn hơn 0");
        }
        WalletRow locked = walletRepository.lockWalletById(walletId);
        if (idempotencyKey != null && walletRepository.existsTransactionByIdempotencyKey(idempotencyKey)) {
            return false;
        }

        long nextBalance = Math.addExact(locked.balanceVnd(), amountVnd);
        long nextDeposited = locked.totalDepositedVnd();
        long nextEarned = locked.totalEarnedVnd();

        if ("TOP_UP".equals(txType)) {
            nextDeposited = Math.addExact(nextDeposited, amountVnd);
        } else if ("TEACHER_EARNING".equals(txType)
                || "PLATFORM_COMMISSION".equals(txType)
                || "SUBSCRIPTION_REVENUE".equals(txType)) {
            nextEarned = Math.addExact(nextEarned, amountVnd);
        }

        walletRepository.updateWalletBalances(
                walletId,
                nextBalance,
                locked.lockedBalanceVnd(),
                nextDeposited,
                nextEarned,
                locked.totalSpentVnd(),
                locked.totalWithdrawnVnd()
        );
        walletRepository.insertTransaction(
                walletId, txType, "CREDIT", amountVnd, nextBalance,
                referenceType, referenceId, idempotencyKey, description
        );
        return true;
    }

    /**
     * Trừ tiền khỏi ví an toàn dưới khóa FOR UPDATE; ném BusinessException nếu số dư không đủ.
     */
    @Transactional
    public boolean debit(
            Long walletId,
            long amountVnd,
            String txType,
            String referenceType,
            Long referenceId,
            String idempotencyKey,
            String description
    ) {
        if (amountVnd <= 0) {
            throw new BusinessException("Số tiền thanh toán phải lớn hơn 0");
        }
        WalletRow locked = walletRepository.lockWalletById(walletId);
        if (idempotencyKey != null && walletRepository.existsTransactionByIdempotencyKey(idempotencyKey)) {
            return false;
        }
        if (locked.balanceVnd() < amountVnd) {
            throw new BusinessException("Số dư ví không đủ (hiện có "
                    + String.format("%,d", locked.balanceVnd()).replace(',', '.')
                    + "đ, cần "
                    + String.format("%,d", amountVnd).replace(',', '.') + "đ). Vui lòng nạp thêm tiền.");
        }

        long nextBalance = locked.balanceVnd() - amountVnd;
        long nextSpent = Math.addExact(locked.totalSpentVnd(), amountVnd);

        walletRepository.updateWalletBalances(
                walletId,
                nextBalance,
                locked.lockedBalanceVnd(),
                locked.totalDepositedVnd(),
                locked.totalEarnedVnd(),
                nextSpent,
                locked.totalWithdrawnVnd()
        );
        walletRepository.insertTransaction(
                walletId, txType, "DEBIT", amountVnd, nextBalance,
                referenceType, referenceId, idempotencyKey, description
        );
        return true;
    }

    /**
     * Tạm khóa số dư khả dụng sang locked_balance_vnd khi Teacher gửi yêu cầu rút tiền.
     */
    @Transactional
    public void lockFundsForPayout(Long walletId, long amountVnd, Long payoutId, String description) {
        if (amountVnd <= 0) {
            throw new BusinessException("Số tiền rút phải lớn hơn 0");
        }
        WalletRow locked = walletRepository.lockWalletById(walletId);
        // Chỉ cho phép rút doanh thu giảng dạy thực kiếm (chống lợi dụng nạp thẻ rồi rút tiền mặt)
        long earnedRemaining = Math.max(0L, locked.totalEarnedVnd() - locked.totalWithdrawnVnd() - locked.lockedBalanceVnd());
        long withdrawable = Math.min(locked.balanceVnd(), earnedRemaining);
        if (withdrawable < amountVnd) {
            throw new BusinessException("Số dư doanh thu khả dụng để rút không đủ (có thể rút tối đa "
                    + String.format("%,d", withdrawable).replace(',', '.') + "đ từ doanh thu giảng dạy)");
        }
        long nextBalance = locked.balanceVnd() - amountVnd;
        long nextLocked = Math.addExact(locked.lockedBalanceVnd(), amountVnd);

        walletRepository.updateWalletBalances(
                walletId, nextBalance, nextLocked,
                locked.totalDepositedVnd(), locked.totalEarnedVnd(),
                locked.totalSpentVnd(), locked.totalWithdrawnVnd()
        );
        walletRepository.insertTransaction(
                walletId, "PAYOUT_LOCK", "DEBIT", amountVnd, nextBalance,
                "PAYOUT_REQUEST", payoutId, "payout:lock:" + payoutId, description
        );
    }

    /**
     * Hoàn tất giải ngân khi Admin duyệt rút tiền: trừ locked_balance_vnd và cộng total_withdrawn_vnd.
     */
    @Transactional
    public void finalizeLockedPayout(Long walletId, long amountVnd, Long payoutId, String description) {
        WalletRow locked = walletRepository.lockWalletById(walletId);
        String key = "payout:complete:" + payoutId;
        if (walletRepository.existsTransactionByIdempotencyKey(key)) {
            return;
        }
        if (locked.lockedBalanceVnd() < amountVnd) {
            throw new BusinessException("Số dư tạm giữ không khớp với phiếu rút tiền");
        }
        long nextLocked = locked.lockedBalanceVnd() - amountVnd;
        long nextWithdrawn = Math.addExact(locked.totalWithdrawnVnd(), amountVnd);

        walletRepository.updateWalletBalances(
                walletId, locked.balanceVnd(), nextLocked,
                locked.totalDepositedVnd(), locked.totalEarnedVnd(),
                locked.totalSpentVnd(), nextWithdrawn
        );
        walletRepository.insertTransaction(
                walletId, "PAYOUT_COMPLETED", "SETTLE", amountVnd, locked.balanceVnd(),
                "PAYOUT_REQUEST", payoutId, key, description
        );
    }

    /**
     * Hoàn trả số dư từ locked_balance_vnd về balance_vnd khi Admin từ chối phiếu rút tiền.
     */
    @Transactional
    public void refundLockedPayout(Long walletId, long amountVnd, Long payoutId, String description) {
        WalletRow locked = walletRepository.lockWalletById(walletId);
        String key = "payout:refund:" + payoutId;
        if (walletRepository.existsTransactionByIdempotencyKey(key)) {
            return;
        }
        if (locked.lockedBalanceVnd() < amountVnd) {
            throw new BusinessException("Số dư tạm giữ không khớp để hoàn tiền");
        }
        long nextBalance = Math.addExact(locked.balanceVnd(), amountVnd);
        long nextLocked = locked.lockedBalanceVnd() - amountVnd;

        walletRepository.updateWalletBalances(
                walletId, nextBalance, nextLocked,
                locked.totalDepositedVnd(), locked.totalEarnedVnd(),
                locked.totalSpentVnd(), locked.totalWithdrawnVnd()
        );
        walletRepository.insertTransaction(
                walletId, "PAYOUT_REFUND", "CREDIT", amountVnd, nextBalance,
                "PAYOUT_REQUEST", payoutId, key, description
        );
    }

    // --- Settings Helpers ---

    public BigDecimal getCommissionRate() {
        return walletRepository.findSetting(SETTING_COMMISSION_RATE)
                .map(v -> {
                    try {
                        return new BigDecimal(v.trim());
                    } catch (NumberFormatException e) {
                        return new BigDecimal("15.00");
                    }
                })
                .orElse(new BigDecimal("15.00"));
    }

    public long getMinTopupVnd() {
        return parseLongSetting(SETTING_MIN_TOPUP, 10_000L);
    }

    public long getMaxTopupVnd() {
        return parseLongSetting(SETTING_MAX_TOPUP, 50_000_000L);
    }

    public long getMinPayoutVnd() {
        return parseLongSetting(SETTING_MIN_PAYOUT, 50_000L);
    }

    private long parseLongSetting(String key, long fallback) {
        return walletRepository.findSetting(key)
                .map(v -> {
                    try {
                        return Long.parseLong(v.trim());
                    } catch (NumberFormatException e) {
                        return fallback;
                    }
                })
                .orElse(fallback);
    }
}
