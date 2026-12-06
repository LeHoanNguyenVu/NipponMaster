package com.nihongo.api.modules.social.post;

import com.nihongo.api.common.exception.BusinessException;
import com.nihongo.api.common.storage.StorageService;
import com.nihongo.api.modules.social.common.SocialRateLimiter;
import com.nihongo.api.modules.social.common.SocialSecurityLimits;
import com.nihongo.api.modules.social.common.SocialSecurityLimits.DetectedMedia;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;

/**
 * Xử lý upload ảnh an toàn cho bài viết & story lên Supabase Storage.
 * Luôn kiểm tra magic bytes thực tế và sinh đường dẫn UUID mới.
 */
@Service
@RequiredArgsConstructor
public class SocialMediaService {

    private final StorageService storageService;

    @Autowired(required = false)
    private SocialRateLimiter rateLimiter;

    @Value("${social.media.bucket:social-media}")
    private String mediaBucket = "social-media";

    public UploadedMediaDto uploadImage(Long userId, MultipartFile file, String folder) {
        if (file == null || file.isEmpty()) {
            throw new BusinessException("Vui lòng chọn tệp hình ảnh để tải lên");
        }
        if (rateLimiter != null) {
            rateLimiter.checkLimit(
                    "media_upload", userId,
                    SocialSecurityLimits.RL_MEDIA_UPLOAD_MAX, SocialSecurityLimits.RL_MEDIA_UPLOAD_WINDOW_SEC,
                    "Bạn tải ảnh lên quá nhanh. Vui lòng thử lại sau ít phút."
            );
        }
        if (file.getSize() > SocialSecurityLimits.MAX_IMAGE_BYTES) {
            throw new BusinessException("Dung lượng ảnh vượt quá giới hạn 5MB");
        }
        byte[] bytes;
        try {
            bytes = file.getBytes();
        } catch (IOException e) {
            throw new BusinessException("Không thể đọc dữ liệu tệp hình ảnh");
        }

        DetectedMedia detected = SocialSecurityLimits.detectValidImage(bytes);
        String safeFolder = ("stories".equalsIgnoreCase(folder)) ? "stories" : "posts";
        String path = SocialSecurityLimits.buildSafeStoragePath(safeFolder, userId, detected.extension());

        try {
            String url = storageService.uploadPublicFile(mediaBucket, path, bytes, detected.contentType());
            return new UploadedMediaDto(url, detected.contentType(), bytes.length);
        } catch (IOException e) {
            throw new BusinessException("Tải ảnh lên lưu trữ thất bại, vui lòng thử lại sau");
        }
    }

    public record UploadedMediaDto(String url, String contentType, long sizeBytes) {
    }
}
