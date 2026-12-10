package com.nihongo.api.modules.social.common;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Component;

import java.time.Duration;

/**
 * Bộ giới hạn tần suất (Rate Limiter) dựa trên Redis INCR + tự hồi phục EXPIRE cho toàn bộ thao tác Social.
 * Tự fallback an toàn (cho qua) nếu Redis tạm thời ngắt kết nối để không làm gián đoạn trải nghiệm người dùng.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class SocialRateLimiter {

    private final StringRedisTemplate redisTemplate;

    public void checkLimit(String action, Long userId, int maxRequests, long windowSeconds, String friendlyMessage) {
        if (userId == null || maxRequests <= 0 || windowSeconds <= 0) {
            return;
        }
        String key = SocialSecurityLimits.REDIS_RATE_LIMIT_PREFIX + action + ":" + userId;
        Long count;
        Long ttl = null;
        try {
            count = redisTemplate.opsForValue().increment(key);
            if (count != null && count == 1L) {
                redisTemplate.expire(key, Duration.ofSeconds(windowSeconds));
                ttl = windowSeconds;
            } else if (count != null && count > 1L) {
                // Tự hồi phục TTL nếu lần gọi đầu gặp sự cố giữa INCR và EXPIRE (tránh khóa vĩnh viễn)
                ttl = redisTemplate.getExpire(key);
                if (ttl != null && ttl < 0) {
                    redisTemplate.expire(key, Duration.ofSeconds(windowSeconds));
                    ttl = windowSeconds;
                }
            }
        } catch (Exception e) {
            log.debug("Redis rate limiter unavailable for action={}: {}", action, e.getMessage());
            return;
        }

        if (count != null && count > maxRequests) {
            long retryAfter = (ttl != null && ttl > 0) ? ttl : windowSeconds;
            throw new SocialRateLimitException(friendlyMessage, retryAfter);
        }
    }
}
