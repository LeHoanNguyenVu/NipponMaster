package com.nihongo.api.modules.social.common;

import com.nihongo.api.common.exception.BusinessException;

import java.util.UUID;

/**
 * Hằng số giới hạn, khóa Redis và bộ kiểm tra magic bytes dùng chung cho toàn bộ module Social.
 * Tập trung tại một chỗ để bảo vệ nhất quán trước XSS, Upload Bypass, Spam và IDOR.
 */
public final class SocialSecurityLimits {

    private SocialSecurityLimits() {
    }

    // --- Giới hạn độ dài văn bản ---
    public static final int MAX_POST_LENGTH = 3000;
    public static final int MAX_COMMENT_LENGTH = 1000;
    public static final int MAX_VIDEO_TITLE_LENGTH = 160;
    public static final int MAX_VIDEO_DESC_LENGTH = 500;
    public static final int MAX_VIDEO_COMMENT_LENGTH = 500;
    public static final int MAX_STORY_CAPTION_LENGTH = 280;
    public static final int MAX_CHAT_LENGTH = 1000;
    public static final int MAX_REPORT_DETAIL_LENGTH = 400;

    // --- Giới hạn Media Upload ---
    public static final int MAX_POST_IMAGES = 4;
    public static final long MAX_IMAGE_BYTES = 5L * 1024 * 1024;      // 5 MB
    public static final long MAX_VIDEO_BYTES = 30L * 1024 * 1024;     // 30 MB
    public static final long MAX_THUMBNAIL_BYTES = 1L * 1024 * 1024;  // 1 MB
    public static final int MAX_VIDEO_DURATION_SEC = 60;

    // --- Giới hạn phân trang Cursor ---
    public static final int DEFAULT_PAGE_LIMIT = 10;
    public static final int MAX_PAGE_LIMIT = 30;

    // --- Redis Key Prefixes & Rate Limits ---
    public static final String REDIS_ONLINE_PREFIX = "social:online:";
    public static final long REDIS_ONLINE_TTL_SECONDS = 90L;
    public static final String REDIS_VIDEO_VIEW_PREFIX = "social:vview:";
    public static final long REDIS_VIDEO_VIEW_TTL_SECONDS = 300L;
    public static final String REDIS_RATE_LIMIT_PREFIX = "social:rl:";

    public static final int RL_POST_MAX = 5;
    public static final long RL_POST_WINDOW_SEC = 600L;       // 5 bài / 10 phút
    public static final int RL_VIDEO_MAX = 3;
    public static final long RL_VIDEO_WINDOW_SEC = 1800L;     // 3 video / 30 phút
    public static final int RL_COMMENT_MAX = 25;
    public static final long RL_COMMENT_WINDOW_SEC = 60L;     // 25 comment / phút
    public static final int RL_CHAT_MAX = 30;
    public static final long RL_CHAT_WINDOW_SEC = 60L;        // 30 tin nhắn / phút
    public static final int RL_FRIEND_REQ_MAX = 30;
    public static final long RL_FRIEND_REQ_WINDOW_SEC = 86400L; // 30 lời mời / ngày
    public static final int RL_REPORT_MAX = 10;
    public static final long RL_REPORT_WINDOW_SEC = 3600L;    // 10 báo cáo / giờ
    public static final int RL_MEDIA_UPLOAD_MAX = 20;
    public static final long RL_MEDIA_UPLOAD_WINDOW_SEC = 600L; // 20 ảnh/media / 10 phút
    public static final int RL_STORY_MAX = 5;
    public static final long RL_STORY_WINDOW_SEC = 86400L;    // 5 story / ngày
    public static final int RL_GROUP_CREATE_MAX = 5;
    public static final long RL_GROUP_CREATE_WINDOW_SEC = 3600L; // 5 nhóm / giờ

    public record DetectedMedia(String extension, String contentType) {
    }

    /**
     * Xác thực định dạng ảnh bằng magic bytes thực tế (chặn SVG/HTML/JS giả đuôi .png/.jpg).
     */
    public static DetectedMedia detectValidImage(byte[] bytes) {
        if (bytes == null || bytes.length < 12) {
            throw new BusinessException("Tệp hình ảnh trống hoặc không hợp lệ");
        }
        if (bytes.length > MAX_IMAGE_BYTES) {
            throw new BusinessException("Dung lượng ảnh vượt quá giới hạn 5MB");
        }
        // JPEG: FF D8 FF
        if ((bytes[0] & 0xFF) == 0xFF && (bytes[1] & 0xFF) == 0xD8 && (bytes[2] & 0xFF) == 0xFF) {
            return new DetectedMedia("jpg", "image/jpeg");
        }
        // PNG: 89 50 4E 47 0D 0A 1A 0A
        if ((bytes[0] & 0xFF) == 0x89 && bytes[1] == 0x50 && bytes[2] == 0x4E && bytes[3] == 0x47
                && bytes[4] == 0x0D && bytes[5] == 0x0A && bytes[6] == 0x1A && bytes[7] == 0x0A) {
            return new DetectedMedia("png", "image/png");
        }
        // WEBP: "RIFF" .... "WEBP"
        if (bytes[0] == 'R' && bytes[1] == 'I' && bytes[2] == 'F' && bytes[3] == 'F'
                && bytes[8] == 'W' && bytes[9] == 'E' && bytes[10] == 'B' && bytes[11] == 'P') {
            return new DetectedMedia("webp", "image/webp");
        }
        throw new BusinessException("Chỉ hỗ trợ ảnh JPEG, PNG hoặc WEBP hợp lệ");
    }

