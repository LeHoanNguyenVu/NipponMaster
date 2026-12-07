package com.nihongo.api.modules.social.moderation;

import com.nihongo.api.common.exception.BusinessException;
import com.nihongo.api.common.exception.ResourceNotFoundException;
import com.nihongo.api.modules.social.moderation.SocialModerationDtos.CreateReportRequest;
import com.nihongo.api.modules.social.moderation.SocialModerationDtos.PinResultDto;
import com.nihongo.api.modules.social.moderation.SocialModerationRepository.ReportMeta;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class SocialModerationServiceTest {

    @Mock
    private SocialModerationRepository repository;

    private SocialModerationService service;

    @BeforeEach
    void setUp() {
        service = new SocialModerationService(repository, null);
    }

    @Test
    void submitReport_rejectsInvalidTypeReasonHiddenTargetAndDuplicate() {
        assertThrows(BusinessException.class, () ->
                service.submitReport(1L, new CreateReportRequest("INVALID", 10L, "SPAM", null))
        );
        assertThrows(BusinessException.class, () ->
                service.submitReport(1L, new CreateReportRequest("POST", 10L, "FAKE_REASON", null))
        );

        when(repository.targetVisibleToReporter("POST", 99L, 1L)).thenReturn(false);
        assertThrows(ResourceNotFoundException.class, () ->
                service.submitReport(1L, new CreateReportRequest("POST", 99L, "SPAM", null))
        );

        when(repository.targetVisibleToReporter("POST", 10L, 1L)).thenReturn(true);
        when(repository.alreadyReported(1L, "POST", 10L)).thenReturn(true);
        assertThrows(BusinessException.class, () ->
                service.submitReport(1L, new CreateReportRequest("POST", 10L, "SPAM", "Spam"))
        );
    }

    @Test
    void submitReport_insertsValidReport() {
        when(repository.targetVisibleToReporter("POST", 10L, 1L)).thenReturn(true);
        when(repository.alreadyReported(1L, "POST", 10L)).thenReturn(false);
        when(repository.insertReport(1L, "POST", 10L, "SPAM", "Quảng cáo")).thenReturn(55L);

        Long id = service.submitReport(1L, new CreateReportRequest("post", 10L, "spam", " Quảng cáo "));
        assertEquals(55L, id);
    }

    @Test
    void hideAndDismiss_rejectAlreadyResolvedReport() {
        when(repository.findReportMeta(55L)).thenReturn(Optional.of(new ReportMeta(55L, "POST", 10L, "PENDING")));
        service.hideReportedTarget(55L, 999L);
        verify(repository).hideTarget("POST", 10L);
        verify(repository).markTargetReportsResolvedHidden("POST", 10L, 999L);

        when(repository.findReportMeta(56L)).thenReturn(Optional.of(new ReportMeta(56L, "POST", 10L, "RESOLVED_HIDDEN")));
        assertThrows(BusinessException.class, () -> service.dismissReport(56L, 999L));
        assertThrows(BusinessException.class, () -> service.hideReportedTarget(56L, 999L));
    }

    @Test
    void togglePinPost_returnsUpdatedStateOrThrowsNotFound() {
        when(repository.togglePinPost(10L)).thenReturn(Optional.of(true));
        PinResultDto res = service.togglePinPost(10L);
        assertTrue(res.pinned());

        when(repository.togglePinPost(999L)).thenReturn(Optional.empty());
        assertThrows(ResourceNotFoundException.class, () -> service.togglePinPost(999L));
    }
}
