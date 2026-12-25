package com.nihongo.api.modules.payment.wallet;

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.List;

public final class WalletDtos {

    private WalletDtos() {
    }

    public record WalletTransactionDto(
            Long id,
            Long walletId,
            String txType,
            String direction,
            long amountVnd,
            long balanceAfterVnd,
            String referenceType,
            Long referenceId,
            String description,
            OffsetDateTime createdAt
    ) {
    }

    public record WalletSummaryDto(
            Long walletId,
            String ownerType,
            Long userId,
            long balanceVnd,
            long lockedBalanceVnd,
            long totalDepositedVnd,
            long totalEarnedVnd,
            long totalSpentVnd,
            long totalWithdrawnVnd,
            BigDecimal commissionRate,
            long minTopupVnd,
            long maxTopupVnd,
            long minPayoutVnd,
            boolean vnpayConfigured,
            boolean sandboxSimulatorEnabled,
            boolean sepayConfigured,
            String sepayBankCode,
            String sepayBankAccount,
            String sepayAccountName,
            List<WalletTransactionDto> recentTransactions
    ) {
    }

    public record CreateTopUpRequest(
            @NotNull(message = "Số tiền nạp không được để trống")
            @Min(value = 1000, message = "Số tiền nạp không hợp lệ")
            Long amountVnd,
            String gateway,
            String bankCode
    ) {
    }

    public record PaymentOrderDto(
            Long id,
            String txnRef,
            String orderType,
            Long targetId,
            long amountVnd,
            String gateway,
            String status,
            String bankCode,
            String gatewayTransactionNo,
            String responseCode,
            OffsetDateTime paidAt,
            OffsetDateTime expiresAt,
            OffsetDateTime createdAt,
            String paymentUrl
    ) {
    }

    public record ConfirmSandboxOrderRequest(
            @NotBlank(message = "Thiếu mã giao dịch")
            String txnRef,
            @NotBlank(message = "Vui lòng nhập mã OTP")
            String otp
    ) {
    }

    public record VnPayIpnResponse(
            @JsonProperty("RspCode") String rspCode,
            @JsonProperty("Message") String message
    ) {
    }
}
