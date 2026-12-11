package com.nihongo.api.modules.teacher.meet;

import com.nihongo.api.modules.teacher.meet.MeetDtos.AttendanceRowDto;
import com.nihongo.api.modules.teacher.meet.MeetDtos.MeetingChatDto;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;

@Repository
@RequiredArgsConstructor
public class MeetRepository {

    private final JdbcTemplate jdbc;

    public record RoomRow(
            Long id,
            String roomCode,
            String title,
            Long classroomId,
            String classroomName,
            Long scheduleId,
            Long hostId,
            String hostName,
            String accessMode,
            String passcodeHash,
            String status,
            OffsetDateTime startedAt,
            OffsetDateTime endedAt,
            OffsetDateTime createdAt
    ) {
    }

    public record UserProfileRow(Long id, String fullName, String avatarUrl) {
    }

    private static OffsetDateTime toOffset(Timestamp ts) {
        return ts == null ? null : ts.toInstant().atOffset(ZoneOffset.UTC);
    }

    private static final String BASE_ROOM_SELECT = """
            SELECT r.id, r.room_code, r.title, r.classroom_id,
                   c.name AS classroom_name,
                   r.schedule_id, r.host_id,
                   COALESCE(h.full_name, 'Giảng viên') AS host_name,
                   r.access_mode, r.passcode_hash, r.status,
                   r.started_at, r.ended_at, r.created_at
            FROM public.meeting_rooms r
            LEFT JOIN public.classrooms c ON c.id = r.classroom_id
            LEFT JOIN public.users h ON h.id = r.host_id
            """;

    private static final RowMapper<RoomRow> ROOM_MAPPER = (rs, i) -> new RoomRow(
            rs.getLong("id"),
            rs.getString("room_code"),
            rs.getString("title"),
            rs.getObject("classroom_id") == null ? null : rs.getLong("classroom_id"),
            rs.getString("classroom_name"),
            rs.getObject("schedule_id") == null ? null : rs.getLong("schedule_id"),
            rs.getLong("host_id"),
            rs.getString("host_name"),
            rs.getString("access_mode"),
            rs.getString("passcode_hash"),
            rs.getString("status"),
            toOffset(rs.getTimestamp("started_at")),
            toOffset(rs.getTimestamp("ended_at")),
            toOffset(rs.getTimestamp("created_at"))
    );

    public Optional<RoomRow> findByRoomCode(String roomCode) {
        List<RoomRow> list = jdbc.query(BASE_ROOM_SELECT + " WHERE r.room_code = ?", ROOM_MAPPER, roomCode);
        return list.isEmpty() ? Optional.empty() : Optional.of(list.get(0));
    }

    public Optional<RoomRow> findById(Long id) {
        List<RoomRow> list = jdbc.query(BASE_ROOM_SELECT + " WHERE r.id = ?", ROOM_MAPPER, id);
        return list.isEmpty() ? Optional.empty() : Optional.of(list.get(0));
    }

    public List<RoomRow> findRoomsForUser(Long userId, boolean isTeacher, boolean isAdmin) {
        if (isAdmin) {
            return jdbc.query(BASE_ROOM_SELECT + " ORDER BY r.created_at DESC LIMIT 50", ROOM_MAPPER);
        }
        if (isTeacher) {
            return jdbc.query(
                    BASE_ROOM_SELECT + " WHERE r.host_id = ? ORDER BY r.created_at DESC LIMIT 50",
                    ROOM_MAPPER, userId
            );
        }
        return jdbc.query(
                BASE_ROOM_SELECT + """
                        WHERE r.status = 'LIVE'
                          AND (
                              EXISTS (
                                  SELECT 1 FROM public.classroom_students cs
                                  WHERE cs.classroom_id = r.classroom_id AND cs.student_id = ? AND COALESCE(cs.status, 'ACTIVE') = 'ACTIVE'
                              )
                              OR EXISTS (
                                  SELECT 1 FROM public.meeting_participants mp
                                  WHERE mp.room_id = r.id AND mp.user_id = ?
                              )
                          )
                        ORDER BY r.created_at DESC LIMIT 30
                        """,
                ROOM_MAPPER, userId, userId
        );
    }

