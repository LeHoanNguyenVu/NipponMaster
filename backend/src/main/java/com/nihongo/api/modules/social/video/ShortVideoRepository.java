package com.nihongo.api.modules.social.video;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.nihongo.api.modules.social.common.CursorPageDto;
import com.nihongo.api.modules.social.post.SocialPostDtos.AuthorDto;
import com.nihongo.api.modules.social.video.ShortVideoDtos.*;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.OffsetDateTime;
import java.util.*;

@Slf4j
@Repository
@RequiredArgsConstructor
public class ShortVideoRepository {

    private final JdbcTemplate jdbc;
    private final ObjectMapper objectMapper;

    public record VideoMeta(Long id, Long authorId, String status, long viewCount) {
    }

    public record VideoCommentMeta(Long id, Long videoId, Long authorId, Long videoAuthorId, String status) {
    }

    public CursorPageDto<ShortVideoDto> findVideos(
            Long viewerId,
            String jlptTag,
            String category,
            Long authorId,
            Long cursor,
            int limit
    ) {
        StringBuilder sql = new StringBuilder("""
                SELECT v.id, v.author_id, v.title, v.description, v.video_url, v.thumbnail_url,
                       v.duration_sec, v.jlpt_tag, v.category, v.subtitles::text AS subs_json,
                       v.view_count, v.like_count, v.comment_count, v.created_at,
                       u.full_name, u.avatar_url, u.jlpt_level, u.role
                FROM social_short_videos v
                JOIN users u ON u.id = v.author_id
                WHERE v.status = 'ACTIVE'
                  AND NOT EXISTS (
                      SELECT 1 FROM social_friendships fb
                      WHERE fb.status = 'BLOCKED'
                        AND ((fb.requester_id = ? AND fb.addressee_id = v.author_id)
                          OR (fb.addressee_id = ? AND fb.requester_id = v.author_id))
                  )
                """);
        List<Object> params = new ArrayList<>();
        params.add(viewerId);
        params.add(viewerId);

        if (jlptTag != null && !jlptTag.isBlank()) {
            sql.append(" AND v.jlpt_tag = ? ");
            params.add(jlptTag.trim().toUpperCase(Locale.ROOT));
        }
        if (category != null && !category.isBlank()) {
            sql.append(" AND v.category = ? ");
            params.add(category.trim().toUpperCase(Locale.ROOT));
        }
        if (authorId != null) {
            sql.append(" AND v.author_id = ? ");
            params.add(authorId);
        }
        if (cursor != null) {
            sql.append(" AND v.id < ? ");
            params.add(cursor);
        }
        sql.append(" ORDER BY v.id DESC LIMIT ? ");
        params.add(limit + 1);

        List<ShortVideoDto> rows = jdbc.query(sql.toString(), (rs, i) -> mapVideoRow(rs, viewerId), params.toArray());
        boolean hasMore = rows.size() > limit;
        List<ShortVideoDto> page = hasMore ? new ArrayList<>(rows.subList(0, limit)) : rows;

        enrichLikedBatch(page, viewerId);

        Long nextCursor = (hasMore && !page.isEmpty()) ? page.get(page.size() - 1).getId() : null;
        return CursorPageDto.of(page, nextCursor, hasMore);
    }

