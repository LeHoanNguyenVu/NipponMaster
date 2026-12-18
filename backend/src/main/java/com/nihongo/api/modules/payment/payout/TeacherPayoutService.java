package com.nihongo.api.modules.payment.payout;

import com.nihongo.api.common.exception.BusinessException;
import com.nihongo.api.modules.payment.payout.PayoutDtos.*;
import com.nihongo.api.modules.payment.wallet.WalletDtos.WalletSummaryDto;
import com.nihongo.api.modules.payment.wallet.WalletRepository.WalletRow;
import com.nihongo.api.modules.payment.wallet.WalletService;
import com.nihongo.api.modules.social.common.SocialEventBroadcaster;
import com.nihongo.api.modules.social.notification.SocialNotificationService;
import com.nihongo.api.modules.teacher.course.CourseDtos.TeacherRevenueSummaryDto;
import com.nihongo.api.modules.teacher.course.CourseService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Pattern;

@Service
@RequiredArgsConstructor
public class TeacherPayoutService {

    private static final Pattern ACCOUNT_NUM_PATTERN = Pattern.compile("^[A-Za-z0-9]{6,30}$");

    private final PayoutRepository payoutRepository;
    private final WalletService walletService;
    private final CourseService courseService;
    private final Optional<SocialNotificationService> notificationService;
    private final Optional<SocialEventBroadcaster> eventBroadcaster;

    @Transactional
    public TeacherWalletDashboardDto getTeacherWalletDashboard(Long teacherId) {
        WalletSummaryDto wallet = walletService.getMyWallet(teacherId);
        BankAccountDto bank = payoutRepository.findBankAccountByTeacher(teacherId).orElse(null);
        TeacherRevenueSummaryDto revenueSummary = courseService.getTeacherRevenue(teacherId);
        List<PayoutRequestDto> payouts = payoutRepository.findPayoutsByTeacher(teacherId, 30);
        return new TeacherWalletDashboardDto(wallet, bank, revenueSummary, payouts);
    }

    @Transactional
    public BankAccountDto upsertBankAccount(Long teacherId, UpsertBankAccountRequest req) {
        String bankCode = req.bankCode().trim().toUpperCase(Locale.ROOT);
        String bankName = req.bankName().trim();
        String accountNumber = req.accountNumber().replaceAll("\\s+", "");
        if (!ACCOUNT_NUM_PATTERN.matcher(accountNumber).matches()) {
            throw new BusinessException("Số tài khoản ngân hàng chỉ gồm 6–30 ký tự chữ hoặc số");
        }
        String holder = req.accountHolderName().trim().toUpperCase(Locale.ROOT);
        String branch = req.branchName() != null && !req.branchName().isBlank() ? req.branchName().trim() : null;

        return payoutRepository.upsertBankAccount(teacherId, bankCode, bankName, accountNumber, holder, branch);
    }

    @Transactional
    public PayoutRequestDto requestPayout(Long teacherId, CreatePayoutRequest req) {
        BankAccountDto bank = payoutRepository.findBankAccountByTeacher(teacherId)
                .orElseThrow(() -> new BusinessException("Vui lòng cài đặt tài khoản ngân hàng nhận tiền trước khi gửi yêu cầu rút tiền"));

        long minPayout = walletService.getMinPayoutVnd();
        long amount = req.amountVnd();
        if (amount < minPayout) {
            throw new BusinessException("Số tiền rút tối thiểu là " + formatVnd(minPayout));
        }

        WalletRow wallet = walletService.getOrCreateUserWallet(teacherId);
        String note = req.teacherNote() != null && !req.teacherNote().isBlank() ? req.teacherNote().trim() : null;

        Long payoutId = payoutRepository.insertPayoutRequest(
                teacherId,
                amount,
                bank.bankCode(),
                bank.bankName(),
                bank.accountNumber(),
                bank.accountHolderName(),
                note
        );

        // Khóa số dư khả dụng sang locked_balance_vnd dưới khóa FOR UPDATE (tự rollback nếu không đủ số dư)
        walletService.lockFundsForPayout(
                wallet.id(),
                amount,
                payoutId,
                "Yêu cầu rút tiền #" + payoutId + " về " + bank.bankCode() + " (" + maskAccount(bank.accountNumber()) + ")"
        );

        PayoutRequestDto created = payoutRepository.findPayoutById(payoutId)
                .orElseThrow(() -> new IllegalStateException("Không thể tải phiếu rút tiền vừa tạo"));

        // Gửi thông báo SSE tới Admin & đồng bộ Ví Teacher
        eventBroadcaster.ifPresent(b -> b.sendToUser(teacherId, "WALLET_UPDATED", Map.of(
                "type", "PAYOUT_LOCK",
                "payoutId", payoutId,
                "amountVnd", amount
        )));
        notificationService.ifPresent(ns -> {
            for (Long adminId : payoutRepository.findActiveAdminIds()) {
                ns.notifySafely(
                        adminId,
                        teacherId,
                        "PAYOUT_REQUESTED",
                        "PAYOUT",
                        payoutId,
                        "Giảng viên gửi yêu cầu rút " + formatVnd(amount) + " về " + bank.bankCode()
                );
            }
        });

        return created;
    }

    private static String maskAccount(String acct) {
        if (acct == null || acct.length() <= 4) return "****";
        return "****" + acct.substring(acct.length() - 4);
    }

    private static String formatVnd(long amount) {
        return String.format("%,d", amount).replace(',', '.') + "đ";
    }
}
