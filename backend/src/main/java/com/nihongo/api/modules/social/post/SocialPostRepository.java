package com.nihongo.api.modules.social.post;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.nihongo.api.modules.social.common.CursorPageDto;
import com.nihongo.api.modules.social.post.SocialPostDtos.*;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.OffsetDateTime;
import java.util.*;

/**
 * Truy vấn JDBC tối ưu cho News Feed, Reactions, Comments 2 cấp và Bookmarks (tránh N+1 query).
 */
@Slf4j
@Repository
@RequiredArgsConstructor
public class SocialPostRepository {

    private final JdbcTemplate jdbc;
    private final ObjectMapper objectMapper;

    public record PostMeta(Long id, Long authorId, String visibility, String status, String content) {
    }

    public record CommentMeta(Long id, Long postId, Long authorId, Long postAuthorId, Long parentId, String status) {
    }

    public record PollMeta(Long postId, String postType, Map<String, Object> metadata) {
    }

    public CursorPageDto<PostResponseDto> findFeedPosts(
            Long viewerId,
            boolean viewerIsAdmin,
            String tab,
            String jlptTag,
            String topicTag,
            String query,
            Long authorId,
            Long cursor,
            int limit
    ) {
        StringBuilder sql = new StringBuilder("""
                SELECT p.id, p.author_id, p.post_type, p.content, p.jlpt_tag, p.topic_tag,
                       p.visibility, p.media_urls::text AS media_json, p.metadata::text AS meta_json,
                       p.reaction_count, p.comment_count, p.is_pinned, p.created_at, p.updated_at,
                       u.full_name, u.avatar_url, u.jlpt_level, u.role
                FROM social_posts p
                JOIN users u ON u.id = p.author_id
                """);
        List<Object> params = new ArrayList<>();

        boolean savedTab = "SAVED".equalsIgnoreCase(tab);
        if (savedTab) {
            sql.append(" JOIN social_saved_posts sp ON sp.post_id = p.id AND sp.user_id = ? ");
            params.add(viewerId);
        }

        sql.append(" WHERE p.status = 'ACTIVE' ");

        // Ẩn bài viết từ người đã bị chặn hoặc đã chặn mình (2 chiều)
        if (!viewerIsAdmin) {
            sql.append("""
                     AND NOT EXISTS (
                        SELECT 1 FROM social_friendships fb
                        WHERE fb.status = 'BLOCKED'
                          AND ((fb.requester_id = ? AND fb.addressee_id = p.author_id)
                            OR (fb.addressee_id = ? AND fb.requester_id = p.author_id))
                     )
                    """);
            params.add(viewerId);
            params.add(viewerId);

            // Visibility guard: PUBLIC hoặc chính chủ hoặc bạn bè ACCEPTED
            sql.append("""
                     AND (
                        p.visibility = 'PUBLIC'
                        OR p.author_id = ?
                        OR EXISTS (
                            SELECT 1 FROM social_friendships ff
                            WHERE ff.status = 'ACCEPTED'
                              AND ((ff.requester_id = ? AND ff.addressee_id = p.author_id)
                                OR (ff.addressee_id = ? AND ff.requester_id = p.author_id))
                        )
                     )
                    """);
            params.add(viewerId);
            params.add(viewerId);
            params.add(viewerId);
        }

        if ("FRIENDS".equalsIgnoreCase(tab)) {
            sql.append("""
                     AND (
                        p.author_id = ?
                        OR EXISTS (
                            SELECT 1 FROM social_friendships ff2
                            WHERE ff2.status = 'ACCEPTED'
                              AND ((ff2.requester_id = ? AND ff2.addressee_id = p.author_id)
                                OR (ff2.addressee_id = ? AND ff2.requester_id = p.author_id))
                        )
                     )
                    """);
            params.add(viewerId);
            params.add(viewerId);
            params.add(viewerId);
        }
        if (authorId != null) {
            sql.append(" AND p.author_id = ? ");
            params.add(authorId);
        }
        if (jlptTag != null && !jlptTag.isBlank()) {
            sql.append(" AND p.jlpt_tag = ? ");
            params.add(jlptTag.trim().toUpperCase(Locale.ROOT));
        }
        if (topicTag != null && !topicTag.isBlank()) {
            sql.append(" AND p.topic_tag = ? ");
            params.add(topicTag.trim().toUpperCase(Locale.ROOT));
        }
        if (query != null && !query.isBlank()) {
            sql.append(" AND (p.content ILIKE ? OR u.full_name ILIKE ?) ");
            String like = "%" + query.trim() + "%";
            params.add(like);
            params.add(like);
        }

        if (cursor != null) {
            if (!savedTab) {
                sql.append(" AND p.is_pinned = FALSE ");
            }
            sql.append(" AND p.id < ? ");
            params.add(cursor);
        }

        if (savedTab) {
            sql.append(" ORDER BY p.id DESC LIMIT ? ");
        } else if (cursor == null) {
            sql.append(" ORDER BY p.is_pinned DESC, p.id DESC LIMIT ? ");
        } else {
            sql.append(" ORDER BY p.id DESC LIMIT ? ");
        }
        params.add(limit + 1);

        List<PostResponseDto> rows = jdbc.query(sql.toString(), (rs, i) -> mapPostRow(rs, viewerId), params.toArray());
        boolean hasMore = rows.size() > limit;
        List<PostResponseDto> page = hasMore ? new ArrayList<>(rows.subList(0, limit)) : rows;

        enrichPostsBatch(page, viewerId);

        Long nextCursor = null;
        if (hasMore && !page.isEmpty()) {
            // Ưu tiên ID nhỏ nhất trong các bài không ghim để trang sau không bị nhảy qua bài mới
            nextCursor = page.stream()
                    .filter(p -> savedTab || !p.isPinned())
                    .map(PostResponseDto::getId)
                    .min(Long::compareTo)
                    .orElse(page.get(page.size() - 1).getId());
        }
        return CursorPageDto.of(page, nextCursor, hasMore);
    }

