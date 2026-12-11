package com.nihongo.api.modules.teacher.service;

import com.nihongo.api.common.exception.ResourceNotFoundException;
import com.nihongo.api.modules.auth.entity.User;
import com.nihongo.api.modules.auth.repository.UserRepository;
import com.nihongo.api.modules.teacher.common.CourseSecurityLimits;
import com.nihongo.api.modules.teacher.dto.TeacherAnalyticsDTO.*;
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

import java.sql.Timestamp;
import java.time.LocalDateTime;
import java.util.*;

@Slf4j
@Service
@RequiredArgsConstructor
public class TeacherAnalyticsServiceImpl implements TeacherAnalyticsService {

    private final ClassroomRepository classroomRepository;
    private final ClassroomStudentRepository classroomStudentRepository;
    private final UserRepository userRepository;
    private final JdbcTemplate jdbc;

    @Override
    @Transactional(readOnly = true)
    public AnalyticsOverviewResponse getAnalyticsOverview(Long teacherId) {
        log.info("📊 Fetching Analytics Overview for Teacher ID {}", teacherId);

        List<Classroom> classrooms = classroomRepository.findByTeacherId(teacherId);
        int totalClassrooms = classrooms.size();

        Set<Long> studentIds = new HashSet<>();
        for (Classroom cls : classrooms) {
            List<ClassroomStudent> csList = classroomStudentRepository.findByClassroomId(cls.getId());
            csList.forEach(cs -> studentIds.add(cs.getStudentId()));
        }
        int totalStudents = studentIds.size();

        Map<String, Integer> distribution = new LinkedHashMap<>();
        distribution.put("90-100% (Xuất sắc)", 0);
        distribution.put("75-89% (Giỏi/Khá)", 0);
        distribution.put("50-74% (Trung bình)", 0);
        distribution.put("<50% (Cần hỗ trợ)", 0);

        Map<Long, Double> avgScoreByStudent = fetchRealStudentAverageScoresForTeacher(teacherId);
        int atRiskCount = 0;
        double sumScores = 0.0;
        int evaluatedCount = 0;

        for (Long sId : studentIds) {
            Double realScore = avgScoreByStudent.get(sId);
            if (realScore != null) {
                sumScores += realScore;
                evaluatedCount++;
                if (realScore >= 90) distribution.put("90-100% (Xuất sắc)", distribution.get("90-100% (Xuất sắc)") + 1);
                else if (realScore >= 75) distribution.put("75-89% (Giỏi/Khá)", distribution.get("75-89% (Giỏi/Khá)") + 1);
                else if (realScore >= 50) distribution.put("50-74% (Trung bình)", distribution.get("50-74% (Trung bình)") + 1);
                else {
                    distribution.put("<50% (Cần hỗ trợ)", distribution.get("<50% (Cần hỗ trợ)") + 1);
                    atRiskCount++;
                }
            }
        }

        double avgScore = evaluatedCount > 0 ? Math.round((sumScores / evaluatedCount) * 10.0) / 10.0 : 0.0;
        List<RecentActivityItem> recentActivities = fetchRealRecentActivities(teacherId);

        return AnalyticsOverviewResponse.builder()
                .totalClassrooms(totalClassrooms)
                .totalStudents(totalStudents)
                .averageClassScore(avgScore)
                .atRiskStudentCount(atRiskCount)
                .scoreDistribution(distribution)
                .recentActivities(recentActivities)
                .build();
    }

