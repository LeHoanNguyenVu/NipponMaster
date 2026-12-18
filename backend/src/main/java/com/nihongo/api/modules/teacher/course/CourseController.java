package com.nihongo.api.modules.teacher.course;

import com.nihongo.api.common.dto.ApiResponse;
import com.nihongo.api.modules.payment.service.PaymentSettlementService;
import com.nihongo.api.modules.teacher.course.CourseDtos.*;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
public class CourseController {

    private final CourseService courseService;
    private final PaymentSettlementService settlementService;

    // ==================== STUDENT & SHARED COURSE ENDPOINTS ====================

    @GetMapping("/courses/catalog")
    public ResponseEntity<ApiResponse<List<CourseCardDto>>> listCatalog(
            Authentication auth,
            @RequestParam(required = false) String q,
            @RequestParam(required = false) String level,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size
    ) {
        Long userId = (Long) auth.getPrincipal();
        return ResponseEntity.ok(ApiResponse.ok(
                "Danh sách khóa học đang mở",
                courseService.listCatalog(userId, isAdmin(auth), q, level, page, size)
        ));
    }

    @GetMapping("/courses/my")
    public ResponseEntity<ApiResponse<List<CourseCardDto>>> listMyCourses(
            Authentication auth,
            @RequestParam(defaultValue = "all") String filter,
            @RequestParam(required = false) String q,
            @RequestParam(defaultValue = "recent") String sort
    ) {
        Long userId = (Long) auth.getPrincipal();
        return ResponseEntity.ok(ApiResponse.ok(
                "Khóa học của tôi",
                courseService.listMyCourses(userId, isTeacher(auth), isAdmin(auth), filter, q, sort)
        ));
    }

