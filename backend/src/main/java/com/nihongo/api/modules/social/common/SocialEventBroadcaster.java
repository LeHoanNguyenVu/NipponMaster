package com.nihongo.api.modules.social.common;

import jakarta.annotation.PreDestroy;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.IOException;
import java.util.Collection;
import java.util.Map;
import java.util.concurrent.*;

/**
 * Kênh đẩy sự kiện thời gian thực qua Server-Sent Events (SSE) cho Chat 1-1, Nhóm chat và Thông báo.
 * Thay thế polling 4 giây để giảm >90% lượng truy vấn DB khi có 1,000+ user online nhàn rỗi.
 *
 * shortcut: in-memory SseEmitter registry for 1 backend instance; bridge via Redis Pub/Sub when scaling >1 instance.
 */
@Slf4j
@Component
public class SocialEventBroadcaster {

    private static final long SSE_TIMEOUT_MS = 30L * 60L * 1000L; // 30 phút
    private static final int MAX_EMITTERS_PER_USER = 5;

    private final ConcurrentHashMap<Long, CopyOnWriteArrayList<SseEmitter>> emittersByUser = new ConcurrentHashMap<>();
    private final ScheduledExecutorService heartbeatScheduler;

    public SocialEventBroadcaster() {
        this.heartbeatScheduler = Executors.newSingleThreadScheduledExecutor(r -> {
            Thread t = new Thread(r, "social-sse-keepalive");
            t.setDaemon(true);
            return t;
        });
        this.heartbeatScheduler.scheduleAtFixedRate(this::sendKeepAlives, 25, 25, TimeUnit.SECONDS);
    }

    public SseEmitter subscribe(Long userId) {
        SseEmitter emitter = new SseEmitter(SSE_TIMEOUT_MS);
        CopyOnWriteArrayList<SseEmitter> list = emittersByUser.computeIfAbsent(userId, k -> new CopyOnWriteArrayList<>());

        // Giới hạn tối đa 5 kết nối SSE / user để chống rò rỉ socket khi mở nhiều tab
        while (list.size() >= MAX_EMITTERS_PER_USER) {
            SseEmitter oldest = list.remove(0);
            try {
                oldest.complete();
            } catch (Exception ignored) {
            }
        }
        list.add(emitter);

        Runnable cleanup = () -> removeEmitter(userId, emitter);
        emitter.onCompletion(cleanup);
        emitter.onTimeout(cleanup);
        emitter.onError(ex -> cleanup.run());

        try {
            emitter.send(SseEmitter.event()
                    .name("CONNECTED")
                    .data(Map.of("userId", userId, "ts", System.currentTimeMillis()), MediaType.APPLICATION_JSON));
        } catch (IOException | IllegalStateException e) {
            cleanup.run();
        }
        return emitter;
    }

    public void sendToUser(Long userId, String eventName, Object payload) {
        if (userId == null) return;
        CopyOnWriteArrayList<SseEmitter> list = emittersByUser.get(userId);
        if (list == null || list.isEmpty()) return;

        for (SseEmitter emitter : list) {
            try {
                emitter.send(SseEmitter.event()
                        .name(eventName)
                        .data(payload, MediaType.APPLICATION_JSON));
            } catch (Exception e) {
                removeEmitter(userId, emitter);
            }
        }
    }

    public void sendToUsers(Collection<Long> userIds, String eventName, Object payload) {
        if (userIds == null || userIds.isEmpty()) return;
        for (Long uid : userIds) {
            sendToUser(uid, eventName, payload);
        }
    }

    public int activeConnectionCount() {
        int total = 0;
        for (CopyOnWriteArrayList<SseEmitter> list : emittersByUser.values()) {
            total += list.size();
        }
        return total;
    }

    private void sendKeepAlives() {
        for (Map.Entry<Long, CopyOnWriteArrayList<SseEmitter>> entry : emittersByUser.entrySet()) {
            Long userId = entry.getKey();
            for (SseEmitter emitter : entry.getValue()) {
                try {
                    emitter.send(SseEmitter.event().comment("keepalive"));
                } catch (Exception e) {
                    removeEmitter(userId, emitter);
                }
            }
        }
    }

    private void removeEmitter(Long userId, SseEmitter emitter) {
        CopyOnWriteArrayList<SseEmitter> list = emittersByUser.get(userId);
        if (list != null) {
            list.remove(emitter);
            if (list.isEmpty()) {
                emittersByUser.remove(userId, list);
            }
        }
    }

    @PreDestroy
    public void shutdown() {
        heartbeatScheduler.shutdownNow();
        for (CopyOnWriteArrayList<SseEmitter> list : emittersByUser.values()) {
            for (SseEmitter emitter : list) {
                try {
                    emitter.complete();
                } catch (Exception ignored) {
                }
            }
        }
        emittersByUser.clear();
    }
}
