package com.nihongo.api.modules.teacher.schedule;

import com.nihongo.api.modules.teacher.schedule.ScheduleDtos.CalendarEventDto;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

@Repository
@RequiredArgsConstructor
public class ClassScheduleRepository {

    private final JdbcTemplate jdbc;

    private static OffsetDateTime toOffset(Timestamp ts) {
        return ts == null ? null : ts.toInstant().atOffset(ZoneOffset.UTC);
    }

    private static final String BASE_SELECT = """
            SELECT s.id,
                   'CLASS_SESSION' AS event_type,
                   s.classroom_id,
                   c.name AS classroom_name,
                   COALESCE(c.course_code, c.join_code) AS course_code,
                   c.level AS jlpt_level,
                   s.teacher_id,
                   COALESCE(t.full_name, 'Giảng viên') AS teacher_name,
                   s.title,
                   s.description,
                   s.start_time,
                   s.end_time,
                   s.meeting_room_code,
                   s.meeting_url,
                   s.location,
                   s.recurrence_group_id,
                   s.status
            FROM public.class_schedules s
            JOIN public.classrooms c ON c.id = s.classroom_id
            LEFT JOIN public.users t ON t.id = s.teacher_id
            """;

    private static final RowMapper<CalendarEventDto> EVENT_MAPPER = (rs, i) -> new CalendarEventDto(
            rs.getLong("id"),
            rs.getString("event_type"),
            rs.getLong("classroom_id"),
            rs.getString("classroom_name"),
            rs.getString("course_code"),
            rs.getString("jlpt_level"),
            rs.getLong("teacher_id"),
            rs.getString("teacher_name"),
            rs.getString("title"),
            rs.getString("description"),
            toOffset(rs.getTimestamp("start_time")),
            toOffset(rs.getTimestamp("end_time")),
            rs.getString("meeting_room_code"),
            rs.getString("meeting_url"),
            rs.getString("location"),
            rs.getString("recurrence_group_id"),
            rs.getString("status")
    );

    public List<CalendarEventDto> findEventsForUser(
            Long userId,
            boolean isTeacher,
            boolean isAdmin,
            OffsetDateTime from,
            OffsetDateTime to,
            Long classroomId
    ) {
        StringBuilder sql = new StringBuilder(BASE_SELECT);
        List<Object> params = new ArrayList<>();

        sql.append(" WHERE s.start_time >= ? AND s.start_time <= ? ");
        params.add(Timestamp.from(from.toInstant()));
        params.add(Timestamp.from(to.toInstant()));

        if (classroomId != null) {
            sql.append(" AND s.classroom_id = ? ");
            params.add(classroomId);
        }

        if (!isAdmin) {
            if (isTeacher) {
                sql.append(" AND (s.teacher_id = ? OR c.teacher_id = ? OR EXISTS (SELECT 1 FROM public.classroom_students cs WHERE cs.classroom_id = s.classroom_id AND cs.student_id = ? AND COALESCE(cs.status, 'ACTIVE') = 'ACTIVE')) ");
                params.add(userId);
                params.add(userId);
                params.add(userId);
            } else {
                sql.append(" AND EXISTS (SELECT 1 FROM public.classroom_students cs WHERE cs.classroom_id = s.classroom_id AND cs.student_id = ? AND COALESCE(cs.status, 'ACTIVE') = 'ACTIVE') ");
                params.add(userId);
            }
        }

        sql.append(" ORDER BY s.start_time ASC, s.id ASC ");
        List<CalendarEventDto> events = new ArrayList<>(jdbc.query(sql.toString(), EVENT_MAPPER, params.toArray()));
        events.addAll(findDeadlineEventsForUser(
                "public.course_assignments", "ASSIGNMENT_DUE",
                userId, isTeacher, isAdmin, from, to, classroomId
        ));
        events.addAll(findDeadlineEventsForUser(
                "public.course_quizzes", "QUIZ_DUE",
                userId, isTeacher, isAdmin, from, to, classroomId
        ));
        events.sort((a, b) -> {
            if (a.startTime() == null && b.startTime() == null) return 0;
            if (a.startTime() == null) return 1;
            if (b.startTime() == null) return -1;
            return a.startTime().compareTo(b.startTime());
        });
        return events;
    }

