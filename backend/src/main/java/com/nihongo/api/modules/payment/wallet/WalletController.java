package com.nihongo.api.modules.payment.wallet;

import com.nihongo.api.common.dto.ApiResponse;
import com.nihongo.api.modules.payment.gateway.PaymentOrderService;
import com.nihongo.api.modules.payment.gateway.PaymentOrderService.CallbackOutcome;
import com.nihongo.api.modules.payment.gateway.SePayWebhookService;
import com.nihongo.api.modules.payment.gateway.VnPayConfig;
import com.nihongo.api.modules.payment.wallet.WalletDtos.*;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.web.bind.annotation.*;

import java.net.URI;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.Map;

@Slf4j
@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
@Tag(name = "Wallet & VNPay Sandbox", description = "Ví nội bộ, nạp tiền VNPay Sandbox và callback IPN/ReturnURL")
public class WalletController {

    private final WalletService walletService;
    private final PaymentOrderService paymentOrderService;
    private final SePayWebhookService sePayWebhookService;
    private final VnPayConfig vnPayConfig;

    @GetMapping("/wallet/me")
    @Operation(summary = "Lấy thông tin ví cá nhân và 30 giao dịch gần nhất")
    public ResponseEntity<ApiResponse<WalletSummaryDto>> getMyWallet(Authentication auth) {
        return ResponseEntity.ok(ApiResponse.ok(walletService.getMyWallet(currentUserId(auth))));
    }

