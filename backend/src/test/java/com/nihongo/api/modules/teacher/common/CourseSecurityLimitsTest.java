package com.nihongo.api.modules.teacher.common;

import com.nihongo.api.common.exception.BusinessException;
import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;

import static org.junit.jupiter.api.Assertions.*;

class CourseSecurityLimitsTest {

    @Test
    void detectValidMaterial_acceptsPdfAndDocxByMagicBytes() {
        byte[] pdf = "%PDF-1.7\n1 0 obj\n<<>>".getBytes(StandardCharsets.US_ASCII);
        var detectedPdf = CourseSecurityLimits.detectValidMaterial(pdf, "De_cuong_N3.pdf", CourseSecurityLimits.MAX_MATERIAL_BYTES);
        assertEquals("pdf", detectedPdf.extension());
        assertEquals("application/pdf", detectedPdf.contentType());

        byte[] docx = new byte[]{0x50, 0x4B, 0x03, 0x04, 0x14, 0x00, 0x06, 0x00};
        var detectedDocx = CourseSecurityLimits.detectValidMaterial(docx, "Bai_tap_Tuan1.docx", CourseSecurityLimits.MAX_MATERIAL_BYTES);
        assertEquals("docx", detectedDocx.extension());
        assertEquals("application/vnd.openxmlformats-officedocument.wordprocessingml.document", detectedDocx.contentType());
    }

    @Test
    void detectValidMaterial_acceptsKaiwaWebmAndMp3Audio() {
        byte[] webm = new byte[]{0x1A, 0x45, (byte) 0xDF, (byte) 0xA3, 0x01, 0x00};
        var detectedWebm = CourseSecurityLimits.detectValidMaterial(webm, "kaiwa_n3.webm", CourseSecurityLimits.MAX_SUBMISSION_BYTES);
        assertEquals("webm", detectedWebm.extension());
        assertEquals("audio/webm", detectedWebm.contentType());

        byte[] mp3 = new byte[]{'I', 'D', '3', 0x04, 0x00, 0x00};
        var detectedMp3 = CourseSecurityLimits.detectValidMaterial(mp3, "listening.mp3", CourseSecurityLimits.MAX_MATERIAL_BYTES);
        assertEquals("mp3", detectedMp3.extension());
        assertEquals("audio/mpeg", detectedMp3.contentType());
    }

    @Test
    void detectValidMaterial_blocksHtmlSvgAndSpoofedPdf() {
        byte[] html = "<html><script>alert(1)</script></html>".getBytes(StandardCharsets.UTF_8);

        assertThrows(BusinessException.class, () ->
                CourseSecurityLimits.detectValidMaterial(html, "evil.html", CourseSecurityLimits.MAX_MATERIAL_BYTES));
        assertThrows(BusinessException.class, () ->
                CourseSecurityLimits.detectValidMaterial(html, "evil.svg", CourseSecurityLimits.MAX_MATERIAL_BYTES));
        assertThrows(BusinessException.class, () ->
                CourseSecurityLimits.detectValidMaterial(html, "spoofed.pdf", CourseSecurityLimits.MAX_MATERIAL_BYTES));
        assertThrows(BusinessException.class, () ->
                CourseSecurityLimits.detectValidMaterial(html, "spoofed.txt", CourseSecurityLimits.MAX_MATERIAL_BYTES));
    }

    @Test
    void detectValidMaterial_rejectsOversizedFile() {
        byte[] smallPdf = "%PDF-1.4\nhello".getBytes(StandardCharsets.US_ASCII);
        assertThrows(BusinessException.class, () ->
                CourseSecurityLimits.detectValidMaterial(smallPdf, "big.pdf", 4));
    }

    @Test
    void validateExternalOrMeetUrl_allowsHttpsAndInternalMeetAndBlocksJavascript() {
        assertNull(CourseSecurityLimits.validateExternalOrMeetUrl("   ", "Link phòng học"));
        assertEquals("#/meet/nippon-n3-abc123",
                CourseSecurityLimits.validateExternalOrMeetUrl("#/meet/nippon-n3-abc123", "Link phòng học"));
        assertEquals("#/reading/42",
                CourseSecurityLimits.validateExternalOrMeetUrl("#/reading/42", "Đường dẫn liên kết"));
        assertEquals("#/exams/7",
                CourseSecurityLimits.validateExternalOrMeetUrl("#/exams/7", "Đường dẫn liên kết"));
        assertEquals("#/grammar",
                CourseSecurityLimits.validateExternalOrMeetUrl("#/grammar", "Đường dẫn liên kết"));
        assertEquals("https://meet.google.com/abc-defg-hij",
                CourseSecurityLimits.validateExternalOrMeetUrl("https://meet.google.com/abc-defg-hij", "Link phòng học"));

        assertThrows(BusinessException.class, () ->
                CourseSecurityLimits.validateExternalOrMeetUrl("javascript:alert(1)", "Link phòng học"));
        assertThrows(BusinessException.class, () ->
                CourseSecurityLimits.validateExternalOrMeetUrl("data:text/html,<script>alert(1)</script>", "Link phòng học"));
        assertThrows(BusinessException.class, () ->
                CourseSecurityLimits.validateExternalOrMeetUrl("https://user:pass@evil.com/phish", "Link phòng học"));
    }

    @Test
    void sanitizeFileName_stripsPathTraversal() {
        assertEquals("notes.pdf", CourseSecurityLimits.sanitizeFileName("../../etc/passwd/notes.pdf"));
        assertEquals("file.docx", CourseSecurityLimits.sanitizeFileName("C:\\Windows\\Temp\\file.docx"));
    }
}
