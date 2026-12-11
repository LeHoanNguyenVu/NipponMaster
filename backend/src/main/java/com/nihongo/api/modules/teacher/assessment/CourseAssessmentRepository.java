package com.nihongo.api.modules.teacher.assessment;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.*;

@Repository
@RequiredArgsConstructor
public class CourseAssessmentRepository {

    private final JdbcTemplate jdbc;
    private final ObjectMapper objectMapper;

    public record QuizRow(
            Long id,
            Long classroomId,
            Long courseItemId,
            String title,
            String description,
            int timeLimitMinutes,
            int maxAttempts,
            int passScore,
            OffsetDateTime dueAt,
            boolean showAnswersAfterSubmit
    ) {
    }

    public record QuestionRow(
            Long id,
            Long quizId,
            String questionText,
            List<String> options,
            int correctOptionIdx,
            String explanation,
            int points,
            int sortOrder
    ) {
    }

    public record AttemptRow(
            Long id,
            Long quizId,
            Long studentId,
            Map<Long, Integer> answers,
            int score,
            int maxScore,
            BigDecimal percent,
            OffsetDateTime startedAt,
            OffsetDateTime submittedAt
    ) {
    }

    public record AssignmentRow(
            Long id,
            Long classroomId,
            Long courseItemId,
            String title,
            String instructions,
            String submissionType,
            int maxScore,
            OffsetDateTime dueAt,
            boolean allowLate
    ) {
    }

    public record SubmissionRow(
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
            String status,
            Integer score,
            String teacherFeedback,
            Long gradedBy,
            OffsetDateTime submittedAt,
            OffsetDateTime gradedAt
    ) {
    }

    public record EnrolledStudentRow(
            Long studentId,
            String fullName,
            String email,
            String avatarUrl,
            int completedItems,
            int totalItems,
            int attendedSessions
    ) {
    }

    private static OffsetDateTime toOffset(Timestamp ts) {
        return ts == null ? null : ts.toInstant().atOffset(ZoneOffset.UTC);
    }

    private static Timestamp toTs(OffsetDateTime dt) {
        return dt == null ? null : Timestamp.from(dt.toInstant());
    }

    private List<String> parseOptions(String json) {
        if (json == null || json.isBlank()) return List.of();
        try {
            return objectMapper.readValue(json, new TypeReference<>() {});
        } catch (Exception e) {
            return List.of();
        }
    }

    private Map<Long, Integer> parseAnswers(String json) {
        if (json == null || json.isBlank()) return Map.of();
        try {
            Map<String, Integer> raw = objectMapper.readValue(json, new TypeReference<>() {});
            Map<Long, Integer> result = new LinkedHashMap<>();
            raw.forEach((k, v) -> {
                try {
                    result.put(Long.parseLong(k), v);
                } catch (NumberFormatException ignored) {
                }
            });
            return result;
        } catch (Exception e) {
            return Map.of();
        }
    }

    private String toJson(Object obj) {
        try {
            return objectMapper.writeValueAsString(obj);
        } catch (Exception e) {
            throw new IllegalStateException("Không thể chuyển dữ liệu sang JSON", e);
        }
    }

    // --- Quizzes ---

    public Long insertQuiz(
            Long classroomId, Long courseItemId, String title, String description,
            int timeLimitMinutes, int maxAttempts, int passScore, OffsetDateTime dueAt,
            boolean showAnswersAfterSubmit
    ) {
        return jdbc.queryForObject("""
                INSERT INTO public.course_quizzes
                    (classroom_id, course_item_id, title, description, time_limit_minutes,
                     max_attempts, pass_score, due_at, show_answers_after_submit, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())
                RETURNING id
                """, Long.class,
                classroomId, courseItemId, title, description, timeLimitMinutes,
                maxAttempts, passScore, toTs(dueAt), showAnswersAfterSubmit);
    }

    public void insertQuizQuestion(
            Long quizId, String questionText, List<String> options,
            int correctOptionIdx, String explanation, int points, int sortOrder
    ) {
        jdbc.update("""
                INSERT INTO public.course_quiz_questions
                    (quiz_id, question_text, options_json, correct_option_idx, explanation, points, sort_order)
                VALUES (?, ?, ?::jsonb, ?, ?, ?, ?)
                """, quizId, questionText, toJson(options), correctOptionIdx, explanation, points, sortOrder);
    }

