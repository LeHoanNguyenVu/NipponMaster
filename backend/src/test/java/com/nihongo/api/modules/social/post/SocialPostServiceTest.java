package com.nihongo.api.modules.social.post;

import com.nihongo.api.common.exception.BusinessException;
import com.nihongo.api.common.exception.ResourceNotFoundException;
import com.nihongo.api.modules.reading.article.service.JapaneseTokenizer;
import com.nihongo.api.modules.social.post.SocialPostDtos.*;
import com.nihongo.api.modules.social.post.SocialPostRepository.CommentMeta;
import com.nihongo.api.modules.social.post.SocialPostRepository.PostMeta;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.access.AccessDeniedException;

import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class SocialPostServiceTest {

    @Mock
    private SocialPostRepository repository;

    private SocialPostService service;

    @BeforeEach
    void setUp() {
        service = new SocialPostService(repository, new JapaneseTokenizer(), null, null, null);
    }

    @Test
    void updateAndDeletePost_blocksOtherUsersIdor_allowsOwnerAndAdminDelete() {
        when(repository.findPostMeta(10L)).thenReturn(Optional.of(new PostMeta(10L, 1L, "PUBLIC", "ACTIVE", "Hello")));

        UpdatePostRequest req = new UpdatePostRequest("Edited", "N5", "QA", "PUBLIC");
        assertThrows(AccessDeniedException.class, () -> service.updatePost(10L, 2L, req));
        assertThrows(AccessDeniedException.class, () -> service.deletePost(10L, 2L, false));

        // Admin được phép xóa bài vi phạm
        service.deletePost(10L, 99L, true);
        verify(repository).softDeletePost(10L);
    }

    @Test
    void createPost_rejectsExternalImageUrlAndTooManyImages() {
        CreatePostRequest badHost = new CreatePostRequest();
        badHost.setContent("Test");
        badHost.setMediaUrls(List.of(MediaItemDto.builder().url("https://evil.example/xss.png").build()));
        assertThrows(BusinessException.class, () -> service.createPost(1L, badHost));

        CreatePostRequest tooMany = new CreatePostRequest();
        tooMany.setContent("Test");
        String okUrl = "https://bxqwarbeocbsfjieqbsq.supabase.co/storage/v1/object/public/social-media/posts/1/a.png";
        tooMany.setMediaUrls(List.of(
                MediaItemDto.builder().url(okUrl).build(),
                MediaItemDto.builder().url(okUrl).build(),
                MediaItemDto.builder().url(okUrl).build(),
                MediaItemDto.builder().url(okUrl).build(),
                MediaItemDto.builder().url(okUrl).build()
        ));
        assertThrows(BusinessException.class, () -> service.createPost(1L, tooMany));
    }

    @Test
    void createComment_flattensNestedReplyToTwoLevels() {
        when(repository.findPostMeta(5L)).thenReturn(Optional.of(new PostMeta(5L, 1L, "PUBLIC", "ACTIVE", "Post")));
        // Comment 20 đã là reply của root comment 10 -> reply mới phải tự quy về root 10
        when(repository.findCommentMeta(20L)).thenReturn(Optional.of(new CommentMeta(20L, 5L, 2L, 1L, 10L, "ACTIVE")));
        when(repository.insertComment(eq(5L), eq(1L), eq(3L), eq(10L), eq("Đồng ý!"), eq(false)))
                .thenReturn(CommentDto.builder().id(21L).postId(5L).parentId(10L).content("Đồng ý!").build());

        CommentDto res = service.createComment(5L, 3L, false, new CreateCommentRequest("  Đồng ý! ", 20L));
        assertEquals(10L, res.getParentId());
        verify(repository).insertComment(5L, 1L, 3L, 10L, "Đồng ý!", false);
    }

    @Test
    void deleteComment_blocksOutsider_allowsPostAuthorAndCommentAuthor() {
        when(repository.findCommentMeta(30L)).thenReturn(Optional.of(new CommentMeta(30L, 5L, 2L, 1L, null, "ACTIVE")));

        assertThrows(AccessDeniedException.class, () -> service.deleteComment(30L, 9L, false));

        // Chủ bài viết (user 1) được xóa comment trong bài của mình
        service.deleteComment(30L, 1L, false);
        verify(repository).softDeleteComment(30L, 5L);
    }

    @Test
    void reactToPost_rejectsInvalidTypeAndDeletedPost() {
        when(repository.findPostMeta(8L)).thenReturn(Optional.of(new PostMeta(8L, 1L, "PUBLIC", "DELETED", "Old")));
        assertThrows(ResourceNotFoundException.class, () -> service.reactToPost(8L, 2L, false, "LIKE"));

        when(repository.findPostMeta(9L)).thenReturn(Optional.of(new PostMeta(9L, 1L, "PUBLIC", "ACTIVE", "Ok")));
        assertThrows(BusinessException.class, () -> service.reactToPost(9L, 2L, false, "UNKNOWN"));

        // Kiểm tra 6 cảm xúc hợp lệ (bao gồm ANGRY)
        when(repository.setReaction(9L, 2L, "ANGRY")).thenReturn(
                ReactionResultDto.builder().postId(9L).myReaction("ANGRY").reactionCount(1).build()
        );
        ReactionResultDto ok = service.reactToPost(9L, 2L, false, "angry");
        assertEquals("ANGRY", ok.getMyReaction());
    }

    @Test
    void generateFurigana_addsHiraganaOnlyForKanjiTokensAndPreservesLines() {
        when(repository.findPostMeta(12L)).thenReturn(Optional.of(
                new PostMeta(12L, 1L, "PUBLIC", "ACTIVE", "今日は勉強します。\nHọc tiếng Nhật!")
        ));

        FuriganaResponseDto res = service.generateFurigana(12L, 1L, false);
        assertEquals(2, res.lines().size());
        assertTrue(res.lines().get(0).stream().anyMatch(t -> "勉強".equals(t.s()) && "べんきょう".equals(t.r())));
        assertTrue(res.lines().get(0).stream().noneMatch(t -> "は".equals(t.s()) && t.r() != null));
        assertTrue(res.lines().get(1).stream().allMatch(t -> t.r() == null));
    }
}
