package com.nihongo.api.modules.teacher.assessment;

import com.nihongo.api.common.exception.BusinessException;
import com.nihongo.api.modules.teacher.assessment.AssessmentDtos.*;
import com.nihongo.api.modules.teacher.assessment.CourseAssessmentRepository.*;
import com.nihongo.api.modules.teacher.common.CourseNotificationHelper;
import com.nihongo.api.modules.teacher.course.CourseMaterialService;
import com.nihongo.api.modules.teacher.course.CourseRepository;
import com.nihongo.api.modules.teacher.course.CourseRepository.CourseRow;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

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
class CourseAssessmentServiceTest {

    @Mock
    private CourseAssessmentRepository assessmentRepository;

    @Mock
    private CourseRepository courseRepository;

    @Mock
    private CourseMaterialService materialService;

    @Mock
    private CourseNotificationHelper notificationHelper;

    private CourseAssessmentService service;

    @BeforeEach
    void setUp() {
        service = new CourseAssessmentService(assessmentRepository, courseRepository, materialService, notificationHelper);
    }

    private CourseRow makeCourse(Long id, Long teacherId, boolean enrolled) {
        return new CourseRow(
                id, "Lớp N3 Thực Chiến", "Mô tả", "N3-01", "HK1", "N3", "emerald",
                "PUBLIC", "PUBLISHED", "CLASS-N3-1111", null,
                teacherId, "Sensei Yamada", "gv@nippon.local", null,
                12, 50, enrolled, false, 1, 5, 0L, OffsetDateTime.now(ZoneOffset.UTC)
        );
    }

    @Test
    void getQuiz_stripsCorrectAnswersAndExplanationForStudent() {
        QuizRow quiz = new QuizRow(10L, 1L, 100L, "Mini Quiz 1", "Desc", 15, 2, 60, null, true);
        QuestionRow q1 = new QuestionRow(501L, 10L, "Câu 1?", List.of("A", "B", "C"), 1, "Giải thích B", 2, 0);

        when(assessmentRepository.findQuizById(10L)).thenReturn(Optional.of(quiz));
        when(courseRepository.findCourseById(1L, 99L)).thenReturn(Optional.of(makeCourse(1L, 5L, true)));
        when(assessmentRepository.isCourseItemVisibleToStudents(100L)).thenReturn(true);
        when(assessmentRepository.findQuestionsByQuiz(10L)).thenReturn(List.of(q1));
        when(assessmentRepository.findAttempts(10L, 99L)).thenReturn(List.of());

        QuizDetailDto studentView = service.getQuiz(10L, 99L, false);
        assertFalse(studentView.canManage());
        assertEquals(1, studentView.questions().size());
        assertNull(studentView.questions().get(0).correctOptionIdx(), "Không được lộ đáp án đúng cho học viên trước khi nộp");
        assertNull(studentView.questions().get(0).explanation(), "Không được lộ giải thích cho học viên trước khi nộp");

        // Giảng viên xem thì vẫn thấy đáp án đúng
        when(courseRepository.findCourseById(1L, 5L)).thenReturn(Optional.of(makeCourse(1L, 5L, false)));
        when(assessmentRepository.findAttempts(10L, 5L)).thenReturn(List.of());
        QuizDetailDto teacherView = service.getQuiz(10L, 5L, false);
        assertTrue(teacherView.canManage());
        assertEquals(1, teacherView.questions().get(0).correctOptionIdx());
    }

    @Test
    void submitQuiz_rejectsWhenExceedingMaxAttempts() {
        QuizRow quiz = new QuizRow(10L, 1L, 100L, "Mini Quiz 1", "Desc", 15, 2, 60, null, true);
        when(assessmentRepository.findQuizById(10L)).thenReturn(Optional.of(quiz));
        when(courseRepository.findCourseById(1L, 99L)).thenReturn(Optional.of(makeCourse(1L, 5L, true)));
        when(assessmentRepository.isCourseItemVisibleToStudents(100L)).thenReturn(true);
        when(assessmentRepository.countAttempts(10L, 99L)).thenReturn(2);

        assertThrows(BusinessException.class, () ->
                service.submitQuiz(10L, 99L, false, new SubmitQuizRequest(Map.of(501L, 1), null))
        );
    }

