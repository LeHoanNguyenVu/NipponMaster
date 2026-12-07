package com.nihongo.api.modules.social.video;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.nihongo.api.common.exception.BusinessException;
import com.nihongo.api.common.exception.ResourceNotFoundException;
import com.nihongo.api.common.storage.StorageService;
import com.nihongo.api.modules.social.common.CursorPageDto;
import com.nihongo.api.modules.social.common.SocialCacheService;
import com.nihongo.api.modules.social.common.SocialRateLimiter;
import com.nihongo.api.modules.social.common.SocialSecurityLimits;
import com.nihongo.api.modules.social.common.SocialSecurityLimits.DetectedMedia;
import com.nihongo.api.modules.social.notification.SocialNotificationService;
import com.nihongo.api.modules.social.video.ShortVideoDtos.*;
import com.nihongo.api.modules.social.video.ShortVideoRepository.VideoCommentMeta;
import com.nihongo.api.modules.social.video.ShortVideoRepository.VideoMeta;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.time.Duration;
import java.util.*;

@Slf4j
@Service
@RequiredArgsConstructor
public class ShortVideoService {

    private static final Set<String> VALID_JLPT = Set.of("STARTER", "N5", "N4", "N3", "N2", "N1");
    private static final Set<String> VALID_CATEGORIES = Set.of(
            "KAIWA", "PRONUNCIATION", "KANJI_TIP", "GRAMMAR_TIP", "CULTURE", "JLPT_HACK"
    );

    private final ShortVideoRepository repository;
    private final StorageService storageService;
    private final StringRedisTemplate redisTemplate;
    private final ObjectMapper objectMapper;
    private final SocialNotificationService notificationService;
    private final SocialRateLimiter rateLimiter;
    private final SocialCacheService cacheService;

    @Value("${social.video.bucket:social-videos}")
    private String videoBucket = "social-videos";

    @Transactional(readOnly = true)
    public CursorPageDto<ShortVideoDto> listVideos(
            Long viewerId,
            String jlptTag,
            String category,
            Long authorId,
            Long cursor,
            Integer limit
    ) {
        int safeLimit = SocialSecurityLimits.clampPageLimit(limit);
        if (cacheService != null && cursor == null && authorId == null) {
            String key = cacheService.videosKey(viewerId, jlptTag, category, safeLimit);
            return cacheService.getOrLoad(
                    key,
                    SocialCacheService.TTL_VIDEOS_SEC,
                    new TypeReference<>() {},
                    () -> repository.findVideos(viewerId, jlptTag, category, null, null, safeLimit)
            );
        }
        return repository.findVideos(viewerId, jlptTag, category, authorId, cursor, safeLimit);
    }

