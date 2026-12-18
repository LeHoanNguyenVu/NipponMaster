package com.nihongo.api.modules.payment.admin;

import jakarta.validation.constraints.*;

import java.math.BigDecimal;
import java.time.OffsetDateTime;

public final class AdminPaymentDtos {

    private AdminPaymentDtos() {
    }

    public record AdminPaymentOverviewDto(
            long platformWalletBalanceVnd,
            long subscriptionRevenueVnd,
            long subscriptionOrdersCount,
            long courseCommissionVnd,
            long courseGrossVolumeVnd,
            long courseOrdersCount,
            long totalTeacherEarnedVnd,
            long totalTopUpVnd,
            long totalWithdrawnVnd,
            long pendingPayoutCount,
            long pendingPayoutVnd,
            BigDecimal platformCommissionRate,
            long minTopupVnd,
            long maxTopupVnd,
            long minPayoutVnd,
            boolean sandboxSimulatorEnabled
    ) {
    }

    public record AdminLedgerItemDto(
            Long id,
            Long walletId,
            String ownerType,
            Long userId,
            String userName,
            String userEmail,
            String userRole,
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

    public record ApprovePayoutRequest(
            @Size(max = 100)
            String transferRef,
            @Size(max = 300)
            String adminNote
    ) {
    }

    public record RejectPayoutRequest(
            @NotBlank(message = "Vui lòng nhập lý do từ chối")
            @Size(max = 300)
            String adminNote
    ) {
    }

    public record UpdatePaymentSettingsRequest(
            @NotNull(message = "Vui lòng nhập tỷ lệ hoa hồng")
            @DecimalMin(value = "0.00", message = "Tỷ lệ hoa hồng từ 0% đến 50%")
            @DecimalMax(value = "50.00", message = "Tỷ lệ hoa hồng từ 0% đến 50%")
            BigDecimal platformCommissionRate,
            @NotNull @Min(1000) @Max(500_000_000L)
            Long minTopupVnd,
            @NotNull @Min(10000) @Max(500_000_000L)
            Long maxTopupVnd,
            @NotNull @Min(1000) @Max(500_000_000L)
            Long minPayoutVnd
    ) {
    }

    public record AdminSandboxCreditRequest(
            @NotBlank(message = "Vui lòng nhập email người nhận (hoặc PLATFORM)")
            String targetEmail,
            @NotNull @Min(value = 1000, message = "Số tiền nạp thử tối thiểu 1.000đ")
            @Max(value = 100_000_000L, message = "Số tiền nạp thử tối đa 100.000.000đ")
            Long amountVnd,
            @NotBlank(message = "Vui lòng nhập lý do điều chỉnh")
            @Size(max = 200)
            String reason
    ) {
    }
}