    @Override
    @Transactional(readOnly = true)
    public ClassroomGradebookResponse getClassroomGradebook(Long teacherId, Long classroomId) {
        log.info("📊 Fetching Gradebook for Classroom ID {} by Teacher ID {}", classroomId, teacherId);

        Classroom classroom = classroomRepository.findById(classroomId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy lớp học ID: " + classroomId));
        if (classroom.getTeacherId() != null && teacherId != null && !classroom.getTeacherId().equals(teacherId)) {
            throw new AccessDeniedException("Bạn không có quyền truy cập bảng điểm của lớp học này");
        }

        List<ClassroomStudent> csList = classroomStudentRepository.findByClassroomId(classroomId);
        Map<Long, Double> avgScoreByStudent = fetchRealStudentScoresForClassroom(classroomId);
        Map<Long, Integer> progressByStudent = fetchRealProgressForClassroom(classroomId);

        List<GradebookStudentItem> studentItems = new ArrayList<>();
        double sumScore = 0.0;
        int scoredCount = 0;
        double maxScore = 0.0;
        double minScore = 100.0;

        for (ClassroomStudent cs : csList) {
            Optional<User> uOpt = userRepository.findById(cs.getStudentId());
            if (uOpt.isPresent()) {
                User u = uOpt.get();
                Double realScore = avgScoreByStudent.get(u.getId());
                double score = realScore != null ? Math.round(realScore * 10.0) / 10.0 : 0.0;
                int progress = progressByStudent.getOrDefault(u.getId(), 0);
                boolean atRisk = (realScore != null && realScore < 50.0) || progress < 40;

                if (realScore != null) {
                    sumScore += score;
                    scoredCount++;
                    maxScore = Math.max(maxScore, score);
                    minScore = Math.min(minScore, score);
                }

                studentItems.add(GradebookStudentItem.builder()
                        .studentId(u.getId())
                        .fullName(u.getFullName() != null ? u.getFullName() : u.getEmail())
                        .email(u.getEmail())
                        .classroomId(classroomId)
                        .classroomName(classroom.getName())
                        .latestExamScore(score)
                        .completedLessonsPercent(progress)
                        .atRiskWarning(atRisk)
                        .lastActiveAt(cs.getJoinedAt())
                        .build());
            }
        }

        double avgScore = scoredCount > 0 ? Math.round((sumScore / scoredCount) * 10.0) / 10.0 : 0.0;
        if (scoredCount == 0) {
            minScore = 0.0;
        }

        return ClassroomGradebookResponse.builder()
                .classroomId(classroom.getId())
                .classroomName(classroom.getName())
                .joinCode(classroom.getJoinCode())
                .jlptLevel(classroom.getLevel().name())
                .totalStudents(studentItems.size())
                .classAverageScore(avgScore)
                .highestScore(maxScore)
                .lowestScore(minScore)
                .students(studentItems)
                .build();
    }

    @Override
    @Transactional(readOnly = true)
    public String exportGradebookCsv(Long teacherId, Long classroomId) {
        log.info("📥 Exporting Gradebook CSV for Classroom ID {}", classroomId);
        ClassroomGradebookResponse gradebook = getClassroomGradebook(teacherId, classroomId);

        StringBuilder csv = new StringBuilder();
        csv.append('\uFEFF');
        csv.append("STT,Họ và Tên,Email,Điểm TB (%),Tiến Độ Bài Học (%),Trạng Thái Cảnh Báo\n");

        int index = 1;
        for (GradebookStudentItem item : gradebook.getStudents()) {
            csv.append(index++).append(',')
                    .append(CourseSecurityLimits.csvSafe(item.getFullName())).append(',')
                    .append(CourseSecurityLimits.csvSafe(item.getEmail())).append(',')
                    .append(String.format("%.1f", item.getLatestExamScore())).append(',')
                    .append(item.getCompletedLessonsPercent()).append("%,")
                    .append(CourseSecurityLimits.csvSafe(item.getAtRiskWarning() ? "CẢNH BÁO HỌC YẾU" : "Đạt Chuẩn"))
                    .append('\n');
        }

        return csv.toString();
    }

    private Map<Long, Double> fetchRealStudentAverageScoresForTeacher(Long teacherId) {
        Map<Long, Double> map = new HashMap<>();
        if (jdbc == null) return map;
        try {
            jdbc.query("""
                    SELECT student_id, AVG(score_pct) AS avg_pct
                    FROM (
                        SELECT a.student_id, a.percent::double precision AS score_pct
                        FROM public.course_quiz_attempts a
                        JOIN public.course_quizzes q ON q.id = a.quiz_id
                        JOIN public.classrooms c ON c.id = q.classroom_id
                        WHERE c.teacher_id = ?
                        UNION ALL
                        SELECT s.student_id, (s.score * 100.0 / NULLIF(ca.max_score, 0)) AS score_pct
                        FROM public.course_submissions s
                        JOIN public.course_assignments ca ON ca.id = s.assignment_id
                        JOIN public.classrooms c ON c.id = ca.classroom_id
                        WHERE c.teacher_id = ? AND s.score IS NOT NULL
                    ) t
                    GROUP BY student_id
                    """, rs -> {
                map.put(rs.getLong("student_id"), rs.getDouble("avg_pct"));
            }, teacherId, teacherId);
        } catch (Exception e) {
            log.debug("Skip real teacher score query: {}", e.getMessage());
        }
        return map;
    }

    private Map<Long, Double> fetchRealStudentScoresForClassroom(Long classroomId) {
        Map<Long, Double> map = new HashMap<>();
        if (jdbc == null) return map;
        try {
            jdbc.query("""
                    SELECT student_id, AVG(score_pct) AS avg_pct
                    FROM (
                        SELECT a.student_id, a.percent::double precision AS score_pct
                        FROM public.course_quiz_attempts a
                        JOIN public.course_quizzes q ON q.id = a.quiz_id
                        WHERE q.classroom_id = ?
                        UNION ALL
                        SELECT s.student_id, (s.score * 100.0 / NULLIF(ca.max_score, 0)) AS score_pct
                        FROM public.course_submissions s
                        JOIN public.course_assignments ca ON ca.id = s.assignment_id
                        WHERE ca.classroom_id = ? AND s.score IS NOT NULL
                    ) t
                    GROUP BY student_id
                    """, rs -> {
                map.put(rs.getLong("student_id"), rs.getDouble("avg_pct"));
            }, classroomId, classroomId);
        } catch (Exception e) {
            log.debug("Skip real classroom score query: {}", e.getMessage());
        }
        return map;
    }

    private Map<Long, Integer> fetchRealProgressForClassroom(Long classroomId) {
        Map<Long, Integer> map = new HashMap<>();
        if (jdbc == null) return map;
        try {
            Integer total = jdbc.queryForObject("""
                    SELECT COUNT(*)
                    FROM public.course_items ci
                    JOIN public.course_sections cs ON cs.id = ci.section_id
                    WHERE ci.classroom_id = ? AND ci.is_visible = TRUE AND cs.is_visible = TRUE
                    """, Integer.class, classroomId);
            if (total == null || total <= 0) return map;
            jdbc.query("""
                    SELECT cic.student_id, COUNT(*) AS done_cnt
                    FROM public.course_item_completions cic
                    JOIN public.course_items ci ON ci.id = cic.item_id
                    JOIN public.course_sections cs ON cs.id = ci.section_id
                    WHERE ci.classroom_id = ? AND ci.is_visible = TRUE AND cs.is_visible = TRUE
                    GROUP BY cic.student_id
                    """, rs -> {
                int pct = Math.min(100, (int) Math.round(rs.getInt("done_cnt") * 100.0 / total));
                map.put(rs.getLong("student_id"), pct);
            }, classroomId);
        } catch (Exception e) {
            log.debug("Skip real classroom progress query: {}", e.getMessage());
        }
        return map;
    }

    private List<RecentActivityItem> fetchRealRecentActivities(Long teacherId) {
        List<RecentActivityItem> list = new ArrayList<>();
        if (jdbc == null) return list;
        try {
            jdbc.query("""
                    SELECT COALESCE(u.full_name, u.email, 'Học viên') AS student_name,
                           c.name AS classroom_name,
                           q.title AS exam_title,
                           a.percent::double precision AS score,
                           a.submitted_at
                    FROM public.course_quiz_attempts a
                    JOIN public.course_quizzes q ON q.id = a.quiz_id
                    JOIN public.classrooms c ON c.id = q.classroom_id
                    JOIN public.users u ON u.id = a.student_id
                    WHERE c.teacher_id = ?
                    ORDER BY a.submitted_at DESC
                    LIMIT 5
                    """, rs -> {
                Timestamp ts = rs.getTimestamp("submitted_at");
                list.add(RecentActivityItem.builder()
                        .studentName(rs.getString("student_name"))
                        .classroomName(rs.getString("classroom_name"))
                        .examTitle(rs.getString("exam_title"))
                        .score(rs.getDouble("score"))
                        .submittedAt(ts != null ? ts.toLocalDateTime() : LocalDateTime.now())
                        .build());
            }, teacherId);
        } catch (Exception e) {
            log.debug("Skip real recent activities query: {}", e.getMessage());
        }
        return list;
    }
}
