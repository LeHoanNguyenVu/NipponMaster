# PHASE 0: Thiết kế Kiến trúc, Hợp đồng API, WebRTC Signaling & Bảo mật

> **Mục tiêu:** Khóa toàn bộ thiết kế cơ sở dữ liệu (`V48`–`V52`), hợp đồng API REST + WebSocket, cấu trúc Supabase Storage, quyền RBAC/IDOR và các quy ước UI trước khi viết code Phase 1.

---

## 1. Kiến trúc Module Backend & Frontend

### Backend (`backend/src/main/java/com/nihongo/api/modules/teacher/`)
Kế thừa gói `modules/teacher` hiện có (`Classroom`, `ClassroomStudent`, `TeacherController`, `TeacherAnalyticsController`, `TeacherContentController`) và mở rộng theo cấu trúc phân lớp gọn:
- `course/` — Quản lý Khóa học công khai/đăng ký, `CourseSection`, `CourseItem`, `CourseItemCompletion`, upload học liệu lên Supabase Storage (`course-materials`).
- `schedule/` — Quản lý Lịch học/dạy (`ClassSchedule`), sinh lịch lặp hàng tuần, API lịch theo khoảng ngày cho Student & Teacher.
- `meet/` — Quản lý Phòng học trực tuyến (`MeetingRoom`, `MeetingParticipant`, `MeetingChatMessage`), `WebSocketConfig` + `MeetSignalingHandler` (JWT handshake) + Điểm danh tự động.
- `assessment/` — Quiz nội bộ khóa học (`CourseQuiz`, `CourseQuizAttempt`) & Bài tập tự luận/nộp file (`CourseAssignment`, `CourseSubmission`) + đồng bộ Tab `Grades`.

### Frontend (`frontend/src/screens/`)
- `courses/` — Module mới **`"Khóa học"`** dùng chung lõi cho cả Student & Teacher:
  - `CoursesHub.tsx` (`#/courses`: `Khóa học của tôi` + `Khám phá lớp mở` + `Tham gia bằng mã`)
  - `CourseDetailScreen.tsx` (`#/courses/:id`: Tabs `Course | Grades | Schedule | Participants`, thanh `Edit Mode` & `Preview as Student` cho Teacher)
  - `components/CourseSectionAccordion.tsx`, `CourseItemRow.tsx`, `CourseItemEditorModal.tsx`, `CourseGradesTab.tsx`
- `calendar/` — Tái sử dụng ở 3 nơi (`SocialDashboard`, `CourseDetailScreen`, `DashboardTeacher`):
  - `MiniCalendarWidget.tsx` (lịch tháng gọn có **chấm đỏ** + Popover chi tiết ngày + nút vào phòng học)
  - `FullCalendarModal.tsx` (xem tháng/tuần đầy đủ + tạo/sửa lịch nhanh cho Teacher)
- `meet/` — Phòng học trực tuyến chuẩn Google Meet:
  - `MeetRoomScreen.tsx` (`#/meet/:roomCode`: Pre-join Lobby → Active Call Studio)
  - `components/VideoGrid.tsx`, `MeetControlBar.tsx`, `MeetSidePanel.tsx` (Chat + Thành viên + Quyền Host)
  - `utils/meetWebRtcClient.ts` (WebSocket signaling + `RTCPeerConnection` mesh + volume meter)
- Nâng cấp `DashboardTeacher.tsx` — Tích hợp trực tiếp các tab: `Tổng quan | Khóa học của tôi | Lịch giảng dạy | Phòng học Online | Kho đề & Nội dung | Bảng điểm & Chuyên cần`.

---

## 2. Quy hoạch Migration Flyway & Supabase RLS (`V48`–`V52`)

| Version | Tên file | Bảng chính | Quy tắc bắt buộc |
|---|---|---|---|
| `V48` | `V48__create_teacher_lms_courses.sql` | Alter `classrooms` & `classroom_students`, `course_sections`, `course_items`, `course_item_completions` | Bật `ENABLE ROW LEVEL SECURITY` trên mọi bảng mới |
| `V49` | `V49__create_class_schedules.sql` | `class_schedules` (liên kết `classroom_id`, `meeting_room_id`/`meeting_url`) | Bật `ENABLE ROW LEVEL SECURITY` + index `(classroom_id, start_time)` |
| `V50` | `V50__create_online_meeting_rooms.sql` | `meeting_rooms`, `meeting_participants`, `meeting_chat_messages` | Bật `ENABLE ROW LEVEL SECURITY` + unique `room_code` |
| `V51` | `V51__create_course_quizzes_and_assignments.sql` | `course_quizzes`, `course_quiz_questions`, `course_quiz_attempts`, `course_assignments`, `course_submissions` | Bật `ENABLE ROW LEVEL SECURITY` |
| `V52` | `V52__teacher_lms_indexes_and_rls_audit.sql` | Composite indexes hiệu năng + kiểm tra toàn bộ bảng `public` bật RLS | Đảm bảo 0 cảnh báo Supabase Security Advisor |