    public Optional<PostResponseDto> findPostDetail(Long postId, Long viewerId) {
        List<PostResponseDto> list = jdbc.query("""
                SELECT p.id, p.author_id, p.post_type, p.content, p.jlpt_tag, p.topic_tag,
                       p.visibility, p.media_urls::text AS media_json, p.metadata::text AS meta_json,
                       p.reaction_count, p.comment_count, p.is_pinned, p.created_at, p.updated_at,
                       u.full_name, u.avatar_url, u.jlpt_level, u.role
                FROM social_posts p
                JOIN users u ON u.id = p.author_id
                WHERE p.id = ? AND p.status = 'ACTIVE'
                """, (rs, i) -> mapPostRow(rs, viewerId), postId);
        if (list.isEmpty()) return Optional.empty();
        enrichPostsBatch(list, viewerId);
        return Optional.of(list.get(0));
    }

    public Optional<PostMeta> findPostMeta(Long postId) {
        List<PostMeta> list = jdbc.query("""
                SELECT id, author_id, visibility, status, content
                FROM social_posts
                WHERE id = ?
                """,
                (rs, i) -> new PostMeta(
                        rs.getLong("id"),
                        rs.getLong("author_id"),
                        rs.getString("visibility"),
                        rs.getString("status"),
                        rs.getString("content")
                ),
                postId);
        return list.isEmpty() ? Optional.empty() : Optional.of(list.get(0));
    }

    public Optional<PollMeta> findPollMeta(Long postId) {
        List<PollMeta> list = jdbc.query("""
                SELECT id, post_type, metadata::text AS meta_json
                FROM social_posts
                WHERE id = ? AND status = 'ACTIVE'
                """,
                (rs, i) -> new PollMeta(
                        rs.getLong("id"),
                        rs.getString("post_type"),
                        fromJsonMap(rs.getString("meta_json"))
                ),
                postId);
        return list.isEmpty() ? Optional.empty() : Optional.of(list.get(0));
    }

    public Optional<Integer> findUserPollVote(Long postId, Long userId) {
        List<Integer> list = jdbc.queryForList(
                "SELECT option_idx FROM social_poll_votes WHERE post_id = ? AND user_id = ?",
                Integer.class,
                postId,
                userId
        );
        return list.isEmpty() ? Optional.empty() : Optional.of(list.get(0));
    }

