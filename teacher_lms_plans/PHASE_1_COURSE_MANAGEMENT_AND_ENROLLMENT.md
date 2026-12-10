# PHASE 1: CSDL & Backend Quản lý Khóa học, Section, Học liệu & Đăng ký lớp (`V48`)

> **Mục tiêu:** Xây dựng nền tảng DB + REST API hoàn chỉnh cho hệ thống Khóa học kiểu đại học (Moodle / UTH): Teacher tạo/sửa khóa học, tạo các Section, tải lên tài liệu (`PDF/DOCX/XLSX/PPTX/Audio`), gắn Link; Student khám phá lớp mở / nhập mã đăng ký, gắn sao (`Starred`), và tick `Mark as done` theo dõi tiến độ.
> **Phụ thuộc:** Phase 0.

---

## 1. Migration `V48__create_teacher_lms_courses.sql`

- [x] **Mở rộng bảng `classrooms` hiện có** (không phá vỡ dữ liệu cũ):
  - `course_code VARCHAR(40)` (ví dụ `010412620222` hoặc `N3-2026-01`)
  - `semester VARCHAR(40)` (ví dụ `HK1-2026`, `Khóa Tháng 12`)
  - `cover_theme VARCHAR(40) DEFAULT 'emerald'` (màu/hoa văn thẻ khóa học giống ảnh UTH)
  - `enrollment_mode VARCHAR(20) DEFAULT 'PUBLIC'` (`PUBLIC` — học viên tự đăng ký | `CODE_ONLY` — cần mã lớp | `CLOSED`)
  - `status VARCHAR(20) DEFAULT 'PUBLISHED'` (`DRAFT` | `PUBLISHED` | `ARCHIVED`)
  - `default_meet_url VARCHAR(500)` (link phòng học cố định của lớp nếu có)
- [x] **Mở rộng bảng `classroom_students` hiện có:**
  - `is_starred BOOLEAN DEFAULT FALSE` (chức năng gắn sao `★ Starred` của học viên như ảnh UTH)
  - `status VARCHAR(20) DEFAULT 'ACTIVE'` (`ACTIVE` | `REMOVED`)
- [x] **Tạo bảng `course_sections`:**
  - `id BIGSERIAL PRIMARY KEY`, `classroom_id BIGINT NOT NULL REFERENCES classrooms(id) ON DELETE CASCADE`
  - `title VARCHAR(200) NOT NULL`, `summary TEXT`, `sort_order INT NOT NULL DEFAULT 0`, `is_visible BOOLEAN NOT NULL DEFAULT TRUE`, `created_at`, `updated_at`
- [x] **Tạo bảng `course_items`** (từng mục nội dung bên trong Section):
  - `id BIGSERIAL PRIMARY KEY`, `section_id BIGINT NOT NULL REFERENCES course_sections(id) ON DELETE CASCADE`, `classroom_id BIGINT NOT NULL REFERENCES classrooms(id) ON DELETE CASCADE`
  - `item_type VARCHAR(30) NOT NULL` (`ANNOUNCEMENT`, `FILE`, `LINK`, `QUIZ`, `ASSIGNMENT`, `MEET_LINK`, `SYSTEM_RESOURCE`)
  - `title VARCHAR(250) NOT NULL`, `content TEXT` (mô tả/thông tin GV/nội dung thông báo)
  - `file_url VARCHAR(1000)`, `file_name VARCHAR(255)`, `file_ext VARCHAR(20)`, `file_size_bytes BIGINT`
  - `external_url VARCHAR(1000)` (link Zoom/Meet/Zalo/YouTube/Web ngoài)
  - `linked_entity_id BIGINT`, `linked_entity_type VARCHAR(40)` (liên kết tới Quiz/Assignment/Exam/Reading Article)
  - `sort_order INT NOT NULL DEFAULT 0`, `is_visible BOOLEAN NOT NULL DEFAULT TRUE`, `created_at`, `updated_at`
- [x] **Tạo bảng `course_item_completions`** (nút `Mark as done` / `✓ Done` của từng học viên):
  - `id BIGSERIAL PRIMARY KEY`, `item_id BIGINT NOT NULL REFERENCES course_items(id) ON DELETE CASCADE`, `student_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE`
  - `completed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP`, `UNIQUE (item_id, student_id)`
- [x] **Bảo mật Supabase:** Bật `ALTER TABLE public.<tbl> ENABLE ROW LEVEL SECURITY;` cho tất cả các bảng mới + thêm composite index `(classroom_id, sort_order)` và `(student_id, item_id)`.

