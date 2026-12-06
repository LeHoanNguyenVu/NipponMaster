package com.nihongo.api.modules.social.friend;

import com.nihongo.api.modules.social.friend.SocialFriendDtos.*;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.OffsetDateTime;
import java.util.*;

@Repository
@RequiredArgsConstructor
public class SocialFriendRepository {

    private final JdbcTemplate jdbc;

    public record FriendshipRow(Long id, Long requesterId, Long addresseeId, String status) {
    }

    public boolean userExistsAndActive(Long userId) {
        Integer cnt = jdbc.queryForObject(
                "SELECT COUNT(*) FROM users WHERE id = ? AND is_active = TRUE",
                Integer.class, userId
        );
        return cnt != null && cnt > 0;
    }

    public Optional<FriendshipRow> findFriendshipBetween(Long userA, Long userB) {
        List<FriendshipRow> list = jdbc.query("""
                SELECT id, requester_id, addressee_id, status
                FROM social_friendships
                WHERE LEAST(requester_id, addressee_id) = LEAST(?, ?)
                  AND GREATEST(requester_id, addressee_id) = GREATEST(?, ?)
                """,
                (rs, i) -> new FriendshipRow(
                        rs.getLong("id"),
                        rs.getLong("requester_id"),
                        rs.getLong("addressee_id"),
                        rs.getString("status")
                ),
                userA, userB, userA, userB
        );
        return list.isEmpty() ? Optional.empty() : Optional.of(list.get(0));
    }

    public void insertFriendship(Long requesterId, Long addresseeId, String status) {
        jdbc.update("""
                INSERT INTO social_friendships (requester_id, addressee_id, status)
                VALUES (?, ?, ?)
                """, requesterId, addresseeId, status);
    }

    public void updateFriendship(Long id, Long requesterId, Long addresseeId, String status) {
        jdbc.update("""
                UPDATE social_friendships
                SET requester_id = ?, addressee_id = ?, status = ?, updated_at = NOW()
                WHERE id = ?
                """, requesterId, addresseeId, status, id);
    }

    public int deleteFriendshipBetween(Long userA, Long userB) {
        return jdbc.update("""
                DELETE FROM social_friendships
                WHERE LEAST(requester_id, addressee_id) = LEAST(?, ?)
                  AND GREATEST(requester_id, addressee_id) = GREATEST(?, ?)
                """, userA, userB, userA, userB);
    }

    public List<FriendUserDto> findAcceptedFriends(Long userId) {
        return jdbc.query("""
                SELECT u.id, u.full_name, u.avatar_url, u.jlpt_level, u.target_level, u.role,
                       p.bio, f.updated_at AS connected_at
                FROM social_friendships f
                JOIN users u ON u.id = CASE WHEN f.requester_id = ? THEN f.addressee_id ELSE f.requester_id END
                LEFT JOIN social_user_profiles p ON p.user_id = u.id
                WHERE f.status = 'ACCEPTED'
                  AND (f.requester_id = ? OR f.addressee_id = ?)
                  AND u.is_active = TRUE
                ORDER BY f.updated_at DESC
                """,
                (rs, i) -> mapFriendUser(rs, "ACCEPTED", rs.getObject("connected_at", OffsetDateTime.class)),
                userId, userId, userId
        );
    }

    public List<FriendUserDto> findIncomingRequests(Long userId) {
        return jdbc.query("""
                SELECT u.id, u.full_name, u.avatar_url, u.jlpt_level, u.target_level, u.role,
                       p.bio, f.created_at AS connected_at
                FROM social_friendships f
                JOIN users u ON u.id = f.requester_id
                LEFT JOIN social_user_profiles p ON p.user_id = u.id
                WHERE f.status = 'PENDING'
                  AND f.addressee_id = ?
                  AND u.is_active = TRUE
                ORDER BY f.created_at DESC
                """,
                (rs, i) -> mapFriendUser(rs, "PENDING_RECEIVED", rs.getObject("connected_at", OffsetDateTime.class)),
                userId
        );
    }