    public void upsertPollVote(Long postId, Long userId, int optionIdx) {
        jdbc.update("""
                INSERT INTO social_poll_votes (post_id, user_id, option_idx)
                VALUES (?, ?, ?)
                ON CONFLICT (post_id, user_id)
                DO UPDATE SET option_idx = EXCLUDED.option_idx, created_at = NOW()
                """, postId, userId, optionIdx);
    }

    public PollSummaryDto buildPollSummary(Long postId, Map<String, Object> metadata, Long viewerId, boolean viewerIsOwner) {
        Map<Integer, Integer> counts = new HashMap<>();
        jdbc.query(
                "SELECT option_idx, COUNT(*) AS cnt FROM social_poll_votes WHERE post_id = ? GROUP BY option_idx",
                rs -> {
                    counts.put(rs.getInt("option_idx"), rs.getInt("cnt"));
                },
                postId
        );
        Integer myVote = findUserPollVote(postId, viewerId).orElse(null);
        return assemblePollSummary(metadata, counts, myVote, viewerIsOwner);
    }

    public boolean areFriends(Long userA, Long userB) {
        if (userA == null || userB == null || userA.equals(userB)) return false;
        Integer cnt = jdbc.queryForObject("""
                SELECT COUNT(*) FROM social_friendships
                WHERE status = 'ACCEPTED'
                  AND ((requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?))
                """, Integer.class, userA, userB, userB, userA);
        return cnt != null && cnt > 0;
    }

    public boolean isBlockedBetween(Long userA, Long userB) {
        if (userA == null || userB == null || userA.equals(userB)) return false;
        Integer cnt = jdbc.queryForObject("""
                SELECT COUNT(*) FROM social_friendships
                WHERE status = 'BLOCKED'
                  AND ((requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?))
                """, Integer.class, userA, userB, userB, userA);
        return cnt != null && cnt > 0;
    }

    public Long insertPost(
            Long authorId,
            String postType,
            String content,
            String jlptTag,
            String topicTag,
            String visibility,
            List<MediaItemDto> mediaUrls,
            Map<String, Object> metadata
    ) {
        return jdbc.queryForObject("""
                INSERT INTO social_posts (author_id, post_type, content, jlpt_tag, topic_tag, visibility, media_urls, metadata)
                VALUES (?, ?, ?, ?, ?, ?, ?::jsonb, ?::jsonb)
                RETURNING id
                """,
                Long.class,
                authorId,
                postType,
                content,
                jlptTag,
                topicTag,
                visibility,
                toJson(mediaUrls == null ? List.of() : mediaUrls),
                toJson(metadata == null ? Map.of() : metadata)
        );
    }

    public void updatePost(Long postId, String content, String jlptTag, String topicTag, String visibility) {
        jdbc.update("""
                UPDATE social_posts
                SET content = ?, jlpt_tag = ?, topic_tag = ?, visibility = ?, updated_at = NOW()
                WHERE id = ?
                """, content, jlptTag, topicTag, visibility, postId);
    }

    public void softDeletePost(Long postId) {
        jdbc.update("UPDATE social_posts SET status = 'DELETED', updated_at = NOW() WHERE id = ?", postId);
    }

    public ReactionResultDto setReaction(Long postId, Long userId, String type) {
        if (type == null) {
            jdbc.update("DELETE FROM social_post_reactions WHERE post_id = ? AND user_id = ?", postId, userId);
        } else {
            // Nếu bấm lại đúng loại đang chọn -> toggle gỡ bỏ; khác loại -> đổi loại
            List<String> existing = jdbc.queryForList(
                    "SELECT reaction_type FROM social_post_reactions WHERE post_id = ? AND user_id = ?",
                    String.class, postId, userId
            );
            if (!existing.isEmpty() && type.equals(existing.get(0))) {
                jdbc.update("DELETE FROM social_post_reactions WHERE post_id = ? AND user_id = ?", postId, userId);
                type = null;
            } else {
                jdbc.update("""
                        INSERT INTO social_post_reactions (post_id, user_id, reaction_type)
                        VALUES (?, ?, ?)
                        ON CONFLICT (post_id, user_id)
                        DO UPDATE SET reaction_type = EXCLUDED.reaction_type, created_at = NOW()
                        """, postId, userId, type);
            }
        }

        Map<String, Integer> counts = fetchReactionCountsForPost(postId);
        int total = counts.values().stream().mapToInt(Integer::intValue).sum();
        jdbc.update("UPDATE social_posts SET reaction_count = ? WHERE id = ?", total, postId);

        return ReactionResultDto.builder()
                .postId(postId)
                .myReaction(type)
                .reactionCount(total)
                .reactionCounts(counts)
                .build();
    }

