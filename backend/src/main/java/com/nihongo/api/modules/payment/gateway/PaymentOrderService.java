package com.nihongo.api.modules.payment.gateway;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.nihongo.api.common.exception.BusinessException;
import com.nihongo.api.common.exception.ResourceNotFoundException;
import com.nihongo.api.modules.payment.wallet.WalletDtos.PaymentOrderDto;
import com.nihongo.api.modules.payment.wallet.WalletDtos.VnPayIpnResponse;
import com.nihongo.api.modules.payment.wallet.WalletRepository;
import com.nihongo.api.modules.payment.wallet.WalletRepository.PaymentOrderRow;
import com.nihongo.api.modules.payment.wallet.WalletRepository.WalletRow;
import com.nihongo.api.modules.payment.wallet.WalletService;
import com.nihongo.api.modules.social.common.SocialEventBroadcaster;
import com.nihongo.api.modules.social.common.SocialRateLimiter;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.security.SecureRandom;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.*;

@Slf4j
@Service
@RequiredArgsConstructor
public class PaymentOrderService {

    public static final String GATEWAY_VNPAY = "VNPAY_SANDBOX";
    public static final String GATEWAY_SIMULATOR = "DEV_SIMULATOR";
    public static final String GATEWAY_SEPAY = "SEPAY_VIETQR";
    public static final String ORDER_TOPUP = "WALLET_TOPUP";
    public static final String ORDER_COURSE_DIRECT = "COURSE_DIRECT";
    public static final String ORDER_SUBSCRIPTION_DIRECT = "SUBSCRIPTION_DIRECT";

    private static final String DEV_OTP = "123456";
    private static final String ALPHANUM = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    private static final SecureRandom RNG = new SecureRandom();
    private static final DateTimeFormatter TXN_TS = DateTimeFormatter.ofPattern("yyMMddHHmmss");

    private final WalletRepository walletRepository;
    private final WalletService walletService;
    private final VnPayConfig vnPayConfig;
    private final VnPayGatewayService vnPayGatewayService;
    private final ObjectMapper objectMapper;
    private final Optional<SocialEventBroadcaster> eventBroadcaster;
    private final ObjectProvider<DirectOrderSettlementHandler> settlementHandlers;

    @Autowired(required = false)
    private PlatformTransactionManager transactionManager;

    @Autowired(required = false)
    private SocialRateLimiter rateLimiter;

    @Autowired(required = false)
    private SePayConfig sePayConfig;

    /**
     * Extension hook cho Phase 2 (COURSE_DIRECT, SUBSCRIPTION_DIRECT) xử lý sau khi cổng thanh toán xác nhận PAID.
     */
    public interface DirectOrderSettlementHandler {
        boolean supports(String orderType);

        void settlePaidOrder(PaymentOrderRow order);
    }

    public record CallbackOutcome(
            VnPayIpnResponse ipnResponse,
            String txnRef,
            String status,
            String message
    ) {
    }

    @Transactional
    public PaymentOrderDto createTopUpOrder(Long userId, long amountVnd, String requestedGateway, String clientIp) {
        return createTopUpOrder(userId, amountVnd, requestedGateway, null, clientIp);
    }

    @Transactional
    public PaymentOrderDto createTopUpOrder(
            Long userId,
            long amountVnd,
            String requestedGateway,
            String bankCode,
            String clientIp
    ) {
        if (rateLimiter != null) {
            rateLimiter.checkLimit("payment_topup", userId, 15, 600L, "Bạn thao tác nạp tiền quá nhanh. Vui lòng thử lại sau ít phút.");
        }
        long minTopup = walletService.getMinTopupVnd();
        long maxTopup = walletService.getMaxTopupVnd();
        if (amountVnd < minTopup || amountVnd > maxTopup) {
            throw new BusinessException("Số tiền nạp phải từ "
                    + formatVnd(minTopup) + " đến " + formatVnd(maxTopup));
        }

        // Khởi tạo ví sẵn để hiển thị ngay
        walletService.getOrCreateUserWallet(userId);

        return createGatewayOrder(
                userId,
                ORDER_TOPUP,
                null,
                amountVnd,
                requestedGateway,
                "Nap tien vi NipponMaster " + amountVnd + " VND",
                null,
                clientIp,
                bankCode
        );
    }

