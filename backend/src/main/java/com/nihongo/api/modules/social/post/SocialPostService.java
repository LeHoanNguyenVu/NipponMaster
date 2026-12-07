package com.nihongo.api.modules.social.post;

import com.fasterxml.jackson.core.type.TypeReference;
import com.nihongo.api.common.exception.BusinessException;
import com.nihongo.api.common.exception.ResourceNotFoundException;
import com.nihongo.api.modules.reading.article.dto.ReadingArticleDtos.TokenDto;
import com.nihongo.api.modules.reading.article.service.JapaneseTokenizer;
import com.nihongo.api.modules.social.common.CursorPageDto;
import com.nihongo.api.modules.social.common.SocialCacheService;
import com.nihongo.api.modules.social.common.SocialRateLimiter;
import com.nihongo.api.modules.social.common.SocialSecurityLimits;
import com.nihongo.api.modules.social.notification.SocialNotificationService;
import com.nihongo.api.modules.social.post.SocialPostDtos.*;
import com.nihongo.api.modules.social.post.SocialPostRepository.CommentMeta;
import com.nihongo.api.modules.social.post.SocialPostRepository.PollMeta;
import com.nihongo.api.modules.social.post.SocialPostRepository.PostMeta;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

@Service
@RequiredArgsConstructor
public class SocialPostService {

    private static final Set<String> VALID_POST_TYPES = Set.of("TEXT", "QUESTION", "ACHIEVEMENT", "POLL", "RESOURCE_SHARE");
    private static final Set<String> VALID_JLPT = Set.of("STARTER", "N5", "N4", "N3", "N2", "N1");
    private static final Set<String> VALID_TOPICS = Set.of("QA", "STUDY_LOG", "TIP", "CULTURE", "MILESTONE");
    private static final Set<String> VALID_VISIBILITY = Set.of("PUBLIC", "FRIENDS");
    private static final Set<String> VALID_REACTIONS = Set.of("LIKE", "LOVE", "HAHA", "SAD", "WOW", "ANGRY");

    private final SocialPostRepository repository;
    private final JapaneseTokenizer japaneseTokenizer;
    private final SocialNotificationService notificationService;
    private final SocialRateLimiter rateLimiter;
    private final SocialCacheService cacheService;

    @Value("${supabase.url:https://bxqwarbeocbsfjieqbsq.supabase.co}")
    private String supabaseUrl = "https://bxqwarbeocbsfjieqbsq.supabase.co";

    @Transactional(readOnly = true)
    public CursorPageDto<PostResponseDto> getFeed(
            Long viewerId,
            boolean viewerIsAdmin,
            String tab,
            String jlptTag,
            String topicTag,
            String query,
            Long authorId,
            Long cursor,
            Integer limit
    ) {
        int safeLimit = SocialSecurityLimits.clampPageLimit(limit);
        boolean cacheable = cacheService != null
                && !viewerIsAdmin
                && cursor == null
                && authorId == null
                && (query == null || query.isBlank());
        if (cacheable) {
            String key = cacheService.feedKey(viewerId, tab, jlptTag, topicTag, safeLimit);
            return cacheService.getOrLoad(
                    key,
                    SocialCacheService.TTL_FEED_SEC,
                    new TypeReference<>() {},
                    () -> repository.findFeedPosts(viewerId, false, tab, jlptTag, topicTag, null, null, null, safeLimit)
            );
        }
        return repository.findFeedPosts(viewerId, viewerIsAdmin, tab, jlptTag, topicTag, query, authorId, cursor, safeLimit);
    }

    @Transactional(readOnly = true)
    public PostResponseDto getPostDetail(Long postId, Long viewerId, boolean viewerIsAdmin) {
        PostMeta meta = requireVisibleActivePost(postId, viewerId, viewerIsAdmin);
        return repository.findPostDetail(meta.id(), viewerId)
                .orElseThrow(() -> new ResourceNotFoundException("Bài viết", postId));
    }

