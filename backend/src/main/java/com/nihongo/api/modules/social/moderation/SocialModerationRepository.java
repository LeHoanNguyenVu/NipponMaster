package com.nihongo.api.modules.social.moderation;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.nihongo.api.modules.social.moderation.SocialModerationDtos.AdminPostSummaryDto;
import com.nihongo.api.modules.social.moderation.SocialModerationDtos.AdminTargetDetailDto;
import com.nihongo.api.modules.social.moderation.SocialModerationDtos.ModerationStatsDto;
import com.nihongo.api.modules.social.moderation.SocialModerationDtos.ReportItemDto;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;

@Repository
@RequiredArgsConstructor
public class SocialModerationRepository {

    private final JdbcTemplate jdbc;
    private final ObjectMapper objectMapper;

    public record ReportMeta(Long id, String targetType, Long targetId, String status) {
    }

    /**
     * Kiểm tra nội dung cần báo cáo có tồn tại VÀ người báo cáo được phép nhìn thấy nội dung đó
     * (chống dò ID bài viết riêng tư FRIENDS hoặc bài từ người đã BLOCKED).
     */
    public boolean targetVisibleToReporter(String targetType, Long targetId, Long reporterId) {
        Integer cnt = switch (targetType) {
            case "POST" -> jdbc.queryForObject("""
                    SELECT COUNT(*) FROM social_posts p
                    WHERE p.id = ? AND p.status = 'ACTIVE'
                      AND NOT EXISTS (
                          SELECT 1 FROM social_friendships fb
                          WHERE fb.status = 'BLOCKED'
                            AND ((fb.requester_id = ? AND fb.addressee_id = p.author_id)
                              OR (fb.addressee_id = ? AND fb.requester_id = p.author_id))
                      )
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
                    """, Integer.class, targetId, reporterId, reporterId, reporterId, reporterId, reporterId);
            case "COMMENT" -> jdbc.queryForObject("""
                    SELECT COUNT(*) FROM social_post_comments c
                    JOIN social_posts p ON p.id = c.post_id
                    WHERE c.id = ? AND c.status = 'ACTIVE' AND p.status = 'ACTIVE'
                      AND NOT EXISTS (
                          SELECT 1 FROM social_friendships fb
                          WHERE fb.status = 'BLOCKED'
                            AND ((fb.requester_id = ? AND fb.addressee_id = p.author_id)
                              OR (fb.addressee_id = ? AND fb.requester_id = p.author_id))
                      )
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
                    """, Integer.class, targetId, reporterId, reporterId, reporterId, reporterId, reporterId);
            case "VIDEO" -> jdbc.queryForObject("""
                    SELECT COUNT(*) FROM social_short_videos v
                    WHERE v.id = ? AND v.status = 'ACTIVE'
                      AND NOT EXISTS (
                          SELECT 1 FROM social_friendships fb
                          WHERE fb.status = 'BLOCKED'
                            AND ((fb.requester_id = ? AND fb.addressee_id = v.author_id)
                              OR (fb.addressee_id = ? AND fb.requester_id = v.author_id))
                      )
                    """, Integer.class, targetId, reporterId, reporterId);
            case "STORY" -> jdbc.queryForObject("""
                    SELECT COUNT(*) FROM social_stories s
                    WHERE s.id = ? AND s.expires_at > NOW()
                      AND NOT EXISTS (
                          SELECT 1 FROM social_friendships fb
                          WHERE fb.status = 'BLOCKED'
                            AND ((fb.requester_id = ? AND fb.addressee_id = s.author_id)
                              OR (fb.addressee_id = ? AND fb.requester_id = s.author_id))
                      )
                    """, Integer.class, targetId, reporterId, reporterId);
            default -> 0;
        };
        return cnt != null && cnt > 0;
    }

    public boolean targetExists(String targetType, Long targetId) {
        String sql = switch (targetType) {
            case "POST" -> "SELECT COUNT(*) FROM social_posts WHERE id = ? AND status = 'ACTIVE'";
            case "COMMENT" -> "SELECT COUNT(*) FROM social_post_comments WHERE id = ? AND status = 'ACTIVE'";
            case "VIDEO" -> "SELECT COUNT(*) FROM social_short_videos WHERE id = ? AND status = 'ACTIVE'";
            case "STORY" -> "SELECT COUNT(*) FROM social_stories WHERE id = ? AND expires_at > NOW()";
            default -> null;
        };
        if (sql == null) return false;
        Integer cnt = jdbc.queryForObject(sql, Integer.class, targetId);
        return cnt != null && cnt > 0;
    }

