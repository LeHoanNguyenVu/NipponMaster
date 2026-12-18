package com.nihongo.api.modules.payment.payout;

import com.nihongo.api.common.dto.ApiResponse;
import com.nihongo.api.modules.payment.payout.PayoutDtos.*;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/teacher/wallet")
@RequiredArgsConstructor
@PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
@Tag(name = "Teacher Wallet & Payouts", description = "Ví doanh thu 85%, tài khoản ngân hàng và yêu cầu rút tiền cho Giảng viên")
public class TeacherWalletController {

    private final TeacherPayoutService teacherPayoutService;

    @GetMapping
    @Operation(summary = "Lấy tổng quan ví doanh thu, TK ngân hàng, bảng chia 85%/15% và lịch sử rút tiền")
    public ResponseEntity<ApiResponse<TeacherWalletDashboardDto>> getDashboard(Authentication auth) {
        return ResponseEntity.ok(ApiResponse.ok(teacherPayoutService.getTeacherWalletDashboard(currentUserId(auth))));
    }

    @PutMapping("/bank-account")
    @Operation(summary = "Lưu hoặc cập nhật tài khoản ngân hàng nhận tiền của Giảng viên")
    public ResponseEntity<ApiResponse<BankAccountDto>> upsertBankAccount(
            Authentication auth,
            @Valid @RequestBody UpsertBankAccountRequest req
    ) {
        BankAccountDto saved = teacherPayoutService.upsertBankAccount(currentUserId(auth), req);
        return ResponseEntity.ok(ApiResponse.ok("Đã lưu thông tin tài khoản ngân hàng", saved));
    }

    @PostMapping("/payouts")
    @Operation(summary = "Tạo yêu cầu rút tiền từ số dư khả dụng (tạm khóa locked_balance_vnd)")
    public ResponseEntity<ApiResponse<PayoutRequestDto>> requestPayout(
            Authentication auth,
            @Valid @RequestBody CreatePayoutRequest req
    ) {
        PayoutRequestDto created = teacherPayoutService.requestPayout(currentUserId(auth), req);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.ok("Đã gửi yêu cầu rút tiền tới Quản trị viên", created));
    }

    private static Long currentUserId(Authentication auth) {
        Object principal = auth.getPrincipal();
        if (principal instanceof Long id) {
            return id;
        }
        return Long.valueOf(String.valueOf(principal));
    }
}
