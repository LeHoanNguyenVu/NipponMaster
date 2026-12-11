package com.nihongo.api.modules.teacher.analytics;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
@RequiredArgsConstructor
public class CourseAnalyticsRepository {

    private final JdbcTemplate jdbc;

    /**
     * Đếm số buổi học thực tế của lớp để tính tỷ lệ chuyên cần:
     * lấy giá trị lớn hơn giữa số phòng Meet đã diễn ra (LIVE/ENDED) và số buổi lịch đã COMPLETED.
     */
    public int countCompletedSessions(Long classroomId) {
        Integer meetRooms = jdbc.queryForObject("""
                SELECT COUNT(*)
                FROM public.meeting_rooms
                WHERE classroom_id = ? AND status IN ('LIVE', 'ENDED')
                """, Integer.class, classroomId);
        Integer completedSchedules = jdbc.queryForObject("""
                SELECT COUNT(*)
                FROM public.class_schedules
                WHERE classroom_id = ? AND status = 'COMPLETED'
                """, Integer.class, classroomId);
        return Math.max(meetRooms == null ? 0 : meetRooms, completedSchedules == null ? 0 : completedSchedules);
    }
}
