package com.nihongo.api.modules.teacher.course;

import com.nihongo.api.modules.teacher.course.CourseDtos.*;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.*;

@Repository
@RequiredArgsConstructor
public class CourseRepository {

    private final JdbcTemplate jdbc;

    @Value("${reading.retention.days:7}")
    private int readingRetentionDays = 7;

    public record CourseRow(
            Long id,
            String name,
            String description,
            String courseCode,
            String semester,
            String jlptLevel,
            String coverTheme,
            String enrollmentMode,
            String status,
            String joinCode,
            String defaultMeetUrl,
            Long teacherId,
            String teacherName,
            String teacherEmail,
            String teacherAvatarUrl,
            int studentCount,
            int maxStudents,
            boolean enrolled,
            boolean isStarred,
            int completedItems,
            int totalItems,
            long priceVnd,
            OffsetDateTime createdAt
    ) {
    }

    public record SectionRow(
            Long id,
            Long classroomId,
            String title,
            String summary,
            int sortOrder,
            boolean visible
    ) {
    }

    public record ItemRow(
            Long id,
            Long sectionId,
            Long classroomId,
            String itemType,
            String title,
            String content,
            String fileUrl,
            String fileName,
            String fileExt,
            Long fileSizeBytes,
            String externalUrl,
            Long linkedEntityId,
            String linkedEntityType,
            int sortOrder,
            boolean visible,
            boolean completed,
            OffsetDateTime createdAt
    ) {
    }

    private static OffsetDateTime toOffset(Timestamp ts) {
        return ts == null ? null : ts.toInstant().atOffset(ZoneOffset.UTC);
    }

    private static final String COURSE_SELECT_BASE = """
            SELECT c.id, c.name, c.description,
                   c.course_code AS course_code,
                   c.semester, c.level AS jlpt_level,
                   COALESCE(c.cover_theme, 'emerald') AS cover_theme,
                   COALESCE(c.enrollment_mode, 'PUBLIC') AS enrollment_mode,
                   COALESCE(c.status, 'PUBLISHED') AS status,
                   c.join_code, c.default_meet_url,
                   c.teacher_id,
                   COALESCE(t.full_name, 'Giảng viên') AS teacher_name,
                   t.email AS teacher_email,
                   t.avatar_url AS teacher_avatar_url,
                   COALESCE(sc.cnt, 0) AS student_count,
                   COALESCE(c.max_students, 50) AS max_students,
                   (my_cs.id IS NOT NULL) AS enrolled,
                   COALESCE(my_cs.is_starred, FALSE) AS is_starred,
                   COALESCE(comp.cnt, 0) AS completed_items,
                   COALESCE(tot.cnt, 0) AS total_items,
                   COALESCE(c.price_vnd, 0) AS price_vnd,
                   c.created_at
            FROM public.classrooms c
            LEFT JOIN public.users t ON t.id = c.teacher_id
            LEFT JOIN public.classroom_students my_cs
                   ON my_cs.classroom_id = c.id AND my_cs.student_id = ? AND COALESCE(my_cs.status, 'ACTIVE') = 'ACTIVE'
            LEFT JOIN (
                SELECT classroom_id, COUNT(*) AS cnt
                FROM public.classroom_students
                WHERE COALESCE(status, 'ACTIVE') = 'ACTIVE'
                GROUP BY classroom_id
            ) sc ON sc.classroom_id = c.id
            LEFT JOIN (
                SELECT ci.classroom_id, COUNT(*) AS cnt
                FROM public.course_items ci
                JOIN public.course_sections cs ON cs.id = ci.section_id
                WHERE ci.is_visible = TRUE AND cs.is_visible = TRUE
                GROUP BY ci.classroom_id
            ) tot ON tot.classroom_id = c.id
            LEFT JOIN (
                SELECT ci.classroom_id, COUNT(*) AS cnt
                FROM public.course_item_completions cic
                JOIN public.course_items ci ON ci.id = cic.item_id
                JOIN public.course_sections cs ON cs.id = ci.section_id
                WHERE cic.student_id = ? AND ci.is_visible = TRUE AND cs.is_visible = TRUE
                GROUP BY ci.classroom_id
            ) comp ON comp.classroom_id = c.id
            """;

    private static final RowMapper<CourseRow> COURSE_ROW_MAPPER = (rs, rowNum) -> new CourseRow(
            rs.getLong("id"),
            rs.getString("name"),
            rs.getString("description"),
            rs.getString("course_code"),
            rs.getString("semester"),
            rs.getString("jlpt_level"),
            rs.getString("cover_theme"),
            rs.getString("enrollment_mode"),
            rs.getString("status"),
            rs.getString("join_code"),
            rs.getString("default_meet_url"),
            rs.getLong("teacher_id"),
            rs.getString("teacher_name"),
            rs.getString("teacher_email"),
            rs.getString("teacher_avatar_url"),
            rs.getInt("student_count"),
            rs.getInt("max_students"),
            rs.getBoolean("enrolled"),
            rs.getBoolean("is_starred"),
            rs.getInt("completed_items"),
            rs.getInt("total_items"),
            rs.getLong("price_vnd"),
            toOffset(rs.getTimestamp("created_at"))
    );

