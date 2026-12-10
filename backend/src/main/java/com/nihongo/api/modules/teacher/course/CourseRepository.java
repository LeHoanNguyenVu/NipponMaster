package com.nihongo.api.modules.teacher.course;

import com.nihongo.api.modules.teacher.course.CourseDtos.*;
import lombok.RequiredArgsConstructor;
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
                   COALESCE(c.course_code, c.join_code) AS course_code,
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
            String status, String joinCode, int maxStudents, String defaultMeetUrl
    ) {
        return jdbc.queryForObject("""
                INSERT INTO public.classrooms
                    (name, description, level, teacher_id, join_code, max_students, is_active,
                     course_code, semester, cover_theme, enrollment_mode, status, default_meet_url, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, TRUE, ?, ?, ?, ?, ?, ?, NOW(), NOW())
                RETURNING id
                """,
                Long.class,
                name, description, jlptLevel, teacherId, joinCode, maxStudents,
                courseCode, semester, coverTheme, enrollmentMode, status, defaultMeetUrl
        );
    }

    public void updateCourse(
            Long classroomId, String name, String description, String courseCode,
            String semester, String jlptLevel, String coverTheme, String enrollmentMode,
            String status, int maxStudents, String defaultMeetUrl
    ) {
        jdbc.update("""
                UPDATE public.classrooms
                SET name = ?, description = ?, course_code = ?, semester = ?, level = ?,
                    cover_theme = ?, enrollment_mode = ?, status = ?, max_students = ?,
                    default_meet_url = ?, updated_at = NOW()
                WHERE id = ?
                """,
                name, description, courseCode, semester, jlptLevel,
                coverTheme, enrollmentMode, status, maxStudents, defaultMeetUrl, classroomId
        );
    }

    public void deleteCourse(Long classroomId) {
        jdbc.update("DELETE FROM public.classrooms WHERE id = ?", classroomId);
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
        String like = (q == null || q.isBlank()) ? "%" : "%" + q.trim().toLowerCase(Locale.ROOT) + "%";
        int safeLimit = Math.max(1, Math.min(limit, 30));

        return switch (normType) {
            case "READING" -> jdbc.query("""
                    SELECT v.id, v.title_ja, v.title_vi, v.jlpt_level
                    FROM public.reading_article_versions v
                    JOIN public.reading_articles a ON a.id = v.article_id
                    WHERE a.status = 'PUBLISHED'
                      AND (LOWER(v.title_ja) LIKE ? OR LOWER(COALESCE(v.title_vi, '')) LIKE ? OR LOWER(v.jlpt_level) LIKE ?)
                    ORDER BY v.id DESC
                    LIMIT ?
                    """, (rs, i) -> new SystemResourceOptionDto(
                    "READING",
                    rs.getLong("id"),
                    rs.getString("title_ja"),
                    rs.getString("title_vi"),
                    rs.getString("jlpt_level"),
                    "#/reading/" + rs.getLong("id")
            ), like, like, like, safeLimit);

            case "EXAM" -> jdbc.query("""
                    SELECT id, title, exam_type, jlpt_level, duration_minutes
                    FROM public.exams
                    WHERE LOWER(title) LIKE ? OR LOWER(jlpt_level) LIKE ?
                    ORDER BY id DESC
                    LIMIT ?
                    """, (rs, i) -> new SystemResourceOptionDto(
                    "EXAM",
                    rs.getLong("id"),
                    rs.getString("title"),
                    rs.getString("exam_type") + " • " + rs.getInt("duration_minutes") + " phút",
                    rs.getString("jlpt_level"),
                    "#/exams"
            ), like, like, safeLimit);

            case "GRAMMAR" -> jdbc.query("""
                    SELECT id, title_vi, title_ja, level_code, lesson_number
                    FROM public.grammar_lessons
                    WHERE is_active = TRUE
                      AND (LOWER(title_vi) LIKE ? OR LOWER(title_ja) LIKE ? OR LOWER(level_code) LIKE ?)
                    ORDER BY level_code ASC, sort_order ASC
                    LIMIT ?
                    """, (rs, i) -> new SystemResourceOptionDto(
                    "GRAMMAR",
                    rs.getLong("id"),
                    "Bài " + rs.getInt("lesson_number") + ": " + rs.getString("title_vi"),
                    rs.getString("title_ja"),
                    rs.getString("level_code"),
                    "#/grammar"
            ), like, like, like, safeLimit);

            case "KANJI" -> jdbc.query("""
                    SELECT id, character, han_viet, meaning, jlpt_level
                    FROM public.kanjis
                    WHERE LOWER(character) LIKE ? OR LOWER(COALESCE(han_viet, '')) LIKE ? OR LOWER(meaning) LIKE ?
                    ORDER BY id ASC
                    LIMIT ?
                    """, (rs, i) -> new SystemResourceOptionDto(
                    "KANJI",
                    rs.getLong("id"),
                    rs.getString("character") + (rs.getString("han_viet") != null ? " (" + rs.getString("han_viet") + ")" : ""),
                    rs.getString("meaning"),
                    rs.getString("jlpt_level"),
                    "#/kanji"
            ), like, like, like, safeLimit);

            default -> List.of();
        };
    }
}