    @Transactional
    public PostResponseDto createPost(Long authorId, CreatePostRequest req) {
        if (req == null) {
            throw new BusinessException("Dữ liệu bài viết không được để trống");
        }
        if (rateLimiter != null) {
            rateLimiter.checkLimit(
                    "post", authorId,
                    SocialSecurityLimits.RL_POST_MAX, SocialSecurityLimits.RL_POST_WINDOW_SEC,
                    "Bạn đăng bài quá nhanh. Vui lòng thử lại sau vài phút."
            );
        }
        String content = normalizeContent(req.getContent(), SocialSecurityLimits.MAX_POST_LENGTH, "Nội dung bài viết");
        String postType = normalizeEnum(req.getPostType(), VALID_POST_TYPES, "TEXT", "Loại bài viết");
        String jlptTag = normalizeOptionalEnum(req.getJlptTag(), VALID_JLPT, "Cấp độ JLPT");
        String topicTag = normalizeOptionalEnum(req.getTopicTag(), VALID_TOPICS, "Chủ đề");
        String visibility = normalizeEnum(req.getVisibility(), VALID_VISIBILITY, "PUBLIC", "Quyền hiển thị");
        List<MediaItemDto> media = validateMediaUrls(req.getMediaUrls());
        Map<String, Object> metadata = normalizePostMetadata(postType, req.getMetadata());

        Long id = repository.insertPost(authorId, postType, content, jlptTag, topicTag, visibility, media, metadata);
        if (cacheService != null) cacheService.evictUserFeed(authorId);
        return repository.findPostDetail(id, authorId)
                .orElseThrow(() -> new ResourceNotFoundException("Bài viết", id));
    }

    @Transactional
    public PollSummaryDto votePoll(Long postId, Long userId, boolean isAdmin, Integer optionIdx) {
        PostMeta postMeta = requireVisibleActivePost(postId, userId, isAdmin);
        PollMeta pollMeta = repository.findPollMeta(postId)
                .orElseThrow(() -> new ResourceNotFoundException("Bài viết", postId));
        if (!"POLL".equalsIgnoreCase(pollMeta.postType())) {
            throw new BusinessException("Bài viết này không phải là cuộc bình chọn");
        }
        Map<String, Object> meta = pollMeta.metadata() != null ? pollMeta.metadata() : Map.of();
        Object optsObj = meta.get("options");
        int optionCount = (optsObj instanceof List<?> list) ? list.size() : 0;
        if (optionIdx == null || optionIdx < 0 || optionIdx >= optionCount) {
            throw new BusinessException("Lựa chọn bình chọn không hợp lệ");
        }
        boolean quizMode = meta.get("correctOptionIdx") instanceof Number;
        Optional<Integer> existingVote = repository.findUserPollVote(postId, userId);
        if (quizMode && existingVote.isPresent() && !existingVote.get().equals(optionIdx)) {
            throw new BusinessException("Mini-quiz chỉ được chọn đáp án 1 lần");
        }
        repository.upsertPollVote(postId, userId, optionIdx);
        if (cacheService != null) cacheService.evictUserFeed(userId);
        return repository.buildPollSummary(postId, meta, userId, postMeta.authorId().equals(userId));
    }

    @Transactional
    public PostResponseDto updatePost(Long postId, Long userId, UpdatePostRequest req) {
        PostMeta meta = requireActivePost(postId);
        if (!meta.authorId().equals(userId)) {
            throw new AccessDeniedException("Chỉ tác giả mới có quyền chỉnh sửa bài viết");
        }
        String content = normalizeContent(req != null ? req.getContent() : null, SocialSecurityLimits.MAX_POST_LENGTH, "Nội dung bài viết");
        String jlptTag = normalizeOptionalEnum(req.getJlptTag(), VALID_JLPT, "Cấp độ JLPT");
        String topicTag = normalizeOptionalEnum(req.getTopicTag(), VALID_TOPICS, "Chủ đề");
        String visibility = normalizeEnum(req.getVisibility(), VALID_VISIBILITY, meta.visibility(), "Quyền hiển thị");

        repository.updatePost(postId, content, jlptTag, topicTag, visibility);
        if (cacheService != null) cacheService.evictUserFeed(userId);
        return repository.findPostDetail(postId, userId)
                .orElseThrow(() -> new ResourceNotFoundException("Bài viết", postId));
    }

