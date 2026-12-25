package com.nihongo.api.modules.payment.gateway;

import com.nihongo.api.common.exception.BusinessException;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.text.Normalizer;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.regex.Pattern;

/**
 * Triển khai chuẩn VNPay Sandbox v2.1.0 (HMAC-SHA512).
 * Tuyệt đối không ghi log vnp_HashSecret.
 */
@Service
@RequiredArgsConstructor
public class VnPayGatewayService {

    private static final ZoneId VN_ZONE = ZoneId.of("Asia/Ho_Chi_Minh");
    private static final DateTimeFormatter VNP_TIME_FMT = DateTimeFormatter.ofPattern("yyyyMMddHHmmss");
    private static final Pattern VNP_KEY_PATTERN = Pattern.compile("^vnp_[A-Za-z0-9]+$");
    private static final Pattern BANK_CODE_PATTERN = Pattern.compile("^[A-Za-z0-9]{2,20}$");
    private static final Pattern IPV4_PATTERN = Pattern.compile(
            "^((25[0-5]|2[0-4]\\d|[01]?\\d\\d?)\\.){3}(25[0-5]|2[0-4]\\d|[01]?\\d\\d?)$"
    );

    private final VnPayConfig config;

    public String buildPaymentUrl(
            String txnRef,
            long amountVnd,
            String orderInfo,
            String clientIp,
            OffsetDateTime createdAt,
            OffsetDateTime expiresAt
    ) {
        return buildPaymentUrl(txnRef, amountVnd, orderInfo, clientIp, createdAt, expiresAt, null);
    }

    public String buildPaymentUrl(
            String txnRef,
            long amountVnd,
            String orderInfo,
            String clientIp,
            OffsetDateTime createdAt,
            OffsetDateTime expiresAt,
            String bankCode
    ) {
        if (!config.isVnPayConfigured()) {
            throw new BusinessException("VNPay Sandbox chưa được cấu hình (thiếu VNPAY_TMN_CODE hoặc VNPAY_HASH_SECRET)");
        }
        if (amountVnd <= 0) {
            throw new BusinessException("Số tiền thanh toán phải lớn hơn 0");
        }

        Map<String, String> vnpParams = new TreeMap<>();
        vnpParams.put("vnp_Version", "2.1.0");
        vnpParams.put("vnp_Command", "pay");
        vnpParams.put("vnp_TmnCode", config.getTmnCode().trim());
        vnpParams.put("vnp_Amount", String.valueOf(Math.multiplyExact(amountVnd, 100L)));
        vnpParams.put("vnp_CurrCode", "VND");
        if (bankCode != null) {
            String cleanBank = bankCode.trim().toUpperCase(Locale.ROOT);
            if (BANK_CODE_PATTERN.matcher(cleanBank).matches()) {
                vnpParams.put("vnp_BankCode", cleanBank);
            }
        }
        vnpParams.put("vnp_TxnRef", txnRef);
        vnpParams.put("vnp_OrderInfo", sanitizeOrderInfo(orderInfo));
        vnpParams.put("vnp_OrderType", "other");
        vnpParams.put("vnp_Locale", "vn");
        vnpParams.put("vnp_ReturnUrl", config.getReturnUrl().trim());
        vnpParams.put("vnp_IpAddr", normalizeClientIp(clientIp));
        vnpParams.put("vnp_CreateDate", createdAt.atZoneSameInstant(VN_ZONE).format(VNP_TIME_FMT));
        vnpParams.put("vnp_ExpireDate", expiresAt.atZoneSameInstant(VN_ZONE).format(VNP_TIME_FMT));

        StringBuilder hashData = new StringBuilder();
        StringBuilder query = new StringBuilder();
        boolean first = true;
        for (Map.Entry<String, String> entry : vnpParams.entrySet()) {
            String key = entry.getKey();
            String val = entry.getValue();
            if (val == null || val.isBlank()) {
                continue;
            }
            String encodedKey = URLEncoder.encode(key, StandardCharsets.UTF_8);
            String encodedVal = URLEncoder.encode(val, StandardCharsets.UTF_8);
            if (!first) {
                hashData.append('&');
                query.append('&');
            }
            hashData.append(encodedKey).append('=').append(encodedVal);
            query.append(encodedKey).append('=').append(encodedVal);
            first = false;
        }

        String secureHash = hmacSha512(config.getHashSecret().trim(), hashData.toString());
        return config.getPayUrl().trim() + "?" + query + "&vnp_SecureHash=" + secureHash;
    }

