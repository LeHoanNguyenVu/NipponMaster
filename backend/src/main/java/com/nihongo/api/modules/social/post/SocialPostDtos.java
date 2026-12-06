package com.nihongo.api.modules.social.post;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;

public final class SocialPostDtos {

    private SocialPostDtos() {
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class AuthorDto {
        private Long id;
        private String fullName;
        private String avatarUrl;
        private String jlptLevel;
        private String role;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class MediaItemDto {
        private String url;
        private Integer width;
        private Integer height;
        private String alt;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class PostResponseDto {
        private Long id;
        private AuthorDto author;
        private String postType;
        private String content;
        private String jlptTag;
        private String topicTag;
        private String visibility;
        private List<MediaItemDto> mediaUrls;
        private Map<String, Object> metadata;
        private int reactionCount;
        private Map<String, Integer> reactionCounts;
        private int commentCount;
        private boolean isPinned;
        private String myReaction;
        private boolean isSaved;
        private boolean isOwner;
        private PollSummaryDto pollSummary;
        private OffsetDateTime createdAt;
        private OffsetDateTime updatedAt;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class PollOptionResultDto {
        private int idx;
        private String text;
        private int votes;
        private int percent;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class PollSummaryDto {
        private String question;
        private List<PollOptionResultDto> options;
        private int totalVotes;
        private Integer myVoteOptionIdx;
        private Integer correctOptionIdx;
        private boolean quizMode;
    }

    @Data
    @NoArgsConstructor
    @AllArgsConstructor
    public static class PollVoteRequest {
        private Integer optionIdx;
    }

    @Data
    @NoArgsConstructor
    @AllArgsConstructor
    public static class CreatePostRequest {
        private String postType;
        private String content;
        private String jlptTag;
        private String topicTag;
        private String visibility;
        private List<MediaItemDto> mediaUrls;
        private Map<String, Object> metadata;
    }

    @Data
    @NoArgsConstructor
    @AllArgsConstructor
    public static class UpdatePostRequest {
        private String content;
        private String jlptTag;
        private String topicTag;
        private String visibility;
    }

    @Data
    @NoArgsConstructor
    @AllArgsConstructor
    public static class ReactionRequest {
        private String type; // LIKE | HELPFUL | FIRE | null (gỡ reaction)
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class ReactionResultDto {
        private Long postId;
        private String myReaction;
        private int reactionCount;
        private Map<String, Integer> reactionCounts;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class CommentDto {
        private Long id;
        private Long postId;
        private Long parentId;
        private AuthorDto author;
        private String content;
        private boolean isOwner;
        private boolean canDelete;
        private OffsetDateTime createdAt;
        private List<CommentDto> replies;
    }

    @Data
    @NoArgsConstructor
    @AllArgsConstructor
    public static class CreateCommentRequest {
        private String content;
        private Long parentId;
    }

    public record SaveResultDto(Long postId, boolean saved) {
    }

    public record FuriganaTokenDto(String s, String r) {
    }

    public record FuriganaResponseDto(Long postId, List<List<FuriganaTokenDto>> lines) {
    }
}
