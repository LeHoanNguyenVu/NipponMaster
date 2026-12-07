package com.nihongo.api.modules.social.friend;

import com.nihongo.api.common.exception.BusinessException;
import com.nihongo.api.common.exception.ResourceNotFoundException;
import com.nihongo.api.modules.social.common.SocialCacheService;
import com.nihongo.api.modules.social.common.SocialEventBroadcaster;
import com.nihongo.api.modules.social.common.SocialRateLimiter;
import com.nihongo.api.modules.social.common.SocialSecurityLimits;
import com.nihongo.api.modules.social.friend.SocialFriendDtos.*;
import com.nihongo.api.modules.social.friend.SocialFriendRepository.FriendshipRow;
import com.nihongo.api.modules.social.notification.SocialNotificationService;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

@Service
@RequiredArgsConstructor
public class SocialFriendService {

    private static final Set<String> VALID_GROUP_JLPT = Set.of("ALL", "STARTER", "N5", "N4", "N3", "N2", "N1");

    private final SocialFriendRepository repository;
    private final PresenceService presenceService;
    private final SocialNotificationService notificationService;
    private final SocialRateLimiter rateLimiter;
    private final SocialCacheService cacheService;
    private final SocialEventBroadcaster eventBroadcaster;

    @Value("${supabase.url:https://bxqwarbeocbsfjieqbsq.supabase.co}")
    private String supabaseUrl = "https://bxqwarbeocbsfjieqbsq.supabase.co";

    @Transactional(readOnly = true)
    public List<FriendUserDto> listFriends(Long userId) {
        List<FriendUserDto> friends = repository.findAcceptedFriends(userId);
        if (friends.isEmpty()) return friends;
        Set<Long> onlineIds = presenceService.getOnlineUserIds(friends.stream().map(FriendUserDto::getId).toList());
        for (FriendUserDto f : friends) {
            f.setOnline(onlineIds.contains(f.getId()));
        }
        // Sắp xếp bạn đang Online lên đầu danh sách
        friends.sort(Comparator.comparing(FriendUserDto::isOnline).reversed());
        return friends;
    }

    @Transactional(readOnly = true)
    public FriendRequestsResponseDto listRequests(Long userId) {
        List<FriendUserDto> incoming = repository.findIncomingRequests(userId);
        List<FriendUserDto> outgoing = repository.findOutgoingRequests(userId);
        return FriendRequestsResponseDto.builder()
                .incoming(incoming)
                .outgoing(outgoing)
                .build();
    }

    @Transactional(readOnly = true)
    public List<FriendUserDto> listSuggestions(Long userId, Integer limit) {
        int safeLimit = (limit == null || limit <= 0) ? 8 : Math.min(limit, 20);
        List<FriendUserDto> list = repository.findStudyBuddySuggestions(userId, safeLimit);
        Set<Long> onlineIds = presenceService.getOnlineUserIds(list.stream().map(FriendUserDto::getId).toList());
        for (FriendUserDto u : list) {
            u.setOnline(onlineIds.contains(u.getId()));
        }
        return list;
    }

    @Transactional(readOnly = true)
    public List<FriendUserDto> searchUsers(Long viewerId, String query) {
        if (query == null || query.trim().length() < 1) return List.of();
        List<FriendUserDto> results = repository.searchUsers(viewerId, query, 15);
        Set<Long> onlineIds = presenceService.getOnlineUserIds(results.stream().map(FriendUserDto::getId).toList());
        for (FriendUserDto u : results) {
            u.setOnline(onlineIds.contains(u.getId()));
        }
        return results;
    }