    /**
     * Xác thực định dạng video ngắn bằng magic bytes thực tế (MP4 ISO Base Media / WebM EBML).
     */
    public static DetectedMedia detectValidVideo(byte[] bytes) {
        if (bytes == null || bytes.length < 12) {
            throw new BusinessException("Tệp video trống hoặc không hợp lệ");
        }
        if (bytes.length > MAX_VIDEO_BYTES) {
            throw new BusinessException("Dung lượng video vượt quá giới hạn 30MB");
        }
        // MP4: byte 4..7 là "ftyp"
        if (bytes[4] == 'f' && bytes[5] == 't' && bytes[6] == 'y' && bytes[7] == 'p') {
            return new DetectedMedia("mp4", "video/mp4");
        }
        // WebM / Matroska EBML header: 1A 45 DF A3
        if ((bytes[0] & 0xFF) == 0x1A && (bytes[1] & 0xFF) == 0x45
                && (bytes[2] & 0xFF) == 0xDF && (bytes[3] & 0xFF) == 0xA3) {
            return new DetectedMedia("webm", "video/webm");
        }
        throw new BusinessException("Chỉ hỗ trợ video định dạng MP4 hoặc WebM hợp lệ");
    }

    /**
     * Xác thực URL ảnh/video trỏ đúng Supabase Storage public bucket của hệ thống (fail-closed).
     */
    public static String validateSupabasePublicUrl(
            String rawUrl,
            String supabaseBaseUrl,
            String errorLabel,
            String... allowedBuckets
    ) {
        if (rawUrl == null || rawUrl.isBlank()) {
            throw new BusinessException(errorLabel + " không hợp lệ");
        }
        String trimmed = rawUrl.trim();
        java.net.URI uri;
        java.net.URI baseUri;
        try {
            uri = java.net.URI.create(trimmed);
            baseUri = (supabaseBaseUrl == null || supabaseBaseUrl.isBlank()) ? null : java.net.URI.create(supabaseBaseUrl.trim());
        } catch (Exception e) {
            throw new BusinessException(errorLabel + " không đúng định dạng");
        }
        String allowedHost = baseUri != null ? baseUri.getHost() : null;
        if (allowedHost == null || allowedHost.isBlank()
                || !"https".equalsIgnoreCase(uri.getScheme())
                || uri.getUserInfo() != null
                || uri.getHost() == null
                || !uri.getHost().equalsIgnoreCase(allowedHost)) {
            throw new BusinessException("Chỉ chấp nhận tệp đã tải lên hệ thống lưu trữ của NipponMaster");
        }
        String path = uri.getPath();
        if (path == null || path.contains("..")) {
            throw new BusinessException("Đường dẫn tệp lưu trữ không hợp lệ");
        }
        if (allowedBuckets != null && allowedBuckets.length > 0) {
            boolean matchesBucket = false;
            for (String b : allowedBuckets) {
                if (b != null && !b.isBlank() && path.startsWith("/storage/v1/object/public/" + b + "/")) {
                    matchesBucket = true;
                    break;
                }
            }
            if (!matchesBucket) {
                throw new BusinessException("Tệp không thuộc kho lưu trữ hợp lệ của NipponMaster");
            }
        }
        return trimmed;
    }

    /**
     * Sinh đường dẫn lưu trữ ngẫu nhiên theo UUID, không bao giờ dùng tên file gốc từ client.
     */
    public static String buildSafeStoragePath(String folder, Long userId, String extension) {
        if (folder == null || !folder.matches("^[a-z0-9_-]+$")) {
            throw new IllegalArgumentException("Thư mục lưu trữ không hợp lệ");
        }
        if (userId == null || userId <= 0) {
            throw new IllegalArgumentException("userId không hợp lệ");
        }
        if (extension == null || !extension.matches("^[a-z0-9]+$")) {
            throw new IllegalArgumentException("Đuôi tệp không hợp lệ");
        }
        return folder + "/" + userId + "/" + UUID.randomUUID() + "." + extension;
    }

    public static int clampPageLimit(Integer requested) {
        if (requested == null || requested <= 0) return DEFAULT_PAGE_LIMIT;
        return Math.min(requested, MAX_PAGE_LIMIT);
    }
}