    private List<CalendarEventDto> findDeadlineEventsForUser(
            String tableName,
            String eventType,
            Long userId,
            boolean isTeacher,
            boolean isAdmin,
            OffsetDateTime from,
            OffsetDateTime to,
            Long classroomId
    ) {
        StringBuilder sql = new StringBuilder("""
                SELECT t_src.id,
                       ? AS event_type,
                       t_src.classroom_id,
                       c.name AS classroom_name,
                       COALESCE(c.course_code, c.join_code) AS course_code,
                       c.level AS jlpt_level,
                       c.teacher_id,
                       COALESCE(u.full_name, 'Giảng viên') AS teacher_name,
                       t_src.title,
                       NULL::text AS description,
                       t_src.due_at AS start_time,
                       t_src.due_at AS end_time,
                       NULL::varchar AS meeting_room_code,
                       NULL::varchar AS meeting_url,
                       NULL::varchar AS location,
                       NULL::varchar AS recurrence_group_id,
                       'SCHEDULED' AS status
                FROM %s t_src
                JOIN public.classrooms c ON c.id = t_src.classroom_id
                LEFT JOIN public.users u ON u.id = c.teacher_id
                LEFT JOIN public.course_items ci ON ci.id = t_src.course_item_id
                LEFT JOIN public.course_sections sec ON sec.id = ci.section_id
                WHERE t_src.due_at IS NOT NULL
                  AND t_src.due_at >= ? AND t_src.due_at <= ?
                """.formatted(tableName));

        List<Object> params = new ArrayList<>();
        params.add(eventType);
        params.add(Timestamp.from(from.toInstant()));
        params.add(Timestamp.from(to.toInstant()));

        if (classroomId != null) {
            sql.append(" AND t_src.classroom_id = ? ");
            params.add(classroomId);
        }

        if (!isAdmin) {
            if (isTeacher) {
                sql.append(" AND (c.teacher_id = ? OR ((t_src.course_item_id IS NULL OR (ci.is_visible = TRUE AND sec.is_visible = TRUE)) AND EXISTS (SELECT 1 FROM public.classroom_students cs WHERE cs.classroom_id = t_src.classroom_id AND cs.student_id = ? AND COALESCE(cs.status, 'ACTIVE') = 'ACTIVE'))) ");
                params.add(userId);
                params.add(userId);
            } else {
                sql.append(" AND (t_src.course_item_id IS NULL OR (ci.is_visible = TRUE AND sec.is_visible = TRUE)) ");
                sql.append(" AND EXISTS (SELECT 1 FROM public.classroom_students cs WHERE cs.classroom_id = t_src.classroom_id AND cs.student_id = ? AND COALESCE(cs.status, 'ACTIVE') = 'ACTIVE') ");
                params.add(userId);
            }
        }

        sql.append(" ORDER BY t_src.due_at ASC, t_src.id ASC ");
        return jdbc.query(sql.toString(), EVENT_MAPPER, params.toArray());
    }

    public Optional<CalendarEventDto> findById(Long scheduleId) {
        List<CalendarEventDto> list = jdbc.query(
                BASE_SELECT + " WHERE s.id = ? ",
                EVENT_MAPPER,
                scheduleId
        );
        return list.isEmpty() ? Optional.empty() : Optional.of(list.get(0));
    }

    public Long insert(
            Long classroomId,
            Long teacherId,
            String title,
            String description,
            OffsetDateTime startTime,
            OffsetDateTime endTime,
            String meetingRoomCode,
            String meetingUrl,
            String location,
            String recurrenceGroupId
    ) {
        return jdbc.queryForObject("""
                INSERT INTO public.class_schedules
                    (classroom_id, teacher_id, title, description, start_time, end_time,
                     meeting_room_code, meeting_url, location, recurrence_group_id, status, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'SCHEDULED', NOW(), NOW())
                RETURNING id
                """,
                Long.class,
                classroomId,
                teacherId,
                title,
                description,
                Timestamp.from(startTime.toInstant()),
                Timestamp.from(endTime.toInstant()),
                meetingRoomCode,
                meetingUrl,
                location,
                recurrenceGroupId
        );
    }

    public void update(
            Long scheduleId,
            String title,
            String description,
            OffsetDateTime startTime,
            OffsetDateTime endTime,
            String meetingRoomCode,
            String meetingUrl,
            String location,
            String status
    ) {
        jdbc.update("""
                UPDATE public.class_schedules
                SET title = ?, description = ?, start_time = ?, end_time = ?,
                    meeting_room_code = ?, meeting_url = ?, location = ?, status = ?, updated_at = NOW()
                WHERE id = ?
                """,
                title,
                description,
                Timestamp.from(startTime.toInstant()),
                Timestamp.from(endTime.toInstant()),
                meetingRoomCode,
                meetingUrl,
                location,
                status,
                scheduleId
        );
    }

    public void deleteById(Long scheduleId) {
        jdbc.update("DELETE FROM public.class_schedules WHERE id = ?", scheduleId);
    }

    public int deleteByRecurrenceGroup(Long classroomId, String recurrenceGroupId) {
        return jdbc.update(
                "DELETE FROM public.class_schedules WHERE classroom_id = ? AND recurrence_group_id = ?",
                classroomId, recurrenceGroupId
        );
    }
}