    public Optional<ShortVideoDto> findVideoDetail(Long videoId, Long viewerId) {
        List<ShortVideoDto> list = jdbc.query("""
                SELECT v.id, v.author_id, v.title, v.description, v.video_url, v.thumbnail_url,
                       v.duration_sec, v.jlpt_tag, v.category, v.subtitles::text AS subs_json,
                       v.view_count, v.like_count, v.comment_count, v.created_at,
                       u.full_name, u.avatar_url, u.jlpt_level, u.role
                FROM social_short_videos v
                JOIN users u ON u.id = v.author_id
                WHERE v.id = ? AND v.status = 'ACTIVE'
                """, (rs, i) -> mapVideoRow(rs, viewerId), videoId);
        if (list.isEmpty()) return Optional.empty();
        enrichLikedBatch(list, viewerId);
        return Optional.of(list.get(0));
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

    public Optional<VideoMeta> findVideoMeta(Long videoId) {
        List<VideoMeta> list = jdbc.query(
                "SELECT id, author_id, status, view_count FROM social_short_videos WHERE id = ?",
                (rs, i) -> new VideoMeta(
                        rs.getLong("id"),
                        rs.getLong("author_id"),
                        rs.getString("status"),
                        rs.getLong("view_count")
                ),
                videoId
        );
        return list.isEmpty() ? Optional.empty() : Optional.of(list.get(0));
    }

    public Long insertVideo(
            Long authorId,
            String title,
            String description,
            String videoUrl,
            String thumbnailUrl,
            int durationSec,
            String jlptTag,
            String category,
            List<SubtitleCueDto> subtitles
    ) {
        return jdbc.queryForObject("""
                INSERT INTO social_short_videos
                    (author_id, title, description, video_url, thumbnail_url, duration_sec, jlpt_tag, category, subtitles)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?::jsonb)
                RETURNING id
                """,
                Long.class,
                authorId,
                title,
                description,
                videoUrl,
                thumbnailUrl,
                durationSec,
                jlptTag,
                category,
                toJson(subtitles == null ? List.of() : subtitles)
        );
    }

    public void softDeleteVideo(Long videoId) {
        jdbc.update("UPDATE social_short_videos SET status = 'DELETED' WHERE id = ?", videoId);
    }

    public long incrementViewCount(Long videoId) {
        Long updated = jdbc.queryForObject(
                "UPDATE social_short_videos SET view_count = view_count + 1 WHERE id = ? RETURNING view_count",
                Long.class,
                videoId
        );
        return updated != null ? updated : 0L;
    }

    public VideoLikeResultDto toggleLike(Long videoId, Long userId) {
        int deleted = jdbc.update("DELETE FROM social_video_likes WHERE video_id = ? AND user_id = ?", videoId, userId);
        boolean liked;
        if (deleted > 0) {
            liked = false;
        } else {
            jdbc.update("""
                    INSERT INTO social_video_likes (video_id, user_id)
                    VALUES (?, ?)
                    ON CONFLICT (video_id, user_id) DO NOTHING
                    """, videoId, userId);
            liked = true;
        }
        Integer count = jdbc.queryForObject("""
                UPDATE social_short_videos
                SET like_count = (SELECT COUNT(*) FROM social_video_likes WHERE video_id = ?)
                WHERE id = ?
                RETURNING like_count
                """, Integer.class, videoId, videoId);
        return new VideoLikeResultDto(videoId, liked, count != null ? count : 0);
    }

    public CursorPageDto<VideoCommentDto> findComments(
            Long videoId,
            Long videoAuthorId,
            Long viewerId,
            boolean viewerIsAdmin,
            Long cursor,
            int limit
    ) {
        StringBuilder sql = new StringBuilder("""
                SELECT c.id, c.video_id, c.author_id, c.content, c.created_at,
                       u.full_name, u.avatar_url, u.jlpt_level, u.role
                FROM social_video_comments c
                JOIN users u ON u.id = c.author_id
                WHERE c.video_id = ? AND c.status = 'ACTIVE'
                """);
        List<Object> params = new ArrayList<>();
        params.add(videoId);
        if (cursor != null) {
            sql.append(" AND c.id > ? ");
            params.add(cursor);
        }
        sql.append(" ORDER BY c.id ASC LIMIT ? ");
        params.add(limit + 1);

        List<VideoCommentDto> rows = jdbc.query(
                sql.toString(),
                (rs, i) -> mapCommentRow(rs, viewerId, videoAuthorId, viewerIsAdmin),
                params.toArray()
        );
        boolean hasMore = rows.size() > limit;
        List<VideoCommentDto> page = hasMore ? new ArrayList<>(rows.subList(0, limit)) : rows;
        Long nextCursor = (hasMore && !page.isEmpty()) ? page.get(page.size() - 1).getId() : null;
        return CursorPageDto.of(page, nextCursor, hasMore);
    }

    public VideoCommentDto insertComment(Long videoId, Long videoAuthorId, Long authorId, String content, boolean viewerIsAdmin) {
        Long id = jdbc.queryForObject("""
                INSERT INTO social_video_comments (video_id, author_id, content)
                VALUES (?, ?, ?)
                RETURNING id
                """, Long.class, videoId, authorId, content);
        recomputeCommentCount(videoId);
        return jdbc.queryForObject("""
                SELECT c.id, c.video_id, c.author_id, c.content, c.created_at,
                       u.full_name, u.avatar_url, u.jlpt_level, u.role
                FROM social_video_comments c
                JOIN users u ON u.id = c.author_id
                WHERE c.id = ?
                """, (rs, i) -> mapCommentRow(rs, authorId, videoAuthorId, viewerIsAdmin), id);
    }

    public Optional<VideoCommentMeta> findCommentMeta(Long commentId) {
        List<VideoCommentMeta> list = jdbc.query("""
                SELECT c.id, c.video_id, c.author_id, v.author_id AS video_author_id, c.status
                FROM social_video_comments c
                JOIN social_short_videos v ON v.id = c.video_id
                WHERE c.id = ?
                """,
                (rs, i) -> new VideoCommentMeta(
                        rs.getLong("id"),
                        rs.getLong("video_id"),
                        rs.getLong("author_id"),
                        rs.getLong("video_author_id"),
                        rs.getString("status")
                ),
                commentId
        );
        return list.isEmpty() ? Optional.empty() : Optional.of(list.get(0));
    }

    public void softDeleteComment(Long commentId, Long videoId) {
        jdbc.update("UPDATE social_video_comments SET status = 'DELETED' WHERE id = ?", commentId);
        recomputeCommentCount(videoId);
    }

    private void recomputeCommentCount(Long videoId) {
        jdbc.update("""
                UPDATE social_short_videos
                SET comment_count = (SELECT COUNT(*) FROM social_video_comments WHERE video_id = ? AND status = 'ACTIVE')
                WHERE id = ?
                """, videoId, videoId);
    }

    private void enrichLikedBatch(List<ShortVideoDto> videos, Long viewerId) {
        if (videos.isEmpty()) return;
        List<Long> ids = videos.stream().map(ShortVideoDto::getId).toList();
        String placeholders = String.join(",", Collections.nCopies(ids.size(), "?"));
        List<Object> params = new ArrayList<>();
        params.add(viewerId);
        params.addAll(ids);
        Set<Long> likedIds = new HashSet<>();
        jdbc.query(
                "SELECT video_id FROM social_video_likes WHERE user_id = ? AND video_id IN (%s)".formatted(placeholders),
                rs -> {
                    likedIds.add(rs.getLong("video_id"));
                },
                params.toArray()
        );
        for (ShortVideoDto v : videos) {
            v.setLiked(likedIds.contains(v.getId()));
        }
    }

    private ShortVideoDto mapVideoRow(ResultSet rs, Long viewerId) throws SQLException {
        Long authorId = rs.getLong("author_id");
        return ShortVideoDto.builder()
                .id(rs.getLong("id"))
                .author(AuthorDto.builder()
                        .id(authorId)
                        .fullName(rs.getString("full_name"))
                        .avatarUrl(rs.getString("avatar_url"))
                        .jlptLevel(rs.getString("jlpt_level"))
                        .role(rs.getString("role"))
                        .build())
                .title(rs.getString("title"))
                .description(rs.getString("description"))
                .videoUrl(rs.getString("video_url"))
                .thumbnailUrl(rs.getString("thumbnail_url"))
                .durationSec(rs.getInt("duration_sec"))
                .jlptTag(rs.getString("jlpt_tag"))
                .category(rs.getString("category"))
                .subtitles(fromJsonSubtitles(rs.getString("subs_json")))
                .viewCount(rs.getLong("view_count"))
                .likeCount(rs.getInt("like_count"))
                .commentCount(rs.getInt("comment_count"))
                .owner(authorId.equals(viewerId))
                .createdAt(rs.getObject("created_at", OffsetDateTime.class))
                .build();
    }

    private VideoCommentDto mapCommentRow(ResultSet rs, Long viewerId, Long videoAuthorId, boolean viewerIsAdmin) throws SQLException {
        Long authorId = rs.getLong("author_id");
        boolean isOwner = authorId.equals(viewerId);
        return VideoCommentDto.builder()
                .id(rs.getLong("id"))
                .videoId(rs.getLong("video_id"))
                .author(AuthorDto.builder()
                        .id(authorId)
                        .fullName(rs.getString("full_name"))
                        .avatarUrl(rs.getString("avatar_url"))
                        .jlptLevel(rs.getString("jlpt_level"))
                        .role(rs.getString("role"))
                        .build())
                .content(rs.getString("content"))
                .owner(isOwner)
                .canDelete(isOwner || videoAuthorId.equals(viewerId) || viewerIsAdmin)
                .createdAt(rs.getObject("created_at", OffsetDateTime.class))
                .build();
    }

    private String toJson(Object obj) {
        try {
            return objectMapper.writeValueAsString(obj);
        } catch (Exception e) {
            throw new IllegalStateException("Lỗi chuyển đổi JSON subtitles", e);
        }
    }

    private List<SubtitleCueDto> fromJsonSubtitles(String json) {
        if (json == null || json.isBlank()) return List.of();
        try {
            return objectMapper.readValue(json, new TypeReference<>() {});
        } catch (Exception e) {
            log.warn("Không đọc được subtitles JSON: {}", e.getMessage());
            return List.of();
        }
    }
}
