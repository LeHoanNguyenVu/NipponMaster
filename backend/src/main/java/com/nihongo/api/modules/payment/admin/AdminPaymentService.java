package com.nihongo.api.modules.payment.admin;

import com.nihongo.api.common.exception.BusinessException;
import com.nihongo.api.common.exception.ResourceNotFoundException;
import com.nihongo.api.modules.payment.admin.AdminPaymentDtos.*;
import com.nihongo.api.modules.payment.admin.AdminPaymentRepository.OverviewMetricsRow;
import com.nihongo.api.modules.payment.payout.PayoutDtos.PayoutRequestDto;
import com.nihongo.api.modules.payment.payout.PayoutRepository;
import com.nihongo.api.modules.payment.wallet.WalletRepository;
import com.nihongo.api.modules.payment.wallet.WalletRepository.WalletRow;
import com.nihongo.api.modules.payment.wallet.WalletService;
import com.nihongo.api.modules.social.common.SocialEventBroadcaster;
import com.nihongo.api.modules.social.notification.SocialNotificationService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class AdminPaymentService {

    private final AdminPaymentRepository adminPaymentRepository;
    private final PayoutRepository payoutRepository;
    private final WalletRepository walletRepository;
    private final WalletService walletService;
    private final Optional<SocialNotificationService> notificationService;
    private final Optional<SocialEventBroadcaster> eventBroadcaster;

    @Transactional
    public AdminPaymentOverviewDto getOverview() {
        WalletRow platformWallet = walletService.getOrCreatePlatformWallet();
        OverviewMetricsRow m = adminPaymentRepository.loadOverviewMetrics();
        return new AdminPaymentOverviewDto(
                platformWallet.balanceVnd(),
                m.subscriptionRevenueVnd(),
                m.subscriptionOrdersCount(),
                m.courseCommissionVnd(),
                m.courseGrossVolumeVnd(),
                m.courseOrdersCount(),
                m.totalTeacherEarnedVnd(),
                m.totalTopUpVnd(),
                m.totalWithdrawnVnd(),
                m.pendingPayoutCount(),
                m.pendingPayoutVnd(),
                walletService.getCommissionRate(),
                walletService.getMinTopupVnd(),
                walletService.getMaxTopupVnd(),
                walletService.getMinPayoutVnd()
        );
    }

    @Transactional(readOnly = true)
    public List<PayoutRequestDto> listPayouts(String status) {
        return payoutRepository.findPayoutsForAdmin(status, 150);
    }

    @Transactional
    public PayoutRequestDto approvePayout(Long payoutId, Long adminId, ApprovePayoutRequest req) {
        PayoutRequestDto payout = payoutRepository.lockPayoutById(payoutId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy phiếu rút tiền #" + payoutId));
        if (!"PENDING".equals(payout.status())) {
            throw new BusinessException("Phiếu rút tiền #" + payoutId + " đã được xử lý trước đó (" + payout.status() + ")");
        }

        String transferRef = (req != null && req.transferRef() != null && !req.transferRef().isBlank())
                ? req.transferRef().trim()
                : "PAYOUT-" + payoutId + "-" + System.currentTimeMillis();
        String adminNote = (req != null && req.adminNote() != null && !req.adminNote().isBlank())
                ? req.adminNote().trim()
                : "Đã duyệt & chuyển khoản thành công";

        WalletRow teacherWallet = walletService.getOrCreateUserWallet(payout.teacherId());
        walletService.finalizeLockedPayout(
                teacherWallet.id(),
                payout.amountVnd(),
                payoutId,
                "Giải ngân rút tiền #" + payoutId + " (Ref: " + transferRef + ")"
        );
        payoutRepository.updatePayoutDecision(payoutId, "APPROVED", transferRef, adminNote, adminId);

        notifyTeacherPayout(
                payout.teacherId(), adminId, payoutId, "PAYOUT_APPROVED",
                "Yêu cầu rút " + formatVnd(payout.amountVnd()) + " đã được duyệt (Ref: " + transferRef + ")"
        );

        return payoutRepository.findPayoutById(payoutId).orElse(payout);
    }

    @Transactional
    public PayoutRequestDto rejectPayout(Long payoutId, Long adminId, RejectPayoutRequest req) {
        if (req == null || req.adminNote() == null || req.adminNote().isBlank()) {
            throw new BusinessException("Vui lòng nhập lý do từ chối phiếu rút tiền");
        }
        PayoutRequestDto payout = payoutRepository.lockPayoutById(payoutId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy phiếu rút tiền #" + payoutId));
        if (!"PENDING".equals(payout.status())) {
            throw new BusinessException("Phiếu rút tiền #" + payoutId + " đã được xử lý trước đó (" + payout.status() + ")");
        }

        String reason = req.adminNote().trim();
        WalletRow teacherWallet = walletService.getOrCreateUserWallet(payout.teacherId());
        walletService.refundLockedPayout(
                teacherWallet.id(),
                payout.amountVnd(),
                payoutId,
                "Hoàn tiền phiếu rút #" + payoutId + " bị từ chối: " + reason
        );
        payoutRepository.updatePayoutDecision(payoutId, "REJECTED", null, reason, adminId);

        notifyTeacherPayout(
                payout.teacherId(), adminId, payoutId, "PAYOUT_REJECTED",
                "Yêu cầu rút " + formatVnd(payout.amountVnd()) + " bị từ chối & đã hoàn về ví: " + reason
        );

        return payoutRepository.findPayoutById(payoutId).orElse(payout);
    }

    @Transactional
    public AdminPaymentOverviewDto updateSettings(Long adminId, UpdatePaymentSettingsRequest req) {
        if (req.platformCommissionRate().compareTo(BigDecimal.ZERO) < 0
                || req.platformCommissionRate().compareTo(new BigDecimal("50.00")) > 0) {
            throw new BusinessException("Tỷ lệ hoa hồng nền tảng phải nằm trong khoảng 0% – 50%");
        }
        if (req.maxTopupVnd() < req.minTopupVnd()) {
            throw new BusinessException("Hạn mức nạp tối đa phải lớn hơn hoặc bằng hạn mức nạp tối thiểu");
        }

        String formattedRate = req.platformCommissionRate().setScale(2, RoundingMode.HALF_UP).toPlainString();
        walletRepository.upsertSetting(WalletService.SETTING_COMMISSION_RATE, formattedRate, adminId);
        walletRepository.upsertSetting(WalletService.SETTING_MIN_TOPUP, String.valueOf(req.minTopupVnd()), adminId);
        walletRepository.upsertSetting(WalletService.SETTING_MAX_TOPUP, String.valueOf(req.maxTopupVnd()), adminId);
        walletRepository.upsertSetting(WalletService.SETTING_MIN_PAYOUT, String.valueOf(req.minPayoutVnd()), adminId);

        return getOverview();
    }

    @Transactional(readOnly = true)
    public List<AdminLedgerItemDto> listLedger(String txType, String emailQuery, int limit) {
        return adminPaymentRepository.findLedger(txType, emailQuery, limit);
    }

    @Transactional(readOnly = true)
    public String exportLedgerCsv(String txType, String emailQuery) {
        List<AdminLedgerItemDto> rows = adminPaymentRepository.findLedger(txType, emailQuery, 500);
        StringBuilder sb = new StringBuilder("\uFEFF");
        sb.append("ID,ThoiGian,ChuVi,Email,VaiTro,LoaiGiaoDich,Chieu,SoTienVND,SoDuSauVND,MoTa\n");
        for (AdminLedgerItemDto r : rows) {
            sb.append(r.id()).append(',')
                    .append(csvCell(r.createdAt() != null ? r.createdAt().toString() : "")).append(',')
                    .append(csvCell(r.userName())).append(',')
                    .append(csvCell(r.userEmail())).append(',')
                    .append(csvCell(r.userRole())).append(',')
                    .append(csvCell(r.txType())).append(',')
                    .append(csvCell(r.direction())).append(',')
                    .append(r.amountVnd()).append(',')
                    .append(r.balanceAfterVnd()).append(',')
                    .append(csvCell(r.description())).append('\n');
        }
        return sb.toString();
    }

    @Transactional
    public Map<String, Object> sandboxCredit(Long adminId, AdminSandboxCreditRequest req) {
        String target = req.targetEmail().trim();
        WalletRow wallet;
        Long notifyUserId = null;
        if ("PLATFORM".equalsIgnoreCase(target)) {
            wallet = walletService.getOrCreatePlatformWallet();
        } else {
            Long userId = adminPaymentRepository.findUserIdByEmail(target)
                    .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy tài khoản với email: " + target));
            wallet = walletService.getOrCreateUserWallet(userId);
            notifyUserId = userId;
        }

        String key = "admin:credit:" + adminId + ":" + UUID.randomUUID();
        walletService.credit(
                wallet.id(),
                req.amountVnd(),
                "ADMIN_ADJUSTMENT",
                "ADMIN_CREDIT",
                adminId,
                key,
                "[Admin Sandbox] " + req.reason().trim()
        );

        if (notifyUserId != null) {
            final Long recipient = notifyUserId;
            eventBroadcaster.ifPresent(b -> b.sendToUser(recipient, "WALLET_UPDATED", Map.of(
                    "type", "ADMIN_ADJUSTMENT",
                    "amountVnd", req.amountVnd()
            )));
            notificationService.ifPresent(ns -> ns.notifySafely(
                    recipient, adminId, "WALLET_CREDITED", "WALLET", wallet.id(),
                    "Quản trị viên đã cộng " + formatVnd(req.amountVnd()) + " vào Ví của bạn: " + req.reason().trim()
            ));
        }

        return Map.of(
                "walletId", wallet.id(),
                "targetEmail", target,
                "amountVnd", req.amountVnd()
        );
    }

    private void notifyTeacherPayout(Long teacherId, Long adminId, Long payoutId, String type, String preview) {
        eventBroadcaster.ifPresent(b -> b.sendToUser(teacherId, "WALLET_UPDATED", Map.of(
                "type", type,
                "payoutId", payoutId
        )));
        notificationService.ifPresent(ns -> ns.notifySafely(
                teacherId, adminId, type, "PAYOUT", payoutId, preview
        ));
    }

    static String csvCell(String value) {
        if (value == null) return "\"\"";
        String s = value.replace("\r", " ").replace("\n", " ");
        // Chống CSV Formula Injection (=, +, -, @, tab)
        if (!s.isEmpty() && ("=+-@\t".indexOf(s.charAt(0)) >= 0)) {
            s = "'" + s;
        }
        return "\"" + s.replace("\"", "\"\"") + "\"";
    }

    private static String formatVnd(long amount) {
        return String.format("%,d", amount).replace(',', '.') + "đ";
    }
}