    public List<CourseRow> findCatalog(Long viewerId, String q, String jlptLevel, int offset, int limit) {
        StringBuilder sql = new StringBuilder(COURSE_SELECT_BASE);
        List<Object> params = new ArrayList<>();
        params.add(viewerId);
        params.add(viewerId);

        sql.append(" WHERE COALESCE(c.is_active, TRUE) = TRUE AND COALESCE(c.status, 'PUBLISHED') = 'PUBLISHED' ");
        sql.append(" AND COALESCE(c.enrollment_mode, 'PUBLIC') <> 'CLOSED' ");

        if (jlptLevel != null && !jlptLevel.isBlank() && !"ALL".equalsIgnoreCase(jlptLevel)) {
            sql.append(" AND UPPER(c.level) = ? ");
            params.add(jlptLevel.trim().toUpperCase(Locale.ROOT));
        }
        if (q != null && !q.isBlank()) {
            String like = "%" + q.trim().toLowerCase(Locale.ROOT) + "%";
            sql.append(" AND (LOWER(c.name) LIKE ? OR LOWER(COALESCE(c.description, '')) LIKE ? OR LOWER(COALESCE(c.course_code, '')) LIKE ? OR LOWER(COALESCE(t.full_name, '')) LIKE ?) ");
            params.add(like);
            params.add(like);
            params.add(like);
            params.add(like);
        }
        sql.append(" ORDER BY c.created_at DESC, c.id DESC LIMIT ? OFFSET ? ");
        params.add(limit);
        params.add(offset);

        return jdbc.query(sql.toString(), COURSE_ROW_MAPPER, params.toArray());
    }

    public List<CourseRow> findMyCourses(Long viewerId, boolean asTeacher, String filter, String q, String sort) {
        StringBuilder sql = new StringBuilder(COURSE_SELECT_BASE);
        List<Object> params = new ArrayList<>();
        params.add(viewerId);
        params.add(viewerId);

        if (asTeacher) {
            sql.append(" WHERE c.teacher_id = ? ");
            params.add(viewerId);
        } else {
            sql.append(" WHERE my_cs.id IS NOT NULL AND COALESCE(c.is_active, TRUE) = TRUE ");
            if ("starred".equalsIgnoreCase(filter)) {
                sql.append(" AND COALESCE(my_cs.is_starred, FALSE) = TRUE ");
            }
        }

        if (q != null && !q.isBlank()) {
            String like = "%" + q.trim().toLowerCase(Locale.ROOT) + "%";
            sql.append(" AND (LOWER(c.name) LIKE ? OR LOWER(COALESCE(c.course_code, '')) LIKE ? OR LOWER(COALESCE(c.semester, '')) LIKE ? OR LOWER(COALESCE(t.full_name, '')) LIKE ?) ");
            params.add(like);
            params.add(like);
            params.add(like);
            params.add(like);
        }

        if ("name".equalsIgnoreCase(sort)) {
            sql.append(" ORDER BY LOWER(c.name) ASC, c.id DESC ");
        } else {
            sql.append(asTeacher ? " ORDER BY c.created_at DESC, c.id DESC " : " ORDER BY COALESCE(my_cs.is_starred, FALSE) DESC, my_cs.joined_at DESC ");
        }

        return jdbc.query(sql.toString(), COURSE_ROW_MAPPER, params.toArray());
    }

    public Optional<CourseRow> findCourseById(Long classroomId, Long viewerId) {
        List<CourseRow> list = jdbc.query(
                COURSE_SELECT_BASE + " WHERE c.id = ? ",
                COURSE_ROW_MAPPER,
                viewerId, viewerId, classroomId
        );
        return list.isEmpty() ? Optional.empty() : Optional.of(list.get(0));
    }

    public Optional<CourseRow> findCourseByJoinCode(String joinCode, Long viewerId) {
        List<CourseRow> list = jdbc.query(
                COURSE_SELECT_BASE + " WHERE UPPER(c.join_code) = UPPER(?) ",
                COURSE_ROW_MAPPER,
                viewerId, viewerId, joinCode.trim()
        );
        return list.isEmpty() ? Optional.empty() : Optional.of(list.get(0));
    }

    public boolean isActiveEnrolled(Long classroomId, Long studentId) {
        Integer count = jdbc.queryForObject(
                "SELECT COUNT(*) FROM public.classroom_students WHERE classroom_id = ? AND student_id = ? AND COALESCE(status, 'ACTIVE') = 'ACTIVE'",
                Integer.class, classroomId, studentId
        );
        return count != null && count > 0;
    }

    public boolean existsJoinCode(String joinCode) {
        Integer count = jdbc.queryForObject(
                "SELECT COUNT(*) FROM public.classrooms WHERE UPPER(join_code) = UPPER(?)",
                Integer.class, joinCode
        );
        return count != null && count > 0;
    }

