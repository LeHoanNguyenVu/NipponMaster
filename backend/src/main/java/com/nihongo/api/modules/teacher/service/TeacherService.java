package com.nihongo.api.modules.teacher.service;

import com.nihongo.api.common.exception.BusinessException;
import com.nihongo.api.common.exception.ResourceNotFoundException;
import com.nihongo.api.modules.auth.entity.User;
import com.nihongo.api.modules.auth.repository.UserRepository;
import com.nihongo.api.modules.teacher.common.CourseSecurityLimits;
import com.nihongo.api.modules.teacher.course.CourseRepository;
import com.nihongo.api.modules.teacher.dto.*;
import com.nihongo.api.modules.teacher.entity.Classroom;
import com.nihongo.api.modules.teacher.entity.ClassroomStudent;
import com.nihongo.api.modules.teacher.repository.ClassroomRepository;
import com.nihongo.api.modules.teacher.repository.ClassroomStudentRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.security.SecureRandom;
import java.util.List;
import java.util.stream.Collectors;

@Slf4j
@Service
@RequiredArgsConstructor
public class TeacherService {

    private final ClassroomRepository classroomRepository;
    private final ClassroomStudentRepository classroomStudentRepository;
    private final UserRepository userRepository;
    private final CourseRepository courseRepository;
    private final JdbcTemplate jdbc;
    private static final SecureRandom RANDOM = new SecureRandom();

    @Transactional(readOnly = true)
    public TeacherStatsResponse getTeacherStats(Long teacherId) {
        long totalClasses = classroomRepository.countByTeacherId(teacherId);

        Long activeStudents = jdbc.queryForObject("""
                SELECT COUNT(DISTINCT cs.student_id)
                FROM public.classroom_students cs
                JOIN public.classrooms c ON c.id = cs.classroom_id
                WHERE c.teacher_id = ? AND COALESCE(cs.status, 'ACTIVE') = 'ACTIVE'
                """, Long.class, teacherId);

        Long courseItemsCount = jdbc.queryForObject("""
                SELECT COUNT(*)
                FROM public.course_items ci
                JOIN public.classrooms c ON c.id = ci.classroom_id
                WHERE c.teacher_id = ?
                """, Long.class, teacherId);

        Double scheduledHours = jdbc.queryForObject("""
                SELECT COALESCE(SUM(EXTRACT(EPOCH FROM (end_time - start_time)) / 3600.0), 0)
                FROM public.class_schedules
                WHERE teacher_id = ? AND status <> 'CANCELLED'
                """, Double.class, teacherId);

        Double avgScorePercent = jdbc.queryForObject("""
                SELECT COALESCE(AVG(score_pct), 0)
                FROM (
                    SELECT a.percent::double precision AS score_pct
                    FROM public.course_quiz_attempts a
                    JOIN public.course_quizzes q ON q.id = a.quiz_id
                    JOIN public.classrooms c ON c.id = q.classroom_id
                    WHERE c.teacher_id = ?
                    UNION ALL
                    SELECT (s.score * 100.0 / NULLIF(ca.max_score, 0)) AS score_pct
                    FROM public.course_submissions s
                    JOIN public.course_assignments ca ON ca.id = s.assignment_id
                    JOIN public.classrooms c ON c.id = ca.classroom_id
                    WHERE c.teacher_id = ? AND s.score IS NOT NULL
                ) scores
                """, Double.class, teacherId, teacherId);

        long[] rev = {0L, 0L, 0L, 0L};
        jdbc.query("""
                SELECT COUNT(*) AS cnt,
                       COALESCE(SUM(amount_vnd), 0) AS gross,
                       COALESCE(SUM(platform_fee_vnd), 0) AS fee,
                       COALESCE(SUM(teacher_net_vnd), 0) AS net
                FROM public.course_payments
                WHERE teacher_id = ? AND status = 'PAID'
                """, rs -> {
            rev[0] = rs.getLong("cnt");
            rev[1] = rs.getLong("gross");
            rev[2] = rs.getLong("fee");
            rev[3] = rs.getLong("net");
        }, teacherId);

        double safeAvg = avgScorePercent == null ? 0.0 : Math.round(avgScorePercent * 10.0) / 10.0;

        return TeacherStatsResponse.builder()
                .totalClasses(totalClasses)
                .totalStudents(activeStudents != null ? activeStudents : 0L)
                .lessonsCreated(courseItemsCount != null ? courseItemsCount : 0L)
                .averageRating(safeAvg)
                .teachingHours(scheduledHours != null ? (int) Math.round(scheduledHours) : 0)
                .paidEnrollments(rev[0])
                .grossRevenueVnd(rev[1])
                .platformFeeVnd(rev[2])
                .teacherNetRevenueVnd(rev[3])
                .build();
    }

    @Transactional(readOnly = true)
    public List<ClassroomResponse> getTeacherClasses(Long teacherId) {
        List<Classroom> classrooms = classroomRepository.findByTeacherIdOrderByCreatedAtDesc(teacherId);
        return classrooms.stream()
                .map(c -> {
                    long count = classroomStudentRepository.countByClassroomId(c.getId());
                    return ClassroomResponse.from(c, count);
                })
                .collect(Collectors.toList());
    }