    public boolean alreadyReported(Long reporterId, String targetType, Long targetId) {
        Integer cnt = jdbc.queryForObject(
                "SELECT COUNT(*) FROM social_reports WHERE reporter_id = ? AND target_type = ? AND target_id = ?",
                Integer.class, reporterId, targetType, targetId
        );
        return cnt != null && cnt > 0;
    }

    public Long insertReport(Long reporterId, String targetType, Long targetId, String reason, String detail) {
        return jdbc.queryForObject("""
                INSERT INTO social_reports (reporter_id, target_type, target_id, reason, detail)
                VALUES (?, ?, ?, ?, ?)
                RETURNING id
                """, Long.class, reporterId, targetType, targetId, reason, detail);
    }

    public Optional<ReportMeta> findReportMeta(Long reportId) {
        List<ReportMeta> list = jdbc.query(
                "SELECT id, target_type, target_id, status FROM social_reports WHERE id = ?",
                (rs, i) -> new ReportMeta(
                        rs.getLong("id"),
                        rs.getString("target_type"),
                        rs.getLong("target_id"),
                        rs.getString("status")
                ),
                reportId
        );
        return list.isEmpty() ? Optional.empty() : Optional.of(list.get(0));
    }

    public List<ReportItemDto> findReports(String status, int limit) {
        StringBuilder sql = new StringBuilder("""
                SELECT r.id, r.reporter_id, rep.full_name AS reporter_name,
                       r.target_type, r.target_id, r.reason, r.detail, r.status,
                       r.reviewed_by, r.reviewed_at, r.created_at,
                       CASE r.target_type
                           WHEN 'POST' THEN p.author_id
                           WHEN 'COMMENT' THEN c.author_id
                           WHEN 'VIDEO' THEN v.author_id
                           WHEN 'STORY' THEN s.author_id
                       END AS target_author_id,
                       CASE r.target_type
                           WHEN 'POST' THEN pu.full_name
                           WHEN 'COMMENT' THEN cu.full_name
                           WHEN 'VIDEO' THEN vu.full_name
                           WHEN 'STORY' THEN su.full_name
                       END AS target_author_name,
                       CASE r.target_type
                           WHEN 'POST' THEN LEFT(p.content, 180)
                           WHEN 'COMMENT' THEN LEFT(c.content, 180)
                           WHEN 'VIDEO' THEN LEFT(v.title, 180)
                           WHEN 'STORY' THEN CASE WHEN s.id IS NULL THEN NULL ELSE LEFT(COALESCE(s.caption, '[Story hình ảnh]'), 180) END
                       END AS target_preview
                FROM social_reports r
                JOIN users rep ON rep.id = r.reporter_id
                LEFT JOIN social_posts p ON r.target_type = 'POST' AND p.id = r.target_id
                LEFT JOIN users pu ON pu.id = p.author_id
                LEFT JOIN social_post_comments c ON r.target_type = 'COMMENT' AND c.id = r.target_id
                LEFT JOIN users cu ON cu.id = c.author_id
                LEFT JOIN social_short_videos v ON r.target_type = 'VIDEO' AND v.id = r.target_id
                LEFT JOIN users vu ON vu.id = v.author_id
                LEFT JOIN social_stories s ON r.target_type = 'STORY' AND s.id = r.target_id
                LEFT JOIN users su ON su.id = s.author_id
                """);
        List<Object> params = new ArrayList<>();
        if (status != null && !status.isBlank() && !"ALL".equalsIgnoreCase(status)) {
            sql.append(" WHERE r.status = ? ");
            params.add(status.trim().toUpperCase());
        }
        sql.append(" ORDER BY r.created_at DESC, r.id DESC LIMIT ? ");
        params.add(limit);

        return jdbc.query(sql.toString(), (rs, i) -> ReportItemDto.builder()
                .id(rs.getLong("id"))
                .reporterId(rs.getLong("reporter_id"))
                .reporterName(rs.getString("reporter_name"))
                .targetType(rs.getString("target_type"))
                .targetId(rs.getLong("target_id"))
                .targetAuthorId(rs.getObject("target_author_id", Long.class))
                .targetAuthorName(rs.getString("target_author_name"))
                .targetPreview(rs.getString("target_preview"))
                .reason(rs.getString("reason"))
                .detail(rs.getString("detail"))
                .status(rs.getString("status"))
                .reviewedBy(rs.getObject("reviewed_by", Long.class))
                .reviewedAt(rs.getObject("reviewed_at", OffsetDateTime.class))
                .createdAt(rs.getObject("created_at", OffsetDateTime.class))
                .build(), params.toArray());
    }