    @Transactional
    public ShortVideoDto uploadVideo(
            Long authorId,
            MultipartFile videoFile,
            MultipartFile thumbnailFile,
            String rawTitle,
            String rawDescription,
            Integer durationSec,
            String rawJlptTag,
            String rawCategory,
            String subtitlesJson
    ) {
        if (videoFile == null || videoFile.isEmpty()) {
            throw new BusinessException("Vui lòng chọn tệp video ngắn (MP4 hoặc WebM)");
        }
        if (rateLimiter != null) {
            rateLimiter.checkLimit(
                    "video", authorId,
                    SocialSecurityLimits.RL_VIDEO_MAX, SocialSecurityLimits.RL_VIDEO_WINDOW_SEC,
                    "Bạn tải video lên quá nhanh (tối đa 3 video mỗi 30 phút). Vui lòng thử lại sau."
            );
        }
        if (videoFile.getSize() > SocialSecurityLimits.MAX_VIDEO_BYTES) {
            throw new BusinessException("Dung lượng video vượt quá giới hạn 30MB");
        }
        String title = validateRequiredText(rawTitle, SocialSecurityLimits.MAX_VIDEO_TITLE_LENGTH, "Tiêu đề video");
        String description = validateOptionalText(rawDescription, SocialSecurityLimits.MAX_VIDEO_DESC_LENGTH, "Mô tả video");

        int safeDuration = durationSec != null ? durationSec : 0;
        if (safeDuration < 0 || safeDuration > SocialSecurityLimits.MAX_VIDEO_DURATION_SEC) {
            throw new BusinessException("Thời lượng video ngắn tối đa " + SocialSecurityLimits.MAX_VIDEO_DURATION_SEC + " giây");
        }

        String jlptTag = normalizeOptionalEnum(rawJlptTag, VALID_JLPT, "Cấp độ JLPT");
        String category = normalizeEnum(rawCategory, VALID_CATEGORIES, "KAIWA", "Danh mục video");
        List<SubtitleCueDto> subtitles = parseSubtitles(subtitlesJson);

        byte[] videoBytes;
        try {
            videoBytes = videoFile.getBytes();
        } catch (IOException e) {
            throw new BusinessException("Không thể đọc dữ liệu tệp video");
        }
        DetectedMedia videoDetected = SocialSecurityLimits.detectValidVideo(videoBytes);

        // Upload thumbnail nếu client gửi kèm (tối đa 1MB, JPEG/PNG/WEBP)
        String thumbnailUrl = null;
        if (thumbnailFile != null && !thumbnailFile.isEmpty()) {
            if (thumbnailFile.getSize() > SocialSecurityLimits.MAX_THUMBNAIL_BYTES) {
                throw new BusinessException("Ảnh thumbnail vượt quá giới hạn 1MB");
            }
            try {
                byte[] thumbBytes = thumbnailFile.getBytes();
                DetectedMedia thumbDetected = SocialSecurityLimits.detectValidImage(thumbBytes);
                String thumbPath = SocialSecurityLimits.buildSafeStoragePath("thumbnails", authorId, thumbDetected.extension());
                thumbnailUrl = storageService.uploadPublicFile(videoBucket, thumbPath, thumbBytes, thumbDetected.contentType());
            } catch (IOException e) {
                throw new BusinessException("Không thể tải lên ảnh thumbnail video");
            }
        }

        String videoPath = SocialSecurityLimits.buildSafeStoragePath("videos", authorId, videoDetected.extension());
        String videoUrl;
        try {
            videoUrl = storageService.uploadPublicFile(videoBucket, videoPath, videoBytes, videoDetected.contentType());
        } catch (IOException e) {
            throw new BusinessException("Tải video lên lưu trữ thất bại, vui lòng thử lại sau");
        }

        Long id = repository.insertVideo(
                authorId, title, description, videoUrl, thumbnailUrl, safeDuration, jlptTag, category, subtitles
        );
        if (cacheService != null) cacheService.evictUserVideos(authorId);
        return repository.findVideoDetail(id, authorId)
                .orElseThrow(() -> new ResourceNotFoundException("Short video", id));
    }

    @Transactional
    public void deleteVideo(Long videoId, Long userId, boolean isAdmin) {
        VideoMeta meta = requireActiveVideo(videoId);
        if (!meta.authorId().equals(userId) && !isAdmin) {
            throw new AccessDeniedException("Bạn không có quyền xóa video này");
        }
        repository.softDeleteVideo(videoId);
        if (cacheService != null) cacheService.evictUserVideos(userId);
    }

    @Transactional
    public VideoViewResultDto recordView(Long videoId, Long userId) {
        VideoMeta meta = requireVisibleActiveVideo(videoId, userId);
        String dedupKey = SocialSecurityLimits.REDIS_VIDEO_VIEW_PREFIX + videoId + ":" + userId;
        boolean shouldIncrement = true;
        try {
            Boolean acquired = redisTemplate.opsForValue().setIfAbsent(
                    dedupKey, "1", Duration.ofSeconds(SocialSecurityLimits.REDIS_VIDEO_VIEW_TTL_SECONDS)
            );
            shouldIncrement = Boolean.TRUE.equals(acquired);
        } catch (Exception e) {
            // Fallback an toàn nếu Redis tạm tắt
            log.debug("Redis view dedup unavailable: {}", e.getMessage());
        }

        if (!shouldIncrement) {
            return new VideoViewResultDto(videoId, meta.viewCount(), false);
        }
        long updatedCount = repository.incrementViewCount(videoId);
        return new VideoViewResultDto(videoId, updatedCount, true);
    }

    @Transactional
    public VideoLikeResultDto toggleLike(Long videoId, Long userId) {
        VideoMeta meta = requireVisibleActiveVideo(videoId, userId);
        VideoLikeResultDto result = repository.toggleLike(videoId, userId);
        if (cacheService != null) cacheService.evictUserVideos(userId);
        if (result.liked() && notificationService != null) {
            notificationService.notifySafely(meta.authorId(), userId, "VIDEO_LIKE", "VIDEO", videoId, null);
        }
        return result;
    }

    @Transactional(readOnly = true)
    public CursorPageDto<VideoCommentDto> listComments(Long videoId, Long viewerId, boolean isAdmin, Long cursor, Integer limit) {
        VideoMeta meta = isAdmin ? requireActiveVideo(videoId) : requireVisibleActiveVideo(videoId, viewerId);
        int safeLimit = SocialSecurityLimits.clampPageLimit(limit != null ? limit : 20);
        return repository.findComments(videoId, meta.authorId(), viewerId, isAdmin, cursor, safeLimit);
    }

