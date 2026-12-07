package com.nihongo.api.modules.social.video;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.nihongo.api.common.exception.BusinessException;
import com.nihongo.api.common.storage.StorageService;
import com.nihongo.api.modules.social.video.ShortVideoDtos.ShortVideoDto;
import com.nihongo.api.modules.social.video.ShortVideoDtos.VideoViewResultDto;
import com.nihongo.api.modules.social.video.ShortVideoRepository.VideoCommentMeta;
import com.nihongo.api.modules.social.video.ShortVideoRepository.VideoMeta;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.ValueOperations;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.access.AccessDeniedException;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class ShortVideoServiceTest {

    @Mock private ShortVideoRepository repository;
    @Mock private StorageService storageService;
    @Mock private StringRedisTemplate redisTemplate;
    @Mock private ValueOperations<String, String> valueOps;

    private ShortVideoService service;

    @BeforeEach
    void setUp() {
        service = new ShortVideoService(repository, storageService, redisTemplate, new ObjectMapper(), null, null, null);
    }

    @Test
    void uploadVideo_rejectsFakeMp4AndOver60Seconds() {
        byte[] fakeHtml = "<html><script>alert(1)</script></html>".getBytes(StandardCharsets.UTF_8);
        MockMultipartFile badFile = new MockMultipartFile("video", "clip.mp4", "video/mp4", fakeHtml);
        assertThrows(BusinessException.class, () ->
                service.uploadVideo(1L, badFile, null, "Test", null, 15, "N5", "KAIWA", null));

        byte[] validMp4 = new byte[]{0x00, 0x00, 0x00, 0x18, 'f', 't', 'y', 'p', 'i', 's', 'o', 'm'};
        MockMultipartFile tooLong = new MockMultipartFile("video", "long.mp4", "video/mp4", validMp4);
        assertThrows(BusinessException.class, () ->
                service.uploadVideo(1L, tooLong, null, "Too long", null, 95, "N5", "KAIWA", null));
        verifyNoInteractions(storageService);
    }

    @Test
    void uploadVideo_validMp4AndThumb_uploadsAndSaves() throws Exception {
        byte[] validMp4 = new byte[]{0x00, 0x00, 0x00, 0x18, 'f', 't', 'y', 'p', 'i', 's', 'o', 'm'};
        byte[] validJpg = new byte[]{(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, (byte) 0xE0, 0, 0, 0, 0, 0, 0, 0, 0};
        MockMultipartFile video = new MockMultipartFile("video", "jp.mp4", "video/mp4", validMp4);
        MockMultipartFile thumb = new MockMultipartFile("thumbnail", "thumb.jpg", "image/jpeg", validJpg);

        when(storageService.uploadPublicFile(eq("social-videos"), startsWith("thumbnails/7/"), eq(validJpg), eq("image/jpeg")))
                .thenReturn("https://cdn.example/thumb.jpg");
        when(storageService.uploadPublicFile(eq("social-videos"), startsWith("videos/7/"), eq(validMp4), eq("video/mp4")))
                .thenReturn("https://cdn.example/clip.mp4");
        when(repository.insertVideo(eq(7L), eq("Phát âm N5"), isNull(), eq("https://cdn.example/clip.mp4"),
                eq("https://cdn.example/thumb.jpg"), eq(20), eq("N5"), eq("PRONUNCIATION"), anyList()))
                .thenReturn(42L);
        when(repository.findVideoDetail(42L, 7L))
                .thenReturn(Optional.of(ShortVideoDto.builder().id(42L).title("Phát âm N5").build()));

        ShortVideoDto created = service.uploadVideo(7L, video, thumb, "Phát âm N5", null, 20, "N5", "PRONUNCIATION", null);
        assertEquals(42L, created.getId());
    }

    @Test
    void deleteVideoAndComment_enforcesOwnershipIdor() {
        when(repository.findVideoMeta(10L)).thenReturn(Optional.of(new VideoMeta(10L, 1L, "ACTIVE", 5L)));
        assertThrows(AccessDeniedException.class, () -> service.deleteVideo(10L, 2L, false));
        service.deleteVideo(10L, 1L, false);
        verify(repository).softDeleteVideo(10L);

        when(repository.findCommentMeta(50L)).thenReturn(Optional.of(new VideoCommentMeta(50L, 10L, 3L, 1L, "ACTIVE")));
        assertThrows(AccessDeniedException.class, () -> service.deleteComment(50L, 9L, false));
        service.deleteComment(50L, 1L, false); // chủ video được xóa comment
        verify(repository).softDeleteComment(50L, 10L);
    }

    @Test
    void recordView_deduplicatesWithRedis() {
        when(repository.findVideoMeta(11L)).thenReturn(Optional.of(new VideoMeta(11L, 1L, "ACTIVE", 10L)));
        when(redisTemplate.opsForValue()).thenReturn(valueOps);
        when(valueOps.setIfAbsent(eq("social:vview:11:5"), eq("1"), any(Duration.class)))
                .thenReturn(true, false);
        when(repository.incrementViewCount(11L)).thenReturn(11L);

        VideoViewResultDto first = service.recordView(11L, 5L);
        assertTrue(first.incremented());
        assertEquals(11L, first.viewCount());

        VideoViewResultDto second = service.recordView(11L, 5L);
        assertFalse(second.incremented());
        verify(repository, times(1)).incrementViewCount(11L);
    }
}
