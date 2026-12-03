# PHASE 6: Kiểm duyệt Cộng đồng, Hardening Bảo mật & QA Go-Live

> **Mục tiêu:** Hoàn thiện công cụ quản trị cộng đồng cho Admin, khóa chặt mọi bề mặt tấn công bảo mật (đặc biệt để vượt qua kiểm thử Burp Suite), tối ưu hiệu năng truy vấn, và chạy E2E tổng lực trước khi ra mắt.
> **Phụ thuộc:** Phase 1 → Phase 5.

---

## 1. Database Migration (`V42__create_social_reports.sql`)

### Bảng cần tạo
- **`social_reports`**
  - `id BIGSERIAL PRIMARY KEY`
  - `reporter_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE`
  - `target_type VARCHAR(24) NOT NULL` (`POST`, `COMMENT`, `VIDEO`, `STORY`)
  - `target_id BIGINT NOT NULL`
  - `reason VARCHAR(32) NOT NULL` (`SPAM`, `INAPPROPRIATE`, `HARASSMENT`, `MISINFORMATION`, `OTHER`)
  - `detail VARCHAR(400)`
  - `status VARCHAR(16) NOT NULL DEFAULT 'PENDING'` (`PENDING`, `RESOLVED_HIDDEN`, `DISMISSED`)
  - `reviewed_by BIGINT REFERENCES users(id)`
  - `reviewed_at TIMESTAMPTZ`
  - `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
  - **Unique Index:** `UNIQUE (reporter_id, target_type, target_id)` (mỗi user chỉ báo cáo 1 đối tượng 1 lần).

---

## 2. Danh sách Task Chi tiết

### Task 6.1: Báo cáo Vi phạm & Tab Kiểm duyệt Cộng đồng trong `DashboardAdmin`
- **Mô tả:**
  - Student/Teacher: `POST /api/v1/social/reports` (nút *"Báo cáo"* trong menu `⋯` của `PostCard`, comment, `ReelsViewerModal`).
  - Admin (`@PreAuthorize("hasRole('ADMIN')")`):
    - `GET /api/v1/admin/social/reports?status=PENDING`
    - `POST /api/v1/admin/social/reports/{id}/hide` (ẩn bài/comment/video vi phạm + đánh dấu `RESOLVED_HIDDEN`)
    - `POST /api/v1/admin/social/reports/{id}/dismiss` (bỏ qua báo cáo sai)
    - `POST /api/v1/admin/social/posts/{id}/pin` (ghim thông báo quan trọng của NipponMaster lên đầu News Feed!).
  - Frontend: thêm tab **`Kiểm Duyệt Cộng Đồng`** vào `DashboardAdmin.tsx` (component `SocialModerationConsole.tsx` gọn, rõ, dễ xử lý trong 1 click giống `ReadingManagementConsole`).
- **Tiêu chí nghiệm thu:**
  - [ ] Tài khoản `STUDENT`/`TEACHER` gọi `/api/v1/admin/social/**` nhận `403 Forbidden`.
  - [ ] Bài bị Admin ẩn lập tức biến mất khỏi News Feed của học viên.
  - [ ] Bài được Admin ghim (`is_pinned = true`) luôn nằm trên đầu News Feed kèm nhãn `📌 Ghim từ NipponMaster`.
- **Files:** `V42__create_social_reports.sql`, `SocialModerationService.java`, `AdminSocialController.java`, `SocialModerationConsole.tsx`, cập nhật `DashboardAdmin.tsx`
- **Scope:** Medium (5 files).

### Task 6.2: Redis Rate-Limiting & Security Audit (Sẵn sàng cho Burp Suite)
- **Mô tả:**
  - Viết `SocialRateLimiter` dùng Redis `INCR` + `EXPIRE` (graceful fallback khi Redis down):
    - Tạo bài post: `<= 5` bài / 10 phút.
    - Upload video: `<= 3` video / 30 phút.
    - Bình luận / Tin nhắn chat: `<= 25` lượt / phút.
    - Gửi lời mời kết bạn: `<= 30` lượt / ngày.
    - Báo cáo vi phạm: `<= 10` lượt / giờ.
  - Chạy subagent `security-auditor` & `code-reviewer` kiểm tra toàn bộ `modules/social/**` và `screens/social/**` về:
    - **IDOR:** Thử thay đổi `postId`, `commentId`, `videoId`, `friendId`, `notificationId` của user khác → phải trả `403`/`404`.
    - **Stored XSS:** Đăng payload `<script>alert(1)</script>`, `<img src=x onerror=alert(1)>`, `javascript:alert(1)` trong post, comment, bio, poll, chat → xác nhận hiển thị thuần text, không thực thi JS.
    - **File Upload Bypass:** Đổi đuôi `.html`/`.svg`/`.exe` thành `.png`/`.mp4` → bị chặn bởi kiểm tra magic bytes.
    - **Broken Access Control:** Kiểm tra endpoint `/api/v1/admin/social/**` và bài viết `visibility = 'FRIENDS'` với user không phải bạn bè.
- **Tiêu chí nghiệm thu:**
  - [ ] Vượt ngưỡng rate-limit trả `HTTP 429 Too Many Requests` với thông báo tiếng Việt thân thiện.
  - [ ] Zero lỗi High/Critical từ `security-auditor` và test bảo mật tự động.
- **Files:** `SocialRateLimiter.java`, `SocialSecurityIntegrationTest.java`
- **Scope:** Small–Medium (2–3 files).

### Task 6.3: Kiểm thử E2E Tổng thể & Tối ưu Hiệu năng
- **Mô tả:**
  - Kiểm tra tốc độ tải trang `DashboardStudent` (Core Web Vitals: không layout shift khi load ảnh/Reels, ảnh dùng `loading="lazy"`, video dùng `preload="metadata"`).
  - Kiểm thử đầy đủ luồng trên Chrome thật (Desktop + Mobile):
    1. Học viên `STARTER` thấy feed + banner `Khóa Nhập Môn`, mở Quick Flashcard Modal.
    2. Đăng bài viết (text + ảnh + tag JLPT + bật Furigana + tạo Poll).
    3. Upload & xem Short Video toàn màn hình (đổi tốc độ `0.75x`, bật phụ đề).
    4. Kết bạn 2 chiều, kiểm tra Online xanh, xem Story 24h, nhắn tin Mini-Chat 1-1.
    5. Nhận thông báo thật trên `TopBar`.
    6. Báo cáo 1 bài viết → đăng nhập Admin vào tab `Kiểm Duyệt Cộng Đồng` ẩn bài → kiểm tra bài biến mất phía học viên.
- **Tiêu chí nghiệm thu:**
  - [ ] `mvn -q test` pass 100% toàn bộ module `social` và `auth`.
  - [ ] `npx tsc --noEmit` đạt `0` lỗi.
  - [ ] Toàn bộ 6 kịch bản E2E Chrome pass với `0` console error, `0` uncaught network 500.
  - [ ] `graphify update .` hoàn tất sạch.

---

## Checkpoint Hoàn tất (Go-Live)
- [ ] Tất cả 6 kịch bản E2E pass.
- [ ] Security audit (IDOR, XSS, Upload, RBAC, Rate-limit) đạt 100%.
- [ ] Cập nhật `PROJECT_PROGRESS.md` với trạng thái hoàn thành Social Learning Dashboard.