    public Long insertCourse(
            Long teacherId, String name, String description, String courseCode,
            String semester, String jlptLevel, String coverTheme, String enrollmentMode,
            String status, String joinCode, int maxStudents, String defaultMeetUrl, long priceVnd
    ) {
        return jdbc.queryForObject("""
                INSERT INTO public.classrooms
                    (name, description, level, teacher_id, join_code, max_students, is_active,
                     course_code, semester, cover_theme, enrollment_mode, status, default_meet_url, price_vnd, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, TRUE, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())
                RETURNING id
                """,
                Long.class,
                name, description, jlptLevel, teacherId, joinCode, maxStudents,
                courseCode, semester, coverTheme, enrollmentMode, status, defaultMeetUrl, priceVnd
        );
    }

    public void updateCourse(
            Long classroomId, String name, String description, String courseCode,
            String semester, String jlptLevel, String coverTheme, String enrollmentMode,
            String status, int maxStudents, String defaultMeetUrl, long priceVnd
    ) {
        jdbc.update("""
                UPDATE public.classrooms
                SET name = ?, description = ?, course_code = ?, semester = ?, level = ?,
                    cover_theme = ?, enrollment_mode = ?, status = ?, max_students = ?,
                    default_meet_url = ?, price_vnd = ?, updated_at = NOW()
                WHERE id = ?
                """,
                name, description, courseCode, semester, jlptLevel,
                coverTheme, enrollmentMode, status, maxStudents, defaultMeetUrl, priceVnd, classroomId
        );
    }

    // --- Paid Course Payments (15% Platform Fee / 85% Teacher Net) ---

    public Optional<CoursePaymentDto> findPayment(Long classroomId, Long studentId) {
        List<CoursePaymentDto> list = jdbc.query("""
                SELECT p.id, p.classroom_id, c.name AS classroom_name,
                       p.student_id, COALESCE(u.full_name, 'Học viên') AS student_name, u.email AS student_email,
                       p.amount_vnd, p.platform_fee_rate, p.platform_fee_vnd, p.teacher_net_vnd,
                       p.payment_method, p.status, p.created_at
                FROM public.course_payments p
                JOIN public.classrooms c ON c.id = p.classroom_id
                LEFT JOIN public.users u ON u.id = p.student_id
                WHERE p.classroom_id = ? AND p.student_id = ?
                """, (rs, i) -> mapPayment(rs), classroomId, studentId);
        return list.isEmpty() ? Optional.empty() : Optional.of(list.get(0));
    }

    public Long insertCoursePayment(
            Long classroomId, Long teacherId, Long studentId,
            long amountVnd, double feeRatePercent, long platformFeeVnd, long teacherNetVnd, String paymentMethod
    ) {
        return jdbc.queryForObject("""
                INSERT INTO public.course_payments
                    (classroom_id, teacher_id, student_id, amount_vnd, platform_fee_rate,
                     platform_fee_vnd, teacher_net_vnd, payment_method, status, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'PAID', NOW())
                ON CONFLICT (classroom_id, student_id)
                DO UPDATE SET status = 'PAID'
                RETURNING id
                """, Long.class,
                classroomId, teacherId, studentId, amountVnd, feeRatePercent, platformFeeVnd, teacherNetVnd, paymentMethod);
    }

    public List<CourseRevenueBreakdownDto> findTeacherCourseRevenueBreakdown(Long teacherId) {
        return jdbc.query("""
                SELECT c.id AS classroom_id, c.name AS classroom_name, COALESCE(c.price_vnd, 0) AS price_vnd,
                       COUNT(p.id) AS paid_students,
                       COALESCE(SUM(p.amount_vnd), 0) AS gross_vnd,
                       COALESCE(SUM(p.platform_fee_vnd), 0) AS platform_fee_vnd,
                       COALESCE(SUM(p.teacher_net_vnd), 0) AS teacher_net_vnd
                FROM public.classrooms c
                LEFT JOIN public.course_payments p ON p.classroom_id = c.id AND p.status = 'PAID'
                WHERE c.teacher_id = ?
                GROUP BY c.id, c.name, c.price_vnd
                ORDER BY gross_vnd DESC, c.created_at DESC
                """, (rs, i) -> new CourseRevenueBreakdownDto(
                rs.getLong("classroom_id"),
                rs.getString("classroom_name"),
                rs.getLong("price_vnd"),
                rs.getInt("paid_students"),
                rs.getLong("gross_vnd"),
                rs.getLong("platform_fee_vnd"),
                rs.getLong("teacher_net_vnd")
        ), teacherId);
    }

    public List<CoursePaymentDto> findRecentTeacherPayments(Long teacherId) {
        return jdbc.query("""
                SELECT p.id, p.classroom_id, c.name AS classroom_name,
                       p.student_id, COALESCE(u.full_name, 'Học viên') AS student_name, u.email AS student_email,
                       p.amount_vnd, p.platform_fee_rate, p.platform_fee_vnd, p.teacher_net_vnd,
                       p.payment_method, p.status, p.created_at
                FROM public.course_payments p
                JOIN public.classrooms c ON c.id = p.classroom_id
                LEFT JOIN public.users u ON u.id = p.student_id
                WHERE p.teacher_id = ? AND p.status = 'PAID'
                ORDER BY p.created_at DESC, p.id DESC
                LIMIT 30
                """, (rs, i) -> mapPayment(rs), teacherId);
    }

