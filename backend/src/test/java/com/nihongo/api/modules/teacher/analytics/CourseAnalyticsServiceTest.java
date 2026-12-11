package com.nihongo.api.modules.teacher.analytics;

import com.nihongo.api.common.exception.BusinessException;
import com.nihongo.api.modules.social.common.SocialRateLimiter;
import com.nihongo.api.modules.teacher.analytics.CourseAnalyticsDtos.*;
import com.nihongo.api.modules.teacher.assessment.AssessmentDtos.CourseGradesDto;
import com.nihongo.api.modules.teacher.assessment.AssessmentDtos.GradeMatrixRowDto;
import com.nihongo.api.modules.teacher.assessment.CourseAssessmentService;
import com.nihongo.api.modules.teacher.common.CourseNotificationHelper;
import com.nihongo.api.modules.teacher.course.CourseRepository;
import com.nihongo.api.modules.teacher.course.CourseRepository.CourseRow;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.access.AccessDeniedException;

import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class CourseAnalyticsServiceTest {

    @Mock
    private CourseRepository courseRepository;

    @Mock
    private CourseAnalyticsRepository analyticsRepository;

    @Mock
    private CourseAssessmentService assessmentService;

    @Mock
    private CourseNotificationHelper notificationHelper;

    @Mock
    private SocialRateLimiter rateLimiter;

    private CourseAnalyticsService service;

    @BeforeEach
    void setUp() {
        service = new CourseAnalyticsService(
                courseRepository, analyticsRepository, assessmentService, notificationHelper, rateLimiter
        );
    }

    private CourseRow makeCourse(Long id, Long teacherId, int totalItems) {
        return new CourseRow(
                id, "Lớp N3 Thực Chiến", "Mô tả", "N3-01", "HK1", "N3", "emerald",
                "PUBLIC", "PUBLISHED", "CLASS-N3-1111", null,
                teacherId, "Sensei Yamada", "gv@nippon.local", null,
                2, 50, false, false, 0, totalItems, 0L, OffsetDateTime.now(ZoneOffset.UTC)
        );
    }

    @Test
    void getCourseAnalytics_flagsAtRiskStudentsAccurately() {
        when(courseRepository.findCourseById(10L, 5L)).thenReturn(Optional.of(makeCourse(10L, 5L, 10)));
        when(analyticsRepository.countCompletedSessions(10L)).thenReturn(4);

        GradeMatrixRowDto strong = new GradeMatrixRowDto(
                101L, "An", "an@local", null, Map.of(), Map.of(), new BigDecimal("85.0"), 80, 4
        );
        GradeMatrixRowDto weak = new GradeMatrixRowDto(
                102L, "Bình", "binh@local", null, Map.of(), Map.of(), new BigDecimal("40.0"), 30, 1
        );
        CourseGradesDto grades = new CourseGradesDto(
                10L, "Lớp N3 Thực Chiến", true, List.of(), List.of(), null, 0, 0, List.of(strong, weak)
        );
        when(assessmentService.getCourseGrades(10L, 5L, false)).thenReturn(grades);

        CourseAnalyticsDto res = service.getCourseAnalytics(10L, 5L, false);
        assertEquals(2, res.totalStudents());
        assertEquals(1, res.atRiskCount());
        assertFalse(res.students().get(0).atRisk());
        assertTrue(res.students().get(1).atRisk());
        assertEquals(3, res.students().get(1).riskReasons().size());
    }

    @Test
    void remindStudent_enforcesOwnershipEnrollmentAndRateLimit() {
        when(courseRepository.findCourseById(10L, 99L)).thenReturn(Optional.of(makeCourse(10L, 5L, 10)));
        assertThrows(AccessDeniedException.class, () ->
                service.remindStudent(10L, 102L, 99L, false, new RemindStudentRequest("Cố lên"))
        );

        when(courseRepository.findCourseById(10L, 5L)).thenReturn(Optional.of(makeCourse(10L, 5L, 10)));
        when(courseRepository.isActiveEnrolled(10L, 999L)).thenReturn(false);
        assertThrows(BusinessException.class, () ->
                service.remindStudent(10L, 999L, 5L, false, null)
        );

        when(courseRepository.isActiveEnrolled(10L, 102L)).thenReturn(true);
        service.remindStudent(10L, 102L, 5L, false, new RemindStudentRequest("Nhớ làm bài tuần 2 nhé!"));
        verify(rateLimiter).checkLimit(eq("course_remind:10"), eq(102L), eq(3), eq(86400L), anyString());
        verify(notificationHelper).notifyStudent(
                eq(102L), eq(5L), eq(CourseNotificationHelper.TYPE_REMINDER), eq("COURSE"), eq(10L), contains("tuần 2")
        );
    }
}
