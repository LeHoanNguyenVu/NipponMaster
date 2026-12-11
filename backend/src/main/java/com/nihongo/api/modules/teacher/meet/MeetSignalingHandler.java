package com.nihongo.api.modules.teacher.meet;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.nihongo.api.modules.teacher.meet.MeetTicketStore.TicketPayload;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.TextWebSocketHandler;

import java.io.IOException;
import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * WebSocket Signaling Server cho Phòng học Online (WebRTC Mesh + Chat + Host Controls + Auto-Attendance).
 * Endpoint: /ws/meet/{roomCode}?ticket={oneTimeTicket}
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class MeetSignalingHandler extends TextWebSocketHandler {

    private static final Set<String> ALLOWED_REACTIONS = Set.of("👍", "👏", "❤️", "😂", "❓", "🔥");
    private static final int MAX_PEERS_PER_ROOM = 30;
    private static final int MAX_PAYLOAD_CHARS = 65_536;
    private static final int MAX_CHAT_PER_MIN = 20;
    private static final int MAX_REACTIONS_PER_MIN = 15;

    private final MeetTicketStore ticketStore;
    private final MeetRepository meetRepository;
    private final ObjectMapper mapper = new ObjectMapper();

    // roomCode -> (sessionId -> PeerState)
    private final Map<String, Map<String, PeerState>> rooms = new ConcurrentHashMap<>();

    static final class PeerState {
        final WebSocketSession session;
        final Long roomId;
        final String roomCode;
        final Long userId;
        final String fullName;
        final String avatarUrl;
        final boolean isHost;
        final Instant connectedAt;
        final AtomicBoolean leaveRecorded = new AtomicBoolean(false);
        final Deque<Long> chatTimestamps = new ArrayDeque<>();
        final Deque<Long> reactionTimestamps = new ArrayDeque<>();
        volatile boolean micOn = false;
        volatile boolean camOn = false;
        volatile boolean screenSharing = false;
        volatile boolean handRaised = false;

        PeerState(WebSocketSession session, TicketPayload t) {
            this.session = session;
            this.roomId = t.roomId();
            this.roomCode = t.roomCode();
            this.userId = t.userId();
            this.fullName = (t.fullName() != null && !t.fullName().isBlank()) ? t.fullName() : "Người tham gia";
            this.avatarUrl = t.avatarUrl();
            this.isHost = t.isHost();
            this.connectedAt = Instant.now();
        }

        synchronized boolean allowAction(Deque<Long> bucket, int maxPerMinute) {
            long now = System.currentTimeMillis();
            long cutoff = now - 60_000L;
            while (!bucket.isEmpty() && bucket.peekFirst() < cutoff) {
                bucket.pollFirst();
            }
            if (bucket.size() >= maxPerMinute) {
                return false;
            }
            bucket.addLast(now);
            return true;
        }

        Map<String, Object> toPublicMap() {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("peerId", session.getId());
            m.put("userId", userId);
            m.put("fullName", fullName);
            m.put("avatarUrl", avatarUrl);
            m.put("isHost", isHost);
            m.put("micOn", micOn);
            m.put("camOn", camOn);
            m.put("screenSharing", screenSharing);
            m.put("handRaised", handRaised);
            return m;
        }
    }

    public int countActivePeers(String roomCode) {
        Map<String, PeerState> room = rooms.get(roomCode);
        return room == null ? 0 : room.size();
    }

    public void closeRoomForAll(String roomCode) {
        Map<String, PeerState> room = rooms.remove(roomCode);
        if (room == null) return;
        for (PeerState peer : room.values()) {
            sendJson(peer.session, Map.of("type", "ROOM_ENDED", "reason", "Giảng viên đã kết thúc buổi học."));
            try {
                peer.session.close(CloseStatus.NORMAL);
            } catch (IOException ignored) {
            }
            recordPeerLeaveSafe(peer);
        }
    }

    @Override
    public void afterConnectionEstablished(WebSocketSession session) throws Exception {
        String roomCode = extractRoomCode(session.getUri());
        String ticket = extractQueryParam(session.getUri(), "ticket");

        Optional<TicketPayload> payloadOpt = ticketStore.consume(ticket, roomCode);
        if (payloadOpt.isEmpty()) {
            sendJson(session, Map.of("type", "ERROR", "message", "Phiên kết nối không hợp lệ hoặc đã hết hạn."));
            session.close(CloseStatus.POLICY_VIOLATION);
            return;
        }

        TicketPayload t = payloadOpt.get();
        String roomStatus = null;
        try {
            roomStatus = meetRepository.findRoomStatus(t.roomId());
        } catch (Exception ignored) {
        }
        if ("ENDED".equalsIgnoreCase(roomStatus)) {
            sendJson(session, Map.of("type", "ROOM_ENDED", "reason", "Buổi học trực tuyến này đã kết thúc."));
            session.close(CloseStatus.NORMAL);
            return;
        }

        PeerState peer = new PeerState(session, t);
        List<Map<String, Object>> existingPeers = new ArrayList<>();
        AtomicBoolean roomFull = new AtomicBoolean(false);

        rooms.compute(roomCode, (k, existingMap) -> {
            Map<String, PeerState> map = existingMap != null ? existingMap : new ConcurrentHashMap<>();
            if (map.size() >= MAX_PEERS_PER_ROOM) {
                roomFull.set(true);
                return map;
            }
            map.values().forEach(p -> existingPeers.add(p.toPublicMap()));
            map.put(session.getId(), peer);
            return map;
        });

        if (roomFull.get()) {
            sendJson(session, Map.of("type", "ERROR", "message", "Phòng học đã đạt giới hạn 30 người tham gia."));
            session.close(CloseStatus.POLICY_VIOLATION);
            return;
        }
        session.getAttributes().put("peer", peer);

        try {
            meetRepository.recordJoin(t.roomId(), t.userId(), t.isHost());
        } catch (Exception e) {
            log.warn("Could not record meeting join for room {}: {}", roomCode, e.getMessage());
        }

        sendJson(session, Map.of(
                "type", "ROOM_STATE",
                "selfPeerId", session.getId(),
                "peers", existingPeers
        ));

        // Thông báo cho các peer cũ biết có thành viên mới vào phòng
        broadcastExcept(roomCode, session.getId(), Map.of(
                "type", "PEER_JOINED",
                "peer", peer.toPublicMap()
        ));
    }

    @Override
    protected void handleTextMessage(WebSocketSession session, TextMessage message) {
        PeerState sender = (PeerState) session.getAttributes().get("peer");
        if (sender == null) return;
        String payloadStr = message.getPayload();
        if (payloadStr.length() > MAX_PAYLOAD_CHARS) {
            return;
        }

        JsonNode root;
        try {
            root = mapper.readTree(payloadStr);
        } catch (Exception e) {
            return;
        }
        String type = root.path("type").asText("");
        Map<String, PeerState> roomPeers = rooms.get(sender.roomCode);
        if (roomPeers == null) return;

        switch (type) {
            case "OFFER", "ANSWER", "ICE_CANDIDATE" -> {
                String targetPeerId = root.path("targetPeerId").asText("");
                PeerState target = roomPeers.get(targetPeerId);
                if (target != null) {
                    Map<String, Object> relay = new LinkedHashMap<>();
                    relay.put("type", type);
                    relay.put("fromPeerId", session.getId());
                    relay.put("fromUserId", sender.userId);
                    if (root.has("sdp")) relay.put("sdp", root.get("sdp"));
                    if (root.has("candidate")) relay.put("candidate", root.get("candidate"));
                    sendJson(target.session, relay);
                }
            }
            case "MEDIA_STATE" -> {
                sender.micOn = root.path("micOn").asBoolean(sender.micOn);
                sender.camOn = root.path("camOn").asBoolean(sender.camOn);
                sender.screenSharing = root.path("screenSharing").asBoolean(sender.screenSharing);
                broadcastAll(sender.roomCode, Map.of(
                        "type", "MEDIA_STATE",
                        "peerId", session.getId(),
                        "userId", sender.userId,
                        "micOn", sender.micOn,
                        "camOn", sender.camOn,
                        "screenSharing", sender.screenSharing
                ));
            }
            case "RAISE_HAND" -> {
                sender.handRaised = root.path("raised").asBoolean(false);
                broadcastAll(sender.roomCode, Map.of(
                        "type", "RAISE_HAND",
                        "peerId", session.getId(),
                        "userId", sender.userId,
                        "fullName", sender.fullName,
                        "raised", sender.handRaised
                ));
            }
            case "REACTION" -> {
                if (!sender.allowAction(sender.reactionTimestamps, MAX_REACTIONS_PER_MIN)) {
                    return;
                }
                String emoji = root.path("emoji").asText("");
                if (ALLOWED_REACTIONS.contains(emoji)) {
                    broadcastAll(sender.roomCode, Map.of(
                            "type", "REACTION",
                            "peerId", session.getId(),
                            "userId", sender.userId,
                            "fullName", sender.fullName,
                            "emoji", emoji
                    ));
                }
            }
            case "CHAT" -> {
                if (!sender.allowAction(sender.chatTimestamps, MAX_CHAT_PER_MIN)) {
                    sendJson(session, Map.of("type", "ERROR", "message", "Bạn đang gửi tin nhắn quá nhanh, vui lòng chờ giây lát."));
                    return;
                }
                String rawText = root.path("content").asText("").trim();
                if (!rawText.isEmpty()) {
                    String safeText = rawText.length() > 1000 ? rawText.substring(0, 1000) : rawText;
                    Long msgId = null;
                    try {
                        msgId = meetRepository.insertChatMessage(sender.roomId, sender.userId, safeText);
                    } catch (Exception e) {
                        log.warn("Failed to persist meet chat: {}", e.getMessage());
                    }
                    broadcastAll(sender.roomCode, Map.of(
                            "type", "CHAT",
                            "id", msgId != null ? msgId : System.currentTimeMillis(),
                            "senderId", sender.userId,
                            "senderName", sender.fullName,
                            "isHost", sender.isHost,
                            "content", safeText,
                            "createdAt", Instant.now().toString()
                    ));
                }
            }
            case "HOST_ACTION" -> {
                if (!sender.isHost) {
                    sendJson(session, Map.of("type", "ERROR", "message", "Chỉ giảng viên chủ phòng mới có quyền này."));
                    return;
                }
                String action = root.path("action").asText("");
                String targetPeerId = root.path("targetPeerId").asText("");
                PeerState target = roomPeers.get(targetPeerId);
                if ("MUTE_USER".equals(action) && target != null) {
                    target.micOn = false;
                    sendJson(target.session, Map.of("type", "HOST_MUTED", "by", sender.fullName));
                    broadcastAll(sender.roomCode, Map.of(
                            "type", "MEDIA_STATE",
                            "peerId", target.session.getId(),
                            "userId", target.userId,
                            "micOn", false,
                            "camOn", target.camOn,
                            "screenSharing", target.screenSharing
                    ));
                } else if ("KICK_USER".equals(action) && target != null && !target.isHost) {
                    ticketStore.banUser(sender.roomId, target.userId);
                    sendJson(target.session, Map.of("type", "KICKED", "reason", "Bạn đã được mời ra khỏi phòng học."));
                    try {
                        target.session.close(CloseStatus.NORMAL);
                    } catch (IOException ignored) {
                    }
                }
            }
            default -> {
                // Bỏ qua thông điệp không rõ
            }
        }
    }

    @Override
    public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
        PeerState peer = (PeerState) session.getAttributes().get("peer");
        if (peer == null) return;

        AtomicBoolean shouldBroadcast = new AtomicBoolean(false);
        rooms.computeIfPresent(peer.roomCode, (k, map) -> {
            map.remove(session.getId());
            if (map.isEmpty()) {
                return null;
            }
            shouldBroadcast.set(true);
            return map;
        });

        if (shouldBroadcast.get()) {
            broadcastAll(peer.roomCode, Map.of(
                    "type", "PEER_LEFT",
                    "peerId", session.getId(),
                    "userId", peer.userId
            ));
        }
        recordPeerLeaveSafe(peer);
    }

    private void recordPeerLeaveSafe(PeerState peer) {
        if (!peer.leaveRecorded.compareAndSet(false, true)) {
            return;
        }
        try {
            int sec = (int) Math.max(1, Duration.between(peer.connectedAt, Instant.now()).toSeconds());
            meetRepository.recordLeave(peer.roomId, peer.userId, sec);
        } catch (Exception e) {
            log.debug("Could not record meeting leave: {}", e.getMessage());
        }
    }

    private void broadcastAll(String roomCode, Map<String, Object> payload) {
        broadcastExcept(roomCode, null, payload);
    }

    private void broadcastExcept(String roomCode, String skipSessionId, Map<String, Object> payload) {
        Map<String, PeerState> roomPeers = rooms.get(roomCode);
        if (roomPeers == null) return;
        for (PeerState p : roomPeers.values()) {
            if (skipSessionId != null && skipSessionId.equals(p.session.getId())) continue;
            sendJson(p.session, payload);
        }
    }

    private void sendJson(WebSocketSession session, Map<String, Object> payload) {
        if (session == null || !session.isOpen()) return;
        try {
            String json = mapper.writeValueAsString(payload);
            synchronized (session) {
                if (session.isOpen()) {
                    session.sendMessage(new TextMessage(json));
                }
            }
        } catch (Exception ignored) {
        }
    }

    private static String extractRoomCode(URI uri) {
        if (uri == null || uri.getPath() == null) return "";
        String[] parts = uri.getPath().split("/");
        return parts.length == 0 ? "" : parts[parts.length - 1];
    }

    private static String extractQueryParam(URI uri, String key) {
        if (uri == null || uri.getRawQuery() == null) return null;
        for (String pair : uri.getRawQuery().split("&")) {
            int idx = pair.indexOf('=');
            if (idx > 0 && key.equals(pair.substring(0, idx))) {
                return URLDecoder.decode(pair.substring(idx + 1), StandardCharsets.UTF_8);
            }
        }
        return null;
    }
}
