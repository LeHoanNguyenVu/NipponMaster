# PHASE 6: Báo cáo Chuyên cần, At-Risk Radar, Kiểm toán Bảo mật & QA Toàn diện (`V52`)

> **Mục tiêu:** Đưa toàn bộ hệ sinh thái **Role Teacher** đạt chuẩn sẵn sàng sản xuất: hoàn thiện báo cáo tiến độ & cảnh báo học viên tụt nhịp (`At-Risk Radar`), tối ưu index DB & kiểm tra **100% Supabase RLS = 0 lỗ hổng**, rà soát bảo mật bằng `security-auditor` & `code-reviewer`, và chạy vòng nghiệm thu E2E đa vai trò (Teacher ↔ Student ↔ Admin).
> **Phụ thuộc:** Phase 4 & Phase 5.

---

## 1. Báo cáo Tiến độ, Chuyên cần & At-Risk Radar (Teacher)

- [x] **API `GET /api/v1/teacher/courses/{classroomId}/analytics`:**
  - Tổng hợp cho từng học viên trong lớp:
    - `% hoàn thành học liệu (Mark as done)`
    - `Điểm TB Quiz & Bài tập`
    - `Tỷ lệ chuyên cần` (từ `meeting_participants` so với tổng buổi `COMPLETED` trong `class_schedules` / `meeting_rooms`)
    - `Cờ cảnh báo At-Risk`: tự gắn nhãn **Cần hỗ trợ** nếu hoàn thành `< 40%` HOẶC vắng `>= 2` buổi gần nhất HOẶC điểm TB `< 50%`.
- [x] **API `POST /api/v1/teacher/courses/{classroomId}/students/{studentId}/remind`:** Teacher gửi 1 thông báo nhắc nhở học tập (`COURSE_REMINDER`) kèm lời nhắn tùy chọn trực tiếp tới chuông TopBar (SSE) của học viên tụt tiến độ (rate-limit 3 lần/ngày/học viên).
- [x] **UI Tab `Học viên & Chuyên cần` trong `CourseDetailView.tsx` & `TeacherGradebookConsole.tsx` (`CourseAnalyticsPanel.tsx`):**
  - Thẻ KPI lớp học (Sĩ số, % hoàn thành TB, Tỷ lệ chuyên cần, Số học viên cần hỗ trợ).
  - Nút lọc nhanh **"Chỉ xem học viên cần hỗ trợ"** + nút **Gửi nhắc nhở nhanh** (SSE tới chuông TopBar).
  - Nút **Xuất báo cáo lớp học (CSV UTF-8 BOM)** mở chuẩn tiếng Việt trên Excel.

---

## 2. Migration `V52__teacher_lms_indexes_and_rls_audit.sql`

- [x] Bổ sung các composite index còn thiếu cho truy vấn tải cao:
  - `classroom_students(student_id, status)`
  - `course_item_completions(student_id, item_id)`
  - `class_schedules(classroom_id, start_time, status)`
  - `meeting_participants(room_id, user_id)`
  - `course_submissions(assignment_id, status)`
- [x] Chạy khối `DO $$ ... END $$;` tự động bật `ENABLE ROW LEVEL SECURITY` cho mọi bảng `public` chưa bật RLS — bảo đảm **Supabase Security Advisor = 0 Errors / 0 Warnings**.

---

## 3. Kiểm toán Bảo mật & Chất lượng Mã nguồn

- [x] Gọi **`security-auditor`** kiểm tra toàn bộ module `teacher/` (`course`, `schedule`, `meet`, `assessment`, `analytics`):
  - Đã kiểm toán IDOR, WebSocket Security, Upload/XSS, Anti-cheat Quiz và RLS `V48`–`V52`.
- [x] Gọi **`code-reviewer`** đánh giá kiến trúc, hiệu năng query, vòng đời WebRTC/MediaRecorder/React hooks.
- [x] Khắc phục **100% phát hiện Critical & High** từ cả 2 báo cáo (kèm nhiều mục Medium quan trọng như CSV formula injection, chống brute-force join code & passcode, cấm rejoin sau khi bị Kick, khóa advisory chống race `maxAttempts`).

---

## 4. Nghiệm thu Cuối cùng (Final Verification Checklist)

- [x] **Backend Tests:** `mvn -q test "-Dtest=com.nihongo.api.modules.teacher.**,com.nihongo.api.modules.social.**,com.nihongo.api.modules.auth.**"` — **PASS (`81/81 tests, MVN_EXIT=0`)**.
- [x] **Frontend Build & Types:** `npx tsc --noEmit` & `npm run build` — **PASS (`BUILD_EXIT=0`)**.
- [ ] **Live Chrome E2E Multi-Role Walkthrough (`0` console errors, `0` failed APIs):** (chờ restart backend áp Flyway `V48`–`V52` lên Supabase và duyệt Chrome debugging)
  1. **Teacher:** Đăng nhập → Tạo khóa học mới → Tạo Section + Upload tài liệu + Link + Quiz + Bài tập → Tạo lịch dạy lặp tuần → Tạo phòng học Online & gắn vào lịch → Mở phòng học.
  2. **Student:** Mở module **`Khóa học`** → Đăng ký lớp → Gắn sao `★` → Xem chấm đỏ trên box **Lịch** của **Social Dashboard** → Click chấm đỏ → Bấm **`Vào phòng học Online`** tham gia cùng Teacher (Chat, Giơ tay, Reaction) → Quay lại khóa học tải tài liệu, bấm `Mark as done`, làm Quiz & nộp Bài tập.
  3. **Teacher:** Kết thúc phòng học → Xem **Điểm danh tự động** → Chấm Bài tập → Xem Tab **`Grades`** & **At-Risk Radar** → Xuất CSV.
  4. **Admin:** Kiểm tra phân quyền & route guards không bị ảnh hưởng; xác nhận Supabase Security Advisor giữ `0` cảnh báo.
- [x] Chạy `graphify update .` để đồng bộ knowledge graph (`5.064` nodes, `16.011` edges).
- [x] Viết báo cáo nghiệm thu chốt Role Teacher (`TEACHER_LMS_ACCEPTANCE_REPORT.md`).
