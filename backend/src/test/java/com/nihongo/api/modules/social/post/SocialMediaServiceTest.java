package com.nihongo.api.modules.social.post;

import com.nihongo.api.common.exception.BusinessException;
import com.nihongo.api.common.storage.StorageService;
import com.nihongo.api.modules.social.post.SocialMediaService.UploadedMediaDto;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mock.web.MockMultipartFile;

import java.nio.charset.StandardCharsets;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class SocialMediaServiceTest {

    @Mock
    private StorageService storageService;

    @Test
    void uploadImage_validPng_uploadsWithUuidPath() throws Exception {
        SocialMediaService service = new SocialMediaService(storageService, null);
        byte[] png = new byte[]{(byte) 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 1};
        MockMultipartFile file = new MockMultipartFile("file", "../../evil.png", "image/png", png);

        when(storageService.uploadPublicFile(eq("social-media"), anyString(), eq(png), eq("image/png")))
                .thenReturn("https://bxqwarbeocbsfjieqbsq.supabase.co/storage/v1/object/public/social-media/posts/7/abc.png");

        UploadedMediaDto res = service.uploadImage(7L, file, "posts");
        assertEquals("image/png", res.contentType());
        assertEquals(png.length, res.sizeBytes());

        ArgumentCaptor<String> pathCaptor = ArgumentCaptor.forClass(String.class);
        verify(storageService).uploadPublicFile(eq("social-media"), pathCaptor.capture(), eq(png), eq("image/png"));
        assertTrue(pathCaptor.getValue().matches("^posts/7/[0-9a-f-]{36}\\.png$"));
    }

    @Test
    void uploadImage_spoofedSvgNamedAsPng_rejectedBeforeStorage() throws Exception {
        SocialMediaService service = new SocialMediaService(storageService, null);
        byte[] svg = "<svg xmlns='http://www.w3.org/2000/svg' onload='alert(1)'></svg>".getBytes(StandardCharsets.UTF_8);
        MockMultipartFile file = new MockMultipartFile("file", "avatar.png", "image/png", svg);

        assertThrows(BusinessException.class, () -> service.uploadImage(7L, file, "posts"));
        verifyNoInteractions(storageService);
    }
}
