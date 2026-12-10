package com.nihongo.api.modules.teacher.meet;

import com.nihongo.api.common.dto.ApiResponse;
import com.nihongo.api.modules.teacher.meet.MeetDtos.*;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.nio.charset.StandardCharsets;
import java.util.List;

@RestController
@RequestMapping("/api/v1/meet")
@RequiredArgsConstructor
public class MeetController {

    private final MeetService meetService;

    @PostMapping("/rooms")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<ApiResponse<MeetingRoomDto>> createRoom(
            Authentication auth,
            @RequestBody CreateRoomRequest req
    ) {
        Long userId = (Long) auth.getPrincipal();
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.ok(
                "Đã tạo phòng học trực tuyến",
                meetService.createRoom(userId, isAdmin(auth), req)
        ));
    }

    @GetMapping("/rooms")
    public ResponseEntity<ApiResponse<List<MeetingRoomDto>>> listRooms(Authentication auth) {
        Long userId = (Long) auth.getPrincipal();
        return ResponseEntity.ok(ApiResponse.ok(
                meetService.listRooms(userId, isTeacher(auth), isAdmin(auth))
        ));
    }

    @GetMapping("/rooms/{roomCode}")
    public ResponseEntity<ApiResponse<MeetingRoomDto>> getRoomInfo(
            Authentication auth,
            @PathVariable String roomCode
    ) {
        Long userId = (Long) auth.getPrincipal();
        return ResponseEntity.ok(ApiResponse.ok(
                meetService.getRoomInfo(roomCode, userId, isAdmin(auth))
        ));
    }

    @PostMapping("/rooms/{roomCode}/join-token")
    public ResponseEntity<ApiResponse<JoinTokenResponse>> issueJoinToken(
            Authentication auth,
            @PathVariable String roomCode,
            @RequestBody(required = false) JoinTokenRequest req
    ) {
        Long userId = (Long) auth.getPrincipal();
        return ResponseEntity.ok(ApiResponse.ok(
                meetService.issueJoinToken(roomCode, userId, isAdmin(auth), req != null ? req.passcode() : null)
        ));
    }

    @PostMapping("/rooms/{roomCode}/end")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<ApiResponse<Void>> endRoom(
            Authentication auth,
            @PathVariable String roomCode
    ) {
        Long userId = (Long) auth.getPrincipal();
        meetService.endRoom(roomCode, userId, isAdmin(auth));
        return ResponseEntity.ok(ApiResponse.ok("Đã kết thúc buổi học trực tuyến", null));
    }

    @GetMapping("/rooms/{roomCode}/chat")
    public ResponseEntity<ApiResponse<List<MeetingChatDto>>> getChat(
            Authentication auth,
            @PathVariable String roomCode
    ) {
        Long userId = (Long) auth.getPrincipal();
        return ResponseEntity.ok(ApiResponse.ok(
                meetService.getRecentChat(roomCode, userId, isAdmin(auth))
        ));
    }

    @GetMapping("/rooms/{roomCode}/attendance")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<ApiResponse<List<AttendanceRowDto>>> getAttendance(
            Authentication auth,
            @PathVariable String roomCode
    ) {
        Long userId = (Long) auth.getPrincipal();
        return ResponseEntity.ok(ApiResponse.ok(
                meetService.getAttendance(roomCode, userId, isAdmin(auth))
        ));
    }

    @PutMapping("/rooms/{roomCode}/attendance/{targetUserId}")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<ApiResponse<List<AttendanceRowDto>>> updateAttendance(
            Authentication auth,
            @PathVariable String roomCode,
            @PathVariable Long targetUserId,
            @RequestBody UpdateAttendanceRequest req
    ) {
        Long userId = (Long) auth.getPrincipal();
        return ResponseEntity.ok(ApiResponse.ok(
                "Đã cập nhật điểm danh",
                meetService.updateAttendance(roomCode, targetUserId, req != null ? req.attendanceStatus() : null, userId, isAdmin(auth))
        ));
    }

    @GetMapping("/rooms/{roomCode}/attendance/csv")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<byte[]> exportAttendanceCsv(
            Authentication auth,
            @PathVariable String roomCode
    ) {
        Long userId = (Long) auth.getPrincipal();
        String csv = meetService.exportAttendanceCsv(roomCode, userId, isAdmin(auth));
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"attendance-" + roomCode + ".csv\"")
                .contentType(new MediaType("text", "csv", StandardCharsets.UTF_8))
                .body(csv.getBytes(StandardCharsets.UTF_8));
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