    public List<FriendUserDto> findOutgoingRequests(Long userId) {
        return jdbc.query("""
                SELECT u.id, u.full_name, u.avatar_url, u.jlpt_level, u.target_level, u.role,
                       p.bio, f.created_at AS connected_at
                FROM social_friendships f
                JOIN users u ON u.id = f.addressee_id
                LEFT JOIN social_user_profiles p ON p.user_id = u.id
                WHERE f.status = 'PENDING'
                  AND f.requester_id = ?
                  AND u.is_active = TRUE
                ORDER BY f.created_at DESC
                """,
                (rs, i) -> mapFriendUser(rs, "PENDING_SENT", rs.getObject("connected_at", OffsetDateTime.class)),
                userId
        );
    }

    public List<FriendUserDto> findStudyBuddySuggestions(Long userId, int limit) {
        return jdbc.query("""
                WITH me AS (
                    SELECT jlpt_level, target_level FROM users WHERE id = ?
                )
                SELECT u.id, u.full_name, u.avatar_url, u.jlpt_level, u.target_level, u.role,
                       p.bio
                FROM users u
                CROSS JOIN me
                LEFT JOIN social_user_profiles p ON p.user_id = u.id
                WHERE u.id <> ?
                  AND u.is_active = TRUE
                  AND u.role IN ('STUDENT', 'TEACHER')
                  AND NOT EXISTS (
                      SELECT 1 FROM social_friendships f
                      WHERE LEAST(f.requester_id, f.addressee_id) = LEAST(?, u.id)
                        AND GREATEST(f.requester_id, f.addressee_id) = GREATEST(?, u.id)
                  )
                ORDER BY
                  (CASE WHEN u.jlpt_level = me.jlpt_level THEN 0
                        WHEN me.target_level IS NOT NULL AND u.target_level = me.target_level THEN 1
                        ELSE 2 END),
                  u.id DESC
                LIMIT ?
                """,
                (rs, i) -> mapFriendUser(rs, "NONE", null),
                userId, userId, userId, userId, limit
        );
    }

    public List<FriendUserDto> searchUsers(Long viewerId, String query, int limit) {
        String like = "%" + query.trim() + "%";
        return jdbc.query("""
                SELECT u.id, u.full_name, u.avatar_url, u.jlpt_level, u.target_level, u.role,
                       p.bio,
                       f.status AS rel_status,
                       f.requester_id AS rel_requester
                FROM users u
                LEFT JOIN social_user_profiles p ON p.user_id = u.id
                LEFT JOIN social_friendships f
                  ON LEAST(f.requester_id, f.addressee_id) = LEAST(?, u.id)
                 AND GREATEST(f.requester_id, f.addressee_id) = GREATEST(?, u.id)
                WHERE u.id <> ?
                  AND u.is_active = TRUE
                  AND (f.status IS NULL OR f.status <> 'BLOCKED')
                  AND (u.full_name ILIKE ? OR u.jlpt_level ILIKE ?)
                ORDER BY u.full_name ASC
                LIMIT ?
                """,
                (rs, i) -> {
                    String st = rs.getString("rel_status");
                    Long reqId = rs.getObject("rel_requester", Long.class);
                    String status = resolveStatusLabel(st, reqId, viewerId);
                    return mapFriendUser(rs, status, null);
                },
                viewerId, viewerId, viewerId, like, like, limit
        );
    }

