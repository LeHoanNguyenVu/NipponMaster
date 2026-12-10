package com.nihongo.api.modules.social.notification;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class SocialNotificationServiceTest {

    @Mock
    private SocialNotificationRepository repository;

    private SocialNotificationService service;

    @BeforeEach
    void setUp() {
        service = new SocialNotificationService(repository, null, null);
    }

    @Test
    void notifySafely_skipsSelfNotification() {
        service.notifySafely(5L, 5L, "POST_REACTION", "POST", 10L, "Hello");
        verifyNoInteractions(repository);
    }

    @Test
    void notifySafely_truncatesPreviewAndSwallowsDbFailure() {
        doThrow(new RuntimeException("DB busy")).when(repository).insert(any(), any(), any(), any(), any(), any());

        assertDoesNotThrow(() -> service.notifySafely(5L, 6L, "POST_COMMENT", "POST", 10L, "x".repeat(200)));
        verify(repository).insert(eq(5L), eq(6L), eq("POST_COMMENT"), eq("POST"), eq(10L), argThat(s -> s.length() == 155));
    }
}
