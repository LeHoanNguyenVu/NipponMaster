package com.nihongo.api.modules.social.moderation;

import com.nihongo.api.common.dto.ApiResponse;
import com.nihongo.api.modules.social.moderation.SocialModerationDtos.AdminPostSummaryDto;
import com.nihongo.api.modules.social.moderation.SocialModerationDtos.AdminTargetDetailDto;
import com.nihongo.api.modules.social.moderation.SocialModerationDtos.ModerationStatsDto;
import com.nihongo.api.modules.social.moderation.SocialModerationDtos.PinResultDto;
import com.nihongo.api.modules.social.moderation.SocialModerationDtos.ReportItemDto;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/v1/admin/social")
@PreAuthorize("hasRole('ADMIN')")
@RequiredArgsConstructor
public class AdminSocialController {

    private final SocialModerationService moderationService;

    @GetMapping("/stats")
    public ResponseEntity<ApiResponse<ModerationStatsDto>> stats() {
        return ResponseEntity.ok(ApiResponse.ok(moderationService.getStats()));
    }

    @GetMapping("/reports")
    public ResponseEntity<ApiResponse<List<ReportItemDto>>> listReports(
            @RequestParam(defaultValue = "PENDING") String status,
            @RequestParam(defaultValue = "40") Integer limit
    ) {
        return ResponseEntity.ok(ApiResponse.ok("Danh sách báo cáo vi phạm", moderationService.listReports(status, limit)));
    }

    @PostMapping("/reports/{id}/hide")
    public ResponseEntity<ApiResponse<Void>> hideTarget(Authentication auth, @PathVariable Long id) {
        Long adminId = (Long) auth.getPrincipal();
        moderationService.hideReportedTarget(id, adminId);
        return ResponseEntity.ok(ApiResponse.ok("Đã ẩn nội dung vi phạm", null));
    }

    @PostMapping("/reports/{id}/dismiss")
    public ResponseEntity<ApiResponse<Void>> dismissReport(Authentication auth, @PathVariable Long id) {
        Long adminId = (Long) auth.getPrincipal();
        moderationService.dismissReport(id, adminId);
        return ResponseEntity.ok(ApiResponse.ok("Đã bỏ qua báo cáo", null));
    }

    @GetMapping("/posts")
    public ResponseEntity<ApiResponse<List<AdminPostSummaryDto>>> listRecentPosts(
            @RequestParam(defaultValue = "30") Integer limit
    ) {
        return ResponseEntity.ok(ApiResponse.ok("Bài viết cộng đồng gần đây", moderationService.listRecentPosts(limit)));
    }

    @PostMapping("/posts/{id}/pin")
    public ResponseEntity<ApiResponse<PinResultDto>> togglePin(@PathVariable Long id) {
        PinResultDto result = moderationService.togglePinPost(id);
        return ResponseEntity.ok(ApiResponse.ok(
                result.pinned() ? "Đã ghim bài viết lên đầu Bảng tin" : "Đã bỏ ghim bài viết",
                result
        ));
    }

    @PostMapping("/posts/{id}/hide")
    public ResponseEntity<ApiResponse<Void>> hidePost(Authentication auth, @PathVariable Long id) {
        Long adminId = (Long) auth.getPrincipal();
        moderationService.hidePostDirectly(id, adminId);
        return ResponseEntity.ok(ApiResponse.ok("Đã ẩn bài viết khỏi Bảng tin", null));
    }

    @GetMapping("/targets/{targetType}/{targetId}")
    public ResponseEntity<ApiResponse<AdminTargetDetailDto>> getTargetDetail(
            @PathVariable String targetType,
            @PathVariable Long targetId
    ) {
        return ResponseEntity.ok(ApiResponse.ok(moderationService.getTargetDetail(targetType, targetId)));
    }
}