    public Optional<UserProfileDto> findUserProfile(Long targetUserId, Long viewerId) {
        List<UserProfileDto> list = jdbc.query("""
                SELECT u.id, u.full_name, u.avatar_url, u.jlpt_level, u.target_level, u.role,
                       p.cover_url, p.bio, p.study_goal,
                       (SELECT COUNT(*) FROM social_friendships f
                        WHERE f.status = 'ACCEPTED' AND (f.requester_id = u.id OR f.addressee_id = u.id)) AS friend_cnt,
                       (SELECT COUNT(*) FROM social_posts sp
                        WHERE sp.author_id = u.id AND sp.status = 'ACTIVE') AS post_cnt
                FROM users u
                LEFT JOIN social_user_profiles p ON p.user_id = u.id
                WHERE u.id = ? AND u.is_active = TRUE
                """,
                (rs, i) -> UserProfileDto.builder()
                        .id(rs.getLong("id"))
                        .fullName(rs.getString("full_name"))
                        .avatarUrl(rs.getString("avatar_url"))
                        .jlptLevel(rs.getString("jlpt_level"))
                        .targetLevel(rs.getString("target_level"))
                        .role(rs.getString("role"))
                        .coverUrl(rs.getString("cover_url"))
                        .bio(rs.getString("bio"))
                        .studyGoal(rs.getString("study_goal"))
                        .friendCount(rs.getInt("friend_cnt"))
                        .postCount(rs.getInt("post_cnt"))
                        .build(),
                targetUserId
        );
        if (list.isEmpty()) return Optional.empty();
        UserProfileDto profile = list.get(0);
        if (targetUserId.equals(viewerId)) {
            profile.setFriendshipStatus("SELF");
        } else {
            Optional<FriendshipRow> rel = findFriendshipBetween(viewerId, targetUserId);
            profile.setFriendshipStatus(
                    rel.map(r -> resolveStatusLabel(r.status(), r.requesterId(), viewerId)).orElse("NONE")
            );
        }
        return Optional.of(profile);
    }

    public void upsertProfile(Long userId, String coverUrl, String bio, String studyGoal) {
        jdbc.update("""
                INSERT INTO social_user_profiles (user_id, cover_url, bio, study_goal, updated_at)
                VALUES (?, ?, ?, ?, NOW())
                ON CONFLICT (user_id)
                DO UPDATE SET
                    cover_url = COALESCE(EXCLUDED.cover_url, social_user_profiles.cover_url),
                    bio = EXCLUDED.bio,
                    study_goal = EXCLUDED.study_goal,
                    updated_at = NOW()
                """, userId, coverUrl, bio, studyGoal);
    }

    // --- Study Groups ---

    public List<StudyGroupDto> findGroups(Long viewerId, String query) {
        StringBuilder sql = new StringBuilder("""
                SELECT g.id, g.name, g.description, g.jlpt_tag, g.creator_id, g.member_count, g.created_at,
                       u.full_name AS creator_name,
                       (m.user_id IS NOT NULL) AS is_joined
                FROM social_groups g
                JOIN users u ON u.id = g.creator_id
                LEFT JOIN social_group_members m ON m.group_id = g.id AND m.user_id = ?
                WHERE g.status = 'ACTIVE'
                """);
        List<Object> params = new ArrayList<>();
        params.add(viewerId);
        if (query != null && !query.isBlank()) {
            sql.append(" AND (g.name ILIKE ? OR g.description ILIKE ? OR g.jlpt_tag ILIKE ?) ");
            String like = "%" + query.trim() + "%";
            params.add(like);
            params.add(like);
            params.add(like);
        }
        sql.append(" ORDER BY is_joined DESC, g.member_count DESC, g.id DESC LIMIT 40 ");

        return jdbc.query(sql.toString(), (rs, i) -> {
            long creatorId = rs.getLong("creator_id");
            return StudyGroupDto.builder()
                    .id(rs.getLong("id"))
                    .name(rs.getString("name"))
                    .description(rs.getString("description"))
                    .jlptTag(rs.getString("jlpt_tag"))
                    .creatorId(creatorId)
                    .creatorName(rs.getString("creator_name"))
                    .memberCount(rs.getInt("member_count"))
                    .joined(rs.getBoolean("is_joined"))
                    .owner(creatorId == viewerId)
                    .createdAt(rs.getObject("created_at", OffsetDateTime.class))
                    .build();
        }, params.toArray());
    }