    @Transactional
    public void deletePost(Long postId, Long userId, boolean isAdmin) {
        PostMeta meta = requireActivePost(postId);
        if (!meta.authorId().equals(userId) && !isAdmin) {
            throw new AccessDeniedException("Bạn không có quyền xóa bài viết này");
        }
        repository.softDeletePost(postId);
        if (cacheService != null) {
            cacheService.evictUserFeed(userId);
            cacheService.evictUserFeed(meta.authorId());
        }
    }

    @Transactional
    public ReactionResultDto reactToPost(Long postId, Long userId, boolean isAdmin, String rawType) {
        PostMeta postMeta = requireVisibleActivePost(postId, userId, isAdmin);
        String normalized = null;
        if (rawType != null && !rawType.isBlank()) {
            normalized = rawType.trim().toUpperCase(Locale.ROOT);
            if (!VALID_REACTIONS.contains(normalized)) {
                throw new BusinessException("Loại cảm xúc không hợp lệ (chỉ hỗ trợ LIKE, LOVE, HAHA, SAD, WOW, ANGRY)");
            }
        }
        ReactionResultDto result = repository.setReaction(postId, userId, normalized);
        if (cacheService != null) cacheService.evictUserFeed(userId);
        if (result.getMyReaction() != null && notificationService != null) {
            notificationService.notifySafely(
                    postMeta.authorId(),
                    userId,
                    "POST_REACTION",
                    "POST",
                    postId,
                    postMeta.content()
            );
        }
        return result;
    }

    @Transactional
    public SaveResultDto toggleSavePost(Long postId, Long userId, boolean isAdmin) {
        requireVisibleActivePost(postId, userId, isAdmin);
        boolean saved = repository.toggleSavePost(postId, userId);
        if (cacheService != null) cacheService.evictUserFeed(userId);
        return new SaveResultDto(postId, saved);
    }

    @Transactional(readOnly = true)
    public CursorPageDto<CommentDto> getComments(Long postId, Long viewerId, boolean viewerIsAdmin, Long cursor, Integer limit) {
        PostMeta meta = requireVisibleActivePost(postId, viewerId, viewerIsAdmin);
        int safeLimit = SocialSecurityLimits.clampPageLimit(limit != null ? limit : 20);
        return repository.findComments(postId, meta.authorId(), viewerId, viewerIsAdmin, cursor, safeLimit);
    }

    @Transactional
    public CommentDto createComment(Long postId, Long authorId, boolean isAdmin, CreateCommentRequest req) {
        if (rateLimiter != null) {
            rateLimiter.checkLimit(
                    "comment", authorId,
                    SocialSecurityLimits.RL_COMMENT_MAX, SocialSecurityLimits.RL_COMMENT_WINDOW_SEC,
                    "Bạn bình luận quá nhanh. Vui lòng chờ giây lát."
            );
        }
        PostMeta postMeta = requireVisibleActivePost(postId, authorId, isAdmin);
        String content = normalizeContent(req != null ? req.getContent() : null, SocialSecurityLimits.MAX_COMMENT_LENGTH, "Nội dung bình luận");

        Long normalizedParentId = null;
        Long parentAuthorId = null;
        if (req.getParentId() != null) {
            CommentMeta parent = repository.findCommentMeta(req.getParentId())
                    .orElseThrow(() -> new ResourceNotFoundException("Bình luận gốc", req.getParentId()));
            if (!"ACTIVE".equals(parent.status()) || !parent.postId().equals(postId)) {
                throw new BusinessException("Bình luận gốc không hợp lệ hoặc đã bị xóa");
            }
            // Giữ phẳng tối đa 2 cấp như Facebook: reply của reply tự quy về comment gốc
            normalizedParentId = (parent.parentId() != null) ? parent.parentId() : parent.id();
            parentAuthorId = parent.authorId();
        }
        CommentDto created = repository.insertComment(postId, postMeta.authorId(), authorId, normalizedParentId, content, isAdmin);
        if (cacheService != null) cacheService.evictUserFeed(authorId);
        if (notificationService != null) {
            if (parentAuthorId != null) {
                notificationService.notifySafely(parentAuthorId, authorId, "COMMENT_REPLY", "POST", postId, content);
            }
            if (parentAuthorId == null || !parentAuthorId.equals(postMeta.authorId())) {
                notificationService.notifySafely(postMeta.authorId(), authorId, "POST_COMMENT", "POST", postId, content);
            }
        }
        return created;
    }