    /**
     * Xác thực chữ ký HMAC-SHA512 từ VNPay ReturnURL / IPN bằng so sánh constant-time.
     */
    public boolean verifyCallbackSignature(Map<String, String> rawParams) {
        if (!config.isVnPayConfigured() || rawParams == null || rawParams.isEmpty()) {
            return false;
        }
        String receivedHash = rawParams.get("vnp_SecureHash");
        if (receivedHash == null || receivedHash.isBlank()) {
            return false;
        }

        Map<String, String> sorted = new TreeMap<>();
        for (Map.Entry<String, String> entry : rawParams.entrySet()) {
            String k = entry.getKey();
            String v = entry.getValue();
            if (k == null || !k.startsWith("vnp_")) {
                continue;
            }
            // Chống HMAC Parameter Smuggling: từ chối mọi key vnp_* chứa ký tự đặc biệt (=, &, %, ...)
            if (!VNP_KEY_PATTERN.matcher(k).matches()) {
                return false;
            }
            if ("vnp_SecureHash".equals(k) || "vnp_SecureHashType".equals(k)) {
                continue;
            }
            if (v != null && !v.isBlank()) {
                sorted.put(k, v);
            }
        }
        if (sorted.isEmpty()) {
            return false;
        }

        StringBuilder hashData = new StringBuilder();
        boolean first = true;
        for (Map.Entry<String, String> entry : sorted.entrySet()) {
            if (!first) {
                hashData.append('&');
            }
            hashData.append(URLEncoder.encode(entry.getKey(), StandardCharsets.UTF_8))
                    .append('=')
                    .append(URLEncoder.encode(entry.getValue(), StandardCharsets.UTF_8));
            first = false;
        }

        String expectedHash = hmacSha512(config.getHashSecret().trim(), hashData.toString());
        return MessageDigest.isEqual(
                expectedHash.toLowerCase(Locale.ROOT).getBytes(StandardCharsets.UTF_8),
                receivedHash.trim().toLowerCase(Locale.ROOT).getBytes(StandardCharsets.UTF_8)
        );
    }

    static String hmacSha512(String secret, String data) {
        try {
            Mac hmac = Mac.getInstance("HmacSHA512");
            SecretKeySpec keySpec = new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA512");
            hmac.init(keySpec);
            byte[] bytes = hmac.doFinal(data.getBytes(StandardCharsets.UTF_8));
            StringBuilder hex = new StringBuilder(bytes.length * 2);
            for (byte b : bytes) {
                hex.append(String.format("%02x", b & 0xff));
            }
            return hex.toString();
        } catch (Exception e) {
            throw new IllegalStateException("Không thể ký HMAC-SHA512 cho VNPay", e);
        }
    }

    static String sanitizeOrderInfo(String input) {
        String raw = (input == null || input.isBlank()) ? "Nap tien vi NipponMaster" : input;
        String normalized = Normalizer.normalize(raw, Normalizer.Form.NFD)
                .replaceAll("\\p{InCombiningDiacriticalMarks}+", "")
                .replace('đ', 'd').replace('Đ', 'D')
                .replaceAll("[^a-zA-Z0-9\\s\\-_]", " ")
                .replaceAll("\\s+", " ")
                .trim();
        if (normalized.isBlank()) {
            return "Nap tien vi NipponMaster";
        }
        return normalized.length() > 200 ? normalized.substring(0, 200) : normalized;
    }

    private static String normalizeClientIp(String ip) {
        if (ip == null || ip.isBlank()) {
            return "127.0.0.1";
        }
        String first = ip.split(",")[0].trim();
        return IPV4_PATTERN.matcher(first).matches() ? first : "127.0.0.1";
    }
}
