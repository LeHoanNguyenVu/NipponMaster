package com.nihongo.api.modules.social.post;

import com.nihongo.api.common.dto.ApiResponse;
import com.nihongo.api.modules.social.post.SocialMediaService.UploadedMediaDto;
import lombok.RequiredArgsConstructor;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/v1/social/media")
@RequiredArgsConstructor
public class SocialMediaController {

    private final SocialMediaService mediaService;

    @PostMapping(value = "/upload", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<ApiResponse<UploadedMediaDto>> uploadImage(
            Authentication authentication,
            @RequestParam("file") MultipartFile file,
            @RequestParam(value = "folder", defaultValue = "posts") String folder
    ) {
        Long userId = (Long) authentication.getPrincipal();
        UploadedMediaDto result = mediaService.uploadImage(userId, file, folder);
        return ResponseEntity.ok(ApiResponse.ok("Tải ảnh lên thành công", result));
    }
}
