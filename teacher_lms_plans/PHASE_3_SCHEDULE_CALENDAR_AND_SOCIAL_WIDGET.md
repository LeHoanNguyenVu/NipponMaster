# PHASE 3: Lịch học / Lịch dạy (`Calendar`) & Box Lịch chấm đỏ trên Social Dashboard (`V49`)

> **Mục tiêu:** Xây dựng hệ thống Lịch học/Lịch dạy đầy đủ (hỗ trợ buổi lẻ & lịch lặp hàng tuần), gắn link phòng học Online (hoặc để trống), và đặt **`MiniCalendarWidget` có chấm đỏ** trực tiếp trên **Social Dashboard** (cột phải), **Trang chi tiết Khóa học** và **DashboardTeacher**. Bấm vào ngày có chấm đỏ hiện đầy đủ thông tin lớp, giảng viên, giờ giấc và nút vào phòng học.
> **Phụ thuộc:** Phase 2.

---

## 1. Migration `V49__create_class_schedules.sql`

- [x] Tạo bảng `class_schedules`:
  - `id BIGSERIAL PRIMARY KEY`
  - `classroom_id BIGINT NOT NULL REFERENCES classrooms(id) ON DELETE CASCADE`
  - `teacher_id BIGINT NOT NULL REFERENCES users(id)`
  - `title VARCHAR(200) NOT NULL` (ví dụ `"Buổi 3: Ngữ pháp ～わけにはいかない & Luyện đọc"`)
  - `description TEXT`
  - `start_time TIMESTAMPTZ NOT NULL`
  - `end_time TIMESTAMPTZ NOT NULL`
  - `meeting_room_code VARCHAR(80)` (gắn với phòng Meet nội bộ `#/meet/{code}` nếu có — nối ở Phase 4)
  - `meeting_url VARCHAR(1000)` (link phòng học ngoài Zoom/Google Meet hoặc để trống `NULL`)
  - `location VARCHAR(150)` (ví dụ `"Phòng học trực tuyến"` hoặc `"Phòng B204"` — tùy chọn)
  - `recurrence_group_id VARCHAR(64)` (nhóm các buổi lặp cùng chuỗi để Teacher dễ xóa/cập nhật hàng loạt)
  - `status VARCHAR(20) NOT NULL DEFAULT 'SCHEDULED'` (`SCHEDULED` | `LIVE` | `COMPLETED` | `CANCELLED`)
  - `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`, `updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
- [x] Index `(classroom_id, start_time)` & `(teacher_id, start_time)` để query theo tháng siêu nhanh.
- [x] Bật `ALTER TABLE public.class_schedules ENABLE ROW LEVEL SECURITY;` ngay trong migration.

---

## 2. Backend APIs (`ClassScheduleController` & `ClassScheduleService`)

- [x] `GET /api/v1/calendar/events?from=2026-12-01&to=2026-12-31&classroomId=`
  - Tự động lấy đúng phạm vi của user đang đăng nhập:
    - **Student:** Toàn bộ lịch của các lớp học viên đang `ACTIVE` trong `classroom_students` (+ hạn nộp `course_assignments` khi Phase 5 có bảng bài tập).
    - **Teacher:** Toàn bộ lịch của các lớp do giảng viên phụ trách (`teacher_id == currentUser.id`).
  - Trả về danh sách `CalendarEventDto`: `id`, `eventType` (`CLASS_SESSION` | `ASSIGNMENT_DUE`), `classroomId`, `classroomName`, `courseCode`, `jlptLevel`, `teacherId`, `teacherName`, `title`, `description`, `startTime`, `endTime`, `meetingRoomCode`, `meetingUrl`, `status`.
- [x] `POST /api/v1/teacher/courses/{classroomId}/schedules` — Tạo 1 buổi học lẻ **hoặc lịch lặp hàng tuần** (`repeatDaysOfWeek: [1, 3, 5]`, `repeatWeeks: 8`, giới hạn tối đa 24 buổi/lần).
  - Kiểm tra validation: `endTime > startTime`, kiểm tra quyền chủ lớp.
  - Validate `meetingUrl` an toàn (chỉ cho phép `https://`, `http://localhost`, hoặc route nội bộ `#/meet/...`, chặn `javascript:`/`data:`).
- [x] `PUT /api/v1/teacher/schedules/{scheduleId}` — Cập nhật nội dung, giờ giấc, **gán/gỡ link phòng học** (`meetingRoomCode` / `meetingUrl`), hoặc đổi trạng thái `CANCELLED`.
- [x] `DELETE /api/v1/teacher/schedules/{scheduleId}?deleteSeries=false` — Xóa 1 buổi hoặc cả chuỗi lịch lặp.

---

## 3. Frontend UI — `MiniCalendarWidget` (Chấm đỏ) & `FullCalendarModal`

- [x] Tạo `frontend/src/api/calendarApi.ts`.
- [x] Xây dựng component dùng chung `frontend/src/components/calendar/MiniCalendarWidget.tsx`:
  - Giao diện lịch tháng gọn gàng giống cột phải ảnh UTH (phối màu Editorial Washi của NipponMaster):
    - Tiêu đề `LỊCH HỌC` (Student) / `LỊCH GIẢNG DẠY` (Teacher), nút `<` `Tháng MM, YYYY` `>`.
    - Lưới 7 cột (`T2` → `CN`), tô nổi ngày hôm nay.
    - **Chấm đỏ rõ nét (`w-1.5 h-1.5 rounded-full bg-red-600`)** đặt ngay dưới các ngày có lịch học/dạy.
  - **Tương tác khi bấm vào 1 ngày có chấm đỏ:**
    - Hiện khung chi tiết ngay trong widget gồm: Khung giờ, Tên lớp & cấp độ, Giảng viên phụ trách, tiêu đề buổi học, và nút vào phòng học Online (`#/meet/{code}` / link ngoài) hoặc `"Chưa gắn link phòng học"`.
  - Liên kết **`Xem lịch đầy đủ →`** ở chân box.
- [x] **Tích hợp `MiniCalendarWidget` vào 3 màn hình:**
  1. **Social Dashboard (`RightSocialRail.tsx`):** Box riêng nổi bật ở đầu cột phải Social Dashboard.
  2. **Trang Chi tiết Khóa học (`CourseDetailView.tsx`):** Cột phải giống ảnh UTH + Tab `Lịch học (Schedule)` đầy đủ.
  3. **Teacher Dashboard (`DashboardTeacher.tsx`):** Cột phải tab `Tổng quan` kèm nút `+ Tạo lịch`.
- [x] Xây dựng `FullCalendarModal.tsx` & `ScheduleEditorModal.tsx` (tạo buổi lẻ / lịch lặp hàng tuần / sửa / xóa / gắn hoặc để trống link phòng học).

---

## 4. Verification & Checkpoint Phase 3

- [x] Unit Tests Backend (`ClassScheduleServiceTest`):
  - Tạo lịch lặp `T2 & T4 × 4 tuần` sinh đúng 8 bản ghi.
  - Student chưa đăng ký lớp KHÔNG thấy lịch của lớp đó trong `/api/v1/calendar/events`.
  - Chặn URL độc hại (`javascript:alert(1)`) khi gán `meetingUrl`.
- [x] `mvn -q test "-Dtest=com.nihongo.api.modules.teacher.**"` (`MVN_EXIT=0`) & `npm run build` (`BUILD_EXIT=0`) đạt **0 lỗi**.
- [ ] **Kiểm thử E2E trực quan trên Chrome:** *(Chờ restart backend nạp V48+V49 & bật remote debugging Chrome)*
- [x] Chạy `graphify update .`.