---

## 2. Backend APIs (`CourseController` & `CourseMaterialService`)

### API Khóa học & Đăng ký (Student + Teacher)
- [x] `GET /api/v1/courses/catalog?q=&level=&page=0&size=20` — Danh sách lớp đang mở (`PUBLISHED` & không `CLOSED`) để Student khám phá & đăng ký.
- [x] `GET /api/v1/courses/my?filter=all|starred&q=&sort=name|recent` — Danh sách khóa học Student đã đăng ký (hoặc khóa học Teacher đang dạy) kèm `% hoàn thành`, `isStarred`, tên GV, mã lớp.
- [x] `POST /api/v1/courses/{classroomId}/enroll` — Student tự đăng ký lớp `PUBLIC` (kiểm tra `max_students`, chống trùng lặp).
- [x] `POST /api/v1/courses/enroll-by-code` (`{ joinCode }`) — Student nhập mã lớp để tham gia lớp `CODE_ONLY` / `PUBLIC`.
- [x] `DELETE /api/v1/courses/{classroomId}/enroll` — Student rút khỏi lớp học (tùy chọn).
- [x] `PATCH /api/v1/courses/{classroomId}/star` — Bật/tắt gắn sao (`★ Starred`) cho khóa học.
- [x] `GET /api/v1/courses/{classroomId}` — Chi tiết khóa học + danh sách `sections` + `items` + trạng thái `completed` (`Mark as done`) của user hiện tại (chặn IDOR nếu chưa đăng ký).

### API Quản trị Nội dung Lớp học (Chỉ Teacher chủ lớp / Admin)
- [x] `POST /api/v1/teacher/courses` & `PUT /api/v1/teacher/courses/{id}` & `DELETE /api/v1/teacher/courses/{id}` — Tạo/sửa/xóa khóa học (kế thừa & đồng bộ với `classrooms` hiện tại).
- [x] `POST /api/v1/teacher/courses/{classroomId}/sections` & `PUT /api/v1/teacher/courses/sections/{sectionId}` & `DELETE /api/v1/teacher/courses/sections/{sectionId}` & `PUT /api/v1/teacher/courses/{classroomId}/sections/reorder`.
- [x] `POST /api/v1/teacher/courses/sections/{sectionId}/items` & `PUT /api/v1/teacher/courses/items/{itemId}` & `DELETE /api/v1/teacher/courses/items/{itemId}` & `PUT /api/v1/teacher/courses/sections/{sectionId}/items/reorder`.
- [x] `POST /api/v1/teacher/courses/{classroomId}/materials/upload` — Upload file (`PDF/DOCX/XLSX/PPTX/MP3/PNG/JPG`, `<= 20MB`) kiểm tra magic bytes + rate-limit Redis → lưu Supabase Storage và trả `fileUrl`, `fileName`, `fileExt`, `fileSizeBytes`.
- [x] `GET /api/v1/teacher/courses/system-resources?type=READING|EXAM|GRAMMAR|KANJI&q=` — Tìm nhanh học liệu có sẵn của NipponMaster (bài Luyện Đọc, đề JLPT, bài Ngữ pháp, chương Kanji) để Teacher nhúng trực tiếp thành `course_item(type=SYSTEM_RESOURCE)`.
- [x] `POST /api/v1/courses/items/{itemId}/completion` (`{ completed: true|false }`) — Student bấm `Mark as done` / bỏ tick.

---

## 3. Verification & Checkpoint Phase 1

- [x] Viết Unit Tests (`CourseServiceTest`, `CourseMaterialServiceTest`):
  - Kiểm tra Student chưa đăng ký bị chặn `403` khi gọi `GET /api/v1/courses/{id}` (anti-IDOR).
  - Kiểm tra lớp `CODE_ONLY` không thể tự enroll không có `joinCode`, và vượt `max_students` bị từ chối.
  - Kiểm tra Teacher A không thể sửa/xóa Section hoặc Item của Teacher B (`403`).
  - Kiểm tra magic bytes chặn file `.html`/`.exe` giả đuôi `.pdf`.
- [x] Chạy `mvn -q test "-Dtest=com.nihongo.api.modules.teacher.**"` đạt **PASS (`0` lỗi)**.
- [ ] Xác nhận Flyway `V48` chạy sạch khi khởi động lại backend và Supabase Security Advisor giữ `0` lỗi RLS.
- [x] Chạy `graphify update .`.
