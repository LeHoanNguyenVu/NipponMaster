package com.nihongo.api.modules.teacher.course;

import com.nihongo.api.common.exception.BusinessException;
import com.nihongo.api.common.exception.ResourceNotFoundException;
import com.nihongo.api.modules.social.common.SocialRateLimiter;
import com.nihongo.api.modules.teacher.common.CourseNotificationHelper;
import com.nihongo.api.modules.teacher.common.CourseSecurityLimits;
import com.nihongo.api.modules.teacher.course.CourseDtos.*;
import com.nihongo.api.modules.teacher.course.CourseRepository.CourseRow;
import com.nihongo.api.modules.teacher.course.CourseRepository.ItemRow;
import com.nihongo.api.modules.teacher.course.CourseRepository.SectionRow;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.security.SecureRandom;
import java.util.*;

@Service
@RequiredArgsConstructor
public class CourseService {

    private static final Set<String> VALID_LEVELS = Set.of("STARTER", "N5", "N4", "N3", "N2", "N1");
    private static final Set<String> VALID_THEMES = Set.of("emerald", "crimson", "indigo", "amber", "teal", "violet", "slate");
    private static final Set<String> VALID_ENROLLMENT_MODES = Set.of("PUBLIC", "CODE_ONLY", "CLOSED");
    private static final Set<String> VALID_STATUSES = Set.of("DRAFT", "PUBLISHED", "ARCHIVED");
    private static final Set<String> VALID_ITEM_TYPES = Set.of(
            "ANNOUNCEMENT", "FILE", "LINK", "QUIZ", "ASSIGNMENT", "MEET_LINK", "SYSTEM_RESOURCE"
    );
    private static final SecureRandom RANDOM = new SecureRandom();

    private final CourseRepository courseRepository;
    private final CourseMaterialService materialService;
    private final CourseNotificationHelper notificationHelper;
    private final SocialRateLimiter rateLimiter;

    @Value("${supabase.url:https://bxqwarbeocbsfjieqbsq.supabase.co}")
    private String supabaseUrl = "https://bxqwarbeocbsfjieqbsq.supabase.co";

    // --- Catalog & Student Enrollment ---

    @Transactional(readOnly = true)
    public List<CourseCardDto> listCatalog(Long viewerId, boolean isAdmin, String q, String jlptLevel, int page, int size) {
        int safePage = Math.max(0, page);
        int safeSize = Math.max(1, Math.min(size, 50));
        return courseRepository.findCatalog(viewerId, q, jlptLevel, safePage * safeSize, safeSize)
                .stream()
                .map(row -> toCardDto(row, viewerId, isAdmin))
                .toList();
    }

    @Transactional(readOnly = true)
    public List<CourseCardDto> listMyCourses(Long viewerId, boolean isTeacher, boolean isAdmin, String filter, String q, String sort) {
        return courseRepository.findMyCourses(viewerId, isTeacher, filter, q, sort)
                .stream()
                .map(row -> toCardDto(row, viewerId, isAdmin))
                .toList();
    }