    private static CoursePaymentDto mapPayment(java.sql.ResultSet rs) throws java.sql.SQLException {
        return new CoursePaymentDto(
                rs.getLong("id"),
                rs.getLong("classroom_id"),
                rs.getString("classroom_name"),
                rs.getLong("student_id"),
                rs.getString("student_name"),
                rs.getString("student_email"),
                rs.getLong("amount_vnd"),
                rs.getDouble("platform_fee_rate"),
                rs.getLong("platform_fee_vnd"),
                rs.getLong("teacher_net_vnd"),
                rs.getString("payment_method"),
                rs.getString("status"),
                toOffset(rs.getTimestamp("created_at"))
        );
    }

    public void deleteCourse(Long classroomId) {
        jdbc.update("DELETE FROM public.classrooms WHERE id = ?", classroomId);
    }

    public void lockClassroom(Long classroomId) {
        jdbc.query("SELECT id FROM public.classrooms WHERE id = ? FOR UPDATE", rs -> {}, classroomId);
    }

    public void upsertEnrollment(Long classroomId, Long studentId) {
        int updated = jdbc.update("""
                UPDATE public.classroom_students
                SET status = 'ACTIVE', joined_at = NOW(), updated_at = NOW()
                WHERE classroom_id = ? AND student_id = ?
                """, classroomId, studentId);
        if (updated == 0) {
            jdbc.update("""
                    INSERT INTO public.classroom_students
                        (classroom_id, student_id, joined_at, is_starred, status, created_at, updated_at)
                    VALUES (?, ?, NOW(), FALSE, 'ACTIVE', NOW(), NOW())
                    """, classroomId, studentId);
        }
    }

    public int removeEnrollment(Long classroomId, Long studentId) {
        return jdbc.update(
                "UPDATE public.classroom_students SET status = 'REMOVED', updated_at = NOW() WHERE classroom_id = ? AND student_id = ? AND COALESCE(status, 'ACTIVE') = 'ACTIVE'",
                classroomId, studentId
        );
    }

    public boolean toggleStar(Long classroomId, Long studentId) {
        Boolean next = jdbc.queryForObject("""
                UPDATE public.classroom_students
                SET is_starred = NOT COALESCE(is_starred, FALSE), updated_at = NOW()
                WHERE classroom_id = ? AND student_id = ? AND COALESCE(status, 'ACTIVE') = 'ACTIVE'
                RETURNING is_starred
                """, Boolean.class, classroomId, studentId);
        return Boolean.TRUE.equals(next);
    }

    // --- Sections ---

    public List<SectionRow> findSections(Long classroomId, boolean includeHidden) {
        String sql = includeHidden
                ? "SELECT id, classroom_id, title, summary, sort_order, is_visible FROM public.course_sections WHERE classroom_id = ? ORDER BY sort_order ASC, id ASC"
                : "SELECT id, classroom_id, title, summary, sort_order, is_visible FROM public.course_sections WHERE classroom_id = ? AND is_visible = TRUE ORDER BY sort_order ASC, id ASC";
        return jdbc.query(sql, (rs, i) -> new SectionRow(
                rs.getLong("id"),
                rs.getLong("classroom_id"),
                rs.getString("title"),
                rs.getString("summary"),
                rs.getInt("sort_order"),
                rs.getBoolean("is_visible")
        ), classroomId);
    }

    public Optional<SectionRow> findSectionById(Long sectionId) {
        List<SectionRow> rows = jdbc.query(
                "SELECT id, classroom_id, title, summary, sort_order, is_visible FROM public.course_sections WHERE id = ?",
                (rs, i) -> new SectionRow(
                        rs.getLong("id"), rs.getLong("classroom_id"), rs.getString("title"),
                        rs.getString("summary"), rs.getInt("sort_order"), rs.getBoolean("is_visible")
                ),
                sectionId
        );
        return rows.isEmpty() ? Optional.empty() : Optional.of(rows.get(0));
    }

    public Long insertSection(Long classroomId, String title, String summary, boolean visible) {
        Integer maxOrder = jdbc.queryForObject(
                "SELECT COALESCE(MAX(sort_order), -1) FROM public.course_sections WHERE classroom_id = ?",
                Integer.class, classroomId
        );
        int nextOrder = (maxOrder == null ? 0 : maxOrder + 1);
        return jdbc.queryForObject("""
                INSERT INTO public.course_sections (classroom_id, title, summary, sort_order, is_visible, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, NOW(), NOW())
                RETURNING id
                """, Long.class, classroomId, title, summary, nextOrder, visible);
    }