    @Transactional
    public ClassroomResponse createClassroom(Long teacherId, CreateClassroomRequest request) {
        long priceVnd = request.getPriceVnd() != null ? request.getPriceVnd() : 0L;
        if (priceVnd < 0 || priceVnd > CourseSecurityLimits.MAX_COURSE_PRICE_VND) {
            throw new BusinessException("Học phí phải từ 0 đến 50.000.000đ");
        }
        String joinCode = generateUniqueJoinCode(request.getLevel());

        Classroom classroom = Classroom.builder()
                .name(request.getName().trim())
                .description(request.getDescription())
                .level(request.getLevel() != null ? request.getLevel() : User.JlptLevel.N5)
                .teacherId(teacherId)
                .joinCode(joinCode)
                .maxStudents(request.getMaxStudents() != null ? request.getMaxStudents() : 50)
                .isActive(true)
                .enrollmentMode("PUBLIC")
                .status("PUBLISHED")
                .coverTheme("emerald")
                .priceVnd(priceVnd)
                .build();

        Classroom saved = classroomRepository.save(classroom);
        Long defaultSectionId = courseRepository.insertSection(
                saved.getId(),
                "Thông tin chung lớp học",
                "Giới thiệu khóa học, thông tin giảng viên và tài liệu hướng dẫn chung.",
                true
        );
        courseRepository.insertItem(
                defaultSectionId, saved.getId(), "ANNOUNCEMENT",
                "Thông tin khóa học & Giảng viên phụ trách",
                saved.getDescription() != null && !saved.getDescription().isBlank()
                        ? saved.getDescription()
                        : "Chào mừng học viên đến với khóa học " + saved.getName() + "!",
                null, null, null, null, null, null, null, true
        );
        log.info("Teacher {} created classroom '{}' (price={}đ) with join code {}", teacherId, saved.getName(), priceVnd, saved.getJoinCode());
        return ClassroomResponse.from(saved, 0);
    }

    @Transactional(readOnly = true)
    public List<ClassroomStudentResponse> getStudentsInClass(Long teacherId, boolean isAdmin, Long classroomId) {
        Classroom classroom = classroomRepository.findById(classroomId)
                .orElseThrow(() -> new ResourceNotFoundException("Lớp học", classroomId));
        if (!isAdmin && (teacherId == null || !classroom.getTeacherId().equals(teacherId))) {
            throw new AccessDeniedException("Bạn không có quyền xem danh sách học viên của lớp này");
        }
        List<ClassroomStudent> relations = classroomStudentRepository.findByClassroomIdOrderByJoinedAtDesc(classroomId);
        return relations.stream()
                .map(cs -> {
                    User student = userRepository.findById(cs.getStudentId()).orElse(null);
                    return ClassroomStudentResponse.builder()
                            .id(cs.getId())
                            .studentId(cs.getStudentId())
                            .studentName(student != null ? student.getFullName() : "Học viên #" + cs.getStudentId())
                            .studentEmail(student != null ? student.getEmail() : "student" + cs.getStudentId() + "@nihongo.com")
                            .jlptLevel(student != null && student.getJlptLevel() != null ? student.getJlptLevel().name() : "N5")
                            .joinedAt(cs.getJoinedAt())
                            .build();
                })
                .collect(Collectors.toList());
    }

    @Transactional
    public ClassroomStudentResponse addStudentToClass(Long teacherId, Long classroomId, String email) {
        Classroom classroom = classroomRepository.findById(classroomId)
                .orElseThrow(() -> new ResourceNotFoundException("Lớp học", classroomId));

        if (!classroom.getTeacherId().equals(teacherId)) {
            throw new BusinessException("Bạn không có quyền quản lý lớp học này");
        }

        User student = userRepository.findByEmail(email.trim().toLowerCase())
                .orElseThrow(() -> new ResourceNotFoundException("Học viên với email " + email, 0L));

        if (classroomStudentRepository.existsByClassroomIdAndStudentId(classroomId, student.getId())) {
            throw new BusinessException("Học viên này đã có trong lớp học");
        }

        ClassroomStudent cs = ClassroomStudent.builder()
                .classroomId(classroomId)
                .studentId(student.getId())
                .build();

        ClassroomStudent saved = classroomStudentRepository.save(cs);
        log.info("Added student {} to classroom {}", student.getEmail(), classroom.getName());

        return ClassroomStudentResponse.builder()
                .id(saved.getId())
                .studentId(student.getId())
                .studentName(student.getFullName())
                .studentEmail(student.getEmail())
                .jlptLevel(student.getJlptLevel() != null ? student.getJlptLevel().name() : "N5")
                .joinedAt(saved.getJoinedAt())
                .build();
    }

    private String generateUniqueJoinCode(User.JlptLevel level) {
        final String alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
        String prefix = "CLASS-" + (level != null ? level.name() : "N5") + "-";
        String code;
        do {
            StringBuilder suffix = new StringBuilder(6);
            for (int i = 0; i < 6; i++) {
                suffix.append(alphabet.charAt(RANDOM.nextInt(alphabet.length())));
            }
            code = prefix + suffix;
        } while (classroomRepository.existsByJoinCode(code));
        return code;
    }
}
