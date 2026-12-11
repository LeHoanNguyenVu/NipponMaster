package com.nihongo.api.modules.teacher.schedule;

import com.nihongo.api.common.exception.BusinessException;
import com.nihongo.api.modules.teacher.common.CourseNotificationHelper;
import com.nihongo.api.modules.teacher.course.CourseRepository;
import com.nihongo.api.modules.teacher.course.CourseRepository.CourseRow;
import com.nihongo.api.modules.teacher.schedule.ScheduleDtos.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.access.AccessDeniedException;

import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class ClassScheduleServiceTest {

    @Mock
    private ClassScheduleRepository scheduleRepository;

    @Mock
    private CourseRepository courseRepository;

    @Mock
    private CourseNotificationHelper notificationHelper;

    private ClassScheduleService service;

    @BeforeEach
    void setUp() {
        service = new ClassScheduleService(scheduleRepository, courseRepository, notificationHelper);
    }

    private CourseRow makeCourse(Long id, Long teacherId, boolean enrolled) {
        return new CourseRow(
                id, "Lớp N3", "Desc", "N3-01", "HK1", "N3", "emerald",
                "PUBLIC", "PUBLISHED", "CLASS-N3-1111", null,
                teacherId, "Sensei", "gv@nippon.local", null,
                10, 50, enrolled, false, 0, 0, 0L, OffsetDateTime.now()
        );
    }

    @Test
    void buildOccurrenceSlots_generatesExactWeeklyOccurrences() {
        // Monday 2026-12-14 19:00..20:30 (+07:00), repeat Mon(1) & Wed(3) for 4 weeks => 8 sessions
        OffsetDateTime start = OffsetDateTime.of(2026, 12, 14, 19, 0, 0, 0, ZoneOffset.ofHours(7));
        OffsetDateTime end = start.plusMinutes(90);

        List<OffsetDateTime[]> slots = service.buildOccurrenceSlots(start, end, List.of(1, 3), 4);
        assertEquals(8, slots.size());
        assertEquals(start, slots.get(0)[0]);
        assertEquals(end, slots.get(0)[1]);
        assertEquals(start.plusDays(2), slots.get(1)[0]);
    }

    @Test
    void getEvents_blocksUnenrolledStudentFilteringByClassroomId() {
        when(courseRepository.findCourseById(10L, 99L))
                .thenReturn(Optional.of(makeCourse(10L, 5L, false)));

        assertThrows(AccessDeniedException.class, () ->
                service.getEvents(99L, false, false, null, null, 10L));
    }

    @Test
    void createSchedules_blocksJavascriptMeetingUrl() {
        when(courseRepository.findCourseById(10L, 5L))
                .thenReturn(Optional.of(makeCourse(10L, 5L, false)));

        OffsetDateTime start = OffsetDateTime.of(2026, 12, 14, 19, 0, 0, 0, ZoneOffset.ofHours(7));
        CreateScheduleRequest badReq = new CreateScheduleRequest(
                "Buổi 1", null, start, start.plusHours(1),
                null, "javascript:alert(1)", null, null, null
        );

        assertThrows(BusinessException.class, () -> service.createSchedules(10L, 5L, false, badReq));
        verifyNoInteractions(scheduleRepository);
    }

    @Test
    void createSchedules_blocksOtherTeacher() {
        when(courseRepository.findCourseById(10L, 77L))
                .thenReturn(Optional.of(makeCourse(10L, 5L, false)));

        OffsetDateTime start = OffsetDateTime.of(2026, 12, 14, 19, 0, 0, 0, ZoneOffset.ofHours(7));
        CreateScheduleRequest req = new CreateScheduleRequest(
                "Buổi 1", null, start, start.plusHours(1),
                null, null, null, null, null
        );

        assertThrows(AccessDeniedException.class, () -> service.createSchedules(10L, 77L, false, req));
    }
}
