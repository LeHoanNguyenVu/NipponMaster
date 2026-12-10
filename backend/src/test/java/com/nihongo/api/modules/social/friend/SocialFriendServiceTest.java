package com.nihongo.api.modules.social.friend;

import com.nihongo.api.common.exception.BusinessException;
import com.nihongo.api.modules.social.friend.SocialFriendDtos.*;
import com.nihongo.api.modules.social.friend.SocialFriendRepository.FriendshipRow;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.access.AccessDeniedException;

import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class SocialFriendServiceTest {

    @Mock private SocialFriendRepository repository;
    @Mock private PresenceService presenceService;

    private SocialFriendService service;

    @BeforeEach
    void setUp() {
        service = new SocialFriendService(repository, presenceService, null, null, null, null);
    }

    @Test
    void sendFriendRequest_blocksSelfAndBlockedUser_autoAcceptsMutual() {
        assertThrows(BusinessException.class, () -> service.sendFriendRequest(1L, 1L));

        when(repository.userExistsAndActive(2L)).thenReturn(true);
        when(repository.findFriendshipBetween(1L, 2L))
                .thenReturn(Optional.of(new FriendshipRow(10L, 2L, 1L, "BLOCKED")));
        assertThrows(AccessDeniedException.class, () -> service.sendFriendRequest(1L, 2L));

        // Nếu user 2 đã gửi lời mời trước cho user 1 -> user 1 gửi lại tự thành ACCEPTED
        when(repository.findFriendshipBetween(1L, 2L))
                .thenReturn(Optional.of(new FriendshipRow(10L, 2L, 1L, "PENDING")));
        service.sendFriendRequest(1L, 2L);
        verify(repository).updateFriendship(10L, 2L, 1L, "ACCEPTED");
    }

    @Test
    void acceptFriendRequest_onlyAddresseeCanAccept() {
        when(repository.findFriendshipBetween(1L, 2L))
                .thenReturn(Optional.of(new FriendshipRow(10L, 1L, 2L, "PENDING")));
        // User 1 là requester, không được tự accept lời mời mình gửi!
        assertThrows(AccessDeniedException.class, () -> service.acceptFriendRequest(1L, 2L));

        when(repository.findFriendshipBetween(2L, 1L))
                .thenReturn(Optional.of(new FriendshipRow(10L, 1L, 2L, "PENDING")));
        service.acceptFriendRequest(2L, 1L);
        verify(repository).updateFriendship(10L, 1L, 2L, "ACCEPTED");
    }

    @Test
    void listFriends_sortsOnlineFriendsFirst() {
        List<FriendUserDto> list = new ArrayList<>(List.of(
                FriendUserDto.builder().id(2L).fullName("Offline Friend").build(),
                FriendUserDto.builder().id(3L).fullName("Online Friend").build()
        ));
        when(repository.findAcceptedFriends(1L)).thenReturn(list);
        when(presenceService.getOnlineUserIds(List.of(2L, 3L))).thenReturn(Set.of(3L));

        List<FriendUserDto> result = service.listFriends(1L);
        assertEquals(3L, result.get(0).getId());
        assertTrue(result.get(0).isOnline());
        assertFalse(result.get(1).isOnline());
    }

    @Test
    void updateOwnProfile_rejectsExternalCoverUrl() {
        UpdateProfileRequest bad = new UpdateProfileRequest("https://evil.example/cover.png", "Bio", "N3");
        assertThrows(BusinessException.class, () -> service.updateOwnProfile(1L, bad));
    }

    @Test
    void blockUser_preventsBlockedUserFromHijackingBlockRow() {
        when(repository.userExistsAndActive(1L)).thenReturn(true);
        // User 1 đã chặn User 2 -> User 2 không được ghi đè requester_id để tự gỡ chặn
        when(repository.findFriendshipBetween(2L, 1L))
                .thenReturn(Optional.of(new FriendshipRow(99L, 1L, 2L, "BLOCKED")));

        assertThrows(AccessDeniedException.class, () -> service.blockUser(2L, 1L));
        verify(repository, never()).updateFriendship(anyLong(), eq(2L), eq(1L), anyString());
    }
}