    public void updateSection(Long sectionId, String title, String summary, boolean visible) {
        jdbc.update(
                "UPDATE public.course_sections SET title = ?, summary = ?, is_visible = ?, updated_at = NOW() WHERE id = ?",
                title, summary, visible, sectionId
        );
    }

    public void deleteSection(Long sectionId) {
        jdbc.update("DELETE FROM public.course_sections WHERE id = ?", sectionId);
    }

    public void reorderSections(Long classroomId, List<Long> orderedIds) {
        for (int i = 0; i < orderedIds.size(); i++) {
            jdbc.update(
                    "UPDATE public.course_sections SET sort_order = ?, updated_at = NOW() WHERE id = ? AND classroom_id = ?",
                    i, orderedIds.get(i), classroomId
            );
        }
    }

    // --- Items ---

    public List<ItemRow> findItemsByClassroom(Long classroomId, Long viewerId, boolean includeHidden) {
        String sql = """
                SELECT ci.id, ci.section_id, ci.classroom_id, ci.item_type, ci.title, ci.content,
                       ci.file_url, ci.file_name, ci.file_ext, ci.file_size_bytes,
                       ci.external_url, ci.linked_entity_id, ci.linked_entity_type,
                       ci.sort_order, ci.is_visible,
                       (cic.id IS NOT NULL) AS completed,
                       ci.created_at
                FROM public.course_items ci
                LEFT JOIN public.course_item_completions cic
                       ON cic.item_id = ci.id AND cic.student_id = ?
                WHERE ci.classroom_id = ?
                """ + (includeHidden ? "" : " AND ci.is_visible = TRUE ") + " ORDER BY ci.sort_order ASC, ci.id ASC ";

        return jdbc.query(sql, (rs, i) -> new ItemRow(
                rs.getLong("id"),
                rs.getLong("section_id"),
                rs.getLong("classroom_id"),
                rs.getString("item_type"),
                rs.getString("title"),
                rs.getString("content"),
                rs.getString("file_url"),
                rs.getString("file_name"),
                rs.getString("file_ext"),
                rs.getObject("file_size_bytes") == null ? null : rs.getLong("file_size_bytes"),
                rs.getString("external_url"),
                rs.getObject("linked_entity_id") == null ? null : rs.getLong("linked_entity_id"),
                rs.getString("linked_entity_type"),
                rs.getInt("sort_order"),
                rs.getBoolean("is_visible"),
                rs.getBoolean("completed"),
                toOffset(rs.getTimestamp("created_at"))
        ), viewerId, classroomId);
    }

    public Optional<ItemRow> findItemById(Long itemId, Long viewerId) {
        List<ItemRow> rows = jdbc.query("""
                SELECT ci.id, ci.section_id, ci.classroom_id, ci.item_type, ci.title, ci.content,
                       ci.file_url, ci.file_name, ci.file_ext, ci.file_size_bytes,
                       ci.external_url, ci.linked_entity_id, ci.linked_entity_type,
                       ci.sort_order, ci.is_visible,
                       (cic.id IS NOT NULL) AS completed,
                       ci.created_at
                FROM public.course_items ci
                LEFT JOIN public.course_item_completions cic
                       ON cic.item_id = ci.id AND cic.student_id = ?
                WHERE ci.id = ?
                """, (rs, i) -> new ItemRow(
                rs.getLong("id"), rs.getLong("section_id"), rs.getLong("classroom_id"),
                rs.getString("item_type"), rs.getString("title"), rs.getString("content"),
                rs.getString("file_url"), rs.getString("file_name"), rs.getString("file_ext"),
                rs.getObject("file_size_bytes") == null ? null : rs.getLong("file_size_bytes"),
                rs.getString("external_url"),
                rs.getObject("linked_entity_id") == null ? null : rs.getLong("linked_entity_id"),
                rs.getString("linked_entity_type"),
                rs.getInt("sort_order"), rs.getBoolean("is_visible"), rs.getBoolean("completed"),
                toOffset(rs.getTimestamp("created_at"))
        ), viewerId, itemId);
        return rows.isEmpty() ? Optional.empty() : Optional.of(rows.get(0));
    }

    public Long insertItem(
            Long sectionId, Long classroomId, String itemType, String title, String content,
            String fileUrl, String fileName, String fileExt, Long fileSizeBytes,
            String externalUrl, Long linkedEntityId, String linkedEntityType, boolean visible
    ) {
        Integer maxOrder = jdbc.queryForObject(
                "SELECT COALESCE(MAX(sort_order), -1) FROM public.course_items WHERE section_id = ?",
                Integer.class, sectionId
        );
        int nextOrder = (maxOrder == null ? 0 : maxOrder + 1);
        return jdbc.queryForObject("""
                INSERT INTO public.course_items
                    (section_id, classroom_id, item_type, title, content,
                     file_url, file_name, file_ext, file_size_bytes,
                     external_url, linked_entity_id, linked_entity_type,
                     sort_order, is_visible, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())
                RETURNING id
                """,
                Long.class,
                sectionId, classroomId, itemType, title, content,
                fileUrl, fileName, fileExt, fileSizeBytes,
                externalUrl, linkedEntityId, linkedEntityType,
                nextOrder, visible
        );
    }

