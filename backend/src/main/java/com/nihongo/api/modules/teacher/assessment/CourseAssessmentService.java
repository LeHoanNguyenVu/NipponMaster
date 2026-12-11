package com.nihongo.api.modules.teacher.assessment;

import com.nihongo.api.common.exception.BusinessException;
import com.nihongo.api.common.exception.ResourceNotFoundException;
import com.nihongo.api.modules.teacher.assessment.AssessmentDtos.*;
import com.nihongo.api.modules.teacher.assessment.CourseAssessmentRepository.*;
import com.nihongo.api.modules.teacher.common.CourseNotificationHelper;
import com.nihongo.api.modules.teacher.common.CourseSecurityLimits;
import com.nihongo.api.modules.teacher.course.CourseDtos.UploadedMaterialDto;
import com.nihongo.api.modules.teacher.course.CourseMaterialService;
import com.nihongo.api.modules.teacher.course.CourseRepository;
import com.nihongo.api.modules.teacher.course.CourseRepository.CourseRow;
import com.nihongo.api.modules.teacher.course.CourseRepository.SectionRow;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.*;
import java.util.function.Function;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class CourseAssessmentService {

    private static final Set<String> VALID_SUBMISSION_TYPES = Set.of("TEXT", "FILE", "AUDIO", "BOTH");
    private static final Set<String> AUDIO_EXTENSIONS = Set.of("MP3", "WAV", "M4A", "WEBM");

    private final CourseAssessmentRepository assessmentRepository;
    private final CourseRepository courseRepository;
    private final CourseMaterialService materialService;
    private final CourseNotificationHelper notificationHelper;

    // --- Quizzes ---

    @Transactional
    public QuizDetailDto createQuiz(
            Long classroomId,
            Long sectionId,
            Long actorId,
            boolean isAdmin,
            CreateQuizRequest req
    ) {
        CourseRow course = requireManageCourse(classroomId, actorId, isAdmin);
        SectionRow section = courseRepository.findSectionById(sectionId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy chương học"));
        if (!section.classroomId().equals(classroomId)) {
            throw new BusinessException("Chương học không thuộc khóa học này");
        }
        if (req == null || req.title() == null || req.title().isBlank()) {
            throw new BusinessException("Vui lòng nhập tiêu đề bài Quiz");
        }
        if (req.questions() == null || req.questions().isEmpty()) {
            throw new BusinessException("Bài Quiz cần ít nhất 1 câu hỏi");
        }
        if (req.questions().size() > 50) {
            throw new BusinessException("Bài Quiz tối đa 50 câu hỏi");
        }

        String title = trimLimit(req.title(), 200);
        String desc = trimNullable(req.description(), 2000);
        int timeLimit = req.timeLimitMinutes() == null ? 15 : Math.max(1, Math.min(req.timeLimitMinutes(), 180));
        int maxAttempts = req.maxAttempts() == null ? 2 : Math.max(1, Math.min(req.maxAttempts(), 20));
        int passScore = req.passScore() == null ? 60 : Math.max(0, Math.min(req.passScore(), 100));
        boolean showAnswers = req.showAnswersAfterSubmit() == null || req.showAnswersAfterSubmit();
        boolean visible = req.visible() == null || req.visible();

        List<ValidatedQuestion> validatedQuestions = new ArrayList<>();
        for (int i = 0; i < req.questions().size(); i++) {
            QuizQuestionInput q = req.questions().get(i);
            if (q == null || q.questionText() == null || q.questionText().isBlank()) {
                throw new BusinessException("Câu hỏi số " + (i + 1) + " không được để trống");
            }
            List<String> opts = q.options() == null ? List.of() : q.options().stream()
                    .map(o -> o == null ? "" : o.trim())
                    .filter(o -> !o.isEmpty())
                    .toList();
            if (opts.size() < 2 || opts.size() > 6) {
                throw new BusinessException("Câu hỏi số " + (i + 1) + " cần từ 2 đến 6 đáp án");
            }
            if (q.correctOptionIdx() == null || q.correctOptionIdx() < 0 || q.correctOptionIdx() >= opts.size()) {
                throw new BusinessException("Đáp án đúng của câu hỏi số " + (i + 1) + " không hợp lệ");
            }
            int pts = q.points() == null ? 1 : Math.max(1, Math.min(q.points(), 20));
            validatedQuestions.add(new ValidatedQuestion(
                    trimLimit(q.questionText(), 2000),
                    opts,
                    q.correctOptionIdx(),
                    trimNullable(q.explanation(), 2000),
                    pts,
                    i
            ));
        }

        // Tạo course_item tương ứng trong Section để hiển thị đồng bộ trên trang Khóa học
        String itemDesc = desc != null ? desc : String.format("%d câu hỏi • %d phút • Đạt từ %d%%",
                validatedQuestions.size(), timeLimit, passScore);
        Long itemId = courseRepository.insertItem(
                sectionId, classroomId, "QUIZ", title, itemDesc,
                null, null, null, null, null, null, "QUIZ", visible
        );

        Long quizId = assessmentRepository.insertQuiz(
                classroomId, itemId, title, desc, timeLimit, maxAttempts, passScore, req.dueAt(), showAnswers
        );
        assessmentRepository.linkCourseItemEntity(itemId, quizId, "QUIZ");

        for (ValidatedQuestion vq : validatedQuestions) {
            assessmentRepository.insertQuizQuestion(
                    quizId, vq.text(), vq.options(), vq.correctIdx(), vq.explanation(), vq.points(), vq.sortOrder()
            );
        }

        if (visible) {
            notificationHelper.notifyClassroomStudents(
                    classroomId, actorId,
                    CourseNotificationHelper.TYPE_NEW_QUIZ,
                    "COURSE", classroomId,
                    "[" + course.name() + "] Quiz mới: " + title
            );
        }

        return getQuiz(quizId, actorId, isAdmin);
    }

    @Transactional(readOnly = true)
    public QuizDetailDto getQuiz(Long quizId, Long viewerId, boolean isAdmin) {
        QuizRow quiz = assessmentRepository.findQuizById(quizId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy bài Quiz"));
        CourseRow course = verifyCourseAccess(quiz.classroomId(), viewerId, isAdmin);
        boolean canManage = isAdmin || course.teacherId().equals(viewerId);
        if (!canManage && quiz.courseItemId() != null
                && !assessmentRepository.isCourseItemVisibleToStudents(quiz.courseItemId())) {
            throw new AccessDeniedException("Bài Quiz hiện đang bị ẩn");
        }

        List<QuestionRow> questions = assessmentRepository.findQuestionsByQuiz(quizId);
        List<AttemptRow> myAttempts = assessmentRepository.findAttempts(quizId, viewerId);

        // Chống gian lận: tuyệt đối không trả correctOptionIdx & explanation cho học viên trong đề thi
        List<QuizQuestionDto> questionDtos = questions.stream()
                .map(q -> new QuizQuestionDto(
                        q.id(),
                        q.questionText(),
                        q.options(),
                        canManage ? q.correctOptionIdx() : null,
                        canManage ? q.explanation() : null,
                        q.points(),
                        q.sortOrder()
                ))
                .toList();

        boolean revealFeedback = canManage || shouldRevealQuizFeedback(quiz, myAttempts.size());
        List<QuizAttemptDto> attemptDtos = myAttempts.stream()
                .map(a -> toAttemptDto(a, quiz, questions, revealFeedback))
                .toList();

        boolean canAttempt = canManage || myAttempts.size() < quiz.maxAttempts();

        return new QuizDetailDto(
                quiz.id(),
                quiz.classroomId(),
                quiz.courseItemId(),
                quiz.title(),
                quiz.description(),
                quiz.timeLimitMinutes(),
                quiz.maxAttempts(),
                quiz.passScore(),
                quiz.dueAt(),
                quiz.showAnswersAfterSubmit(),
                canManage,
                myAttempts.size(),
                canAttempt,
                questionDtos,
                attemptDtos
        );
    }

    @Transactional
    public QuizAttemptDto submitQuiz(Long quizId, Long studentId, boolean isAdmin, SubmitQuizRequest req) {
        QuizRow quiz = assessmentRepository.findQuizById(quizId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy bài Quiz"));
        CourseRow course = verifyCourseAccess(quiz.classroomId(), studentId, isAdmin);
        boolean isTeacher = isAdmin || course.teacherId().equals(studentId);
        if (!isTeacher && quiz.courseItemId() != null
                && !assessmentRepository.isCourseItemVisibleToStudents(quiz.courseItemId())) {
            throw new AccessDeniedException("Bài Quiz hiện đang bị ẩn");
        }
        if (!isTeacher && quiz.dueAt() != null && OffsetDateTime.now(ZoneOffset.UTC).isAfter(quiz.dueAt())) {
            throw new BusinessException("Đã quá hạn làm bài Quiz");
        }

        // Khóa advisory theo (quizId, studentId) ngăn race condition vượt maxAttempts khi gửi đồng thời
        assessmentRepository.acquireQuizSubmitLock(quizId, studentId);
        int existingCount = assessmentRepository.countAttempts(quizId, studentId);
        if (!isTeacher && existingCount >= quiz.maxAttempts()) {
            throw new BusinessException("Bạn đã hết số lượt làm bài (" + quiz.maxAttempts() + " lượt)");
        }

        List<QuestionRow> questions = assessmentRepository.findQuestionsByQuiz(quizId);
        if (questions.isEmpty()) {
            throw new BusinessException("Bài Quiz chưa có câu hỏi");
        }

        Map<Long, Integer> submittedAnswers = (req != null && req.answers() != null) ? req.answers() : Map.of();
        int earned = 0;
        int maxPoints = 0;
        for (QuestionRow q : questions) {
            maxPoints += q.points();
            Integer chosen = submittedAnswers.get(q.id());
            if (chosen != null && chosen == q.correctOptionIdx()) {
                earned += q.points();
            }
        }

        BigDecimal percent = maxPoints > 0
                ? BigDecimal.valueOf(earned * 100.0 / maxPoints).setScale(2, RoundingMode.HALF_UP)
                : BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);

        OffsetDateTime startedAt = (req != null && req.startedAt() != null)
                ? req.startedAt()
                : OffsetDateTime.now(ZoneOffset.UTC);

        Long attemptId = assessmentRepository.insertQuizAttempt(
                quizId, studentId, submittedAnswers, earned, maxPoints, percent, startedAt
        );

        // Tự động đánh dấu hoàn thành học liệu (Mark as done) sau khi nộp Quiz
        if (quiz.courseItemId() != null) {
            courseRepository.setItemCompletion(quiz.courseItemId(), studentId, true);
        }

        AttemptRow saved = new AttemptRow(
                attemptId, quizId, studentId, submittedAnswers, earned, maxPoints, percent, startedAt, OffsetDateTime.now(ZoneOffset.UTC)
        );
        boolean revealFeedback = isTeacher || shouldRevealQuizFeedback(quiz, existingCount + 1);
        return toAttemptDto(saved, quiz, questions, revealFeedback);
    }

    // --- Assignments & Submissions ---

    @Transactional
    public AssignmentDetailDto createAssignment(
            Long classroomId,
            Long sectionId,
            Long actorId,
            boolean isAdmin,
            CreateAssignmentRequest req
    ) {
        CourseRow course = requireManageCourse(classroomId, actorId, isAdmin);
        SectionRow section = courseRepository.findSectionById(sectionId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy chương học"));
        if (!section.classroomId().equals(classroomId)) {
            throw new BusinessException("Chương học không thuộc khóa học này");
        }
        if (req == null || req.title() == null || req.title().isBlank()) {
            throw new BusinessException("Vui lòng nhập tiêu đề bài tập");
        }

        String title = trimLimit(req.title(), 200);
        String instructions = trimNullable(req.instructions(), 5000);
        String subType = normalizeEnum(req.submissionType(), VALID_SUBMISSION_TYPES, "BOTH");
        int maxScore = req.maxScore() == null ? 100 : Math.max(1, Math.min(req.maxScore(), 1000));
        boolean allowLate = req.allowLate() == null || req.allowLate();
        boolean visible = req.visible() == null || req.visible();

        Long itemId = courseRepository.insertItem(
                sectionId, classroomId, "ASSIGNMENT", title,
                instructions != null ? trimLimit(instructions, 500) : "Bài tập khóa học • Thang điểm " + maxScore,
                null, null, null, null, null, null, "ASSIGNMENT", visible
        );

        Long assignmentId = assessmentRepository.insertAssignment(
                classroomId, itemId, title, instructions, subType, maxScore, req.dueAt(), allowLate
        );
        assessmentRepository.linkCourseItemEntity(itemId, assignmentId, "ASSIGNMENT");

        if (visible) {
            notificationHelper.notifyClassroomStudents(
                    classroomId, actorId,
                    CourseNotificationHelper.TYPE_NEW_ASSIGNMENT,
                    "COURSE", classroomId,
                    "[" + course.name() + "] Bài tập mới: " + title
            );
        }

        return getAssignment(assignmentId, actorId, isAdmin);
    }

    @Transactional(readOnly = true)
    public AssignmentDetailDto getAssignment(Long assignmentId, Long viewerId, boolean isAdmin) {
        AssignmentRow assignment = assessmentRepository.findAssignmentById(assignmentId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy bài tập"));
        CourseRow course = verifyCourseAccess(assignment.classroomId(), viewerId, isAdmin);
        boolean canManage = isAdmin || course.teacherId().equals(viewerId);
        if (!canManage && assignment.courseItemId() != null
                && !assessmentRepository.isCourseItemVisibleToStudents(assignment.courseItemId())) {
            throw new AccessDeniedException("Bài tập hiện đang bị ẩn");
        }

        SubmissionDto mySub = assessmentRepository.findSubmission(assignmentId, viewerId)
                .map(CourseAssessmentService::toSubmissionDto)
                .orElse(null);

        int submittedCount = 0;
        int gradedCount = 0;
        if (canManage) {
            List<SubmissionRow> subs = assessmentRepository.findSubmissionsByAssignment(assignmentId);
            submittedCount = subs.size();
            gradedCount = (int) subs.stream().filter(s -> "GRADED".equalsIgnoreCase(s.status())).count();
        }

        return new AssignmentDetailDto(
                assignment.id(),
                assignment.classroomId(),
                assignment.courseItemId(),
                assignment.title(),
                assignment.instructions(),
                assignment.submissionType(),
                assignment.maxScore(),
                assignment.dueAt(),
                assignment.allowLate(),
                canManage,
                mySub,
                course.studentCount(),
                submittedCount,
                gradedCount
        );
    }

    @Transactional
    public SubmissionDto submitAssignment(
            Long assignmentId,
            Long studentId,
            boolean isAdmin,
            String textAnswer,
            MultipartFile file
    ) {
        AssignmentRow assignment = assessmentRepository.findAssignmentById(assignmentId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy bài tập"));
        CourseRow course = verifyCourseAccess(assignment.classroomId(), studentId, isAdmin);
        boolean isTeacher = isAdmin || course.teacherId().equals(studentId);
        if (!isTeacher && assignment.courseItemId() != null
                && !assessmentRepository.isCourseItemVisibleToStudents(assignment.courseItemId())) {
            throw new AccessDeniedException("Bài tập hiện đang bị ẩn");
        }

        Optional<SubmissionRow> existing = assessmentRepository.findSubmission(assignmentId, studentId);
        if (existing.isPresent() && "GRADED".equalsIgnoreCase(existing.get().status())) {
            throw new BusinessException("Bài tập này đã được giảng viên chấm điểm, không thể nộp lại");
        }

        OffsetDateTime now = OffsetDateTime.now(ZoneOffset.UTC);
        boolean isLate = assignment.dueAt() != null && now.isAfter(assignment.dueAt());
        if (isLate && !assignment.allowLate()) {
            throw new BusinessException("Đã quá hạn nộp bài và giảng viên không cho phép nộp muộn");
        }

        String cleanText = trimNullable(textAnswer, 10000);
        String fileUrl = null;
        String fileName = null;
        String fileExt = null;

        if (file != null && !file.isEmpty()) {
            UploadedMaterialDto uploaded = materialService.uploadStudentSubmission(
                    assignment.classroomId(), studentId, file
            );
            fileUrl = uploaded.fileUrl();
            fileName = uploaded.fileName();
            fileExt = uploaded.fileExt();
            if ("AUDIO".equals(assignment.submissionType())
                    && (fileExt == null || !AUDIO_EXTENSIONS.contains(fileExt.toUpperCase(Locale.ROOT)))) {
                throw new BusinessException("Bài tập Kaiwa chỉ chấp nhận tệp âm thanh (MP3, WAV, M4A, WEBM)");
            }
        }

        boolean hasFileNow = fileUrl != null || (existing.isPresent() && existing.get().fileUrl() != null);
        boolean hasTextNow = cleanText != null && !cleanText.isBlank();

        switch (assignment.submissionType()) {
            case "TEXT" -> {
                if (!hasTextNow) {
                    throw new BusinessException("Bài tập yêu cầu nhập câu trả lời văn bản");
                }
            }
            case "FILE", "AUDIO" -> {
                if (!hasFileNow) {
                    throw new BusinessException("AUDIO".equals(assignment.submissionType())
                            ? "Vui lòng ghi âm hoặc tải lên tệp âm thanh bài nói Kaiwa"
                            : "Vui lòng đính kèm tệp bài làm để nộp");
                }
            }
            default -> {
                if (!hasTextNow && !hasFileNow) {
                    throw new BusinessException("Vui lòng nhập nội dung bài làm hoặc đính kèm tệp/bản ghi âm");
                }
            }
        }

        String status = isLate ? "LATE" : "SUBMITTED";
        Long subId = assessmentRepository.upsertSubmission(
                assignmentId, studentId, cleanText, fileUrl, fileName, fileExt, status
        );

        if (assignment.courseItemId() != null) {
            courseRepository.setItemCompletion(assignment.courseItemId(), studentId, true);
        }

        return assessmentRepository.findSubmissionById(subId)
                .map(CourseAssessmentService::toSubmissionDto)
                .orElseThrow(() -> new ResourceNotFoundException("Không thể tải bài nộp vừa lưu"));
    }

    @Transactional(readOnly = true)
    public List<SubmissionDto> listSubmissions(Long assignmentId, Long actorId, boolean isAdmin) {
        AssignmentRow assignment = assessmentRepository.findAssignmentById(assignmentId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy bài tập"));
        requireManageCourse(assignment.classroomId(), actorId, isAdmin);

        List<EnrolledStudentRow> students = assessmentRepository.findEnrolledStudentsWithMetrics(assignment.classroomId());
        Map<Long, SubmissionRow> subByStudent = assessmentRepository.findSubmissionsByAssignment(assignmentId)
                .stream()
                .collect(Collectors.toMap(SubmissionRow::studentId, Function.identity(), (a, b) -> a));

        List<SubmissionDto> result = new ArrayList<>();
        Set<Long> seen = new HashSet<>();
        for (EnrolledStudentRow st : students) {
            seen.add(st.studentId());
            SubmissionRow sub = subByStudent.get(st.studentId());
            if (sub != null) {
                result.add(toSubmissionDto(sub));
            } else {
                result.add(new SubmissionDto(
                        null, assignmentId, st.studentId(), st.fullName(), st.email(), st.avatarUrl(),
                        null, null, null, null, "NOT_SUBMITTED", null, null, null, null
                ));
            }
        }
        // Giữ lại các bài nộp của học viên đã rời lớp (nếu có) để không mất dữ liệu
        for (SubmissionRow sub : subByStudent.values()) {
            if (!seen.contains(sub.studentId())) {
                result.add(toSubmissionDto(sub));
            }
        }
        return result;
    }

    @Transactional
    public SubmissionDto gradeSubmission(
            Long submissionId,
            Long actorId,
            boolean isAdmin,
            GradeSubmissionRequest req
    ) {
        SubmissionRow sub = assessmentRepository.findSubmissionById(submissionId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy bài nộp"));
        AssignmentRow assignment = assessmentRepository.findAssignmentById(sub.assignmentId())
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy bài tập"));
        CourseRow course = requireManageCourse(assignment.classroomId(), actorId, isAdmin);

        if (req == null || req.score() == null) {
            throw new BusinessException("Vui lòng nhập điểm số cho bài nộp");
        }
        if (req.score() < 0 || req.score() > assignment.maxScore()) {
            throw new BusinessException("Điểm số phải nằm trong khoảng 0 đến " + assignment.maxScore());
        }

        String feedback = trimNullable(req.teacherFeedback(), 3000);
        assessmentRepository.gradeSubmission(submissionId, req.score(), feedback, actorId);

        notificationHelper.notifyStudent(
                sub.studentId(),
                actorId,
                CourseNotificationHelper.TYPE_ASSIGNMENT_GRADED,
                "COURSE",
                assignment.classroomId(),
                "[" + course.name() + "] Đã chấm \"" + assignment.title() + "\": " + req.score() + "/" + assignment.maxScore()
        );

        return assessmentRepository.findSubmissionById(submissionId)
                .map(CourseAssessmentService::toSubmissionDto)
                .orElse(toSubmissionDto(sub));
    }

    // --- Grades Tab & CSV Export ---

    @Transactional(readOnly = true)
    public CourseGradesDto getCourseGrades(Long classroomId, Long viewerId, boolean isAdmin) {
        CourseRow course = verifyCourseAccess(classroomId, viewerId, isAdmin);
        boolean isTeacherView = isAdmin || course.teacherId().equals(viewerId);

        List<QuizRow> quizzes = isTeacherView
                ? assessmentRepository.findQuizzesByClassroom(classroomId)
                : assessmentRepository.findQuizzesByClassroomVisible(classroomId);
        List<AssignmentRow> assignments = isTeacherView
                ? assessmentRepository.findAssignmentsByClassroom(classroomId)
                : assessmentRepository.findAssignmentsByClassroomVisible(classroomId);
        Map<Long, Integer> quizMaxPts = assessmentRepository.findQuizMaxPointsByClassroom(classroomId);

        List<GradeColumnDto> columns = new ArrayList<>();
        for (QuizRow q : quizzes) {
            int maxPts = Math.max(1, quizMaxPts.getOrDefault(q.id(), 1));
            columns.add(new GradeColumnDto("QUIZ:" + q.id(), "QUIZ", q.id(), q.title(), maxPts, q.dueAt()));
        }
        for (AssignmentRow a : assignments) {
            columns.add(new GradeColumnDto("ASSIGNMENT:" + a.id(), "ASSIGNMENT", a.id(), a.title(), a.maxScore(), a.dueAt()));
        }

        if (!isTeacherView) {
            List<AttemptRow> myAttempts = assessmentRepository.findBestAttemptsForStudent(classroomId, viewerId);
            List<SubmissionRow> mySubs = assessmentRepository.findSubmissionsForStudent(classroomId, viewerId);
            Map<Long, AttemptRow> attemptByQuiz = myAttempts.stream()
                    .collect(Collectors.toMap(AttemptRow::quizId, Function.identity(), (a, b) -> a));
            Map<Long, SubmissionRow> subByAssign = mySubs.stream()
                    .collect(Collectors.toMap(SubmissionRow::assignmentId, Function.identity(), (a, b) -> a));

            List<StudentGradeItemDto> myItems = new ArrayList<>();
            List<BigDecimal> percents = new ArrayList<>();

            for (QuizRow q : quizzes) {
                int maxPts = Math.max(1, quizMaxPts.getOrDefault(q.id(), 1));
                AttemptRow att = attemptByQuiz.get(q.id());
                if (att != null) {
                    boolean passed = att.percent().compareTo(BigDecimal.valueOf(q.passScore())) >= 0;
                    myItems.add(new StudentGradeItemDto(
                            "QUIZ:" + q.id(), "QUIZ", q.id(), q.title(),
                            passed ? "PASSED" : "FAILED",
                            att.score(), att.maxScore(), att.percent(),
                            null, att.submittedAt(), q.dueAt()
                    ));
                    percents.add(att.percent());
                } else {
                    myItems.add(new StudentGradeItemDto(
                            "QUIZ:" + q.id(), "QUIZ", q.id(), q.title(),
                            "NOT_SUBMITTED", null, maxPts, null, null, null, q.dueAt()
                    ));
                }
            }

            for (AssignmentRow a : assignments) {
                SubmissionRow sub = subByAssign.get(a.id());
                if (sub != null) {
                    BigDecimal pct = sub.score() != null && a.maxScore() > 0
                            ? BigDecimal.valueOf(sub.score() * 100.0 / a.maxScore()).setScale(2, RoundingMode.HALF_UP)
                            : null;
                    if (pct != null) percents.add(pct);
                    myItems.add(new StudentGradeItemDto(
                            "ASSIGNMENT:" + a.id(), "ASSIGNMENT", a.id(), a.title(),
                            sub.status(), sub.score(), a.maxScore(), pct,
                            sub.teacherFeedback(), sub.submittedAt(), a.dueAt()
                    ));
                } else {
                    myItems.add(new StudentGradeItemDto(
                            "ASSIGNMENT:" + a.id(), "ASSIGNMENT", a.id(), a.title(),
                            "NOT_SUBMITTED", null, a.maxScore(), null, null, null, a.dueAt()
                    ));
                }
            }

            int myCompletion = course.totalItems() > 0
                    ? Math.round(course.completedItems() * 100f / course.totalItems())
                    : 0;
            int myAttended = assessmentRepository.countStudentAttendedSessions(classroomId, viewerId);

            return new CourseGradesDto(
                    classroomId, course.name(), false, columns,
                    myItems, averagePercent(percents), myCompletion, myAttended, List.of()
            );
        }

        List<AttemptRow> bestAttempts = assessmentRepository.findBestAttemptsForClassroom(classroomId);
        List<SubmissionRow> allSubs = assessmentRepository.findSubmissionsByClassroom(classroomId);

        Map<String, AttemptRow> attemptMap = new HashMap<>();
        for (AttemptRow a : bestAttempts) {
            attemptMap.put(a.studentId() + ":" + a.quizId(), a);
        }
        Map<String, SubmissionRow> subMap = new HashMap<>();
        for (SubmissionRow s : allSubs) {
            subMap.put(s.studentId() + ":" + s.assignmentId(), s);
        }

        // Teacher Matrix View
        List<EnrolledStudentRow> students = assessmentRepository.findEnrolledStudentsWithMetrics(classroomId);
        List<GradeMatrixRowDto> rows = new ArrayList<>();
        for (EnrolledStudentRow st : students) {
            Map<String, Integer> scores = new LinkedHashMap<>();
            Map<String, String> statuses = new LinkedHashMap<>();
            List<BigDecimal> percents = new ArrayList<>();

            for (QuizRow q : quizzes) {
                String key = "QUIZ:" + q.id();
                AttemptRow att = attemptMap.get(st.studentId() + ":" + q.id());
                if (att != null) {
                    scores.put(key, att.score());
                    boolean passed = att.percent().compareTo(BigDecimal.valueOf(q.passScore())) >= 0;
                    statuses.put(key, passed ? "PASSED" : "FAILED");
                    percents.add(att.percent());
                } else {
                    scores.put(key, null);
                    statuses.put(key, "NOT_SUBMITTED");
                }
            }

            for (AssignmentRow a : assignments) {
                String key = "ASSIGNMENT:" + a.id();
                SubmissionRow sub = subMap.get(st.studentId() + ":" + a.id());
                if (sub != null) {
                    scores.put(key, sub.score());
                    statuses.put(key, sub.status());
                    if (sub.score() != null && a.maxScore() > 0) {
                        percents.add(BigDecimal.valueOf(sub.score() * 100.0 / a.maxScore())
                                .setScale(2, RoundingMode.HALF_UP));
                    }
                } else {
                    scores.put(key, null);
                    statuses.put(key, "NOT_SUBMITTED");
                }
            }

            int compPct = st.totalItems() > 0 ? Math.round(st.completedItems() * 100f / st.totalItems()) : 0;
            rows.add(new GradeMatrixRowDto(
                    st.studentId(), st.fullName(), st.email(), st.avatarUrl(),
                    scores, statuses, averagePercent(percents), compPct, st.attendedSessions()
            ));
        }

        return new CourseGradesDto(
                classroomId, course.name(), true, columns,
                List.of(), null, 0, 0, rows
        );
    }

    @Transactional(readOnly = true)
    public String exportCourseGradesCsv(Long classroomId, Long actorId, boolean isAdmin) {
        requireManageCourse(classroomId, actorId, isAdmin);
        CourseGradesDto grades = getCourseGrades(classroomId, actorId, isAdmin);

        StringBuilder sb = new StringBuilder();
        sb.append('\uFEFF'); // UTF-8 BOM cho Excel tiếng Việt
        sb.append("Học viên,Email,Tiến độ (%),Chuyên cần (buổi),TB (%)");
        for (GradeColumnDto col : grades.columns()) {
            sb.append(',').append(CourseSecurityLimits.csvSafe(col.title() + " (/" + col.maxScore() + ")"));
        }
        sb.append('\n');

        for (GradeMatrixRowDto row : grades.rows()) {
            sb.append(CourseSecurityLimits.csvSafe(row.studentName())).append(',')
                    .append(CourseSecurityLimits.csvSafe(row.studentEmail())).append(',')
                    .append(row.completionPercent()).append(',')
                    .append(row.attendedSessions()).append(',')
                    .append(row.averagePercent() != null ? row.averagePercent() : "");
            for (GradeColumnDto col : grades.columns()) {
                Integer sc = row.scores().get(col.key());
                String st = row.statuses().get(col.key());
                String cell = sc != null ? String.valueOf(sc) : ("NOT_SUBMITTED".equals(st) ? "" : st);
                sb.append(',').append(CourseSecurityLimits.csvSafe(cell));
            }
            sb.append('\n');
        }
        return sb.toString();
    }

    private static boolean shouldRevealQuizFeedback(QuizRow quiz, int attemptsUsed) {
        if (!quiz.showAnswersAfterSubmit()) return false;
        if (attemptsUsed >= quiz.maxAttempts()) return true;
        return quiz.dueAt() != null && OffsetDateTime.now(ZoneOffset.UTC).isAfter(quiz.dueAt());
    }

    // --- Helpers ---

    private record ValidatedQuestion(
            String text, List<String> options, int correctIdx, String explanation, int points, int sortOrder
    ) {
    }

    private CourseRow requireManageCourse(Long classroomId, Long actorId, boolean isAdmin) {
        CourseRow course = courseRepository.findCourseById(classroomId, actorId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy khóa học"));
        if (!isAdmin && !course.teacherId().equals(actorId)) {
            throw new AccessDeniedException("Bạn không có quyền quản lý khóa học này");
        }
        return course;
    }

    private CourseRow verifyCourseAccess(Long classroomId, Long viewerId, boolean isAdmin) {
        CourseRow course = courseRepository.findCourseById(classroomId, viewerId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy khóa học"));
        if (!isAdmin && !course.teacherId().equals(viewerId) && !course.enrolled()) {
            throw new AccessDeniedException("Bạn chưa đăng ký khóa học này");
        }
        return course;
    }

    private static QuizAttemptDto toAttemptDto(
            AttemptRow a, QuizRow quiz, List<QuestionRow> questions, boolean includeFeedback
    ) {
        boolean passed = a.percent().compareTo(BigDecimal.valueOf(quiz.passScore())) >= 0;
        List<QuizQuestionFeedbackDto> feedback = List.of();
        if (includeFeedback) {
            feedback = questions.stream().map(q -> {
                Integer chosen = a.answers().get(q.id());
                boolean correct = chosen != null && chosen == q.correctOptionIdx();
                return new QuizQuestionFeedbackDto(
                        q.id(), chosen, q.correctOptionIdx(), correct,
                        correct ? q.points() : 0, q.points(), q.explanation()
                );
            }).toList();
        }
        return new QuizAttemptDto(
                a.id(), a.quizId(), a.studentId(), a.score(), a.maxScore(),
                a.percent(), passed, a.startedAt(), a.submittedAt(), feedback
        );
    }

    private static SubmissionDto toSubmissionDto(SubmissionRow s) {
        return new SubmissionDto(
                s.id(), s.assignmentId(), s.studentId(), s.studentName(), s.studentEmail(), s.studentAvatarUrl(),
                s.textAnswer(), s.fileUrl(), s.fileName(), s.fileExt(), s.status(),
                s.score(), s.teacherFeedback(), s.submittedAt(), s.gradedAt()
        );
    }

    private static BigDecimal averagePercent(List<BigDecimal> percents) {
        if (percents.isEmpty()) return null;
        BigDecimal sum = BigDecimal.ZERO;
        for (BigDecimal p : percents) {
            sum = sum.add(p);
        }
        return sum.divide(BigDecimal.valueOf(percents.size()), 1, RoundingMode.HALF_UP);
    }

    private static String normalizeEnum(String raw, Set<String> allowed, String fallback) {
        if (raw == null || raw.isBlank()) return fallback;
        String u = raw.trim().toUpperCase(Locale.ROOT);
        return allowed.contains(u) ? u : fallback;
    }

    private static String trimLimit(String raw, int max) {
        String t = raw.trim();
        return t.length() > max ? t.substring(0, max) : t;
    }

    private static String trimNullable(String raw, int max) {
        if (raw == null || raw.isBlank()) return null;
        return trimLimit(raw, max);
    }
}
