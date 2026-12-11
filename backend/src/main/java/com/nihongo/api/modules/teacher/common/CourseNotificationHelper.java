package com.nihongo.api.modules.teacher.common;

import com.nihongo.api.modules.social.notification.SocialNotificationService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.concurrent.CompletableFuture;

/**
 * Helper phát thông báo lớp học (DB + SSE chuông TopBar) tới toàn bộ học viên đang học trong lớp
 * mà không làm chậm request chính.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class CourseNotificationHelper {

    public static final String TYPE_NEW_MATERIAL = "COURSE_NEW_MATERIAL";
    public static final String TYPE_NEW_QUIZ = "COURSE_NEW_QUIZ";
    public static final String TYPE_NEW_ASSIGNMENT = "COURSE_NEW_ASSIGNMENT";
    public static final String TYPE_ASSIGNMENT_GRADED = "COURSE_ASSIGNMENT_GRADED";
    public static final String TYPE_MEETING_STARTED = "COURSE_MEETING_STARTED";
    public static final String TYPE_SCHEDULE_UPDATED = "COURSE_SCHEDULE_UPDATED";
    public static final String TYPE_REMINDER = "COURSE_REMINDER";
    public static final String TYPE_NEW_ENROLLMENT = "COURSE_NEW_ENROLLMENT";

    private final JdbcTemplate jdbc;
    private final SocialNotificationService socialNotificationService;

    public void notifyClassroomStudents(
            Long classroomId,
            Long actorId,
            String type,
            String targetType,
            Long targetId,
            String previewText
    ) {
        if (classroomId == null || actorId == null) {
            return;
        }
        List<Long> studentIds;
        try {
            studentIds = jdbc.queryForList("""
                    SELECT student_id
                    FROM public.classroom_students
                    WHERE classroom_id = ? AND COALESCE(status, 'ACTIVE') = 'ACTIVE'
                    LIMIT 500
                    """, Long.class, classroomId);
        } catch (Exception e) {
            log.warn("Không thể tải danh sách học viên lớp {} để gửi thông báo: {}", classroomId, e.getMessage());
            return;
        }

        if (studentIds.isEmpty()) {
            return;
        }

        CompletableFuture.runAsync(() -> {
            for (Long studentId : studentIds) {
                if (studentId != null && !studentId.equals(actorId)) {
                    socialNotificationService.notifySafely(
                            studentId, actorId, type, targetType, targetId, previewText
                    );
                }
            }
        });
    }

    public void notifyStudent(
            Long studentId,
            Long actorId,
            String type,
            String targetType,
            Long targetId,
            String previewText
    ) {
        if (studentId == null || actorId == null || studentId.equals(actorId)) {
            return;
        }
        CompletableFuture.runAsync(() ->
                socialNotificationService.notifySafely(studentId, actorId, type, targetType, targetId, previewText)
        );
    }
}
