package com.nihongo.api.modules.social.post;

import com.nihongo.api.common.exception.BusinessException;
import com.nihongo.api.common.exception.ResourceNotFoundException;
import com.nihongo.api.modules.reading.article.dto.ReadingArticleDtos.TokenDto;
import com.nihongo.api.modules.reading.article.service.JapaneseTokenizer;
import com.nihongo.api.modules.social.common.CursorPageDto;
import com.nihongo.api.modules.social.common.SocialSecurityLimits;
import com.nihongo.api.modules.social.post.SocialPostDtos.*;
import com.nihongo.api.modules.social.post.SocialPostRepository.CommentMeta;
import com.nihongo.api.modules.social.post.SocialPostRepository.PostMeta;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.net.URI;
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
        String content = normalizeContent(req.getContent(), SocialSecurityLimits.MAX_POST_LENGTH, "Nội dung bài viết");
        String postType = normalizeEnum(req.getPostType(), VALID_POST_TYPES, "TEXT", "Loại bài viết");
        String jlptTag = normalizeOptionalEnum(req.getJlptTag(), VALID_JLPT, "Cấp độ JLPT");
        String topicTag = normalizeOptionalEnum(req.getTopicTag(), VALID_TOPICS, "Chủ đề");
        String visibility = normalizeEnum(req.getVisibility(), VALID_VISIBILITY, "PUBLIC", "Quyền hiển thị");
        List<MediaItemDto> media = validateMediaUrls(req.getMediaUrls());

        Long id = repository.insertPost(authorId, postType, content, jlptTag, topicTag, visibility, media, req.getMetadata());
        return repository.findPostDetail(id, authorId)
                .orElseThrow(() -> new ResourceNotFoundException("Bài viết", id));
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
    }

    @Transactional
    public ReactionResultDto reactToPost(Long postId, Long userId, boolean isAdmin, String rawType) {
        requireVisibleActivePost(postId, userId, isAdmin);
        String normalized = null;
        if (rawType != null && !rawType.isBlank()) {
            normalized = rawType.trim().toUpperCase(Locale.ROOT);
            if (!VALID_REACTIONS.contains(normalized)) {
                throw new BusinessException("Loại cảm xúc không hợp lệ (chỉ hỗ trợ LIKE, LOVE, HAHA, SAD, WOW, ANGRY)");
            }
        }
        return repository.setReaction(postId, userId, normalized);
    }

    @Transactional
    public SaveResultDto toggleSavePost(Long postId, Long userId, boolean isAdmin) {
        requireVisibleActivePost(postId, userId, isAdmin);
        boolean saved = repository.toggleSavePost(postId, userId);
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
        PostMeta postMeta = requireVisibleActivePost(postId, authorId, isAdmin);
        String content = normalizeContent(req != null ? req.getContent() : null, SocialSecurityLimits.MAX_COMMENT_LENGTH, "Nội dung bình luận");

        Long normalizedParentId = null;
        if (req.getParentId() != null) {
            CommentMeta parent = repository.findCommentMeta(req.getParentId())
                    .orElseThrow(() -> new ResourceNotFoundException("Bình luận gốc", req.getParentId()));
            if (!"ACTIVE".equals(parent.status()) || !parent.postId().equals(postId)) {
                throw new BusinessException("Bình luận gốc không hợp lệ hoặc đã bị xóa");
            }
            // Giữ phẳng tối đa 2 cấp như Facebook: reply của reply tự quy về comment gốc
            normalizedParentId = (parent.parentId() != null) ? parent.parentId() : parent.id();
        }
        return repository.insertComment(postId, postMeta.authorId(), authorId, normalizedParentId, content, isAdmin);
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
        String allowedHost = extractHost(supabaseUrl);
        List<MediaItemDto> clean = new ArrayList<>(rawList.size());
        for (MediaItemDto item : rawList) {
            if (item == null || item.getUrl() == null || item.getUrl().isBlank()) {
                throw new BusinessException("URL hình ảnh không hợp lệ");
            }
            String url = item.getUrl().trim();
            URI uri;
            try {
                uri = URI.create(url);
            } catch (Exception e) {
                throw new BusinessException("URL hình ảnh không đúng định dạng");
            }
            if (!"https".equalsIgnoreCase(uri.getScheme())
                    || uri.getHost() == null
                    || (allowedHost != null && !uri.getHost().equalsIgnoreCase(allowedHost))) {
                throw new BusinessException("Chỉ chấp nhận ảnh đã tải lên hệ thống lưu trữ của NipponMaster");
            }
            clean.add(MediaItemDto.builder()
                    .url(url)
                    .width(item.getWidth())
                    .height(item.getHeight())
                    .alt(item.getAlt() != null && item.getAlt().length() > 160 ? item.getAlt().substring(0, 160) : item.getAlt())
                    .build());
        }
        return clean;
    }

    private static String extractHost(String baseUrl) {
        try {
            return baseUrl == null || baseUrl.isBlank() ? null : URI.create(baseUrl.trim()).getHost();
        } catch (Exception e) {
            return null;
        }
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