    public Optional<QuizRow> findQuizById(Long quizId) {
        List<QuizRow> list = jdbc.query("""
                SELECT id, classroom_id, course_item_id, title, description,
                       time_limit_minutes, max_attempts, pass_score, due_at, show_answers_after_submit
                FROM public.course_quizzes
                WHERE id = ?
                """, (rs, i) -> new QuizRow(
                rs.getLong("id"),
                rs.getLong("classroom_id"),
                (Long) rs.getObject("course_item_id"),
                rs.getString("title"),
                rs.getString("description"),
                rs.getInt("time_limit_minutes"),
                rs.getInt("max_attempts"),
                rs.getInt("pass_score"),
                toOffset(rs.getTimestamp("due_at")),
                rs.getBoolean("show_answers_after_submit")
        ), quizId);
        return list.isEmpty() ? Optional.empty() : Optional.of(list.get(0));
    }

    public void acquireQuizSubmitLock(Long quizId, Long studentId) {
        jdbc.query("SELECT pg_advisory_xact_lock(hashtext(?))", rs -> {}, "quiz_submit:" + quizId + ":" + studentId);
    }

    public boolean isCourseItemVisibleToStudents(Long courseItemId) {
        if (courseItemId == null) return true;
        Integer cnt = jdbc.queryForObject("""
                SELECT COUNT(*)
                FROM public.course_items ci
                JOIN public.course_sections cs ON cs.id = ci.section_id
                WHERE ci.id = ? AND ci.is_visible = TRUE AND cs.is_visible = TRUE
                """, Integer.class, courseItemId);
        return cnt != null && cnt > 0;
    }

    public List<QuizRow> findQuizzesByClassroomVisible(Long classroomId) {
        return jdbc.query("""
                SELECT q.id, q.classroom_id, q.course_item_id, q.title, q.description,
                       q.time_limit_minutes, q.max_attempts, q.pass_score, q.due_at, q.show_answers_after_submit
                FROM public.course_quizzes q
                LEFT JOIN public.course_items ci ON ci.id = q.course_item_id
                LEFT JOIN public.course_sections cs ON cs.id = ci.section_id
                WHERE q.classroom_id = ?
                  AND (q.course_item_id IS NULL OR (ci.is_visible = TRUE AND cs.is_visible = TRUE))
                ORDER BY q.created_at ASC, q.id ASC
                """, (rs, i) -> new QuizRow(
                rs.getLong("id"),
                rs.getLong("classroom_id"),
                (Long) rs.getObject("course_item_id"),
                rs.getString("title"),
                rs.getString("description"),
                rs.getInt("time_limit_minutes"),
                rs.getInt("max_attempts"),
                rs.getInt("pass_score"),
                toOffset(rs.getTimestamp("due_at")),
                rs.getBoolean("show_answers_after_submit")
        ), classroomId);
    }

    public List<QuizRow> findQuizzesByClassroom(Long classroomId) {
        return jdbc.query("""
                SELECT id, classroom_id, course_item_id, title, description,
                       time_limit_minutes, max_attempts, pass_score, due_at, show_answers_after_submit
                FROM public.course_quizzes
                WHERE classroom_id = ?
                ORDER BY created_at ASC, id ASC
                """, (rs, i) -> new QuizRow(
                rs.getLong("id"),
                rs.getLong("classroom_id"),
                (Long) rs.getObject("course_item_id"),
                rs.getString("title"),
                rs.getString("description"),
                rs.getInt("time_limit_minutes"),
                rs.getInt("max_attempts"),
                rs.getInt("pass_score"),
                toOffset(rs.getTimestamp("due_at")),
                rs.getBoolean("show_answers_after_submit")
        ), classroomId);
    }

    public List<QuestionRow> findQuestionsByQuiz(Long quizId) {
        return jdbc.query("""
                SELECT id, quiz_id, question_text, options_json::text AS options_text,
                       correct_option_idx, explanation, points, sort_order
                FROM public.course_quiz_questions
                WHERE quiz_id = ?
                ORDER BY sort_order ASC, id ASC
                """, (rs, i) -> new QuestionRow(
                rs.getLong("id"),
                rs.getLong("quiz_id"),
                rs.getString("question_text"),
                parseOptions(rs.getString("options_text")),
                rs.getInt("correct_option_idx"),
                rs.getString("explanation"),
                rs.getInt("points"),
                rs.getInt("sort_order")
        ), quizId);
    }

