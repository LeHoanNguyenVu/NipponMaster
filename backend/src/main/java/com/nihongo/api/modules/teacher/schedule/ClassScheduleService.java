package com.nihongo.api.modules.teacher.schedule;

import com.nihongo.api.common.exception.BusinessException;
import com.nihongo.api.common.exception.ResourceNotFoundException;
import com.nihongo.api.modules.teacher.common.CourseNotificationHelper;
import com.nihongo.api.modules.teacher.common.CourseSecurityLimits;
import com.nihongo.api.modules.teacher.course.CourseRepository;
import com.nihongo.api.modules.teacher.course.CourseRepository.CourseRow;
import com.nihongo.api.modules.teacher.schedule.ScheduleDtos.*;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.*;
import java.util.*;

@Service
@RequiredArgsConstructor
public class ClassScheduleService {

    private static final Set<String> VALID_STATUSES = Set.of("SCHEDULED", "LIVE", "COMPLETED", "CANCELLED");

    private final ClassScheduleRepository scheduleRepository;
    private final CourseRepository courseRepository;
    private final CourseNotificationHelper notificationHelper;

    @Transactional(readOnly = true)
    public List<CalendarEventDto> getEvents(
            Long userId,
            boolean isTeacher,
            boolean isAdmin,
            OffsetDateTime from,
            OffsetDateTime to,
            Long classroomId
    ) {
        OffsetDateTime safeFrom = from != null ? from : OffsetDateTime.now(ZoneOffset.UTC).minusDays(31);
        OffsetDateTime safeTo = to != null ? to : safeFrom.plusDays(62);
        if (safeTo.isBefore(safeFrom)) {
            throw new BusinessException("Khoảng thời gian lịch không hợp lệ");
        }
        // Giới hạn cửa sổ tối đa 180 ngày / lần truy vấn để tránh quét toàn bảng
        if (Duration.between(safeFrom, safeTo).toDays() > 180) {
            safeTo = safeFrom.plusDays(180);
        }

        if (classroomId != null && !isAdmin) {
            CourseRow course = courseRepository.findCourseById(classroomId, userId)
                    .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy khóa học"));
            if (!course.teacherId().equals(userId) && !course.enrolled()) {
                throw new AccessDeniedException("Bạn chưa đăng ký khóa học này");
            }
        }

        return scheduleRepository.findEventsForUser(userId, isTeacher, isAdmin, safeFrom, safeTo, classroomId);
    }

    @Transactional
    public List<CalendarEventDto> createSchedules(
            Long classroomId,
            Long actorId,
            boolean isAdmin,
            CreateScheduleRequest req
    ) {
        CourseRow course = requireManageCourse(classroomId, actorId, isAdmin);
        if (req == null) {
            throw new BusinessException("Dữ liệu lịch học không hợp lệ");
        }
        String title = requireTitle(req.title());
        String desc = trimNullable(req.description(), 2000);
        String location = trimNullable(req.location(), 150);
        validateTimeRange(req.startTime(), req.endTime());

        String roomCode = normalizeRoomCode(req.meetingRoomCode());
        String meetUrl = CourseSecurityLimits.validateExternalOrMeetUrl(req.meetingUrl(), "Link phòng học");

        List<OffsetDateTime[]> slots = buildOccurrenceSlots(
                req.startTime(), req.endTime(), req.repeatDaysOfWeek(), req.repeatWeeks()
        );
        String groupId = slots.size() > 1 ? UUID.randomUUID().toString() : null;

        List<CalendarEventDto> created = new ArrayList<>();
        for (int i = 0; i < slots.size(); i++) {
            OffsetDateTime s = slots.get(i)[0];
            OffsetDateTime e = slots.get(i)[1];
            String itemTitle = slots.size() > 1 ? title + " (Buổi " + (i + 1) + ")" : title;
            Long id = scheduleRepository.insert(
                    classroomId, course.teacherId(), itemTitle, desc, s, e, roomCode, meetUrl, location, groupId
            );
            scheduleRepository.findById(id).ifPresent(created::add);
        }
        if (!created.isEmpty()) {
            String summary = slots.size() > 1
                    ? "[" + course.name() + "] Thêm " + slots.size() + " buổi học mới: " + title
                    : "[" + course.name() + "] Lịch học mới: " + title;
            notificationHelper.notifyClassroomStudents(
                    classroomId, actorId,
                    CourseNotificationHelper.TYPE_SCHEDULE_UPDATED,
                    "COURSE", classroomId, summary
            );
        }
        return created;
    }

