package com.nihongo.api.modules.social.notification;

import com.fasterxml.jackson.core.type.TypeReference;
import com.nihongo.api.modules.social.common.SocialCacheService;
import com.nihongo.api.modules.social.common.SocialEventBroadcaster;
import com.nihongo.api.modules.social.notification.SocialNotificationDtos.NotificationItemDto;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;

@Slf4j
@Service
@RequiredArgsConstructor
public class SocialNotificationService {

    private final SocialNotificationRepository repository;
    private final SocialCacheService cacheService;
    private final SocialEventBroadcaster eventBroadcaster;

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
            if (cacheService != null) {
                cacheService.evictUserNotifications(recipientId);
            }
            if (eventBroadcaster != null) {
                eventBroadcaster.sendToUser(recipientId, "NOTIFICATION", Map.of(
                        "type", type,
                        "targetType", targetType != null ? targetType : "",
                        "targetId", targetId != null ? targetId : 0L
                ));
            }
        } catch (Exception e) {
            log.warn("Không thể ghi social notification type={} recipient={}: {}", type, recipientId, e.getMessage());
        }
    }

    @Transactional(readOnly = true)
    public List<NotificationItemDto> listNotifications(Long recipientId, Integer limit) {
        int safeLimit = (limit == null || limit <= 0) ? 20 : Math.min(limit, 50);
        if (cacheService != null) {
            return cacheService.getOrLoad(
                    cacheService.notificationsKey(recipientId, safeLimit),
                    SocialCacheService.TTL_NOTIFS_SEC,
                    new TypeReference<>() {},
                    () -> repository.findRecent(recipientId, safeLimit)
            );
        }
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
        if (cacheService != null) {
            cacheService.evictUserNotifications(recipientId);
        }
    }

    @Transactional
    public void markAllAsRead(Long recipientId) {
        repository.markAllRead(recipientId);
        if (cacheService != null) {
            cacheService.evictUserNotifications(recipientId);
        }
    }
}
