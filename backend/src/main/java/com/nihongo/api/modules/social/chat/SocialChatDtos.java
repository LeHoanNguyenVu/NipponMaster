package com.nihongo.api.modules.social.chat;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.OffsetDateTime;
import java.util.List;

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
        private String senderName;
        private String senderAvatarUrl;
        private Long receiverId;
        private Long roomId;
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
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class ChatRoomMemberDto {
        private Long id;
        private String fullName;
        private String avatarUrl;
        private String jlptLevel;
        private String role;
        private boolean online;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class ChatRoomDto {
        private Long id;
        private String name;
        private Long creatorId;
        private int memberCount;
        private List<ChatRoomMemberDto> members;
        private String lastMessage;
        private String lastSenderName;
        private OffsetDateTime lastMessageAt;
        private int unreadCount;
    }

    @Data
    @NoArgsConstructor
    @AllArgsConstructor
    public static class CreateChatRoomRequest {
        private String name;
        private List<Long> memberIds;
    }

    @Data
    @NoArgsConstructor
    @AllArgsConstructor
    public static class AddRoomMemberRequest {
        private Long userId;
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
