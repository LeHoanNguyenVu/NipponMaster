package com.nihongo.api.modules.social.chat;

import com.fasterxml.jackson.core.type.TypeReference;
import com.nihongo.api.common.exception.BusinessException;
import com.nihongo.api.common.storage.StorageService;
import com.nihongo.api.modules.social.chat.SocialChatDtos.*;
import com.nihongo.api.modules.social.common.CursorPageDto;
import com.nihongo.api.modules.social.common.SocialCacheService;
import com.nihongo.api.modules.social.common.SocialEventBroadcaster;
import com.nihongo.api.modules.social.common.SocialRateLimiter;
import com.nihongo.api.modules.social.common.SocialSecurityLimits;
import com.nihongo.api.modules.social.common.SocialSecurityLimits.DetectedMedia;
import com.nihongo.api.modules.social.friend.PresenceService;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.util.*;

@Service
@RequiredArgsConstructor
public class SocialChatService {

    public static final int MAX_MESSAGE_LENGTH = 1000;
    public static final int MAX_ROOM_NAME_LENGTH = 100;
    public static final int MAX_ROOM_MEMBERS = 30;
    private static final Set<String> VALID_MEDIA_TYPES = Set.of("IMAGE", "VIDEO");

    private final SocialChatRepository repository;
    private final PresenceService presenceService;
    private final StorageService storageService;
    private final SocialRateLimiter rateLimiter;
    private final SocialCacheService cacheService;
    private final SocialEventBroadcaster eventBroadcaster;

    @Value("${supabase.url:https://bxqwarbeocbsfjieqbsq.supabase.co}")
    private String supabaseUrl = "https://bxqwarbeocbsfjieqbsq.supabase.co";

    @Value("${social.media.bucket:social-media}")
    private String imageBucket = "social-media";

    @Value("${social.video.bucket:social-videos}")
    private String videoBucket = "social-videos";

    // --- 1-1 Direct Messages ---

    @Transactional(readOnly = true)
    public List<ChatConversationDto> listConversations(Long userId) {
        List<ChatConversationDto> list = (cacheService != null)
                ? cacheService.getOrLoad(
                        cacheService.conversationsKey(userId),
                        SocialCacheService.TTL_CHAT_LIST_SEC,
                        new TypeReference<>() {},
                        () -> repository.findConversations(userId)
                )
                : repository.findConversations(userId);
        if (list.isEmpty()) return list;
        Set<Long> onlineIds = presenceService.getOnlineUserIds(list.stream().map(ChatConversationDto::getFriendId).toList());
        for (ChatConversationDto conv : list) {
            conv.setOnline(onlineIds.contains(conv.getFriendId()));
        }
        return list;
    }

    @Transactional(readOnly = true)
    public CursorPageDto<ChatMessageDto> listMessages(Long userId, Long friendId, Long cursor, Integer limit) {
        requireAcceptedFriend(userId, friendId);
        int safeLimit = (limit == null || limit <= 0) ? 30 : Math.min(limit, 50);
        return repository.findMessages(userId, friendId, cursor, safeLimit);
    }

    @Transactional
    public ChatMessageDto sendMessage(
            Long senderId,
            Long friendId,
            String rawContent,
            String rawMediaType,
            String rawMediaUrl
    ) {
        requireAcceptedFriend(senderId, friendId);
        if (rateLimiter != null) {
            rateLimiter.checkLimit(
                    "chat", senderId,
                    SocialSecurityLimits.RL_CHAT_MAX, SocialSecurityLimits.RL_CHAT_WINDOW_SEC,
                    "Bạn gửi tin nhắn quá nhanh. Vui lòng chậm lại giây lát."
            );
        }
        NormalizedMessage msg = validateMessagePayload(rawContent, rawMediaType, rawMediaUrl);
        ChatMessageDto sent = repository.insertMessage(senderId, friendId, msg.content(), msg.mediaType(), msg.mediaUrl());
        if (cacheService != null) {
            cacheService.evictUserConversations(senderId);
            cacheService.evictUserConversations(friendId);
        }
        if (eventBroadcaster != null) {
            eventBroadcaster.sendToUser(friendId, "CHAT_DM", Map.of(
                    "friendId", senderId,
                    "messageId", sent.getId()
            ));
        }
        return sent;
    }

