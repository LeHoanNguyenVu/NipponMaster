package com.nihongo.api.modules.social.post;

import com.nihongo.api.common.dto.ApiResponse;
import com.nihongo.api.modules.social.common.CursorPageDto;
import com.nihongo.api.modules.social.post.SocialPostDtos.*;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/social")
@RequiredArgsConstructor
public class SocialPostController {

    private final SocialPostService postService;

    @GetMapping("/posts")
    public ResponseEntity<ApiResponse<CursorPageDto<PostResponseDto>>> listPosts(
            Authentication authentication,
            @RequestParam(defaultValue = "ALL") String tab,
            @RequestParam(required = false) String jlpt,
            @RequestParam(required = false) String topic,
            @RequestParam(required = false) String q,
            @RequestParam(required = false) Long authorId,
            @RequestParam(required = false) Long cursor,
            @RequestParam(defaultValue = "10") Integer limit
    ) {
        Long viewerId = (Long) authentication.getPrincipal();
        CursorPageDto<PostResponseDto> page = postService.getFeed(
                viewerId, isAdmin(authentication), tab, jlpt, topic, q, authorId, cursor, limit
        );
        return ResponseEntity.ok(ApiResponse.ok("Danh sách bài viết cộng đồng", page));
    }

    @GetMapping("/posts/{id}")
    public ResponseEntity<ApiResponse<PostResponseDto>> getPost(
            Authentication authentication,
            @PathVariable Long id
    ) {
        Long viewerId = (Long) authentication.getPrincipal();
        PostResponseDto post = postService.getPostDetail(id, viewerId, isAdmin(authentication));
        return ResponseEntity.ok(ApiResponse.ok(post));
    }

    @PostMapping("/posts")
    public ResponseEntity<ApiResponse<PostResponseDto>> createPost(
            Authentication authentication,
            @RequestBody CreatePostRequest request
    ) {
        Long userId = (Long) authentication.getPrincipal();
        PostResponseDto created = postService.createPost(userId, request);
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.ok("Đăng bài thành công", created));
    }

    @PutMapping("/posts/{id}")
    public ResponseEntity<ApiResponse<PostResponseDto>> updatePost(
            Authentication authentication,
            @PathVariable Long id,
            @RequestBody UpdatePostRequest request
    ) {
        Long userId = (Long) authentication.getPrincipal();
        PostResponseDto updated = postService.updatePost(id, userId, request);
        return ResponseEntity.ok(ApiResponse.ok("Cập nhật bài viết thành công", updated));
    }

    @DeleteMapping("/posts/{id}")
    public ResponseEntity<ApiResponse<Void>> deletePost(
            Authentication authentication,
            @PathVariable Long id
    ) {
        Long userId = (Long) authentication.getPrincipal();
        postService.deletePost(id, userId, isAdmin(authentication));
        return ResponseEntity.ok(ApiResponse.ok("Đã xóa bài viết", null));
    }

    @PostMapping("/posts/{id}/furigana")
    public ResponseEntity<ApiResponse<FuriganaResponseDto>> getFurigana(
            Authentication authentication,
            @PathVariable Long id
    ) {
        Long viewerId = (Long) authentication.getPrincipal();
        FuriganaResponseDto result = postService.generateFurigana(id, viewerId, isAdmin(authentication));
        return ResponseEntity.ok(ApiResponse.ok(result));
    }

    @PutMapping("/posts/{id}/reaction")
    public ResponseEntity<ApiResponse<ReactionResultDto>> react(
            Authentication authentication,
            @PathVariable Long id,
            @RequestBody(required = false) ReactionRequest request
    ) {
        Long userId = (Long) authentication.getPrincipal();
        String type = request != null ? request.getType() : null;
        ReactionResultDto result = postService.reactToPost(id, userId, isAdmin(authentication), type);
        return ResponseEntity.ok(ApiResponse.ok("Cập nhật cảm xúc thành công", result));
    }

    @PostMapping("/posts/{id}/save")
    public ResponseEntity<ApiResponse<SaveResultDto>> toggleSave(
            Authentication authentication,
            @PathVariable Long id
    ) {
        Long userId = (Long) authentication.getPrincipal();
        SaveResultDto result = postService.toggleSavePost(id, userId, isAdmin(authentication));
        return ResponseEntity.ok(ApiResponse.ok(result.saved() ? "Đã lưu bài viết" : "Đã bỏ lưu bài viết", result));
    }

    @PostMapping("/posts/{id}/vote")
    public ResponseEntity<ApiResponse<PollSummaryDto>> votePoll(
            Authentication authentication,
            @PathVariable Long id,
            @RequestBody PollVoteRequest request
    ) {
        Long userId = (Long) authentication.getPrincipal();
        Integer optionIdx = request != null ? request.getOptionIdx() : null;
        PollSummaryDto summary = postService.votePoll(id, userId, isAdmin(authentication), optionIdx);
        return ResponseEntity.ok(ApiResponse.ok("Đã ghi nhận bình chọn", summary));
    }

    @GetMapping("/posts/{id}/comments")
    public ResponseEntity<ApiResponse<CursorPageDto<CommentDto>>> listComments(
            Authentication authentication,
            @PathVariable Long id,
            @RequestParam(required = false) Long cursor,
            @RequestParam(defaultValue = "20") Integer limit
    ) {
        Long viewerId = (Long) authentication.getPrincipal();
        CursorPageDto<CommentDto> page = postService.getComments(id, viewerId, isAdmin(authentication), cursor, limit);
        return ResponseEntity.ok(ApiResponse.ok("Danh sách bình luận", page));
    }

    @PostMapping("/posts/{id}/comments")
    public ResponseEntity<ApiResponse<CommentDto>> addComment(
            Authentication authentication,
            @PathVariable Long id,
            @RequestBody CreateCommentRequest request
    ) {
        Long userId = (Long) authentication.getPrincipal();
        CommentDto created = postService.createComment(id, userId, isAdmin(authentication), request);
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.ok("Đã gửi bình luận", created));
    }

    @DeleteMapping("/comments/{commentId}")
    public ResponseEntity<ApiResponse<Void>> deleteComment(
            Authentication authentication,
            @PathVariable Long commentId
    ) {
        Long userId = (Long) authentication.getPrincipal();
        postService.deleteComment(commentId, userId, isAdmin(authentication));
        return ResponseEntity.ok(ApiResponse.ok("Đã xóa bình luận", null));
    }

    private static boolean isAdmin(Authentication auth) {
        return auth != null && auth.getAuthorities().stream()
                .anyMatch(a -> "ROLE_ADMIN".equals(a.getAuthority()));
    }
}
