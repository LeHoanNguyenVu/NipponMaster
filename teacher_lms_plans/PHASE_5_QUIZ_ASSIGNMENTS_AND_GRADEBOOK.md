# PHASE 5: Quiz nội bộ lớp, Bài tập nộp file/audio, Bảng điểm `Grades` & Thông báo SSE (`V51`)

> **Mục tiêu:** Hoàn thiện vòng lặp giảng dạy — đánh giá trong từng Khóa học: Teacher tạo **Quiz trắc nghiệm** và **Bài tập nộp file/text/audio** ngay trong Section (deadline tự động hiện chấm đỏ trên **Lịch**), học viên làm bài & nộp bài, Teacher chấm điểm/nhận xét, điểm tự động đồng bộ vào tab **`Grades`** của Khóa học & `TeacherGradebookConsole`, và đẩy **thông báo SSE real-time** lên chuông `TopBar` cho học viên trong lớp.
> **Phụ thuộc:** Phase 2 & Phase 3.

---

## 1. Migration `V51__create_course_quizzes_and_assignments.sql`

- [x] Tạo bảng `course_quizzes`:
  - `id BIGSERIAL PRIMARY KEY`, `classroom_id BIGINT NOT NULL REFERENCES classrooms(id) ON DELETE CASCADE`, `course_item_id BIGINT REFERENCES course_items(id) ON DELETE CASCADE`
  - `title VARCHAR(200) NOT NULL`, `description TEXT`, `time_limit_minutes INT DEFAULT 15`, `max_attempts INT DEFAULT 2`, `pass_score INT DEFAULT 60`
  - `due_at TIMESTAMPTZ`, `show_answers_after_submit BOOLEAN DEFAULT TRUE`, `created_at`, `updated_at`
- [x] Tạo bảng `course_quiz_questions`:
  - `id BIGSERIAL PRIMARY KEY`, `quiz_id BIGINT NOT NULL REFERENCES course_quizzes(id) ON DELETE CASCADE`
  - `question_text TEXT NOT NULL`, `options_json JSONB NOT NULL` (mảng 2–4 lựa chọn), `correct_option_idx INT NOT NULL`, `explanation TEXT`, `points INT NOT NULL DEFAULT 1`, `sort_order INT NOT NULL DEFAULT 0`
- [x] Tạo bảng `course_quiz_attempts`:
  - `id BIGSERIAL PRIMARY KEY`, `quiz_id BIGINT NOT NULL REFERENCES course_quizzes(id) ON DELETE CASCADE`, `student_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE`
  - `answers_json JSONB NOT NULL`, `score INT NOT NULL`, `max_score INT NOT NULL`, `percent NUMERIC(5,2) NOT NULL`, `started_at TIMESTAMPTZ`, `submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
- [x] Tạo bảng `course_assignments`:
  - `id BIGSERIAL PRIMARY KEY`, `classroom_id BIGINT NOT NULL REFERENCES classrooms(id) ON DELETE CASCADE`, `course_item_id BIGINT REFERENCES course_items(id) ON DELETE CASCADE`
  - `title VARCHAR(200) NOT NULL`, `instructions TEXT`, `submission_type VARCHAR(30) NOT NULL DEFAULT 'BOTH'` (`TEXT` | `FILE` | `AUDIO` | `BOTH`)
  - `max_score INT NOT NULL DEFAULT 100`, `due_at TIMESTAMPTZ`, `allow_late BOOLEAN DEFAULT TRUE`, `created_at`, `updated_at`
- [x] Tạo bảng `course_submissions`:
  - `id BIGSERIAL PRIMARY KEY`, `assignment_id BIGINT NOT NULL REFERENCES course_assignments(id) ON DELETE CASCADE`, `student_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE`
  - `text_answer TEXT`, `file_url VARCHAR(1000)`, `file_name VARCHAR(255)`, `file_ext VARCHAR(20)`
  - `status VARCHAR(20) NOT NULL DEFAULT 'SUBMITTED'` (`SUBMITTED` | `LATE` | `GRADED`)
  - `score INT`, `teacher_feedback TEXT`, `graded_by BIGINT REFERENCES users(id)`, `submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`, `graded_at TIMESTAMPTZ`
  - `UNIQUE (assignment_id, student_id)` (cho phép nộp lại trước khi Teacher chấm)
- [x] Bật `ALTER TABLE public.<tbl> ENABLE ROW LEVEL SECURITY;` cho tất cả 5 bảng mới.

---

## 2. Backend APIs — Quiz, Assignments, Grades & SSE Notifications

- [x] **Quiz APIs:**
  - `POST /api/v1/teacher/courses/{classroomId}/sections/{sectionId}/quizzes` — Tạo Quiz + câu hỏi + tự tạo `course_item(type=QUIZ)` trong Section.
  - `GET /api/v1/courses/quizzes/{quizId}` — Lấy đề Quiz cho Student (**bắt buộc strip `correct_option_idx` & `explanation` trước khi nộp** chống gian lận!).
  - `POST /api/v1/courses/quizzes/{quizId}/submit` — Kiểm tra `max_attempts`, chấm điểm server-side, lưu `course_quiz_attempts`, tự đánh dấu `course_item_completions` (`✓ Done`) cho Student, trả điểm + giải thích.
- [x] **Assignment APIs:**
  - `POST /api/v1/teacher/courses/{classroomId}/sections/{sectionId}/assignments` — Tạo Bài tập + tự tạo `course_item(type=ASSIGNMENT)` trong Section; nếu có `due_at` → tự xuất hiện trong `/api/v1/calendar/events` như sự kiện `ASSIGNMENT_DUE`!
  - `POST /api/v1/courses/assignments/{assignmentId}/submit` — Student nộp text và/hoặc file (`PDF/DOCX/JPG/PNG/MP3/WAV/M4A`, ≤ 15MB, validate magic bytes); tự động ghi nhận `LATE` nếu quá hạn; tự tick `✓ Done`.
  - `GET /api/v1/teacher/assignments/{assignmentId}/submissions` — Teacher xem danh sách bài nộp của cả lớp (`Đã nộp`, `Nộp muộn`, `Chưa nộp`, `Đã chấm`).
  - `PUT /api/v1/teacher/submissions/{submissionId}/grade` (`{ score, teacherFeedback }`) — Teacher chấm điểm & phản hồi → gửi thông báo tới Student.
- [x] **Grades API (Tab `Grades` của Khóa học):**
  - `GET /api/v1/courses/{classroomId}/grades`:
    - **Student:** Xem bảng điểm cá nhân của mọi Quiz & Bài tập trong khóa học + điểm trung bình + nhận xét của Teacher.
    - **Teacher:** Xem ma trận bảng điểm toàn lớp (Học viên × Các cột Quiz/Bài tập + % `Mark as done` + Chuyên cần) & xuất CSV.
- [x] **Thông báo Lớp học Real-time (tái sử dụng `SocialNotificationService` & `SocialEventBroadcaster`):**
  - Thêm các loại thông báo: `COURSE_NEW_MATERIAL`, `COURSE_NEW_QUIZ`, `COURSE_NEW_ASSIGNMENT`, `COURSE_ASSIGNMENT_GRADED`, `COURSE_MEETING_STARTED`, `COURSE_SCHEDULE_UPDATED`.
  - Khi Teacher tạo học liệu/bài tập mới, cập nhật lịch, chấm điểm hoặc mở phòng học → ghi thông báo & đẩy SSE tới học viên lớp kèm `targetHash` (`#/courses/:id` hoặc `#/meet/:code`) để bấm chuông nhảy thẳng vào đúng mục (xử lý async/batch nhỏ để không làm chậm request chính).

