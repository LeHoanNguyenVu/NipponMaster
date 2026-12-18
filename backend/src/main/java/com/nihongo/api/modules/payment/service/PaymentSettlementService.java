package com.nihongo.api.modules.payment.service;

import com.nihongo.api.common.exception.BusinessException;
import com.nihongo.api.common.exception.ResourceNotFoundException;
import com.nihongo.api.modules.payment.gateway.PaymentOrderService;
import com.nihongo.api.modules.payment.gateway.PaymentOrderService.DirectOrderSettlementHandler;
import com.nihongo.api.modules.payment.wallet.WalletDtos.PaymentOrderDto;
import com.nihongo.api.modules.payment.wallet.WalletRepository;
import com.nihongo.api.modules.payment.wallet.WalletRepository.PaymentOrderRow;
import com.nihongo.api.modules.payment.wallet.WalletRepository.WalletRow;
import com.nihongo.api.modules.payment.wallet.WalletService;
import com.nihongo.api.modules.social.common.SocialEventBroadcaster;
import com.nihongo.api.modules.subscription.dto.SubscriptionResponse;
import com.nihongo.api.modules.subscription.entity.SubscriptionPlan;
import com.nihongo.api.modules.subscription.repository.SubscriptionPlanRepository;
import com.nihongo.api.modules.subscription.service.SubscriptionService;
import com.nihongo.api.modules.teacher.common.CourseNotificationHelper;
import com.nihongo.api.modules.teacher.course.CourseDtos.CheckoutCourseRequest;
import com.nihongo.api.modules.teacher.course.CourseDtos.CheckoutCourseResponse;
import com.nihongo.api.modules.teacher.course.CourseDtos.CourseCardDto;
import com.nihongo.api.modules.teacher.course.CourseDtos.CoursePaymentDto;
import com.nihongo.api.modules.teacher.course.CourseRepository;
import com.nihongo.api.modules.teacher.course.CourseRepository.CourseRow;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.*;

