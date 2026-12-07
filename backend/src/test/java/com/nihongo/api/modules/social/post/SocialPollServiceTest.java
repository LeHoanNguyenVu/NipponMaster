package com.nihongo.api.modules.social.post;

import com.nihongo.api.common.exception.BusinessException;
import com.nihongo.api.modules.reading.article.service.JapaneseTokenizer;
import com.nihongo.api.modules.social.post.SocialPostDtos.CreatePostRequest;
import com.nihongo.api.modules.social.post.SocialPostDtos.PollSummaryDto;
import com.nihongo.api.modules.social.post.SocialPostRepository.PollMeta;
import com.nihongo.api.modules.social.post.SocialPostRepository.PostMeta;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class SocialPollServiceTest {

    @Mock
    private SocialPostRepository repository;
    @Mock
    private JapaneseTokenizer tokenizer;

    private SocialPostService service;

    @BeforeEach
    void setUp() {
        service = new SocialPostService(repository, tokenizer, null, null, null);
    }

    @Test
    void createPoll_rejectsFewerThanTwoOptions() {
        CreatePostRequest req = new CreatePostRequest();
        req.setPostType("POLL");
        req.setContent("Câu hỏi");
        req.setMetadata(Map.of("options", List.of("Chỉ 1 lựa chọn")));

        assertThrows(BusinessException.class, () -> service.createPost(1L, req));
    }

    @Test
    void votePoll_blocksChangingVoteOnQuizMode() {
        Map<String, Object> quizMeta = Map.of(
                "options", List.of(Map.of("idx", 0, "text", "に"), Map.of("idx", 1, "text", "で")),
                "correctOptionIdx", 0
        );
        when(repository.findPostMeta(10L)).thenReturn(Optional.of(new PostMeta(10L, 1L, "PUBLIC", "ACTIVE", "Quiz")));
        when(repository.isBlockedBetween(2L, 1L)).thenReturn(false);
        when(repository.findPollMeta(10L)).thenReturn(Optional.of(new PollMeta(10L, "POLL", quizMeta)));
        when(repository.findUserPollVote(10L, 2L)).thenReturn(Optional.of(1));

        assertThrows(BusinessException.class, () -> service.votePoll(10L, 2L, false, 0));
        verify(repository, never()).upsertPollVote(any(), any(), anyInt());
    }

    @Test
    void votePoll_recordsVoteAndReturnsSummary() {
        Map<String, Object> pollMeta = Map.of(
                "options", List.of(Map.of("idx", 0, "text", "A"), Map.of("idx", 1, "text", "B"))
        );
        when(repository.findPostMeta(10L)).thenReturn(Optional.of(new PostMeta(10L, 1L, "PUBLIC", "ACTIVE", "Poll")));
        when(repository.isBlockedBetween(2L, 1L)).thenReturn(false);
        when(repository.findPollMeta(10L)).thenReturn(Optional.of(new PollMeta(10L, "POLL", pollMeta)));
        when(repository.findUserPollVote(10L, 2L)).thenReturn(Optional.empty());
        PollSummaryDto expected = PollSummaryDto.builder().totalVotes(1).myVoteOptionIdx(0).build();
        when(repository.buildPollSummary(10L, pollMeta, 2L, false)).thenReturn(expected);

        PollSummaryDto actual = service.votePoll(10L, 2L, false, 0);
        assertEquals(0, actual.getMyVoteOptionIdx());
        verify(repository).upsertPollVote(10L, 2L, 0);
    }
}
