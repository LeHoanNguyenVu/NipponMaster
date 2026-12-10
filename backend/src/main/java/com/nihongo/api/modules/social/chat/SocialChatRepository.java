package com.nihongo.api.modules.social.chat;

import com.nihongo.api.modules.social.chat.SocialChatDtos.*;
import com.nihongo.api.modules.social.common.CursorPageDto;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.time.OffsetDateTime;
import java.util.*;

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

    // --- Group Chat Rooms ---

    public boolean isRoomMember(Long roomId, Long userId) {
        if (roomId == null || userId == null) return false;
        Integer cnt = jdbc.queryForObject(
                "SELECT COUNT(*) FROM social_chat_room_members WHERE room_id = ? AND user_id = ?",
                Integer.class, roomId, userId
        );
        return cnt != null && cnt > 0;
    }

    public int countRoomMembers(Long roomId) {
        Integer cnt = jdbc.queryForObject(
                "SELECT COUNT(*) FROM social_chat_room_members WHERE room_id = ?",
                Integer.class, roomId
        );
        return cnt != null ? cnt : 0;
    }

    public List<Long> findRoomMemberIds(Long roomId) {
        return jdbc.queryForList(
                "SELECT user_id FROM social_chat_room_members WHERE room_id = ?",
                Long.class,
                roomId
        );
    }

    public Long insertRoom(String name, Long creatorId, List<Long> memberIds) {
        Long roomId = jdbc.queryForObject("""
                INSERT INTO social_chat_rooms (name, creator_id)
                VALUES (?, ?)
                RETURNING id
                """, Long.class, name, creatorId);

        jdbc.update("""
                INSERT INTO social_chat_room_members (room_id, user_id, role)
                VALUES (?, ?, 'OWNER')
                ON CONFLICT (room_id, user_id) DO NOTHING
                """, roomId, creatorId);

        for (Long memberId : memberIds) {
            if (!memberId.equals(creatorId)) {
                jdbc.update("""
                        INSERT INTO social_chat_room_members (room_id, user_id, role)
                        VALUES (?, ?, 'MEMBER')
                        ON CONFLICT (room_id, user_id) DO NOTHING
                        """, roomId, memberId);
            }
        }
        return roomId;
    }

    public void addRoomMember(Long roomId, Long userId) {
        jdbc.update("""
                INSERT INTO social_chat_room_members (room_id, user_id, role)
                VALUES (?, ?, 'MEMBER')
                ON CONFLICT (room_id, user_id) DO NOTHING
                """, roomId, userId);
        jdbc.update("UPDATE social_chat_rooms SET updated_at = NOW() WHERE id = ?", roomId);
    }

    public void removeRoomMember(Long roomId, Long userId) {
        jdbc.update("DELETE FROM social_chat_room_members WHERE room_id = ? AND user_id = ?", roomId, userId);
        Integer remaining = jdbc.queryForObject(
                "SELECT COUNT(*) FROM social_chat_room_members WHERE room_id = ?", Integer.class, roomId
        );
        if (remaining != null && remaining == 0) {
            jdbc.update("DELETE FROM social_chat_rooms WHERE id = ?", roomId);
        }
    }

    public List<ChatRoomDto> findRoomsForUser(Long userId) {
        List<ChatRoomDto> rooms = jdbc.query("""
                WITH my_rooms AS (
                    SELECT room_id, last_read_message_id
                    FROM social_chat_room_members
                    WHERE user_id = ?
                ),
                last_msg AS (
                    SELECT DISTINCT ON (m.room_id)
                        m.room_id,
                        CASE
                            WHEN COALESCE(TRIM(m.content), '') <> '' THEN m.content
                            WHEN m.media_type = 'VIDEO' THEN '[Video]'
                            WHEN m.media_type = 'IMAGE' THEN '[Hình ảnh]'
                            ELSE ''
                        END AS preview,
                        u.full_name AS sender_name,
                        m.created_at
                    FROM social_chat_room_messages m
                    JOIN my_rooms mr ON mr.room_id = m.room_id
                    JOIN users u ON u.id = m.sender_id
                    ORDER BY m.room_id, m.id DESC
                ),
                unread AS (
                    SELECT m.room_id, COUNT(*) AS cnt
                    FROM social_chat_room_messages m
                    JOIN my_rooms mr ON mr.room_id = m.room_id
                    WHERE m.id > mr.last_read_message_id AND m.sender_id <> ?
                    GROUP BY m.room_id
                ),
                counts AS (
                    SELECT room_id, COUNT(*) AS member_count
                    FROM social_chat_room_members
                    WHERE room_id IN (SELECT room_id FROM my_rooms)
                    GROUP BY room_id
                )
                SELECT r.id, r.name, r.creator_id,
                       COALESCE(c.member_count, 0) AS member_count,
                       lm.preview AS last_message,
                       lm.sender_name AS last_sender_name,
                       lm.created_at AS last_message_at,
                       COALESCE(ur.cnt, 0) AS unread_count
                FROM social_chat_rooms r
                JOIN my_rooms mr ON mr.room_id = r.id
                LEFT JOIN counts c ON c.room_id = r.id
                LEFT JOIN last_msg lm ON lm.room_id = r.id
                LEFT JOIN unread ur ON ur.room_id = r.id
                ORDER BY COALESCE(lm.created_at, r.updated_at, r.created_at) DESC, r.id DESC
                """,
                (rs, i) -> ChatRoomDto.builder()
                        .id(rs.getLong("id"))
                        .name(rs.getString("name"))
                        .creatorId(rs.getLong("creator_id"))
                        .memberCount(rs.getInt("member_count"))
                        .members(List.of())
                        .lastMessage(rs.getString("last_message"))
                        .lastSenderName(rs.getString("last_sender_name"))
                        .lastMessageAt(rs.getObject("last_message_at", OffsetDateTime.class))
                        .unreadCount(rs.getInt("unread_count"))
                        .build(),
                userId, userId
        );

        if (!rooms.isEmpty()) {
            attachMembersBatch(rooms);
        }
        return rooms;
    }

    public Optional<ChatRoomDto> findRoomByIdForUser(Long roomId, Long userId) {
        return findRoomsForUser(userId).stream()
                .filter(r -> r.getId().equals(roomId))
                .findFirst();
    }

    private void attachMembersBatch(List<ChatRoomDto> rooms) {
        List<Long> roomIds = rooms.stream().map(ChatRoomDto::getId).toList();
        String placeholders = String.join(",", Collections.nCopies(roomIds.size(), "?"));
        Map<Long, List<ChatRoomMemberDto>> byRoom = new HashMap<>();
        jdbc.query("""
                SELECT m.room_id, u.id, u.full_name, u.avatar_url, u.jlpt_level, m.role
                FROM social_chat_room_members m
                JOIN users u ON u.id = m.user_id
                WHERE m.room_id IN (%s)
                ORDER BY CASE WHEN m.role = 'OWNER' THEN 0 ELSE 1 END, m.joined_at ASC
                """.formatted(placeholders),
                rs -> {
                    long rid = rs.getLong("room_id");
                    byRoom.computeIfAbsent(rid, k -> new ArrayList<>()).add(
                            ChatRoomMemberDto.builder()
                                    .id(rs.getLong("id"))
                                    .fullName(rs.getString("full_name"))
                                    .avatarUrl(rs.getString("avatar_url"))
                                    .jlptLevel(rs.getString("jlpt_level"))
                                    .role(rs.getString("role"))
                                    .build()
                    );
                },
                roomIds.toArray()
        );
        for (ChatRoomDto r : rooms) {
            r.setMembers(byRoom.getOrDefault(r.getId(), List.of()));
        }
    }

    public CursorPageDto<ChatMessageDto> findRoomMessages(Long userId, Long roomId, Long cursor, int limit) {
        StringBuilder sql = new StringBuilder("""
                SELECT m.id, m.room_id, m.sender_id, u.full_name AS sender_name, u.avatar_url AS sender_avatar,
                       m.content, m.media_type, m.media_url, m.created_at,
                       (m.sender_id = ? OR m.id <= COALESCE(rm.last_read_message_id, 0)) AS is_read
                FROM social_chat_room_messages m
                JOIN users u ON u.id = m.sender_id
                LEFT JOIN social_chat_room_members rm ON rm.room_id = m.room_id AND rm.user_id = ?
                WHERE m.room_id = ?
                """);
        List<Object> params = new ArrayList<>();
        params.add(userId);
        params.add(userId);
        params.add(roomId);
        if (cursor != null) {
            sql.append(" AND m.id < ? ");
            params.add(cursor);
        }
        sql.append(" ORDER BY m.id DESC LIMIT ? ");
        params.add(limit + 1);

        List<ChatMessageDto> descRows = jdbc.query(sql.toString(), (rs, i) -> ChatMessageDto.builder()
                .id(rs.getLong("id"))
                .roomId(rs.getLong("room_id"))
                .senderId(rs.getLong("sender_id"))
                .senderName(rs.getString("sender_name"))
                .senderAvatarUrl(rs.getString("sender_avatar"))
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

        Collections.reverse(pageDesc);
        return CursorPageDto.of(pageDesc, nextCursor, hasMore);
    }

    public ChatMessageDto insertRoomMessage(
            Long roomId,
            Long senderId,
            String content,
            String mediaType,
            String mediaUrl
    ) {
        Long msgId = jdbc.queryForObject("""
                INSERT INTO social_chat_room_messages (room_id, sender_id, content, media_type, media_url)
                VALUES (?, ?, ?, ?, ?)
                RETURNING id
                """, Long.class, roomId, senderId, content, mediaType, mediaUrl);

        jdbc.update("UPDATE social_chat_rooms SET updated_at = NOW() WHERE id = ?", roomId);
        jdbc.update("""
                UPDATE social_chat_room_members
                SET last_read_message_id = GREATEST(last_read_message_id, ?)
                WHERE room_id = ? AND user_id = ?
                """, msgId, roomId, senderId);

        return jdbc.queryForObject("""
                SELECT m.id, m.room_id, m.sender_id, u.full_name AS sender_name, u.avatar_url AS sender_avatar,
                       m.content, m.media_type, m.media_url, m.created_at
                FROM social_chat_room_messages m
                JOIN users u ON u.id = m.sender_id
                WHERE m.id = ?
                """,
                (rs, i) -> ChatMessageDto.builder()
                        .id(rs.getLong("id"))
                        .roomId(rs.getLong("room_id"))
                        .senderId(rs.getLong("sender_id"))
                        .senderName(rs.getString("sender_name"))
                        .senderAvatarUrl(rs.getString("sender_avatar"))
                        .content(rs.getString("content"))
                        .mediaType(rs.getString("media_type"))
                        .mediaUrl(rs.getString("media_url"))
                        .read(true)
                        .fromMe(true)
                        .createdAt(rs.getObject("created_at", OffsetDateTime.class))
                        .build(),
                msgId
        );
    }

    public void markRoomRead(Long roomId, Long userId) {
        jdbc.update("""
                UPDATE social_chat_room_members
                SET last_read_message_id = COALESCE((SELECT MAX(id) FROM social_chat_room_messages WHERE room_id = ?), last_read_message_id)
                WHERE room_id = ? AND user_id = ?
                """, roomId, roomId, userId);
    }
}
