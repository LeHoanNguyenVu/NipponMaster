package com.nihongo.api.modules.social.notification;

import com.nihongo.api.modules.social.notification.SocialNotificationDtos.NotificationItemDto;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

@Slf4j
@Service
@RequiredArgsConstructor
public class SocialNotificationService {

    private final SocialNotificationRepository repository;

    /**
     * Ghi thông báo tương tác an toàn: luôn bỏ qua tự thông báo (actor == recipient)
     * và không bao giờ làm hỏng nghiệp vụ chính nếu gặp lỗi phụ.
     */
    public void notifySafely(
            Long recipientId,
            Long actorId,
            String type,
            String targetType,
            Long targetId,
            String previewText
    ) {
        if (recipientId == null || actorId == null || recipientId.equals(actorId)) {
            return;
        }
        String trimmed = previewText == null ? null : previewText.trim();
        if (trimmed != null && trimmed.length() > 155) {
            trimmed = trimmed.substring(0, 152) + "...";
        }
        try {
            repository.insert(recipientId, actorId, type, targetType, targetId, trimmed);
        } catch (Exception e) {
            log.warn("Không thể ghi social notification type={} recipient={}: {}", type, recipientId, e.getMessage());
        }
    }

    @Transactional(readOnly = true)
    public List<NotificationItemDto> listNotifications(Long recipientId, Integer limit) {
        int safeLimit = (limit == null || limit <= 0) ? 20 : Math.min(limit, 50);
        return repository.findRecent(recipientId, safeLimit);
    }

    @Transactional(readOnly = true)
    public int getUnreadCount(Long recipientId) {
        return repository.countUnread(recipientId);
    }

    @Transactional
    public void markAsRead(Long notificationId, Long recipientId) {
        if (notificationId == null) return;
        repository.markRead(notificationId, recipientId);
    }

    @Transactional
    public void markAllAsRead(Long recipientId) {
        repository.markAllRead(recipientId);
    }
}