---

## 3. Supabase Storage & Chính sách Bảo mật Upload

- **Bucket mới:** `course-materials` (hoặc tái sử dụng prefix `courses/` trong bucket cấu hình qua `teacher.materials.bucket=${COURSE_MATERIALS_BUCKET:course-materials}`).
- **Allowlist định dạng & Magic Bytes:**
  - Tài liệu: `.pdf` (`%PDF`), `.docx`/`.xlsx`/`.pptx` (ZIP OOXML `PK\x03\x04`), `.txt` (UTF-8 thuần)
  - Hình ảnh: `.jpg`/`.png`/`.webp`
  - Âm thanh luyện nghe/nói: `.mp3`, `.wav`, `.m4a`, `.webm`
  - **Cấm tuyệt đối:** `.html`, `.svg`, `.js`, `.exe`, `.sh`, `.bat`, `.jsp`, `.jar`
- **Giới hạn dung lượng:** Tài liệu bài giảng `<= 20 MB`, bài nộp học viên `<= 15 MB`.
- **Rate limit (Redis):** Tối đa 20 file upload / giờ / user (chặn spam dung lượng).

---

## 4. Hợp đồng WebSocket Signaling cho Phòng học Online (Phase 4)

- **Endpoint:** `ws://localhost:8088/ws/meet/{roomCode}` (Production: `wss://...`)
- **Xác thực:** Gửi JWT ngắn hạn (hoặc ticket 1 lần cấp bởi `POST /api/v1/meet/rooms/{roomCode}/join-token` để không lộ JWT dài hạn trên URL query string!).
- **Thông điệp JSON chuẩn hóa:**
  - Client → Server: `JOIN`, `LEAVE`, `OFFER`, `ANSWER`, `ICE_CANDIDATE`, `MEDIA_STATE` (`mic`, `cam`, `screen`), `RAISE_HAND`, `REACTION`, `CHAT`, `HOST_ACTION` (`MUTE_USER`, `KICK_USER`, `END_ROOM`).
  - Server → Client(s): `ROOM_STATE` (danh sách peer hiện tại + trạng thái host), `PEER_JOINED`, `PEER_LEFT`, `OFFER`, `ANSWER`, `ICE_CANDIDATE`, `MEDIA_STATE`, `RAISE_HAND`, `REACTION`, `CHAT`, `HOST_MUTED`, `KICKED`, `ROOM_ENDED`.

---

## 5. Phân quyền (RBAC) & Chống IDOR

- **Teacher tạo/sửa/xóa lớp, section, item, lịch, phòng học, chấm điểm:** Chỉ `ROLE_TEACHER` (là chủ sở hữu `classroom.teacher_id == currentUser.id`) hoặc `ROLE_ADMIN`.
- **Student xem nội dung chi tiết khóa học, tải tài liệu, nộp bài, vào phòng học gắn lớp:** Bắt buộc đã nằm trong `classroom_students` (`status = 'ACTIVE'`) của lớp đó (hoặc là Teacher chủ lớp / Admin).
- **Đăng nhập & Sidebar Role Teacher:**
  - Sidebar của `TEACHER` hiển thị: `Tổng quan` (`DashboardTeacher`), `Khóa học`, `Phòng học Online`, `Luyện Đọc`, `Dịch Thuật`, `Trợ Lý Sensei AI`.
  - Sidebar của `STUDENT` (cả `STARTER` lẫn `N5–N1` đều dùng được!) bổ sung mục **`Khóa học`** (`#/courses`) để tham gia lớp học do giáo viên mở.

---

## Checklist Hoàn thành Phase 0

- [x] Chốt thiết kế kiến trúc DB (`V48`–`V52`) & quy tắc bật RLS mặc định
- [x] Chốt cấu trúc Routing Frontend (`#/courses`, `#/courses/:id`, `#/meet/:roomCode`) cho cả Student & Teacher
- [x] Tạo `CourseSecurityLimits.java` (khóa MIME, magic bytes, dung lượng `<= 20MB`, validate URL Supabase/Meet) + `CourseSecurityLimitsTest.java` (`6/6 PASS`)
- [x] Cấu hình property `teacher.materials.bucket` trong `application.properties` & `additional-spring-configuration-metadata.json`
- [x] Kiểm tra & tạo bucket `course-materials` (`public: true`, giới hạn `20MB`) trên Supabase Storage
- [x] Chạy `mvn -q test "-Dtest=CourseSecurityLimitsTest"` & `npx tsc --noEmit` xác nhận baseline sạch (`0` lỗi) trước khi vào Phase 1
