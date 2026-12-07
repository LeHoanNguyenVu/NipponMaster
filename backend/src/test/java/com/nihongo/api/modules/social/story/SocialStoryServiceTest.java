package com.nihongo.api.modules.social.story;

import com.nihongo.api.common.exception.BusinessException;
import com.nihongo.api.common.exception.ResourceNotFoundException;
import com.nihongo.api.modules.social.story.SocialStoryRepository.StoryMeta;
import com.nihongo.api.modules.social.story.SocialStoryService.CreateStoryRequest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.access.AccessDeniedException;

import java.time.OffsetDateTime;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class SocialStoryServiceTest {

    @Mock private SocialStoryRepository repository;
    private SocialStoryService service;

    @BeforeEach
    void setUp() {
        service = new SocialStoryService(repository, null, null);
    }

    @Test
    void createStory_rejectsEmptyAndExternalImageUrl() {
        assertThrows(BusinessException.class, () ->
                service.createStory(1L, new CreateStoryRequest("STREAK_CHECKIN", "   ", null, "WASHI_CRIMSON", Map.of())));
        assertThrows(BusinessException.class, () ->
                service.createStory(1L, new CreateStoryRequest("PHOTO", "Hi", "https://evil.example/a.jpg", "WASHI_CRIMSON", Map.of())));
    }

    @Test
    void markViewed_rejectsExpiredStory() {
        when(repository.findMeta(5L)).thenReturn(Optional.of(new StoryMeta(5L, 2L, OffsetDateTime.now().minusHours(1))));
        assertThrows(ResourceNotFoundException.class, () -> service.markViewed(5L, 1L));
    }

    @Test
    void deleteStory_blocksOtherUserIdor() {
        when(repository.findMeta(7L)).thenReturn(Optional.of(new StoryMeta(7L, 2L, OffsetDateTime.now().plusHours(10))));
        assertThrows(AccessDeniedException.class, () -> service.deleteStory(7L, 1L, false));
        service.deleteStory(7L, 2L, false);
        verify(repository).deleteStory(7L);
    }
}
