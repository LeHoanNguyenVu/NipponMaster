package com.nihongo.api.modules.social.common;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.ValueOperations;

import java.time.Duration;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class SocialRateLimiterTest {

    @Mock
    private StringRedisTemplate redisTemplate;
    @Mock
    private ValueOperations<String, String> valueOps;

    private SocialRateLimiter limiter;

    @BeforeEach
    void setUp() {
        limiter = new SocialRateLimiter(redisTemplate);
    }

    @Test
    void checkLimit_allowsWithinLimitAndSetsTtlOnFirstHit() {
        when(redisTemplate.opsForValue()).thenReturn(valueOps);
        when(valueOps.increment("social:rl:post:7")).thenReturn(1L);

        assertDoesNotThrow(() -> limiter.checkLimit("post", 7L, 5, 600, "Quá nhanh"));
        verify(redisTemplate).expire("social:rl:post:7", Duration.ofSeconds(600));
    }

    @Test
    void checkLimit_throws429WhenExceedingLimit() {
        when(redisTemplate.opsForValue()).thenReturn(valueOps);
        when(valueOps.increment("social:rl:post:7")).thenReturn(6L);
        when(redisTemplate.getExpire("social:rl:post:7")).thenReturn(120L);

        SocialRateLimitException ex = assertThrows(
                SocialRateLimitException.class,
                () -> limiter.checkLimit("post", 7L, 5, 600, "Bạn đăng bài quá nhanh")
        );
        assertEquals(120L, ex.getRetryAfterSeconds());
    }

    @Test
    void checkLimit_fallsBackGracefullyWhenRedisIsDown() {
        when(redisTemplate.opsForValue()).thenThrow(new RuntimeException("Redis down"));
        assertDoesNotThrow(() -> limiter.checkLimit("chat", 7L, 30, 60, "Quá nhanh"));
    }
}