    @Test
    void submitQuiz_gradesServerSideAndMarksCourseItemDone() {
        QuizRow quiz = new QuizRow(10L, 1L, 100L, "Mini Quiz 1", "Desc", 15, 1, 60, null, true);
        QuestionRow q1 = new QuestionRow(501L, 10L, "Câu 1?", List.of("A", "B"), 1, "B đúng", 2, 0);
        QuestionRow q2 = new QuestionRow(502L, 10L, "Câu 2?", List.of("X", "Y"), 0, "X đúng", 2, 1);

        when(assessmentRepository.findQuizById(10L)).thenReturn(Optional.of(quiz));
        when(courseRepository.findCourseById(1L, 99L)).thenReturn(Optional.of(makeCourse(1L, 5L, true)));
        when(assessmentRepository.isCourseItemVisibleToStudents(100L)).thenReturn(true);
        when(assessmentRepository.countAttempts(10L, 99L)).thenReturn(0);
        when(assessmentRepository.findQuestionsByQuiz(10L)).thenReturn(List.of(q1, q2));
        when(assessmentRepository.insertQuizAttempt(eq(10L), eq(99L), any(), eq(2), eq(4), eq(new BigDecimal("50.00")), any()))
                .thenReturn(777L);

        QuizAttemptDto res = service.submitQuiz(10L, 99L, false, new SubmitQuizRequest(Map.of(501L, 1, 502L, 1), null));
        assertEquals(2, res.score());
        assertEquals(4, res.maxScore());
        assertFalse(res.passed());
        assertEquals(2, res.feedback().size());
        verify(courseRepository).setItemCompletion(100L, 99L, true);
    }

    @Test
    void submitAssignment_marksLateWhenPastDueAtAndMarksItemDone() {
        OffsetDateTime yesterday = OffsetDateTime.now(ZoneOffset.UTC).minusDays(1);
        AssignmentRow assignment = new AssignmentRow(20L, 1L, 200L, "Viết đoạn văn N3", "Viết 150 chữ", "TEXT", 100, yesterday, true);
        SubmissionRow savedRow = new SubmissionRow(
                88L, 20L, 99L, "Minh", "minh@local", null, "Bài làm...", null, null, null,
                "LATE", null, null, null, OffsetDateTime.now(ZoneOffset.UTC), null
        );

        when(assessmentRepository.findAssignmentById(20L)).thenReturn(Optional.of(assignment));
        when(courseRepository.findCourseById(1L, 99L)).thenReturn(Optional.of(makeCourse(1L, 5L, true)));
        when(assessmentRepository.isCourseItemVisibleToStudents(200L)).thenReturn(true);
        when(assessmentRepository.findSubmission(20L, 99L)).thenReturn(Optional.empty());
        when(assessmentRepository.upsertSubmission(20L, 99L, "Bài làm...", null, null, null, "LATE")).thenReturn(88L);
        when(assessmentRepository.findSubmissionById(88L)).thenReturn(Optional.of(savedRow));

        SubmissionDto dto = service.submitAssignment(20L, 99L, false, "Bài làm...", null);
        assertEquals("LATE", dto.status());
        verify(courseRepository).setItemCompletion(200L, 99L, true);
    }

    @Test
    void gradeSubmission_rejectsScoreOutOfBoundsAndNotifiesOnSuccess() {
        AssignmentRow assignment = new AssignmentRow(20L, 1L, 200L, "Bài tập Kaiwa", "Thu âm", "AUDIO", 100, null, true);
        SubmissionRow sub = new SubmissionRow(
                88L, 20L, 99L, "Minh", "minh@local", null, null, "https://x/a.webm", "a.webm", "WEBM",
                "SUBMITTED", null, null, null, OffsetDateTime.now(ZoneOffset.UTC), null
        );

        when(assessmentRepository.findSubmissionById(88L)).thenReturn(Optional.of(sub));
        when(assessmentRepository.findAssignmentById(20L)).thenReturn(Optional.of(assignment));
        when(courseRepository.findCourseById(1L, 5L)).thenReturn(Optional.of(makeCourse(1L, 5L, false)));

        assertThrows(BusinessException.class, () ->
                service.gradeSubmission(88L, 5L, false, new GradeSubmissionRequest(120, "Quá điểm"))
        );
        assertThrows(BusinessException.class, () ->
                service.gradeSubmission(88L, 5L, false, new GradeSubmissionRequest(-5, "Âm điểm"))
        );

        service.gradeSubmission(88L, 5L, false, new GradeSubmissionRequest(95, "Phát âm rất tự nhiên!"));
        verify(assessmentRepository).gradeSubmission(88L, 95, "Phát âm rất tự nhiên!", 5L);
        verify(notificationHelper).notifyStudent(
                eq(99L), eq(5L), eq(CourseNotificationHelper.TYPE_ASSIGNMENT_GRADED), eq("COURSE"), eq(1L), contains("95/100")
        );
    }
}