    public boolean toggleSavePost(Long postId, Long userId) {
        int deleted = jdbc.update("DELETE FROM social_saved_posts WHERE post_id = ? AND user_id = ?", postId, userId);
        if (deleted > 0) {
            return false;
        }
        jdbc.update("""
                INSERT INTO social_saved_posts (user_id, post_id)
                VALUES (?, ?)
                ON CONFLICT (user_id, post_id) DO NOTHING
                """, userId, postId);
        return true;
    }

    public CursorPageDto<CommentDto> findComments(
            Long postId,
            Long postAuthorId,
            Long viewerId,
            boolean viewerIsAdmin,
            Long cursor,
            int limit
    ) {
        StringBuilder sql = new StringBuilder("""
                SELECT c.id, c.post_id, c.parent_id, c.author_id, c.content, c.created_at,
                       u.full_name, u.avatar_url, u.jlpt_level, u.role
                FROM social_post_comments c
                JOIN users u ON u.id = c.author_id
                WHERE c.post_id = ? AND c.parent_id IS NULL AND c.status = 'ACTIVE'
                """);
        List<Object> params = new ArrayList<>();
        params.add(postId);
        if (cursor != null) {
            sql.append(" AND c.id > ? ");
            params.add(cursor);
        }
        sql.append(" ORDER BY c.id ASC LIMIT ? ");
        params.add(limit + 1);

        List<CommentDto> roots = jdbc.query(sql.toString(),
                (rs, i) -> mapCommentRow(rs, viewerId, postAuthorId, viewerIsAdmin),
                params.toArray());

        boolean hasMore = roots.size() > limit;
        List<CommentDto> page = hasMore ? new ArrayList<>(roots.subList(0, limit)) : roots;

        if (!page.isEmpty()) {
            List<Long> rootIds = page.stream().map(CommentDto::getId).toList();
            String placeholders = String.join(",", Collections.nCopies(rootIds.size(), "?"));
            List<CommentDto> replies = jdbc.query(
                    """
                    SELECT c.id, c.post_id, c.parent_id, c.author_id, c.content, c.created_at,
                           u.full_name, u.avatar_url, u.jlpt_level, u.role
                    FROM social_post_comments c
                    JOIN users u ON u.id = c.author_id
                    WHERE c.parent_id IN (%s) AND c.status = 'ACTIVE'
                    ORDER BY c.id ASC
                    """.formatted(placeholders),
                    (rs, i) -> mapCommentRow(rs, viewerId, postAuthorId, viewerIsAdmin),
                    rootIds.toArray()
            );

            Map<Long, List<CommentDto>> byParent = new HashMap<>();
            for (CommentDto r : replies) {
                byParent.computeIfAbsent(r.getParentId(), k -> new ArrayList<>()).add(r);
            }
            for (CommentDto root : page) {
                root.setReplies(byParent.getOrDefault(root.getId(), List.of()));
            }
        }

        Long nextCursor = (hasMore && !page.isEmpty()) ? page.get(page.size() - 1).getId() : null;
        return CursorPageDto.of(page, nextCursor, hasMore);
    }

