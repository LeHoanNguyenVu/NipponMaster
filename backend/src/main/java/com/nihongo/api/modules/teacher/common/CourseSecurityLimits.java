package com.nihongo.api.modules.teacher.common;

import com.nihongo.api.common.exception.BusinessException;
import com.nihongo.api.modules.social.common.SocialSecurityLimits;

import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * Hằng số giới hạn, khóa Redis và bộ xác thực tệp/URL dùng chung cho toàn bộ module Teacher LMS
 * (Khóa học, Học liệu, Lịch giảng dạy, Phòng học Online Meet, Quiz & Bài tập).
 */
public final class CourseSecurityLimits {

    private CourseSecurityLimits() {
    }

    // --- Giới hạn Upload & Nội dung ---
    public static final long MAX_MATERIAL_BYTES = 20L * 1024 * 1024;    // 20 MB cho tài liệu giảng dạy
    public static final long MAX_SUBMISSION_BYTES = 15L * 1024 * 1024;  // 15 MB cho bài nộp học viên
    public static final int MAX_COURSE_NAME_LEN = 150;
    public static final int MAX_SECTION_TITLE_LEN = 200;
    public static final int MAX_ITEM_TITLE_LEN = 250;
    public static final int MAX_REPEAT_WEEKS = 24;
    public static final int MAX_REPEAT_OCCURRENCES = 24;
    public static final long MAX_COURSE_PRICE_VND = 50_000_000L;
    public static final double PLATFORM_FEE_RATE = 0.15; // Hệ thống giữ 15%, Giảng viên nhận 85%

    // --- Rate-limit & Redis keys ---
    public static final int RL_MATERIAL_UPLOAD_MAX = 20;
    public static final long RL_MATERIAL_UPLOAD_WINDOW_SEC = 3600L;     // 20 tệp / giờ / user
    public static final int RL_REMIND_MAX = 3;
    public static final long RL_REMIND_WINDOW_SEC = 86400L;             // 3 nhắc nhở / ngày / học viên
    public static final String REDIS_MEET_TICKET_PREFIX = "meet:ticket:";
    public static final long REDIS_MEET_TICKET_TTL_SECONDS = 60L;

    private static final Set<String> BLOCKED_EXTENSIONS = Set.of(
            "html", "htm", "svg", "js", "mjs", "cjs", "exe", "dll", "bat", "cmd",
            "sh", "ps1", "vbs", "jsp", "jspx", "php", "jar", "war", "class", "msi"
    );

    private static final Pattern INTERNAL_APP_HASH = Pattern.compile(
            "^#/(meet|reading|exams|grammar|kanji|courses|beginner)(/[a-zA-Z0-9_-]{1,64})?(\\?[a-zA-Z0-9_=&-]{1,120})?$"
    );
    private static final Pattern SAFE_ROOM_CODE = Pattern.compile("^[a-zA-Z0-9_-]{4,64}$");

    public record DetectedMaterial(String extension, String contentType, String safeDisplayName) {
    }