    @Transactional
    public CalendarEventDto updateSchedule(
            Long scheduleId,
            Long actorId,
            boolean isAdmin,
            UpdateScheduleRequest req
    ) {
        CalendarEventDto existing = scheduleRepository.findById(scheduleId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy buổi học"));
        CourseRow course = requireManageCourse(existing.classroomId(), actorId, isAdmin);

        if (req == null) {
            throw new BusinessException("Dữ liệu cập nhật không hợp lệ");
        }
        String title = requireTitle(req.title() != null ? req.title() : existing.title());
        String desc = req.description() != null ? trimNullable(req.description(), 2000) : existing.description();
        OffsetDateTime start = req.startTime() != null ? req.startTime() : existing.startTime();
        OffsetDateTime end = req.endTime() != null ? req.endTime() : existing.endTime();
        validateTimeRange(start, end);

        String roomCode = req.meetingRoomCode() != null
                ? normalizeRoomCode(req.meetingRoomCode())
                : existing.meetingRoomCode();
        String meetUrl = req.meetingUrl() != null
                ? CourseSecurityLimits.validateExternalOrMeetUrl(req.meetingUrl(), "Link phòng học")
                : existing.meetingUrl();
        String location = req.location() != null ? trimNullable(req.location(), 150) : existing.location();
        String status = normalizeStatus(req.status(), existing.status());

        scheduleRepository.update(scheduleId, title, desc, start, end, roomCode, meetUrl, location, status);
        notificationHelper.notifyClassroomStudents(
                existing.classroomId(), actorId,
                CourseNotificationHelper.TYPE_SCHEDULE_UPDATED,
                "COURSE", existing.classroomId(),
                "[" + course.name() + "] Cập nhật lịch học: " + title
        );
        return scheduleRepository.findById(scheduleId).orElse(existing);
    }

    @Transactional
    public void deleteSchedule(Long scheduleId, Long actorId, boolean isAdmin, boolean deleteSeries) {
        CalendarEventDto existing = scheduleRepository.findById(scheduleId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy buổi học"));
        requireManageCourse(existing.classroomId(), actorId, isAdmin);

        if (deleteSeries && existing.recurrenceGroupId() != null && !existing.recurrenceGroupId().isBlank()) {
            scheduleRepository.deleteByRecurrenceGroup(existing.classroomId(), existing.recurrenceGroupId());
        } else {
            scheduleRepository.deleteById(scheduleId);
        }
    }

    // --- Helpers ---

    List<OffsetDateTime[]> buildOccurrenceSlots(
            OffsetDateTime startTime,
            OffsetDateTime endTime,
            List<Integer> repeatDaysOfWeek,
            Integer repeatWeeks
    ) {
        if (repeatDaysOfWeek == null || repeatDaysOfWeek.isEmpty() || repeatWeeks == null || repeatWeeks <= 1) {
            return List.<OffsetDateTime[]>of(new OffsetDateTime[]{startTime, endTime});
        }

        Set<DayOfWeek> targetDays = EnumSet.noneOf(DayOfWeek.class);
        for (Integer d : repeatDaysOfWeek) {
            if (d != null && d >= 1 && d <= 7) {
                targetDays.add(DayOfWeek.of(d));
            }
        }
        if (targetDays.isEmpty()) {
            return List.<OffsetDateTime[]>of(new OffsetDateTime[]{startTime, endTime});
        }

        int safeWeeks = Math.max(1, Math.min(repeatWeeks, CourseSecurityLimits.MAX_REPEAT_WEEKS));
        Duration duration = Duration.between(startTime, endTime);
        LocalDate startDate = startTime.toLocalDate();
        LocalTime localStart = startTime.toLocalTime();
        ZoneOffset offset = startTime.getOffset();

        List<OffsetDateTime[]> slots = new ArrayList<>();
        LocalDate endLimit = startDate.plusWeeks(safeWeeks);
        for (LocalDate cur = startDate; cur.isBefore(endLimit) && slots.size() < CourseSecurityLimits.MAX_REPEAT_OCCURRENCES; cur = cur.plusDays(1)) {
            if (targetDays.contains(cur.getDayOfWeek())) {
                OffsetDateTime occStart = OffsetDateTime.of(cur, localStart, offset);
                slots.add(new OffsetDateTime[]{occStart, occStart.plus(duration)});
            }
        }
        if (slots.isEmpty()) {
            return List.<OffsetDateTime[]>of(new OffsetDateTime[]{startTime, endTime});
        }
        return slots;
    }

    private CourseRow requireManageCourse(Long classroomId, Long actorId, boolean isAdmin) {
        CourseRow course = courseRepository.findCourseById(classroomId, actorId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy khóa học"));
        if (!isAdmin && !course.teacherId().equals(actorId)) {
            throw new AccessDeniedException("Bạn không có quyền quản lý lịch của khóa học này");
        }
        return course;
    }

    private static void validateTimeRange(OffsetDateTime start, OffsetDateTime end) {
        if (start == null || end == null || !end.isAfter(start)) {
            throw new BusinessException("Giờ kết thúc phải sau giờ bắt đầu");
        }
        if (Duration.between(start, end).toHours() > 12) {
            throw new BusinessException("Một buổi học không thể kéo dài quá 12 giờ");
        }
    }

    private static String requireTitle(String raw) {
        if (raw == null || raw.isBlank()) {
            throw new BusinessException("Tiêu đề buổi học không được để trống");
        }
        String t = raw.trim();
        return t.length() > 200 ? t.substring(0, 200) : t;
    }

    private static String normalizeRoomCode(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        return CourseSecurityLimits.validateRoomCode(raw);
    }

    private static String normalizeStatus(String raw, String fallback) {
        if (raw == null || raw.isBlank()) return fallback;
        String u = raw.trim().toUpperCase(Locale.ROOT);
        return VALID_STATUSES.contains(u) ? u : fallback;
    }

    private static String trimNullable(String raw, int max) {
        if (raw == null || raw.isBlank()) return null;
        String t = raw.trim();
        return t.length() > max ? t.substring(0, max) : t;
    }
}