    public CommentDto insertComment(Long postId, Long postAuthorId, Long authorId, Long parentId, String content, boolean viewerIsAdmin) {
        Long id = jdbc.queryForObject("""
                INSERT INTO social_post_comments (post_id, author_id, parent_id, content)
                VALUES (?, ?, ?, ?)
                RETURNING id
                """, Long.class, postId, authorId, parentId, content);
        recomputeCommentCount(postId);

        return jdbc.queryForObject("""
                SELECT c.id, c.post_id, c.parent_id, c.author_id, c.content, c.created_at,
                       u.full_name, u.avatar_url, u.jlpt_level, u.role
                FROM social_post_comments c
                JOIN users u ON u.id = c.author_id
                WHERE c.id = ?
                """, (rs, i) -> mapCommentRow(rs, authorId, postAuthorId, viewerIsAdmin), id);
    }

    public Optional<CommentMeta> findCommentMeta(Long commentId) {
        List<CommentMeta> list = jdbc.query("""
                SELECT c.id, c.post_id, c.author_id, p.author_id AS post_author_id, c.parent_id, c.status
                FROM social_post_comments c
                JOIN social_posts p ON p.id = c.post_id
                WHERE c.id = ?
                """,
                (rs, i) -> new CommentMeta(
                        rs.getLong("id"),
                        rs.getLong("post_id"),
                        rs.getLong("author_id"),
                        rs.getLong("post_author_id"),
                        rs.getObject("parent_id", Long.class),
                        rs.getString("status")
                ),
                commentId);
        return list.isEmpty() ? Optional.empty() : Optional.of(list.get(0));
    }

    public void softDeleteComment(Long commentId, Long postId) {
        jdbc.update("UPDATE social_post_comments SET status = 'DELETED' WHERE id = ? OR parent_id = ?", commentId, commentId);
        recomputeCommentCount(postId);
    }

    private void recomputeCommentCount(Long postId) {
        jdbc.update("""
                UPDATE social_posts
                SET comment_count = (
                    SELECT COUNT(*) FROM social_post_comments WHERE post_id = ? AND status = 'ACTIVE'
                )
                WHERE id = ?
                """, postId, postId);
    }

    private void enrichPostsBatch(List<PostResponseDto> posts, Long viewerId) {
        if (posts.isEmpty()) return;
        List<Long> ids = posts.stream().map(PostResponseDto::getId).toList();
        String placeholders = String.join(",", Collections.nCopies(ids.size(), "?"));

        Map<Long, Map<String, Integer>> countsByPost = new HashMap<>();
        jdbc.query(
                "SELECT post_id, reaction_type, COUNT(*) AS cnt FROM social_post_reactions WHERE post_id IN (%s) GROUP BY post_id, reaction_type".formatted(placeholders),
                rs -> {
                    long pid = rs.getLong("post_id");
                    String type = rs.getString("reaction_type");
                    int cnt = rs.getInt("cnt");
                    countsByPost.computeIfAbsent(pid, k -> new LinkedHashMap<>()).put(type, cnt);
                },
                ids.toArray()
        );

        Map<Long, String> myReactions = new HashMap<>();
        List<Object> myParams = new ArrayList<>();
        myParams.add(viewerId);
        myParams.addAll(ids);
        jdbc.query(
                "SELECT post_id, reaction_type FROM social_post_reactions WHERE user_id = ? AND post_id IN (%s)".formatted(placeholders),
                rs -> {
                    myReactions.put(rs.getLong("post_id"), rs.getString("reaction_type"));
                },
                myParams.toArray()
        );

        Set<Long> savedIds = new HashSet<>();
        jdbc.query(
                "SELECT post_id FROM social_saved_posts WHERE user_id = ? AND post_id IN (%s)".formatted(placeholders),
                rs -> {
                    savedIds.add(rs.getLong("post_id"));
                },
                myParams.toArray()
        );

        for (PostResponseDto p : posts) {
            p.setReactionCounts(countsByPost.getOrDefault(p.getId(), Map.of()));
            p.setMyReaction(myReactions.get(p.getId()));
            p.setSaved(savedIds.contains(p.getId()));
        }

        enrichPollsBatch(posts, viewerId);
    }