    @Transactional
    public PaymentOrderDto createGatewayOrder(
            Long userId,
            String orderType,
            Long targetId,
            long amountVnd,
            String requestedGateway,
            String orderInfo,
            String metadataJson,
            String clientIp
    ) {
        return createGatewayOrder(userId, orderType, targetId, amountVnd, requestedGateway, orderInfo, metadataJson, clientIp, null);
    }

    @Transactional
    public PaymentOrderDto createGatewayOrder(
            Long userId,
            String orderType,
            Long targetId,
            long amountVnd,
            String requestedGateway,
            String orderInfo,
            String metadataJson,
            String clientIp,
            String bankCode
    ) {
        String gateway = resolveGateway(requestedGateway);
        OffsetDateTime now = OffsetDateTime.now(ZoneOffset.UTC);

        // Chống tạo trùng đơn direct đang PENDING cho cùng mục tiêu
        if (targetId != null && (ORDER_COURSE_DIRECT.equals(orderType) || ORDER_SUBSCRIPTION_DIRECT.equals(orderType))) {
            Optional<PaymentOrderRow> existingPending = walletRepository.findActivePendingOrder(
                    userId, orderType, targetId, amountVnd, gateway
            );
            if (existingPending.isPresent()) {
                PaymentOrderRow existing = existingPending.get();
                OffsetDateTime exp = existing.expiresAt() != null ? existing.expiresAt() : now.plusMinutes(15);
                String reusedUrl;
                if (GATEWAY_VNPAY.equals(gateway)) {
                    reusedUrl = vnPayGatewayService.buildPaymentUrl(existing.txnRef(), amountVnd, orderInfo, clientIp, now, exp, bankCode);
                } else if (GATEWAY_SEPAY.equals(gateway) && sePayConfig != null) {
                    reusedUrl = sePayConfig.buildQrUrl(amountVnd, existing.txnRef());
                } else {
                    reusedUrl = vnPayConfig.getFrontendResultUrl() + "?txnRef=" + existing.txnRef() + "&mode=simulator";
                }
                return toDto(existing, reusedUrl);
            }
        }

        String txnRef = generateTxnRef();
        OffsetDateTime expiresAt = GATEWAY_SEPAY.equals(gateway)
                ? now.plusMinutes(10)
                : now.plusMinutes(15);

        PaymentOrderRow saved = walletRepository.insertOrder(
                txnRef, userId, orderType, targetId, amountVnd, gateway, metadataJson, expiresAt
        );

        String paymentUrl;
        if (GATEWAY_VNPAY.equals(gateway)) {
            paymentUrl = vnPayGatewayService.buildPaymentUrl(
                    txnRef, amountVnd, orderInfo, clientIp, now, expiresAt, bankCode
            );
        } else if (GATEWAY_SEPAY.equals(gateway) && sePayConfig != null) {
            paymentUrl = sePayConfig.buildQrUrl(amountVnd, txnRef);
        } else {
            paymentUrl = vnPayConfig.getFrontendResultUrl()
                    + "?txnRef=" + txnRef + "&mode=simulator";
        }

        return toDto(saved, paymentUrl);
    }