    @Transactional
    public void markRead(Long readerId, Long friendId) {
        requireAcceptedFriend(readerId, friendId);
        repository.markRead(readerId, friendId);
        if (cacheService != null) {
            cacheService.evictUserConversations(readerId);
        }
    }

    // --- Multi-User Group Chat Rooms ---

    @Transactional(readOnly = true)
    public List<ChatRoomDto> listRooms(Long userId) {
        List<ChatRoomDto> rooms = (cacheService != null)
                ? cacheService.getOrLoad(
                        cacheService.roomsKey(userId),
                        SocialCacheService.TTL_CHAT_LIST_SEC,
                        new TypeReference<>() {},
                        () -> repository.findRoomsForUser(userId)
                )
                : repository.findRoomsForUser(userId);
        if (rooms.isEmpty()) return rooms;
        Set<Long> allMemberIds = new HashSet<>();
        for (ChatRoomDto r : rooms) {
            for (ChatRoomMemberDto m : r.getMembers()) {
                allMemberIds.add(m.getId());
            }
        }
        Set<Long> onlineIds = presenceService.getOnlineUserIds(new ArrayList<>(allMemberIds));
        for (ChatRoomDto r : rooms) {
            for (ChatRoomMemberDto m : r.getMembers()) {
                m.setOnline(onlineIds.contains(m.getId()));
            }
        }
        return rooms;
    }

    @Transactional
    public ChatRoomDto createRoom(Long creatorId, CreateChatRoomRequest req) {
        if (req == null || req.getName() == null || req.getName().trim().isEmpty()) {
            throw new BusinessException("Tên nhóm chat không được để trống");
        }
        if (rateLimiter != null) {
            rateLimiter.checkLimit(
                    "chat_room", creatorId,
                    SocialSecurityLimits.RL_GROUP_CREATE_MAX, SocialSecurityLimits.RL_GROUP_CREATE_WINDOW_SEC,
                    "Bạn tạo nhóm chat quá nhanh. Vui lòng thử lại sau."
            );
        }
        String name = req.getName().trim();
        if (name.length() > MAX_ROOM_NAME_LENGTH) {
            throw new BusinessException("Tên nhóm chat tối đa " + MAX_ROOM_NAME_LENGTH + " ký tự");
        }
        List<Long> rawIds = req.getMemberIds() == null ? List.of() : req.getMemberIds();
        LinkedHashSet<Long> distinctFriends = new LinkedHashSet<>();
        for (Long id : rawIds) {
            if (id != null && !id.equals(creatorId)) {
                distinctFriends.add(id);
            }
        }
        if (distinctFriends.isEmpty()) {
            throw new BusinessException("Vui lòng chọn ít nhất 1 người bạn để tạo nhóm chat");
        }
        if (distinctFriends.size() >= MAX_ROOM_MEMBERS) {
            throw new BusinessException("Mỗi nhóm chat tối đa " + MAX_ROOM_MEMBERS + " thành viên");
        }
        for (Long fid : distinctFriends) {
            if (!repository.areAcceptedFriends(creatorId, fid)) {
                throw new AccessDeniedException("Chỉ có thể thêm người đã kết bạn vào nhóm chat");
            }
        }

        Long roomId = repository.insertRoom(name, creatorId, new ArrayList<>(distinctFriends));
        List<Long> allMembers = new ArrayList<>(distinctFriends);
        allMembers.add(creatorId);
        if (cacheService != null) {
            cacheService.evictRoomsForUsers(allMembers);
        }
        if (eventBroadcaster != null) {
            eventBroadcaster.sendToUsers(distinctFriends, "CHAT_ROOM", Map.of("roomId", roomId, "created", true));
        }
        return listRooms(creatorId).stream()
                .filter(r -> r.getId().equals(roomId))
                .findFirst()
                .orElseThrow();
    }

