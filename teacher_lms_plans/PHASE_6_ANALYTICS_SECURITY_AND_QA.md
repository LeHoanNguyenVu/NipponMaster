# PHASE 6: Báo cáo Chuyên cần, At-Risk Radar, Kiểm toán Bảo mật & QA Toàn diện (`V52`)

> **Mục tiêu:** Đưa toàn bộ hệ sinh thái **Role Teacher** đạt chuẩn sẵn sàng sản xuất: hoàn thiện báo cáo tiến độ & cảnh báo học viên tụt nhịp (`At-Risk Radar`), tối ưu index DB & kiểm tra **100% Supabase RLS = 0 lỗ hổng**, rà soát bảo mật bằng `security-auditor` & `code-reviewer`, và chạy vòng nghiệm thu E2E đa vai trò (Teacher ↔ Student ↔ Admin).
> **Phụ thuộc:** Phase 4 & Phase 5.

---

## 1. Báo cáo Tiến độ, Chuyên cần & At-Risk Radar (Teacher)

- [ ] **API `GET /api/v1/teacher/courses/{classroomId}/analytics`:**
  - Tổng hợp cho từng học viên trong lớp:
    - `% hoàn thành học liệu (Mark as done)`
    - `Điểm TB Quiz & Bài tập`
    - `Tỷ lệ chuyên cần` (từ `meeting_participants` so với tổng buổi `COMPLETED` trong `class_schedules`)
    - `Cờ cảnh báo At-Risk`: tự gắn nhãn **Cần hỗ trợ** nếu hoàn thành `< 40%` HOẶC vắng `>= 2` buổi gần nhất HOẶC điểm TB `< 50%`.
- [ ] **API `POST /api/v1/teacher/courses/{classroomId}/students/{studentId}/remind`:** Teacher gửi 1 thông báo nhắc nhở học tập (`COURSE_REMINDER`) kèm lời nhắn tùy chọn trực tiếp tới chuông TopBar (SSE) của học viên tụt tiến độ (rate-limit 3 lần/ngày/học viên).
- [ ] **UI Tab `Học viên & Chuyên cần` trong `CourseDetailScreen.tsx` & `DashboardTeacher.tsx`:**
  - Thẻ KPI lớp học (Sĩ số, % hoàn thành TB, Tỷ lệ chuyên cần, Số học viên cần hỗ trợ).
  - Nút lọc nhanh **"Chỉ xem học viên cần hỗ trợ"** + nút **Nhắn tin / Gửi nhắc nhở nhanh** (gửi thông báo tới học viên hoặc mở chat).
  - Nút **Xuất báo cáo lớp học (CSV UTF-8 BOM)** mở chuẩn tiếng Việt trên Excel.

---

## 2. Migration `V52__teacher_lms_indexes_and_rls_audit.sql`

- [ ] Bổ sung các composite index còn thiếu cho truy vấn tải cao:
  - `classroom_students(student_id, status)`
  - `course_item_completions(student_id, item_id)`
  - `class_schedules(classroom_id, start_time, status)`
  - `meeting_participants(room_id, user_id)`
  - `course_submissions(assignment_id, status)`
- [ ] Chạy khối `DO $$ ... END $$;` tự động bật `ENABLE ROW LEVEL SECURITY` cho mọi bảng `public` chưa bật RLS — bảo đảm **Supabase Security Advisor = 0 Errors / 0 Warnings**.

---

## 3. Kiểm toán Bảo mật & Chất lượng Mã nguồn

- [ ] Gọi **`security-auditor`** kiểm tra toàn bộ module `teacher/` (`course`, `schedule`, `meet`, `assessment`):
  - Kiểm tra **IDOR / Broken Access Control**: Student A không thể xem tài liệu, bảng điểm, bài nộp, lịch hoặc vào phòng `CLASS_ONLY` của lớp chưa đăng ký; Teacher A không thể sửa lớp/chấm bài/tắt phòng của Teacher B.
  - Kiểm tra **WebSocket Security**: join-token ngắn hạn 1 lần, không rò JWT trong URL log, kiểm tra quyền Host trên server cho mọi `HOST_ACTION`, chống spam tin nhắn chat phòng học.
  - Kiểm tra **Upload & XSS**: magic bytes + MIME + size cap, không render raw HTML chưa sanitize trong mô tả lớp/thông báo/feedback, validate URL `meetingUrl` / `externalUrl` (chặn `javascript:` / SSRF).
  - Kiểm tra **Supabase RLS**: xác nhận trực tiếp trên DB `VERIFY_NO_RLS=0`, `VERIFY_ALWAYS_TRUE_POLICIES=0`, `VERIFY_EXT_IN_PUBLIC=0`.
- [ ] Gọi **`code-reviewer`** đánh giá kiến trúc, hiệu năng query (tránh N+1 ở danh sách Section/Item/Grades), xử lý bộ nhớ WebRTC (`close()` peer connections & `stop()` media tracks khi rời phòng / unmount component!).
- [ ] Khắc phục 100% phát hiện mức **Critical** và **High** từ 2 bước trên.

---

## 4. Nghiệm thu Cuối cùng (Final Verification Checklist)

- [ ] **Backend Tests:** `mvn -q test "-Dtest=com.nihongo.api.modules.teacher.**,com.nihongo.api.modules.social.**,com.nihongo.api.modules.auth.**"` — **PASS (`0` lỗi)**.
- [ ] **Frontend Build & Types:** `npx tsc --noEmit` & `npm run build` — **PASS (`0` lỗi)**.
- [ ] **Live Chrome E2E Multi-Role Walkthrough (`0` console errors, `0` failed APIs):**
  1. **Teacher:** Đăng nhập → Tạo khóa học mới → Tạo Section + Upload tài liệu + Link + Quiz + Bài tập → Tạo lịch dạy lặp tuần → Tạo phòng học Online & gắn vào lịch → Mở phòng học.
  2. **Student:** Mở module **`Khóa học`** → Đăng ký lớp → Gắn sao `★` → Xem chấm đỏ trên box **Lịch** của **Social Dashboard** → Click chấm đỏ → Bấm **`Vào phòng học Online`** tham gia cùng Teacher (Chat, Giơ tay, Reaction) → Quay lại khóa học tải tài liệu, bấm `Mark as done`, làm Quiz & nộp Bài tập.
  3. **Teacher:** Kết thúc phòng học → Xem **Điểm danh tự động** → Chấm Bài tập → Xem Tab **`Grades`** & **At-Risk Radar** → Xuất CSV.
  4. **Admin:** Kiểm tra phân quyền & route guards không bị ảnh hưởng; xác nhận Supabase Security Advisor giữ `0` cảnh báo.
- [ ] Dọn sạch toàn bộ dữ liệu test tạm sau QA & xóa mọi file `recording*.mp4`.
- [ ] Chạy `graphify update .` để đồng bộ knowledge graph.
- [ ] Viết báo cáo nghiệm thu chốt Role Teacher.
