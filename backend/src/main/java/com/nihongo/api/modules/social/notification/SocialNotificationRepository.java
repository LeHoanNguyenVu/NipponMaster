package com.nihongo.api.modules.social.notification;

import com.nihongo.api.modules.social.notification.SocialNotificationDtos.NotificationItemDto;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.time.OffsetDateTime;
import java.util.List;

@Repository
@RequiredArgsConstructor
public class SocialNotificationRepository {

    private final JdbcTemplate jdbc;

    public void insert(
            Long recipientId,
            Long actorId,
            String type,
            String targetType,
            Long targetId,
            String previewText
    ) {
        jdbc.update("""
                INSERT INTO social_notifications (recipient_id, actor_id, type, target_type, target_id, preview_text)
                VALUES (?, ?, ?, ?, ?, ?)
                """, recipientId, actorId, type, targetType, targetId, previewText);
    }

    public List<NotificationItemDto> findRecent(Long recipientId, int limit) {
        return jdbc.query("""
                SELECT n.id, n.type, n.target_type, n.target_id, n.preview_text, n.is_read, n.created_at,
                       u.id AS actor_id, u.full_name AS actor_name, u.avatar_url AS actor_avatar, u.jlpt_level AS actor_jlpt
                FROM social_notifications n
                JOIN users u ON u.id = n.actor_id
                WHERE n.recipient_id = ?
                ORDER BY n.created_at DESC, n.id DESC
                LIMIT ?
                """,
                (rs, i) -> NotificationItemDto.builder()
                        .id(rs.getLong("id"))
                        .type(rs.getString("type"))
                        .targetType(rs.getString("target_type"))
                        .targetId(rs.getObject("target_id", Long.class))
                        .previewText(rs.getString("preview_text"))
                        .read(rs.getBoolean("is_read"))
                        .createdAt(rs.getObject("created_at", OffsetDateTime.class))
                        .actorId(rs.getLong("actor_id"))
                        .actorName(rs.getString("actor_name"))
                        .actorAvatarUrl(rs.getString("actor_avatar"))
                        .actorJlptLevel(rs.getString("actor_jlpt"))
                        .build(),
                recipientId,
                limit
        );
    }

    public int countUnread(Long recipientId) {
        Integer cnt = jdbc.queryForObject(
                "SELECT COUNT(*) FROM social_notifications WHERE recipient_id = ? AND is_read = FALSE",
                Integer.class,
                recipientId
        );
        return cnt != null ? cnt : 0;
    }

    public void markRead(Long notificationId, Long recipientId) {
        jdbc.update(
                "UPDATE social_notifications SET is_read = TRUE WHERE id = ? AND recipient_id = ?",
                notificationId,
                recipientId
        );
    }

    public void markAllRead(Long recipientId) {
        jdbc.update(
                "UPDATE social_notifications SET is_read = TRUE WHERE recipient_id = ? AND is_read = FALSE",
                recipientId
        );
    }
}