    public void updateItem(
            Long itemId, String itemType, String title, String content,
            String fileUrl, String fileName, String fileExt, Long fileSizeBytes,
            String externalUrl, Long linkedEntityId, String linkedEntityType, boolean visible
    ) {
        jdbc.update("""
                UPDATE public.course_items
                SET item_type = ?, title = ?, content = ?,
                    file_url = ?, file_name = ?, file_ext = ?, file_size_bytes = ?,
                    external_url = ?, linked_entity_id = ?, linked_entity_type = ?,
                    is_visible = ?, updated_at = NOW()
                WHERE id = ?
                """,
                itemType, title, content,
                fileUrl, fileName, fileExt, fileSizeBytes,
                externalUrl, linkedEntityId, linkedEntityType,
                visible, itemId
        );
    }

    public void deleteItem(Long itemId) {
        jdbc.update("DELETE FROM public.course_items WHERE id = ?", itemId);
    }

    public void reorderItems(Long sectionId, List<Long> orderedIds) {
        for (int i = 0; i < orderedIds.size(); i++) {
            jdbc.update(
                    "UPDATE public.course_items SET sort_order = ?, updated_at = NOW() WHERE id = ? AND section_id = ?",
                    i, orderedIds.get(i), sectionId
            );
        }
    }

    public void setItemCompletion(Long itemId, Long studentId, boolean completed) {
        if (completed) {
            jdbc.update("""
                    INSERT INTO public.course_item_completions (item_id, student_id, completed_at)
                    VALUES (?, ?, NOW())
                    ON CONFLICT (item_id, student_id) DO NOTHING
                    """, itemId, studentId);
        } else {
            jdbc.update(
                    "DELETE FROM public.course_item_completions WHERE item_id = ? AND student_id = ?",
                    itemId, studentId
            );
        }
    }

    // --- Participants ---

    public List<CourseParticipantDto> findParticipants(Long classroomId) {
        Integer totalVisible = jdbc.queryForObject("""
                SELECT COUNT(*)
                FROM public.course_items ci
                JOIN public.course_sections cs ON cs.id = ci.section_id
                WHERE ci.classroom_id = ? AND ci.is_visible = TRUE AND cs.is_visible = TRUE
                """, Integer.class, classroomId);
        int total = totalVisible == null ? 0 : totalVisible;

        return jdbc.query("""
                SELECT cs.id AS enrollment_id, u.id AS student_id, u.full_name, u.email,
                       u.avatar_url, u.jlpt_level, cs.joined_at,
                       COALESCE(comp.cnt, 0) AS completed_items
                FROM public.classroom_students cs
                JOIN public.users u ON u.id = cs.student_id
                LEFT JOIN (
                    SELECT cic.student_id, COUNT(*) AS cnt
                    FROM public.course_item_completions cic
                    JOIN public.course_items ci ON ci.id = cic.item_id
                    JOIN public.course_sections sec ON sec.id = ci.section_id
                    WHERE ci.classroom_id = ? AND ci.is_visible = TRUE AND sec.is_visible = TRUE
                    GROUP BY cic.student_id
                ) comp ON comp.student_id = u.id
                WHERE cs.classroom_id = ? AND COALESCE(cs.status, 'ACTIVE') = 'ACTIVE'
                ORDER BY cs.joined_at DESC
                """, (rs, i) -> {
            int done = rs.getInt("completed_items");
            int pct = total > 0 ? (int) Math.round((done * 100.0) / total) : 0;
            return new CourseParticipantDto(
                    rs.getLong("enrollment_id"),
                    rs.getLong("student_id"),
                    rs.getString("full_name"),
                    rs.getString("email"),
                    rs.getString("avatar_url"),
                    rs.getString("jlpt_level"),
                    done,
                    total,
                    pct,
                    toOffset(rs.getTimestamp("joined_at"))
            );
        }, classroomId, classroomId);
    }

    public Optional<Long> findUserIdByEmail(String email) {
        List<Long> ids = jdbc.query(
                "SELECT id FROM public.users WHERE LOWER(email) = LOWER(?)",
                (rs, i) -> rs.getLong("id"),
                email.trim()
        );
        return ids.isEmpty() ? Optional.empty() : Optional.of(ids.get(0));
    }

    // --- System Resources Picker (Nhúng nhanh học liệu NipponMaster có sẵn) ---

    public List<SystemResourceOptionDto> searchSystemResources(String type, String q, int limit) {
        String normType = type == null ? "READING" : type.trim().toUpperCase(Locale.ROOT);
        List<String> tokens = tokenizeQuery(q);
        int safeLimit = Math.max(1, Math.min(limit, 30));

        return switch (normType) {
            case "READING" -> searchActiveReadingResources(tokens, safeLimit);
            case "EXAM" -> searchExamResources(tokens, safeLimit);
            case "GRAMMAR" -> searchGrammarResources(tokens, safeLimit);
            case "KANJI" -> searchKanjiResources(tokens, safeLimit);
            default -> List.of();
        };
    }