    /**
     * Xử lý callback từ VNPay Sandbox (dùng chung cho cả ReturnURL và IPN) với 4 lớp bảo vệ:
     * 1. Xác thực chữ ký HMAC-SHA512 (constant-time)
     * 2. Lock đơn hàng FOR UPDATE (chống race condition khi Return + IPN về cùng lúc)
     * 3. Kiểm tra vnp_Amount == order.amountVnd * 100
     * 4. Idempotency (đơn đã PAID không cộng lại)
     */
    @Transactional
    public CallbackOutcome handleVnPayCallback(Map<String, String> params) {
        String rawTxnRef = params != null ? params.get("vnp_TxnRef") : null;
        String txnRef = sanitizeTxnRef(rawTxnRef);
        if (!vnPayGatewayService.verifyCallbackSignature(params)) {
            log.warn("VNPay callback invalid HMAC signature for txnRef={}", txnRef);
            return new CallbackOutcome(
                    new VnPayIpnResponse("97", "Invalid Checksum"),
                    txnRef, "INVALID_SIGNATURE", "Chữ ký xác thực VNPay không hợp lệ"
            );
        }

        String receivedTmn = params.getOrDefault("vnp_TmnCode", "").trim();
        String configuredTmn = vnPayConfig.getTmnCode() != null ? vnPayConfig.getTmnCode().trim() : "";
        if (configuredTmn.isEmpty() || !configuredTmn.equals(receivedTmn)) {
            log.warn("VNPay callback TmnCode mismatch for txnRef={}", txnRef);
            return new CallbackOutcome(
                    new VnPayIpnResponse("97", "Invalid Checksum"),
                    txnRef, "INVALID_SIGNATURE", "Mã định danh merchant VNPay không khớp"
            );
        }

        if (txnRef == null || txnRef.isBlank()) {
            return new CallbackOutcome(
                    new VnPayIpnResponse("01", "Order not Found"),
                    null, "NOT_FOUND", "Không tìm thấy mã giao dịch"
            );
        }

        Optional<PaymentOrderRow> lockedOpt = walletRepository.lockOrderByTxnRef(txnRef);
        if (lockedOpt.isEmpty()) {
            return new CallbackOutcome(
                    new VnPayIpnResponse("01", "Order not Found"),
                    txnRef, "NOT_FOUND", "Không tìm thấy đơn thanh toán"
            );
        }

        PaymentOrderRow order = lockedOpt.get();
        if (!GATEWAY_VNPAY.equals(order.gateway())) {
            return new CallbackOutcome(
                    new VnPayIpnResponse("01", "Order not Found"),
                    txnRef, "INVALID_GATEWAY", "Đơn thanh toán không thuộc cổng VNPay Sandbox"
            );
        }

        long receivedAmountX100;
        try {
            receivedAmountX100 = Long.parseLong(params.getOrDefault("vnp_Amount", "-1"));
        } catch (NumberFormatException ex) {
            return new CallbackOutcome(
                    new VnPayIpnResponse("04", "Invalid Amount"),
                    txnRef, "INVALID_AMOUNT", "Số tiền callback không hợp lệ"
            );
        }

        if (receivedAmountX100 != Math.multiplyExact(order.amountVnd(), 100L)) {
            log.warn("VNPay amount mismatch txnRef={}: expected={} received={}",
                    txnRef, order.amountVnd() * 100L, receivedAmountX100);
            return new CallbackOutcome(
                    new VnPayIpnResponse("04", "Invalid Amount"),
                    txnRef, "INVALID_AMOUNT", "Số tiền thanh toán không khớp với đơn hàng"
            );
        }

        if ("PAID".equals(order.status())) {
            return new CallbackOutcome(
                    new VnPayIpnResponse("02", "Order already confirmed"),
                    txnRef, "PAID", "Giao dịch đã được xác nhận trước đó"
            );
        }
        if (!"PENDING".equals(order.status())) {
            return new CallbackOutcome(
                    new VnPayIpnResponse("02", "Order already confirmed"),
                    txnRef, order.status(), "Đơn hàng không còn ở trạng thái chờ xử lý (" + order.status() + ")"
            );
        }

        String responseCode = params.getOrDefault("vnp_ResponseCode", "").trim();
        String txStatus = params.getOrDefault("vnp_TransactionStatus", "").trim();
        String gatewayTxNo = params.get("vnp_TransactionNo");
        String bankCode = params.get("vnp_BankCode");
        String rawJson = sanitizeCallbackJson(params);

        // Bắt buộc cả vnp_ResponseCode=00 và vnp_TransactionStatus=00 (không chấp nhận rỗng)
        boolean success = "00".equals(responseCode) && "00".equals(txStatus);
        if (success) {
            int updated = walletRepository.markOrderPaid(order.id(), gatewayTxNo, bankCode, responseCode, rawJson);
            if (updated == 0) {
                return new CallbackOutcome(
                        new VnPayIpnResponse("02", "Order already confirmed"),
                        txnRef, "PAID", "Giao dịch đã được xác nhận trước đó"
                );
            }
            settlePaidOrder(order);
            return new CallbackOutcome(
                    new VnPayIpnResponse("00", "Confirm Success"),
                    txnRef, "PAID", "Thanh toán VNPay Sandbox thành công"
            );
        } else {
            walletRepository.markOrderFailed(order.id(), gatewayTxNo, bankCode, responseCode, rawJson);
            return new CallbackOutcome(
                    new VnPayIpnResponse("00", "Confirm Success"),
                    txnRef, "FAILED", "Giao dịch không thành công (mã VNPay: " + responseCode + ")"
            );
        }
    }

