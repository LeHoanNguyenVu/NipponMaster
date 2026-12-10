package com.nihongo.api.modules.social.notification;

import com.nihongo.api.common.dto.ApiResponse;
import com.nihongo.api.modules.social.notification.SocialNotificationDtos.NotificationItemDto;
import com.nihongo.api.modules.social.notification.SocialNotificationDtos.UnreadCountDto;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/v1/social/notifications")
@RequiredArgsConstructor
public class SocialNotificationController {

    private final SocialNotificationService notificationService;

    @GetMapping
    public ResponseEntity<ApiResponse<List<NotificationItemDto>>> list(
            Authentication auth,
            @RequestParam(defaultValue = "20") Integer limit
    ) {
        Long userId = (Long) auth.getPrincipal();
        return ResponseEntity.ok(ApiResponse.ok("Danh sách thông báo", notificationService.listNotifications(userId, limit)));
    }

    @GetMapping("/unread-count")
    public ResponseEntity<ApiResponse<UnreadCountDto>> unreadCount(Authentication auth) {
        Long userId = (Long) auth.getPrincipal();
        return ResponseEntity.ok(ApiResponse.ok(new UnreadCountDto(notificationService.getUnreadCount(userId))));
    }

    @PutMapping("/{id}/read")
    public ResponseEntity<ApiResponse<Void>> markRead(Authentication auth, @PathVariable Long id) {
        Long userId = (Long) auth.getPrincipal();
        notificationService.markAsRead(id, userId);
        return ResponseEntity.ok(ApiResponse.ok("Đã đánh dấu đã đọc", null));
    }

    @PutMapping("/read-all")
    public ResponseEntity<ApiResponse<Void>> markAllRead(Authentication auth) {
        Long userId = (Long) auth.getPrincipal();
        notificationService.markAllAsRead(userId);
        return ResponseEntity.ok(ApiResponse.ok("Đã đánh dấu tất cả là đã đọc", null));
    }
}