    public int countAttempts(Long quizId, Long studentId) {
        Integer cnt = jdbc.queryForObject(
                "SELECT COUNT(*) FROM public.course_quiz_attempts WHERE quiz_id = ? AND student_id = ?",
                Integer.class, quizId, studentId
        );
        return cnt == null ? 0 : cnt;
    }

    public Long insertQuizAttempt(
            Long quizId, Long studentId, Map<Long, Integer> answers,
            int score, int maxScore, BigDecimal percent, OffsetDateTime startedAt
    ) {
        return jdbc.queryForObject("""
                INSERT INTO public.course_quiz_attempts
                    (quiz_id, student_id, answers_json, score, max_score, percent, started_at, submitted_at)
                VALUES (?, ?, ?::jsonb, ?, ?, ?, ?, NOW())
                RETURNING id
                """, Long.class,
                quizId, studentId, toJson(answers), score, maxScore, percent, toTs(startedAt));
    }

    public List<AttemptRow> findAttempts(Long quizId, Long studentId) {
        return jdbc.query("""
                SELECT id, quiz_id, student_id, answers_json::text AS answers_text,
                       score, max_score, percent, started_at, submitted_at
                FROM public.course_quiz_attempts
                WHERE quiz_id = ? AND student_id = ?
                ORDER BY submitted_at DESC, id DESC
                """, (rs, i) -> new AttemptRow(
                rs.getLong("id"),
                rs.getLong("quiz_id"),
                rs.getLong("student_id"),
                parseAnswers(rs.getString("answers_text")),
                rs.getInt("score"),
                rs.getInt("max_score"),
                rs.getBigDecimal("percent"),
                toOffset(rs.getTimestamp("started_at")),
                toOffset(rs.getTimestamp("submitted_at"))
        ), quizId, studentId);
    }

    public List<AttemptRow> findBestAttemptsForStudent(Long classroomId, Long studentId) {
        return jdbc.query("""
                SELECT DISTINCT ON (a.quiz_id)
                       a.id, a.quiz_id, a.student_id, a.answers_json::text AS answers_text,
                       a.score, a.max_score, a.percent, a.started_at, a.submitted_at
                FROM public.course_quiz_attempts a
                JOIN public.course_quizzes q ON q.id = a.quiz_id
                WHERE q.classroom_id = ? AND a.student_id = ?
                ORDER BY a.quiz_id, a.percent DESC, a.submitted_at DESC
                """, (rs, i) -> new AttemptRow(
                rs.getLong("id"),
                rs.getLong("quiz_id"),
                rs.getLong("student_id"),
                parseAnswers(rs.getString("answers_text")),
                rs.getInt("score"),
                rs.getInt("max_score"),
                rs.getBigDecimal("percent"),
                toOffset(rs.getTimestamp("started_at")),
                toOffset(rs.getTimestamp("submitted_at"))
        ), classroomId, studentId);
    }

    public List<AttemptRow> findBestAttemptsForClassroom(Long classroomId) {
        return jdbc.query("""
                SELECT DISTINCT ON (a.quiz_id, a.student_id)
                       a.id, a.quiz_id, a.student_id, a.answers_json::text AS answers_text,
                       a.score, a.max_score, a.percent, a.started_at, a.submitted_at
                FROM public.course_quiz_attempts a
                JOIN public.course_quizzes q ON q.id = a.quiz_id
                WHERE q.classroom_id = ?
                ORDER BY a.quiz_id, a.student_id, a.percent DESC, a.submitted_at DESC
                """, (rs, i) -> new AttemptRow(
                rs.getLong("id"),
                rs.getLong("quiz_id"),
                rs.getLong("student_id"),
                parseAnswers(rs.getString("answers_text")),
                rs.getInt("score"),
                rs.getInt("max_score"),
                rs.getBigDecimal("percent"),
                toOffset(rs.getTimestamp("started_at")),
                toOffset(rs.getTimestamp("submitted_at"))
        ), classroomId);
    }

    public Map<Long, Integer> findQuizMaxPointsByClassroom(Long classroomId) {
        Map<Long, Integer> result = new HashMap<>();
        jdbc.query("""
                SELECT q.id AS quiz_id, COALESCE(SUM(qq.points), 0) AS max_pts
                FROM public.course_quizzes q
                LEFT JOIN public.course_quiz_questions qq ON qq.quiz_id = q.id
                WHERE q.classroom_id = ?
                GROUP BY q.id
                """, rs -> {
            result.put(rs.getLong("quiz_id"), rs.getInt("max_pts"));
        }, classroomId);
        return result;
    }