    private void enrichPollsBatch(List<PostResponseDto> posts, Long viewerId) {
        List<PostResponseDto> pollPosts = posts.stream()
                .filter(p -> "POLL".equalsIgnoreCase(p.getPostType()))
                .toList();
        if (pollPosts.isEmpty()) return;

        List<Long> pollIds = pollPosts.stream().map(PostResponseDto::getId).toList();
        String placeholders = String.join(",", Collections.nCopies(pollIds.size(), "?"));

        Map<Long, Map<Integer, Integer>> countsByPost = new HashMap<>();
        jdbc.query(
                "SELECT post_id, option_idx, COUNT(*) AS cnt FROM social_poll_votes WHERE post_id IN (%s) GROUP BY post_id, option_idx".formatted(placeholders),
                rs -> {
                    long pid = rs.getLong("post_id");
                    countsByPost.computeIfAbsent(pid, k -> new HashMap<>()).put(rs.getInt("option_idx"), rs.getInt("cnt"));
                },
                pollIds.toArray()
        );

        Map<Long, Integer> myVotes = new HashMap<>();
        List<Object> myParams = new ArrayList<>();
        myParams.add(viewerId);
        myParams.addAll(pollIds);
        jdbc.query(
                "SELECT post_id, option_idx FROM social_poll_votes WHERE user_id = ? AND post_id IN (%s)".formatted(placeholders),
                rs -> {
                    myVotes.put(rs.getLong("post_id"), rs.getInt("option_idx"));
                },
                myParams.toArray()
        );

        for (PostResponseDto p : pollPosts) {
            Integer myVote = myVotes.get(p.getId());
            PollSummaryDto summary = assemblePollSummary(
                    p.getMetadata(),
                    countsByPost.getOrDefault(p.getId(), Map.of()),
                    myVote,
                    p.isOwner()
            );
            p.setPollSummary(summary);
            // Ẩn đáp án đúng trong metadata thô trước khi user bầu chọn (tránh xem trước trong Network tab)
            if (myVote == null && !p.isOwner() && p.getMetadata() != null && p.getMetadata().containsKey("correctOptionIdx")) {
                Map<String, Object> sanitized = new LinkedHashMap<>(p.getMetadata());
                sanitized.remove("correctOptionIdx");
                p.setMetadata(sanitized);
            }
        }
    }

    @SuppressWarnings("unchecked")
    private PollSummaryDto assemblePollSummary(
            Map<String, Object> metadata,
            Map<Integer, Integer> counts,
            Integer myVote,
            boolean viewerIsOwner
    ) {
        Map<String, Object> meta = metadata != null ? metadata : Map.of();
        String question = meta.get("question") != null ? String.valueOf(meta.get("question")) : null;

        Integer rawCorrect = null;
        Object corrObj = meta.get("correctOptionIdx");
        if (corrObj instanceof Number n) {
            rawCorrect = n.intValue();
        }

        List<Map<String, Object>> rawOptions = new ArrayList<>();
        Object optsObj = meta.get("options");
        if (optsObj instanceof List<?> list) {
            int fallbackIdx = 0;
            for (Object item : list) {
                if (item instanceof Map<?, ?> m) {
                    Map<String, Object> copy = new LinkedHashMap<>();
                    int idx = (m.get("idx") instanceof Number n) ? n.intValue() : fallbackIdx;
                    String text = m.get("text") != null ? String.valueOf(m.get("text")) : "";
                    copy.put("idx", idx);
                    copy.put("text", text);
                    rawOptions.add(copy);
                } else if (item != null) {
                    Map<String, Object> copy = new LinkedHashMap<>();
                    copy.put("idx", fallbackIdx);
                    copy.put("text", String.valueOf(item));
                    rawOptions.add(copy);
                }
                fallbackIdx++;
            }
        }

        int totalVotes = 0;
        for (Map<String, Object> opt : rawOptions) {
            int idx = (Integer) opt.get("idx");
            totalVotes += counts.getOrDefault(idx, 0);
        }

        List<PollOptionResultDto> optionDtos = new ArrayList<>(rawOptions.size());
        for (Map<String, Object> opt : rawOptions) {
            int idx = (Integer) opt.get("idx");
            int votes = counts.getOrDefault(idx, 0);
            int percent = totalVotes > 0 ? (int) Math.round((votes * 100.0) / totalVotes) : 0;
            optionDtos.add(PollOptionResultDto.builder()
                    .idx(idx)
                    .text(String.valueOf(opt.get("text")))
                    .votes(votes)
                    .percent(percent)
                    .build());
        }

        boolean revealCorrect = (myVote != null || viewerIsOwner);
        return PollSummaryDto.builder()
                .question(question)
                .options(optionDtos)
                .totalVotes(totalVotes)
                .myVoteOptionIdx(myVote)
                .correctOptionIdx(revealCorrect ? rawCorrect : null)
                .quizMode(rawCorrect != null)
                .build();
    }

