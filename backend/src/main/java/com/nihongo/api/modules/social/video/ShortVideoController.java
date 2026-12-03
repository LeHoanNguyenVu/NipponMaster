package com.nihongo.api.modules.social.video;

import com.nihongo.api.common.dto.ApiResponse;
import com.nihongo.api.modules.social.common.CursorPageDto;
import com.nihongo.api.modules.social.video.ShortVideoDtos.*;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/v1/social/videos")
@RequiredArgsConstructor
public class ShortVideoController {

    private final ShortVideoService videoService;

    @GetMapping
    public ResponseEntity<ApiResponse<CursorPageDto<ShortVideoDto>>> listVideos(
            Authentication authentication,
            @RequestParam(required = false) String jlpt,
            @RequestParam(required = false) String category,
            @RequestParam(required = false) Long authorId,
            @RequestParam(required = false) Long cursor,
            @RequestParam(defaultValue = "10") Integer limit
    ) {
        Long viewerId = (Long) authentication.getPrincipal();
        CursorPageDto<ShortVideoDto> page = videoService.listVideos(viewerId, jlpt, category, authorId, cursor, limit);
        return ResponseEntity.ok(ApiResponse.ok("Danh sách thước phim học tiếng Nhật", page));
    }

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<ApiResponse<ShortVideoDto>> uploadVideo(
            Authentication authentication,
            @RequestParam("video") MultipartFile videoFile,
            @RequestParam(value = "thumbnail", required = false) MultipartFile thumbnailFile,
            @RequestParam("title") String title,
            @RequestParam(value = "description", required = false) String description,
            @RequestParam(value = "durationSec", defaultValue = "0") Integer durationSec,
            @RequestParam(value = "jlptTag", required = false) String jlptTag,
            @RequestParam(value = "category", defaultValue = "KAIWA") String category,
            @RequestParam(value = "subtitlesJson", required = false) String subtitlesJson
    ) {
        Long userId = (Long) authentication.getPrincipal();
        ShortVideoDto created = videoService.uploadVideo(
                userId, videoFile, thumbnailFile, title, description, durationSec, jlptTag, category, subtitlesJson
        );
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.ok("Đăng thước phim thành công", created));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<ApiResponse<Void>> deleteVideo(
            Authentication authentication,
            @PathVariable Long id
    ) {
        Long userId = (Long) authentication.getPrincipal();
        videoService.deleteVideo(id, userId, isAdmin(authentication));
        return ResponseEntity.ok(ApiResponse.ok("Đã xóa thước phim", null));
    }

    @PostMapping("/{id}/view")
    public ResponseEntity<ApiResponse<VideoViewResultDto>> recordView(
            Authentication authentication,
            @PathVariable Long id
    ) {
        Long userId = (Long) authentication.getPrincipal();
        return ResponseEntity.ok(ApiResponse.ok(videoService.recordView(id, userId)));
    }

    @PostMapping("/{id}/like")
    public ResponseEntity<ApiResponse<VideoLikeResultDto>> toggleLike(
            Authentication authentication,
            @PathVariable Long id
    ) {
        Long userId = (Long) authentication.getPrincipal();
        return ResponseEntity.ok(ApiResponse.ok(videoService.toggleLike(id, userId)));
    }

    @GetMapping("/{id}/comments")
    public ResponseEntity<ApiResponse<CursorPageDto<VideoCommentDto>>> listComments(
            Authentication authentication,
            @PathVariable Long id,
            @RequestParam(required = false) Long cursor,
            @RequestParam(defaultValue = "20") Integer limit
    ) {
        Long viewerId = (Long) authentication.getPrincipal();
        return ResponseEntity.ok(ApiResponse.ok(
                videoService.listComments(id, viewerId, isAdmin(authentication), cursor, limit)
        ));
    }

    @PostMapping("/{id}/comments")
    public ResponseEntity<ApiResponse<VideoCommentDto>> addComment(
            Authentication authentication,
            @PathVariable Long id,
            @RequestBody CreateVideoCommentRequest request
    ) {
        Long userId = (Long) authentication.getPrincipal();
        VideoCommentDto created = videoService.addComment(
                id, userId, isAdmin(authentication), request != null ? request.getContent() : null
        );
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.ok("Đã gửi bình luận", created));
    }

    @DeleteMapping("/comments/{commentId}")
    public ResponseEntity<ApiResponse<Void>> deleteComment(
            Authentication authentication,
            @PathVariable Long commentId
    ) {
        Long userId = (Long) authentication.getPrincipal();
        videoService.deleteComment(commentId, userId, isAdmin(authentication));
        return ResponseEntity.ok(ApiResponse.ok("Đã xóa bình luận", null));
    }

    private static boolean isAdmin(Authentication auth) {
        return auth != null && auth.getAuthorities().stream()
                .anyMatch(a -> "ROLE_ADMIN".equals(a.getAuthority()));
    }
}
