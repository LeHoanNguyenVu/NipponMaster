package com.nihongo.api.modules.payment.payout;

import com.nihongo.api.modules.payment.wallet.WalletDtos.WalletSummaryDto;
import com.nihongo.api.modules.teacher.course.CourseDtos.TeacherRevenueSummaryDto;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.OffsetDateTime;
import java.util.List;

public final class PayoutDtos {

    private PayoutDtos() {
    }

    public record BankAccountDto(
            Long id,
            Long teacherId,
            String bankCode,
            String bankName,
            String accountNumber,
            String accountHolderName,
            String branchName,
            OffsetDateTime updatedAt
    ) {
    }

    public record UpsertBankAccountRequest(
            @NotBlank(message = "Vui lòng chọn mã ngân hàng")
            @Size(max = 30)
            String bankCode,
            @NotBlank(message = "Vui lòng chọn tên ngân hàng")
            @Size(max = 120)
            String bankName,
            @NotBlank(message = "Vui lòng nhập số tài khoản")
            @Size(min = 6, max = 30, message = "Số tài khoản phải từ 6 đến 30 ký tự")
            String accountNumber,
            @NotBlank(message = "Vui lòng nhập tên chủ tài khoản")
            @Size(min = 2, max = 150)
            String accountHolderName,
            @Size(max = 150)
            String branchName
    ) {
    }

    public record CreatePayoutRequest(
            @NotNull(message = "Vui lòng nhập số tiền cần rút")
            @Min(value = 1000, message = "Số tiền rút không hợp lệ")
            Long amountVnd,
            @Size(max = 300)
            String teacherNote
    ) {
    }

    public record PayoutRequestDto(
            Long id,
            Long teacherId,
            String teacherName,
            String teacherEmail,
            long amountVnd,
            String bankCode,
            String bankName,
            String accountNumber,
            String accountHolderName,
            String status,
            String teacherNote,
            String adminNote,
            String transferRef,
            Long reviewedBy,
            OffsetDateTime reviewedAt,
            OffsetDateTime createdAt
    ) {
    }

    public record TeacherWalletDashboardDto(
            WalletSummaryDto wallet,
            BankAccountDto bankAccount,
            TeacherRevenueSummaryDto revenueSummary,
            List<PayoutRequestDto> payouts
    ) {
    }
}
