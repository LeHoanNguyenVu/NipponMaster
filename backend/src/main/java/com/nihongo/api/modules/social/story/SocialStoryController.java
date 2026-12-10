package com.nihongo.api.modules.social.story;

import com.nihongo.api.common.dto.ApiResponse;
import com.nihongo.api.modules.social.story.SocialStoryService.CreateStoryRequest;
import com.nihongo.api.modules.social.story.SocialStoryService.StoryDto;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/social/stories")
@RequiredArgsConstructor
public class SocialStoryController {

    private final SocialStoryService storyService;

    @GetMapping
    public ResponseEntity<ApiResponse<List<StoryDto>>> listStories(Authentication authentication) {
        Long viewerId = (Long) authentication.getPrincipal();
        return ResponseEntity.ok(ApiResponse.ok("Tin check-in 24h", storyService.listActiveStories(viewerId)));
    }

    @PostMapping
    public ResponseEntity<ApiResponse<StoryDto>> createStory(
            Authentication authentication,
            @RequestBody CreateStoryRequest request
    ) {
        Long userId = (Long) authentication.getPrincipal();
        StoryDto created = storyService.createStory(userId, request);
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.ok("Đã đăng tin check-in 24h", created));
    }

    @PostMapping("/{id}/view")
    public ResponseEntity<ApiResponse<Map<String, Object>>> markViewed(
            Authentication authentication,
            @PathVariable Long id
    ) {
        Long userId = (Long) authentication.getPrincipal();
        return ResponseEntity.ok(ApiResponse.ok(storyService.markViewed(id, userId)));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<ApiResponse<Void>> deleteStory(
            Authentication authentication,
            @PathVariable Long id
    ) {
        Long userId = (Long) authentication.getPrincipal();
        boolean isAdmin = authentication.getAuthorities().stream()
                .anyMatch(a -> "ROLE_ADMIN".equals(a.getAuthority()));
        storyService.deleteStory(id, userId, isAdmin);
        return ResponseEntity.ok(ApiResponse.ok("Đã xóa tin 24h", null));
    }
}
