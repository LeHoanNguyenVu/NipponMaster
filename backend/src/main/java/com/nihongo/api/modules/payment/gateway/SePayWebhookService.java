package com.nihongo.api.modules.payment.gateway;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.nihongo.api.modules.payment.wallet.WalletRepository;
import com.nihongo.api.modules.payment.wallet.WalletRepository.PaymentOrderRow;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Xử lý Webhook tự động từ SePay (VietQR) với xác thực HMAC-SHA256 (X-SePay-Signature + X-SePay-Timestamp).
 * Tuyệt đối không ghi log webhookSecret.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class SePayWebhookService {

    private static final long MAX_TIMESTAMP_DRIFT_SECONDS = 300L;
    private static final Pattern ORDER_REF_PATTERN = Pattern.compile("\\b(NM[A-Z0-9]{12,32})\\b", Pattern.CASE_INSENSITIVE);

    private final SePayConfig sePayConfig;
    private final WalletRepository walletRepository;
    private final PaymentOrderService paymentOrderService;
    private final ObjectMapper objectMapper;

    /**
     * Xác thực chữ ký HMAC-SHA256 chuẩn SePay bằng so sánh hằng thời gian (constant-time).
     * - Khi có X-SePay-Timestamp: kiểm tra lệch thời gian <= 300s và ký "timestamp." + rawBody.
     * - Khi không có X-SePay-Timestamp: ký trực tiếp rawBody.
     */
    public boolean verifySignature(byte[] rawBody, String signatureHeader, String timestampHeader) {
        if (!sePayConfig.isConfigured() || rawBody == null || rawBody.length == 0
                || signatureHeader == null || signatureHeader.isBlank()) {
            return false;
        }

        String normalizedReceived = signatureHeader.trim();
        if (normalizedReceived.regionMatches(true, 0, "sha256=", 0, 7)) {
            normalizedReceived = normalizedReceived.substring(7).trim();
        }
        if (normalizedReceived.isEmpty()) {
            return false;
        }

        byte[] signedInput;
        if (timestampHeader != null && !timestampHeader.isBlank()) {
            long ts;
            try {
                ts = Long.parseLong(timestampHeader.trim());
            } catch (NumberFormatException ex) {
                return false;
            }
            long now = Instant.now().getEpochSecond();
            if (Math.abs(now - ts) > MAX_TIMESTAMP_DRIFT_SECONDS) {
                log.warn("SePay webhook timestamp drift rejected: drift={}s", Math.abs(now - ts));
                return false;
            }
            byte[] prefix = (timestampHeader.trim() + ".").getBytes(StandardCharsets.UTF_8);
            signedInput = new byte[prefix.length + rawBody.length];
            System.arraycopy(prefix, 0, signedInput, 0, prefix.length);
            System.arraycopy(rawBody, 0, signedInput, prefix.length, rawBody.length);
        } else {
            signedInput = rawBody;
        }

        String expectedHex = hmacSha256Hex(sePayConfig.getWebhookSecret().trim(), signedInput);
        return MessageDigest.isEqual(
                expectedHex.toLowerCase(Locale.ROOT).getBytes(StandardCharsets.UTF_8),
                normalizedReceived.toLowerCase(Locale.ROOT).getBytes(StandardCharsets.UTF_8)
        );
    }

    @Transactional
    public Map<String, Object> handleWebhook(byte[] rawBody, String signatureHeader, String timestampHeader) {
        if (!verifySignature(rawBody, signatureHeader, timestampHeader)) {
            log.warn("SePay webhook rejected due to invalid HMAC-SHA256 signature");
            throw new AccessDeniedException("Chữ ký SePay Webhook không hợp lệ");
        }

        JsonNode root;
        try {
            root = objectMapper.readTree(rawBody);
        } catch (Exception ex) {
            return Map.of("success", true, "ignored", "invalid_json");
        }

        String transferType = text(root, "transferType");
        if (!"in".equalsIgnoreCase(transferType)) {
            return Map.of("success", true, "ignored", "not_incoming");
        }

        // Khớp số tài khoản nhận tiền nếu SePay gửi kèm
        String receivedAccount = digitsOnly(text(root, "accountNumber"));
        String expectedAccount = digitsOnly(sePayConfig.getBankAccount());
        if (!receivedAccount.isEmpty() && !expectedAccount.isEmpty() && !expectedAccount.equals(receivedAccount)) {
            log.warn("SePay webhook accountNumber mismatch");
            return Map.of("success", true, "ignored", "account_mismatch");
        }

        String txnRef = extractOrderRef(text(root, "code"), text(root, "content"), text(root, "description"));
        if (txnRef == null) {
            return Map.of("success", true, "ignored", "no_order_code");
        }

        long transferAmount = root.path("transferAmount").asLong(-1L);
        if (transferAmount <= 0L) {
            return Map.of("success", true, "ignored", "invalid_amount");
        }

        Optional<PaymentOrderRow> lockedOpt = walletRepository.lockOrderByTxnRef(txnRef);
        if (lockedOpt.isEmpty()) {
            log.info("SePay webhook ignored: order not found txnRef={}", txnRef);
            return Map.of("success", true, "ignored", "order_not_found");
        }

        PaymentOrderRow order = lockedOpt.get();
        if (!PaymentOrderService.GATEWAY_SEPAY.equals(order.gateway())) {
            return Map.of("success", true, "ignored", "wrong_gateway");
        }
        if ("PAID".equals(order.status())) {
            return Map.of("success", true, "txnRef", txnRef, "status", "ALREADY_PAID");
        }
        if (!"PENDING".equals(order.status())) {
            return Map.of("success", true, "txnRef", txnRef, "ignored", "order_not_pending");
        }
        // Chặn chốt tự động nếu đơn đã quá hạn (cho phép trễ ngân hàng tối đa 2 phút nếu user quét ở giây cuối)
        if (order.expiresAt() != null && OffsetDateTime.now(ZoneOffset.UTC).isAfter(order.expiresAt().plusMinutes(2))) {
            walletRepository.markOrderExpired(order.id(), sePayConfig.getBankCode());
            log.warn("SePay webhook ignored: order expired txnRef={} expiresAt={}", txnRef, order.expiresAt());
            return Map.of("success", true, "txnRef", txnRef, "ignored", "order_expired");
        }
        if (transferAmount != order.amountVnd()) {
            log.warn("SePay webhook amount mismatch txnRef={}: expected={} received={}",
                    txnRef, order.amountVnd(), transferAmount);
            return Map.of("success", true, "txnRef", txnRef, "ignored", "amount_mismatch");
        }

        String sepayTxId = text(root, "referenceCode");
        if (sepayTxId.isBlank()) {
            sepayTxId = "SEPAY-" + text(root, "id");
        }
        String gatewayBank = text(root, "gateway");
        if (gatewayBank.isBlank()) {
            gatewayBank = sePayConfig.getBankCode();
        }

        String sanitizedJson = buildSafeAuditJson(root);
        int updated = walletRepository.markOrderPaid(order.id(), sepayTxId, gatewayBank, "00", sanitizedJson);
        if (updated == 1) {
            paymentOrderService.settlePaidOrder(order);
            log.info("SePay VietQR settled order txnRef={} amount={}đ txId={}", txnRef, transferAmount, sepayTxId);
        }

        return Map.of(
                "success", true,
                "txnRef", txnRef,
                "status", "PAID",
                "amountVnd", transferAmount
        );
    }

    static String extractOrderRef(String... candidates) {
        for (String c : candidates) {
            if (c == null || c.isBlank()) continue;
            Matcher m = ORDER_REF_PATTERN.matcher(c);
            if (m.find()) {
                return m.group(1).toUpperCase(Locale.ROOT);
            }
        }
        return null;
    }

    static String hmacSha256Hex(String secret, byte[] data) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            byte[] bytes = mac.doFinal(data);
            StringBuilder hex = new StringBuilder(bytes.length * 2);
            for (byte b : bytes) {
                hex.append(String.format("%02x", b & 0xff));
            }
            return hex.toString();
        } catch (Exception e) {
            throw new IllegalStateException("Không thể ký HMAC-SHA256 cho SePay", e);
        }
    }

    private String buildSafeAuditJson(JsonNode root) {
        try {
            Map<String, Object> audit = new LinkedHashMap<>();
            audit.put("id", root.path("id").asText(""));
            audit.put("gateway", text(root, "gateway"));
            audit.put("transactionDate", text(root, "transactionDate"));
            audit.put("transferType", text(root, "transferType"));
            audit.put("transferAmount", root.path("transferAmount").asLong(0L));
            audit.put("referenceCode", text(root, "referenceCode"));
            audit.put("content", text(root, "content"));
            return objectMapper.writeValueAsString(audit);
        } catch (Exception e) {
            return null;
        }
    }

    private static String text(JsonNode node, String field) {
        JsonNode v = node.get(field);
        return (v == null || v.isNull()) ? "" : v.asText("").trim();
    }

    private static String digitsOnly(String val) {
        return val == null ? "" : val.replaceAll("\\D", "");
    }
}
