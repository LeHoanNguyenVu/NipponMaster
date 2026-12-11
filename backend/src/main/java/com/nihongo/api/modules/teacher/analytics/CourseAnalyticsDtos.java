package com.nihongo.api.modules.teacher.analytics;

import java.math.BigDecimal;
import java.util.List;

public final class CourseAnalyticsDtos {

    private CourseAnalyticsDtos() {
    }

    public record StudentAnalyticsRowDto(
            Long studentId,
            String studentName,
            String studentEmail,
            String studentAvatarUrl,
            int completedItems,
            int totalItems,
            int completionPercent,
            BigDecimal averageScorePercent,
            int attendedSessions,
            int totalSessions,
            int attendancePercent,
            int missedSessions,
            boolean atRisk,
            List<String> riskReasons
    ) {
    }

    public record CourseAnalyticsDto(
            Long classroomId,
            String classroomName,
            int totalStudents,
            int totalSessions,
            int averageCompletionPercent,
            BigDecimal averageScorePercent,
            int averageAttendancePercent,
            int atRiskCount,
            List<StudentAnalyticsRowDto> students
    ) {
    }

    public record RemindStudentRequest(
            String message
    ) {
    }
}