    private List<SystemResourceOptionDto> searchActiveReadingResources(List<String> tokens, int limit) {
        // Chỉ hiển thị các bài đọc PUBLISHED còn trong thời hạn đọc (khớp reading.retention.days với ReadingArticleRepository)
        StringBuilder sql = new StringBuilder("""
                SELECT v.id, v.title_ja, v.title_vi, v.jlpt_level
                FROM public.reading_article_versions v
                JOIN public.reading_articles a ON a.id = v.article_id
                WHERE a.status = 'PUBLISHED'
                  AND COALESCE(a.published_at, a.created_at) >= NOW() - make_interval(days => ?)
                """);
        List<Object> params = new ArrayList<>();
        params.add(Math.max(1, readingRetentionDays));
        for (String tok : tokens) {
            sql.append(" AND LOWER(CONCAT_WS(' ', 'luyện đọc báo reading', v.jlpt_level, COALESCE(v.title_ja, ''), COALESCE(v.title_vi, ''))) LIKE ? ");
            params.add("%" + tok + "%");
        }
        sql.append(" ORDER BY COALESCE(a.published_at, a.created_at) DESC, v.id DESC LIMIT ? ");
        params.add(limit);

        return jdbc.query(sql.toString(), (rs, i) -> new SystemResourceOptionDto(
                "READING",
                rs.getLong("id"),
                rs.getString("title_ja"),
                rs.getString("title_vi"),
                rs.getString("jlpt_level"),
                "#/reading/" + rs.getLong("id")
        ), params.toArray());
    }

    private List<SystemResourceOptionDto> searchExamResources(List<String> tokens, int limit) {
        // Kết hợp đề JLPT chính thức (jlpt_exam_papers) và đề do giảng viên tự soạn (exams)
        StringBuilder sqlPapers = new StringBuilder("""
                SELECT id, title, level_code, session_vi, total_minutes, question_count, exam_year
                FROM public.jlpt_exam_papers
                WHERE 1=1
                """);
        List<Object> paperParams = new ArrayList<>();
        for (String tok : tokens) {
            sqlPapers.append(" AND LOWER(CONCAT_WS(' ', 'đề thi jlpt exam', level_code, COALESCE(title, ''), COALESCE(session_vi, ''), CAST(exam_year AS TEXT))) LIKE ? ");
            paperParams.add("%" + tok + "%");
        }
        sqlPapers.append("""
                ORDER BY CASE level_code WHEN 'N5' THEN 1 WHEN 'N4' THEN 2 WHEN 'N3' THEN 3 WHEN 'N2' THEN 4 WHEN 'N1' THEN 5 ELSE 6 END,
                         exam_year DESC, id ASC
                LIMIT ?
                """);
        paperParams.add(limit);

        List<SystemResourceOptionDto> results = new ArrayList<>(jdbc.query(sqlPapers.toString(), (rs, i) -> {
            String paperId = rs.getString("id");
            long stableId = Math.abs((long) paperId.hashCode());
            return new SystemResourceOptionDto(
                    "EXAM",
                    stableId == 0L ? (long) (i + 1) : stableId,
                    rs.getString("title"),
                    rs.getInt("question_count") + " câu • " + rs.getInt("total_minutes") + " phút",
                    rs.getString("level_code"),
                    "#/exams"
            );
        }, paperParams.toArray()));

        if (results.size() < limit) {
            StringBuilder sqlCustom = new StringBuilder("""
                    SELECT id, title, exam_type, jlpt_level, duration_minutes
                    FROM public.exams
                    WHERE COALESCE(is_published, TRUE) = TRUE
                    """);
            List<Object> customParams = new ArrayList<>();
            for (String tok : tokens) {
                sqlCustom.append(" AND LOWER(CONCAT_WS(' ', 'đề thi jlpt exam', COALESCE(jlpt_level, ''), COALESCE(title, ''), COALESCE(exam_type, ''))) LIKE ? ");
                customParams.add("%" + tok + "%");
            }
            sqlCustom.append(" ORDER BY id DESC LIMIT ? ");
            customParams.add(limit - results.size());

            results.addAll(jdbc.query(sqlCustom.toString(), (rs, i) -> new SystemResourceOptionDto(
                    "EXAM",
                    rs.getLong("id"),
                    rs.getString("title"),
                    rs.getString("exam_type") + " • " + rs.getInt("duration_minutes") + " phút",
                    rs.getString("jlpt_level"),
                    "#/exams"
            ), customParams.toArray()));
        }
        return results;
    }

