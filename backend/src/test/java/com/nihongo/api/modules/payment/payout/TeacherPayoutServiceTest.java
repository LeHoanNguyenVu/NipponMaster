package com.nihongo.api.modules.payment.payout;

import com.nihongo.api.common.exception.BusinessException;
import com.nihongo.api.modules.payment.payout.PayoutDtos.*;
import com.nihongo.api.modules.payment.wallet.WalletRepository.WalletRow;
import com.nihongo.api.modules.payment.wallet.WalletService;
import com.nihongo.api.modules.teacher.course.CourseService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class TeacherPayoutServiceTest {

    @Mock private PayoutRepository payoutRepository;
    @Mock private WalletService walletService;
    @Mock private CourseService courseService;

    private TeacherPayoutService service;

    @BeforeEach
    void setUp() {
        service = new TeacherPayoutService(
                payoutRepository,
                walletService,
                courseService,
                Optional.empty(),
                Optional.empty()
        );
    }

    private BankAccountDto sampleBank(Long teacherId) {
        return new BankAccountDto(
                1L, teacherId, "NCB", "Ngân hàng TMCP Quốc Dân (NCB)",
                "9704198526191432198", "TRAN GIANG VIEN", "CN HCM", OffsetDateTime.now(ZoneOffset.UTC)
        );
    }

    @Test
    void requestPayout_requiresBankAccountConfigured() {
        when(payoutRepository.findBankAccountByTeacher(61L)).thenReturn(Optional.empty());

        BusinessException ex = assertThrows(BusinessException.class, () ->
                service.requestPayout(61L, new CreatePayoutRequest(200_000L, "Rút đợt 1"))
        );
        assertTrue(ex.getMessage().contains("tài khoản ngân hàng"));
        verify(walletService, never()).lockFundsForPayout(anyLong(), anyLong(), anyLong(), anyString());
    }

    @Test
    void requestPayout_rejectsBelowMinimumAmount() {
        when(payoutRepository.findBankAccountByTeacher(61L)).thenReturn(Optional.of(sampleBank(61L)));
        when(walletService.getMinPayoutVnd()).thenReturn(50_000L);

        BusinessException ex = assertThrows(BusinessException.class, () ->
                service.requestPayout(61L, new CreatePayoutRequest(20_000L, null))
        );
        assertTrue(ex.getMessage().contains("50.000đ"));
        verify(walletService, never()).lockFundsForPayout(anyLong(), anyLong(), anyLong(), anyString());
    }

    @Test
    void requestPayout_locksFundsAndReturnsPendingDto() {
        when(payoutRepository.findBankAccountByTeacher(61L)).thenReturn(Optional.of(sampleBank(61L)));
        when(walletService.getMinPayoutVnd()).thenReturn(50_000L);
        when(walletService.getOrCreateUserWallet(61L)).thenReturn(
                new WalletRow(11L, "USER", 61L, 425_000L, 0L, 0L, 425_000L, 0L, 0L)
        );
        when(payoutRepository.insertPayoutRequest(
                eq(61L), eq(200_000L), eq("NCB"), anyString(), eq("9704198526191432198"), eq("TRAN GIANG VIEN"), eq("Rút đợt 1")
        )).thenReturn(77L);
        when(payoutRepository.findPayoutById(77L)).thenReturn(Optional.of(
                new PayoutRequestDto(
                        77L, 61L, "Sensei Minh", "teacher@test.local", 200_000L,
                        "NCB", "Ngân hàng TMCP Quốc Dân (NCB)", "9704198526191432198", "TRAN GIANG VIEN",
                        "PENDING", "Rút đợt 1", null, null, null, null, OffsetDateTime.now(ZoneOffset.UTC)
                )
        ));

        PayoutRequestDto dto = service.requestPayout(61L, new CreatePayoutRequest(200_000L, "Rút đợt 1"));
        assertEquals("PENDING", dto.status());
        assertEquals(200_000L, dto.amountVnd());
        verify(walletService).lockFundsForPayout(eq(11L), eq(200_000L), eq(77L), contains("#77"));
    }

    @Test
    void upsertBankAccount_validatesAccountNumberFormat() {
        assertThrows(BusinessException.class, () ->
                service.upsertBankAccount(61L, new UpsertBankAccountRequest("NCB", "NCB", "123", "NGUYEN A", null))
        );
    }
}
