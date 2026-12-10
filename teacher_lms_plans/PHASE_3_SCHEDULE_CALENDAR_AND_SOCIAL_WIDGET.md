# PHASE 3: Lịch học / Lịch dạy (`Calendar`) & Box Lịch chấm đỏ trên Social Dashboard (`V49`)

> **Mục tiêu:** Xây dựng hệ thống Lịch học/Lịch dạy đầy đủ (hỗ trợ buổi lẻ & lịch lặp hàng tuần), gắn link phòng học Online (hoặc để trống), và đặt **`MiniCalendarWidget` có chấm đỏ** trực tiếp trên **Social Dashboard** (cột phải), **Trang chi tiết Khóa học** và **DashboardTeacher**. Bấm vào ngày có chấm đỏ hiện đầy đủ thông tin lớp, giảng viên, giờ giấc và nút vào phòng học.
> **Phụ thuộc:** Phase 2.

---

## 1. Migration `V49__create_class_schedules.sql`

- [ ] Tạo bảng `class_schedules`:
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
- [ ] Index `(classroom_id, start_time)` & `(teacher_id, start_time)` để query theo tháng siêu nhanh.
- [ ] Bật `ALTER TABLE public.class_schedules ENABLE ROW LEVEL SECURITY;` ngay trong migration.

---

## 2. Backend APIs (`ClassScheduleController` & `ClassScheduleService`)

- [ ] `GET /api/v1/calendar/events?from=2026-12-01&to=2026-12-31&classroomId=`
  - Tự động lấy đúng phạm vi của user đang đăng nhập:
    - **Student:** Toàn bộ lịch của các lớp học viên đang `ACTIVE` trong `classroom_students` (+ hạn nộp `course_assignments` khi Phase 5 có bảng bài tập).
    - **Teacher:** Toàn bộ lịch của các lớp do giảng viên phụ trách (`teacher_id == currentUser.id`).
  - Trả về danh sách `CalendarEventDto`: `id`, `eventType` (`CLASS_SESSION` | `ASSIGNMENT_DUE`), `classroomId`, `classroomName`, `courseCode`, `jlptLevel`, `teacherId`, `teacherName`, `title`, `description`, `startTime`, `endTime`, `meetingRoomCode`, `meetingUrl`, `status`.
- [ ] `POST /api/v1/teacher/courses/{classroomId}/schedules` — Tạo 1 buổi học lẻ **hoặc lịch lặp hàng tuần** (`repeatDaysOfWeek: [1, 3, 5]`, `repeatWeeks: 8`, giới hạn tối đa 24 buổi/lần).
  - Kiểm tra validation: `endTime > startTime`, kiểm tra quyền chủ lớp, cảnh báo trùng giờ của chính Teacher (nếu có).
  - Validate `meetingUrl` an toàn (chỉ cho phép `https://`, `http://localhost`, hoặc route nội bộ `#/meet/...`, chặn `javascript:`/`data:`).
- [ ] `PUT /api/v1/teacher/schedules/{scheduleId}` — Cập nhật nội dung, giờ giấc, **gán/gỡ link phòng học** (`meetingRoomCode` / `meetingUrl`), hoặc đổi trạng thái `CANCELLED`.
- [ ] `DELETE /api/v1/teacher/schedules/{scheduleId}?deleteSeries=false` — Xóa 1 buổi hoặc cả chuỗi lịch lặp.

---

## 3. Frontend UI — `MiniCalendarWidget` (Chấm đỏ) & `FullCalendarModal`

