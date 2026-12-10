package com.nihongo.api.modules.teacher.meet;

import java.time.OffsetDateTime;

public final class MeetDtos {

    private MeetDtos() {
    }

    public record MeetingRoomDto(
            Long id,
            String roomCode,
            String title,
            Long classroomId,
            String classroomName,
            Long scheduleId,
            Long hostId,
            String hostName,
            String accessMode,
            boolean hasPasscode,
            String status,
            int activeParticipants,
            boolean isHost,
            OffsetDateTime startedAt,
            OffsetDateTime endedAt,
            OffsetDateTime createdAt
    ) {
    }

    public record CreateRoomRequest(
            String title,
            Long classroomId,
            Long scheduleId,
            String accessMode,
            String passcode,
            Boolean setAsClassroomDefault
    ) {
    }

    public record JoinTokenRequest(
            String passcode
    ) {
    }

    public record JoinTokenResponse(
            String ticket,
            String wsPath,
            Long userId,
            String fullName,
            String avatarUrl,
            boolean isHost,
            MeetingRoomDto room
    ) {
    }

    public record AttendanceRowDto(
            Long userId,
            String fullName,
            String email,
            String roleInRoom,
            OffsetDateTime joinedAt,
            OffsetDateTime leftAt,
            int durationSeconds,
            String attendanceStatus
    ) {
    }

    public record UpdateAttendanceRequest(
            String attendanceStatus
    ) {
    }

    public record MeetingChatDto(
            Long id,
            Long senderId,
            String senderName,
            boolean isHost,
            String content,
            OffsetDateTime createdAt
    ) {
    }
}
