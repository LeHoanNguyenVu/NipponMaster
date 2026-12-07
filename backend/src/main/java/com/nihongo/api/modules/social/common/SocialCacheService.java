package com.nihongo.api.modules.social.common;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.util.Collection;
import java.util.Optional;
import java.util.function.Supplier;

/**
 * Redis Read-Through Cache với TTL ngắn và O(1) invalidation theo từng user
 * (tuyệt đối không dùng KEYS *, không lộ dữ liệu giữa các user và tự fallback khi Redis tắt).
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class SocialCacheService {

    public static final long TTL_FEED_SEC = 12L;
    public static final long TTL_CHAT_LIST_SEC = 15L;
    public static final long TTL_NOTIFS_SEC = 20L;
    public static final long TTL_VIDEOS_SEC = 20L;
    public static final long TTL_STORIES_SEC = 15L;

    private final StringRedisTemplate redisTemplate;
    private final ObjectMapper objectMapper;

    public <T> T getOrLoad(String key, long ttlSeconds, TypeReference<T> typeRef, Supplier<T> loader) {
        Optional<T> cached = get(key, typeRef);
        if (cached.isPresent()) {
            return cached.get();
        }
        T loaded = loader.get();
        if (loaded != null) {
            put(key, loaded, ttlSeconds);
        }
        return loaded;
    }

    public <T> Optional<T> get(String key, TypeReference<T> typeRef) {
        try {
            String raw = redisTemplate.opsForValue().get(key);
            if (raw == null || raw.isBlank()) return Optional.empty();
            return Optional.of(objectMapper.readValue(raw, typeRef));
        } catch (Exception e) {
            log.debug("SocialCache get miss/error key={}: {}", key, e.getMessage());
            return Optional.empty();
        }
    }

    public void put(String key, Object value, long ttlSeconds) {
        try {
            String json = objectMapper.writeValueAsString(value);
            redisTemplate.opsForValue().set(key, json, Duration.ofSeconds(ttlSeconds));
        } catch (Exception e) {
            log.debug("SocialCache put error key={}: {}", key, e.getMessage());
        }
    }

    public void evict(String key) {
        try {
            redisTemplate.delete(key);
        } catch (Exception e) {
            log.debug("SocialCache evict error key={}: {}", key, e.getMessage());
        }
    }

    public String getVersion(String versionKey) {
        try {
            String v = redisTemplate.opsForValue().get(versionKey);
            return (v != null && !v.isBlank()) ? v : "0";
        } catch (Exception e) {
            return "0";
        }
    }

    public void bumpVersion(String versionKey) {
        try {
            redisTemplate.opsForValue().increment(versionKey);
            redisTemplate.expire(versionKey, Duration.ofHours(6));
        } catch (Exception e) {
            log.debug("SocialCache bumpVersion error key={}: {}", versionKey, e.getMessage());
        }
    }

    // --- Semantic Keys & O(1) Invalidators ---

    public String feedKey(Long viewerId, String tab, String jlpt, String topic, int limit) {
        String ver = getVersion("social:ver:feed:" + viewerId);
        return "social:cache:feed:" + viewerId + ":" + ver + ":"
                + (tab == null ? "ALL" : tab.toUpperCase()) + ":"
                + (jlpt == null ? "_" : jlpt.toUpperCase()) + ":"
                + (topic == null ? "_" : topic.toUpperCase()) + ":" + limit;
    }

    public void evictUserFeed(Long userId) {
        if (userId != null) bumpVersion("social:ver:feed:" + userId);
    }

    public String videosKey(Long viewerId, String jlpt, String category, int limit) {
        String ver = getVersion("social:ver:videos:" + viewerId);
        return "social:cache:videos:" + viewerId + ":" + ver + ":"
                + (jlpt == null ? "_" : jlpt.toUpperCase()) + ":"
                + (category == null ? "_" : category.toUpperCase()) + ":" + limit;
    }

    public void evictUserVideos(Long userId) {
        if (userId != null) bumpVersion("social:ver:videos:" + userId);
    }

    public String conversationsKey(Long userId) {
        return "social:cache:convs:" + userId;
    }

    public void evictUserConversations(Long userId) {
        if (userId != null) evict(conversationsKey(userId));
    }

    public String roomsKey(Long userId) {
        return "social:cache:rooms:" + userId;
    }

    public void evictUserRooms(Long userId) {
        if (userId != null) evict(roomsKey(userId));
    }

    public void evictRoomsForUsers(Collection<Long> userIds) {
        if (userIds == null) return;
        for (Long uid : userIds) {
            evictUserRooms(uid);
        }
    }

    public String notificationsKey(Long userId, int limit) {
        return "social:cache:notifs:" + userId + ":" + limit;
    }

    public void evictUserNotifications(Long userId) {
        if (userId == null) return;
        evict(notificationsKey(userId, 20));
        evict(notificationsKey(userId, 50));
    }

    public String storiesKey(Long userId) {
        return "social:cache:stories:" + userId;
    }

    public void evictUserStories(Long userId) {
        if (userId != null) evict(storiesKey(userId));
    }
}
