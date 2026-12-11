package com.nihongo.api.modules.teacher.course;

import com.nihongo.api.common.exception.BusinessException;
import com.nihongo.api.modules.social.common.SocialRateLimiter;
import com.nihongo.api.modules.teacher.common.CourseNotificationHelper;
import com.nihongo.api.modules.teacher.course.CourseDtos.*;
import com.nihongo.api.modules.teacher.course.CourseRepository.CourseRow;
import com.nihongo.api.modules.teacher.course.CourseRepository.ItemRow;
import com.nihongo.api.modules.teacher.course.CourseRepository.SectionRow;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.access.AccessDeniedException;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class CourseServiceTest {

    @Mock
    private CourseRepository courseRepository;

    @Mock
    private CourseMaterialService materialService;

    @Mock
    private CourseNotificationHelper notificationHelper;

    @Mock
    private SocialRateLimiter rateLimiter;

    private CourseService service;

    @BeforeEach
    void setUp() {
        service = new CourseService(courseRepository, materialService, notificationHelper, rateLimiter);
    }

    private CourseRow makeCourse(Long id, Long teacherId, String mode, String status, int students, int max, boolean enrolled) {
        return makeCourseWithPrice(id, teacherId, mode, status, students, max, enrolled, 0L);
    }

    private CourseRow makeCourseWithPrice(Long id, Long teacherId, String mode, String status, int students, int max, boolean enrolled, long priceVnd) {
        return new CourseRow(
                id, "Lớp N3 Thực Chiến", "Mô tả", "N3-01", "HK1-2026", "N3",
                "emerald", mode, status, "CLASS-N3-1234", "https://meet.google.com/abc-defg-hij",
                teacherId, "Sensei Yamada", "yamada@nippon.local", null,
                students, max, enrolled, false, 1, 4, priceVnd, OffsetDateTime.now()
        );
    }

    @Test
    void getCourseDetail_blocksUnenrolledStudentWithAccessDenied() {
        when(courseRepository.findCourseById(10L, 99L))
                .thenReturn(Optional.of(makeCourse(10L, 5L, "PUBLIC", "PUBLISHED", 10, 50, false)));

        assertThrows(AccessDeniedException.class, () -> service.getCourseDetail(10L, 99L, false, false));
    }

    @Test
    void listCatalog_hidesJoinCodeForUnenrolledViewer() {
        when(courseRepository.findCatalog(99L, null, null, 0, 20))
                .thenReturn(List.of(makeCourse(10L, 5L, "CODE_ONLY", "PUBLISHED", 10, 50, false)));

        List<CourseCardDto> cards = service.listCatalog(99L, false, null, null, 0, 20);
        assertEquals(1, cards.size());
        assertNull(cards.get(0).joinCode(), "Unenrolled viewer must not see CODE_ONLY joinCode");
        assertNull(cards.get(0).defaultMeetUrl(), "Unenrolled viewer must not see private defaultMeetUrl");
    }

    @Test
    void enrollPublic_rejectsCodeOnlyAndFullClassroom() {
        when(courseRepository.findCourseById(10L, 99L))
                .thenReturn(Optional.of(makeCourse(10L, 5L, "CODE_ONLY", "PUBLISHED", 10, 50, false)));
        assertThrows(BusinessException.class, () -> service.enrollPublic(10L, 99L, false));

        when(courseRepository.findCourseById(11L, 99L))
                .thenReturn(Optional.of(makeCourse(11L, 5L, "PUBLIC", "PUBLISHED", 50, 50, false)));
        assertThrows(BusinessException.class, () -> service.enrollPublic(11L, 99L, false));
    }

    @Test
    void enrollByCode_succeedsForCodeOnlyClassroom() {
        CourseRow before = makeCourse(10L, 5L, "CODE_ONLY", "PUBLISHED", 10, 50, false);
        CourseRow after = makeCourse(10L, 5L, "CODE_ONLY", "PUBLISHED", 11, 50, true);
        when(courseRepository.findCourseByJoinCode("CLASS-N3-1234", 99L)).thenReturn(Optional.of(before));
        when(courseRepository.findCourseById(10L, 99L)).thenReturn(Optional.of(after));

        CourseCardDto res = service.enrollByCode("CLASS-N3-1234", 99L, false);
        assertTrue(res.enrolled());
        assertEquals("CLASS-N3-1234", res.joinCode());
        verify(courseRepository).upsertEnrollment(10L, 99L);
    }

    @Test
    void teacherBCannotModifyTeacherASectionOrItem() {
        when(courseRepository.findSectionById(20L))
                .thenReturn(Optional.of(new SectionRow(20L, 10L, "Tuần 1", null, 0, true)));
        when(courseRepository.findCourseById(10L, 77L))
                .thenReturn(Optional.of(makeCourse(10L, 5L, "PUBLIC", "PUBLISHED", 10, 50, false)));

        assertThrows(AccessDeniedException.class, () ->
                service.updateSection(20L, 77L, false, new UpsertSectionRequest("Hacked", null, true)));
        assertThrows(AccessDeniedException.class, () ->
                service.deleteSection(20L, 77L, false));
    }

    @Test
    void createCourse_seedsDefaultGeneralSectionAndAnnouncement() {
        when(courseRepository.existsJoinCode(anyString())).thenReturn(false);
        when(courseRepository.insertCourse(eq(5L), eq("N3 Giao Tiếp"), any(), any(), any(), eq("N3"),
                eq("indigo"), eq("PUBLIC"), eq("PUBLISHED"), anyString(), eq(40), isNull(), eq(0L)))
                .thenReturn(100L);
        when(courseRepository.insertSection(eq(100L), anyString(), anyString(), eq(true))).thenReturn(200L);
        when(courseRepository.insertItem(eq(200L), eq(100L), eq("ANNOUNCEMENT"), anyString(), anyString(),
                isNull(), isNull(), isNull(), isNull(), isNull(), isNull(), isNull(), eq(true))).thenReturn(300L);
        when(courseRepository.findCourseById(100L, 5L))
                .thenReturn(Optional.of(makeCourse(100L, 5L, "PUBLIC", "PUBLISHED", 0, 40, false)));

        CourseCardDto created = service.createCourse(5L, false, new UpsertCourseRequest(
                "N3 Giao Tiếp", "Lớp luyện kaiwa", "N3-K01", "HK1-2026", "N3",
                "indigo", "PUBLIC", "PUBLISHED", 40, null, 0L
        ));

        assertEquals(100L, created.id());
        assertTrue(created.isOwner());
        verify(courseRepository).insertSection(eq(100L), eq("Thông tin chung lớp học"), anyString(), eq(true));
        verify(courseRepository).insertItem(eq(200L), eq(100L), eq("ANNOUNCEMENT"), anyString(), anyString(),
                isNull(), isNull(), isNull(), isNull(), isNull(), isNull(), isNull(), eq(true));
    }

    @Test
    void setItemCompletion_blocksUnenrolledAndMarksDoneForEnrolled() {
        ItemRow item = new ItemRow(300L, 200L, 10L, "FILE", "Slide 1", null,
                "https://bxqwarbeocbsfjieqbsq.supabase.co/storage/v1/object/public/course-materials/a.pdf",
                "a.pdf", "PDF", 1024L, null, null, null, 0, true, false, OffsetDateTime.now());

        when(courseRepository.findItemById(300L, 99L)).thenReturn(Optional.of(item));
        when(courseRepository.findCourseById(10L, 99L))
                .thenReturn(Optional.of(makeCourse(10L, 5L, "PUBLIC", "PUBLISHED", 10, 50, false)));
        assertThrows(AccessDeniedException.class, () -> service.setItemCompletion(300L, 99L, false, true));

        when(courseRepository.findCourseById(10L, 99L))
                .thenReturn(Optional.of(makeCourse(10L, 5L, "PUBLIC", "PUBLISHED", 10, 50, true)));
        when(courseRepository.findSectionById(200L))
                .thenReturn(Optional.of(new SectionRow(200L, 10L, "Tuần 1", null, 0, true)));
        service.setItemCompletion(300L, 99L, false, true);
        verify(courseRepository).setItemCompletion(300L, 99L, true);
    }

    @Test
    void paidCourse_blocksFreeEnrollAndSplits15PercentPlatformFeeOnCheckout() {
        CourseRow paidCourse = makeCourseWithPrice(20L, 5L, "PUBLIC", "PUBLISHED", 2, 50, false, 500_000L);
        CourseRow enrolledPaid = makeCourseWithPrice(20L, 5L, "PUBLIC", "PUBLISHED", 3, 50, true, 500_000L);

        when(courseRepository.findCourseById(20L, 99L)).thenReturn(Optional.of(paidCourse));
        assertThrows(BusinessException.class, () -> service.enrollPublic(20L, 99L, false));

        when(courseRepository.findCourseById(20L, 99L))
                .thenReturn(Optional.of(paidCourse))
                .thenReturn(Optional.of(enrolledPaid));

        CheckoutCourseResponse res = service.checkoutAndEnroll(20L, 99L, false, new CheckoutCourseRequest(null, "MOCK"));
        assertTrue(res.course().enrolled());
        // 500.000đ -> 15% = 75.000đ cho hệ thống, 85% = 425.000đ cho giảng viên
        verify(courseRepository).insertCoursePayment(20L, 5L, 99L, 500_000L, 15.0, 75_000L, 425_000L, "MOCK");
        verify(courseRepository).upsertEnrollment(20L, 99L);
    }
}
