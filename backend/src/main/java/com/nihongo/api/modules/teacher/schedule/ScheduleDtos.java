package com.nihongo.api.modules.teacher.schedule;

import java.time.OffsetDateTime;
import java.util.List;

public final class ScheduleDtos {

    private ScheduleDtos() {
    }

    public record CalendarEventDto(
            Long id,
            String eventType,
            Long classroomId,
            String classroomName,
            String courseCode,
            String jlptLevel,
            Long teacherId,
            String teacherName,
            String title,
            String description,
            OffsetDateTime startTime,
            OffsetDateTime endTime,
            String meetingRoomCode,
            String meetingUrl,
            String location,
            String recurrenceGroupId,
            String status
    ) {
    }

    public record CreateScheduleRequest(
            String title,
            String description,
            OffsetDateTime startTime,
            OffsetDateTime endTime,
            String meetingRoomCode,
            String meetingUrl,
            String location,
            List<Integer> repeatDaysOfWeek,
            Integer repeatWeeks
    ) {
    }

    public record UpdateScheduleRequest(
            String title,
            String description,
            OffsetDateTime startTime,
            OffsetDateTime endTime,
            String meetingRoomCode,
            String meetingUrl,
            String location,
            String status
    ) {
    }
}