    /**
     * Xác thực tệp tải lên cho Khóa học / Bài nộp bằng kiểm tra đuôi file + magic bytes thực tế.
     * Chặn tuyệt đối HTML/SVG/JS/EXE giả mạo đuôi tài liệu.
     */
    public static DetectedMaterial detectValidMaterial(byte[] bytes, String originalFileName, long maxBytes) {
        if (bytes == null || bytes.length == 0) {
            throw new BusinessException("Tệp tải lên trống hoặc không hợp lệ");
        }
        if (bytes.length > maxBytes) {
            long mb = Math.max(1, maxBytes / (1024 * 1024));
            throw new BusinessException("Dung lượng tệp vượt quá giới hạn " + mb + "MB");
        }

        String safeName = sanitizeFileName(originalFileName);
        String ext = extractExtension(safeName);
        if (ext.isEmpty() || BLOCKED_EXTENSIONS.contains(ext)) {
            throw new BusinessException("Định dạng tệp không được phép tải lên vì lý do bảo mật");
        }

        // 1. PDF: "%PDF-"
        if ("pdf".equals(ext)) {
            if (bytes.length >= 5 && bytes[0] == '%' && bytes[1] == 'P' && bytes[2] == 'D'
                    && bytes[3] == 'F' && bytes[4] == '-') {
                return new DetectedMaterial("pdf", "application/pdf", safeName);
            }
            throw new BusinessException("Tệp PDF không hợp lệ (sai định dạng nội dung)");
        }

        // 2. Office Open XML (DOCX / XLSX / PPTX): ZIP magic "PK\x03\x04"
        if ("docx".equals(ext) || "xlsx".equals(ext) || "pptx".equals(ext)) {
            if (bytes.length >= 4 && bytes[0] == 0x50 && bytes[1] == 0x4B
                    && bytes[2] == 0x03 && bytes[3] == 0x04) {
                String mime = switch (ext) {
                    case "docx" -> "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
                    case "xlsx" -> "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
                    default -> "application/vnd.openxmlformats-officedocument.presentationml.presentation";
                };
                return new DetectedMaterial(ext, mime, safeName);
            }
            throw new BusinessException("Tệp Office (." + ext + ") không hợp lệ");
        }

        // 3. Ảnh: JPEG / PNG / WEBP
        if ("jpg".equals(ext) || "jpeg".equals(ext) || "png".equals(ext) || "webp".equals(ext)) {
            if (bytes.length >= 12) {
                if ((bytes[0] & 0xFF) == 0xFF && (bytes[1] & 0xFF) == 0xD8 && (bytes[2] & 0xFF) == 0xFF) {
                    return new DetectedMaterial("jpg", "image/jpeg", safeName);
                }
                if ((bytes[0] & 0xFF) == 0x89 && bytes[1] == 0x50 && bytes[2] == 0x4E && bytes[3] == 0x47
                        && bytes[4] == 0x0D && bytes[5] == 0x0A && bytes[6] == 0x1A && bytes[7] == 0x0A) {
                    return new DetectedMaterial("png", "image/png", safeName);
                }
                if (bytes[0] == 'R' && bytes[1] == 'I' && bytes[2] == 'F' && bytes[3] == 'F'
                        && bytes[8] == 'W' && bytes[9] == 'E' && bytes[10] == 'B' && bytes[11] == 'P') {
                    return new DetectedMaterial("webp", "image/webp", safeName);
                }
            }
            throw new BusinessException("Tệp hình ảnh không hợp lệ (chỉ hỗ trợ JPG, PNG, WEBP)");
        }

        // 4. Audio luyện nghe / bài nộp Kaiwa: MP3 / WAV / M4A / WEBM
        if ("mp3".equals(ext)) {
            boolean isId3 = bytes.length >= 3 && bytes[0] == 'I' && bytes[1] == 'D' && bytes[2] == '3';
            boolean isMpegSync = bytes.length >= 2 && (bytes[0] & 0xFF) == 0xFF && ((bytes[1] & 0xE0) == 0xE0);
            if (isId3 || isMpegSync) {
                return new DetectedMaterial("mp3", "audio/mpeg", safeName);
            }
            throw new BusinessException("Tệp âm thanh MP3 không hợp lệ");
        }
        if ("wav".equals(ext)) {
            if (bytes.length >= 12 && bytes[0] == 'R' && bytes[1] == 'I' && bytes[2] == 'F' && bytes[3] == 'F'
                    && bytes[8] == 'W' && bytes[9] == 'A' && bytes[10] == 'V' && bytes[11] == 'E') {
                return new DetectedMaterial("wav", "audio/wav", safeName);
            }
            throw new BusinessException("Tệp âm thanh WAV không hợp lệ");
        }
        if ("m4a".equals(ext)) {
            if (bytes.length >= 8 && bytes[4] == 'f' && bytes[5] == 't' && bytes[6] == 'y' && bytes[7] == 'p') {
                return new DetectedMaterial("m4a", "audio/mp4", safeName);
            }
            throw new BusinessException("Tệp âm thanh M4A không hợp lệ");
        }
        if ("webm".equals(ext)) {
            if (bytes.length >= 4 && (bytes[0] & 0xFF) == 0x1A && (bytes[1] & 0xFF) == 0x45
                    && (bytes[2] & 0xFF) == 0xDF && (bytes[3] & 0xFF) == 0xA3) {
                return new DetectedMaterial("webm", "audio/webm", safeName);
            }
            throw new BusinessException("Tệp ghi âm WebM không hợp lệ");
        }

        // 5. Văn bản thuần (.txt): không chứa byte NUL và không giả mạo HTML/Script
        if ("txt".equals(ext)) {
            for (int i = 0; i < Math.min(bytes.length, 4096); i++) {
                if (bytes[i] == 0) {
                    throw new BusinessException("Tệp văn bản chứa dữ liệu nhị phân không hợp lệ");
                }
            }
            String head = new String(bytes, 0, Math.min(bytes.length, 512), StandardCharsets.UTF_8)
                    .trim().toLowerCase(Locale.ROOT);
            if (head.startsWith("<!doctype html") || head.startsWith("<html")
                    || head.startsWith("<script") || head.startsWith("<svg")) {
                throw new BusinessException("Không cho phép tải lên nội dung HTML/Script");
            }
            return new DetectedMaterial("txt", "text/plain; charset=utf-8", safeName);
        }

        throw new BusinessException("Chỉ hỗ trợ tệp PDF, DOCX, XLSX, PPTX, TXT, JPG, PNG, WEBP, MP3, WAV, M4A hoặc WEBM");
    }

