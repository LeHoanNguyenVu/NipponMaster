package com.nihongo.api.modules.social.common;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.ValueOperations;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.time.Duration;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class SocialCacheAndBroadcasterTest {

    @Mock
    private StringRedisTemplate redisTemplate;
    @Mock
    private ValueOperations<String, String> valueOps;

    @Test
    void cache_servesHitWithoutCallingLoader_andFallsBackWhenRedisDown() {
        ObjectMapper mapper = new ObjectMapper();
        SocialCacheService cache = new SocialCacheService(redisTemplate, mapper);

        when(redisTemplate.opsForValue()).thenReturn(valueOps);
        when(valueOps.get("k1")).thenReturn("[\"a\",\"b\"]");

        AtomicInteger loaderCalls = new AtomicInteger(0);
        List<String> hit = cache.getOrLoad("k1", 15, new TypeReference<>() {}, () -> {
            loaderCalls.incrementAndGet();
            return List.of("fresh");
        });
        assertEquals(List.of("a", "b"), hit);
        assertEquals(0, loaderCalls.get());

        // Fallback an toàn khi Redis lỗi
        when(valueOps.get("k2")).thenThrow(new RuntimeException("Redis timeout"));
        List<String> fallback = cache.getOrLoad("k2", 15, new TypeReference<>() {}, () -> {
            loaderCalls.incrementAndGet();
            return List.of("fresh");
        });
        assertEquals(List.of("fresh"), fallback);
        assertEquals(1, loaderCalls.get());
        verify(valueOps, atLeastOnce()).set(eq("k2"), eq("[\"fresh\"]"), any(Duration.class));
    }

    @Test
    void broadcaster_capsEmittersPerUserToPreventSocketLeak() {
        SocialEventBroadcaster broadcaster = new SocialEventBroadcaster();
        try {
            for (int i = 0; i < 8; i++) {
                SseEmitter emitter = broadcaster.subscribe(42L);
                assertNotNull(emitter);
            }
            assertTrue(broadcaster.activeConnectionCount() <= 5);
        } finally {
            broadcaster.shutdown();
        }
    }
}