    @Transactional
    public CourseCardDto enrollPublic(Long classroomId, Long studentId, boolean isAdmin) {
        courseRepository.lockClassroom(classroomId);
        CourseRow course = courseRepository.findCourseById(classroomId, studentId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy khóa học"));

        if (course.teacherId().equals(studentId)) {
            throw new BusinessException("Bạn đang là giảng viên phụ trách khóa học này");
        }
        if (!"PUBLISHED".equalsIgnoreCase(course.status())) {
            throw new BusinessException("Khóa học chưa mở đăng ký");
        }
        if (!"PUBLIC".equalsIgnoreCase(course.enrollmentMode())) {
            throw new BusinessException("Khóa học này yêu cầu mã lớp để tham gia");
        }
        if (course.priceVnd() > 0 && !course.enrolled()) {
            throw new BusinessException("Khóa học có học phí (" + course.priceVnd() + "đ). Vui lòng thanh toán để đăng ký.");
        }
        if (!course.enrolled() && course.studentCount() >= course.maxStudents()) {
            throw new BusinessException("Khóa học đã đạt sĩ số tối đa (" + course.maxStudents() + " học viên)");
        }
        courseRepository.upsertEnrollment(classroomId, studentId);
        CourseRow updated = courseRepository.findCourseById(classroomId, studentId).orElse(course);
        return toCardDto(updated, studentId, isAdmin);
    }

    @Transactional
    public CheckoutCourseResponse checkoutAndEnroll(
            Long classroomId,
            Long studentId,
            boolean isAdmin,
            CheckoutCourseRequest req
    ) {
        courseRepository.lockClassroom(classroomId);
        CourseRow course = courseRepository.findCourseById(classroomId, studentId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy khóa học"));

        if (course.teacherId().equals(studentId)) {
            throw new BusinessException("Bạn đang là giảng viên phụ trách khóa học này");
        }
        if (!"PUBLISHED".equalsIgnoreCase(course.status()) || "CLOSED".equalsIgnoreCase(course.enrollmentMode())) {
            throw new BusinessException("Khóa học hiện đã đóng đăng ký");
        }
        if ("CODE_ONLY".equalsIgnoreCase(course.enrollmentMode())) {
            String supplied = req != null ? req.joinCode() : null;
            if (supplied == null || !supplied.trim().equalsIgnoreCase(course.joinCode())) {
                throw new BusinessException("Mã tham gia lớp học không chính xác");
            }
        }
        if (course.enrolled()) {
            CoursePaymentDto existingPay = courseRepository.findPayment(classroomId, studentId).orElse(null);
            return new CheckoutCourseResponse("ALREADY_ENROLLED", "Bạn đã đăng ký khóa học này trước đó.", toCardDto(course, studentId, isAdmin), existingPay);
        }
        if (course.studentCount() >= course.maxStudents()) {
            throw new BusinessException("Khóa học đã đạt sĩ số tối đa (" + course.maxStudents() + " học viên)");
        }

        // Tính học phí & chiết khấu 15% cho hệ thống / 85% cho Giảng viên hoàn toàn ở server-side
        long amountVnd = Math.max(0L, course.priceVnd());
        long platformFeeVnd = Math.round(amountVnd * CourseSecurityLimits.PLATFORM_FEE_RATE);
        long teacherNetVnd = amountVnd - platformFeeVnd;
        String method = (req != null && req.paymentMethod() != null && !req.paymentMethod().isBlank())
                ? trimNullable(req.paymentMethod().toUpperCase(Locale.ROOT), 30)
                : "MOCK";

        CoursePaymentDto paymentDto = null;
        if (amountVnd > 0) {
            courseRepository.insertCoursePayment(
                    classroomId, course.teacherId(), studentId,
                    amountVnd, 15.0, platformFeeVnd, teacherNetVnd, method
            );
            paymentDto = courseRepository.findPayment(classroomId, studentId).orElse(null);
        }

        courseRepository.upsertEnrollment(classroomId, studentId);
        CourseRow updated = courseRepository.findCourseById(classroomId, studentId).orElse(course);

        if (amountVnd > 0) {
            notificationHelper.notifyStudent(
                    course.teacherId(),
                    studentId,
                    CourseNotificationHelper.TYPE_NEW_ENROLLMENT,
                    "COURSE",
                    classroomId,
                    "[" + course.name() + "] Học viên mới đăng ký có phí (+ thực nhận " + String.format("%,d", teacherNetVnd) + "đ sau 15% phí hệ thống)"
            );
        }

        String msg = amountVnd > 0
                ? "Thanh toán học phí thành công! Bạn đã được mở quyền truy cập khóa học."
                : "Đăng ký khóa học thành công!";
        return new CheckoutCourseResponse("MOCK", msg, toCardDto(updated, studentId, isAdmin), paymentDto);
    }

    @Transactional(readOnly = true)
    public TeacherRevenueSummaryDto getTeacherRevenue(Long teacherId) {
        List<CourseRevenueBreakdownDto> breakdown = courseRepository.findTeacherCourseRevenueBreakdown(teacherId);
        List<CoursePaymentDto> recent = courseRepository.findRecentTeacherPayments(teacherId);
        long gross = 0L;
        long fee = 0L;
        long net = 0L;
        int totalPaid = 0;
        for (CourseRevenueBreakdownDto c : breakdown) {
            gross += c.grossVnd();
            fee += c.platformFeeVnd();
            net += c.teacherNetVnd();
            totalPaid += c.paidStudents();
        }
        return new TeacherRevenueSummaryDto(gross, fee, net, 15.0, totalPaid, breakdown, recent);
    }

    @Transactional
    public CourseCardDto enrollByCode(String rawJoinCode, Long studentId, boolean isAdmin) {
        if (rawJoinCode == null || rawJoinCode.isBlank()) {
            throw new BusinessException("Vui lòng nhập mã lớp học");
        }
        rateLimiter.checkLimit(
                "course_join_code",
                studentId,
                10,
                600L,
                "Bạn đã thử nhập mã lớp quá nhiều lần. Vui lòng thử lại sau 10 phút."
        );
        CourseRow found = courseRepository.findCourseByJoinCode(rawJoinCode, studentId)
                .orElseThrow(() -> new ResourceNotFoundException("Mã lớp không tồn tại hoặc không chính xác"));
        courseRepository.lockClassroom(found.id());
        CourseRow course = courseRepository.findCourseById(found.id(), studentId).orElse(found);

        if (course.teacherId().equals(studentId)) {
            throw new BusinessException("Bạn đang là giảng viên phụ trách khóa học này");
        }
        if (!"PUBLISHED".equalsIgnoreCase(course.status()) || "CLOSED".equalsIgnoreCase(course.enrollmentMode())) {
            throw new BusinessException("Khóa học hiện đã đóng đăng ký");
        }
        if (course.priceVnd() > 0 && !course.enrolled()) {
            throw new BusinessException("Khóa học có học phí (" + course.priceVnd() + "đ). Vui lòng xác nhận thanh toán để tham gia lớp.");
        }
        if (!course.enrolled() && course.studentCount() >= course.maxStudents()) {
            throw new BusinessException("Khóa học đã đủ sĩ số tối đa");
        }
        courseRepository.upsertEnrollment(course.id(), studentId);
        CourseRow updated = courseRepository.findCourseById(course.id(), studentId).orElse(course);
        return toCardDto(updated, studentId, isAdmin);
    }

    @Transactional
    public void unenroll(Long classroomId, Long studentId) {
        int removed = courseRepository.removeEnrollment(classroomId, studentId);
        if (removed == 0) {
            throw new BusinessException("Bạn chưa đăng ký khóa học này");
        }
    }

    @Transactional
    public boolean toggleStar(Long classroomId, Long studentId) {
        if (!courseRepository.isActiveEnrolled(classroomId, studentId)) {
            throw new AccessDeniedException("Bạn cần tham gia khóa học trước khi gắn sao");
        }
        return courseRepository.toggleStar(classroomId, studentId);
    }

    // --- Course Detail & Mark As Done ---

    @Transactional(readOnly = true)
    public CourseDetailDto getCourseDetail(Long classroomId, Long viewerId, boolean isAdmin, boolean previewAsStudent) {
        CourseRow course = courseRepository.findCourseById(classroomId, viewerId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy khóa học"));

        boolean isOwner = course.teacherId().equals(viewerId);
        boolean canManage = isOwner || isAdmin;
        if (!canManage && !course.enrolled()) {
            throw new AccessDeniedException("Bạn chưa đăng ký khóa học này");
        }

        boolean includeHidden = canManage && !previewAsStudent;
        List<SectionRow> sections = courseRepository.findSections(classroomId, includeHidden);
        List<ItemRow> items = courseRepository.findItemsByClassroom(classroomId, viewerId, includeHidden);

        Map<Long, List<CourseItemDto>> itemsBySection = new LinkedHashMap<>();
        for (ItemRow item : items) {
            itemsBySection.computeIfAbsent(item.sectionId(), k -> new ArrayList<>()).add(toItemDto(item));
        }

        List<CourseSectionDto> sectionDtos = sections.stream()
                .map(s -> new CourseSectionDto(
                        s.id(), s.classroomId(), s.title(), s.summary(), s.sortOrder(), s.visible(),
                        itemsBySection.getOrDefault(s.id(), List.of())
                ))
                .toList();

        List<CourseParticipantDto> participants = (canManage && !previewAsStudent)
                ? courseRepository.findParticipants(classroomId)
                : List.of();

        return new CourseDetailDto(toCardDto(course, viewerId, isAdmin), sectionDtos, participants);
    }

    @Transactional
    public void setItemCompletion(Long itemId, Long studentId, boolean isAdmin, boolean completed) {
        ItemRow item = courseRepository.findItemById(itemId, studentId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy học liệu"));
        CourseRow course = courseRepository.findCourseById(item.classroomId(), studentId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy khóa học"));

        boolean allowed = isAdmin || course.teacherId().equals(studentId) || course.enrolled();
        if (!allowed) {
            throw new AccessDeniedException("Bạn chưa đăng ký khóa học này");
        }
        if (!item.visible() && !isAdmin && !course.teacherId().equals(studentId)) {
            throw new AccessDeniedException("Học liệu hiện đang bị ẩn");
        }
        if (!isAdmin && !course.teacherId().equals(studentId)) {
            SectionRow section = courseRepository.findSectionById(item.sectionId()).orElse(null);
            if (section == null || !section.visible()) {
                throw new AccessDeniedException("Chương học hiện đang bị ẩn");
            }
        }
        courseRepository.setItemCompletion(itemId, studentId, completed);
    }

    // --- Teacher Course Management ---

    @Transactional
    public CourseCardDto createCourse(Long teacherId, boolean isAdmin, UpsertCourseRequest req) {
        String name = requireText(req.name(), "Tên khóa học", CourseSecurityLimits.MAX_COURSE_NAME_LEN);
        String desc = trimNullable(req.description(), 500);
        String level = normalizeEnum(req.jlptLevel(), VALID_LEVELS, "N5");
        String theme = normalizeEnum(req.coverTheme(), VALID_THEMES, "emerald");
        String mode = normalizeEnum(req.enrollmentMode(), VALID_ENROLLMENT_MODES, "PUBLIC");
        String status = normalizeEnum(req.status(), VALID_STATUSES, "PUBLISHED");
        int maxStudents = req.maxStudents() == null ? 50 : Math.max(1, Math.min(req.maxStudents(), 500));
        String semester = trimNullable(req.semester(), 40);
        String meetUrl = CourseSecurityLimits.validateExternalOrMeetUrl(req.defaultMeetUrl(), "Link phòng học mặc định");
        long priceVnd = normalizePriceVnd(req.priceVnd(), 0L);

        String joinCode = generateUniqueJoinCode(level);
        // Không fallback courseCode = joinCode để tránh lộ mã tham gia bí mật của lớp CODE_ONLY trên danh mục công khai
        String courseCode = (req.courseCode() != null && !req.courseCode().isBlank())
                ? trimNullable(req.courseCode(), 40)
                : null;

        Long id = courseRepository.insertCourse(
                teacherId, name, desc, courseCode, semester, level, theme, mode, status, joinCode, maxStudents, meetUrl, priceVnd
        );

        // Tạo sẵn Section 1 ("Thông tin chung lớp học") giúp giao diện khóa học mới gọn đẹp ngay lập tức
        Long defaultSectionId = courseRepository.insertSection(
                id, "Thông tin chung lớp học", "Giới thiệu khóa học, thông tin giảng viên và tài liệu hướng dẫn chung.", true
        );
        courseRepository.insertItem(
                defaultSectionId, id, "ANNOUNCEMENT",
                "Thông tin khóa học & Giảng viên phụ trách",
                desc != null ? desc : "Chào mừng học viên đến với khóa học " + name + "!",
                null, null, null, null, meetUrl, null, null, true
        );

        CourseRow created = courseRepository.findCourseById(id, teacherId)
                .orElseThrow(() -> new ResourceNotFoundException("Không thể tải khóa học vừa tạo"));
        return toCardDto(created, teacherId, isAdmin);
    }

    @Transactional
    public CourseCardDto updateCourse(Long classroomId, Long actorId, boolean isAdmin, UpsertCourseRequest req) {
        CourseRow existing = requireManageCourse(classroomId, actorId, isAdmin);

        String name = requireText(req.name(), "Tên khóa học", CourseSecurityLimits.MAX_COURSE_NAME_LEN);
        String desc = trimNullable(req.description(), 500);
        String level = normalizeEnum(req.jlptLevel(), VALID_LEVELS, existing.jlptLevel());
        String theme = normalizeEnum(req.coverTheme(), VALID_THEMES, existing.coverTheme());
        String mode = normalizeEnum(req.enrollmentMode(), VALID_ENROLLMENT_MODES, existing.enrollmentMode());
        String status = normalizeEnum(req.status(), VALID_STATUSES, existing.status());
        int maxStudents = req.maxStudents() == null ? existing.maxStudents() : Math.max(1, Math.min(req.maxStudents(), 500));
        String courseCode = (req.courseCode() != null && !req.courseCode().isBlank())
                ? trimNullable(req.courseCode(), 40)
                : existing.courseCode();
        String semester = trimNullable(req.semester(), 40);
        String meetUrl = CourseSecurityLimits.validateExternalOrMeetUrl(req.defaultMeetUrl(), "Link phòng học mặc định");
        long priceVnd = normalizePriceVnd(req.priceVnd(), existing.priceVnd());

        courseRepository.updateCourse(
                classroomId, name, desc, courseCode, semester, level, theme, mode, status, maxStudents, meetUrl, priceVnd
        );
        CourseRow updated = courseRepository.findCourseById(classroomId, actorId).orElse(existing);
        return toCardDto(updated, actorId, isAdmin);
    }

    @Transactional
    public void deleteCourse(Long classroomId, Long actorId, boolean isAdmin) {
        requireManageCourse(classroomId, actorId, isAdmin);
        courseRepository.deleteCourse(classroomId);
    }

    // --- Sections CRUD ---

    @Transactional
    public CourseSectionDto createSection(Long classroomId, Long actorId, boolean isAdmin, UpsertSectionRequest req) {
        requireManageCourse(classroomId, actorId, isAdmin);
        String title = requireText(req.title(), "Tiêu đề phần học", CourseSecurityLimits.MAX_SECTION_TITLE_LEN);
        String summary = trimNullable(req.summary(), 1000);
        boolean visible = req.visible() == null || req.visible();

        Long id = courseRepository.insertSection(classroomId, title, summary, visible);
        SectionRow saved = courseRepository.findSectionById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Không thể tải phần học vừa tạo"));
        return new CourseSectionDto(saved.id(), saved.classroomId(), saved.title(), saved.summary(), saved.sortOrder(), saved.visible(), List.of());
    }

    @Transactional
    public CourseSectionDto updateSection(Long sectionId, Long actorId, boolean isAdmin, UpsertSectionRequest req) {
        SectionRow existing = courseRepository.findSectionById(sectionId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy phần học"));
        requireManageCourse(existing.classroomId(), actorId, isAdmin);

        String title = requireText(req.title(), "Tiêu đề phần học", CourseSecurityLimits.MAX_SECTION_TITLE_LEN);
        String summary = trimNullable(req.summary(), 1000);
        boolean visible = req.visible() == null ? existing.visible() : req.visible();

        courseRepository.updateSection(sectionId, title, summary, visible);
        SectionRow updated = courseRepository.findSectionById(sectionId).orElse(existing);
        return new CourseSectionDto(updated.id(), updated.classroomId(), updated.title(), updated.summary(), updated.sortOrder(), updated.visible(), List.of());
    }

    @Transactional
    public void deleteSection(Long sectionId, Long actorId, boolean isAdmin) {
        SectionRow existing = courseRepository.findSectionById(sectionId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy phần học"));
        requireManageCourse(existing.classroomId(), actorId, isAdmin);
        courseRepository.deleteSection(sectionId);
    }

    @Transactional
    public void reorderSections(Long classroomId, Long actorId, boolean isAdmin, ReorderRequest req) {
        requireManageCourse(classroomId, actorId, isAdmin);
        if (req == null || req.orderedIds() == null || req.orderedIds().isEmpty()) {
            return;
        }
        courseRepository.reorderSections(classroomId, req.orderedIds());
    }

    // --- Items CRUD & Material Upload ---

    @Transactional
    public CourseItemDto createItem(Long sectionId, Long actorId, boolean isAdmin, UpsertItemRequest req) {
        SectionRow section = courseRepository.findSectionById(sectionId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy phần học"));
        CourseRow course = requireManageCourse(section.classroomId(), actorId, isAdmin);

        ValidatedItem v = validateItemRequest(req, true);
        Long id = courseRepository.insertItem(
                sectionId, section.classroomId(), v.itemType(), v.title(), v.content(),
                v.fileUrl(), v.fileName(), v.fileExt(), v.fileSizeBytes(),
                v.externalUrl(), v.linkedEntityId(), v.linkedEntityType(), v.visible()
        );
        ItemRow saved = courseRepository.findItemById(id, actorId)
                .orElseThrow(() -> new ResourceNotFoundException("Không thể tải học liệu vừa tạo"));

        if (v.visible() && !"QUIZ".equals(v.itemType()) && !"ASSIGNMENT".equals(v.itemType())) {
            notificationHelper.notifyClassroomStudents(
                    section.classroomId(),
                    actorId,
                    CourseNotificationHelper.TYPE_NEW_MATERIAL,
                    "COURSE",
                    section.classroomId(),
                    "[" + course.name() + "] Học liệu mới: " + v.title()
            );
        }
        return toItemDto(saved);
    }

    @Transactional
    public CourseItemDto updateItem(Long itemId, Long actorId, boolean isAdmin, UpsertItemRequest req) {
        ItemRow existing = courseRepository.findItemById(itemId, actorId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy học liệu"));
        requireManageCourse(existing.classroomId(), actorId, isAdmin);

        ValidatedItem v = validateItemRequest(req, existing.visible());
        // Bảo toàn linkedEntityId/linkedEntityType cho QUIZ & ASSIGNMENT khi chỉnh sửa tên hoặc ẩn/hiện
        boolean preserveAssessmentLink = "QUIZ".equals(existing.itemType()) || "ASSIGNMENT".equals(existing.itemType());
        Long linkedId = preserveAssessmentLink ? existing.linkedEntityId() : v.linkedEntityId();
        String linkedType = preserveAssessmentLink ? existing.linkedEntityType() : v.linkedEntityType();
        String effectiveType = preserveAssessmentLink ? existing.itemType() : v.itemType();

        courseRepository.updateItem(
                itemId, effectiveType, v.title(), v.content(),
                v.fileUrl(), v.fileName(), v.fileExt(), v.fileSizeBytes(),
                v.externalUrl(), linkedId, linkedType, v.visible()
        );
        ItemRow updated = courseRepository.findItemById(itemId, actorId).orElse(existing);
        return toItemDto(updated);
    }

    @Transactional
    public void deleteItem(Long itemId, Long actorId, boolean isAdmin) {
        ItemRow existing = courseRepository.findItemById(itemId, actorId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy học liệu"));
        requireManageCourse(existing.classroomId(), actorId, isAdmin);
        courseRepository.deleteItem(itemId);
    }

    @Transactional
    public void reorderItems(Long sectionId, Long actorId, boolean isAdmin, ReorderRequest req) {
        SectionRow section = courseRepository.findSectionById(sectionId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy phần học"));
        requireManageCourse(section.classroomId(), actorId, isAdmin);
        if (req == null || req.orderedIds() == null || req.orderedIds().isEmpty()) {
            return;
        }
        courseRepository.reorderItems(sectionId, req.orderedIds());
    }

    public UploadedMaterialDto uploadMaterial(Long classroomId, Long actorId, boolean isAdmin, MultipartFile file) {
        requireManageCourse(classroomId, actorId, isAdmin);
        return materialService.uploadCourseMaterial(classroomId, actorId, file);
    }

    // --- Participants Management ---

    @Transactional(readOnly = true)
    public List<CourseParticipantDto> listParticipants(Long classroomId, Long actorId, boolean isAdmin) {
        requireManageCourse(classroomId, actorId, isAdmin);
        return courseRepository.findParticipants(classroomId);
    }

    @Transactional
    public List<CourseParticipantDto> addParticipantByEmail(Long classroomId, Long actorId, boolean isAdmin, String email) {
        CourseRow course = requireManageCourse(classroomId, actorId, isAdmin);
        if (email == null || email.isBlank()) {
            throw new BusinessException("Vui lòng nhập email học viên");
        }
        Long studentId = courseRepository.findUserIdByEmail(email)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy tài khoản với email: " + email));
        if (studentId.equals(course.teacherId())) {
            throw new BusinessException("Không thể thêm giảng viên phụ trách làm học viên của chính lớp này");
        }
        if (!courseRepository.isActiveEnrolled(classroomId, studentId) && course.studentCount() >= course.maxStudents()) {
            throw new BusinessException("Lớp học đã đạt sĩ số tối đa");
        }
        courseRepository.upsertEnrollment(classroomId, studentId);
        return courseRepository.findParticipants(classroomId);
    }

    @Transactional
    public void removeParticipant(Long classroomId, Long studentId, Long actorId, boolean isAdmin) {
        requireManageCourse(classroomId, actorId, isAdmin);
        courseRepository.removeEnrollment(classroomId, studentId);
    }

    // --- System Resource Picker ---

    @Transactional(readOnly = true)
    public List<SystemResourceOptionDto> searchSystemResources(String type, String q, int limit) {
        return courseRepository.searchSystemResources(type, q, limit);
    }

    // --- Helpers ---

    private CourseRow requireManageCourse(Long classroomId, Long actorId, boolean isAdmin) {
        CourseRow course = courseRepository.findCourseById(classroomId, actorId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy khóa học"));
        if (!isAdmin && !course.teacherId().equals(actorId)) {
            throw new AccessDeniedException("Bạn không có quyền quản lý khóa học này");
        }
        return course;
    }

    private record ValidatedItem(
            String itemType, String title, String content,
            String fileUrl, String fileName, String fileExt, Long fileSizeBytes,
            String externalUrl, Long linkedEntityId, String linkedEntityType, boolean visible
    ) {
    }

    private ValidatedItem validateItemRequest(UpsertItemRequest req, boolean defaultVisible) {
        if (req == null) {
            throw new BusinessException("Dữ liệu học liệu không hợp lệ");
        }
        String itemType = normalizeEnum(req.itemType(), VALID_ITEM_TYPES, null);
        if (itemType == null) {
            throw new BusinessException("Loại học liệu không được hỗ trợ");
        }
        String title = requireText(req.title(), "Tiêu đề học liệu", CourseSecurityLimits.MAX_ITEM_TITLE_LEN);
        String content = trimNullable(req.content(), 5000);

        String fileUrl = null;
        if (req.fileUrl() != null && !req.fileUrl().isBlank()) {
            fileUrl = CourseSecurityLimits.validateSupabaseMaterialUrl(
                    req.fileUrl(), supabaseUrl, materialService.getMaterialsBucket()
            );
        }
        if ("FILE".equals(itemType) && fileUrl == null) {
            throw new BusinessException("Học liệu dạng tệp tin cần tải lên một tài liệu hợp lệ");
        }

        String externalUrl = CourseSecurityLimits.validateExternalOrMeetUrl(req.externalUrl(), "Đường dẫn liên kết");
        if (("LINK".equals(itemType) || "MEET_LINK".equals(itemType)) && externalUrl == null) {
            throw new BusinessException("Vui lòng nhập đường dẫn hợp lệ");
        }

        String fileName = req.fileName() != null ? CourseSecurityLimits.sanitizeFileName(req.fileName()) : null;
        String fileExt = trimNullable(req.fileExt(), 20);
        if (fileExt != null) {
            fileExt = fileExt.toUpperCase(Locale.ROOT);
        }
        String linkedType = trimNullable(req.linkedEntityType(), 40);
        boolean visible = req.visible() == null ? defaultVisible : req.visible();

        return new ValidatedItem(
                itemType, title, content, fileUrl, fileName, fileExt, req.fileSizeBytes(),
                externalUrl, req.linkedEntityId(), linkedType, visible
        );
    }

    private CourseCardDto toCardDto(CourseRow row, Long viewerId, boolean isAdmin) {
        boolean isOwner = row.teacherId().equals(viewerId);
        boolean showJoinCode = isOwner || isAdmin || row.enrolled();
        int pct = row.totalItems() > 0 ? (int) Math.round((row.completedItems() * 100.0) / row.totalItems()) : 0;
        String safeCourseCode = row.courseCode();
        if (!showJoinCode && safeCourseCode != null && row.joinCode() != null
                && safeCourseCode.equalsIgnoreCase(row.joinCode())) {
            safeCourseCode = null;
        }

        return new CourseCardDto(
                row.id(),
                row.name(),
                row.description(),
                safeCourseCode,
                row.semester(),
                row.jlptLevel(),
                row.coverTheme(),
                row.enrollmentMode(),
                row.status(),
                showJoinCode ? row.joinCode() : null,
                showJoinCode ? row.defaultMeetUrl() : null,
                row.teacherId(),
                row.teacherName(),
                row.teacherEmail(),
                row.teacherAvatarUrl(),
                row.studentCount(),
                row.maxStudents(),
                row.enrolled(),
                row.isStarred(),
                row.completedItems(),
                row.totalItems(),
                pct,
                isOwner,
                row.priceVnd(),
                row.createdAt()
        );
    }

    private static long normalizePriceVnd(Long raw, long fallback) {
        if (raw == null) return Math.max(0L, fallback);
        if (raw < 0) {
            throw new BusinessException("Học phí khóa học không thể âm");
        }
        if (raw > CourseSecurityLimits.MAX_COURSE_PRICE_VND) {
            throw new BusinessException("Học phí tối đa là 50.000.000đ");
        }
        return raw;
    }

    private CourseItemDto toItemDto(ItemRow r) {
        return new CourseItemDto(
                r.id(), r.sectionId(), r.classroomId(), r.itemType(), r.title(), r.content(),
                r.fileUrl(), r.fileName(), r.fileExt(), r.fileSizeBytes(),
                r.externalUrl(), r.linkedEntityId(), r.linkedEntityType(),
                r.sortOrder(), r.visible(), r.completed(), r.createdAt()
        );
    }

    private String generateUniqueJoinCode(String level) {
        final String alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
        for (int i = 0; i < 10; i++) {
            StringBuilder suffix = new StringBuilder(6);
            for (int j = 0; j < 6; j++) {
                suffix.append(alphabet.charAt(RANDOM.nextInt(alphabet.length())));
            }
            String candidate = "CLASS-" + level + "-" + suffix;
            if (!courseRepository.existsJoinCode(candidate)) {
                return candidate;
            }
        }
        return "CLASS-" + level + "-" + UUID.randomUUID().toString().substring(0, 6).toUpperCase(Locale.ROOT);
    }

    private static String requireText(String raw, String field, int maxLen) {
        if (raw == null || raw.isBlank()) {
            throw new BusinessException(field + " không được để trống");
        }
        String trimmed = raw.trim();
        if (trimmed.length() > maxLen) {
            throw new BusinessException(field + " vượt quá giới hạn " + maxLen + " ký tự");
        }
        return trimmed;
    }

    private static String trimNullable(String raw, int maxLen) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        String trimmed = raw.trim();
        return trimmed.length() > maxLen ? trimmed.substring(0, maxLen) : trimmed;
    }

    private static String normalizeEnum(String raw, Set<String> allowed, String fallback) {
        if (raw == null || raw.isBlank()) {
            return fallback;
        }
        String candidate = raw.trim();
        for (String ok : allowed) {
            if (ok.equalsIgnoreCase(candidate)) {
                return ok;
            }
        }
        return fallback;
    }
}
