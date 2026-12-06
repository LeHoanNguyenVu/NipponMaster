package com.nihongo.api.modules.social.chat;

import com.nihongo.api.modules.social.chat.SocialChatDtos.ChatConversationDto;
import com.nihongo.api.modules.social.chat.SocialChatDtos.ChatMessageDto;
import com.nihongo.api.modules.social.common.CursorPageDto;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

@Repository
@RequiredArgsConstructor
public class SocialChatRepository {

    private final JdbcTemplate jdbc;

    public boolean areAcceptedFriends(Long userA, Long userB) {
        if (userA == null || userB == null || userA.equals(userB)) return false;
        Integer cnt = jdbc.queryForObject("""
                SELECT COUNT(*) FROM social_friendships
                WHERE status = 'ACCEPTED'
                  AND ((requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?))
                """, Integer.class, userA, userB, userB, userA);
        return cnt != null && cnt > 0;
    }

    public List<ChatConversationDto> findConversations(Long userId) {
        return jdbc.query("""
                WITH friend_ids AS (
                    SELECT CASE WHEN requester_id = ? THEN addressee_id ELSE requester_id END AS friend_id
                    FROM social_friendships
                    WHERE status = 'ACCEPTED' AND (requester_id = ? OR addressee_id = ?)
                ),
                my_msgs AS (
                    SELECT id,
                           CASE WHEN sender_id = ? THEN receiver_id ELSE sender_id END AS friend_id,
                           CASE
                               WHEN COALESCE(TRIM(content), '') <> '' THEN content
                               WHEN media_type = 'VIDEO' THEN '[Video]'
                               WHEN media_type = 'IMAGE' THEN '[Hình ảnh]'
                               ELSE ''
                           END AS preview,
                           created_at
                    FROM social_messages
                    WHERE sender_id = ? OR receiver_id = ?
                ),
                last_msg AS (
                    SELECT DISTINCT ON (friend_id)
                        friend_id,
                        preview AS content,
                        created_at
                    FROM my_msgs
                    ORDER BY friend_id, id DESC
                ),
                unread AS (
                    SELECT sender_id AS friend_id, COUNT(*) AS cnt
                    FROM social_messages
                    WHERE receiver_id = ? AND is_read = FALSE
                    GROUP BY sender_id
                )
                SELECT u.id AS friend_id, u.full_name, u.avatar_url, u.jlpt_level,
                       lm.content AS last_message, lm.created_at AS last_message_at,
                       COALESCE(ur.cnt, 0) AS unread_count
                FROM friend_ids f
                JOIN users u ON u.id = f.friend_id
                LEFT JOIN last_msg lm ON lm.friend_id = f.friend_id
                LEFT JOIN unread ur ON ur.friend_id = f.friend_id
                ORDER BY COALESCE(lm.created_at, '1970-01-01'::timestamptz) DESC, u.full_name ASC
                """,
                (rs, i) -> ChatConversationDto.builder()
                        .friendId(rs.getLong("friend_id"))
                        .friendName(rs.getString("full_name"))
                        .friendAvatarUrl(rs.getString("avatar_url"))
                        .friendJlptLevel(rs.getString("jlpt_level"))
                        .lastMessage(rs.getString("last_message"))
                        .lastMessageAt(rs.getObject("last_message_at", OffsetDateTime.class))
                        .unreadCount(rs.getInt("unread_count"))
                        .build(),
                userId, userId, userId,
                userId, userId, userId,
                userId
        );
    }

    public CursorPageDto<ChatMessageDto> findMessages(Long userId, Long friendId, Long cursor, int limit) {
        StringBuilder sql = new StringBuilder("""
                SELECT id, sender_id, receiver_id, content, media_type, media_url, is_read, created_at
                FROM social_messages
                WHERE ((sender_id = ? AND receiver_id = ?) OR (sender_id = ? AND receiver_id = ?))
                """);
        List<Object> params = new ArrayList<>();
        params.add(userId);
        params.add(friendId);
        params.add(friendId);
        params.add(userId);

        if (cursor != null) {
            sql.append(" AND id < ? ");
            params.add(cursor);
        }
        sql.append(" ORDER BY id DESC LIMIT ? ");
        params.add(limit + 1);

        List<ChatMessageDto> descRows = jdbc.query(sql.toString(), (rs, i) -> ChatMessageDto.builder()
                .id(rs.getLong("id"))
                .senderId(rs.getLong("sender_id"))
                .receiverId(rs.getLong("receiver_id"))
                .content(rs.getString("content"))
                .mediaType(rs.getString("media_type"))
                .mediaUrl(rs.getString("media_url"))
                .read(rs.getBoolean("is_read"))
                .fromMe(rs.getLong("sender_id") == userId)
                .createdAt(rs.getObject("created_at", OffsetDateTime.class))
                .build(), params.toArray());

        boolean hasMore = descRows.size() > limit;
        List<ChatMessageDto> pageDesc = hasMore ? new ArrayList<>(descRows.subList(0, limit)) : new ArrayList<>(descRows);
        Long nextCursor = (hasMore && !pageDesc.isEmpty()) ? pageDesc.get(pageDesc.size() - 1).getId() : null;

        // Trả về theo thứ tự thời gian tăng dần để khung chat render từ trên xuống dưới
        Collections.reverse(pageDesc);
        return CursorPageDto.of(pageDesc, nextCursor, hasMore);
    }

    public ChatMessageDto insertMessage(
            Long senderId,
            Long receiverId,
            String content,
            String mediaType,
            String mediaUrl
    ) {
        return jdbc.queryForObject("""
                INSERT INTO social_messages (sender_id, receiver_id, content, media_type, media_url)
                VALUES (?, ?, ?, ?, ?)
                RETURNING id, sender_id, receiver_id, content, media_type, media_url, is_read, created_at
                """,
                (rs, i) -> ChatMessageDto.builder()
                        .id(rs.getLong("id"))
                        .senderId(rs.getLong("sender_id"))
                        .receiverId(rs.getLong("receiver_id"))
                        .content(rs.getString("content"))
                        .mediaType(rs.getString("media_type"))
                        .mediaUrl(rs.getString("media_url"))
                        .read(rs.getBoolean("is_read"))
                        .fromMe(true)
                        .createdAt(rs.getObject("created_at", OffsetDateTime.class))
                        .build(),
                senderId,
                receiverId,
                content,
                mediaType,
                mediaUrl
        );
    }

    public void markRead(Long readerId, Long friendId) {
        jdbc.update("""
                UPDATE social_messages
                SET is_read = TRUE
                WHERE receiver_id = ? AND sender_id = ? AND is_read = FALSE
                """, readerId, friendId);
    }
}