    @Transactional
    public void sendFriendRequest(Long requesterId, Long targetUserId) {
        if (targetUserId == null || requesterId.equals(targetUserId)) {
            throw new BusinessException("Không thể tự gửi lời mời kết bạn cho chính mình");
        }
        if (rateLimiter != null) {
            rateLimiter.checkLimit(
                    "friend_req", requesterId,
                    SocialSecurityLimits.RL_FRIEND_REQ_MAX, SocialSecurityLimits.RL_FRIEND_REQ_WINDOW_SEC,
                    "Bạn đã gửi quá nhiều lời mời kết bạn hôm nay. Vui lòng thử lại vào ngày mai."
            );
        }
        if (!repository.userExistsAndActive(targetUserId)) {
            throw new ResourceNotFoundException("Người dùng", targetUserId);
        }
        Optional<FriendshipRow> existing = repository.findFriendshipBetween(requesterId, targetUserId);
        if (existing.isPresent()) {
            FriendshipRow rel = existing.get();
            if ("BLOCKED".equals(rel.status())) {
                throw new AccessDeniedException("Không thể kết bạn với người dùng này");
            }
            if ("ACCEPTED".equals(rel.status())) {
                throw new BusinessException("Hai bạn đã là bạn bè rồi");
            }
            if ("PENDING".equals(rel.status())) {
                // Nếu đối phương đã gửi lời mời trước đó -> tự động chấp nhận kết bạn luôn!
                if (rel.addresseeId().equals(requesterId)) {
                    repository.updateFriendship(rel.id(), rel.requesterId(), rel.addresseeId(), "ACCEPTED");
                    if (notificationService != null) {
                        notificationService.notifySafely(rel.requesterId(), requesterId, "FRIEND_ACCEPTED", "USER", requesterId, null);
                    }
                    return;
                }
                throw new BusinessException("Bạn đã gửi lời mời kết bạn cho người này rồi");
            }
        }
        repository.insertFriendship(requesterId, targetUserId, "PENDING");
        if (notificationService != null) {
            notificationService.notifySafely(targetUserId, requesterId, "FRIEND_REQUEST", "USER", requesterId, null);
        }
        if (eventBroadcaster != null) {
            eventBroadcaster.sendToUser(targetUserId, "FRIEND_UPDATE", Map.of("type", "REQUEST", "fromUserId", requesterId));
        }
    }