---

## 3. Frontend UI — Quiz Player, Assignment Submission & Tab `Grades`

- [x] **Tích hợp vào `CourseItemEditorModal.tsx` (Teacher):**
  - Thêm 2 lựa chọn mới khi tạo Item trong Section: **Tạo Quiz trắc nghiệm** (form thêm câu hỏi nhanh, chọn đáp án đúng, đặt thời gian & hạn chót) và **Giao Bài tập** (hướng dẫn, loại nộp Text/File/Audio, thang điểm, hạn nộp).
- [x] **Quiz Player Modal/View (`CourseQuizPlayerModal.tsx`):**
  - Đồng hồ đếm ngược, thanh câu hỏi, nộp bài xem điểm ngay + giải thích từng câu + lịch sử các lần làm.
- [x] **Assignment View (`CourseAssignmentModal.tsx`):**
  - **Student:** Xem đề bài, đồng hồ đếm ngược hạn nộp, soạn văn bản / upload file tài liệu (`PDF/DOCX`) hoặc **ghi âm trực tiếp trên trình duyệt (MediaRecorder WebM/MP3) + phát lại** cho bài tập luyện nói Kaiwa; xem điểm & nhận xét của Teacher sau khi chấm.
  - **Teacher:** Bảng danh sách bài nộp của học viên, xem/tải file hoặc **nghe trực tiếp bản ghi âm Kaiwa**, nhập điểm + nhận xét ngay trên drawer cạnh bên.
- [x] **Tab `Grades` trong `CourseDetailView.tsx` (`CourseGradesTab.tsx`):**
  - Student thấy bảng điểm chi tiết giống tab `Grades` của Moodle/UTH.
  - Teacher thấy bảng điểm tổng hợp cả lớp + nút **Xuất bảng điểm CSV** (đồng bộ luôn với `TeacherGradebookConsole` trong `DashboardTeacher`).

---

## 4. Verification & Checkpoint Phase 5

- [x] Unit Tests Backend (`CourseAssessmentServiceTest`):
  - Chống gian lận: `GET /courses/quizzes/{id}` không trả `correctOptionIdx` & `explanation` trước khi nộp.
  - Vượt `maxAttempts` bị từ chối `400`.
  - Nộp bài sau `dueAt` được gán trạng thái `LATE`; chấm điểm ngoài `[0, maxScore]` bị từ chối.
  - Tự động tick `Mark as done` khi nộp Quiz/Bài tập và đẩy thông báo SSE khi chấm bài.
- [x] `mvn -q test "-Dtest=com.nihongo.api.modules.teacher.**"` & `npm run build` (`tsc -b && vite build`) đạt **0 lỗi**.
- [ ] **Kiểm thử E2E trực quan trên Chrome (Teacher ↔ Student):** (chờ restart backend áp Flyway `V48`–`V51` và xác nhận Chrome debugging)
  - Teacher tạo 1 Quiz (3 câu) và 1 Bài tập có deadline ngày mai trong Section 1.
  - Student nhận thông báo chấm đỏ trên chuông TopBar, thấy chấm đỏ deadline trên box Lịch Social Dashboard → làm Quiz đạt 3/3 (tự tick `✓ Done`) → nộp Bài tập → Teacher chấm 95/100 kèm nhận xét → Student mở tab **`Grades`** thấy đủ cả điểm Quiz lẫn Bài tập (`0` lỗi console).
- [x] Chạy `graphify update .`.