    // --- Assignments & Submissions ---

    public Long insertAssignment(
            Long classroomId, Long courseItemId, String title, String instructions,
            String submissionType, int maxScore, OffsetDateTime dueAt, boolean allowLate
    ) {
        return jdbc.queryForObject("""
                INSERT INTO public.course_assignments
                    (classroom_id, course_item_id, title, instructions, submission_type,
                     max_score, due_at, allow_late, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())
                RETURNING id
                """, Long.class,
                classroomId, courseItemId, title, instructions, submissionType,
                maxScore, toTs(dueAt), allowLate);
    }

    public Optional<AssignmentRow> findAssignmentById(Long assignmentId) {
        List<AssignmentRow> list = jdbc.query("""
                SELECT id, classroom_id, course_item_id, title, instructions,
                       submission_type, max_score, due_at, allow_late
                FROM public.course_assignments
                WHERE id = ?
                """, (rs, i) -> new AssignmentRow(
                rs.getLong("id"),
                rs.getLong("classroom_id"),
                (Long) rs.getObject("course_item_id"),
                rs.getString("title"),
                rs.getString("instructions"),
                rs.getString("submission_type"),
                rs.getInt("max_score"),
                toOffset(rs.getTimestamp("due_at")),
                rs.getBoolean("allow_late")
        ), assignmentId);
        return list.isEmpty() ? Optional.empty() : Optional.of(list.get(0));
    }

    public List<AssignmentRow> findAssignmentsByClassroomVisible(Long classroomId) {
        return jdbc.query("""
                SELECT a.id, a.classroom_id, a.course_item_id, a.title, a.instructions,
                       a.submission_type, a.max_score, a.due_at, a.allow_late
                FROM public.course_assignments a
                LEFT JOIN public.course_items ci ON ci.id = a.course_item_id
                LEFT JOIN public.course_sections cs ON cs.id = ci.section_id
                WHERE a.classroom_id = ?
                  AND (a.course_item_id IS NULL OR (ci.is_visible = TRUE AND cs.is_visible = TRUE))
                ORDER BY a.created_at ASC, a.id ASC
                """, (rs, i) -> new AssignmentRow(
                rs.getLong("id"),
                rs.getLong("classroom_id"),
                (Long) rs.getObject("course_item_id"),
                rs.getString("title"),
                rs.getString("instructions"),
                rs.getString("submission_type"),
                rs.getInt("max_score"),
                toOffset(rs.getTimestamp("due_at")),
                rs.getBoolean("allow_late")
        ), classroomId);
    }

    public List<AssignmentRow> findAssignmentsByClassroom(Long classroomId) {
        return jdbc.query("""
                SELECT id, classroom_id, course_item_id, title, instructions,
                       submission_type, max_score, due_at, allow_late
                FROM public.course_assignments
                WHERE classroom_id = ?
                ORDER BY created_at ASC, id ASC
                """, (rs, i) -> new AssignmentRow(
                rs.getLong("id"),
                rs.getLong("classroom_id"),
                (Long) rs.getObject("course_item_id"),
                rs.getString("title"),
                rs.getString("instructions"),
                rs.getString("submission_type"),
                rs.getInt("max_score"),
                toOffset(rs.getTimestamp("due_at")),
                rs.getBoolean("allow_late")
        ), classroomId);
    }

    public Optional<SubmissionRow> findSubmissionById(Long submissionId) {
        List<SubmissionRow> list = jdbc.query("""
                SELECT s.id, s.assignment_id, s.student_id,
                       COALESCE(u.full_name, 'Học viên') AS student_name,
                       u.email AS student_email,
                       u.avatar_url AS student_avatar_url,
                       s.text_answer, s.file_url, s.file_name, s.file_ext,
                       s.status, s.score, s.teacher_feedback, s.graded_by,
                       s.submitted_at, s.graded_at
                FROM public.course_submissions s
                LEFT JOIN public.users u ON u.id = s.student_id
                WHERE s.id = ?
                """, (rs, i) -> mapSubmission(rs), submissionId);
        return list.isEmpty() ? Optional.empty() : Optional.of(list.get(0));
    }