    public void hideTarget(String targetType, Long targetId) {
        switch (targetType) {
            case "POST" -> jdbc.update(
                    "UPDATE social_posts SET status = 'HIDDEN', is_pinned = FALSE, updated_at = NOW() WHERE id = ?",
                    targetId
            );
            case "COMMENT" -> {
                List<Long> postIds = jdbc.queryForList(
                        "SELECT post_id FROM social_post_comments WHERE id = ?",
                        Long.class,
                        targetId
                );
                jdbc.update(
                        "UPDATE social_post_comments SET status = 'DELETED' WHERE id = ? OR parent_id = ?",
                        targetId, targetId
                );
                if (!postIds.isEmpty()) {
                    Long postId = postIds.get(0);
                    jdbc.update("""
                            UPDATE social_posts
                            SET comment_count = (SELECT COUNT(*) FROM social_post_comments WHERE post_id = ? AND status = 'ACTIVE'),
                                updated_at = NOW()
                            WHERE id = ?
                            """, postId, postId);
                }
            }
            case "VIDEO" -> jdbc.update(
                    "UPDATE social_short_videos SET status = 'HIDDEN' WHERE id = ?",
                    targetId
            );
            case "STORY" -> jdbc.update("DELETE FROM social_stories WHERE id = ?", targetId);
            default -> {
            }
        }
    }

    public void markTargetReportsResolvedHidden(String targetType, Long targetId, Long adminId) {
        jdbc.update("""
                UPDATE social_reports
                SET status = 'RESOLVED_HIDDEN', reviewed_by = ?, reviewed_at = NOW()
                WHERE target_type = ? AND target_id = ? AND status = 'PENDING'
                """, adminId, targetType, targetId);
    }

    public int dismissPendingReport(Long reportId, Long adminId) {
        return jdbc.update("""
                UPDATE social_reports
                SET status = 'DISMISSED', reviewed_by = ?, reviewed_at = NOW()
                WHERE id = ? AND status = 'PENDING'
                """, adminId, reportId);
    }

    public ModerationStatsDto getStats() {
        int pending = countInt("SELECT COUNT(*) FROM social_reports WHERE status = 'PENDING'");
        int resolved = countInt("SELECT COUNT(*) FROM social_reports WHERE status = 'RESOLVED_HIDDEN'");
        int dismissed = countInt("SELECT COUNT(*) FROM social_reports WHERE status = 'DISMISSED'");
        int activePosts = countInt("SELECT COUNT(*) FROM social_posts WHERE status = 'ACTIVE'");
        int activeVideos = countInt("SELECT COUNT(*) FROM social_short_videos WHERE status = 'ACTIVE'");
        return ModerationStatsDto.builder()
                .pendingReports(pending)
                .resolvedHidden(resolved)
                .dismissedReports(dismissed)
                .activePosts(activePosts)
                .activeVideos(activeVideos)
                .build();
    }

    public List<AdminPostSummaryDto> findRecentPosts(int limit) {
        return jdbc.query("""
                SELECT p.id, p.author_id, u.full_name, u.role, p.post_type,
                       LEFT(p.content, 160) AS preview, p.jlpt_tag,
                       p.reaction_count, p.comment_count, p.is_pinned, p.status, p.created_at
                FROM social_posts p
                JOIN users u ON u.id = p.author_id
                WHERE p.status = 'ACTIVE'
                ORDER BY p.is_pinned DESC, p.created_at DESC
                LIMIT ?
                """,
                (rs, i) -> AdminPostSummaryDto.builder()
                        .id(rs.getLong("id"))
                        .authorId(rs.getLong("author_id"))
                        .authorName(rs.getString("full_name"))
                        .authorRole(rs.getString("role"))
                        .postType(rs.getString("post_type"))
                        .contentPreview(rs.getString("preview"))
                        .jlptTag(rs.getString("jlpt_tag"))
                        .reactionCount(rs.getInt("reaction_count"))
                        .commentCount(rs.getInt("comment_count"))
                        .pinned(rs.getBoolean("is_pinned"))
                        .status(rs.getString("status"))
                        .createdAt(rs.getObject("created_at", OffsetDateTime.class))
                        .build(),
                limit
        );
    }

