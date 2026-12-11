package com.nihongo.api.modules.teacher.analytics;

import com.nihongo.api.common.exception.BusinessException;
import com.nihongo.api.common.exception.ResourceNotFoundException;
import com.nihongo.api.modules.social.common.SocialRateLimiter;
import com.nihongo.api.modules.teacher.analytics.CourseAnalyticsDtos.*;
import com.nihongo.api.modules.teacher.assessment.AssessmentDtos.CourseGradesDto;
import com.nihongo.api.modules.teacher.assessment.AssessmentDtos.GradeMatrixRowDto;
import com.nihongo.api.modules.teacher.assessment.CourseAssessmentService;
import com.nihongo.api.modules.teacher.common.CourseNotificationHelper;
import com.nihongo.api.modules.teacher.common.CourseSecurityLimits;
import com.nihongo.api.modules.teacher.course.CourseRepository;
import com.nihongo.api.modules.teacher.course.CourseRepository.CourseRow;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.List;

@Service
@RequiredArgsConstructor
public class CourseAnalyticsService {

    private final CourseRepository courseRepository;
    private final CourseAnalyticsRepository analyticsRepository;
    private final CourseAssessmentService assessmentService;
    private final CourseNotificationHelper notificationHelper;
    private final SocialRateLimiter rateLimiter;

    @Transactional(readOnly = true)
    public CourseAnalyticsDto getCourseAnalytics(Long classroomId, Long actorId, boolean isAdmin) {
        CourseRow course = requireManageCourse(classroomId, actorId, isAdmin);
        CourseGradesDto grades = assessmentService.getCourseGrades(classroomId, actorId, isAdmin);
        int totalSessions = analyticsRepository.countCompletedSessions(classroomId);
        int totalItems = course.totalItems();

        List<StudentAnalyticsRowDto> rows = new ArrayList<>();
        int sumCompletion = 0;
        int sumAttendance = 0;
        int atRiskCount = 0;
        BigDecimal scoreSum = BigDecimal.ZERO;
        int scoredStudents = 0;

        for (GradeMatrixRowDto r : grades.rows()) {
            int completedItems = totalItems > 0
                    ? Math.round(r.completionPercent() * totalItems / 100f)
                    : 0;
            int attended = Math.min(r.attendedSessions(), Math.max(totalSessions, r.attendedSessions()));
            int missed = Math.max(0, totalSessions - attended);
            int attendancePct = totalSessions > 0
                    ? Math.min(100, Math.round(attended * 100f / totalSessions))
                    : 100;

            List<String> reasons = new ArrayList<>();
            if (totalItems > 0 && r.completionPercent() < 40) {
                reasons.add("Tiến độ < 40% (" + r.completionPercent() + "%)");
            }
            if (totalSessions >= 2 && missed >= 2) {
                reasons.add("Vắng " + missed + "/" + totalSessions + " buổi");
            }
            if (r.averagePercent() != null && r.averagePercent().compareTo(BigDecimal.valueOf(50)) < 0) {
                reasons.add("Điểm TB < 50% (" + r.averagePercent() + "%)");
            }

            boolean atRisk = !reasons.isEmpty();
            if (atRisk) atRiskCount++;
            sumCompletion += r.completionPercent();
            sumAttendance += attendancePct;
            if (r.averagePercent() != null) {
                scoreSum = scoreSum.add(r.averagePercent());
                scoredStudents++;
            }

            rows.add(new StudentAnalyticsRowDto(
                    r.studentId(),
                    r.studentName(),
                    r.studentEmail(),
                    r.studentAvatarUrl(),
                    completedItems,
                    totalItems,
                    r.completionPercent(),
                    r.averagePercent(),
                    attended,
                    totalSessions,
                    attendancePct,
                    missed,
                    atRisk,
                    reasons
            ));
        }

        int n = rows.size();
        int avgCompletion = n > 0 ? Math.round(sumCompletion / (float) n) : 0;
        int avgAttendance = n > 0 ? Math.round(sumAttendance / (float) n) : 100;
        BigDecimal avgScore = scoredStudents > 0
                ? scoreSum.divide(BigDecimal.valueOf(scoredStudents), 1, RoundingMode.HALF_UP)
                : null;

        return new CourseAnalyticsDto(
                classroomId,
                course.name(),
                n,
                totalSessions,
                avgCompletion,
                avgScore,
                avgAttendance,
                atRiskCount,
                rows
        );
    }

    public void remindStudent(
            Long classroomId,
            Long studentId,
            Long actorId,
            boolean isAdmin,
            RemindStudentRequest req
    ) {
        CourseRow course = requireManageCourse(classroomId, actorId, isAdmin);
        if (studentId == null || !courseRepository.isActiveEnrolled(classroomId, studentId)) {
            throw new BusinessException("Học viên không nằm trong danh sách lớp học này");
        }

        // Giới hạn chống spam: tối đa 3 lần nhắc nhở / 24h cho mỗi học viên trong cùng khóa học
        rateLimiter.checkLimit(
                "course_remind:" + classroomId,
                studentId,
                CourseSecurityLimits.RL_REMIND_MAX,
                CourseSecurityLimits.RL_REMIND_WINDOW_SEC,
                "Bạn đã gửi quá số lượt nhắc nhở cho học viên này hôm nay (tối đa 3 lần/ngày)."
        );

        String customMsg = (req != null && req.message() != null && !req.message().isBlank())
                ? req.message().trim()
                : "Hãy hoàn thành các học liệu, bài tập và tham gia đầy đủ các buổi học sắp tới nhé!";
        if (customMsg.length() > 120) {
            customMsg = customMsg.substring(0, 117) + "...";
        }

        notificationHelper.notifyStudent(
                studentId,
                actorId,
                CourseNotificationHelper.TYPE_REMINDER,
                "COURSE",
                classroomId,
                "[" + course.name() + "] " + customMsg
        );
    }

    @Transactional(readOnly = true)
    public String exportCourseAnalyticsCsv(Long classroomId, Long actorId, boolean isAdmin) {
        CourseAnalyticsDto data = getCourseAnalytics(classroomId, actorId, isAdmin);
        StringBuilder sb = new StringBuilder();
        sb.append('\uFEFF');
        sb.append("Học viên,Email,Hoàn thành (%),Điểm TB (%),Chuyên cần (buổi),Chuyên cần (%),Cảnh báo,Lý do\n");
        for (StudentAnalyticsRowDto s : data.students()) {
            sb.append(CourseSecurityLimits.csvSafe(s.studentName())).append(',')
                    .append(CourseSecurityLimits.csvSafe(s.studentEmail())).append(',')
                    .append(s.completionPercent()).append(',')
                    .append(s.averageScorePercent() != null ? s.averageScorePercent() : "").append(',')
                    .append(s.attendedSessions()).append('/').append(s.totalSessions()).append(',')
                    .append(s.attendancePercent()).append(',')
                    .append(s.atRisk() ? "Cần hỗ trợ" : "Ổn định").append(',')
                    .append(CourseSecurityLimits.csvSafe(String.join("; ", s.riskReasons()))).append('\n');
        }
        return sb.toString();
    }

    private CourseRow requireManageCourse(Long classroomId, Long actorId, boolean isAdmin) {
        CourseRow course = courseRepository.findCourseById(classroomId, actorId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy khóa học"));
        if (!isAdmin && !course.teacherId().equals(actorId)) {
            throw new AccessDeniedException("Bạn không có quyền xem phân tích khóa học này");
        }
        return course;
    }
}
