package com.nihongo.api.modules.teacher.assessment;

import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;

public final class AssessmentDtos {

    private AssessmentDtos() {
    }

    // --- Quiz DTOs ---

    public record QuizQuestionInput(
            String questionText,
            List<String> options,
            Integer correctOptionIdx,
            String explanation,
            Integer points
    ) {
    }

    public record CreateQuizRequest(
            String title,
            String description,
            Integer timeLimitMinutes,
            Integer maxAttempts,
            Integer passScore,
            OffsetDateTime dueAt,
            Boolean showAnswersAfterSubmit,
            Boolean visible,
            List<QuizQuestionInput> questions
    ) {
    }

    public record QuizQuestionDto(
            Long id,
            String questionText,
            List<String> options,
            Integer correctOptionIdx, // NULL với học viên chưa nộp bài (chống gian lận)
            String explanation,       // NULL với học viên chưa nộp bài
            int points,
            int sortOrder
    ) {
    }

    public record QuizQuestionFeedbackDto(
            Long questionId,
            Integer selectedOptionIdx,
            Integer correctOptionIdx,
            boolean correct,
            int earnedPoints,
            int maxPoints,
            String explanation
    ) {
    }

    public record QuizAttemptDto(
            Long id,
            Long quizId,
            Long studentId,
            int score,
            int maxScore,
            BigDecimal percent,
            boolean passed,
            OffsetDateTime startedAt,
            OffsetDateTime submittedAt,
            List<QuizQuestionFeedbackDto> feedback
    ) {
    }

    public record QuizDetailDto(
            Long id,
            Long classroomId,
            Long courseItemId,
            String title,
            String description,
            int timeLimitMinutes,
            int maxAttempts,
            int passScore,
            OffsetDateTime dueAt,
            boolean showAnswersAfterSubmit,
            boolean canManage,
            int attemptsUsed,
            boolean canAttempt,
            List<QuizQuestionDto> questions,
            List<QuizAttemptDto> myAttempts
    ) {
    }

    public record SubmitQuizRequest(
            Map<Long, Integer> answers,
            OffsetDateTime startedAt
    ) {
    }

    // --- Assignment DTOs ---

    public record CreateAssignmentRequest(
            String title,
            String instructions,
            String submissionType, // TEXT | FILE | AUDIO | BOTH
            Integer maxScore,
            OffsetDateTime dueAt,
            Boolean allowLate,
            Boolean visible
    ) {
    }

    public record SubmissionDto(
            Long id,
            Long assignmentId,
            Long studentId,
            String studentName,
            String studentEmail,
            String studentAvatarUrl,
            String textAnswer,
            String fileUrl,
            String fileName,
            String fileExt,
            String status, // NOT_SUBMITTED | SUBMITTED | LATE | GRADED
            Integer score,
            String teacherFeedback,
            OffsetDateTime submittedAt,
            OffsetDateTime gradedAt
    ) {
    }

    public record AssignmentDetailDto(
            Long id,
            Long classroomId,
            Long courseItemId,
            String title,
            String instructions,
            String submissionType,
            int maxScore,
            OffsetDateTime dueAt,
            boolean allowLate,
            boolean canManage,
            SubmissionDto mySubmission,
            int totalStudents,
            int submittedCount,
            int gradedCount
    ) {
    }

    public record GradeSubmissionRequest(
            Integer score,
            String teacherFeedback
    ) {
    }

    // --- Grades Tab DTOs ---

    public record GradeColumnDto(
            String key,       // "QUIZ:12" | "ASSIGNMENT:34"
            String kind,      // QUIZ | ASSIGNMENT
            Long entityId,
            String title,
            int maxScore,
            OffsetDateTime dueAt
    ) {
    }

    public record StudentGradeItemDto(
            String key,
            String kind,
            Long entityId,
            String title,
            String status,          // GRADED | SUBMITTED | LATE | PASSED | FAILED | NOT_SUBMITTED
            Integer score,
            int maxScore,
            BigDecimal percent,
            String teacherFeedback,
            OffsetDateTime submittedAt,
            OffsetDateTime dueAt
    ) {
    }

    public record GradeMatrixRowDto(
            Long studentId,
            String studentName,
            String studentEmail,
            String studentAvatarUrl,
            Map<String, Integer> scores,   // columnKey -> score (nullable)
            Map<String, String> statuses,  // columnKey -> status
            BigDecimal averagePercent,
            int completionPercent,
            int attendedSessions
    ) {
    }

    public record CourseGradesDto(
            Long classroomId,
            String classroomName,
            boolean isTeacherView,
            List<GradeColumnDto> columns,
            // Student view
            List<StudentGradeItemDto> myItems,
            BigDecimal myAveragePercent,
            int myCompletionPercent,
            int myAttendedSessions,
            // Teacher view
            List<GradeMatrixRowDto> rows
    ) {
    }
}
