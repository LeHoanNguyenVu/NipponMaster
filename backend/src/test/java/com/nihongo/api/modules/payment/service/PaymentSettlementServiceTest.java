package com.nihongo.api.modules.payment.service;

import com.nihongo.api.common.exception.BusinessException;
import com.nihongo.api.modules.auth.entity.User;
import com.nihongo.api.modules.payment.gateway.PaymentOrderService;
import com.nihongo.api.modules.payment.wallet.WalletDtos.PaymentOrderDto;
import com.nihongo.api.modules.payment.wallet.WalletRepository;
import com.nihongo.api.modules.payment.wallet.WalletRepository.PaymentOrderRow;
import com.nihongo.api.modules.payment.wallet.WalletRepository.WalletRow;
import com.nihongo.api.modules.payment.wallet.WalletService;
import com.nihongo.api.modules.subscription.dto.SubscriptionResponse;
import com.nihongo.api.modules.subscription.entity.SubscriptionPlan;
import com.nihongo.api.modules.subscription.repository.SubscriptionPlanRepository;
import com.nihongo.api.modules.subscription.service.SubscriptionService;
import com.nihongo.api.modules.teacher.common.CourseNotificationHelper;
import com.nihongo.api.modules.teacher.course.CourseDtos.CheckoutCourseRequest;
import com.nihongo.api.modules.teacher.course.CourseDtos.CheckoutCourseResponse;
import com.nihongo.api.modules.teacher.course.CourseRepository;
import com.nihongo.api.modules.teacher.course.CourseRepository.CourseRow;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class PaymentSettlementServiceTest {

    @Mock private WalletRepository walletRepository;
    @Mock private WalletService walletService;
    @Mock private PaymentOrderService paymentOrderService;
    @Mock private CourseRepository courseRepository;
    @Mock private SubscriptionPlanRepository planRepository;
    @Mock private SubscriptionService subscriptionService;
    @Mock private CourseNotificationHelper notificationHelper;

    private PaymentSettlementService settlementService;

    @BeforeEach
    void setUp() {
        settlementService = new PaymentSettlementService(
                walletRepository,
                walletService,
                paymentOrderService,
                courseRepository,
                planRepository,
                subscriptionService,
                notificationHelper,
                Optional.empty()
        );
    }

    private CourseRow paidCourse(Long id, Long teacherId, long priceVnd) {
        return new CourseRow(
                id, "Lớp N3 Thực Chiến", "Mô tả", "N3-01", "HK1-2026", "N3",
                "emerald", "PUBLIC", "PUBLISHED", "CODE-123", null,
                teacherId, "Sensei Minh", "teacher@test.local", null,
                1, 50, false, false, 1, 5, priceVnd, OffsetDateTime.now(ZoneOffset.UTC)
        );
    }

    private SubscriptionPlan jlptPlan(Long id, String name, User.JlptLevel level, long priceVnd) {
        SubscriptionPlan plan = SubscriptionPlan.builder()
                .name(name)
                .planType(SubscriptionPlan.PlanType.SINGLE_LEVEL)
                .jlptLevel(level)
                .price(priceVnd)
                .currency("VND")
                .durationDays(365)
                .isActive(true)
                .build();
        plan.setId(id);
        return plan;
    }

    @Test
    void checkoutCourseWithWallet_splits85TeacherAnd15PlatformAtomically() {
        CourseRow course = paidCourse(5L, 61L, 500_000L);
        WalletRow studentW = new WalletRow(10L, "USER", 62L, 1_000_000L, 0L, 1_000_000L, 0L, 0L, 0L);
        WalletRow teacherW = new WalletRow(11L, "USER", 61L, 0L, 0L, 0L, 0L, 0L, 0L);
        WalletRow platformW = new WalletRow(1L, "PLATFORM", null, 0L, 0L, 0L, 0L, 0L, 0L);

        when(courseRepository.findCourseById(5L, 62L)).thenReturn(Optional.of(course));
        when(walletService.getOrCreateUserWallet(62L)).thenReturn(studentW);
        when(walletService.getOrCreateUserWallet(61L)).thenReturn(teacherW);
        when(walletService.getOrCreatePlatformWallet()).thenReturn(platformW);
        when(walletService.getCommissionRate()).thenReturn(new BigDecimal("15.00"));
        when(courseRepository.insertCoursePayment(5L, 61L, 62L, 500_000L, 15.0, 75_000L, 425_000L, "WALLET"))
                .thenReturn(99L);
        when(walletService.credit(eq(11L), eq(425_000L), eq("TEACHER_EARNING"), anyString(), eq(99L), anyString(), anyString()))
                .thenReturn(true);
        when(walletService.credit(eq(1L), eq(75_000L), eq("PLATFORM_COMMISSION"), anyString(), eq(99L), anyString(), anyString()))
                .thenReturn(true);

        CheckoutCourseResponse res = settlementService.checkoutCourse(
                5L, 62L, false, new CheckoutCourseRequest(null, "WALLET"), "127.0.0.1"
        );

        assertEquals("WALLET", res.mode());
        verify(walletService).debit(eq(10L), eq(500_000L), eq("COURSE_PURCHASE"), eq("COURSE"), eq(5L), anyString(), anyString());
        verify(walletService).credit(eq(11L), eq(425_000L), eq("TEACHER_EARNING"), eq("COURSE_PAYMENT"), eq(99L), eq("course:teacher:99"), anyString());
        verify(walletService).credit(eq(1L), eq(75_000L), eq("PLATFORM_COMMISSION"), eq("COURSE_PAYMENT"), eq(99L), eq("course:platform:99"), anyString());
        verify(courseRepository).upsertEnrollment(5L, 62L);
        verify(notificationHelper).notifyStudent(eq(61L), eq(62L), anyString(), eq("COURSE"), eq(5L), anyString());
    }

    @Test
    void checkoutCourseWithCustom20PercentCommission_splits80And20() {
        CourseRow course = paidCourse(6L, 61L, 1_000_000L);
        WalletRow studentW = new WalletRow(10L, "USER", 62L, 2_000_000L, 0L, 2_000_000L, 0L, 0L, 0L);
        WalletRow teacherW = new WalletRow(11L, "USER", 61L, 0L, 0L, 0L, 0L, 0L, 0L);
        WalletRow platformW = new WalletRow(1L, "PLATFORM", null, 0L, 0L, 0L, 0L, 0L, 0L);

        when(courseRepository.findCourseById(6L, 62L)).thenReturn(Optional.of(course));
        when(walletService.getOrCreateUserWallet(62L)).thenReturn(studentW);
        when(walletService.getOrCreateUserWallet(61L)).thenReturn(teacherW);
        when(walletService.getOrCreatePlatformWallet()).thenReturn(platformW);
        when(walletService.getCommissionRate()).thenReturn(new BigDecimal("20.00"));
        when(courseRepository.insertCoursePayment(6L, 61L, 62L, 1_000_000L, 20.0, 200_000L, 800_000L, "WALLET"))
                .thenReturn(100L);

        settlementService.checkoutCourse(6L, 62L, false, new CheckoutCourseRequest(null, "WALLET"), "127.0.0.1");

        verify(walletService).credit(eq(11L), eq(800_000L), eq("TEACHER_EARNING"), eq("COURSE_PAYMENT"), eq(100L), anyString(), anyString());
        verify(walletService).credit(eq(1L), eq(200_000L), eq("PLATFORM_COMMISSION"), eq("COURSE_PAYMENT"), eq(100L), anyString(), anyString());
    }

    @Test
    void checkoutCourseWithInsufficientBalance_abortsWithoutEnrollingOrSplitting() {
        CourseRow course = paidCourse(5L, 61L, 500_000L);
        WalletRow studentW = new WalletRow(10L, "USER", 62L, 100_000L, 0L, 100_000L, 0L, 0L, 0L);
        WalletRow teacherW = new WalletRow(11L, "USER", 61L, 0L, 0L, 0L, 0L, 0L, 0L);
        WalletRow platformW = new WalletRow(1L, "PLATFORM", null, 0L, 0L, 0L, 0L, 0L, 0L);

        when(courseRepository.findCourseById(5L, 62L)).thenReturn(Optional.of(course));
        when(walletService.getOrCreateUserWallet(62L)).thenReturn(studentW);
        when(walletService.getOrCreateUserWallet(61L)).thenReturn(teacherW);
        when(walletService.getOrCreatePlatformWallet()).thenReturn(platformW);
        when(walletService.getCommissionRate()).thenReturn(new BigDecimal("15.00"));
        doThrow(new BusinessException("Số dư ví không đủ")).when(walletService)
                .debit(eq(10L), eq(500_000L), anyString(), anyString(), anyLong(), anyString(), anyString());

        assertThrows(BusinessException.class, () ->
                settlementService.checkoutCourse(5L, 62L, false, new CheckoutCourseRequest(null, "WALLET"), "127.0.0.1")
        );

        verify(courseRepository, never()).upsertEnrollment(anyLong(), anyLong());
        verify(walletService, never()).credit(anyLong(), anyLong(), anyString(), anyString(), any(), anyString(), anyString());
    }

    @Test
    void checkoutSystemJlptPlanWithWallet_credits100PercentToPlatformAndZeroToTeacher() {
        SubscriptionPlan plan = jlptPlan(3L, "Gói JLPT N3", User.JlptLevel.N3, 399_000L);
        WalletRow studentW = new WalletRow(10L, "USER", 62L, 500_000L, 0L, 500_000L, 0L, 0L, 0L);
        WalletRow platformW = new WalletRow(1L, "PLATFORM", null, 0L, 0L, 0L, 0L, 0L, 0L);
        SubscriptionResponse subResp = SubscriptionResponse.builder().id(77L).planName("Gói JLPT N3").build();

        when(planRepository.findById(3L)).thenReturn(Optional.of(plan));
        when(walletService.getOrCreateUserWallet(62L)).thenReturn(studentW);
        when(walletService.getOrCreatePlatformWallet()).thenReturn(platformW);
        when(subscriptionService.createSubscription(eq(62L), eq(3L), eq("WALLET"), anyString(), eq(399_000L))).thenReturn(subResp);

        Map<String, Object> result = settlementService.checkoutSubscription(62L, 3L, "WALLET", "127.0.0.1");

        assertEquals("WALLET", result.get("mode"));
        assertEquals(399_000L, result.get("platformShareVnd"));
        assertEquals(0L, result.get("teacherShareVnd"));
        verify(walletService).debit(eq(10L), eq(399_000L), eq("SUBSCRIPTION_PURCHASE"), eq("SUBSCRIPTION_PLAN"), eq(3L), anyString(), anyString());
        verify(walletService).credit(eq(1L), eq(399_000L), eq("SUBSCRIPTION_REVENUE"), eq("SUBSCRIPTION"), eq(77L), anyString(), anyString());
        verify(walletService, never()).credit(anyLong(), anyLong(), eq("TEACHER_EARNING"), anyString(), any(), anyString(), anyString());
    }

    @Test
    void directVnPayCourseCallback_settlesWithoutDebitingStudentWallet() {
        CourseRow course = paidCourse(5L, 61L, 500_000L);
        WalletRow teacherW = new WalletRow(11L, "USER", 61L, 0L, 0L, 0L, 0L, 0L, 0L);
        WalletRow platformW = new WalletRow(1L, "PLATFORM", null, 0L, 0L, 0L, 0L, 0L, 0L);
        OffsetDateTime now = OffsetDateTime.now(ZoneOffset.UTC);
        PaymentOrderRow order = new PaymentOrderRow(
                25L, "NM261218DIR001", 62L, PaymentOrderService.ORDER_COURSE_DIRECT, 5L, 500_000L,
                PaymentOrderService.GATEWAY_VNPAY, "PAID", null, "1455", "NCB", "00", now, now.plusMinutes(15), now
        );

        when(courseRepository.findCourseById(5L, 62L)).thenReturn(Optional.of(course));
        when(walletService.getOrCreateUserWallet(61L)).thenReturn(teacherW);
        when(walletService.getOrCreatePlatformWallet()).thenReturn(platformW);
        when(walletService.getCommissionRate()).thenReturn(new BigDecimal("15.00"));
        when(courseRepository.insertCoursePayment(5L, 61L, 62L, 500_000L, 15.0, 75_000L, 425_000L, "VNPAY_SANDBOX"))
                .thenReturn(105L);

        assertTrue(settlementService.supports(PaymentOrderService.ORDER_COURSE_DIRECT));
        settlementService.settlePaidOrder(order);

        // Thanh toán trực tiếp qua VNPay KHÔNG trừ ví Student, vẫn tự động chia 85% Teacher / 15% Platform
        verify(walletService, never()).debit(anyLong(), anyLong(), anyString(), anyString(), any(), anyString(), anyString());
        verify(walletService).credit(eq(11L), eq(425_000L), eq("TEACHER_EARNING"), eq("COURSE_PAYMENT"), eq(105L), eq("course:teacher:105"), anyString());
        verify(walletService).credit(eq(1L), eq(75_000L), eq("PLATFORM_COMMISSION"), eq("COURSE_PAYMENT"), eq(105L), eq("course:platform:105"), anyString());
        verify(courseRepository).upsertEnrollment(5L, 62L);
    }

    @Test
    void checkoutCourseWithVnPayReturnsRedirectUrl() {
        CourseRow course = paidCourse(5L, 61L, 500_000L);
        OffsetDateTime now = OffsetDateTime.now(ZoneOffset.UTC);
        when(courseRepository.findCourseById(5L, 62L)).thenReturn(Optional.of(course));
        when(paymentOrderService.createGatewayOrder(
                eq(62L), eq(PaymentOrderService.ORDER_COURSE_DIRECT), eq(5L), eq(500_000L),
                eq("VNPAY_SANDBOX"), anyString(), isNull(), eq("127.0.0.1")
        )).thenReturn(new PaymentOrderDto(
                25L, "NM261218DIR001", "COURSE_DIRECT", 5L, 500_000L, "VNPAY_SANDBOX",
                "PENDING", null, null, null, null, now.plusMinutes(15), now,
                "https://sandbox.vnpayment.vn/paymentv2/vpcpay.html?vnp_TxnRef=NM261218DIR001"
        ));

        CheckoutCourseResponse res = settlementService.checkoutCourse(
                5L, 62L, false, new CheckoutCourseRequest(null, "VNPAY_SANDBOX"), "127.0.0.1"
        );

        assertEquals("REDIRECT", res.mode());
        assertEquals("NM261218DIR001", res.txnRef());
        assertTrue(res.paymentUrl().contains("sandbox.vnpayment.vn"));
    }

    @Test
    void directCourseCallbackWhenClassroomFull_refundsToStudentWalletWithoutRollingBack() {
        CourseRow fullCourse = new CourseRow(
                5L, "Lớp N3 Thực Chiến", "Mô tả", "N3-01", "HK1-2026", "N3",
                "emerald", "PUBLIC", "PUBLISHED", "CODE-123", null,
                61L, "Sensei Minh", "teacher@test.local", null,
                50, 50, false, false, 1, 5, 500_000L, OffsetDateTime.now(ZoneOffset.UTC)
        );
        WalletRow studentW = new WalletRow(10L, "USER", 62L, 0L, 0L, 0L, 0L, 0L, 0L);
        OffsetDateTime now = OffsetDateTime.now(ZoneOffset.UTC);
        PaymentOrderRow order = new PaymentOrderRow(
                30L, "NM261218FULL01", 62L, PaymentOrderService.ORDER_COURSE_DIRECT, 5L, 500_000L,
                PaymentOrderService.GATEWAY_VNPAY, "PAID", null, "1456", "NCB", "00", now, now.plusMinutes(15), now
        );

        when(courseRepository.findCourseById(5L, 62L)).thenReturn(Optional.of(fullCourse));
        when(walletService.getOrCreateUserWallet(62L)).thenReturn(studentW);
        when(walletService.credit(eq(10L), eq(500_000L), eq("TOP_UP"), eq("PAYMENT_ORDER"), eq(30L), eq("order:fallback-refund:NM261218FULL01"), anyString()))
                .thenReturn(true);

        assertDoesNotThrow(() -> settlementService.settlePaidOrder(order));
        verify(walletService).credit(eq(10L), eq(500_000L), eq("TOP_UP"), eq("PAYMENT_ORDER"), eq(30L), eq("order:fallback-refund:NM261218FULL01"), contains("sĩ số"));
        verify(courseRepository, never()).upsertEnrollment(anyLong(), anyLong());
    }

    @Test
    void directSubscriptionCallbackWhenAlreadyOwned_refundsToStudentWalletWithoutThrowing() {
        SubscriptionPlan plan = jlptPlan(3L, "Gói JLPT N3", User.JlptLevel.N3, 399_000L);
        WalletRow studentW = new WalletRow(10L, "USER", 62L, 0L, 0L, 0L, 0L, 0L, 0L);
        OffsetDateTime now = OffsetDateTime.now(ZoneOffset.UTC);
        PaymentOrderRow order = new PaymentOrderRow(
                31L, "NM261218SUBDUP", 62L, PaymentOrderService.ORDER_SUBSCRIPTION_DIRECT, 3L, 399_000L,
                PaymentOrderService.GATEWAY_VNPAY, "PAID", null, "1457", "NCB", "00", now, now.plusMinutes(15), now
        );

        when(planRepository.findById(3L)).thenReturn(Optional.of(plan));
        doThrow(new BusinessException("Bạn đã sở hữu gói N3 rồi!")).when(subscriptionService).assertCanPurchasePlan(62L, plan);
        when(walletService.getOrCreateUserWallet(62L)).thenReturn(studentW);

        assertDoesNotThrow(() -> settlementService.settlePaidOrder(order));
        verify(walletService).credit(eq(10L), eq(399_000L), eq("TOP_UP"), eq("PAYMENT_ORDER"), eq(31L), eq("order:fallback-refund:NM261218SUBDUP"), contains("đã sở hữu"));
    }
}
