package com.nihongo.api.modules.social.video;

import com.nihongo.api.modules.social.post.SocialPostDtos.AuthorDto;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.OffsetDateTime;
import java.util.List;

public final class ShortVideoDtos {

    private ShortVideoDtos() {
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class SubtitleCueDto {
        private double startSec;
        private double endSec;
        private String textJa;
        private String textVi;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class ShortVideoDto {
        private Long id;
        private AuthorDto author;
        private String title;
        private String description;
        private String videoUrl;
        private String thumbnailUrl;
        private int durationSec;
        private String jlptTag;
        private String category;
        private List<SubtitleCueDto> subtitles;
        private long viewCount;
        private int likeCount;
        private int commentCount;
        private boolean liked;
        private boolean owner;
        private OffsetDateTime createdAt;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class VideoCommentDto {
        private Long id;
        private Long videoId;
        private AuthorDto author;
        private String content;
        private boolean owner;
        private boolean canDelete;
        private OffsetDateTime createdAt;
    }

    @Data
    @NoArgsConstructor
    @AllArgsConstructor
    public static class CreateVideoCommentRequest {
        private String content;
    }

    public record VideoLikeResultDto(Long videoId, boolean liked, int likeCount) {
    }

    public record VideoViewResultDto(Long videoId, long viewCount, boolean incremented) {
    }
}
