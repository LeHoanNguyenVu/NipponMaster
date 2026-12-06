package com.nihongo.api.modules.social.chat;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.OffsetDateTime;

public final class SocialChatDtos {

    private SocialChatDtos() {
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class ChatMessageDto {
        private Long id;
        private Long senderId;
        private Long receiverId;
        private String content;
        private String mediaType; // IMAGE | VIDEO | null
        private String mediaUrl;
        private boolean read;
        private boolean fromMe;
        private OffsetDateTime createdAt;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class ChatConversationDto {
        private Long friendId;
        private String friendName;
        private String friendAvatarUrl;
        private String friendJlptLevel;
        private boolean online;
        private String lastMessage;
        private OffsetDateTime lastMessageAt;
        private int unreadCount;
    }

    @Data
    @NoArgsConstructor
    @AllArgsConstructor
    public static class SendMessageRequest {
        private String content;
        private String mediaType;
        private String mediaUrl;
    }

    public record UploadedChatMediaDto(String url, String mediaType, String contentType, long sizeBytes) {
    }
}