    /**
     * Xác nhận đơn DEV_SIMULATOR bằng OTP giả lập 123456 (bị khóa hoàn toàn ở profile prod).
     */
    @Transactional
    public PaymentOrderDto confirmDevSimulatorOrder(Long userId, String txnRef, String otp) {
        if (!vnPayConfig.isSimulatorAllowed()) {
            throw new BusinessException("Chế độ giả lập Sandbox đã bị tắt trên môi trường này");
        }
        PaymentOrderRow order = walletRepository.lockOrderByTxnRef(txnRef)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy đơn thanh toán"));
        if (!order.userId().equals(userId)) {
            throw new AccessDeniedException("Bạn không có quyền xác nhận đơn thanh toán này");
        }
        if (!GATEWAY_SIMULATOR.equals(order.gateway())) {
            throw new BusinessException("Đơn hàng này sử dụng VNPay Sandbox, không thể xác nhận qua Simulator");
        }
        if ("PAID".equals(order.status())) {
            return toDto(order, null);
        }
        if (!"PENDING".equals(order.status())) {
            throw new BusinessException("Đơn thanh toán không còn ở trạng thái chờ xử lý");
        }
        if (rateLimiter != null) {
            rateLimiter.checkLimit("payment_sim_confirm", userId, 20, 600L, "Quá nhiều lượt xác nhận OTP Sandbox. Vui lòng thử lại sau.");
        }
        if (order.expiresAt() != null && OffsetDateTime.now(ZoneOffset.UTC).isAfter(order.expiresAt())) {
            markOrderExpiredCommitted(order.id(), "NCB_SIM");
            throw new BusinessException("Đơn thanh toán đã hết hạn, vui lòng tạo đơn mới");
        }
        if (!DEV_OTP.equals(otp != null ? otp.trim() : "")) {
            throw new BusinessException("Mã OTP Sandbox không đúng (dùng mã test: 123456)");
        }

        String simTxNo = "SIM" + System.currentTimeMillis();
        int updated = walletRepository.markOrderPaid(order.id(), simTxNo, "NCB_SIM", "00", "{\"mode\":\"DEV_SIMULATOR\"}");
        if (updated == 1) {
            settlePaidOrder(order);
        }

        PaymentOrderRow refreshed = walletRepository.findOrderByTxnRef(txnRef).orElse(order);
        return toDto(refreshed, null);
    }

    @Transactional(readOnly = true)
    public PaymentOrderDto getOrderForUser(Long userId, boolean isAdmin, String txnRef) {
        PaymentOrderRow order = walletRepository.findOrderByTxnRef(txnRef)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy đơn thanh toán"));
        if (!isAdmin && !order.userId().equals(userId)) {
            throw new AccessDeniedException("Bạn không có quyền xem đơn thanh toán này");
        }
        if ("PENDING".equals(order.status())
                && order.expiresAt() != null
                && OffsetDateTime.now(ZoneOffset.UTC).isAfter(order.expiresAt())) {
            markOrderExpiredCommitted(order.id(), order.bankCode());
            order = walletRepository.findOrderByTxnRef(txnRef).orElse(order);
        }
        return toDto(order, null);
    }

    void settlePaidOrder(PaymentOrderRow order) {
        if (ORDER_TOPUP.equals(order.orderType())) {
            WalletRow wallet = walletService.getOrCreateUserWallet(order.userId());
            String viaLabel = GATEWAY_SEPAY.equals(order.gateway())
                    ? "VietQR (SePay)"
                    : GATEWAY_VNPAY.equals(order.gateway()) ? "VNPay" : "Hệ thống";
            boolean credited = walletService.credit(
                    wallet.id(),
                    order.amountVnd(),
                    "TOP_UP",
                    "PAYMENT_ORDER",
                    order.id(),
                    "order:topup:" + order.txnRef(),
                    "Nạp tiền vào Ví qua " + viaLabel + " (" + order.txnRef() + ")"
            );
            if (credited) {
                runAfterCommit(() -> eventBroadcaster.ifPresent(b -> b.sendToUser(order.userId(), "WALLET_UPDATED", Map.of(
                        "txnRef", order.txnRef(),
                        "amountVnd", order.amountVnd(),
                        "type", "TOP_UP"
                ))));
            }
            return;
        }

        for (DirectOrderSettlementHandler handler : settlementHandlers.orderedStream().toList()) {
            if (handler.supports(order.orderType())) {
                handler.settlePaidOrder(order);
                return;
            }
        }
        log.warn("No DirectOrderSettlementHandler registered for orderType={} txnRef={}",
                order.orderType(), order.txnRef());
    }

