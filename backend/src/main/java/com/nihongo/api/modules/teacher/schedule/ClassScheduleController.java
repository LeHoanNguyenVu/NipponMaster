package com.nihongo.api.modules.teacher.schedule;

import com.nihongo.api.common.dto.ApiResponse;
import com.nihongo.api.modules.teacher.schedule.ScheduleDtos.*;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.time.OffsetDateTime;
import java.util.List;

@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
public class ClassScheduleController {

    private final ClassScheduleService scheduleService;

    @GetMapping("/calendar/events")
    public ResponseEntity<ApiResponse<List<CalendarEventDto>>> getCalendarEvents(
            Authentication auth,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) OffsetDateTime from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) OffsetDateTime to,
            @RequestParam(required = false) Long classroomId
    ) {
        Long userId = (Long) auth.getPrincipal();
        return ResponseEntity.ok(ApiResponse.ok(
                scheduleService.getEvents(userId, isTeacher(auth), isAdmin(auth), from, to, classroomId)
        ));
    }

    @PostMapping("/teacher/courses/{classroomId}/schedules")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<ApiResponse<List<CalendarEventDto>>> createSchedules(
            Authentication auth,
            @PathVariable Long classroomId,
            @RequestBody CreateScheduleRequest req
    ) {
        Long userId = (Long) auth.getPrincipal();
        List<CalendarEventDto> created = scheduleService.createSchedules(classroomId, userId, isAdmin(auth), req);
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.ok(
                "Đã tạo " + created.size() + " buổi học trên lịch",
                created
        ));
    }

    @PutMapping("/teacher/schedules/{scheduleId}")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<ApiResponse<CalendarEventDto>> updateSchedule(
            Authentication auth,
            @PathVariable Long scheduleId,
            @RequestBody UpdateScheduleRequest req
    ) {
        Long userId = (Long) auth.getPrincipal();
        return ResponseEntity.ok(ApiResponse.ok(
                "Đã cập nhật lịch học",
                scheduleService.updateSchedule(scheduleId, userId, isAdmin(auth), req)
        ));
    }

    @DeleteMapping("/teacher/schedules/{scheduleId}")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<ApiResponse<Void>> deleteSchedule(
            Authentication auth,
            @PathVariable Long scheduleId,
            @RequestParam(defaultValue = "false") boolean deleteSeries
    ) {
        Long userId = (Long) auth.getPrincipal();
        scheduleService.deleteSchedule(scheduleId, userId, isAdmin(auth), deleteSeries);
        return ResponseEntity.ok(ApiResponse.ok("Đã xóa buổi học", null));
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