    public Optional<SubmissionRow> findSubmission(Long assignmentId, Long studentId) {
        List<SubmissionRow> list = jdbc.query("""
                SELECT s.id, s.assignment_id, s.student_id,
                       COALESCE(u.full_name, 'Học viên') AS student_name,
                       u.email AS student_email,
                       u.avatar_url AS student_avatar_url,
                       s.text_answer, s.file_url, s.file_name, s.file_ext,
                       s.status, s.score, s.teacher_feedback, s.graded_by,
                       s.submitted_at, s.graded_at
                FROM public.course_submissions s
                LEFT JOIN public.users u ON u.id = s.student_id
                WHERE s.assignment_id = ? AND s.student_id = ?
                """, (rs, i) -> mapSubmission(rs), assignmentId, studentId);
        return list.isEmpty() ? Optional.empty() : Optional.of(list.get(0));
    }

    public List<SubmissionRow> findSubmissionsByAssignment(Long assignmentId) {
        return jdbc.query("""
                SELECT s.id, s.assignment_id, s.student_id,
                       COALESCE(u.full_name, 'Học viên') AS student_name,
                       u.email AS student_email,
                       u.avatar_url AS student_avatar_url,
                       s.text_answer, s.file_url, s.file_name, s.file_ext,
                       s.status, s.score, s.teacher_feedback, s.graded_by,
                       s.submitted_at, s.graded_at
                FROM public.course_submissions s
                LEFT JOIN public.users u ON u.id = s.student_id
                WHERE s.assignment_id = ?
                ORDER BY s.submitted_at DESC, s.id DESC
                """, (rs, i) -> mapSubmission(rs), assignmentId);
    }

    public List<SubmissionRow> findSubmissionsForStudent(Long classroomId, Long studentId) {
        return jdbc.query("""
                SELECT s.id, s.assignment_id, s.student_id,
                       COALESCE(u.full_name, 'Học viên') AS student_name,
                       u.email AS student_email,
                       u.avatar_url AS student_avatar_url,
                       s.text_answer, s.file_url, s.file_name, s.file_ext,
                       s.status, s.score, s.teacher_feedback, s.graded_by,
                       s.submitted_at, s.graded_at
                FROM public.course_submissions s
                JOIN public.course_assignments a ON a.id = s.assignment_id
                LEFT JOIN public.users u ON u.id = s.student_id
                WHERE a.classroom_id = ? AND s.student_id = ?
                """, (rs, i) -> mapSubmission(rs), classroomId, studentId);
    }

    public int countStudentAttendedSessions(Long classroomId, Long studentId) {
        Integer cnt = jdbc.queryForObject("""
                SELECT COUNT(DISTINCT mp.room_id)
                FROM public.meeting_participants mp
                JOIN public.meeting_rooms mr ON mr.id = mp.room_id
                WHERE mr.classroom_id = ? AND mp.user_id = ?
                  AND COALESCE(mp.attendance_status, 'PRESENT') IN ('PRESENT', 'LATE')
                """, Integer.class, classroomId, studentId);
        return cnt == null ? 0 : cnt;
    }

    public List<SubmissionRow> findSubmissionsByClassroom(Long classroomId) {
        return jdbc.query("""
                SELECT s.id, s.assignment_id, s.student_id,
                       COALESCE(u.full_name, 'Học viên') AS student_name,
                       u.email AS student_email,
                       u.avatar_url AS student_avatar_url,
                       s.text_answer, s.file_url, s.file_name, s.file_ext,
                       s.status, s.score, s.teacher_feedback, s.graded_by,
                       s.submitted_at, s.graded_at
                FROM public.course_submissions s
                JOIN public.course_assignments a ON a.id = s.assignment_id
                LEFT JOIN public.users u ON u.id = s.student_id
                WHERE a.classroom_id = ?
                """, (rs, i) -> mapSubmission(rs), classroomId);
    }

    public Long upsertSubmission(
            Long assignmentId, Long studentId, String textAnswer,
            String fileUrl, String fileName, String fileExt, String status
    ) {
        return jdbc.queryForObject("""
                INSERT INTO public.course_submissions
                    (assignment_id, student_id, text_answer, file_url, file_name, file_ext, status, submitted_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, NOW())
                ON CONFLICT (assignment_id, student_id)
                DO UPDATE SET
                    text_answer = EXCLUDED.text_answer,
                    file_url = COALESCE(EXCLUDED.file_url, public.course_submissions.file_url),
                    file_name = COALESCE(EXCLUDED.file_name, public.course_submissions.file_name),
                    file_ext = COALESCE(EXCLUDED.file_ext, public.course_submissions.file_ext),
                    status = EXCLUDED.status,
                    submitted_at = NOW()
                RETURNING id
                """, Long.class,
                assignmentId, studentId, textAnswer, fileUrl, fileName, fileExt, status);
    }

