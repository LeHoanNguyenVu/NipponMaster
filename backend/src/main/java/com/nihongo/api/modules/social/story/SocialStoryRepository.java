package com.nihongo.api.modules.social.story;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.nihongo.api.modules.social.post.SocialPostDtos.AuthorDto;
import com.nihongo.api.modules.social.story.SocialStoryService.StoryDto;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.OffsetDateTime;
import java.util.*;

@Repository
@RequiredArgsConstructor
public class SocialStoryRepository {

    private final JdbcTemplate jdbc;
    private final ObjectMapper objectMapper;

    public record StoryMeta(Long id, Long authorId, OffsetDateTime expiresAt) {
    }

    public List<StoryDto> findActiveStories(Long viewerId) {
        return jdbc.query("""
                SELECT s.id, s.author_id, s.story_type, s.caption, s.image_url, s.bg_theme,
                       s.metadata::text AS meta_json, s.view_count, s.expires_at, s.created_at,
                       u.full_name, u.avatar_url, u.jlpt_level, u.role,
                       (v.viewer_id IS NOT NULL) AS viewed_by_me
                FROM social_stories s
                JOIN users u ON u.id = s.author_id
                LEFT JOIN social_story_views v ON v.story_id = s.id AND v.viewer_id = ?
                WHERE s.expires_at > NOW()
                  AND u.is_active = TRUE
                  AND NOT EXISTS (
                      SELECT 1 FROM social_friendships fb
                      WHERE fb.status = 'BLOCKED'
                        AND ((fb.requester_id = ? AND fb.addressee_id = s.author_id)
                          OR (fb.addressee_id = ? AND fb.requester_id = s.author_id))
                  )
                ORDER BY
                  (CASE WHEN s.author_id = ? THEN 0 ELSE 1 END),
                  (CASE WHEN v.viewer_id IS NULL THEN 0 ELSE 1 END),
                  s.created_at DESC
                LIMIT 30
                """,
                (rs, i) -> mapRow(rs, viewerId),
                viewerId, viewerId, viewerId, viewerId
        );
    }

    public Optional<StoryDto> findStoryById(Long storyId, Long viewerId) {
        List<StoryDto> list = jdbc.query("""
                SELECT s.id, s.author_id, s.story_type, s.caption, s.image_url, s.bg_theme,
                       s.metadata::text AS meta_json, s.view_count, s.expires_at, s.created_at,
                       u.full_name, u.avatar_url, u.jlpt_level, u.role,
                       (v.viewer_id IS NOT NULL) AS viewed_by_me
                FROM social_stories s
                JOIN users u ON u.id = s.author_id
                LEFT JOIN social_story_views v ON v.story_id = s.id AND v.viewer_id = ?
                WHERE s.id = ? AND s.expires_at > NOW()
                """,
                (rs, i) -> mapRow(rs, viewerId),
                viewerId, storyId
        );
        return list.isEmpty() ? Optional.empty() : Optional.of(list.get(0));
    }

    public Optional<StoryMeta> findMeta(Long storyId) {
        List<StoryMeta> list = jdbc.query(
                "SELECT id, author_id, expires_at FROM social_stories WHERE id = ?",
                (rs, i) -> new StoryMeta(
                        rs.getLong("id"),
                        rs.getLong("author_id"),
                        rs.getObject("expires_at", OffsetDateTime.class)
                ),
                storyId
        );
        return list.isEmpty() ? Optional.empty() : Optional.of(list.get(0));
    }

    public Long insertStory(
            Long authorId,
            String storyType,
            String caption,
            String imageUrl,
            String bgTheme,
            Map<String, Object> metadata
    ) {
        return jdbc.queryForObject("""
                INSERT INTO social_stories (author_id, story_type, caption, image_url, bg_theme, metadata, expires_at)
                VALUES (?, ?, ?, ?, ?, ?::jsonb, NOW() + INTERVAL '24 hours')
                RETURNING id
                """,
                Long.class,
                authorId,
                storyType,
                caption,
                imageUrl,
                bgTheme,
                toJson(metadata == null ? Map.of() : metadata)
        );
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

    public int markViewed(Long storyId, Long viewerId) {
        jdbc.update("""
                INSERT INTO social_story_views (story_id, viewer_id)
                VALUES (?, ?)
                ON CONFLICT (story_id, viewer_id) DO NOTHING
                """, storyId, viewerId);
        Integer cnt = jdbc.queryForObject("""
                UPDATE social_stories
                SET view_count = (SELECT COUNT(*) FROM social_story_views WHERE story_id = ?)
                WHERE id = ?
                RETURNING view_count
                """, Integer.class, storyId, storyId);
        return cnt != null ? cnt : 0;
    }

    public void deleteStory(Long storyId) {
        jdbc.update("DELETE FROM social_stories WHERE id = ?", storyId);
    }

    private StoryDto mapRow(ResultSet rs, Long viewerId) throws SQLException {
        Long authorId = rs.getLong("author_id");
        return new StoryDto(
                rs.getLong("id"),
                AuthorDto.builder()
                        .id(authorId)
                        .fullName(rs.getString("full_name"))
                        .avatarUrl(rs.getString("avatar_url"))
                        .jlptLevel(rs.getString("jlpt_level"))
                        .role(rs.getString("role"))
                        .build(),
                rs.getString("story_type"),
                rs.getString("caption"),
                rs.getString("image_url"),
                rs.getString("bg_theme"),
                fromJsonMap(rs.getString("meta_json")),
                rs.getInt("view_count"),
                rs.getBoolean("viewed_by_me"),
                authorId.equals(viewerId),
                rs.getObject("expires_at", OffsetDateTime.class),
                rs.getObject("created_at", OffsetDateTime.class)
        );
    }

    private String toJson(Object obj) {
        try {
            return objectMapper.writeValueAsString(obj);
        } catch (Exception e) {
            return "{}";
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
