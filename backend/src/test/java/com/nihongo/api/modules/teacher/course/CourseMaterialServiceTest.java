package com.nihongo.api.modules.teacher.course;

import com.nihongo.api.common.exception.BusinessException;
import com.nihongo.api.common.storage.StorageService;
import com.nihongo.api.modules.social.common.SocialRateLimiter;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mock.web.MockMultipartFile;

import java.nio.charset.StandardCharsets;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class CourseMaterialServiceTest {

    @Mock
    private StorageService storageService;

    @Mock
    private SocialRateLimiter rateLimiter;

    private CourseMaterialService service;

    @BeforeEach
    void setUp() {
        service = new CourseMaterialService(storageService, rateLimiter);
    }

    @Test
    void uploadCourseMaterial_uploadsValidPdfAndEnforcesRateLimit() throws Exception {
        byte[] pdf = "%PDF-1.7\ncontent".getBytes(StandardCharsets.US_ASCII);
        MockMultipartFile file = new MockMultipartFile("file", "Huong_dan_N3.pdf", "application/pdf", pdf);
        when(storageService.uploadPublicFile(eq("course-materials"), startsWith("materials/c10/u5/"), eq(pdf), eq("application/pdf")))
                .thenReturn("https://bxqwarbeocbsfjieqbsq.supabase.co/storage/v1/object/public/course-materials/materials/c10/u5/test.pdf");

        var result = service.uploadCourseMaterial(10L, 5L, file);
        assertEquals("PDF", result.fileExt());
        assertEquals("Huong_dan_N3.pdf", result.fileName());
        assertEquals(pdf.length, result.fileSizeBytes());
        verify(rateLimiter).checkLimit(eq("course_upload"), eq(5L), anyInt(), anyLong(), anyString());
    }

    @Test
    void uploadCourseMaterial_rejectsHtmlSpoofedAsPdf() {
        byte[] html = "<html><script>alert(1)</script></html>".getBytes(StandardCharsets.UTF_8);
        MockMultipartFile spoofed = new MockMultipartFile("file", "notes.pdf", "application/pdf", html);

        assertThrows(BusinessException.class, () -> service.uploadCourseMaterial(10L, 5L, spoofed));
        verifyNoInteractions(storageService);
    }
}