    private String resolveGateway(String requestedGateway) {
        String normalized = requestedGateway == null ? "" : requestedGateway.trim().toUpperCase(Locale.ROOT);
        if (GATEWAY_SEPAY.equals(normalized) || "SEPAY".equals(normalized) || "VIETQR".equals(normalized)) {
            if (sePayConfig == null || !sePayConfig.isConfigured()) {
                throw new BusinessException("Cổng VietQR tự động chưa được cấu hình");
            }
            return GATEWAY_SEPAY;
        }
        if (GATEWAY_SIMULATOR.equals(normalized)) {
            if (!vnPayConfig.isSimulatorAllowed()) {
                throw new BusinessException("Chế độ giả lập Sandbox không khả dụng");
            }
            return GATEWAY_SIMULATOR;
        }
        if (GATEWAY_VNPAY.equals(normalized) || normalized.isEmpty()) {
            if (vnPayConfig.isVnPayConfigured()) {
                return GATEWAY_VNPAY;
            }
            if (vnPayConfig.isSimulatorAllowed()) {
                return GATEWAY_SIMULATOR;
            }
            throw new BusinessException("Chưa cấu hình cổng thanh toán VNPay Sandbox");
        }
        throw new BusinessException("Cổng thanh toán không được hỗ trợ: " + requestedGateway);
    }

    private String sanitizeCallbackJson(Map<String, String> params) {
        try {
            Map<String, String> safe = new LinkedHashMap<>();
            for (Map.Entry<String, String> e : params.entrySet()) {
                if (e.getKey() != null && !"vnp_SecureHash".equals(e.getKey())) {
                    safe.put(e.getKey(), e.getValue());
                }
            }
            return objectMapper.writeValueAsString(safe);
        } catch (Exception e) {
            return null;
        }
    }

    private void markOrderExpiredCommitted(Long orderId, String bankCode) {
        if (transactionManager != null) {
            TransactionTemplate tpl = new TransactionTemplate(transactionManager);
            tpl.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
            tpl.executeWithoutResult(status -> walletRepository.markOrderExpired(orderId, bankCode));
        } else {
            walletRepository.markOrderExpired(orderId, bankCode);
        }
    }

    private static void runAfterCommit(Runnable action) {
        if (TransactionSynchronizationManager.isActualTransactionActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    action.run();
                }
            });
        } else {
            action.run();
        }
    }

    public static String sanitizeTxnRef(String raw) {
        if (raw == null) return null;
        String clean = raw.replaceAll("[^A-Za-z0-9_-]", "");
        return clean.length() > 64 ? clean.substring(0, 64) : clean;
    }

    private static String generateTxnRef() {
        StringBuilder sb = new StringBuilder("NM");
        sb.append(OffsetDateTime.now(ZoneOffset.UTC).format(TXN_TS));
        for (int i = 0; i < 6; i++) {
            sb.append(ALPHANUM.charAt(RNG.nextInt(ALPHANUM.length())));
        }
        return sb.toString();
    }

    private static String formatVnd(long amount) {
        return String.format("%,d", amount).replace(',', '.') + "đ";
    }

    private static PaymentOrderDto toDto(PaymentOrderRow r, String paymentUrl) {
        return new PaymentOrderDto(
                r.id(),
                r.txnRef(),
                r.orderType(),
                r.targetId(),
                r.amountVnd(),
                r.gateway(),
                r.status(),
                r.bankCode(),
                r.gatewayTransactionNo(),
                r.responseCode(),
                r.paidAt(),
                r.expiresAt(),
                r.createdAt(),
                paymentUrl
        );
    }
}
