package com.nihongo.api.modules.social.friend;

import com.nihongo.api.common.dto.ApiResponse;
import com.nihongo.api.modules.social.friend.SocialFriendDtos.*;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/social")
@RequiredArgsConstructor
public class SocialFriendController {

    private final SocialFriendService friendService;
    private final PresenceService presenceService;

    @PostMapping("/presence/heartbeat")
    public ResponseEntity<ApiResponse<Map<String, Boolean>>> heartbeat(Authentication authentication) {
        Long userId = (Long) authentication.getPrincipal();
        presenceService.heartbeat(userId);
        return ResponseEntity.ok(ApiResponse.ok(Map.of("online", true)));
    }

    @GetMapping("/friends")
    public ResponseEntity<ApiResponse<List<FriendUserDto>>> listFriends(Authentication authentication) {
        Long userId = (Long) authentication.getPrincipal();
        return ResponseEntity.ok(ApiResponse.ok("Danh sách bạn bè", friendService.listFriends(userId)));
    }

    @GetMapping("/friends/requests")
    public ResponseEntity<ApiResponse<FriendRequestsResponseDto>> listRequests(Authentication authentication) {
        Long userId = (Long) authentication.getPrincipal();
        return ResponseEntity.ok(ApiResponse.ok("Lời mời kết bạn", friendService.listRequests(userId)));
    }

    @GetMapping("/friends/suggestions")
    public ResponseEntity<ApiResponse<List<FriendUserDto>>> suggestions(
            Authentication authentication,
            @RequestParam(defaultValue = "8") Integer limit
    ) {
        Long userId = (Long) authentication.getPrincipal();
        return ResponseEntity.ok(ApiResponse.ok("Gợi ý Study Buddy", friendService.listSuggestions(userId, limit)));
    }

    @GetMapping("/users/search")
    public ResponseEntity<ApiResponse<List<FriendUserDto>>> searchUsers(
            Authentication authentication,
            @RequestParam String q
    ) {
        Long viewerId = (Long) authentication.getPrincipal();
        return ResponseEntity.ok(ApiResponse.ok(friendService.searchUsers(viewerId, q)));
    }

    @PostMapping("/friends/request/{targetUserId}")
    public ResponseEntity<ApiResponse<Void>> sendRequest(
            Authentication authentication,
            @PathVariable Long targetUserId
    ) {
        Long userId = (Long) authentication.getPrincipal();
        friendService.sendFriendRequest(userId, targetUserId);
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.ok("Đã gửi lời mời kết bạn", null));
    }

    @PostMapping("/friends/accept/{requesterId}")
    public ResponseEntity<ApiResponse<Void>> acceptRequest(
            Authentication authentication,
            @PathVariable Long requesterId
    ) {
        Long userId = (Long) authentication.getPrincipal();
        friendService.acceptFriendRequest(userId, requesterId);
        return ResponseEntity.ok(ApiResponse.ok("Đã chấp nhận lời mời kết bạn", null));
    }

    @DeleteMapping("/friends/{otherUserId}")
    public ResponseEntity<ApiResponse<Void>> removeOrCancel(
            Authentication authentication,
            @PathVariable Long otherUserId
    ) {
        Long userId = (Long) authentication.getPrincipal();
        friendService.removeOrCancelFriendship(userId, otherUserId);
        return ResponseEntity.ok(ApiResponse.ok("Đã cập nhật kết nối bạn bè", null));
    }

    @PostMapping("/friends/block/{targetUserId}")
    public ResponseEntity<ApiResponse<Void>> blockUser(
            Authentication authentication,
            @PathVariable Long targetUserId
    ) {
        Long userId = (Long) authentication.getPrincipal();
        friendService.blockUser(userId, targetUserId);
        return ResponseEntity.ok(ApiResponse.ok("Đã chặn người dùng", null));
    }

    @GetMapping("/users/{userId}/profile")
    public ResponseEntity<ApiResponse<UserProfileDto>> getUserProfile(
            Authentication authentication,
            @PathVariable Long userId
    ) {
        Long viewerId = (Long) authentication.getPrincipal();
        return ResponseEntity.ok(ApiResponse.ok(friendService.getUserProfile(userId, viewerId)));
    }

    @PutMapping("/profile")
    public ResponseEntity<ApiResponse<UserProfileDto>> updateOwnProfile(
            Authentication authentication,
            @RequestBody UpdateProfileRequest request
    ) {
        Long userId = (Long) authentication.getPrincipal();
        return ResponseEntity.ok(ApiResponse.ok("Đã lưu trang cá nhân", friendService.updateOwnProfile(userId, request)));
    }

    // --- Study Groups ---

    @GetMapping("/groups")
    public ResponseEntity<ApiResponse<List<StudyGroupDto>>> listGroups(
            Authentication authentication,
            @RequestParam(required = false) String q
    ) {
        Long viewerId = (Long) authentication.getPrincipal();
        return ResponseEntity.ok(ApiResponse.ok("Danh sách nhóm học", friendService.listGroups(viewerId, q)));
    }

    @PostMapping("/groups")
    public ResponseEntity<ApiResponse<StudyGroupDto>> createGroup(
            Authentication authentication,
            @RequestBody CreateGroupRequest request
    ) {
        Long userId = (Long) authentication.getPrincipal();
        StudyGroupDto created = friendService.createGroup(userId, request);
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.ok("Đã thành lập nhóm học mới", created));
    }

    @PostMapping("/groups/{id}/join")
    public ResponseEntity<ApiResponse<StudyGroupDto>> joinGroup(
            Authentication authentication,
            @PathVariable Long id
    ) {
        Long userId = (Long) authentication.getPrincipal();
        return ResponseEntity.ok(ApiResponse.ok("Đã tham gia nhóm", friendService.joinGroup(id, userId)));
    }

    @DeleteMapping("/groups/{id}/leave")
    public ResponseEntity<ApiResponse<StudyGroupDto>> leaveGroup(
            Authentication authentication,
            @PathVariable Long id
    ) {
        Long userId = (Long) authentication.getPrincipal();
        return ResponseEntity.ok(ApiResponse.ok("Đã rời khỏi nhóm", friendService.leaveGroup(id, userId)));
    }
}
