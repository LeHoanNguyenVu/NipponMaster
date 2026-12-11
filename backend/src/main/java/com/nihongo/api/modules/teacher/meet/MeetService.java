package com.nihongo.api.modules.teacher.meet;

import com.nihongo.api.common.exception.BusinessException;
import com.nihongo.api.common.exception.ResourceNotFoundException;
import com.nihongo.api.modules.social.common.SocialRateLimiter;
import com.nihongo.api.modules.teacher.common.CourseNotificationHelper;
import com.nihongo.api.modules.teacher.common.CourseSecurityLimits;
import com.nihongo.api.modules.teacher.course.CourseRepository;
import com.nihongo.api.modules.teacher.course.CourseRepository.CourseRow;
import com.nihongo.api.modules.teacher.meet.MeetDtos.*;
import com.nihongo.api.modules.teacher.meet.MeetRepository.RoomRow;
import com.nihongo.api.modules.teacher.meet.MeetRepository.UserProfileRow;
import com.nihongo.api.modules.teacher.meet.MeetTicketStore.TicketPayload;
import com.nihongo.api.modules.teacher.schedule.ClassScheduleRepository;
import com.nihongo.api.modules.teacher.schedule.ScheduleDtos.CalendarEventDto;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.security.SecureRandom;
import java.util.List;
import java.util.Locale;
import java.util.Set;

@Service
@RequiredArgsConstructor
public class MeetService {

    private static final Set<String> VALID_ACCESS_MODES = Set.of("CLASS_ONLY", "AUTHENTICATED");
    private static final Set<String> VALID_ATTENDANCE_STATUSES = Set.of("PRESENT", "LATE", "EXCUSED", "ABSENT");
    private static final String CODE_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
    private static final SecureRandom RANDOM = new SecureRandom();

    private final MeetRepository meetRepository;
    private final CourseRepository courseRepository;
    private final ClassScheduleRepository scheduleRepository;
    private final MeetTicketStore ticketStore;
    private final MeetSignalingHandler signalingHandler;
    private final PasswordEncoder passwordEncoder;
    private final CourseNotificationHelper notificationHelper;
    private final SocialRateLimiter rateLimiter;

    @Transactional
    public MeetingRoomDto createRoom(Long hostId, boolean isAdmin, CreateRoomRequest req) {
        if (req == null || req.title() == null || req.title().isBlank()) {
            throw new BusinessException("Vui lòng nhập tên phòng học trực tuyến");
        }
        String title = req.title().trim();
        if (title.length() > 200) title = title.substring(0, 200);

        Long classroomId = req.classroomId();
        if (classroomId != null) {
            CourseRow course = courseRepository.findCourseById(classroomId, hostId)
                    .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy lớp học"));
            if (!isAdmin && !course.teacherId().equals(hostId)) {
                throw new AccessDeniedException("Bạn không có quyền mở phòng cho lớp học này");
            }
        }

        // Kiểm tra quyền sở hữu scheduleId (chống IDOR cross-teacher gắn phòng vào lịch người khác)
        if (req.scheduleId() != null) {
            CalendarEventDto schedule = scheduleRepository.findById(req.scheduleId())
                    .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy buổi học trong lịch"));
            if (!isAdmin && !schedule.teacherId().equals(hostId)) {
                throw new AccessDeniedException("Bạn không có quyền gắn phòng học vào lịch của giảng viên khác");
            }
            if (classroomId != null && !classroomId.equals(schedule.classroomId())) {
                throw new BusinessException("Buổi học không thuộc lớp học đã chọn");
            }
            if (classroomId == null) {
                classroomId = schedule.classroomId();
            }
        }

        String defaultMode = classroomId != null ? "CLASS_ONLY" : "AUTHENTICATED";
        String accessMode = normalizeEnum(req.accessMode(), VALID_ACCESS_MODES, defaultMode);
        if (classroomId == null && "CLASS_ONLY".equals(accessMode)) {
            accessMode = "AUTHENTICATED";
        }

        String passcodeHash = null;
        if (req.passcode() != null && !req.passcode().isBlank()) {
            String rawPass = req.passcode().trim();
            if (rawPass.length() < 4 || rawPass.length() > 32) {
                throw new BusinessException("Mật khẩu phòng học phải từ 4 đến 32 ký tự");
            }
            passcodeHash = passwordEncoder.encode(rawPass);
        }

        String roomCode = generateUniqueRoomCode();
        Long roomId = meetRepository.insertRoom(
                roomCode, title, classroomId, req.scheduleId(), hostId, accessMode, passcodeHash
        );

        if (req.scheduleId() != null) {
            meetRepository.attachRoomCodeToSchedule(req.scheduleId(), roomCode);
        }
        if (Boolean.TRUE.equals(req.setAsClassroomDefault()) && classroomId != null) {
            meetRepository.setClassroomDefaultMeetUrl(classroomId, "#/meet/" + roomCode);
        }

        RoomRow created = meetRepository.findById(roomId)
                .orElseThrow(() -> new ResourceNotFoundException("Không thể tải phòng học vừa tạo"));

        if (classroomId != null) {
            notificationHelper.notifyClassroomStudents(
                    classroomId,
                    hostId,
                    CourseNotificationHelper.TYPE_MEETING_STARTED,
                    "MEET",
                    roomId,
                    "ROOM:" + roomCode + "|" + title
            );
        }
        return toRoomDto(created, hostId, isAdmin);
    }

