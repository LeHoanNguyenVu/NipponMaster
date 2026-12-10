package com.nihongo.api.modules.social.friend;

import com.nihongo.api.modules.social.common.SocialSecurityLimits;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.time.Instant;
import java.util.*;

/**
 * Theo dõi trạng thái Online thời gian thực qua Redis TTL 90s (MGET 1 lần cho cả danh sách bạn bè).
 * Tự fallback an toàn trả Offline nếu Redis tạm không khả dụng.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class PresenceService {

    private final StringRedisTemplate redisTemplate;

    public void heartbeat(Long userId) {
        if (userId == null) return;
        String key = SocialSecurityLimits.REDIS_ONLINE_PREFIX + userId;
        try {
            redisTemplate.opsForValue().set(
                    key,
                    String.valueOf(Instant.now().getEpochSecond()),
                    Duration.ofSeconds(SocialSecurityLimits.REDIS_ONLINE_TTL_SECONDS)
            );
        } catch (Exception e) {
            log.debug("Redis presence heartbeat skipped: {}", e.getMessage());
        }
    }

    public Set<Long> getOnlineUserIds(Collection<Long> userIds) {
        if (userIds == null || userIds.isEmpty()) return Set.of();
        List<Long> idList = new ArrayList<>(new LinkedHashSet<>(userIds));
        List<String> keys = idList.stream()
                .map(id -> SocialSecurityLimits.REDIS_ONLINE_PREFIX + id)
                .toList();
        try {
            List<String> values = redisTemplate.opsForValue().multiGet(keys);
            if (values == null) return Set.of();
            Set<Long> online = new HashSet<>();
            for (int i = 0; i < Math.min(idList.size(), values.size()); i++) {
                if (values.get(i) != null) {
                    online.add(idList.get(i));
                }
            }
            return online;
        } catch (Exception e) {
            log.debug("Redis presence multiGet skipped: {}", e.getMessage());
            return Set.of();
        }
    }

    public boolean isOnline(Long userId) {
        if (userId == null) return false;
        return getOnlineUserIds(List.of(userId)).contains(userId);
    }
}