    /**
     * Xác thực đường dẫn link ngoài (YouTube, Zoom, Google Meet, Google Drive...) hoặc link phòng Meet nội bộ.
     * Chặn tuyệt đối javascript:, data:, file: và URL có thông tin đăng nhập (user@host).
     */
    public static String validateExternalOrMeetUrl(String rawUrl, String fieldLabel) {
        if (rawUrl == null || rawUrl.isBlank()) {
            return null;
        }
        String trimmed = rawUrl.trim();
        if (trimmed.length() > 1000) {
            throw new BusinessException(fieldLabel + " quá dài (tối đa 1000 ký tự)");
        }
        if (INTERNAL_APP_HASH.matcher(trimmed).matches()) {
            return trimmed;
        }
        URI uri;
        try {
            uri = URI.create(trimmed);
        } catch (Exception e) {
            throw new BusinessException(fieldLabel + " không đúng định dạng URL");
        }
        String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
        String host = uri.getHost() == null ? "" : uri.getHost().toLowerCase(Locale.ROOT);
        if (uri.getUserInfo() != null || host.isBlank()) {
            throw new BusinessException(fieldLabel + " không hợp lệ");
        }
        boolean isHttps = "https".equals(scheme);
        boolean isLocalDevHttp = "http".equals(scheme) && ("localhost".equals(host) || "127.0.0.1".equals(host));
        if (!isHttps && !isLocalDevHttp) {
            throw new BusinessException(fieldLabel + " chỉ chấp nhận đường dẫn HTTPS hoặc phòng học nội bộ");
        }
        return trimmed;
    }

    public static String validateRoomCode(String roomCode) {
        if (roomCode == null || !SAFE_ROOM_CODE.matcher(roomCode.trim()).matches()) {
            throw new BusinessException("Mã phòng học không hợp lệ");
        }
        return roomCode.trim();
    }

    public static String validateSupabaseMaterialUrl(String rawUrl, String supabaseBaseUrl, String... allowedBuckets) {
        return SocialSecurityLimits.validateSupabasePublicUrl(rawUrl, supabaseBaseUrl, "Đường dẫn tài liệu", allowedBuckets);
    }

    public static String buildSafeStoragePath(String folder, Long classroomId, Long userId, String extension) {
        String safeFolder = (folder == null || folder.isBlank()) ? "materials"
                : folder.replaceAll("[^a-zA-Z0-9_-]", "");
        String safeExt = (extension == null ? "bin" : extension.replaceAll("[^a-zA-Z0-9]", "").toLowerCase(Locale.ROOT));
        return safeFolder + "/c" + classroomId + "/u" + userId + "/" + UUID.randomUUID() + "." + safeExt;
    }

    public static String sanitizeFileName(String originalFileName) {
        if (originalFileName == null || originalFileName.isBlank()) {
            return "file";
        }
        String base = originalFileName.replace('\\', '/');
        int lastSlash = base.lastIndexOf('/');
        if (lastSlash >= 0) {
            base = base.substring(lastSlash + 1);
        }
        String cleaned = base.replaceAll("[\\p{Cntrl}<>:\"|?*]", "").trim().replaceAll("\\s+", " ");
        if (cleaned.isEmpty()) {
            return "file";
        }
        return cleaned.length() > 120 ? cleaned.substring(0, 120) : cleaned;
    }

    public static String csvSafe(String raw) {
        if (raw == null) {
            return "\"\"";
        }
        String val = raw;
        String trimmedStart = val.stripLeading();
        if (!trimmedStart.isEmpty()) {
            char c = trimmedStart.charAt(0);
            if (c == '=' || c == '+' || c == '-' || c == '@' || c == '\t' || c == '\r' || c == '\n') {
                val = "'" + val;
            }
        }
        return "\"" + val.replace("\"", "\"\"") + "\"";
    }

    private static String extractExtension(String fileName) {
        int dot = fileName.lastIndexOf('.');
        if (dot < 0 || dot == fileName.length() - 1) {
            return "";
        }
        return fileName.substring(dot + 1).toLowerCase(Locale.ROOT);
    }
}