    @Transactional
    public ChatRoomDto addMemberToRoom(Long roomId, Long actorId, Long targetUserId) {
        requireRoomMember(roomId, actorId);
        if (targetUserId == null || actorId.equals(targetUserId)) {
            throw new BusinessException("Thành viên không hợp lệ");
        }
        if (!repository.areAcceptedFriends(actorId, targetUserId)) {
            throw new AccessDeniedException("Chỉ có thể thêm người đã kết bạn vào nhóm chat");
        }
        if (!repository.isRoomMember(roomId, targetUserId) && repository.countRoomMembers(roomId) >= MAX_ROOM_MEMBERS) {
            throw new BusinessException("Nhóm chat đã đạt tối đa " + MAX_ROOM_MEMBERS + " thành viên");
        }
        repository.addRoomMember(roomId, targetUserId);
        List<Long> memberIds = repository.findRoomMemberIds(roomId);
        if (cacheService != null) {
            cacheService.evictRoomsForUsers(memberIds);
        }
        if (eventBroadcaster != null) {
            eventBroadcaster.sendToUser(targetUserId, "CHAT_ROOM", Map.of("roomId", roomId, "added", true));
        }
        return listRooms(actorId).stream()
                .filter(r -> r.getId().equals(roomId))
                .findFirst()
                .orElseThrow();
    }

    @Transactional
    public void leaveRoom(Long roomId, Long userId) {
        requireRoomMember(roomId, userId);
        List<Long> memberIds = repository.findRoomMemberIds(roomId);
        repository.removeRoomMember(roomId, userId);
        if (cacheService != null) {
            cacheService.evictRoomsForUsers(memberIds);
        }
    }

    @Transactional(readOnly = true)
    public CursorPageDto<ChatMessageDto> listRoomMessages(Long userId, Long roomId, Long cursor, Integer limit) {
        requireRoomMember(roomId, userId);
        int safeLimit = (limit == null || limit <= 0) ? 30 : Math.min(limit, 50);
        return repository.findRoomMessages(userId, roomId, cursor, safeLimit);
    }

    @Transactional
    public ChatMessageDto sendRoomMessage(
            Long senderId,
            Long roomId,
            String rawContent,
            String rawMediaType,
            String rawMediaUrl
    ) {
        requireRoomMember(roomId, senderId);
        if (rateLimiter != null) {
            rateLimiter.checkLimit(
                    "chat", senderId,
                    SocialSecurityLimits.RL_CHAT_MAX, SocialSecurityLimits.RL_CHAT_WINDOW_SEC,
                    "Bạn gửi tin nhắn quá nhanh. Vui lòng chậm lại giây lát."
            );
        }
        NormalizedMessage msg = validateMessagePayload(rawContent, rawMediaType, rawMediaUrl);
        ChatMessageDto sent = repository.insertRoomMessage(roomId, senderId, msg.content(), msg.mediaType(), msg.mediaUrl());
        List<Long> memberIds = repository.findRoomMemberIds(roomId);
        if (cacheService != null) {
            cacheService.evictRoomsForUsers(memberIds);
        }
        if (eventBroadcaster != null) {
            List<Long> recipients = memberIds.stream().filter(id -> !id.equals(senderId)).toList();
            eventBroadcaster.sendToUsers(recipients, "CHAT_ROOM", Map.of(
                    "roomId", roomId,
                    "senderId", senderId,
                    "messageId", sent.getId()
            ));
        }
        return sent;
    }

    @Transactional
    public void markRoomRead(Long roomId, Long userId) {
        requireRoomMember(roomId, userId);
        repository.markRoomRead(roomId, userId);
        if (cacheService != null) {
            cacheService.evictUserRooms(userId);
        }
    }

    // --- Shared Media Upload (1-1 & Group Chat) ---

    public UploadedChatMediaDto uploadChatMedia(Long userId, MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new BusinessException("Vui lòng chọn ảnh hoặc video để gửi");
        }
        if (rateLimiter != null) {
            rateLimiter.checkLimit(
                    "chat_media", userId,
                    SocialSecurityLimits.RL_MEDIA_UPLOAD_MAX, SocialSecurityLimits.RL_MEDIA_UPLOAD_WINDOW_SEC,
                    "Bạn gửi ảnh/video quá nhanh. Vui lòng thử lại sau ít phút."
            );
        }
        String contentTypeHint = file.getContentType() != null ? file.getContentType().toLowerCase(Locale.ROOT) : "";
        boolean looksLikeVideo = contentTypeHint.startsWith("video/");
        boolean looksLikeImage = contentTypeHint.startsWith("image/");

        if (looksLikeImage && file.getSize() > SocialSecurityLimits.MAX_IMAGE_BYTES) {
            throw new BusinessException("Dung lượng ảnh vượt quá giới hạn 5MB");
        }
        if (file.getSize() > SocialSecurityLimits.MAX_VIDEO_BYTES) {
            throw new BusinessException("Dung lượng video vượt quá giới hạn 30MB");
        }