    @Transactional
    public VideoCommentDto addComment(Long videoId, Long userId, boolean isAdmin, String rawContent) {
        if (rateLimiter != null) {
            rateLimiter.checkLimit(
                    "comment", userId,
                    SocialSecurityLimits.RL_COMMENT_MAX, SocialSecurityLimits.RL_COMMENT_WINDOW_SEC,
                    "Bạn bình luận quá nhanh. Vui lòng chờ giây lát."
            );
        }
        VideoMeta meta = isAdmin ? requireActiveVideo(videoId) : requireVisibleActiveVideo(videoId, userId);
        String content = validateRequiredText(rawContent, SocialSecurityLimits.MAX_VIDEO_COMMENT_LENGTH, "Nội dung bình luận");
        VideoCommentDto created = repository.insertComment(videoId, meta.authorId(), userId, content, isAdmin);
        if (notificationService != null) {
            notificationService.notifySafely(meta.authorId(), userId, "VIDEO_COMMENT", "VIDEO", videoId, content);
        }
        return created;
    }

    @Transactional
    public void deleteComment(Long commentId, Long userId, boolean isAdmin) {
        VideoCommentMeta meta = repository.findCommentMeta(commentId)
                .orElseThrow(() -> new ResourceNotFoundException("Bình luận video", commentId));
        if (!"ACTIVE".equals(meta.status())) return;
        if (!meta.authorId().equals(userId) && !meta.videoAuthorId().equals(userId) && !isAdmin) {
            throw new AccessDeniedException("Bạn không có quyền xóa bình luận này");
        }
        repository.softDeleteComment(commentId, meta.videoId());
    }

    private VideoMeta requireActiveVideo(Long videoId) {
        VideoMeta meta = repository.findVideoMeta(videoId)
                .orElseThrow(() -> new ResourceNotFoundException("Short video", videoId));
        if (!"ACTIVE".equals(meta.status())) {
            throw new ResourceNotFoundException("Short video", videoId);
        }
        return meta;
    }

    private VideoMeta requireVisibleActiveVideo(Long videoId, Long viewerId) {
        VideoMeta meta = requireActiveVideo(videoId);
        if (!meta.authorId().equals(viewerId) && repository.isBlockedBetween(viewerId, meta.authorId())) {
            throw new AccessDeniedException("Bạn không có quyền tương tác với thước phim này");
        }
        return meta;
    }

    private String validateRequiredText(String raw, int maxLen, String label) {
        if (raw == null || raw.trim().isEmpty()) {
            throw new BusinessException(label + " không được để trống");
        }
        String trimmed = raw.trim();
        if (trimmed.length() > maxLen) {
            throw new BusinessException(label + " không được vượt quá " + maxLen + " ký tự");
        }
        return trimmed;
    }

    private String validateOptionalText(String raw, int maxLen, String label) {
        if (raw == null || raw.isBlank()) return null;
        String trimmed = raw.trim();
        if (trimmed.length() > maxLen) {
            throw new BusinessException(label + " không được vượt quá " + maxLen + " ký tự");
        }
        return trimmed;
    }

    private String normalizeEnum(String raw, Set<String> allowed, String fallback, String label) {
        if (raw == null || raw.isBlank()) return fallback;
        String upper = raw.trim().toUpperCase(Locale.ROOT);
        if (!allowed.contains(upper)) {
            throw new BusinessException(label + " không hợp lệ: " + raw);
        }
        return upper;
    }

    private String normalizeOptionalEnum(String raw, Set<String> allowed, String label) {
        if (raw == null || raw.isBlank()) return null;
        String upper = raw.trim().toUpperCase(Locale.ROOT);
        if (!allowed.contains(upper)) {
            throw new BusinessException(label + " không hợp lệ: " + raw);
        }
        return upper;
    }

    private List<SubtitleCueDto> parseSubtitles(String json) {
        if (json == null || json.isBlank()) return List.of();
        try {
            List<SubtitleCueDto> parsed = objectMapper.readValue(json, new TypeReference<>() {});
            if (parsed.size() > 30) {
                throw new BusinessException("Tối đa 30 dòng phụ đề cho mỗi video ngắn");
            }
            for (SubtitleCueDto cue : parsed) {
                if (cue.getTextJa() != null && cue.getTextJa().length() > 200) {
                    cue.setTextJa(cue.getTextJa().substring(0, 200));
                }
                if (cue.getTextVi() != null && cue.getTextVi().length() > 200) {
                    cue.setTextVi(cue.getTextVi().substring(0, 200));
                }
            }
            return parsed;
        } catch (BusinessException be) {
            throw be;
        } catch (Exception e) {
            throw new BusinessException("Định dạng phụ đề không hợp lệ");
        }
    }
}
