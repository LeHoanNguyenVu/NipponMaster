package com.nihongo.api.modules.social.common;

import com.nihongo.api.common.exception.BusinessException;
import com.nihongo.api.modules.social.common.SocialSecurityLimits.DetectedMedia;
import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;

import static org.junit.jupiter.api.Assertions.*;

class SocialSecurityLimitsTest {

    @Test
    void detectValidImage_acceptsJpegPngWebpAndRejectsSpoofedSvgHtml() {
        byte[] jpeg = new byte[]{(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, (byte) 0xE0, 0, 0, 0, 0, 0, 0, 0, 0};
        byte[] png = new byte[]{(byte) 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0};
        byte[] webp = "RIFF1234WEBPxxxx".getBytes(StandardCharsets.US_ASCII);

        assertEquals(new DetectedMedia("jpg", "image/jpeg"), SocialSecurityLimits.detectValidImage(jpeg));
        assertEquals(new DetectedMedia("png", "image/png"), SocialSecurityLimits.detectValidImage(png));
        assertEquals(new DetectedMedia("webp", "image/webp"), SocialSecurityLimits.detectValidImage(webp));

        byte[] svgXss = "<svg onload=alert(1)></svg>".getBytes(StandardCharsets.UTF_8);
        byte[] htmlXss = "<html><script>alert(1)</script></html>".getBytes(StandardCharsets.UTF_8);
        assertThrows(BusinessException.class, () -> SocialSecurityLimits.detectValidImage(svgXss));
        assertThrows(BusinessException.class, () -> SocialSecurityLimits.detectValidImage(htmlXss));
        assertThrows(BusinessException.class, () -> SocialSecurityLimits.detectValidImage(new byte[4]));
    }

    @Test
    void detectValidVideo_acceptsMp4WebmAndRejectsDisguisedText() {
        byte[] mp4 = new byte[]{0x00, 0x00, 0x00, 0x18, 'f', 't', 'y', 'p', 'i', 's', 'o', 'm'};
        byte[] webm = new byte[]{0x1A, 0x45, (byte) 0xDF, (byte) 0xA3, 0x01, 0, 0, 0, 0, 0, 0, 0};
        byte[] fakeMp4 = "<!DOCTYPE html><body>not a video</body>".getBytes(StandardCharsets.UTF_8);

        assertEquals(new DetectedMedia("mp4", "video/mp4"), SocialSecurityLimits.detectValidVideo(mp4));
        assertEquals(new DetectedMedia("webm", "video/webm"), SocialSecurityLimits.detectValidVideo(webm));
        assertThrows(BusinessException.class, () -> SocialSecurityLimits.detectValidVideo(fakeMp4));
    }

    @Test
    void buildSafeStoragePath_enforcesUuidAndRejectsPathTraversal() {
        String path = SocialSecurityLimits.buildSafeStoragePath("posts", 42L, "jpg");
        assertTrue(path.matches("^posts/42/[0-9a-f-]{36}\\.jpg$"));

        assertThrows(IllegalArgumentException.class, () -> SocialSecurityLimits.buildSafeStoragePath("../etc", 42L, "jpg"));
        assertThrows(IllegalArgumentException.class, () -> SocialSecurityLimits.buildSafeStoragePath("posts", 42L, "jpg/../../x"));
        assertEquals(10, SocialSecurityLimits.clampPageLimit(null));
        assertEquals(30, SocialSecurityLimits.clampPageLimit(999));
    }
}