    @Transactional(readOnly = true)
    public List<MeetingRoomDto> listRooms(Long userId, boolean isTeacher, boolean isAdmin) {
        return meetRepository.findRoomsForUser(userId, isTeacher, isAdmin)
                .stream()
                .map(r -> toRoomDto(r, userId, isAdmin))
                .toList();
    }

    @Transactional(readOnly = true)
    public MeetingRoomDto getRoomInfo(String rawRoomCode, Long viewerId, boolean isAdmin) {
        String roomCode = CourseSecurityLimits.validateRoomCode(rawRoomCode);
        RoomRow room = meetRepository.findByRoomCode(roomCode)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy phòng học trực tuyến"));
        verifyRoomAccess(room, viewerId, isAdmin);
        return toRoomDto(room, viewerId, isAdmin);
    }

    @Transactional(readOnly = true)
    public JoinTokenResponse issueJoinToken(String rawRoomCode, Long userId, boolean isAdmin, String passcode) {
        String roomCode = CourseSecurityLimits.validateRoomCode(rawRoomCode);
        RoomRow room = meetRepository.findByRoomCode(roomCode)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy phòng học trực tuyến"));

        if ("ENDED".equalsIgnoreCase(room.status())) {
            throw new BusinessException("Buổi học trực tuyến này đã kết thúc");
        }

        boolean isHost = isAdmin || room.hostId().equals(userId);
        verifyRoomAccess(room, userId, isAdmin);

        if (!isHost && ticketStore.isBanned(room.id(), userId)) {
            throw new AccessDeniedException("Bạn đã bị mời ra khỏi phòng học này");
        }

        if (!isHost && room.passcodeHash() != null && !room.passcodeHash().isBlank()) {
            rateLimiter.checkLimit(
                    "meet_join:" + room.id(),
                    userId,
                    15,
                    300L,
                    "Bạn đã thử vào phòng quá nhiều lần. Vui lòng thử lại sau 5 phút."
            );
            if (passcode == null || !passwordEncoder.matches(passcode.trim(), room.passcodeHash())) {
                throw new BusinessException("Mật khẩu phòng học không chính xác");
            }
        }

        UserProfileRow profile = meetRepository.findUserProfile(userId)
                .orElse(new UserProfileRow(userId, "Người tham gia", null));

        String ticket = ticketStore.issue(new TicketPayload(
                room.id(),
                room.roomCode(),
                userId,
                profile.fullName(),
                profile.avatarUrl(),
                isHost
        ));

        return new JoinTokenResponse(
                ticket,
                "/ws/meet/" + room.roomCode() + "?ticket=" + ticket,
                userId,
                profile.fullName(),
                profile.avatarUrl(),
                isHost,
                toRoomDto(room, userId, isAdmin)
        );
    }

    @Transactional
    public void endRoom(String rawRoomCode, Long actorId, boolean isAdmin) {
        String roomCode = CourseSecurityLimits.validateRoomCode(rawRoomCode);
        RoomRow room = meetRepository.findByRoomCode(roomCode)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy phòng học"));
        if (!isAdmin && !room.hostId().equals(actorId)) {
            throw new AccessDeniedException("Chỉ giảng viên chủ phòng mới có quyền kết thúc buổi học");
        }
        meetRepository.markRoomEnded(room.id(), room.scheduleId());
        signalingHandler.closeRoomForAll(roomCode);
    }

    @Transactional(readOnly = true)
    public List<MeetingChatDto> getRecentChat(String rawRoomCode, Long viewerId, boolean isAdmin) {
        String roomCode = CourseSecurityLimits.validateRoomCode(rawRoomCode);
        RoomRow room = meetRepository.findByRoomCode(roomCode)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy phòng học"));
        verifyRoomAccess(room, viewerId, isAdmin);
        boolean isHost = isAdmin || room.hostId().equals(viewerId);
        if (!isHost && room.passcodeHash() != null && !room.passcodeHash().isBlank()
                && !meetRepository.hasParticipated(room.id(), viewerId)) {
            throw new AccessDeniedException("Vui lòng nhập mật khẩu và tham gia phòng học để xem lịch sử chat");
        }
        return meetRepository.findRecentChat(room.id(), room.hostId());
    }

