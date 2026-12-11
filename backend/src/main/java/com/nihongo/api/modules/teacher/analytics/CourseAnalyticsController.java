package com.nihongo.api.modules.teacher.analytics;

import com.nihongo.api.common.dto.ApiResponse;
import com.nihongo.api.modules.teacher.analytics.CourseAnalyticsDtos.*;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.nio.charset.StandardCharsets;

@RestController
@RequestMapping("/api/v1/teacher/courses")
@RequiredArgsConstructor
public class CourseAnalyticsController {

    private final CourseAnalyticsService analyticsService;

    @GetMapping("/{classroomId}/analytics")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<ApiResponse<CourseAnalyticsDto>> getCourseAnalytics(
            Authentication auth,
            @PathVariable Long classroomId
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                analyticsService.getCourseAnalytics(classroomId, currentUserId(auth), isAdmin(auth))
        ));
    }

    @PostMapping("/{classroomId}/students/{studentId}/remind")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<ApiResponse<Void>> remindStudent(
            Authentication auth,
            @PathVariable Long classroomId,
            @PathVariable Long studentId,
            @RequestBody(required = false) RemindStudentRequest req
    ) {
        analyticsService.remindStudent(classroomId, studentId, currentUserId(auth), isAdmin(auth), req);
        return ResponseEntity.ok(ApiResponse.ok("Đã gửi nhắc nhở học tập tới học viên", null));
    }

    @GetMapping("/{classroomId}/analytics/export")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<byte[]> exportAnalyticsCsv(
            Authentication auth,
            @PathVariable Long classroomId
    ) {
        String csv = analyticsService.exportCourseAnalyticsCsv(classroomId, currentUserId(auth), isAdmin(auth));
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"course-" + classroomId + "-analytics.csv\"")
                .contentType(new MediaType("text", "csv", StandardCharsets.UTF_8))
                .body(csv.getBytes(StandardCharsets.UTF_8));
    }

    private static Long currentUserId(Authentication auth) {
        return (Long) auth.getPrincipal();
    }

    private static boolean isAdmin(Authentication auth) {
        return auth.getAuthorities().stream()
                .anyMatch(a -> "ROLE_ADMIN".equals(a.getAuthority()) || "ROLE_SYSTEM".equals(a.getAuthority()));
    }
}