    @Transactional
    public void acceptFriendRequest(Long currentUserId, Long requesterId) {
        FriendshipRow rel = repository.findFriendshipBetween(currentUserId, requesterId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy lời mời kết bạn"));
        if (!"PENDING".equals(rel.status()) || !rel.addresseeId().equals(currentUserId)) {
            throw new AccessDeniedException("Bạn không có quyền chấp nhận lời mời kết bạn này");
        }
        repository.updateFriendship(rel.id(), rel.requesterId(), rel.addresseeId(), "ACCEPTED");
        if (cacheService != null) {
            cacheService.evictUserConversations(currentUserId);
            cacheService.evictUserConversations(requesterId);
            cacheService.evictUserFeed(currentUserId);
            cacheService.evictUserFeed(requesterId);
        }
        if (notificationService != null) {
            notificationService.notifySafely(requesterId, currentUserId, "FRIEND_ACCEPTED", "USER", currentUserId, null);
        }
        if (eventBroadcaster != null) {
            eventBroadcaster.sendToUser(requesterId, "FRIEND_UPDATE", Map.of("type", "ACCEPTED", "byUserId", currentUserId));
        }
    }

    @Transactional
    public void removeOrCancelFriendship(Long currentUserId, Long otherUserId) {
        if (otherUserId == null || currentUserId.equals(otherUserId)) {
            throw new BusinessException("Người dùng không hợp lệ");
        }
        Optional<FriendshipRow> rel = repository.findFriendshipBetween(currentUserId, otherUserId);
        if (rel.isEmpty()) return;
        // Không cho người bị chặn tự gỡ trạng thái BLOCKED do người kia đặt
        if ("BLOCKED".equals(rel.get().status()) && !rel.get().requesterId().equals(currentUserId)) {
            throw new AccessDeniedException("Bạn không có quyền thay đổi trạng thái chặn này");
        }
        repository.deleteFriendshipBetween(currentUserId, otherUserId);
        if (cacheService != null) {
            cacheService.evictUserConversations(currentUserId);
            cacheService.evictUserConversations(otherUserId);
            cacheService.evictUserFeed(currentUserId);
            cacheService.evictUserFeed(otherUserId);
        }
    }

    @Transactional
    public void blockUser(Long currentUserId, Long targetUserId) {
        if (targetUserId == null || currentUserId.equals(targetUserId)) {
            throw new BusinessException("Không thể chặn chính mình");
        }
        if (!repository.userExistsAndActive(targetUserId)) {
            throw new ResourceNotFoundException("Người dùng", targetUserId);
        }
        Optional<FriendshipRow> existing = repository.findFriendshipBetween(currentUserId, targetUserId);
        if (existing.isPresent()) {
            FriendshipRow rel = existing.get();
            // Không cho người bị chặn ghi đè requester_id để chiếm quyền gỡ chặn (chống Block Bypass)
            if ("BLOCKED".equals(rel.status()) && !rel.requesterId().equals(currentUserId)) {
                throw new AccessDeniedException("Không thể thay đổi trạng thái chặn hiện tại");
            }
            repository.updateFriendship(rel.id(), currentUserId, targetUserId, "BLOCKED");
        } else {
            repository.insertFriendship(currentUserId, targetUserId, "BLOCKED");
        }
        if (cacheService != null) {
            cacheService.evictUserConversations(currentUserId);
            cacheService.evictUserConversations(targetUserId);
            cacheService.evictUserFeed(currentUserId);
            cacheService.evictUserFeed(targetUserId);
            cacheService.evictUserVideos(currentUserId);
            cacheService.evictUserVideos(targetUserId);
            cacheService.evictUserStories(currentUserId);
            cacheService.evictUserStories(targetUserId);
        }
    }

    @Transactional(readOnly = true)
    public UserProfileDto getUserProfile(Long targetUserId, Long viewerId) {
        UserProfileDto profile = repository.findUserProfile(targetUserId, viewerId)
                .orElseThrow(() -> new ResourceNotFoundException("Hồ sơ người dùng", targetUserId));
        if ("BLOCKED".equals(profile.getFriendshipStatus())) {
            throw new AccessDeniedException("Không thể xem trang cá nhân này");
        }
        profile.setOnline(presenceService.isOnline(targetUserId));
        return profile;
    }

    @Transactional
    public UserProfileDto updateOwnProfile(Long userId, UpdateProfileRequest req) {
        if (req == null) {
            throw new BusinessException("Dữ liệu hồ sơ không được để trống");
        }
        String coverUrl = validateOptionalSupabaseUrl(req.getCoverUrl());
        String bio = normalizeOptional(req.getBio(), 280, "Tiểu sử");
        String studyGoal = normalizeOptional(req.getStudyGoal(), 160, "Mục tiêu học tập");

        repository.upsertProfile(userId, coverUrl, bio, studyGoal);
        return getUserProfile(userId, userId);
    }

    // --- Study Groups ---

    @Transactional(readOnly = true)
    public List<StudyGroupDto> listGroups(Long viewerId, String query) {
        return repository.findGroups(viewerId, query);
    }

    @Transactional
    public StudyGroupDto createGroup(Long creatorId, CreateGroupRequest req) {
        if (req == null || req.getName() == null || req.getName().trim().isEmpty()) {
            throw new BusinessException("Tên nhóm không được để trống");
        }
        if (rateLimiter != null) {
            rateLimiter.checkLimit(
                    "study_group", creatorId,
                    SocialSecurityLimits.RL_GROUP_CREATE_MAX, SocialSecurityLimits.RL_GROUP_CREATE_WINDOW_SEC,
                    "Bạn tạo nhóm học tập quá nhanh. Vui lòng thử lại sau."
            );
        }
        String name = req.getName().trim();
        if (name.length() > 120) {
            throw new BusinessException("Tên nhóm không được vượt quá 120 ký tự");
        }
        String desc = normalizeOptional(req.getDescription(), 400, "Mô tả nhóm");
        String jlpt = (req.getJlptTag() == null || req.getJlptTag().isBlank())
                ? "ALL"
                : req.getJlptTag().trim().toUpperCase(Locale.ROOT);
        if (!VALID_GROUP_JLPT.contains(jlpt)) {
            throw new BusinessException("Cấp độ JLPT của nhóm không hợp lệ");
        }
        return repository.insertGroup(creatorId, name, desc, jlpt);
    }

    @Transactional
    public StudyGroupDto joinGroup(Long groupId, Long userId) {
        repository.findGroupById(groupId, userId)
                .orElseThrow(() -> new ResourceNotFoundException("Nhóm học", groupId));
        repository.joinGroup(groupId, userId);
        return repository.findGroupById(groupId, userId).orElseThrow();
    }

    @Transactional
    public StudyGroupDto leaveGroup(Long groupId, Long userId) {
        StudyGroupDto group = repository.findGroupById(groupId, userId)
                .orElseThrow(() -> new ResourceNotFoundException("Nhóm học", groupId));
        if (group.isOwner()) {
            throw new BusinessException("Người tạo nhóm không thể rời nhóm của chính mình");
        }
        repository.leaveGroup(groupId, userId);
        return repository.findGroupById(groupId, userId).orElseThrow();
    }

    private String normalizeOptional(String raw, int maxLen, String label) {
        if (raw == null || raw.isBlank()) return null;
        String trimmed = raw.trim();
        if (trimmed.length() > maxLen) {
            throw new BusinessException(label + " không được vượt quá " + maxLen + " ký tự");
        }
        return trimmed;
    }

    private String validateOptionalSupabaseUrl(String rawUrl) {
        if (rawUrl == null || rawUrl.isBlank()) return null;
        return SocialSecurityLimits.validateSupabasePublicUrl(rawUrl, supabaseUrl, "URL ảnh bìa", "social-media");
    }
}