    @Transactional(readOnly = true)
    public List<AttendanceRowDto> getAttendance(String rawRoomCode, Long actorId, boolean isAdmin) {
        String roomCode = CourseSecurityLimits.validateRoomCode(rawRoomCode);
        RoomRow room = meetRepository.findByRoomCode(roomCode)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy phòng học"));
        if (!isAdmin && !room.hostId().equals(actorId)) {
            throw new AccessDeniedException("Chỉ giảng viên chủ phòng mới xem được bảng điểm danh");
        }
        return meetRepository.findAttendance(room.id(), room.classroomId());
    }

    @Transactional
    public List<AttendanceRowDto> updateAttendance(
            String rawRoomCode,
            Long targetUserId,
            String rawStatus,
            Long actorId,
            boolean isAdmin
    ) {
        String roomCode = CourseSecurityLimits.validateRoomCode(rawRoomCode);
        RoomRow room = meetRepository.findByRoomCode(roomCode)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy phòng học"));
        if (!isAdmin && !room.hostId().equals(actorId)) {
            throw new AccessDeniedException("Chỉ giảng viên chủ phòng mới có quyền cập nhật điểm danh");
        }
        String status = normalizeEnum(rawStatus, VALID_ATTENDANCE_STATUSES, null);
        if (status == null) {
            throw new BusinessException("Trạng thái điểm danh không hợp lệ");
        }
        // Chống IDOR / PII enumeration: chỉ cho phép điểm danh học viên thuộc lớp hoặc người đã thực sự tham gia phòng
        boolean isInClassroom = room.classroomId() != null && courseRepository.isActiveEnrolled(room.classroomId(), targetUserId);
        boolean participated = meetRepository.hasParticipated(room.id(), targetUserId);
        if (!isInClassroom && !participated) {
            throw new BusinessException("Người dùng không thuộc danh sách lớp hoặc chưa từng tham gia phòng học này");
        }
        meetRepository.upsertAttendanceStatus(room.id(), targetUserId, status);
        return meetRepository.findAttendance(room.id(), room.classroomId());
    }

    @Transactional(readOnly = true)
    public String exportAttendanceCsv(String rawRoomCode, Long actorId, boolean isAdmin) {
        List<AttendanceRowDto> rows = getAttendance(rawRoomCode, actorId, isAdmin);
        StringBuilder sb = new StringBuilder("\uFEFF"); // UTF-8 BOM cho Excel tiếng Việt
        sb.append("Họ tên,Email,Vai trò,Trạng thái điểm danh,Thời lượng (phút)\n");
        for (AttendanceRowDto r : rows) {
            sb.append(CourseSecurityLimits.csvSafe(r.fullName())).append(',')
                    .append(CourseSecurityLimits.csvSafe(r.email())).append(',')
                    .append(CourseSecurityLimits.csvSafe(r.roleInRoom())).append(',')
                    .append(CourseSecurityLimits.csvSafe(r.attendanceStatus())).append(',')
                    .append(Math.round(r.durationSeconds() / 60.0)).append('\n');
        }
        return sb.toString();
    }

    // --- Helpers ---

    private void verifyRoomAccess(RoomRow room, Long userId, boolean isAdmin) {
        if (isAdmin || room.hostId().equals(userId)) {
            return;
        }
        if ("CLASS_ONLY".equalsIgnoreCase(room.accessMode()) && room.classroomId() != null) {
            if (!courseRepository.isActiveEnrolled(room.classroomId(), userId)) {
                throw new AccessDeniedException("Phòng học chỉ dành cho học viên đã đăng ký lớp này");
            }
        }
    }

    private MeetingRoomDto toRoomDto(RoomRow r, Long viewerId, boolean isAdmin) {
        return new MeetingRoomDto(
                r.id(),
                r.roomCode(),
                r.title(),
                r.classroomId(),
                r.classroomName(),
                r.scheduleId(),
                r.hostId(),
                r.hostName(),
                r.accessMode(),
                r.passcodeHash() != null && !r.passcodeHash().isBlank(),
                r.status(),
                signalingHandler.countActivePeers(r.roomCode()),
                isAdmin || r.hostId().equals(viewerId),
                r.startedAt(),
                r.endedAt(),
                r.createdAt()
        );
    }

    private String generateUniqueRoomCode() {
        for (int attempt = 0; attempt < 10; attempt++) {
            String code = "nippon-" + randomChunk(4) + "-" + randomChunk(4);
            if (!meetRepository.existsRoomCode(code)) {
                return code;
            }
        }
        return "nippon-" + randomChunk(8);
    }

    private static String randomChunk(int len) {
        StringBuilder sb = new StringBuilder(len);
        for (int i = 0; i < len; i++) {
            sb.append(CODE_ALPHABET.charAt(RANDOM.nextInt(CODE_ALPHABET.length())));
        }
        return sb.toString();
    }

    private static String normalizeEnum(String raw, Set<String> allowed, String fallback) {
        if (raw == null || raw.isBlank()) return fallback;
        String u = raw.trim().toUpperCase(Locale.ROOT);
        return allowed.contains(u) ? u : fallback;
    }
}