    public StudyGroupDto insertGroup(Long creatorId, String name, String description, String jlptTag) {
        Long id = jdbc.queryForObject("""
                INSERT INTO social_groups (name, description, jlpt_tag, creator_id, member_count)
                VALUES (?, ?, ?, ?, 1)
                RETURNING id
                """, Long.class, name, description, jlptTag, creatorId);
        jdbc.update("""
                INSERT INTO social_group_members (group_id, user_id, role)
                VALUES (?, ?, 'OWNER')
                ON CONFLICT DO NOTHING
                """, id, creatorId);
        return findGroupById(id, creatorId).orElseThrow();
    }

    public Optional<StudyGroupDto> findGroupById(Long groupId, Long viewerId) {
        List<StudyGroupDto> list = jdbc.query("""
                SELECT g.id, g.name, g.description, g.jlpt_tag, g.creator_id, g.member_count, g.created_at,
                       u.full_name AS creator_name,
                       (m.user_id IS NOT NULL) AS is_joined
                FROM social_groups g
                JOIN users u ON u.id = g.creator_id
                LEFT JOIN social_group_members m ON m.group_id = g.id AND m.user_id = ?
                WHERE g.id = ? AND g.status = 'ACTIVE'
                """, (rs, i) -> {
            long creatorId = rs.getLong("creator_id");
            return StudyGroupDto.builder()
                    .id(rs.getLong("id"))
                    .name(rs.getString("name"))
                    .description(rs.getString("description"))
                    .jlptTag(rs.getString("jlpt_tag"))
                    .creatorId(creatorId)
                    .creatorName(rs.getString("creator_name"))
                    .memberCount(rs.getInt("member_count"))
                    .joined(rs.getBoolean("is_joined"))
                    .owner(creatorId == viewerId)
                    .createdAt(rs.getObject("created_at", OffsetDateTime.class))
                    .build();
        }, viewerId, groupId);
        return list.isEmpty() ? Optional.empty() : Optional.of(list.get(0));
    }

    public void joinGroup(Long groupId, Long userId) {
        jdbc.update("""
                INSERT INTO social_group_members (group_id, user_id, role)
                VALUES (?, ?, 'MEMBER')
                ON CONFLICT (group_id, user_id) DO NOTHING
                """, groupId, userId);
        recomputeGroupMemberCount(groupId);
    }

    public void leaveGroup(Long groupId, Long userId) {
        jdbc.update("DELETE FROM social_group_members WHERE group_id = ? AND user_id = ? AND role <> 'OWNER'", groupId, userId);
        recomputeGroupMemberCount(groupId);
    }

    private void recomputeGroupMemberCount(Long groupId) {
        jdbc.update("""
                UPDATE social_groups
                SET member_count = (SELECT COUNT(*) FROM social_group_members WHERE group_id = ?)
                WHERE id = ?
                """, groupId, groupId);
    }

    private FriendUserDto mapFriendUser(ResultSet rs, String status, OffsetDateTime connectedAt) throws SQLException {
        return FriendUserDto.builder()
                .id(rs.getLong("id"))
                .fullName(rs.getString("full_name"))
                .avatarUrl(rs.getString("avatar_url"))
                .jlptLevel(rs.getString("jlpt_level"))
                .targetLevel(rs.getString("target_level"))
                .role(rs.getString("role"))
                .bio(rs.getString("bio"))
                .friendshipStatus(status)
                .connectedAt(connectedAt)
                .build();
    }

    static String resolveStatusLabel(String status, Long requesterId, Long viewerId) {
        if (status == null) return "NONE";
        if ("ACCEPTED".equals(status)) return "ACCEPTED";
        if ("BLOCKED".equals(status)) return "BLOCKED";
        if ("PENDING".equals(status)) {
            return (requesterId != null && requesterId.equals(viewerId)) ? "PENDING_SENT" : "PENDING_RECEIVED";
        }
        return "NONE";
    }
}
