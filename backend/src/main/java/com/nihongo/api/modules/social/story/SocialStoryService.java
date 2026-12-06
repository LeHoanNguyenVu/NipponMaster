package com.nihongo.api.modules.social.story;

import com.nihongo.api.common.exception.BusinessException;
import com.nihongo.api.common.exception.ResourceNotFoundException;
import com.nihongo.api.modules.social.common.SocialSecurityLimits;
import com.nihongo.api.modules.social.post.SocialPostDtos.AuthorDto;
import com.nihongo.api.modules.social.story.SocialStoryRepository.StoryMeta;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.net.URI;
import java.time.OffsetDateTime;
import java.util.*;

@Service
@RequiredArgsConstructor
public class SocialStoryService {

    private static final Set<String> VALID_TYPES = Set.of("STREAK_CHECKIN", "PHOTO", "QUOTE", "MILESTONE");
    private static final Set<String> VALID_THEMES = Set.of("WASHI_CRIMSON", "MATCHA_ZEN", "INDIGO_NIGHT", "SAKURA_DAWN");

    private final SocialStoryRepository repository;

    @Value("${supabase.url:https://bxqwarbeocbsfjieqbsq.supabase.co}")
    private String supabaseUrl = "https://bxqwarbeocbsfjieqbsq.supabase.co";

    public record StoryDto(
            Long id,
            AuthorDto author,
            String storyType,
            String caption,
            String imageUrl,
            String bgTheme,
            Map<String, Object> metadata,
            int viewCount,
            boolean viewedByMe,
            boolean owner,
            OffsetDateTime expiresAt,
            OffsetDateTime createdAt
    ) {
    }

    public record CreateStoryRequest(
            String storyType,
            String caption,
            String imageUrl,
            String bgTheme,
            Map<String, Object> metadata
    ) {
    }

    @Transactional(readOnly = true)
    public List<StoryDto> listActiveStories(Long viewerId) {
        return repository.findActiveStories(viewerId);
    }

    @Transactional
    public StoryDto createStory(Long authorId, CreateStoryRequest req) {
        if (req == null) {
            throw new BusinessException("Dữ liệu tin 24h không được để trống");
        }
        String type = (req.storyType() == null || req.storyType().isBlank())
                ? "STREAK_CHECKIN"
                : req.storyType().trim().toUpperCase(Locale.ROOT);
        if (!VALID_TYPES.contains(type)) {
            throw new BusinessException("Loại tin 24h không hợp lệ");
        }

        String caption = req.caption() != null ? req.caption().trim() : null;
        if (caption != null && caption.length() > SocialSecurityLimits.MAX_STORY_CAPTION_LENGTH) {
            throw new BusinessException("Nội dung tin 24h không được vượt quá 280 ký tự");
        }

        String imageUrl = validateOptionalSupabaseUrl(req.imageUrl());
        if ((caption == null || caption.isBlank()) && imageUrl == null) {
            throw new BusinessException("Vui lòng nhập nội dung hoặc chọn ảnh cho tin 24h");
        }

        String bgTheme = (req.bgTheme() == null || !VALID_THEMES.contains(req.bgTheme().trim().toUpperCase(Locale.ROOT)))
                ? "WASHI_CRIMSON"
                : req.bgTheme().trim().toUpperCase(Locale.ROOT);

        Long id = repository.insertStory(authorId, type, caption, imageUrl, bgTheme, req.metadata());
        return repository.findStoryById(id, authorId)
                .orElseThrow(() -> new ResourceNotFoundException("Tin 24h", id));
    }

    @Transactional
    public Map<String, Object> markViewed(Long storyId, Long viewerId) {
        StoryMeta meta = repository.findMeta(storyId)
                .orElseThrow(() -> new ResourceNotFoundException("Tin 24h", storyId));
        if (meta.expiresAt() != null && meta.expiresAt().isBefore(OffsetDateTime.now())) {
            throw new ResourceNotFoundException("Tin 24h đã hết hạn");
        }
        int viewCount = repository.markViewed(storyId, viewerId);
        return Map.of("storyId", storyId, "viewCount", viewCount, "viewedByMe", true);
    }

    @Transactional
    public void deleteStory(Long storyId, Long userId, boolean isAdmin) {
        StoryMeta meta = repository.findMeta(storyId)
                .orElseThrow(() -> new ResourceNotFoundException("Tin 24h", storyId));
        if (!meta.authorId().equals(userId) && !isAdmin) {
            throw new AccessDeniedException("Bạn không có quyền xóa tin 24h này");
        }
        repository.deleteStory(storyId);
    }

    private String validateOptionalSupabaseUrl(String rawUrl) {
        if (rawUrl == null || rawUrl.isBlank()) return null;
        String trimmed = rawUrl.trim();
        URI uri;
        try {
            uri = URI.create(trimmed);
        } catch (Exception e) {
            throw new BusinessException("URL ảnh tin 24h không hợp lệ");
        }
        String allowedHost = null;
        try {
            allowedHost = URI.create(supabaseUrl.trim()).getHost();
        } catch (Exception ignored) {}
        if (!"https".equalsIgnoreCase(uri.getScheme())
                || uri.getHost() == null
                || (allowedHost != null && !uri.getHost().equalsIgnoreCase(allowedHost))) {
            throw new BusinessException("Chỉ chấp nhận ảnh đã tải lên hệ thống lưu trữ của NipponMaster");
        }
        return trimmed;
    }
}