    public boolean existsRoomCode(String roomCode) {
        Integer cnt = jdbc.queryForObject(
                "SELECT COUNT(*) FROM public.meeting_rooms WHERE room_code = ?", Integer.class, roomCode
        );
        return cnt != null && cnt > 0;
    }

    public Long insertRoom(
            String roomCode,
            String title,
            Long classroomId,
            Long scheduleId,
            Long hostId,
            String accessMode,
            String passcodeHash
    ) {
        return jdbc.queryForObject("""
                INSERT INTO public.meeting_rooms
                    (room_code, title, classroom_id, schedule_id, host_id, access_mode, passcode_hash, status, started_at, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, 'LIVE', NOW(), NOW())
                RETURNING id
                """,
                Long.class,
                roomCode, title, classroomId, scheduleId, hostId, accessMode, passcodeHash
        );
    }

    public void attachRoomCodeToSchedule(Long scheduleId, String roomCode) {
        jdbc.update(
                "UPDATE public.class_schedules SET meeting_room_code = ?, status = 'LIVE', updated_at = NOW() WHERE id = ?",
                roomCode, scheduleId
        );
    }

    public void setClassroomDefaultMeetUrl(Long classroomId, String meetHashUrl) {
        jdbc.update(
                "UPDATE public.classrooms SET default_meet_url = ?, updated_at = NOW() WHERE id = ?",
                meetHashUrl, classroomId
        );
    }

    public void markRoomEnded(Long roomId, Long scheduleId) {
        jdbc.update(
                "UPDATE public.meeting_rooms SET status = 'ENDED', ended_at = NOW() WHERE id = ?",
                roomId
        );
        if (scheduleId != null) {
            jdbc.update(
                    "UPDATE public.class_schedules SET status = 'COMPLETED', updated_at = NOW() WHERE id = ?",
                    scheduleId
            );
        }
    }

    // --- Participants & Auto-Attendance ---

    public void recordJoin(Long roomId, Long userId, boolean isHost) {
        int updated = jdbc.update("""
                UPDATE public.meeting_participants
                SET left_at = NULL,
                    role_in_room = CASE WHEN ? THEN 'HOST' ELSE role_in_room END,
                    attendance_status = CASE WHEN attendance_status = 'ABSENT' THEN 'PRESENT' ELSE attendance_status END
                WHERE room_id = ? AND user_id = ?
                """, isHost, roomId, userId);
        if (updated == 0) {
            jdbc.update("""
                    INSERT INTO public.meeting_participants
                        (room_id, user_id, role_in_room, joined_at, duration_seconds, attendance_status)
                    VALUES (?, ?, ?, NOW(), 0, 'PRESENT')
                    """, roomId, userId, isHost ? "HOST" : "PARTICIPANT");
        }
    }

    public void recordLeave(Long roomId, Long userId, int sessionDurationSeconds) {
        int safeSeconds = Math.max(0, sessionDurationSeconds);
        jdbc.update("""
                UPDATE public.meeting_participants
                SET left_at = NOW(),
                    duration_seconds = duration_seconds + ?
                WHERE room_id = ? AND user_id = ?
                """, safeSeconds, roomId, userId);
    }