    @PostMapping("/wallet/topup")
    @Operation(summary = "Tạo đơn nạp tiền vào Ví qua VNPay Sandbox (hoặc Dev Simulator)")
    public ResponseEntity<ApiResponse<PaymentOrderDto>> createTopUp(
            Authentication auth,
            @Valid @RequestBody CreateTopUpRequest req,
            HttpServletRequest httpRequest
    ) {
        String ip = extractClientIp(httpRequest);
        PaymentOrderDto order = paymentOrderService.createTopUpOrder(
                currentUserId(auth), req.amountVnd(), req.gateway(), req.bankCode(), ip
        );
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.ok("Đã tạo phiên nạp tiền", order));
    }

    @GetMapping("/payments/orders/{txnRef}")
    @Operation(summary = "Tra cứu trạng thái đơn thanh toán của user hiện tại")
    public ResponseEntity<ApiResponse<PaymentOrderDto>> getOrder(
            Authentication auth,
            @PathVariable String txnRef
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                paymentOrderService.getOrderForUser(currentUserId(auth), isAdmin(auth), txnRef)
        ));
    }

    @PostMapping("/payments/sandbox/confirm")
    @Operation(summary = "Xác nhận thanh toán Dev Sandbox Simulator bằng OTP 123456 (tắt ở prod)")
    public ResponseEntity<ApiResponse<PaymentOrderDto>> confirmSandboxOrder(
            Authentication auth,
            @Valid @RequestBody ConfirmSandboxOrderRequest req
    ) {
        PaymentOrderDto updated = paymentOrderService.confirmDevSimulatorOrder(
                currentUserId(auth), req.txnRef(), req.otp()
        );
        return ResponseEntity.ok(ApiResponse.ok("Xác nhận giao dịch Sandbox thành công", updated));
    }

    /**
     * VNPay ReturnURL: trình duyệt của user được VNPay redirect về đây sau khi thanh toán thẻ test NCB.
     * Backend xác thực chữ ký HMAC-SHA512, chốt đơn an toàn rồi redirect về Frontend #/payment-result.
     */
    @GetMapping("/payments/vnpay/return")
    @Operation(summary = "VNPay ReturnURL callback (verify HMAC-SHA512 và chuyển về trang kết quả Frontend)")
    public ResponseEntity<Void> handleVnPayReturn(@RequestParam Map<String, String> params) {
        String safeTxnRef = PaymentOrderService.sanitizeTxnRef(params != null ? params.get("vnp_TxnRef") : null);
        String status = "ERROR";
        try {
            CallbackOutcome outcome = paymentOrderService.handleVnPayCallback(params);
            if (outcome.txnRef() != null) {
                safeTxnRef = PaymentOrderService.sanitizeTxnRef(outcome.txnRef());
            }
            status = outcome.status();
        } catch (Exception ex) {
            log.error("Unhandled error in VNPay ReturnURL txnRef={}: {}", safeTxnRef, ex.getMessage());
        }
        String base = vnPayConfig.getFrontendResultUrl();
        String sep = base.contains("?") ? "&" : "?";
        String redirect = base + sep
                + "txnRef=" + urlEncode(safeTxnRef != null ? safeTxnRef : "")
                + "&status=" + urlEncode(status);
        return ResponseEntity.status(HttpStatus.FOUND)
                .header(HttpHeaders.LOCATION, URI.create(redirect).toString())
                .build();
    }

    /**
     * VNPay Server-to-Server IPN: trả JSON đúng format {"RspCode":"00","Message":"Confirm Success"}.
     */
    @GetMapping("/payments/vnpay/ipn")
    @Operation(summary = "VNPay IPN callback (server-to-server, verify HMAC-SHA512)")
    public ResponseEntity<VnPayIpnResponse> handleVnPayIpn(@RequestParam Map<String, String> params) {
        try {
            CallbackOutcome outcome = paymentOrderService.handleVnPayCallback(params);
            return ResponseEntity.ok(outcome.ipnResponse());
        } catch (Exception ex) {
            String safeTxnRef = PaymentOrderService.sanitizeTxnRef(params != null ? params.get("vnp_TxnRef") : null);
            log.error("Unhandled error in VNPay IPN txnRef={}: {}", safeTxnRef, ex.getMessage());
            return ResponseEntity.ok(new VnPayIpnResponse("99", "Unknown error"));
        }
    }

    /**
     * SePay Webhook (server-to-server): xác thực HMAC-SHA256 qua header X-SePay-Signature + X-SePay-Timestamp,
     * tự động chốt đơn VietQR & cộng Ví ngay lập tức.
     */
    @PostMapping("/payments/sepay/webhook")
    @Operation(summary = "SePay VietQR Webhook callback (verify HMAC-SHA256)")
    public ResponseEntity<Map<String, Object>> handleSePayWebhook(
            @RequestBody byte[] rawBody,
            @RequestHeader(value = "X-SePay-Signature", required = false) String signature,
            @RequestHeader(value = "X-SePay-Timestamp", required = false) String timestamp
    ) {
        try {
            Map<String, Object> result = sePayWebhookService.handleWebhook(rawBody, signature, timestamp);
            return ResponseEntity.ok(result);
        } catch (org.springframework.security.access.AccessDeniedException ex) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("success", false, "message", "Invalid signature"));
        } catch (Exception ex) {
            log.error("Unhandled error in SePay webhook: {}", ex.getMessage());
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("success", false, "message", "Webhook processing error"));
        }
    }

    private static Long currentUserId(Authentication auth) {
        Object principal = auth.getPrincipal();
        if (principal instanceof Long id) {
            return id;
        }
        return Long.valueOf(String.valueOf(principal));
    }

    private static boolean isAdmin(Authentication auth) {
        if (auth == null || auth.getAuthorities() == null) {
            return false;
        }
        for (GrantedAuthority ga : auth.getAuthorities()) {
            if ("ROLE_ADMIN".equals(ga.getAuthority()) || "ROLE_SYSTEM".equals(ga.getAuthority())) {
                return true;
            }
        }
        return false;
    }

    private static String extractClientIp(HttpServletRequest req) {
        return req.getRemoteAddr();
    }

    private static String urlEncode(String val) {
        return URLEncoder.encode(val, StandardCharsets.UTF_8);
    }
}