        byte[] bytes;
        try {
            bytes = file.getBytes();
        } catch (IOException e) {
            throw new BusinessException("Không thể đọc tệp đính kèm");
        }

        try {
            if (looksLikeVideo) {
                DetectedMedia detected = SocialSecurityLimits.detectValidVideo(bytes);
                String path = SocialSecurityLimits.buildSafeStoragePath("chat", userId, detected.extension());
                String url = storageService.uploadPublicFile(videoBucket, path, bytes, detected.contentType());
                return new UploadedChatMediaDto(url, "VIDEO", detected.contentType(), bytes.length);
            }
            if (looksLikeImage) {
                DetectedMedia detected = SocialSecurityLimits.detectValidImage(bytes);
                String path = SocialSecurityLimits.buildSafeStoragePath("chat", userId, detected.extension());
                String url = storageService.uploadPublicFile(imageBucket, path, bytes, detected.contentType());
                return new UploadedChatMediaDto(url, "IMAGE", detected.contentType(), bytes.length);
            }
            try {
                DetectedMedia detected = SocialSecurityLimits.detectValidImage(bytes);
                String path = SocialSecurityLimits.buildSafeStoragePath("chat", userId, detected.extension());
                String url = storageService.uploadPublicFile(imageBucket, path, bytes, detected.contentType());
                return new UploadedChatMediaDto(url, "IMAGE", detected.contentType(), bytes.length);
            } catch (BusinessException imgEx) {
                DetectedMedia detected = SocialSecurityLimits.detectValidVideo(bytes);
                String path = SocialSecurityLimits.buildSafeStoragePath("chat", userId, detected.extension());
                String url = storageService.uploadPublicFile(videoBucket, path, bytes, detected.contentType());
                return new UploadedChatMediaDto(url, "VIDEO", detected.contentType(), bytes.length);
            }
        } catch (IOException e) {
            throw new BusinessException("Tải tệp đính kèm lên lưu trữ thất bại");
        }
    }

    private record NormalizedMessage(String content, String mediaType, String mediaUrl) {
    }

    private NormalizedMessage validateMessagePayload(String rawContent, String rawMediaType, String rawMediaUrl) {
        String content = rawContent == null ? "" : rawContent.trim();
        if (content.length() > MAX_MESSAGE_LENGTH) {
            throw new BusinessException("Tin nhắn không được vượt quá " + MAX_MESSAGE_LENGTH + " ký tự");
        }
        String mediaType = null;
        String mediaUrl = null;
        if (rawMediaUrl != null && !rawMediaUrl.isBlank()) {
            mediaUrl = validateSupabaseMediaUrl(rawMediaUrl);
            mediaType = (rawMediaType == null || rawMediaType.isBlank())
                    ? "IMAGE"
                    : rawMediaType.trim().toUpperCase(Locale.ROOT);
            if (!VALID_MEDIA_TYPES.contains(mediaType)) {
                throw new BusinessException("Định dạng media không hợp lệ (chỉ hỗ trợ IMAGE hoặc VIDEO)");
            }
        }
        if (content.isEmpty() && mediaUrl == null) {
            throw new BusinessException("Nội dung tin nhắn không được để trống");
        }
        return new NormalizedMessage(content, mediaType, mediaUrl);
    }

    private void requireAcceptedFriend(Long userId, Long friendId) {
        if (friendId == null || userId.equals(friendId)) {
            throw new BusinessException("Người nhận tin nhắn không hợp lệ");
        }
        if (!repository.areAcceptedFriends(userId, friendId)) {
            throw new AccessDeniedException("Chỉ có thể nhắn tin với người đã kết bạn");
        }
    }

    private void requireRoomMember(Long roomId, Long userId) {
        if (roomId == null || !repository.isRoomMember(roomId, userId)) {
            throw new AccessDeniedException("Bạn không phải là thành viên của nhóm chat này");
        }
    }

    private String validateSupabaseMediaUrl(String rawUrl) {
        return SocialSecurityLimits.validateSupabasePublicUrl(
                rawUrl, supabaseUrl, "URL tệp đính kèm", imageBucket, videoBucket
        );
    }
}
