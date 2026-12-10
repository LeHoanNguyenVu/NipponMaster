package com.nihongo.api.modules.teacher.course;

import com.nihongo.api.common.exception.BusinessException;
import com.nihongo.api.common.storage.StorageService;
import com.nihongo.api.modules.social.common.SocialRateLimiter;
import com.nihongo.api.modules.teacher.common.CourseSecurityLimits;
import com.nihongo.api.modules.teacher.common.CourseSecurityLimits.DetectedMaterial;
import com.nihongo.api.modules.teacher.course.CourseDtos.UploadedMaterialDto;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;

/**
 * Tải học liệu bài giảng & bài nộp lên Supabase Storage (bucket course-materials)
 * kèm kiểm tra magic bytes, giới hạn dung lượng và rate-limit Redis.
 */
@Service
@RequiredArgsConstructor
public class CourseMaterialService {

    private final StorageService storageService;
    private final SocialRateLimiter rateLimiter;

    @Value("${teacher.materials.bucket:course-materials}")
    private String materialsBucket = "course-materials";

    public String getMaterialsBucket() {
        return materialsBucket;
    }

    public UploadedMaterialDto uploadCourseMaterial(Long classroomId, Long userId, MultipartFile file) {
        return uploadInternal(classroomId, userId, file, "materials", CourseSecurityLimits.MAX_MATERIAL_BYTES);
    }

    public UploadedMaterialDto uploadStudentSubmission(Long classroomId, Long userId, MultipartFile file) {
        return uploadInternal(classroomId, userId, file, "submissions", CourseSecurityLimits.MAX_SUBMISSION_BYTES);
    }

    private UploadedMaterialDto uploadInternal(
            Long classroomId,
            Long userId,
            MultipartFile file,
            String folder,
            long maxBytes
    ) {
        if (file == null || file.isEmpty()) {
            throw new BusinessException("Vui lòng chọn tệp để tải lên");
        }
        rateLimiter.checkLimit(
                "course_upload",
                userId,
                CourseSecurityLimits.RL_MATERIAL_UPLOAD_MAX,
                CourseSecurityLimits.RL_MATERIAL_UPLOAD_WINDOW_SEC,
                "Bạn tải tệp lên quá nhanh. Vui lòng thử lại sau ít phút."
        );
        if (file.getSize() > maxBytes) {
            long mb = Math.max(1, maxBytes / (1024 * 1024));
            throw new BusinessException("Dung lượng tệp vượt quá giới hạn " + mb + "MB");
        }

        byte[] bytes;
        try {
            bytes = file.getBytes();
        } catch (IOException e) {
            throw new BusinessException("Không thể đọc dữ liệu tệp tải lên");
        }

        DetectedMaterial detected = CourseSecurityLimits.detectValidMaterial(bytes, file.getOriginalFilename(), maxBytes);
        String storagePath = CourseSecurityLimits.buildSafeStoragePath(folder, classroomId, userId, detected.extension());

        try {
            String publicUrl = storageService.uploadPublicFile(materialsBucket, storagePath, bytes, detected.contentType());
            return new UploadedMaterialDto(
                    publicUrl,
                    detected.safeDisplayName(),
                    detected.extension().toUpperCase(),
                    detected.contentType(),
                    bytes.length
            );
        } catch (IOException e) {
            throw new BusinessException("Tải tệp lên hệ thống lưu trữ thất bại, vui lòng thử lại sau");
        }
    }
}