    public void gradeSubmission(Long submissionId, int score, String teacherFeedback, Long gradedBy) {
        jdbc.update("""
                UPDATE public.course_submissions
                SET score = ?, teacher_feedback = ?, status = 'GRADED', graded_by = ?, graded_at = NOW()
                WHERE id = ?
                """, score, teacherFeedback, gradedBy, submissionId);
    }

    public void linkCourseItemEntity(Long itemId, Long entityId, String entityType) {
        jdbc.update("""
                UPDATE public.course_items
                SET linked_entity_id = ?, linked_entity_type = ?, updated_at = NOW()
                WHERE id = ?
                """, entityId, entityType, itemId);
    }

    public List<EnrolledStudentRow> findEnrolledStudentsWithMetrics(Long classroomId) {
        return jdbc.query("""
                SELECT cs.student_id,
                       COALESCE(u.full_name, 'Học viên') AS full_name,
                       u.email,
                       u.avatar_url,
                       COALESCE(comp.cnt, 0) AS completed_items,
                       COALESCE(tot.cnt, 0) AS total_items,
                       COALESCE(att.cnt, 0) AS attended_sessions
                FROM public.classroom_students cs
                JOIN public.users u ON u.id = cs.student_id
                LEFT JOIN (
                    SELECT ci.classroom_id, COUNT(*) AS cnt
                    FROM public.course_items ci
                    JOIN public.course_sections sec ON sec.id = ci.section_id
                    WHERE ci.classroom_id = ? AND ci.is_visible = TRUE AND sec.is_visible = TRUE
                    GROUP BY ci.classroom_id
                ) tot ON tot.classroom_id = cs.classroom_id
                LEFT JOIN (
                    SELECT cic.student_id, COUNT(*) AS cnt
                    FROM public.course_item_completions cic
                    JOIN public.course_items ci ON ci.id = cic.item_id
                    JOIN public.course_sections sec ON sec.id = ci.section_id
                    WHERE ci.classroom_id = ? AND ci.is_visible = TRUE AND sec.is_visible = TRUE
                    GROUP BY cic.student_id
                ) comp ON comp.student_id = cs.student_id
                LEFT JOIN (
                    SELECT mp.user_id, COUNT(DISTINCT mp.room_id) AS cnt
                    FROM public.meeting_participants mp
                    JOIN public.meeting_rooms mr ON mr.id = mp.room_id
                    WHERE mr.classroom_id = ? AND COALESCE(mp.attendance_status, 'PRESENT') IN ('PRESENT', 'LATE')
                    GROUP BY mp.user_id
                ) att ON att.user_id = cs.student_id
                WHERE cs.classroom_id = ? AND COALESCE(cs.status, 'ACTIVE') = 'ACTIVE'
                ORDER BY LOWER(COALESCE(u.full_name, '')) ASC, cs.student_id ASC
                """, (rs, i) -> new EnrolledStudentRow(
                rs.getLong("student_id"),
                rs.getString("full_name"),
                rs.getString("email"),
                rs.getString("avatar_url"),
                rs.getInt("completed_items"),
                rs.getInt("total_items"),
                rs.getInt("attended_sessions")
        ), classroomId, classroomId, classroomId, classroomId);
    }

    private static SubmissionRow mapSubmission(java.sql.ResultSet rs) throws java.sql.SQLException {
        return new SubmissionRow(
                rs.getLong("id"),
                rs.getLong("assignment_id"),
                rs.getLong("student_id"),
                rs.getString("student_name"),
                rs.getString("student_email"),
                rs.getString("student_avatar_url"),
                rs.getString("text_answer"),
                rs.getString("file_url"),
                rs.getString("file_name"),
                rs.getString("file_ext"),
                rs.getString("status"),
                (Integer) rs.getObject("score"),
                rs.getString("teacher_feedback"),
                (Long) rs.getObject("graded_by"),
                toOffset(rs.getTimestamp("submitted_at")),
                toOffset(rs.getTimestamp("graded_at"))
        );
    }
}