    public Optional<Boolean> togglePinPost(Long postId) {
        List<Boolean> list = jdbc.queryForList(
                "UPDATE social_posts SET is_pinned = NOT is_pinned, updated_at = NOW() WHERE id = ? AND status = 'ACTIVE' RETURNING is_pinned",
                Boolean.class,
                postId
        );
        return list.isEmpty() ? Optional.empty() : Optional.of(list.get(0));
    }

    public Optional<AdminTargetDetailDto> findTargetDetail(String targetType, Long targetId) {
        return switch (targetType) {
            case "POST" -> findPostTargetDetail(targetId);
            case "VIDEO" -> findVideoTargetDetail(targetId);
            case "COMMENT" -> findCommentTargetDetail(targetId);
            case "STORY" -> findStoryTargetDetail(targetId);
            default -> Optional.empty();
        };
    }

    private Optional<AdminTargetDetailDto> findPostTargetDetail(Long postId) {
        List<AdminTargetDetailDto> list = jdbc.query("""
                SELECT p.id, p.status, p.author_id, u.full_name, u.avatar_url, u.role, u.jlpt_level,
                       p.post_type, p.content, p.jlpt_tag, p.visibility, p.is_pinned,
                       p.media_urls::text AS media_json, p.metadata::text AS meta_json,
                       p.reaction_count, p.comment_count, p.created_at
                FROM social_posts p
                JOIN users u ON u.id = p.author_id
                WHERE p.id = ?
                """, (rs, i) -> AdminTargetDetailDto.builder()
                .targetType("POST")
                .targetId(rs.getLong("id"))
                .status(rs.getString("status"))
                .authorId(rs.getLong("author_id"))
                .authorName(rs.getString("full_name"))
                .authorAvatarUrl(rs.getString("avatar_url"))
                .authorRole(rs.getString("role"))
                .authorJlptLevel(rs.getString("jlpt_level"))
                .postType(rs.getString("post_type"))
                .content(rs.getString("content"))
                .jlptTag(rs.getString("jlpt_tag"))
                .visibility(rs.getString("visibility"))
                .pinned(rs.getBoolean("is_pinned"))
                .imageUrls(extractImageUrls(rs.getString("media_json")))
                .pollOptions(extractPollOptions(rs.getString("meta_json")))
                .reactionCount(rs.getInt("reaction_count"))
                .commentCount(rs.getInt("comment_count"))
                .createdAt(rs.getObject("created_at", OffsetDateTime.class))
                .build(), postId);
        return list.isEmpty() ? Optional.empty() : Optional.of(list.get(0));
    }

    private Optional<AdminTargetDetailDto> findVideoTargetDetail(Long videoId) {
        List<AdminTargetDetailDto> list = jdbc.query("""
                SELECT v.id, v.status, v.author_id, u.full_name, u.avatar_url, u.role, u.jlpt_level,
                       v.title, v.description, v.video_url, v.thumbnail_url, v.jlpt_tag,
                       v.like_count, v.comment_count, v.view_count, v.created_at
                FROM social_short_videos v
                JOIN users u ON u.id = v.author_id
                WHERE v.id = ?
                """, (rs, i) -> AdminTargetDetailDto.builder()
                .targetType("VIDEO")
                .targetId(rs.getLong("id"))
                .status(rs.getString("status"))
                .authorId(rs.getLong("author_id"))
                .authorName(rs.getString("full_name"))
                .authorAvatarUrl(rs.getString("avatar_url"))
                .authorRole(rs.getString("role"))
                .authorJlptLevel(rs.getString("jlpt_level"))
                .title(rs.getString("title"))
                .content(rs.getString("description"))
                .jlptTag(rs.getString("jlpt_tag"))
                .imageUrls(List.of())
                .videoUrl(rs.getString("video_url"))
                .thumbnailUrl(rs.getString("thumbnail_url"))
                .pollOptions(List.of())
                .reactionCount(rs.getInt("like_count"))
                .commentCount(rs.getInt("comment_count"))
                .viewCount(rs.getLong("view_count"))
                .createdAt(rs.getObject("created_at", OffsetDateTime.class))
                .build(), videoId);
        return list.isEmpty() ? Optional.empty() : Optional.of(list.get(0));
    }