    @Transactional
    public void deleteComment(Long commentId, Long userId, boolean isAdmin) {
        CommentMeta meta = repository.findCommentMeta(commentId)
                .orElseThrow(() -> new ResourceNotFoundException("Bình luận", commentId));
        if (!"ACTIVE".equals(meta.status())) {
            return;
        }
        if (!meta.authorId().equals(userId) && !meta.postAuthorId().equals(userId) && !isAdmin) {
            throw new AccessDeniedException("Bạn không có quyền xóa bình luận này");
        }
        repository.softDeleteComment(commentId, meta.postId());
    }

    @Transactional(readOnly = true)
    public FuriganaResponseDto generateFurigana(Long postId, Long viewerId, boolean viewerIsAdmin) {
        PostMeta meta = requireVisibleActivePost(postId, viewerId, viewerIsAdmin);
        String[] rawLines = meta.content().split("\\r?\\n", -1);
        List<List<FuriganaTokenDto>> lines = new ArrayList<>(rawLines.length);

        for (String line : rawLines) {
            if (line.isBlank()) {
                lines.add(List.of());
                continue;
            }
            List<TokenDto> tokens = japaneseTokenizer.tokenize(line);
            List<FuriganaTokenDto> lineTokens = new ArrayList<>(tokens.size());
            for (TokenDto tk : tokens) {
                String surface = tk.getS();
                String reading = containsKanji(surface) ? tk.getR() : null;
                if (reading != null && reading.equals(surface)) {
                    reading = null;
                }
                lineTokens.add(new FuriganaTokenDto(surface, reading));
            }
            lines.add(lineTokens);
        }
        return new FuriganaResponseDto(postId, lines);
    }

    private PostMeta requireActivePost(Long postId) {
        PostMeta meta = repository.findPostMeta(postId)
                .orElseThrow(() -> new ResourceNotFoundException("Bài viết", postId));
        if (!"ACTIVE".equals(meta.status())) {
            throw new ResourceNotFoundException("Bài viết", postId);
        }
        return meta;
    }

    private PostMeta requireVisibleActivePost(Long postId, Long viewerId, boolean viewerIsAdmin) {
        PostMeta meta = requireActivePost(postId);
        if (!viewerIsAdmin && !meta.authorId().equals(viewerId)) {
            if (repository.isBlockedBetween(viewerId, meta.authorId())) {
                throw new AccessDeniedException("Bạn không có quyền xem bài viết này");
            }
            if ("FRIENDS".equals(meta.visibility()) && !repository.areFriends(viewerId, meta.authorId())) {
                throw new AccessDeniedException("Bài viết này chỉ hiển thị với bạn bè");
            }
        }
        return meta;
    }

