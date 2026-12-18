package com.nihongo.api.modules.payment.gateway;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.LinkedHashMap;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

class VnPayGatewayServiceTest {

    private VnPayConfig config;
    private VnPayGatewayService gatewayService;

    @BeforeEach
    void setUp() {
        config = new VnPayConfig();
        ReflectionTestUtils.setField(config, "tmnCode", "TESTTMN1");
        ReflectionTestUtils.setField(config, "hashSecret", "SUPERSECRETKEY1234567890ABCDEFGH");
        ReflectionTestUtils.setField(config, "payUrl", "https://sandbox.vnpayment.vn/paymentv2/vpcpay.html");
        ReflectionTestUtils.setField(config, "returnUrl", "http://localhost:8088/api/v1/payments/vnpay/return");
        ReflectionTestUtils.setField(config, "frontendResultUrl", "http://localhost:3000/#/payment-result");
        gatewayService = new VnPayGatewayService(config);
    }

    @Test
    void buildPaymentUrlProducesValidVerifiableHmacSignature() {
        OffsetDateTime now = OffsetDateTime.of(2026, 12, 18, 9, 0, 0, 0, ZoneOffset.UTC);
        String url = gatewayService.buildPaymentUrl(
                "NM261218090000ABC123",
                500_000L,
                "Nạp tiền ví NipponMaster — Lớp N3",
                "127.0.0.1",
                now,
                now.plusMinutes(15)
        );

        assertTrue(url.startsWith("https://sandbox.vnpayment.vn/paymentv2/vpcpay.html?"));
        Map<String, String> parsed = parseQuery(url);
        assertEquals("50000000", parsed.get("vnp_Amount"));
        assertEquals("NM261218090000ABC123", parsed.get("vnp_TxnRef"));
        assertTrue(gatewayService.verifyCallbackSignature(parsed));

        // Sửa 1 chữ số của số tiền -> xác thực HMAC phải fail ngay lập tức
        Map<String, String> tampered = new LinkedHashMap<>(parsed);
        tampered.put("vnp_Amount", "50000001");
        assertFalse(gatewayService.verifyCallbackSignature(tampered));
    }

    @Test
    void verifyCallbackRejectsMissingOrForgedSignature() {
        Map<String, String> params = new LinkedHashMap<>();
        params.put("vnp_TxnRef", "NM261218090000ABC123");
        params.put("vnp_Amount", "10000000");
        params.put("vnp_ResponseCode", "00");

        assertFalse(gatewayService.verifyCallbackSignature(params));

        params.put("vnp_SecureHash", "0000deadbeef");
        assertFalse(gatewayService.verifyCallbackSignature(params));
    }

    @Test
    void sanitizeOrderInfoRemovesVietnameseDiacritics() {
        String clean = VnPayGatewayService.sanitizeOrderInfo("Nạp tiền ví NipponMaster — Đặng Tuấn!");
        assertEquals("Nap tien vi NipponMaster Dang Tuan", clean);
    }

    private static Map<String, String> parseQuery(String url) {
        String query = URI.create(url).getRawQuery();
        Map<String, String> map = new LinkedHashMap<>();
        for (String pair : query.split("&")) {
            int idx = pair.indexOf('=');
            if (idx > 0) {
                String k = URLDecoder.decode(pair.substring(0, idx), StandardCharsets.US_ASCII);
                String v = URLDecoder.decode(pair.substring(idx + 1), StandardCharsets.US_ASCII);
                map.put(k, v);
            }
        }
        return map;
    }
}
