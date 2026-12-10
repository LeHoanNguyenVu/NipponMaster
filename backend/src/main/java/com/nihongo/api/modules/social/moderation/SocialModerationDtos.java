package com.nihongo.api.modules.social.moderation;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.OffsetDateTime;

public final class SocialModerationDtos {

    private SocialModerationDtos() {
    }

    @Data
    @NoArgsConstructor
    @AllArgsConstructor
    public static class CreateReportRequest {
        private String targetType; // POST | COMMENT | VIDEO | STORY
        private Long targetId;
        private String reason;     // SPAM | INAPPROPRIATE | HARASSMENT | MISINFORMATION | OTHER
        private String detail;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class ReportItemDto {
        private Long id;
        private Long reporterId;
        private String reporterName;
        private String targetType;
        private Long targetId;
        private Long targetAuthorId;
        private String targetAuthorName;
        private String targetPreview;
        private String reason;
        private String detail;
        private String status;
        private Long reviewedBy;
        private OffsetDateTime reviewedAt;
        private OffsetDateTime createdAt;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class ModerationStatsDto {
        private int pendingReports;
        private int resolvedHidden;
        private int dismissedReports;
        private int activePosts;
        private int activeVideos;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class AdminPostSummaryDto {
        private Long id;
        private Long authorId;
        private String authorName;
        private String authorRole;
        private String postType;
        private String contentPreview;
        private String jlptTag;
        private int reactionCount;
        private int commentCount;
        private boolean pinned;
        private String status;
        private OffsetDateTime createdAt;
    }

    public record PinResultDto(Long postId, boolean pinned) {
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class AdminTargetDetailDto {
        private String targetType;
        private Long targetId;
        private String status;
        private Long authorId;
        private String authorName;
        private String authorAvatarUrl;
        private String authorRole;
        private String authorJlptLevel;
        private String title;
        private String content;
        private String postType;
        private String jlptTag;
        private String visibility;
        private boolean pinned;
        private java.util.List<String> imageUrls;
        private String videoUrl;
        private String thumbnailUrl;
        private java.util.List<String> pollOptions;
        private String parentPostPreview;
        private int reactionCount;
        private int commentCount;
        private long viewCount;
        private OffsetDateTime createdAt;
    }
}
