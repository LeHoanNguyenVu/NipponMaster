package com.nihongo.api.modules.payment.admin;

import com.nihongo.api.common.dto.ApiResponse;
import com.nihongo.api.modules.payment.admin.AdminPaymentDtos.*;
import com.nihongo.api.modules.payment.payout.PayoutDtos.PayoutRequestDto;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/admin/payments")
@RequiredArgsConstructor
@PreAuthorize("hasRole('ADMIN')")
@Tag(name = "Admin Treasury & Payouts", description = "Quản trị Kho bạc Hệ thống, duyệt rút tiền Teacher, cấu hình % ăn chia và sổ cái CSV")
public class AdminPaymentController {

    private final AdminPaymentService adminPaymentService;

    @GetMapping("/overview")
    @Operation(summary = "Tổng quan Kho bạc Hệ thống (tách 100% JLPT vs 15% Hoa hồng Teacher)")
    public ResponseEntity<ApiResponse<AdminPaymentOverviewDto>> getOverview() {
        return ResponseEntity.ok(ApiResponse.ok(adminPaymentService.getOverview()));
    }

    @GetMapping("/payouts")
    @Operation(summary = "Danh sách yêu cầu rút tiền của Giảng viên")
    public ResponseEntity<ApiResponse<List<PayoutRequestDto>>> listPayouts(
            @RequestParam(defaultValue = "ALL") String status
    ) {
        return ResponseEntity.ok(ApiResponse.ok(adminPaymentService.listPayouts(status)));
    }

    @PostMapping("/payouts/{payoutId}/approve")
    @Operation(summary = "Duyệt & xác nhận đã chuyển khoản yêu cầu rút tiền của Giảng viên")
    public ResponseEntity<ApiResponse<PayoutRequestDto>> approvePayout(
            Authentication auth,
            @PathVariable Long payoutId,
            @Valid @RequestBody(required = false) ApprovePayoutRequest req
    ) {
        PayoutRequestDto updated = adminPaymentService.approvePayout(payoutId, currentUserId(auth), req);
        return ResponseEntity.ok(ApiResponse.ok("Đã duyệt & giải ngân phiếu rút tiền #" + payoutId, updated));
    }

    @PostMapping("/payouts/{payoutId}/reject")
    @Operation(summary = "Từ chối yêu cầu rút tiền và hoàn số dư về Ví Giảng viên")
    public ResponseEntity<ApiResponse<PayoutRequestDto>> rejectPayout(
            Authentication auth,
            @PathVariable Long payoutId,
            @Valid @RequestBody RejectPayoutRequest req
    ) {
        PayoutRequestDto updated = adminPaymentService.rejectPayout(payoutId, currentUserId(auth), req);
        return ResponseEntity.ok(ApiResponse.ok("Đã từ chối phiếu rút tiền #" + payoutId + " và hoàn số dư về Ví", updated));
    }

    @PutMapping("/settings")
    @Operation(summary = "Cập nhật tỷ lệ hoa hồng nền tảng và hạn mức nạp/rút")
    public ResponseEntity<ApiResponse<AdminPaymentOverviewDto>> updateSettings(
            Authentication auth,
            @Valid @RequestBody UpdatePaymentSettingsRequest req
    ) {
        AdminPaymentOverviewDto updated = adminPaymentService.updateSettings(currentUserId(auth), req);
        return ResponseEntity.ok(ApiResponse.ok("Đã cập nhật cấu hình tài chính", updated));
    }

    @GetMapping("/transactions")
    @Operation(summary = "Sổ cái giao dịch toàn hệ thống")
    public ResponseEntity<ApiResponse<List<AdminLedgerItemDto>>> listLedger(
            @RequestParam(defaultValue = "ALL") String txType,
            @RequestParam(required = false) String q,
            @RequestParam(defaultValue = "100") int limit
    ) {
        return ResponseEntity.ok(ApiResponse.ok(adminPaymentService.listLedger(txType, q, limit)));
    }

    @GetMapping("/transactions/export")
    @Operation(summary = "Xuất sổ cái giao dịch toàn hệ thống ra CSV")
    public ResponseEntity<byte[]> exportLedgerCsv(
            @RequestParam(defaultValue = "ALL") String txType,
            @RequestParam(required = false) String q
    ) {
        String csv = adminPaymentService.exportLedgerCsv(txType, q);
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=nipponmaster_ledger.csv")
                .contentType(MediaType.parseMediaType("text/csv; charset=UTF-8"))
                .body(csv.getBytes(StandardCharsets.UTF_8));
    }

    @PostMapping("/sandbox-credit")
    @Operation(summary = "Cộng số dư thử nghiệm vào ví người dùng hoặc PLATFORM (ghi audit sổ cái)")
    public ResponseEntity<ApiResponse<Map<String, Object>>> sandboxCredit(
            Authentication auth,
            @Valid @RequestBody AdminSandboxCreditRequest req
    ) {
        Map<String, Object> result = adminPaymentService.sandboxCredit(currentUserId(auth), req);
        return ResponseEntity.ok(ApiResponse.ok("Đã cộng số dư Sandbox thành công", result));
    }

    private static Long currentUserId(Authentication auth) {
        Object principal = auth.getPrincipal();
        if (principal instanceof Long id) {
            return id;
        }
        return Long.valueOf(String.valueOf(principal));
    }
}
