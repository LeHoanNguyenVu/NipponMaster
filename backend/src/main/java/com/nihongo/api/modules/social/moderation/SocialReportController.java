package com.nihongo.api.modules.social.moderation;

import com.nihongo.api.common.dto.ApiResponse;
import com.nihongo.api.modules.social.moderation.SocialModerationDtos.CreateReportRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
@RequestMapping("/api/v1/social/reports")
@RequiredArgsConstructor
public class SocialReportController {

    private final SocialModerationService moderationService;

    @PostMapping
    public ResponseEntity<ApiResponse<Map<String, Long>>> submitReport(
            Authentication auth,
            @RequestBody CreateReportRequest request
    ) {
        Long userId = (Long) auth.getPrincipal();
        Long id = moderationService.submitReport(userId, request);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.ok("Đã gửi báo cáo tới quản trị viên", Map.of("reportId", id)));
    }
}