- [ ] Tạo `frontend/src/api/calendarApi.ts`.
- [ ] Xây dựng component dùng chung `frontend/src/components/calendar/MiniCalendarWidget.tsx`:
  - Giao diện lịch tháng gọn gàng giống cột phải ảnh UTH (phối màu Editorial Washi của NipponMaster):
    - Tiêu đề `LỊCH HỌC` (Student) / `LỊCH GIẢNG DẠY` (Teacher), nút `<` `Tháng MM, YYYY` `>`.
    - Lưới 7 cột (`T2` → `CN`), tô tròn ngày hôm nay.
    - **Chấm đỏ rõ nét (`w-1.5 h-1.5 rounded-full bg-primary`)** đặt ngay dưới các ngày có lịch học/dạy (hoặc deadline).
  - **Tương tác khi bấm vào 1 ngày có chấm đỏ (Popover / Panel chi tiết ngay trong widget hoặc modal gọn):**
    - Hiện tiêu đề ngày (`Thứ Năm, 10/12/2026 — 2 sự kiện`).
    - Mỗi sự kiện hiển thị đầy đủ:
      - Khung giờ (`19:00 – 20:30`) + trạng thái (`Sắp diễn ra` / `Đang live 🔴` / `Đã kết thúc`)
      - Tên lớp & cấp độ (`[N3-8912] Luyện Đọc & Giao Tiếp`)
      - Giảng viên phụ trách (`GV: Sensei Yamada`)
      - Nội dung buổi học (nếu có)
      - **Hành động Link phòng học:**
        - Nếu có `meetingRoomCode` → nút nổi **`🎥 Vào phòng học Online`** (chuyển thẳng sang `#/meet/{code}`).
        - Nếu có `meetingUrl` ngoài → nút **`🔗 Mở link phòng học`** (`target="_blank" rel="noopener noreferrer"`).
        - Nếu Teacher để trống → nhãn phụ tinh tế `"Chưa gắn link phòng học"`.
  - Liên kết **`Xem lịch đầy đủ (Full calendar)`** ở chân box.
- [ ] **Tích hợp `MiniCalendarWidget` vào 3 màn hình:**
  1. **Social Dashboard (`RightSocialRail.tsx`):** Đặt thành 1 box riêng nổi bật ở cột phải Social Dashboard (học viên mở Bảng tin là thấy ngay chấm đỏ lịch học hôm nay!).
  2. **Trang Chi tiết Khóa học (`CourseDetailScreen.tsx`):** Đặt ở cột phải giống hệt ảnh UTH (lọc tự động theo `classroomId` của khóa học đang xem).
  3. **Teacher Dashboard (`DashboardTeacher.tsx`):** Đặt ở tab `Tổng quan` và tab `Lịch giảng dạy` kèm nút **`+ Tạo lịch dạy mới`**.
- [ ] Xây dựng `FullCalendarModal.tsx` & Form tạo/sửa lịch cho Teacher (`ScheduleEditorModal.tsx`):
  - Chế độ xem Tháng & Danh sách sắp tới, lọc theo lớp học.
  - Form cho Teacher: chọn lớp, tiêu đề buổi học, ngày & giờ bắt đầu/kết thúc, tùy chọn lặp hàng tuần (`T2–CN × N tuần`), **chọn phòng Meet có sẵn từ dropdown / dán link ngoài / để trống**.

---

## 4. Verification & Checkpoint Phase 3

- [ ] Unit Tests Backend (`ClassScheduleServiceTest`):
  - Tạo lịch lặp `T2 & T4 × 4 tuần` sinh đúng 8 bản ghi.
  - Student chưa đăng ký lớp KHÔNG thấy lịch của lớp đó trong `/api/v1/calendar/events`.
  - Chặn URL độc hại (`javascript:alert(1)`) khi gán `meetingUrl`.
- [ ] `mvn -q test "-Dtest=com.nihongo.api.modules.teacher.**"` & `npx tsc --noEmit` đạt **0 lỗi**.
- [ ] **Kiểm thử E2E trực quan trên Chrome:**
  - Teacher tạo lịch dạy cho hôm nay (có gắn link phòng học) và 1 buổi tuần sau (để trống link).
  - Student mở **Social Dashboard (`#/dashboard`)** → thấy box **Lịch học** ở cột phải có **chấm đỏ** đúng 2 ngày đó → click vào chấm đỏ hôm nay → hiện đúng Tên lớp, GV, Giờ học và nút mở link phòng học; click vào buổi để trống link hiện `"Chưa gắn link phòng học"`.
  - Kiểm tra cột phải `CourseDetailScreen` hiển thị đúng lịch của lớp đó.
- [ ] Chạy `graphify update .`.
