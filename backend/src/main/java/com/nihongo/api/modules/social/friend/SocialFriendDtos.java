package com.nihongo.api.modules.social.friend;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.OffsetDateTime;
import java.util.List;

public final class SocialFriendDtos {

    private SocialFriendDtos() {
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class FriendUserDto {
        private Long id;
        private String fullName;
        private String avatarUrl;
        private String jlptLevel;
        private String targetLevel;
        private String role;
        private String bio;
        private boolean online;
        // NONE | PENDING_SENT | PENDING_RECEIVED | ACCEPTED | BLOCKED | SELF
        private String friendshipStatus;
        private OffsetDateTime connectedAt;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class FriendRequestsResponseDto {
        private List<FriendUserDto> incoming;
        private List<FriendUserDto> outgoing;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class UserProfileDto {
        private Long id;
        private String fullName;
        private String avatarUrl;
        private String jlptLevel;
        private String targetLevel;
        private String role;
        private String coverUrl;
        private String bio;
        private String studyGoal;
        private int friendCount;
        private int postCount;
        private boolean online;
        private String friendshipStatus;
    }

    @Data
    @NoArgsConstructor
    @AllArgsConstructor
    public static class UpdateProfileRequest {
        private String coverUrl;
        private String bio;
        private String studyGoal;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class StudyGroupDto {
        private Long id;
        private String name;
        private String description;
        private String jlptTag;
        private Long creatorId;
        private String creatorName;
        private int memberCount;
        private boolean joined;
        private boolean owner;
        private OffsetDateTime createdAt;
    }

    @Data
    @NoArgsConstructor
    @AllArgsConstructor
    public static class CreateGroupRequest {
        private String name;
        private String description;
        private String jlptTag;
    }
}
