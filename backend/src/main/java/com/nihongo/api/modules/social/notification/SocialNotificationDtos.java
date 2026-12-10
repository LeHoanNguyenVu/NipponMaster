package com.nihongo.api.modules.social.notification;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.OffsetDateTime;

public final class SocialNotificationDtos {

    private SocialNotificationDtos() {
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class NotificationItemDto {
        private Long id;
        private String type;
        private String targetType;
        private Long targetId;
        private String previewText;
        private boolean read;
        private OffsetDateTime createdAt;
        private Long actorId;
        private String actorName;
        private String actorAvatarUrl;
        private String actorJlptLevel;
    }

    public record UnreadCountDto(int unreadCount) {
    }
}
