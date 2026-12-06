package com.nihongo.api.modules.social.chat;

import com.nihongo.api.common.dto.ApiResponse;
import com.nihongo.api.modules.social.chat.SocialChatDtos.ChatConversationDto;
import com.nihongo.api.modules.social.chat.SocialChatDtos.ChatMessageDto;
import com.nihongo.api.modules.social.chat.SocialChatDtos.SendMessageRequest;
import com.nihongo.api.modules.social.chat.SocialChatDtos.UploadedChatMediaDto;
import com.nihongo.api.modules.social.common.CursorPageDto;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;

@RestController
@RequestMapping("/api/v1/social/chat")
@RequiredArgsConstructor
public class SocialChatController {

    private final SocialChatService chatService;

    @GetMapping("/conversations")
    public ResponseEntity<ApiResponse<List<ChatConversationDto>>> listConversations(Authentication auth) {
        Long userId = (Long) auth.getPrincipal();
        return ResponseEntity.ok(ApiResponse.ok("Danh sách hội thoại", chatService.listConversations(userId)));
    }

    @GetMapping("/messages/{friendId}")
    public ResponseEntity<ApiResponse<CursorPageDto<ChatMessageDto>>> listMessages(
            Authentication auth,
            @PathVariable Long friendId,
            @RequestParam(required = false) Long cursor,
            @RequestParam(defaultValue = "30") Integer limit
    ) {
        Long userId = (Long) auth.getPrincipal();
        return ResponseEntity.ok(ApiResponse.ok("Lịch sử tin nhắn", chatService.listMessages(userId, friendId, cursor, limit)));
    }

    @PostMapping("/messages/{friendId}")
    public ResponseEntity<ApiResponse<ChatMessageDto>> sendMessage(
            Authentication auth,
            @PathVariable Long friendId,
            @RequestBody SendMessageRequest request
    ) {
        Long userId = (Long) auth.getPrincipal();
        String content = request != null ? request.getContent() : null;
        String mediaType = request != null ? request.getMediaType() : null;
        String mediaUrl = request != null ? request.getMediaUrl() : null;
        ChatMessageDto sent = chatService.sendMessage(userId, friendId, content, mediaType, mediaUrl);
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.ok("Đã gửi tin nhắn", sent));
    }

    @PostMapping(value = "/media", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<ApiResponse<UploadedChatMediaDto>> uploadMedia(
            Authentication auth,
            @RequestPart("file") MultipartFile file
    ) {
        Long userId = (Long) auth.getPrincipal();
        UploadedChatMediaDto uploaded = chatService.uploadChatMedia(userId, file);
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.ok("Tải tệp đính kèm thành công", uploaded));
    }

    @PutMapping("/messages/{friendId}/read")
    public ResponseEntity<ApiResponse<Void>> markRead(Authentication auth, @PathVariable Long friendId) {
        Long userId = (Long) auth.getPrincipal();
        chatService.markRead(userId, friendId);
        return ResponseEntity.ok(ApiResponse.ok("Đã đánh dấu đã đọc", null));
    }
}
