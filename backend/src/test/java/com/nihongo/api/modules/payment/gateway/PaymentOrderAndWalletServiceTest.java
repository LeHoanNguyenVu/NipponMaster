package com.nihongo.api.modules.payment.gateway;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.nihongo.api.common.exception.BusinessException;
import com.nihongo.api.modules.payment.gateway.PaymentOrderService.CallbackOutcome;
import com.nihongo.api.modules.payment.wallet.WalletDtos.PaymentOrderDto;
import com.nihongo.api.modules.payment.wallet.WalletRepository;
import com.nihongo.api.modules.payment.wallet.WalletRepository.PaymentOrderRow;
import com.nihongo.api.modules.payment.wallet.WalletRepository.WalletRow;
import com.nihongo.api.modules.payment.wallet.WalletService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class PaymentOrderAndWalletServiceTest {

    @Mock
    private WalletRepository walletRepository;

    @Mock
    private ObjectProvider<PaymentOrderService.DirectOrderSettlementHandler> settlementHandlers;

    private VnPayConfig config;
    private VnPayGatewayService gatewayService;
    private WalletService walletService;
    private PaymentOrderService orderService;

    @BeforeEach
    void setUp() {
        config = new VnPayConfig();
        ReflectionTestUtils.setField(config, "tmnCode", "TESTTMN1");
        ReflectionTestUtils.setField(config, "hashSecret", "SUPERSECRETKEY1234567890ABCDEFGH");
        ReflectionTestUtils.setField(config, "payUrl", "https://sandbox.vnpayment.vn/paymentv2/vpcpay.html");
        ReflectionTestUtils.setField(config, "returnUrl", "http://localhost:8088/api/v1/payments/vnpay/return");
        ReflectionTestUtils.setField(config, "frontendResultUrl", "http://localhost:3000/#/payment-result");
        ReflectionTestUtils.setField(config, "sandboxSimulatorEnabled", true);
        ReflectionTestUtils.setField(config, "activeProfiles", "dev");

        gatewayService = new VnPayGatewayService(config);
        walletService = new WalletService(walletRepository, config);
        orderService = new PaymentOrderService(
                walletRepository,
                walletService,
                config,
                gatewayService,
                new ObjectMapper(),
                Optional.empty(),
                settlementHandlers
        );
    }

    @Test
    void vnPayCallbackCreditsWalletOnceAndIsIdempotentOnReplay() {
        String txnRef = "NM261218090000TEST01";
        OffsetDateTime now = OffsetDateTime.now(ZoneOffset.UTC);
        PaymentOrderRow pending = new PaymentOrderRow(
                10L, txnRef, 62L, "WALLET_TOPUP", null, 200_000L, "VNPAY_SANDBOX",
                "PENDING", null, null, null, null, null, now.plusMinutes(15), now
        );
        PaymentOrderRow paid = new PaymentOrderRow(
                10L, txnRef, 62L, "WALLET_TOPUP", null, 200_000L, "VNPAY_SANDBOX",
                "PAID", null, "14555001", "NCB", "00", now, now.plusMinutes(15), now
        );
        WalletRow userWallet = new WalletRow(5L, "USER", 62L, 0L, 0L, 0L, 0L, 0L, 0L);

        when(walletRepository.lockOrderByTxnRef(txnRef))
                .thenReturn(Optional.of(pending))
                .thenReturn(Optional.of(paid));
        when(walletRepository.markOrderPaid(eq(10L), any(), any(), eq("00"), any())).thenReturn(1);
        when(walletRepository.getOrCreateUserWallet(62L)).thenReturn(userWallet);
        when(walletRepository.lockWalletById(5L)).thenReturn(userWallet);
        when(walletRepository.existsTransactionByIdempotencyKey("order:topup:" + txnRef)).thenReturn(false);

        Map<String, String> params = signedCallback(txnRef, 200_000L, "00");

        CallbackOutcome first = orderService.handleVnPayCallback(params);
        assertEquals("00", first.ipnResponse().rspCode());
        assertEquals("PAID", first.status());
        verify(walletRepository, times(1)).updateWalletBalances(5L, 200_000L, 0L, 200_000L, 0L, 0L, 0L);
        verify(walletRepository, times(1)).insertTransaction(
                eq(5L), eq("TOP_UP"), eq("CREDIT"), eq(200_000L), eq(200_000L),
                eq("PAYMENT_ORDER"), eq(10L), eq("order:topup:" + txnRef), anyString()
        );

        // Replay cùng callback lần 2 -> trả RspCode=02, tuyệt đối không cộng ví lần 2
        CallbackOutcome replay = orderService.handleVnPayCallback(params);
        assertEquals("02", replay.ipnResponse().rspCode());
        verify(walletRepository, times(1)).updateWalletBalances(anyLong(), anyLong(), anyLong(), anyLong(), anyLong(), anyLong(), anyLong());
    }

    @Test
    void vnPayCallbackRejectsAmountMismatchAndBadSignature() {
        String txnRef = "NM261218090000TEST02";
        OffsetDateTime now = OffsetDateTime.now(ZoneOffset.UTC);
        PaymentOrderRow pending = new PaymentOrderRow(
                11L, txnRef, 62L, "WALLET_TOPUP", null, 500_000L, "VNPAY_SANDBOX",
                "PENDING", null, null, null, null, null, now.plusMinutes(15), now
        );

        // 1. Sai chữ ký -> RspCode=97
        Map<String, String> badSig = new LinkedHashMap<>();
        badSig.put("vnp_TxnRef", txnRef);
        badSig.put("vnp_Amount", "50000000");
        badSig.put("vnp_ResponseCode", "00");
        badSig.put("vnp_SecureHash", "forged");
        CallbackOutcome badOutcome = orderService.handleVnPayCallback(badSig);
        assertEquals("97", badOutcome.ipnResponse().rspCode());
        verify(walletRepository, never()).lockOrderByTxnRef(anyString());

        // 2. Đúng chữ ký nhưng lệch số tiền (100k thay vì 500k) -> RspCode=04
        when(walletRepository.lockOrderByTxnRef(txnRef)).thenReturn(Optional.of(pending));
        Map<String, String> wrongAmount = signedCallback(txnRef, 100_000L, "00");
        CallbackOutcome amountOutcome = orderService.handleVnPayCallback(wrongAmount);
        assertEquals("04", amountOutcome.ipnResponse().rspCode());
        verify(walletRepository, never()).markOrderPaid(anyLong(), any(), any(), any(), any());
    }

    @Test
    void walletDebitThrowsWhenInsufficientBalance() {
        WalletRow lowWallet = new WalletRow(7L, "USER", 62L, 50_000L, 0L, 50_000L, 0L, 0L, 0L);
        when(walletRepository.lockWalletById(7L)).thenReturn(lowWallet);
        when(walletRepository.existsTransactionByIdempotencyKey("debit:1")).thenReturn(false);

        BusinessException ex = assertThrows(BusinessException.class, () ->
                walletService.debit(7L, 500_000L, "COURSE_PURCHASE", "COURSE_PAYMENT", 1L, "debit:1", "Mua khóa học")
        );
        assertTrue(ex.getMessage().contains("Số dư ví không đủ"));
        verify(walletRepository, never()).updateWalletBalances(anyLong(), anyLong(), anyLong(), anyLong(), anyLong(), anyLong(), anyLong());
    }

    @Test
    void devSimulatorRequiresValidOtpAndBlocksProdProfile() {
        String txnRef = "NM261218090000SIM001";
        OffsetDateTime now = OffsetDateTime.now(ZoneOffset.UTC);
        PaymentOrderRow simOrder = new PaymentOrderRow(
                12L, txnRef, 62L, "WALLET_TOPUP", null, 100_000L, "DEV_SIMULATOR",
                "PENDING", null, null, null, null, null, now.plusMinutes(15), now
        );
        when(walletRepository.lockOrderByTxnRef(txnRef)).thenReturn(Optional.of(simOrder));

        assertThrows(BusinessException.class, () ->
                orderService.confirmDevSimulatorOrder(62L, txnRef, "000000")
        );

        WalletRow w = new WalletRow(8L, "USER", 62L, 0L, 0L, 0L, 0L, 0L, 0L);
        when(walletRepository.getOrCreateUserWallet(62L)).thenReturn(w);
        when(walletRepository.markOrderPaid(eq(12L), any(), eq("NCB_SIM"), eq("00"), any())).thenReturn(1);
        when(walletRepository.lockWalletById(8L)).thenReturn(w);
        when(walletRepository.existsTransactionByIdempotencyKey("order:topup:" + txnRef)).thenReturn(false);
        when(walletRepository.findOrderByTxnRef(txnRef)).thenReturn(Optional.of(new PaymentOrderRow(
                12L, txnRef, 62L, "WALLET_TOPUP", null, 100_000L, "DEV_SIMULATOR",
                "PAID", null, "SIM1", "NCB_SIM", "00", now, now.plusMinutes(15), now
        )));

        PaymentOrderDto ok = orderService.confirmDevSimulatorOrder(62L, txnRef, "123456");
        assertEquals("PAID", ok.status());

        // Bật profile prod -> khóa tuyệt đối DEV_SIMULATOR
        ReflectionTestUtils.setField(config, "activeProfiles", "prod");
        assertThrows(BusinessException.class, () ->
                orderService.confirmDevSimulatorOrder(62L, txnRef, "123456")
        );

        // Profile không nằm trong allowlist (VD: "live" hoặc rỗng) -> fail-closed
        ReflectionTestUtils.setField(config, "activeProfiles", "live");
        assertFalse(config.isSimulatorAllowed());
    }

    @Test
    void vnPayCallbackRejectsBlankTransactionStatusAndWrongTmnCode() {
        String txnRef = "NM261218090000SEC01";
        OffsetDateTime now = OffsetDateTime.now(ZoneOffset.UTC);
        PaymentOrderRow pending = new PaymentOrderRow(
                15L, txnRef, 62L, "WALLET_TOPUP", null, 200_000L, "VNPAY_SANDBOX",
                "PENDING", null, null, null, null, null, now.plusMinutes(15), now
        );
        when(walletRepository.lockOrderByTxnRef(txnRef)).thenReturn(Optional.of(pending));

        // 1. ResponseCode=00 nhưng thiếu TransactionStatus -> KHÔNG được chốt PAID
        Map<String, String> missingTxStatus = new TreeMap<>();
        missingTxStatus.put("vnp_Amount", "20000000");
        missingTxStatus.put("vnp_ResponseCode", "00");
        missingTxStatus.put("vnp_TmnCode", "TESTTMN1");
        missingTxStatus.put("vnp_TxnRef", txnRef);
        missingTxStatus.put("vnp_SecureHash", signTreeMap(missingTxStatus));

        CallbackOutcome outcome = orderService.handleVnPayCallback(missingTxStatus);
        assertEquals("FAILED", outcome.status());
        verify(walletRepository, never()).markOrderPaid(anyLong(), any(), any(), any(), any());

        // 2. Sai vnp_TmnCode dù ký bằng secret -> RspCode=97
        Map<String, String> wrongTmn = new TreeMap<>();
        wrongTmn.put("vnp_Amount", "20000000");
        wrongTmn.put("vnp_ResponseCode", "00");
        wrongTmn.put("vnp_TransactionStatus", "00");
        wrongTmn.put("vnp_TmnCode", "OTHERTMN");
        wrongTmn.put("vnp_TxnRef", txnRef);
        wrongTmn.put("vnp_SecureHash", signTreeMap(wrongTmn));

        CallbackOutcome badTmn = orderService.handleVnPayCallback(wrongTmn);
        assertEquals("97", badTmn.ipnResponse().rspCode());
    }

    @Test
    void lockFundsForPayoutEnforcesEarnedCapAndFinalizeRecordsSettleDirection() {
        // Teacher nạp 500k nhưng chỉ kiếm được 100k doanh thu -> không được rút 300k
        WalletRow mixedWallet = new WalletRow(20L, "USER", 61L, 600_000L, 0L, 500_000L, 100_000L, 0L, 0L);
        when(walletRepository.lockWalletById(20L)).thenReturn(mixedWallet);
        assertThrows(BusinessException.class, () ->
                walletService.lockFundsForPayout(20L, 300_000L, 1L, "Rút quá doanh thu")
        );

        // Finalize payout phải ghi direction = "SETTLE" (không debit lần 2)
        WalletRow lockedWallet = new WalletRow(20L, "USER", 61L, 500_000L, 100_000L, 500_000L, 100_000L, 0L, 0L);
        when(walletRepository.lockWalletById(20L)).thenReturn(lockedWallet);
        when(walletRepository.existsTransactionByIdempotencyKey("payout:complete:2")).thenReturn(false);

        walletService.finalizeLockedPayout(20L, 100_000L, 2L, "Giải ngân #2");
        verify(walletRepository).insertTransaction(
                eq(20L), eq("PAYOUT_COMPLETED"), eq("SETTLE"), eq(100_000L), eq(500_000L),
                eq("PAYOUT_REQUEST"), eq(2L), eq("payout:complete:2"), anyString()
        );
    }

    private String signTreeMap(Map<String, String> params) {
        StringBuilder hashData = new StringBuilder();
        boolean first = true;
        for (Map.Entry<String, String> e : params.entrySet()) {
            if (!first) hashData.append('&');
            hashData.append(e.getKey()).append('=').append(e.getValue());
            first = false;
        }
        return VnPayGatewayService.hmacSha512("SUPERSECRETKEY1234567890ABCDEFGH", hashData.toString());
    }

    private Map<String, String> signedCallback(String txnRef, long amountVnd, String responseCode) {
        Map<String, String> params = new TreeMap<>();
        params.put("vnp_Amount", String.valueOf(amountVnd * 100L));
        params.put("vnp_BankCode", "NCB");
        params.put("vnp_ResponseCode", responseCode);
        params.put("vnp_TmnCode", "TESTTMN1");
        params.put("vnp_TransactionNo", "14555001");
        params.put("vnp_TransactionStatus", responseCode);
        params.put("vnp_TxnRef", txnRef);

        StringBuilder hashData = new StringBuilder();
        boolean first = true;
        for (Map.Entry<String, String> e : params.entrySet()) {
            if (!first) hashData.append('&');
            hashData.append(e.getKey()).append('=').append(e.getValue());
            first = false;
        }
        String sig = VnPayGatewayService.hmacSha512("SUPERSECRETKEY1234567890ABCDEFGH", hashData.toString());
        params.put("vnp_SecureHash", sig);
        return params;
    }
}