/**
 * Động cơ Thanh toán hợp nhất & Tự động chia doanh thu (Atomic Auto-Split Engine):
 * - Mua Khóa học của Teacher: tự động chia (100 - commissionRate)% vào Ví Teacher + commissionRate% vào Ví Hệ thống (Admin).
 * - Mua Gói Level JLPT có sẵn của Hệ thống: 100% vào Ví Hệ thống (Admin), KHÔNG chia % cho Teacher.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class PaymentSettlementService implements DirectOrderSettlementHandler {

    public static final String METHOD_WALLET = "WALLET";

    private final WalletRepository walletRepository;
    private final WalletService walletService;
    private final PaymentOrderService paymentOrderService;
    private final CourseRepository courseRepository;
    private final SubscriptionPlanRepository planRepository;
    private final SubscriptionService subscriptionService;
    private final CourseNotificationHelper notificationHelper;
    private final Optional<SocialEventBroadcaster> eventBroadcaster;

    // --- 1. Mua Khóa học của Teacher (Auto-Split 85% Teacher / 15% Admin) ---

    @Transactional
    public CheckoutCourseResponse checkoutCourse(
            Long classroomId,
            Long studentId,
            boolean isAdmin,
            CheckoutCourseRequest req,
            String clientIp
    ) {
        courseRepository.lockClassroom(classroomId);
        CourseRow course = courseRepository.findCourseById(classroomId, studentId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy khóa học"));

        validateCoursePurchasable(course, studentId, req != null ? req.joinCode() : null);

        if (course.enrolled()) {
            CoursePaymentDto existingPay = courseRepository.findPayment(classroomId, studentId).orElse(null);
            return new CheckoutCourseResponse(
                    "ALREADY_ENROLLED",
                    "Bạn đã đăng ký khóa học này trước đó.",
                    toCardDto(course, studentId, isAdmin),
                    existingPay
            );
        }

        // Chống trừ tiền lặp nếu học viên đã từng thanh toán khóa học này trước khi rời lớp/bị xóa
        Optional<CoursePaymentDto> priorPayment = courseRepository.findPayment(classroomId, studentId);
        if (priorPayment.isPresent() && "PAID".equalsIgnoreCase(priorPayment.get().status())) {
            throw new BusinessException("Bạn đã từng thanh toán khóa học này trước đó. Vui lòng liên hệ giảng viên để được khôi phục quyền tham gia.");
        }

        long amountVnd = Math.max(0L, course.priceVnd());
        if (amountVnd == 0L) {
            courseRepository.upsertEnrollment(classroomId, studentId);
            CourseRow updated = courseRepository.findCourseById(classroomId, studentId).orElse(course);
            return new CheckoutCourseResponse(
                    "FREE",
                    "Đăng ký khóa học miễn phí thành công!",
                    toCardDto(updated, studentId, isAdmin),
                    null
            );
        }

        String method = normalizePaymentMethod(req != null ? req.paymentMethod() : null);
        if (isDirectGateway(method)) {
            PaymentOrderDto order = paymentOrderService.createGatewayOrder(
                    studentId,
                    PaymentOrderService.ORDER_COURSE_DIRECT,
                    classroomId,
                    amountVnd,
                    method,
                    "Thanh toan khoa hoc " + course.name(),
                    null,
                    clientIp
            );
            return new CheckoutCourseResponse(
                    "REDIRECT",
                    "Đang chuyển tới cổng thanh toán Sandbox để hoàn tất học phí.",
                    toCardDto(course, studentId, isAdmin),
                    null,
                    order.paymentUrl(),
                    order.txnRef()
            );
        }

        // Thanh toán bằng Số dư Ví (atomic debit + auto-split + enroll)
        CoursePaymentDto paymentDto = executeCourseSettlement(
                course, studentId, amountVnd, METHOD_WALLET, true, "wallet:course:" + classroomId + ":" + studentId
        );
        CourseRow updated = courseRepository.findCourseById(classroomId, studentId).orElse(course);
        return new CheckoutCourseResponse(
                METHOD_WALLET,
                "Thanh toán bằng Ví thành công! Bạn đã được mở quyền truy cập khóa học.",
                toCardDto(updated, studentId, isAdmin),
                paymentDto
        );
    }

    // --- 2. Mua Gói Level JLPT có sẵn của Hệ thống (100% Admin, KHÔNG chia %) ---

    @Transactional
    public Map<String, Object> checkoutSubscription(
            Long userId,
            Long planId,
            String requestedMethod,
            String clientIp
    ) {
        SubscriptionPlan plan = planRepository.findById(planId)
                .orElseThrow(() -> new ResourceNotFoundException("Gói học", planId));

        subscriptionService.assertCanPurchasePlan(userId, plan);

        long priceVnd = Math.max(0L, plan.getPrice() != null ? plan.getPrice() : 0L);
        String method = normalizePaymentMethod(requestedMethod);

        if (priceVnd > 0L && isDirectGateway(method)) {
            PaymentOrderDto order = paymentOrderService.createGatewayOrder(
                    userId,
                    PaymentOrderService.ORDER_SUBSCRIPTION_DIRECT,
                    planId,
                    priceVnd,
                    method,
                    "Mua goi JLPT " + plan.getName(),
                    null,
                    clientIp
            );
            Map<String, Object> resp = new LinkedHashMap<>();
            resp.put("mode", "REDIRECT");
            resp.put("message", "Đang chuyển tới cổng thanh toán Sandbox.");
            resp.put("paymentUrl", order.paymentUrl());
            resp.put("txnRef", order.txnRef());
            resp.put("order", order);
            return resp;
        }

        // Thanh toán bằng Ví (hoặc gói 0đ): trừ ví Student -> 100% chảy thẳng vào Ví Hệ thống (Admin)
        String refCode = "WALLET-SUB-" + userId + "-" + planId + "-" + System.currentTimeMillis();
        SubscriptionResponse subscription = executeSubscriptionSettlement(
                userId, plan, priceVnd, METHOD_WALLET, true, refCode, null
        );

        Map<String, Object> resp = new LinkedHashMap<>();
        resp.put("mode", METHOD_WALLET);
        resp.put("message", "Thanh toán gói " + plan.getName() + " bằng Ví thành công!");
        resp.put("subscription", subscription);
        resp.put("amountVnd", priceVnd);
        resp.put("platformShareVnd", priceVnd);
        resp.put("teacherShareVnd", 0L);
        return resp;
    }

    // --- 3. Callback Settlement Hook cho đơn thanh toán trực tiếp qua VNPay Sandbox / Dev Simulator ---

    @Override
    public boolean supports(String orderType) {
        return PaymentOrderService.ORDER_COURSE_DIRECT.equals(orderType)
                || PaymentOrderService.ORDER_SUBSCRIPTION_DIRECT.equals(orderType);
    }

    @Override
    @Transactional
    public void settlePaidOrder(PaymentOrderRow order) {
        if (PaymentOrderService.ORDER_COURSE_DIRECT.equals(order.orderType())) {
            Long classroomId = order.targetId();
            if (classroomId == null) {
                log.error("COURSE_DIRECT order {} thiếu targetId -> hoàn về Ví", order.txnRef());
                refundDirectOrderToWallet(order, "Thiếu thông tin khóa học");
                return;
            }
            courseRepository.lockClassroom(classroomId);
            Optional<CourseRow> courseOpt = courseRepository.findCourseById(classroomId, order.userId());
            if (courseOpt.isEmpty()) {
                refundDirectOrderToWallet(order, "Khóa học không còn tồn tại");
                return;
            }
            CourseRow course = courseOpt.get();
            Optional<CoursePaymentDto> existingPay = courseRepository.findPayment(classroomId, order.userId());
            if (course.teacherId().equals(order.userId())) {
                refundDirectOrderToWallet(order, "Bạn là giảng viên của khóa học này");
                return;
            }
            if (course.enrolled() || (existingPay.isPresent() && "PAID".equalsIgnoreCase(existingPay.get().status()))) {
                refundDirectOrderToWallet(order, "Bạn đã thanh toán khóa học [" + course.name() + "] trước đó");
                return;
            }
            if (!"PUBLISHED".equalsIgnoreCase(course.status()) || "CLOSED".equalsIgnoreCase(course.enrollmentMode())) {
                refundDirectOrderToWallet(order, "Khóa học [" + course.name() + "] đã đóng đăng ký");
                return;
            }
            if (course.studentCount() >= course.maxStudents()) {
                refundDirectOrderToWallet(order, "Khóa học [" + course.name() + "] đã đủ sĩ số tối đa");
                return;
            }
            executeCourseSettlement(
                    course, order.userId(), order.amountVnd(), order.gateway(), false, "order:" + order.txnRef()
            );
            return;
        }

        if (PaymentOrderService.ORDER_SUBSCRIPTION_DIRECT.equals(order.orderType())) {
            Long planId = order.targetId();
            if (planId == null) {
                log.error("SUBSCRIPTION_DIRECT order {} thiếu targetId -> hoàn về Ví", order.txnRef());
                refundDirectOrderToWallet(order, "Thiếu thông tin gói JLPT");
                return;
            }
            Optional<SubscriptionPlan> planOpt = planRepository.findById(planId);
            if (planOpt.isEmpty()) {
                refundDirectOrderToWallet(order, "Gói học JLPT không còn tồn tại");
                return;
            }
            SubscriptionPlan plan = planOpt.get();
            try {
                subscriptionService.assertCanPurchasePlan(order.userId(), plan);
            } catch (BusinessException ex) {
                // Đã sở hữu gói hoặc gói đã đóng trong lúc đang thanh toán VNPay -> hoàn 100% tiền về Ví Student, KHÔNG rollback PAID
                refundDirectOrderToWallet(order, ex.getMessage());
                return;
            }
            executeSubscriptionSettlement(
                    order.userId(), plan, order.amountVnd(), order.gateway(), false, order.txnRef(), order.id()
            );
        }
    }

    /**
     * Hoàn tiền an toàn vào Ví cá nhân nếu đơn VNPay trực tiếp không thể chốt đích (hết chỗ, đã sở hữu, lớp đóng)
     * để tiền đã thu từ cổng thanh toán không bao giờ bị thất thoát hoặc rollback callback.
     */
    private void refundDirectOrderToWallet(PaymentOrderRow order, String reason) {
        WalletRow studentWallet = walletService.getOrCreateUserWallet(order.userId());
        boolean credited = walletService.credit(
                studentWallet.id(),
                order.amountVnd(),
                "TOP_UP",
                "PAYMENT_ORDER",
                order.id(),
                "order:fallback-refund:" + order.txnRef(),
                "Hoàn tiền đơn " + order.txnRef() + " về Ví (" + reason + ")"
        );
        if (credited) {
            runAfterCommit(() -> eventBroadcaster.ifPresent(b -> b.sendToUser(order.userId(), "WALLET_UPDATED", Map.of(
                    "type", "TOP_UP",
                    "txnRef", order.txnRef(),
                    "amountVnd", order.amountVnd(),
                    "reason", reason
            ))));
        }
    }

    // --- Internal Atomic Settlement Helpers ---

    private CoursePaymentDto executeCourseSettlement(
            CourseRow course,
            Long studentId,
            long amountVnd,
            String paymentMethod,
            boolean debitStudentWallet,
            String settlementRef
    ) {
        WalletRow studentWallet = debitStudentWallet ? walletService.getOrCreateUserWallet(studentId) : null;
        WalletRow teacherWallet = walletService.getOrCreateUserWallet(course.teacherId());
        WalletRow platformWallet = walletService.getOrCreatePlatformWallet();

        // Khóa toàn bộ ví liên quan theo thứ tự id tăng dần để tránh deadlock
        List<Long> lockIds = new ArrayList<>();
        if (studentWallet != null) lockIds.add(studentWallet.id());
        lockIds.add(teacherWallet.id());
        lockIds.add(platformWallet.id());
        walletRepository.lockWalletsOrdered(lockIds);

        BigDecimal commissionRate = walletService.getCommissionRate();
        long platformFeeVnd = computePlatformFee(amountVnd, commissionRate);
        long teacherNetVnd = amountVnd - platformFeeVnd;

        if (debitStudentWallet && studentWallet != null) {
            walletService.debit(
                    studentWallet.id(),
                    amountVnd,
                    "COURSE_PURCHASE",
                    "COURSE",
                    course.id(),
                    settlementRef + ":debit",
                    "Thanh toán khóa học [" + course.name() + "]"
            );
        }

        Long paymentId = courseRepository.insertCoursePayment(
                course.id(),
                course.teacherId(),
                studentId,
                amountVnd,
                commissionRate.doubleValue(),
                platformFeeVnd,
                teacherNetVnd,
                paymentMethod
        );
        courseRepository.upsertEnrollment(course.id(), studentId);

        boolean teacherCredited = false;
        if (teacherNetVnd > 0L) {
            teacherCredited = walletService.credit(
                    teacherWallet.id(),
                    teacherNetVnd,
                    "TEACHER_EARNING",
                    "COURSE_PAYMENT",
                    paymentId,
                    "course:teacher:" + paymentId,
                    "Doanh thu học viên mua lớp [" + course.name() + "] (sau " + commissionRate.stripTrailingZeros().toPlainString() + "% phí hệ thống)"
            );
        }

        boolean platformCredited = false;
        if (platformFeeVnd > 0L) {
            platformCredited = walletService.credit(
                    platformWallet.id(),
                    platformFeeVnd,
                    "PLATFORM_COMMISSION",
                    "COURSE_PAYMENT",
                    paymentId,
                    "course:platform:" + paymentId,
                    "Hoa hồng " + commissionRate.stripTrailingZeros().toPlainString() + "% khóa học [" + course.name() + "]"
            );
        }

        // Gửi thông báo & SSE sau khi transaction commit thành công (chỉ khi thực sự mới ghi sổ)
        if (teacherCredited || platformCredited) {
            runAfterCommit(() -> {
                notificationHelper.notifyStudent(
                        course.teacherId(),
                        studentId,
                        CourseNotificationHelper.TYPE_NEW_ENROLLMENT,
                        "COURSE",
                        course.id(),
                        "[" + course.name() + "] Học viên mới đăng ký — +" + formatVnd(teacherNetVnd) + " đã tự động cộng vào Ví của bạn!"
                );
                eventBroadcaster.ifPresent(b -> {
                    b.sendToUser(course.teacherId(), "WALLET_UPDATED", Map.of(
                            "type", "TEACHER_EARNING",
                            "amountVnd", teacherNetVnd,
                            "classroomId", course.id()
                    ));
                    b.sendToUser(studentId, "WALLET_UPDATED", Map.of(
                            "type", "COURSE_PURCHASE",
                            "amountVnd", amountVnd,
                            "classroomId", course.id()
                    ));
                });
            });
        }

        return courseRepository.findPayment(course.id(), studentId).orElse(null);
    }

    private SubscriptionResponse executeSubscriptionSettlement(
            Long userId,
            SubscriptionPlan plan,
            long amountVnd,
            String paymentMethod,
            boolean debitStudentWallet,
            String paymentRef,
            Long orderId
    ) {
        WalletRow studentWallet = debitStudentWallet ? walletService.getOrCreateUserWallet(userId) : null;
        WalletRow platformWallet = walletService.getOrCreatePlatformWallet();

        List<Long> lockIds = new ArrayList<>();
        if (studentWallet != null) lockIds.add(studentWallet.id());
        lockIds.add(platformWallet.id());
        walletRepository.lockWalletsOrdered(lockIds);

        if (debitStudentWallet && studentWallet != null && amountVnd > 0L) {
            walletService.debit(
                    studentWallet.id(),
                    amountVnd,
                    "SUBSCRIPTION_PURCHASE",
                    "SUBSCRIPTION_PLAN",
                    plan.getId(),
                    "sub:debit:" + paymentRef,
                    "Mua gói JLPT hệ thống [" + plan.getName() + "]"
            );
        }

        SubscriptionResponse sub = subscriptionService.createSubscription(
                userId, plan.getId(), paymentMethod, paymentRef, amountVnd
        );

        // 100% doanh thu gói JLPT hệ thống chảy vào Ví Hệ thống (Admin), KHÔNG chia % cho Teacher
        if (amountVnd > 0L) {
            walletService.credit(
                    platformWallet.id(),
                    amountVnd,
                    "SUBSCRIPTION_REVENUE",
                    orderId != null ? "PAYMENT_ORDER" : "SUBSCRIPTION",
                    orderId != null ? orderId : sub.getId(),
                    "sub:platform:" + paymentRef,
                    "Doanh thu 100% gói JLPT hệ thống [" + plan.getName() + "]"
            );
        }

        runAfterCommit(() -> eventBroadcaster.ifPresent(b -> b.sendToUser(userId, "WALLET_UPDATED", Map.of(
                "type", "SUBSCRIPTION_PURCHASE",
                "amountVnd", amountVnd,
                "planId", plan.getId()
        ))));

        return sub;
    }

    static long computePlatformFee(long amountVnd, BigDecimal commissionRatePercent) {
        if (amountVnd <= 0L || commissionRatePercent == null || commissionRatePercent.compareTo(BigDecimal.ZERO) <= 0) {
            return 0L;
        }
        BigDecimal clamped = commissionRatePercent.min(BigDecimal.valueOf(100));
        return BigDecimal.valueOf(amountVnd)
                .multiply(clamped)
                .divide(BigDecimal.valueOf(100), 0, RoundingMode.HALF_UP)
                .longValue();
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

    private static void validateCoursePurchasable(CourseRow course, Long studentId, String joinCode) {
        if (course.teacherId().equals(studentId)) {
            throw new BusinessException("Bạn đang là giảng viên phụ trách khóa học này");
        }
        if (!"PUBLISHED".equalsIgnoreCase(course.status()) || "CLOSED".equalsIgnoreCase(course.enrollmentMode())) {
            throw new BusinessException("Khóa học hiện đã đóng đăng ký");
        }
        if ("CODE_ONLY".equalsIgnoreCase(course.enrollmentMode())) {
            if (joinCode == null || !joinCode.trim().equalsIgnoreCase(course.joinCode())) {
                throw new BusinessException("Mã tham gia lớp học không chính xác");
            }
        }
        if (!course.enrolled() && course.studentCount() >= course.maxStudents()) {
            throw new BusinessException("Khóa học đã đạt sĩ số tối đa (" + course.maxStudents() + " học viên)");
        }
    }

    private static String normalizePaymentMethod(String raw) {
        if (raw == null || raw.isBlank()) {
            return METHOD_WALLET;
        }
        String upper = raw.trim().toUpperCase(Locale.ROOT);
        if ("VNPAY".equals(upper) || PaymentOrderService.GATEWAY_VNPAY.equals(upper)) {
            return PaymentOrderService.GATEWAY_VNPAY;
        }
        if (PaymentOrderService.GATEWAY_SIMULATOR.equals(upper)) {
            return PaymentOrderService.GATEWAY_SIMULATOR;
        }
        if (METHOD_WALLET.equals(upper)) {
            return METHOD_WALLET;
        }
        throw new BusinessException("Phương thức thanh toán không hợp lệ: " + raw + " (chọn WALLET hoặc VNPAY_SANDBOX)");
    }

    private static boolean isDirectGateway(String method) {
        return PaymentOrderService.GATEWAY_VNPAY.equals(method)
                || PaymentOrderService.GATEWAY_SIMULATOR.equals(method);
    }

    private static String formatVnd(long amount) {
        return String.format("%,d", amount).replace(',', '.') + "đ";
    }

    private static CourseCardDto toCardDto(CourseRow r, Long viewerId, boolean isAdmin) {
        boolean isOwner = r.teacherId().equals(viewerId);
        boolean canManage = isOwner || isAdmin;
        boolean canSeeSecret = canManage || r.enrolled();
        String safeCourseCode = r.courseCode();
        if (!canSeeSecret && safeCourseCode != null && r.joinCode() != null
                && safeCourseCode.trim().equalsIgnoreCase(r.joinCode().trim())) {
            safeCourseCode = null;
        }
        int progressPercent = r.totalItems() > 0
                ? (int) Math.round((r.completedItems() * 100.0) / r.totalItems())
                : 0;
        return new CourseCardDto(
                r.id(),
                r.name(),
                r.description(),
                safeCourseCode,
                r.semester(),
                r.jlptLevel(),
                r.coverTheme(),
                r.enrollmentMode(),
                r.status(),
                canSeeSecret ? r.joinCode() : null,
                canSeeSecret ? r.defaultMeetUrl() : null,
                r.teacherId(),
                r.teacherName(),
                r.teacherEmail(),
                r.teacherAvatarUrl(),
                r.studentCount(),
                r.maxStudents(),
                r.enrolled(),
                r.isStarred(),
                r.completedItems(),
                r.totalItems(),
                progressPercent,
                isOwner,
                r.priceVnd(),
                r.createdAt()
        );
    }
}