    private Map<String, Integer> fetchReactionCountsForPost(Long postId) {
        Map<String, Integer> counts = new LinkedHashMap<>();
        jdbc.query(
                "SELECT reaction_type, COUNT(*) AS cnt FROM social_post_reactions WHERE post_id = ? GROUP BY reaction_type",
                rs -> {
                    counts.put(rs.getString("reaction_type"), rs.getInt("cnt"));
                },
                postId
        );
        return counts;
    }

    private PostResponseDto mapPostRow(ResultSet rs, Long viewerId) throws SQLException {
        Long authorId = rs.getLong("author_id");
        AuthorDto author = AuthorDto.builder()
                .id(authorId)
                .fullName(rs.getString("full_name"))
                .avatarUrl(rs.getString("avatar_url"))
                .jlptLevel(rs.getString("jlpt_level"))
                .role(rs.getString("role"))
                .build();
        return PostResponseDto.builder()
                .id(rs.getLong("id"))
                .author(author)
                .postType(rs.getString("post_type"))
                .content(rs.getString("content"))
                .jlptTag(rs.getString("jlpt_tag"))
                .topicTag(rs.getString("topic_tag"))
                .visibility(rs.getString("visibility"))
                .mediaUrls(fromJsonMedia(rs.getString("media_json")))
                .metadata(fromJsonMap(rs.getString("meta_json")))
                .reactionCount(rs.getInt("reaction_count"))
                .reactionCounts(Map.of())
                .commentCount(rs.getInt("comment_count"))
                .isPinned(rs.getBoolean("is_pinned"))
                .isOwner(authorId.equals(viewerId))
                .createdAt(rs.getObject("created_at", OffsetDateTime.class))
                .updatedAt(rs.getObject("updated_at", OffsetDateTime.class))
                .build();
    }

    private CommentDto mapCommentRow(ResultSet rs, Long viewerId, Long postAuthorId, boolean viewerIsAdmin) throws SQLException {
        Long authorId = rs.getLong("author_id");
        boolean isOwner = authorId.equals(viewerId);
        return CommentDto.builder()
                .id(rs.getLong("id"))
                .postId(rs.getLong("post_id"))
                .parentId(rs.getObject("parent_id", Long.class))
                .author(AuthorDto.builder()
                        .id(authorId)
                        .fullName(rs.getString("full_name"))
                        .avatarUrl(rs.getString("avatar_url"))
                        .jlptLevel(rs.getString("jlpt_level"))
                        .role(rs.getString("role"))
                        .build())
                .content(rs.getString("content"))
                .isOwner(isOwner)
                .canDelete(isOwner || postAuthorId.equals(viewerId) || viewerIsAdmin)
                .createdAt(rs.getObject("created_at", OffsetDateTime.class))
                .replies(List.of())
                .build();
    }

    private String toJson(Object value) {
        try {
            return objectMapper.writeValueAsString(value);
        } catch (Exception e) {
            throw new IllegalStateException("Lỗi chuyển đổi JSON", e);
        }
    }

    private List<MediaItemDto> fromJsonMedia(String json) {
        if (json == null || json.isBlank()) return List.of();
        try {
            return objectMapper.readValue(json, new TypeReference<>() {});
        } catch (Exception e) {
            log.warn("Không đọc được media_urls JSON: {}", e.getMessage());
            return List.of();
        }
    }

    private Map<String, Object> fromJsonMap(String json) {
        if (json == null || json.isBlank()) return Map.of();
        try {
            return objectMapper.readValue(json, new TypeReference<>() {});
        } catch (Exception e) {
            return Map.of();
        }
    }
}
