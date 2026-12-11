package com.nihongo.api.modules.teacher.meet;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.nihongo.api.modules.teacher.common.CourseSecurityLimits;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Kho lưu one-time ticket (TTL 60s) cho WebSocket handshake phòng học Online.
 * Dùng Redis làm lớp chính (hỗ trợ multi-instance) và fallback ConcurrentHashMap nếu Redis gián đoạn.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class MeetTicketStore {

    private final StringRedisTemplate redisTemplate;
    private final ObjectMapper objectMapper = new ObjectMapper();

    // Fallback in-memory khi Redis tạm không khả dụng (chỉ dùng cho 1 node dev)
    private final Map<String, LocalTicket> localFallback = new ConcurrentHashMap<>();
    private final Map<String, Instant> localBans = new ConcurrentHashMap<>();

    public record TicketPayload(
            Long roomId,
            String roomCode,
            Long userId,
            String fullName,
            String avatarUrl,
            boolean isHost
    ) {
    }

    private record LocalTicket(TicketPayload payload, Instant expiresAt) {
    }

    public String issue(TicketPayload payload) {
        String ticket = UUID.randomUUID().toString().replace("-", "");
        String redisKey = CourseSecurityLimits.REDIS_MEET_TICKET_PREFIX + ticket;
        try {
            String json = objectMapper.writeValueAsString(payload);
            redisTemplate.opsForValue().set(
                    redisKey,
                    json,
                    Duration.ofSeconds(CourseSecurityLimits.REDIS_MEET_TICKET_TTL_SECONDS)
            );
            return ticket;
        } catch (Exception e) {
            log.debug("Redis meet ticket unavailable, using local fallback: {}", e.getMessage());
            Instant now = Instant.now();
            localFallback.entrySet().removeIf(entry -> now.isAfter(entry.getValue().expiresAt()));
            localFallback.put(ticket, new LocalTicket(
                    payload,
                    now.plusSeconds(CourseSecurityLimits.REDIS_MEET_TICKET_TTL_SECONDS)
            ));
            return ticket;
        }
    }

    /**
     * Tiêu thụ ticket đúng 1 lần (atomic getAndDelete) — chặn hoàn toàn replay attack.
     */
    public Optional<TicketPayload> consume(String ticket, String expectedRoomCode) {
        if (ticket == null || ticket.isBlank() || expectedRoomCode == null || expectedRoomCode.isBlank()) {
            return Optional.empty();
        }
        String redisKey = CourseSecurityLimits.REDIS_MEET_TICKET_PREFIX + ticket.trim();
        try {
            String json = redisTemplate.opsForValue().getAndDelete(redisKey);
            if (json != null) {
                TicketPayload parsed = objectMapper.readValue(json, TicketPayload.class);
                if (expectedRoomCode.equals(parsed.roomCode())) {
                    return Optional.of(parsed);
                }
                return Optional.empty();
            }
        } catch (Exception e) {
            log.debug("Redis consume ticket fallback: {}", e.getMessage());
        }

        LocalTicket local = localFallback.remove(ticket.trim());
        if (local == null || Instant.now().isAfter(local.expiresAt())) {
            return Optional.empty();
        }
        if (!expectedRoomCode.equals(local.payload().roomCode())) {
            return Optional.empty();
        }
        return Optional.of(local.payload());
    }

    public void banUser(Long roomId, Long userId) {
        if (roomId == null || userId == null) return;
        String key = "meet:kicked:" + roomId + ":" + userId;
        try {
            redisTemplate.opsForValue().set(key, "1", Duration.ofHours(6));
        } catch (Exception e) {
            Instant now = Instant.now();
            localBans.entrySet().removeIf(entry -> now.isAfter(entry.getValue()));
            localBans.put(key, now.plus(Duration.ofHours(6)));
        }
    }

    public boolean isBanned(Long roomId, Long userId) {
        if (roomId == null || userId == null) return false;
        String key = "meet:kicked:" + roomId + ":" + userId;
        try {
            if (Boolean.TRUE.equals(redisTemplate.hasKey(key))) {
                return true;
            }
        } catch (Exception ignored) {
        }
        Instant exp = localBans.get(key);
        if (exp != null) {
            if (Instant.now().isBefore(exp)) {
                return true;
            }
            localBans.remove(key);
        }
        return false;
    }
}
