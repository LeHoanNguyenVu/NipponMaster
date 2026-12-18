package com.nihongo.api.modules.payment.controller;

import com.nihongo.api.common.dto.ApiResponse;
import com.nihongo.api.modules.payment.service.PaymentService;
import com.nihongo.api.modules.payment.service.PaymentSettlementService;
import com.nihongo.api.modules.subscription.dto.CreateCheckoutRequest;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

/**
 * Controller xử lý thanh toán gói học hệ thống (100% doanh thu về Kho bạc Hệ thống, không chia %).
 */
@RestController
@RequestMapping("/api/v1/payments")
@RequiredArgsConstructor
@Tag(name = "Payments", description = "Thanh toán và mua gói học")
public class PaymentController {

    private final PaymentService paymentService;
    private final PaymentSettlementService settlementService;

    @PostMapping("/checkout")
    @Operation(summary = "Thanh toán gói Level JLPT hệ thống bằng Ví hoặc VNPay Sandbox (cần JWT)")
    public ResponseEntity<ApiResponse<Map<String, Object>>> createCheckout(
            @AuthenticationPrincipal Long userId,
            @Valid @RequestBody CreateCheckoutRequest request,
            HttpServletRequest httpRequest) {

        String forwarded = httpRequest.getHeader("X-Forwarded-For");
        String ip = (forwarded != null && !forwarded.isBlank())
                ? forwarded.split(",")[0].trim()
                : httpRequest.getRemoteAddr();
        Map<String, Object> result = settlementService.checkoutSubscription(
                userId, request.getPlanId(), request.getPaymentMethod(), ip
        );
        String msg = String.valueOf(result.getOrDefault("message", "Tạo checkout thành công"));
        return ResponseEntity.ok(ApiResponse.ok(msg, result));
    }

    @PostMapping("/webhook")
    @Operation(summary = "Webhook callback từ cổng thanh toán (public)")
    public ResponseEntity<String> handleWebhook(
            @RequestBody String payload,
            @RequestHeader(value = "Stripe-Signature", required = false) String signature) {

        paymentService.handleWebhook(payload, signature);
        return ResponseEntity.ok("OK");
    }
}