    private List<SystemResourceOptionDto> searchGrammarResources(List<String> tokens, int limit) {
        StringBuilder sql = new StringBuilder("""
                SELECT gl.id, gl.title_vi, gl.title_ja, gl.level_code, gl.lesson_number
                FROM public.grammar_lessons gl
                WHERE COALESCE(gl.is_active, TRUE) = TRUE
                """);
        List<Object> params = new ArrayList<>();
        for (String tok : tokens) {
            sql.append("""
                     AND (
                        LOWER(CONCAT_WS(' ', 'ngữ pháp grammar', 'bài ' || gl.lesson_number, gl.level_code, COALESCE(gl.title_vi, ''), COALESCE(gl.title_ja, ''))) LIKE ?
                        OR EXISTS (
                            SELECT 1 FROM public.grammar_timestamps gt
                            WHERE gt.lesson_id = gl.id
                              AND LOWER(CONCAT_WS(' ', COALESCE(gt.pattern, ''), COALESCE(gt.title, ''), COALESCE(gt.summary, ''))) LIKE ?
                        )
                     )
                    """);
            String pat = "%" + tok + "%";
            params.add(pat);
            params.add(pat);
        }
        sql.append("""
                ORDER BY CASE gl.level_code WHEN 'N5' THEN 1 WHEN 'N4' THEN 2 WHEN 'N3' THEN 3 WHEN 'N2' THEN 4 WHEN 'N1' THEN 5 ELSE 6 END,
                         gl.sort_order ASC, gl.id ASC
                LIMIT ?
                """);
        params.add(limit);

        return jdbc.query(sql.toString(), (rs, i) -> {
            String titleVi = rs.getString("title_vi");
            String title = (titleVi != null && titleVi.toLowerCase(Locale.ROOT).startsWith("bài "))
                    ? titleVi
                    : "Bài " + rs.getInt("lesson_number") + ": " + (titleVi != null ? titleVi : "");
            return new SystemResourceOptionDto(
                    "GRAMMAR",
                    rs.getLong("id"),
                    title,
                    rs.getString("title_ja"),
                    rs.getString("level_code"),
                    "#/grammar"
            );
        }, params.toArray());
    }

    private List<SystemResourceOptionDto> searchKanjiResources(List<String> tokens, int limit) {
        // Ưu tiên tìm theo Chương Kanji (kanji_chapters) rồi bổ sung từng chữ Kanji (kanjis)
        StringBuilder sqlChapters = new StringBuilder("""
                SELECT id, chapter_number, jlpt_level, title_vi, title_ja, kanji_count
                FROM public.kanji_chapters
                WHERE 1=1
                """);
        List<Object> chapParams = new ArrayList<>();
        for (String tok : tokens) {
            sqlChapters.append(" AND LOWER(CONCAT_WS(' ', 'kanji hán tự chương ' || chapter_number, jlpt_level, COALESCE(title_vi, ''), COALESCE(title_ja, ''))) LIKE ? ");
            chapParams.add("%" + tok + "%");
        }
        sqlChapters.append("""
                ORDER BY CASE jlpt_level WHEN 'N5' THEN 1 WHEN 'N4' THEN 2 WHEN 'N3' THEN 3 WHEN 'N2' THEN 4 WHEN 'N1' THEN 5 ELSE 6 END,
                         display_order ASC, id ASC
                LIMIT ?
                """);
        chapParams.add(limit);

        List<SystemResourceOptionDto> results = new ArrayList<>(jdbc.query(sqlChapters.toString(), (rs, i) -> new SystemResourceOptionDto(
                "KANJI",
                rs.getLong("id"),
                "Chương " + rs.getInt("chapter_number") + ": " + rs.getString("title_vi"),
                rs.getInt("kanji_count") + " chữ Hán" + (rs.getString("title_ja") != null ? " • " + rs.getString("title_ja") : ""),
                rs.getString("jlpt_level"),
                "#/kanji"
        ), chapParams.toArray()));

        if (results.size() < limit) {
            StringBuilder sqlKanjis = new StringBuilder("""
                    SELECT id, character, han_viet, meaning, jlpt_level
                    FROM public.kanjis
                    WHERE 1=1
                    """);
            List<Object> kanjiParams = new ArrayList<>();
            for (String tok : tokens) {
                sqlKanjis.append(" AND LOWER(CONCAT_WS(' ', 'kanji hán tự', COALESCE(jlpt_level, ''), character, COALESCE(han_viet, ''), COALESCE(meaning, ''))) LIKE ? ");
                kanjiParams.add("%" + tok + "%");
            }
            sqlKanjis.append(" ORDER BY id ASC LIMIT ? ");
            kanjiParams.add(limit - results.size());

            results.addAll(jdbc.query(sqlKanjis.toString(), (rs, i) -> new SystemResourceOptionDto(
                    "KANJI",
                    100_000L + rs.getLong("id"),
                    rs.getString("character") + (rs.getString("han_viet") != null ? " (" + rs.getString("han_viet") + ")" : ""),
                    rs.getString("meaning"),
                    rs.getString("jlpt_level"),
                    "#/kanji"
            ), kanjiParams.toArray()));
        }
        return results;
    }

    private static List<String> tokenizeQuery(String q) {
        if (q == null || q.isBlank()) {
            return List.of();
        }
        return Arrays.stream(q.trim().toLowerCase(Locale.ROOT).split("\\s+"))
                .filter(s -> !s.isBlank())
                .limit(6)
                .toList();
    }
}
