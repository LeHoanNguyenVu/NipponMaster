package com.nihongo.api.modules.teacher.assessment;

import com.nihongo.api.common.dto.ApiResponse;
import com.nihongo.api.modules.teacher.assessment.AssessmentDtos.*;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.nio.charset.StandardCharsets;
import java.util.List;

@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
public class CourseAssessmentController {

    private final CourseAssessmentService assessmentService;

    // --- Quizzes ---

    @PostMapping("/teacher/courses/{classroomId}/sections/{sectionId}/quizzes")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<ApiResponse<QuizDetailDto>> createQuiz(
            Authentication auth,
            @PathVariable Long classroomId,
            @PathVariable Long sectionId,
            @RequestBody CreateQuizRequest req
    ) {
        QuizDetailDto created = assessmentService.createQuiz(
                classroomId, sectionId, currentUserId(auth), isAdmin(auth), req
        );
        return ResponseEntity.ok(ApiResponse.ok("Đã tạo bài Quiz mới", created));
    }

    @GetMapping("/courses/quizzes/{quizId}")
    public ResponseEntity<ApiResponse<QuizDetailDto>> getQuiz(
            Authentication auth,
            @PathVariable Long quizId
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                assessmentService.getQuiz(quizId, currentUserId(auth), isAdmin(auth))
        ));
    }

    @PostMapping("/courses/quizzes/{quizId}/submit")
    public ResponseEntity<ApiResponse<QuizAttemptDto>> submitQuiz(
            Authentication auth,
            @PathVariable Long quizId,
            @RequestBody SubmitQuizRequest req
    ) {
        QuizAttemptDto result = assessmentService.submitQuiz(quizId, currentUserId(auth), isAdmin(auth), req);
        return ResponseEntity.ok(ApiResponse.ok("Đã nộp bài Quiz", result));
    }

    // --- Assignments & Submissions ---

    @PostMapping("/teacher/courses/{classroomId}/sections/{sectionId}/assignments")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<ApiResponse<AssignmentDetailDto>> createAssignment(
            Authentication auth,
            @PathVariable Long classroomId,
            @PathVariable Long sectionId,
            @RequestBody CreateAssignmentRequest req
    ) {
        AssignmentDetailDto created = assessmentService.createAssignment(
                classroomId, sectionId, currentUserId(auth), isAdmin(auth), req
        );
        return ResponseEntity.ok(ApiResponse.ok("Đã giao bài tập mới", created));
    }

    @GetMapping("/courses/assignments/{assignmentId}")
    public ResponseEntity<ApiResponse<AssignmentDetailDto>> getAssignment(
            Authentication auth,
            @PathVariable Long assignmentId
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                assessmentService.getAssignment(assignmentId, currentUserId(auth), isAdmin(auth))
        ));
    }

    @PostMapping(value = "/courses/assignments/{assignmentId}/submit", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<ApiResponse<SubmissionDto>> submitAssignment(
            Authentication auth,
            @PathVariable Long assignmentId,
            @RequestParam(value = "textAnswer", required = false) String textAnswer,
            @RequestPart(value = "file", required = false) MultipartFile file
    ) {
        SubmissionDto saved = assessmentService.submitAssignment(
                assignmentId, currentUserId(auth), isAdmin(auth), textAnswer, file
        );
        return ResponseEntity.ok(ApiResponse.ok("Đã nộp bài tập thành công", saved));
    }

    @GetMapping("/teacher/assignments/{assignmentId}/submissions")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<ApiResponse<List<SubmissionDto>>> listSubmissions(
            Authentication auth,
            @PathVariable Long assignmentId
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                assessmentService.listSubmissions(assignmentId, currentUserId(auth), isAdmin(auth))
        ));
    }

    @PutMapping("/teacher/submissions/{submissionId}/grade")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<ApiResponse<SubmissionDto>> gradeSubmission(
            Authentication auth,
            @PathVariable Long submissionId,
            @RequestBody GradeSubmissionRequest req
    ) {
        SubmissionDto graded = assessmentService.gradeSubmission(
                submissionId, currentUserId(auth), isAdmin(auth), req
        );
        return ResponseEntity.ok(ApiResponse.ok("Đã lưu điểm và nhận xét", graded));
    }

    // --- Grades Tab ---

    @GetMapping("/courses/{classroomId}/grades")
    public ResponseEntity<ApiResponse<CourseGradesDto>> getCourseGrades(
            Authentication auth,
            @PathVariable Long classroomId
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                assessmentService.getCourseGrades(classroomId, currentUserId(auth), isAdmin(auth))
        ));
    }

    @GetMapping("/teacher/courses/{classroomId}/grades/export")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<byte[]> exportCourseGradesCsv(
            Authentication auth,
            @PathVariable Long classroomId
    ) {
        String csv = assessmentService.exportCourseGradesCsv(classroomId, currentUserId(auth), isAdmin(auth));
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"course-" + classroomId + "-grades.csv\"")
                .contentType(new MediaType("text", "csv", StandardCharsets.UTF_8))
                .body(csv.getBytes(StandardCharsets.UTF_8));
    }

    // --- Auth Helpers ---

    private static Long currentUserId(Authentication auth) {
        return (Long) auth.getPrincipal();
    }

    private static boolean isAdmin(Authentication auth) {
        return auth.getAuthorities().stream()
                .anyMatch(a -> "ROLE_ADMIN".equals(a.getAuthority()) || "ROLE_SYSTEM".equals(a.getAuthority()));
    }
}
