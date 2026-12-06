package com.nihongo.api.modules.social.chat;

import com.nihongo.api.common.exception.BusinessException;
import com.nihongo.api.common.storage.StorageService;
import com.nihongo.api.modules.social.chat.SocialChatDtos.ChatConversationDto;
import com.nihongo.api.modules.social.chat.SocialChatDtos.ChatMessageDto;
import com.nihongo.api.modules.social.chat.SocialChatDtos.UploadedChatMediaDto;
import com.nihongo.api.modules.social.common.CursorPageDto;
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
import java.net.URI;
import java.util.List;
import java.util.Locale;
import java.util.Set;

@Service
@RequiredArgsConstructor
public class SocialChatService {

    public static final int MAX_MESSAGE_LENGTH = 1000;
    private static final Set<String> VALID_MEDIA_TYPES = Set.of("IMAGE", "VIDEO");

    private final SocialChatRepository repository;
    private final PresenceService presenceService;
    private final StorageService storageService;

    @Value("${supabase.url:https://bxqwarbeocbsfjieqbsq.supabase.co}")
    private String supabaseUrl = "https://bxqwarbeocbsfjieqbsq.supabase.co";

    @Value("${social.media.bucket:social-media}")
    private String imageBucket = "social-media";

    @Value("${social.video.bucket:social-videos}")
    private String videoBucket = "social-videos";

    @Transactional(readOnly = true)
    public List<ChatConversationDto> listConversations(Long userId) {
        List<ChatConversationDto> list = repository.findConversations(userId);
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
        return repository.insertMessage(senderId, friendId, content, mediaType, mediaUrl);
    }

    public UploadedChatMediaDto uploadChatMedia(Long userId, MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new BusinessException("Vui lòng chọn ảnh hoặc video để gửi");
        }
        String contentTypeHint = file.getContentType() != null ? file.getContentType().toLowerCase(Locale.ROOT) : "";
        boolean looksLikeVideo = contentTypeHint.startsWith("video/");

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
            // Mặc định kiểm tra magic bytes ảnh trước; nếu không phải ảnh thì thử magic bytes video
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

    @Transactional
    public void markRead(Long readerId, Long friendId) {
        requireAcceptedFriend(readerId, friendId);
        repository.markRead(readerId, friendId);
    }

    private void requireAcceptedFriend(Long userId, Long friendId) {
        if (friendId == null || userId.equals(friendId)) {
            throw new BusinessException("Người nhận tin nhắn không hợp lệ");
        }
        if (!repository.areAcceptedFriends(userId, friendId)) {
            throw new AccessDeniedException("Chỉ có thể nhắn tin với người đã kết bạn");
        }
    }

    private String validateSupabaseMediaUrl(String rawUrl) {
        String trimmed = rawUrl.trim();
        URI uri;
        try {
            uri = URI.create(trimmed);
        } catch (Exception e) {
            throw new BusinessException("URL tệp đính kèm không hợp lệ");
        }
        String allowedHost = null;
        try {
            allowedHost = URI.create(supabaseUrl.trim()).getHost();
        } catch (Exception ignored) {}
        if (!"https".equalsIgnoreCase(uri.getScheme())
                || uri.getHost() == null
                || (allowedHost != null && !uri.getHost().equalsIgnoreCase(allowedHost))) {
            throw new BusinessException("Chỉ chấp nhận ảnh/video đã tải lên hệ thống lưu trữ của NipponMaster");
        }
        return trimmed;
    }
}