    @PostMapping("/courses/{classroomId}/enroll")
    public ResponseEntity<ApiResponse<CourseCardDto>> enrollPublic(
            Authentication auth,
            @PathVariable Long classroomId
    ) {
        Long userId = (Long) auth.getPrincipal();
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.ok(
                "Đăng ký khóa học thành công",
                courseService.enrollPublic(classroomId, userId, isAdmin(auth))
        ));
    }

    @PostMapping("/courses/{classroomId}/checkout")
    public ResponseEntity<ApiResponse<CheckoutCourseResponse>> checkoutCourse(
            Authentication auth,
            @PathVariable Long classroomId,
            @RequestBody(required = false) CheckoutCourseRequest req,
            HttpServletRequest httpRequest
    ) {
        Long userId = (Long) auth.getPrincipal();
        String forwarded = httpRequest.getHeader("X-Forwarded-For");
        String ip = (forwarded != null && !forwarded.isBlank())
                ? forwarded.split(",")[0].trim()
                : httpRequest.getRemoteAddr();
        CheckoutCourseResponse result = settlementService.checkoutCourse(classroomId, userId, isAdmin(auth), req, ip);
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.ok(result.message(), result));
    }

    @GetMapping("/teacher/revenue")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<ApiResponse<TeacherRevenueSummaryDto>> getTeacherRevenue(Authentication auth) {
        Long userId = (Long) auth.getPrincipal();
        return ResponseEntity.ok(ApiResponse.ok(courseService.getTeacherRevenue(userId)));
    }

    @PostMapping("/courses/enroll-by-code")
    public ResponseEntity<ApiResponse<CourseCardDto>> enrollByCode(
            Authentication auth,
            @RequestBody EnrollByCodeRequest req
    ) {
        Long userId = (Long) auth.getPrincipal();
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.ok(
                "Tham gia lớp học thành công",
                courseService.enrollByCode(req != null ? req.joinCode() : null, userId, isAdmin(auth))
        ));
    }

    @DeleteMapping("/courses/{classroomId}/enroll")
    public ResponseEntity<ApiResponse<Void>> unenroll(
            Authentication auth,
            @PathVariable Long classroomId
    ) {
        Long userId = (Long) auth.getPrincipal();
        courseService.unenroll(classroomId, userId);
        return ResponseEntity.ok(ApiResponse.ok("Đã rời khỏi khóa học", null));
    }

    @PatchMapping("/courses/{classroomId}/star")
    public ResponseEntity<ApiResponse<Map<String, Boolean>>> toggleStar(
            Authentication auth,
            @PathVariable Long classroomId
    ) {
        Long userId = (Long) auth.getPrincipal();
        boolean starred = courseService.toggleStar(classroomId, userId);
        return ResponseEntity.ok(ApiResponse.ok(Map.of("isStarred", starred)));
    }

    @GetMapping("/courses/{classroomId}")
    public ResponseEntity<ApiResponse<CourseDetailDto>> getCourseDetail(
            Authentication auth,
            @PathVariable Long classroomId,
            @RequestParam(defaultValue = "false") boolean previewAsStudent
    ) {
        Long userId = (Long) auth.getPrincipal();
        return ResponseEntity.ok(ApiResponse.ok(
                courseService.getCourseDetail(classroomId, userId, isAdmin(auth), previewAsStudent)
        ));
    }

    @PostMapping("/courses/items/{itemId}/completion")
    public ResponseEntity<ApiResponse<Map<String, Boolean>>> toggleItemCompletion(
            Authentication auth,
            @PathVariable Long itemId,
            @RequestBody CompletionRequest req
    ) {
        Long userId = (Long) auth.getPrincipal();
        boolean completed = req != null && req.completed();
        courseService.setItemCompletion(itemId, userId, isAdmin(auth), completed);
        return ResponseEntity.ok(ApiResponse.ok(Map.of("completed", completed)));
    }

    // ==================== TEACHER COURSE BUILDER ENDPOINTS ====================

    @PostMapping("/teacher/courses")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<ApiResponse<CourseCardDto>> createCourse(
            Authentication auth,
            @RequestBody UpsertCourseRequest req
    ) {
        Long userId = (Long) auth.getPrincipal();
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.ok(
                "Tạo khóa học thành công",
                courseService.createCourse(userId, isAdmin(auth), req)
        ));
    }

    @PutMapping("/teacher/courses/{classroomId}")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<ApiResponse<CourseCardDto>> updateCourse(
            Authentication auth,
            @PathVariable Long classroomId,
            @RequestBody UpsertCourseRequest req
    ) {
        Long userId = (Long) auth.getPrincipal();
        return ResponseEntity.ok(ApiResponse.ok(
                "Cập nhật khóa học thành công",
                courseService.updateCourse(classroomId, userId, isAdmin(auth), req)
        ));
    }

    @DeleteMapping("/teacher/courses/{classroomId}")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<ApiResponse<Void>> deleteCourse(
            Authentication auth,
            @PathVariable Long classroomId
    ) {
        Long userId = (Long) auth.getPrincipal();
        courseService.deleteCourse(classroomId, userId, isAdmin(auth));
        return ResponseEntity.ok(ApiResponse.ok("Đã xóa khóa học", null));
    }

    @PostMapping("/teacher/courses/{classroomId}/sections")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<ApiResponse<CourseSectionDto>> createSection(
            Authentication auth,
            @PathVariable Long classroomId,
            @RequestBody UpsertSectionRequest req
    ) {
        Long userId = (Long) auth.getPrincipal();
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.ok(
                "Đã thêm chương/phần mới",
                courseService.createSection(classroomId, userId, isAdmin(auth), req)
        ));
    }

    @PutMapping("/teacher/courses/sections/{sectionId}")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<ApiResponse<CourseSectionDto>> updateSection(
            Authentication auth,
            @PathVariable Long sectionId,
            @RequestBody UpsertSectionRequest req
    ) {
        Long userId = (Long) auth.getPrincipal();
        return ResponseEntity.ok(ApiResponse.ok(
                "Đã cập nhật chương/phần",
                courseService.updateSection(sectionId, userId, isAdmin(auth), req)
        ));
    }

    @DeleteMapping("/teacher/courses/sections/{sectionId}")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<ApiResponse<Void>> deleteSection(
            Authentication auth,
            @PathVariable Long sectionId
    ) {
        Long userId = (Long) auth.getPrincipal();
        courseService.deleteSection(sectionId, userId, isAdmin(auth));
        return ResponseEntity.ok(ApiResponse.ok("Đã xóa chương/phần", null));
    }

    @PutMapping("/teacher/courses/{classroomId}/sections/reorder")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<ApiResponse<Void>> reorderSections(
            Authentication auth,
            @PathVariable Long classroomId,
            @RequestBody ReorderRequest req
    ) {
        Long userId = (Long) auth.getPrincipal();
        courseService.reorderSections(classroomId, userId, isAdmin(auth), req);
        return ResponseEntity.ok(ApiResponse.ok("Đã cập nhật thứ tự phần học", null));
    }

    @PostMapping("/teacher/courses/sections/{sectionId}/items")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<ApiResponse<CourseItemDto>> createItem(
            Authentication auth,
            @PathVariable Long sectionId,
            @RequestBody UpsertItemRequest req
    ) {
        Long userId = (Long) auth.getPrincipal();
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.ok(
                "Đã thêm học liệu mới",
                courseService.createItem(sectionId, userId, isAdmin(auth), req)
        ));
    }

    @PutMapping("/teacher/courses/items/{itemId}")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<ApiResponse<CourseItemDto>> updateItem(
            Authentication auth,
            @PathVariable Long itemId,
            @RequestBody UpsertItemRequest req
    ) {
        Long userId = (Long) auth.getPrincipal();
        return ResponseEntity.ok(ApiResponse.ok(
                "Đã cập nhật học liệu",
                courseService.updateItem(itemId, userId, isAdmin(auth), req)
        ));
    }

    @DeleteMapping("/teacher/courses/items/{itemId}")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<ApiResponse<Void>> deleteItem(
            Authentication auth,
            @PathVariable Long itemId
    ) {
        Long userId = (Long) auth.getPrincipal();
        courseService.deleteItem(itemId, userId, isAdmin(auth));
        return ResponseEntity.ok(ApiResponse.ok("Đã xóa học liệu", null));
    }

    @PutMapping("/teacher/courses/sections/{sectionId}/items/reorder")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<ApiResponse<Void>> reorderItems(
            Authentication auth,
            @PathVariable Long sectionId,
            @RequestBody ReorderRequest req
    ) {
        Long userId = (Long) auth.getPrincipal();
        courseService.reorderItems(sectionId, userId, isAdmin(auth), req);
        return ResponseEntity.ok(ApiResponse.ok("Đã cập nhật thứ tự học liệu", null));
    }

    @PostMapping("/teacher/courses/{classroomId}/materials/upload")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<ApiResponse<UploadedMaterialDto>> uploadMaterial(
            Authentication auth,
            @PathVariable Long classroomId,
            @RequestParam("file") MultipartFile file
    ) {
        Long userId = (Long) auth.getPrincipal();
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.ok(
                "Tải tài liệu lên thành công",
                courseService.uploadMaterial(classroomId, userId, isAdmin(auth), file)
        ));
    }

    @GetMapping("/teacher/courses/{classroomId}/participants")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<ApiResponse<List<CourseParticipantDto>>> listParticipants(
            Authentication auth,
            @PathVariable Long classroomId
    ) {
        Long userId = (Long) auth.getPrincipal();
        return ResponseEntity.ok(ApiResponse.ok(
                courseService.listParticipants(classroomId, userId, isAdmin(auth))
        ));
    }

    @PostMapping("/teacher/courses/{classroomId}/participants")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<ApiResponse<List<CourseParticipantDto>>> addParticipant(
            Authentication auth,
            @PathVariable Long classroomId,
            @RequestBody AddParticipantRequest req
    ) {
        Long userId = (Long) auth.getPrincipal();
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.ok(
                "Đã thêm học viên vào lớp",
                courseService.addParticipantByEmail(classroomId, userId, isAdmin(auth), req != null ? req.email() : null)
        ));
    }

    @DeleteMapping("/teacher/courses/{classroomId}/participants/{studentId}")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<ApiResponse<Void>> removeParticipant(
            Authentication auth,
            @PathVariable Long classroomId,
            @PathVariable Long studentId
    ) {
        Long userId = (Long) auth.getPrincipal();
        courseService.removeParticipant(classroomId, studentId, userId, isAdmin(auth));
        return ResponseEntity.ok(ApiResponse.ok("Đã xóa học viên khỏi lớp", null));
    }

    @GetMapping("/teacher/courses/system-resources")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<ApiResponse<List<SystemResourceOptionDto>>> searchSystemResources(
            @RequestParam(defaultValue = "READING") String type,
            @RequestParam(required = false) String q,
            @RequestParam(defaultValue = "20") int limit
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                courseService.searchSystemResources(type, q, limit)
        ));
    }

    private static boolean isAdmin(Authentication auth) {
        return auth != null && auth.getAuthorities().stream()
                .anyMatch(a -> "ROLE_ADMIN".equals(a.getAuthority()) || "ROLE_SYSTEM".equals(a.getAuthority()));
    }

    private static boolean isTeacher(Authentication auth) {
        return auth != null && auth.getAuthorities().stream()
                .anyMatch(a -> "ROLE_TEACHER".equals(a.getAuthority()));
    }
}