    private Map<String, Object> normalizePostMetadata(String postType, Map<String, Object> rawMeta) {
        if ("POLL".equals(postType)) {
            if (rawMeta == null) {
                throw new BusinessException("Cuộc bình chọn cần từ 2 đến 4 phương án");
            }
            Object rawOpts = rawMeta.get("options");
            if (!(rawOpts instanceof List<?> list) || list.size() < 2 || list.size() > 4) {
                throw new BusinessException("Cuộc bình chọn phải có từ 2 đến 4 phương án");
            }
            List<Map<String, Object>> normalizedOpts = new ArrayList<>();
            int idx = 0;
            for (Object item : list) {
                String text = null;
                if (item instanceof Map<?, ?> m && m.get("text") != null) {
                    text = String.valueOf(m.get("text")).trim();
                } else if (item != null) {
                    text = String.valueOf(item).trim();
                }
                if (text == null || text.isEmpty()) {
                    throw new BusinessException("Nội dung phương án bình chọn không được để trống");
                }
                if (text.length() > 140) {
                    text = text.substring(0, 140);
                }
                Map<String, Object> optMap = new LinkedHashMap<>();
                optMap.put("idx", idx++);
                optMap.put("text", text);
                normalizedOpts.add(optMap);
            }
            Map<String, Object> clean = new LinkedHashMap<>();
            if (rawMeta.get("question") != null && !String.valueOf(rawMeta.get("question")).isBlank()) {
                String q = String.valueOf(rawMeta.get("question")).trim();
                clean.put("question", q.length() > 240 ? q.substring(0, 240) : q);
            }
            clean.put("options", normalizedOpts);
            if (rawMeta.get("correctOptionIdx") instanceof Number n) {
                int corr = n.intValue();
                if (corr < 0 || corr >= normalizedOpts.size()) {
                    throw new BusinessException("Chỉ số đáp án đúng không hợp lệ");
                }
                clean.put("correctOptionIdx", corr);
            }
            return clean;
        }
        if ("RESOURCE_SHARE".equals(postType) && rawMeta != null) {
            Map<String, Object> clean = new LinkedHashMap<>();
            copyShortString(rawMeta, clean, "resourceType", 32);
            copyShortString(rawMeta, clean, "title", 200);
            copyShortString(rawMeta, clean, "subtitle", 240);
            copyShortString(rawMeta, clean, "jlptLevel", 16);
            Object rid = rawMeta.get("resourceId");
            if (rid instanceof Number || (rid instanceof String s && s.length() <= 64)) {
                clean.put("resourceId", rid);
            }
            return clean;
        }
        return Map.of();
    }

    private static void copyShortString(Map<String, Object> src, Map<String, Object> dst, String key, int maxLen) {
        Object val = src.get(key);
        if (val != null) {
            String s = String.valueOf(val).trim();
            if (!s.isEmpty()) {
                dst.put(key, s.length() > maxLen ? s.substring(0, maxLen) : s);
            }
        }
    }

    private String normalizeContent(String raw, int maxLen, String label) {
        if (raw == null || raw.trim().isEmpty()) {
            throw new BusinessException(label + " không được để trống");
        }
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

    private List<MediaItemDto> validateMediaUrls(List<MediaItemDto> rawList) {
        if (rawList == null || rawList.isEmpty()) return List.of();
        if (rawList.size() > SocialSecurityLimits.MAX_POST_IMAGES) {
            throw new BusinessException("Mỗi bài viết chỉ được đính kèm tối đa " + SocialSecurityLimits.MAX_POST_IMAGES + " ảnh");
        }
        List<MediaItemDto> clean = new ArrayList<>(rawList.size());
        for (MediaItemDto item : rawList) {
            if (item == null || item.getUrl() == null || item.getUrl().isBlank()) {
                throw new BusinessException("URL hình ảnh không hợp lệ");
            }
            String url = SocialSecurityLimits.validateSupabasePublicUrl(
                    item.getUrl(), supabaseUrl, "URL hình ảnh", "social-media"
            );
            clean.add(MediaItemDto.builder()
                    .url(url)
                    .width(item.getWidth())
                    .height(item.getHeight())
                    .alt(item.getAlt() != null && item.getAlt().length() > 160 ? item.getAlt().substring(0, 160) : item.getAlt())
                    .build());
        }
        return clean;
    }

    static boolean containsKanji(String text) {
        if (text == null) return false;
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            if ((c >= '\u4E00' && c <= '\u9FAF') || (c >= '\u3400' && c <= '\u4DBF')) {
                return true;
            }
        }
        return false;
    }
}
