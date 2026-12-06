package com.nihongo.api.modules.social.chat;

import com.nihongo.api.common.exception.BusinessException;
import com.nihongo.api.common.storage.StorageService;
import com.nihongo.api.modules.social.chat.SocialChatDtos.ChatMessageDto;
import com.nihongo.api.modules.social.friend.PresenceService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.access.AccessDeniedException;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class SocialChatServiceTest {

    @Mock
    private SocialChatRepository repository;
    @Mock
    private PresenceService presenceService;
    @Mock
    private StorageService storageService;

    private SocialChatService service;

    @BeforeEach
    void setUp() {
        service = new SocialChatService(repository, presenceService, storageService);
    }

    @Test
    void sendMessage_blocksNonFriendWith403() {
        when(repository.areAcceptedFriends(1L, 2L)).thenReturn(false);

        assertThrows(AccessDeniedException.class, () -> service.sendMessage(1L, 2L, "Xin chào", null, null));
        verify(repository, never()).insertMessage(any(), any(), any(), any(), any());
    }

    @Test
    void sendMessage_rejectsSelfAndBlankAndTooLongAndForeignMediaUrl() {
        assertThrows(BusinessException.class, () -> service.sendMessage(1L, 1L, "Hi", null, null));

        when(repository.areAcceptedFriends(1L, 2L)).thenReturn(true);
        assertThrows(BusinessException.class, () -> service.sendMessage(1L, 2L, "   ", null, null));
        assertThrows(BusinessException.class, () -> service.sendMessage(1L, 2L, "a".repeat(1001), null, null));
        assertThrows(BusinessException.class, () ->
                service.sendMessage(1L, 2L, "", "IMAGE", "https://evil.example.com/x.png")
        );
    }

    @Test
    void sendMessage_succeedsForTextOrSupabaseMedia() {
        when(repository.areAcceptedFriends(1L, 2L)).thenReturn(true);
        String validUrl = "https://bxqwarbeocbsfjieqbsq.supabase.co/storage/v1/object/public/social-media/chat/1/test.png";
        ChatMessageDto saved = ChatMessageDto.builder()
                .id(99L).senderId(1L).receiverId(2L).content("").mediaType("IMAGE").mediaUrl(validUrl).fromMe(true)
                .build();
        when(repository.insertMessage(1L, 2L, "", "IMAGE", validUrl)).thenReturn(saved);

        ChatMessageDto res = service.sendMessage(1L, 2L, "  ", "IMAGE", validUrl);
        assertEquals(99L, res.getId());
        assertEquals("IMAGE", res.getMediaType());
        assertEquals(validUrl, res.getMediaUrl());
    }
}