    public List<AttendanceRowDto> findAttendance(Long roomId, Long classroomId) {
        if (classroomId != null) {
            // Bao gồm cả học viên trong lớp chưa vào phòng (trạng thái ABSENT)
            return jdbc.query("""
                    SELECT u.id AS user_id, u.full_name, u.email,
                           COALESCE(mp.role_in_room, 'PARTICIPANT') AS role_in_room,
                           mp.joined_at, mp.left_at,
                           COALESCE(mp.duration_seconds, 0) AS duration_seconds,
                           COALESCE(mp.attendance_status, 'ABSENT') AS attendance_status
                    FROM (
                        SELECT student_id AS uid FROM public.classroom_students
                        WHERE classroom_id = ? AND COALESCE(status, 'ACTIVE') = 'ACTIVE'
                        UNION
                        SELECT user_id AS uid FROM public.meeting_participants WHERE room_id = ?
                    ) roster
                    JOIN public.users u ON u.id = roster.uid
                    LEFT JOIN public.meeting_participants mp ON mp.room_id = ? AND mp.user_id = u.id
                    ORDER BY CASE WHEN COALESCE(mp.role_in_room, 'PARTICIPANT') = 'HOST' THEN 0 ELSE 1 END,
                             COALESCE(mp.attendance_status, 'ABSENT') ASC,
                             LOWER(u.full_name) ASC
                    """, (rs, i) -> new AttendanceRowDto(
                    rs.getLong("user_id"),
                    rs.getString("full_name"),
                    rs.getString("email"),
                    rs.getString("role_in_room"),
                    toOffset(rs.getTimestamp("joined_at")),
                    toOffset(rs.getTimestamp("left_at")),
                    rs.getInt("duration_seconds"),
                    rs.getString("attendance_status")
            ), classroomId, roomId, roomId);
        }

        return jdbc.query("""
                SELECT u.id AS user_id, u.full_name, u.email,
                       mp.role_in_room, mp.joined_at, mp.left_at,
                       mp.duration_seconds, mp.attendance_status
                FROM public.meeting_participants mp
                JOIN public.users u ON u.id = mp.user_id
                WHERE mp.room_id = ?
                ORDER BY CASE WHEN mp.role_in_room = 'HOST' THEN 0 ELSE 1 END, mp.joined_at ASC
                """, (rs, i) -> new AttendanceRowDto(
                rs.getLong("user_id"),
                rs.getString("full_name"),
                rs.getString("email"),
                rs.getString("role_in_room"),
                toOffset(rs.getTimestamp("joined_at")),
                toOffset(rs.getTimestamp("left_at")),
                rs.getInt("duration_seconds"),
                rs.getString("attendance_status")
        ), roomId);
    }

    public void upsertAttendanceStatus(Long roomId, Long userId, String status) {
        int updated = jdbc.update(
                "UPDATE public.meeting_participants SET attendance_status = ? WHERE room_id = ? AND user_id = ?",
                status, roomId, userId
        );
        if (updated == 0) {
            jdbc.update("""
                    INSERT INTO public.meeting_participants
                        (room_id, user_id, role_in_room, joined_at, left_at, duration_seconds, attendance_status)
                    VALUES (?, ?, 'PARTICIPANT', NOW(), NOW(), 0, ?)
                    """, roomId, userId, status);
        }
    }

    // --- Chat Messages ---

    public Long insertChatMessage(Long roomId, Long senderId, String content) {
        return jdbc.queryForObject("""
                INSERT INTO public.meeting_chat_messages (room_id, sender_id, content, created_at)
                VALUES (?, ?, ?, NOW())
                RETURNING id
                """, Long.class, roomId, senderId, content);
    }

    public List<MeetingChatDto> findRecentChat(Long roomId, Long hostId) {
        return jdbc.query("""
                SELECT m.id, m.sender_id, COALESCE(u.full_name, 'Người dùng') AS sender_name,
                       m.content, m.created_at
                FROM public.meeting_chat_messages m
                LEFT JOIN public.users u ON u.id = m.sender_id
                WHERE m.room_id = ?
                ORDER BY m.created_at ASC, m.id ASC
                LIMIT 100
                """, (rs, i) -> new MeetingChatDto(
                rs.getLong("id"),
                rs.getLong("sender_id"),
                rs.getString("sender_name"),
                rs.getLong("sender_id") == hostId,
                rs.getString("content"),
                toOffset(rs.getTimestamp("created_at"))
        ), roomId);
    }

    public boolean hasParticipated(Long roomId, Long userId) {
        Integer cnt = jdbc.queryForObject(
                "SELECT COUNT(*) FROM public.meeting_participants WHERE room_id = ? AND user_id = ?",
                Integer.class, roomId, userId
        );
        return cnt != null && cnt > 0;
    }

    public String findRoomStatus(Long roomId) {
        List<String> list = jdbc.query(
                "SELECT status FROM public.meeting_rooms WHERE id = ?",
                (rs, i) -> rs.getString("status"),
                roomId
        );
        return list.isEmpty() ? null : list.get(0);
    }

    public Optional<UserProfileRow> findUserProfile(Long userId) {
        List<UserProfileRow> list = jdbc.query(
                "SELECT id, COALESCE(full_name, 'Người tham gia') AS full_name, avatar_url FROM public.users WHERE id = ?",
                (rs, i) -> new UserProfileRow(rs.getLong("id"), rs.getString("full_name"), rs.getString("avatar_url")),
                userId
        );
        return list.isEmpty() ? Optional.empty() : Optional.of(list.get(0));
    }
}
