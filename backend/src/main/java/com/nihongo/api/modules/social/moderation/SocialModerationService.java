package com.nihongo.api.modules.social.moderation;

import com.nihongo.api.common.exception.BusinessException;
import com.nihongo.api.common.exception.ResourceNotFoundException;
import com.nihongo.api.modules.social.common.SocialRateLimiter;
import com.nihongo.api.modules.social.common.SocialSecurityLimits;
import com.nihongo.api.modules.social.moderation.SocialModerationDtos.*;
import com.nihongo.api.modules.social.moderation.SocialModerationRepository.ReportMeta;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Locale;
import java.util.Set;

@Service
@RequiredArgsConstructor
public class SocialModerationService {

    private static final Set<String> VALID_TARGET_TYPES = Set.of("POST", "COMMENT", "VIDEO", "STORY");
    private static final Set<String> VALID_REASONS = Set.of("SPAM", "INAPPROPRIATE", "HARASSMENT", "MISINFORMATION", "OTHER");
    private static final Set<String> VALID_STATUSES = Set.of("PENDING", "RESOLVED_HIDDEN", "DISMISSED", "ALL");

    private final SocialModerationRepository repository;

    @Autowired(required = false)
    private SocialRateLimiter rateLimiter;

    @Transactional
    public Long submitReport(Long reporterId, CreateReportRequest req) {
        if (req == null || req.getTargetId() == null) {
            throw new BusinessException("Thiếu thông tin nội dung cần báo cáo");
        }
        if (rateLimiter != null) {
            rateLimiter.checkLimit(
                    "report", reporterId,
                    SocialSecurityLimits.RL_REPORT_MAX, SocialSecurityLimits.RL_REPORT_WINDOW_SEC,
                    "Bạn đã gửi quá nhiều báo cáo trong giờ qua. Vui lòng thử lại sau."
            );
        }

        String targetType = req.getTargetType() == null ? "" : req.getTargetType().trim().toUpperCase(Locale.ROOT);
        if (!VALID_TARGET_TYPES.contains(targetType)) {
            throw new BusinessException("Loại nội dung báo cáo không hợp lệ");
        }
        String reason = req.getReason() == null ? "" : req.getReason().trim().toUpperCase(Locale.ROOT);
        if (!VALID_REASONS.contains(reason)) {
            throw new BusinessException("Lý do báo cáo không hợp lệ");
        }
        String detail = req.getDetail() == null ? null : req.getDetail().trim();
        if (detail != null && detail.isEmpty()) detail = null;
        if (detail != null && detail.length() > SocialSecurityLimits.MAX_REPORT_DETAIL_LENGTH) {
            throw new BusinessException("Chi tiết báo cáo không được vượt quá " + SocialSecurityLimits.MAX_REPORT_DETAIL_LENGTH + " ký tự");
        }

        if (!repository.targetVisibleToReporter(targetType, req.getTargetId(), reporterId)) {
            throw new ResourceNotFoundException("Nội dung báo cáo", req.getTargetId());
        }
        if (repository.alreadyReported(reporterId, targetType, req.getTargetId())) {
            throw new BusinessException("Bạn đã báo cáo nội dung này trước đó rồi");
        }
        try {
            return repository.insertReport(reporterId, targetType, req.getTargetId(), reason, detail);
        } catch (DuplicateKeyException ex) {
            throw new BusinessException("Bạn đã báo cáo nội dung này trước đó rồi");
        }
    }

    @Transactional(readOnly = true)
    public List<ReportItemDto> listReports(String status, Integer limit) {
        String normalized = (status == null || status.isBlank()) ? "PENDING" : status.trim().toUpperCase(Locale.ROOT);
        if (!VALID_STATUSES.contains(normalized)) {
            normalized = "PENDING";
        }
        int safeLimit = (limit == null || limit <= 0) ? 40 : Math.min(limit, 100);
        return repository.findReports(normalized, safeLimit);
    }

    @Transactional(readOnly = true)
    public ModerationStatsDto getStats() {
        return repository.getStats();
    }

    @Transactional
    public void hideReportedTarget(Long reportId, Long adminId) {
        ReportMeta meta = repository.findReportMeta(reportId)
                .orElseThrow(() -> new ResourceNotFoundException("Báo cáo", reportId));
        if (!"PENDING".equals(meta.status())) {
            throw new BusinessException("Báo cáo này đã được xử lý trước đó");
        }
        repository.hideTarget(meta.targetType(), meta.targetId());
        repository.markTargetReportsResolvedHidden(meta.targetType(), meta.targetId(), adminId);
    }

    @Transactional
    public void dismissReport(Long reportId, Long adminId) {
        ReportMeta meta = repository.findReportMeta(reportId)
                .orElseThrow(() -> new ResourceNotFoundException("Báo cáo", reportId));
        if (!"PENDING".equals(meta.status())) {
            throw new BusinessException("Báo cáo này đã được xử lý trước đó");
        }
        repository.dismissPendingReport(reportId, adminId);
    }

    @Transactional(readOnly = true)
    public List<AdminPostSummaryDto> listRecentPosts(Integer limit) {
        int safeLimit = (limit == null || limit <= 0) ? 30 : Math.min(limit, 100);
        return repository.findRecentPosts(safeLimit);
    }

    @Transactional
    public PinResultDto togglePinPost(Long postId) {
        boolean pinned = repository.togglePinPost(postId)
                .orElseThrow(() -> new ResourceNotFoundException("Bài viết", postId));
        return new PinResultDto(postId, pinned);
    }

    @Transactional
    public void hidePostDirectly(Long postId, Long adminId) {
        if (!repository.targetExists("POST", postId)) {
            throw new ResourceNotFoundException("Bài viết", postId);
        }
        repository.hideTarget("POST", postId);
        repository.markTargetReportsResolvedHidden("POST", postId, adminId);
    }

    @Transactional(readOnly = true)
    public AdminTargetDetailDto getTargetDetail(String rawTargetType, Long targetId) {
        String targetType = rawTargetType == null ? "" : rawTargetType.trim().toUpperCase(Locale.ROOT);
        if (!VALID_TARGET_TYPES.contains(targetType) || targetId == null) {
            throw new BusinessException("Loại nội dung cần xem không hợp lệ");
        }
        return repository.findTargetDetail(targetType, targetId)
                .orElseThrow(() -> new ResourceNotFoundException("Nội dung", targetId));
    }
}
