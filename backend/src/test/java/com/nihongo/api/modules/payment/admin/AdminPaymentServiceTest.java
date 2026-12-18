package com.nihongo.api.modules.payment.admin;

import com.nihongo.api.common.exception.BusinessException;
import com.nihongo.api.modules.payment.admin.AdminPaymentDtos.*;
import com.nihongo.api.modules.payment.gateway.VnPayConfig;
import com.nihongo.api.modules.payment.payout.PayoutDtos.PayoutRequestDto;
import com.nihongo.api.modules.payment.payout.PayoutRepository;
import com.nihongo.api.modules.payment.wallet.WalletRepository;
import com.nihongo.api.modules.payment.wallet.WalletRepository.WalletRow;
import com.nihongo.api.modules.payment.wallet.WalletService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class AdminPaymentServiceTest {

    @Mock private AdminPaymentRepository adminPaymentRepository;
    @Mock private PayoutRepository payoutRepository;
    @Mock private WalletRepository walletRepository;
    @Mock private WalletService walletService;

    private VnPayConfig vnPayConfig;
    private AdminPaymentService service;

    @BeforeEach
    void setUp() {
        vnPayConfig = new VnPayConfig();
        ReflectionTestUtils.setField(vnPayConfig, "sandboxSimulatorEnabled", true);
        ReflectionTestUtils.setField(vnPayConfig, "activeProfiles", "dev");

        service = new AdminPaymentService(
                adminPaymentRepository,
                payoutRepository,
                walletRepository,
                walletService,
                vnPayConfig,
                Optional.empty(),
                Optional.empty()
        );
    }

    private PayoutRequestDto pendingPayout(Long id, Long teacherId, long amount) {
        return new PayoutRequestDto(
                id, teacherId, "Sensei Minh", "teacher@test.local", amount,
                "NCB", "NCB", "9704198526191432198", "SENSEI MINH",
                "PENDING", "Rút đợt 1", null, null, null, null, OffsetDateTime.now(ZoneOffset.UTC)
        );
    }

    @Test
    void approvePayout_finalizesLockedFundsAndMarksApproved() {
        PayoutRequestDto pending = pendingPayout(5L, 61L, 200_000L);
        WalletRow teacherW = new WalletRow(11L, "USER", 61L, 225_000L, 200_000L, 0L, 425_000L, 0L, 0L);

        when(payoutRepository.lockPayoutById(5L)).thenReturn(Optional.of(pending));
        when(walletService.getOrCreateUserWallet(61L)).thenReturn(teacherW);
        when(payoutRepository.updatePayoutDecision(5L, "APPROVED", "FT261218001", "OK", 1L)).thenReturn(1);
        when(payoutRepository.findPayoutById(5L)).thenReturn(Optional.of(
                new PayoutRequestDto(
                        5L, 61L, "Sensei Minh", "teacher@test.local", 200_000L,
                        "NCB", "NCB", "9704198526191432198", "SENSEI MINH",
                        "APPROVED", "Rút đợt 1", "OK", "FT261218001", 1L, OffsetDateTime.now(ZoneOffset.UTC), OffsetDateTime.now(ZoneOffset.UTC)
                )
        ));

        PayoutRequestDto res = service.approvePayout(5L, 1L, new ApprovePayoutRequest("FT261218001", "OK"));
        assertEquals("APPROVED", res.status());
        verify(walletService).finalizeLockedPayout(eq(11L), eq(200_000L), eq(5L), contains("FT261218001"));
        verify(payoutRepository).updatePayoutDecision(5L, "APPROVED", "FT261218001", "OK", 1L);
    }

    @Test
    void rejectPayout_refundsLockedFundsAndRequiresReason() {
        assertThrows(BusinessException.class, () ->
                service.rejectPayout(5L, 1L, new RejectPayoutRequest("   "))
        );

        PayoutRequestDto pending = pendingPayout(5L, 61L, 200_000L);
        WalletRow teacherW = new WalletRow(11L, "USER", 61L, 225_000L, 200_000L, 0L, 425_000L, 0L, 0L);
        when(payoutRepository.lockPayoutById(5L)).thenReturn(Optional.of(pending));
        when(walletService.getOrCreateUserWallet(61L)).thenReturn(teacherW);
        when(payoutRepository.updatePayoutDecision(5L, "REJECTED", null, "Sai số tài khoản", 1L)).thenReturn(1);
        when(payoutRepository.findPayoutById(5L)).thenReturn(Optional.of(pending));

        service.rejectPayout(5L, 1L, new RejectPayoutRequest("Sai số tài khoản"));
        verify(walletService).refundLockedPayout(eq(11L), eq(200_000L), eq(5L), contains("Sai số tài khoản"));
        verify(payoutRepository).updatePayoutDecision(5L, "REJECTED", null, "Sai số tài khoản", 1L);
    }

    @Test
    void updateSettings_rejectsCommissionOver50Percent() {
        assertThrows(BusinessException.class, () ->
                service.updateSettings(1L, new UpdatePaymentSettingsRequest(
                        new BigDecimal("60.00"), 10_000L, 50_000_000L, 50_000L
                ))
        );
        verify(walletRepository, never()).upsertSetting(anyString(), anyString(), anyLong());
    }

    @Test
    void csvCell_neutralizesFormulaInjection() {
        assertEquals("\"'=SUM(A1:A2)\"", AdminPaymentService.csvCell("=SUM(A1:A2)"));
        assertEquals("\"'+123\"", AdminPaymentService.csvCell("+123"));
        assertEquals("\"' =SUM(A1:A2)\"", AdminPaymentService.csvCell("\n=SUM(A1:A2)"));
        assertEquals("\"'|cmd\"", AdminPaymentService.csvCell("|cmd"));
        assertEquals("\"Bình thường\"", AdminPaymentService.csvCell("Bình thường"));
    }

    @Test
    void sandboxCredit_isBlockedOnProdProfile() {
        ReflectionTestUtils.setField(vnPayConfig, "activeProfiles", "prod");
        assertThrows(BusinessException.class, () ->
                service.sandboxCredit(1L, new AdminSandboxCreditRequest("student@test.local", 100_000L, "Test"))
        );
        verify(walletService, never()).credit(anyLong(), anyLong(), anyString(), anyString(), any(), anyString(), anyString());
    }

    @Test
    void approvePayout_blocksAdminSelfApproval() {
        PayoutRequestDto ownPayout = pendingPayout(8L, 1L, 100_000L);
        when(payoutRepository.lockPayoutById(8L)).thenReturn(Optional.of(ownPayout));
        assertThrows(BusinessException.class, () ->
                service.approvePayout(8L, 1L, new ApprovePayoutRequest("SELF", "Self"))
        );
        verify(walletService, never()).finalizeLockedPayout(anyLong(), anyLong(), anyLong(), anyString());
    }
}