    private Optional<AdminTargetDetailDto> findCommentTargetDetail(Long commentId) {
        List<AdminTargetDetailDto> list = jdbc.query("""
                SELECT c.id, c.status, c.author_id, u.full_name, u.avatar_url, u.role, u.jlpt_level,
                       c.content, c.created_at, LEFT(p.content, 200) AS post_preview
                FROM social_post_comments c
                JOIN users u ON u.id = c.author_id
                LEFT JOIN social_posts p ON p.id = c.post_id
                WHERE c.id = ?
                """, (rs, i) -> AdminTargetDetailDto.builder()
                .targetType("COMMENT")
                .targetId(rs.getLong("id"))
                .status(rs.getString("status"))
                .authorId(rs.getLong("author_id"))
                .authorName(rs.getString("full_name"))
                .authorAvatarUrl(rs.getString("avatar_url"))
                .authorRole(rs.getString("role"))
                .authorJlptLevel(rs.getString("jlpt_level"))
                .content(rs.getString("content"))
                .parentPostPreview(rs.getString("post_preview"))
                .imageUrls(List.of())
                .pollOptions(List.of())
                .createdAt(rs.getObject("created_at", OffsetDateTime.class))
                .build(), commentId);
        return list.isEmpty() ? Optional.empty() : Optional.of(list.get(0));
    }

    private Optional<AdminTargetDetailDto> findStoryTargetDetail(Long storyId) {
        List<AdminTargetDetailDto> list = jdbc.query("""
                SELECT s.id, s.author_id, u.full_name, u.avatar_url, u.role, u.jlpt_level,
                       s.story_type, s.caption, s.image_url, s.view_count, s.created_at,
                       CASE WHEN s.expires_at > NOW() THEN 'ACTIVE' ELSE 'EXPIRED' END AS status
                FROM social_stories s
                JOIN users u ON u.id = s.author_id
                WHERE s.id = ?
                """, (rs, i) -> {
            String img = rs.getString("image_url");
            return AdminTargetDetailDto.builder()
                    .targetType("STORY")
                    .targetId(rs.getLong("id"))
                    .status(rs.getString("status"))
                    .authorId(rs.getLong("author_id"))
                    .authorName(rs.getString("full_name"))
                    .authorAvatarUrl(rs.getString("avatar_url"))
                    .authorRole(rs.getString("role"))
                    .authorJlptLevel(rs.getString("jlpt_level"))
                    .postType(rs.getString("story_type"))
                    .content(rs.getString("caption"))
                    .imageUrls(img != null && !img.isBlank() ? List.of(img) : List.of())
                    .pollOptions(List.of())
                    .viewCount(rs.getInt("view_count"))
                    .createdAt(rs.getObject("created_at", OffsetDateTime.class))
                    .build();
        }, storyId);
        return list.isEmpty() ? Optional.empty() : Optional.of(list.get(0));
    }

    private List<String> extractImageUrls(String mediaJson) {
        if (mediaJson == null || mediaJson.isBlank()) return List.of();
        try {
            List<Map<String, Object>> items = objectMapper.readValue(mediaJson, new TypeReference<>() {});
            List<String> urls = new ArrayList<>();
            for (Map<String, Object> it : items) {
                Object u = it.get("url");
                if (u != null && !String.valueOf(u).isBlank()) {
                    urls.add(String.valueOf(u));
                }
            }
            return urls;
        } catch (Exception e) {
            return List.of();
        }
    }

    private List<String> extractPollOptions(String metaJson) {
        if (metaJson == null || metaJson.isBlank()) return List.of();
        try {
            Map<String, Object> meta = objectMapper.readValue(metaJson, new TypeReference<>() {});
            Object opts = meta.get("options");
            if (!(opts instanceof List<?> list)) return List.of();
            List<String> result = new ArrayList<>();
            for (Object o : list) {
                if (o instanceof Map<?, ?> m && m.get("text") != null) {
                    result.add(String.valueOf(m.get("text")));
                } else if (o != null) {
                    result.add(String.valueOf(o));
                }
            }
            return result;
        } catch (Exception e) {
            return List.of();
        }
    }

    private int countInt(String sql) {
        Integer cnt = jdbc.queryForObject(sql, Integer.class);
        return cnt != null ? cnt : 0;
    }
}
