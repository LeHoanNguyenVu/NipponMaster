package com.nihongo.api.modules.payment.gateway;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.nihongo.api.modules.payment.wallet.WalletRepository;
import com.nihongo.api.modules.payment.wallet.WalletRepository.PaymentOrderRow;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.test.util.ReflectionTestUtils;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class SePayWebhookServiceTest {

    private static final String TEST_SECRET = "whsec_unit_test_secret_1234567890";

    @Mock private WalletRepository walletRepository;
    @Mock private PaymentOrderService paymentOrderService;

    private SePayConfig config;
    private SePayWebhookService webhookService;

    @BeforeEach
    void setUp() {
        config = new SePayConfig();
        ReflectionTestUtils.setField(config, "bankCode", "Sacombank");
        ReflectionTestUtils.setField(config, "bankAccount", "070802050047");
        ReflectionTestUtils.setField(config, "accountName", "LE HOAN NGUYEN VU");
        ReflectionTestUtils.setField(config, "webhookSecret", TEST_SECRET);
        ReflectionTestUtils.setField(config, "qrBaseUrl", "https://qr.sepay.vn/img");

        webhookService = new SePayWebhookService(config, walletRepository, paymentOrderService, new ObjectMapper());
    }

    @Test
    void buildQrUrlIncludesSacombankAccountAmountAndTxnRef() {
        String url = config.buildQrUrl(50_000L, "NM261225120000ABC123");
        assertTrue(url.startsWith("https://qr.sepay.vn/img?"));
        assertTrue(url.contains("acc=070802050047"));
        assertTrue(url.contains("bank=Sacombank"));
        assertTrue(url.contains("amount=50000"));
        assertTrue(url.contains("des=NM261225120000ABC123"));
    }

    @Test
    void validSignedWebhookSettlesOrderOnceAndReplayIsIdempotent() {
        String txnRef = "NM261225120000SEPAY1";
        OffsetDateTime now = OffsetDateTime.now(ZoneOffset.UTC);
        PaymentOrderRow pending = new PaymentOrderRow(
                50L, txnRef, 62L, "WALLET_TOPUP", null, 50_000L, "SEPAY_VIETQR",
                "PENDING", null, null, null, null, null, now.plusMinutes(15), now
        );
        PaymentOrderRow paid = new PaymentOrderRow(
                50L, txnRef, 62L, "WALLET_TOPUP", null, 50_000L, "SEPAY_VIETQR",
                "PAID", null, "FT261225001", "Sacombank", "00", now, now.plusMinutes(15), now
        );

        String json = """
                {"id":9001,"gateway":"Sacombank","accountNumber":"070802050047","transferType":"in","transferAmount":50000,"content":"%s nap vi","referenceCode":"FT261225001"}
                """.formatted(txnRef).trim();
        byte[] raw = json.getBytes(StandardCharsets.UTF_8);
        String ts = String.valueOf(Instant.now().getEpochSecond());
        String sig = "sha256=" + SePayWebhookService.hmacSha256Hex(TEST_SECRET, (ts + "." + json).getBytes(StandardCharsets.UTF_8));

        when(walletRepository.lockOrderByTxnRef(txnRef))
                .thenReturn(Optional.of(pending))
                .thenReturn(Optional.of(paid));
        when(walletRepository.markOrderPaid(eq(50L), eq("FT261225001"), eq("Sacombank"), eq("00"), any())).thenReturn(1);

        Map<String, Object> first = webhookService.handleWebhook(raw, sig, ts);
        assertEquals(true, first.get("success"));
        assertEquals("PAID", first.get("status"));
        verify(paymentOrderService, times(1)).settlePaidOrder(pending);

        // Replay -> ALREADY_PAID, không settle lần 2
        Map<String, Object> replay = webhookService.handleWebhook(raw, sig, ts);
        assertEquals("ALREADY_PAID", replay.get("status"));
        verify(paymentOrderService, times(1)).settlePaidOrder(any());
    }

    @Test
    void invalidSignatureAndExpiredTimestampAreRejected() {
        byte[] raw = "{\"transferType\":\"in\",\"transferAmount\":50000}".getBytes(StandardCharsets.UTF_8);
        String nowTs = String.valueOf(Instant.now().getEpochSecond());

        assertThrows(AccessDeniedException.class, () ->
                webhookService.handleWebhook(raw, "sha256=deadbeef", nowTs)
        );

        String staleTs = String.valueOf(Instant.now().getEpochSecond() - 600);
        String staleSig = "sha256=" + SePayWebhookService.hmacSha256Hex(
                TEST_SECRET,
                (staleTs + "." + new String(raw, StandardCharsets.UTF_8)).getBytes(StandardCharsets.UTF_8)
        );
        assertThrows(AccessDeniedException.class, () ->
                webhookService.handleWebhook(raw, staleSig, staleTs)
        );
    }

    @Test
    void amountMismatchAndOutgoingTransferAreIgnoredWithoutCrediting() {
        String txnRef = "NM261225120000SEPAY2";
        OffsetDateTime now = OffsetDateTime.now(ZoneOffset.UTC);
        PaymentOrderRow pending = new PaymentOrderRow(
                51L, txnRef, 62L, "WALLET_TOPUP", null, 100_000L, "SEPAY_VIETQR",
                "PENDING", null, null, null, null, null, now.plusMinutes(15), now
        );
        when(walletRepository.lockOrderByTxnRef(txnRef)).thenReturn(Optional.of(pending));

        String underpaidJson = """
                {"id":9002,"gateway":"Sacombank","accountNumber":"070802050047","transferType":"in","transferAmount":10000,"content":"%s"}
                """.formatted(txnRef).trim();
        String ts = String.valueOf(Instant.now().getEpochSecond());
        String sig1 = "sha256=" + SePayWebhookService.hmacSha256Hex(TEST_SECRET, (ts + "." + underpaidJson).getBytes(StandardCharsets.UTF_8));
        Map<String, Object> res1 = webhookService.handleWebhook(underpaidJson.getBytes(StandardCharsets.UTF_8), sig1, ts);
        assertEquals("amount_mismatch", res1.get("ignored"));
        verify(paymentOrderService, never()).settlePaidOrder(any());

        String outJson = """
                {"id":9003,"gateway":"Sacombank","accountNumber":"070802050047","transferType":"out","transferAmount":100000,"content":"%s"}
                """.formatted(txnRef).trim();
        String sig2 = "sha256=" + SePayWebhookService.hmacSha256Hex(TEST_SECRET, (ts + "." + outJson).getBytes(StandardCharsets.UTF_8));
        Map<String, Object> res2 = webhookService.handleWebhook(outJson.getBytes(StandardCharsets.UTF_8), sig2, ts);
        assertEquals("not_incoming", res2.get("ignored"));
    }

    @Test
    void expiredOrderBeyondGraceWindowIsMarkedExpiredAndNotCredited() {
        String txnRef = "NM261225120000SEPAY3";
        OffsetDateTime past = OffsetDateTime.now(ZoneOffset.UTC).minusMinutes(15);
        PaymentOrderRow expiredOrder = new PaymentOrderRow(
                52L, txnRef, 62L, "WALLET_TOPUP", null, 50_000L, "SEPAY_VIETQR",
                "PENDING", null, null, null, null, null, past, past.minusMinutes(10)
        );
        when(walletRepository.lockOrderByTxnRef(txnRef)).thenReturn(Optional.of(expiredOrder));

        String json = """
                {"id":9004,"gateway":"Sacombank","accountNumber":"070802050047","transferType":"in","transferAmount":50000,"content":"%s"}
                """.formatted(txnRef).trim();
        String ts = String.valueOf(Instant.now().getEpochSecond());
        String sig = "sha256=" + SePayWebhookService.hmacSha256Hex(TEST_SECRET, (ts + "." + json).getBytes(StandardCharsets.UTF_8));

        Map<String, Object> res = webhookService.handleWebhook(json.getBytes(StandardCharsets.UTF_8), sig, ts);
        assertEquals("order_expired", res.get("ignored"));
        verify(walletRepository).markOrderExpired(52L, "Sacombank");
        verify(paymentOrderService, never()).settlePaidOrder(any());
    }
}
