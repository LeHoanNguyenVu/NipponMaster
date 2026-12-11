package com.nihongo.api.modules.teacher.meet;

import com.nihongo.api.common.exception.BusinessException;
import com.nihongo.api.modules.social.common.SocialRateLimiter;
import com.nihongo.api.modules.teacher.common.CourseNotificationHelper;
import com.nihongo.api.modules.teacher.course.CourseRepository;
import com.nihongo.api.modules.teacher.meet.MeetRepository.RoomRow;
import com.nihongo.api.modules.teacher.meet.MeetRepository.UserProfileRow;
import com.nihongo.api.modules.teacher.meet.MeetTicketStore.TicketPayload;
import com.nihongo.api.modules.teacher.schedule.ClassScheduleRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;

import java.time.OffsetDateTime;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class MeetServiceTest {

    @Mock
    private MeetRepository meetRepository;

    @Mock
    private CourseRepository courseRepository;

    @Mock
    private ClassScheduleRepository scheduleRepository;

    @Mock
    private StringRedisTemplate redisTemplate;

    @Mock
    private MeetSignalingHandler signalingHandler;

    @Mock
    private CourseNotificationHelper notificationHelper;

    @Mock
    private SocialRateLimiter rateLimiter;

    private MeetTicketStore ticketStore;
    private BCryptPasswordEncoder encoder;
    private MeetService service;

    @BeforeEach
    void setUp() {
        ticketStore = new MeetTicketStore(redisTemplate);
        encoder = new BCryptPasswordEncoder();
        service = new MeetService(
                meetRepository, courseRepository, scheduleRepository, ticketStore,
                signalingHandler, encoder, notificationHelper, rateLimiter
        );
    }

    private RoomRow makeRoom(String code, Long hostId, Long classroomId, String accessMode, String passcodeHash, String status) {
        return new RoomRow(
                1L, code, "Lớp N3 Online", classroomId, "Lớp N3", null,
                hostId, "Sensei Yamada", accessMode, passcodeHash, status,
                OffsetDateTime.now(), null, OffsetDateTime.now()
        );
    }

    @Test
    void issueJoinToken_blocksUnenrolledStudentOnClassOnlyRoom() {
        RoomRow room = makeRoom("nippon-ab12-cd34", 5L, 10L, "CLASS_ONLY", null, "LIVE");
        when(meetRepository.findByRoomCode("nippon-ab12-cd34")).thenReturn(Optional.of(room));
        when(courseRepository.isActiveEnrolled(10L, 99L)).thenReturn(false);

        assertThrows(AccessDeniedException.class, () ->
                service.issueJoinToken("nippon-ab12-cd34", 99L, false, null));
    }

    @Test
    void issueJoinToken_checksPasscodeAndConsumesTicketOnlyOnce() {
        String hash = encoder.encode("123456");
        RoomRow room = makeRoom("nippon-ab12-cd34", 5L, 10L, "CLASS_ONLY", hash, "LIVE");
        when(meetRepository.findByRoomCode("nippon-ab12-cd34")).thenReturn(Optional.of(room));
        when(courseRepository.isActiveEnrolled(10L, 99L)).thenReturn(true);
        when(meetRepository.findUserProfile(99L)).thenReturn(Optional.of(new UserProfileRow(99L, "Học viên A", null)));
        when(redisTemplate.opsForValue()).thenThrow(new RuntimeException("redis offline in unit test"));

        // Wrong passcode rejected
        assertThrows(BusinessException.class, () ->
                service.issueJoinToken("nippon-ab12-cd34", 99L, false, "wrong"));

        // Right passcode issues single-use ticket
        var res = service.issueJoinToken("nippon-ab12-cd34", 99L, false, "123456");
        assertNotNull(res.ticket());
        assertFalse(res.isHost());

        Optional<TicketPayload> firstConsume = ticketStore.consume(res.ticket(), "nippon-ab12-cd34");
        assertTrue(firstConsume.isPresent());
        assertEquals(99L, firstConsume.get().userId());

        // Replay must fail
        Optional<TicketPayload> replay = ticketStore.consume(res.ticket(), "nippon-ab12-cd34");
        assertTrue(replay.isEmpty());
    }

    @Test
    void endRoom_blocksNonHostUser() {
        RoomRow room = makeRoom("nippon-ab12-cd34", 5L, 10L, "CLASS_ONLY", null, "LIVE");
        when(meetRepository.findByRoomCode("nippon-ab12-cd34")).thenReturn(Optional.of(room));

        assertThrows(AccessDeniedException.class, () ->
                service.endRoom("nippon-ab12-cd34", 99L, false));
        verify(signalingHandler, never()).closeRoomForAll(anyString());
    }
}
