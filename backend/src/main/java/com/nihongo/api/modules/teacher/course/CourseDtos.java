package com.nihongo.api.modules.teacher.course;

import java.time.OffsetDateTime;
import java.util.List;

public final class CourseDtos {

    private CourseDtos() {
    }

    public record CourseCardDto(
            Long id,
            String name,
            String description,
            String courseCode,
            String semester,
            String jlptLevel,
            String coverTheme,
            String enrollmentMode,
            String status,
            String joinCode,
            String defaultMeetUrl,
            Long teacherId,
            String teacherName,
            String teacherEmail,
            String teacherAvatarUrl,
            int studentCount,
            int maxStudents,
            boolean enrolled,
            boolean isStarred,
            int completedItems,
            int totalItems,
            int progressPercent,
            boolean isOwner,
            long priceVnd,
            OffsetDateTime createdAt
    ) {
    }

    public record CourseItemDto(
            Long id,
            Long sectionId,
            Long classroomId,
            String itemType,
            String title,
            String content,
            String fileUrl,
            String fileName,
            String fileExt,
            Long fileSizeBytes,
            String externalUrl,
            Long linkedEntityId,
            String linkedEntityType,
            int sortOrder,
            boolean visible,
            boolean completed,
            OffsetDateTime createdAt
    ) {
    }

    public record CourseSectionDto(
            Long id,
            Long classroomId,
            String title,
            String summary,
            int sortOrder,
            boolean visible,
            List<CourseItemDto> items
    ) {
    }

    public record CourseParticipantDto(
            Long enrollmentId,
            Long studentId,
            String fullName,
            String email,
            String avatarUrl,
            String jlptLevel,
            int completedItems,
            int totalItems,
            int progressPercent,
            OffsetDateTime joinedAt
    ) {
    }

    public record CourseDetailDto(
            CourseCardDto course,
            List<CourseSectionDto> sections,
            List<CourseParticipantDto> participants
    ) {
    }

    public record SystemResourceOptionDto(
            String type,
            Long id,
            String title,
            String subtitle,
            String jlptLevel,
            String route
    ) {
    }

    public record UploadedMaterialDto(
            String fileUrl,
            String fileName,
            String fileExt,
            String contentType,
            long fileSizeBytes
    ) {
    }

    // --- Requests ---

    public record UpsertCourseRequest(
            String name,
            String description,
            String courseCode,
            String semester,
            String jlptLevel,
            String coverTheme,
            String enrollmentMode,
            String status,
            Integer maxStudents,
            String defaultMeetUrl,
            Long priceVnd
    ) {
    }

    public record UpsertSectionRequest(
            String title,
            String summary,
            Boolean visible
    ) {
    }

    public record UpsertItemRequest(
            String itemType,
            String title,
            String content,
            String fileUrl,
            String fileName,
            String fileExt,
            Long fileSizeBytes,
            String externalUrl,
            Long linkedEntityId,
            String linkedEntityType,
            Boolean visible
    ) {
    }

    public record ReorderRequest(
            List<Long> orderedIds
    ) {
    }

    public record EnrollByCodeRequest(
            String joinCode
    ) {
    }

    public record CompletionRequest(
            boolean completed
    ) {
    }

    public record AddParticipantRequest(
            String email
    ) {
    }

    public record CheckoutCourseRequest(
            String joinCode,
            String paymentMethod
    ) {
    }

    public record CoursePaymentDto(
            Long id,
            Long classroomId,
            String classroomName,
            Long studentId,
            String studentName,
            String studentEmail,
            long amountVnd,
            double platformFeeRate,
            long platformFeeVnd,
            long teacherNetVnd,
            String paymentMethod,
            String status,
            OffsetDateTime createdAt
    ) {
    }

    public record CourseRevenueBreakdownDto(
            Long classroomId,
            String classroomName,
            long priceVnd,
            int paidStudents,
            long grossVnd,
            long platformFeeVnd,
            long teacherNetVnd
    ) {
    }

    public record TeacherRevenueSummaryDto(
            long grossRevenueVnd,
            long platformFeeVnd,
            long teacherNetRevenueVnd,
            double platformFeeRate,
            int totalPaidEnrollments,
            List<CourseRevenueBreakdownDto> courses,
            List<CoursePaymentDto> recentPayments
    ) {
    }

    public record CheckoutCourseResponse(
            String mode,
            String message,
            CourseCardDto course,
            CoursePaymentDto payment,
            String paymentUrl,
            String txnRef
    ) {
        public CheckoutCourseResponse(String mode, String message, CourseCardDto course, CoursePaymentDto payment) {
            this(mode, message, course, payment, null, null);
        }
    }
}
