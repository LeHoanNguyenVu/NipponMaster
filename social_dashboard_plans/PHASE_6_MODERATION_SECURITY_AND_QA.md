# PHASE 6: Kiểm duyệt Cộng đồng, Hardening Bảo mật & QA Go-Live

> **Mục tiêu:** Hoàn thiện công cụ quản trị cộng đồng cho Admin, khóa chặt mọi bề mặt tấn công bảo mật (đặc biệt để vượt qua kiểm thử Burp Suite), tối ưu hiệu năng truy vấn, và chạy E2E tổng lực trước khi ra mắt.
> **Phụ thuộc:** Phase 1 → Phase 5.

---

## 1. Database Migration (`V45__create_social_reports.sql`)
> *Lưu ý:* Số thứ tự Flyway thực tế là `V45` (nối tiếp `V42` Polls/Notifications/Chat, `V43` Chat Media, `V44` Group Chat Rooms).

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
  - [x] Tài khoản `STUDENT`/`TEACHER` gọi `/api/v1/admin/social/**` nhận `403 Forbidden` (`@PreAuthorize("hasRole('ADMIN')")` + `SecurityConfig`).
  - [x] Bài bị Admin ẩn lập tức biến mất khỏi News Feed của học viên (`status = 'HIDDEN'`, đồng thời tự bỏ ghim).
  - [x] Bài được Admin ghim (`is_pinned = true`) luôn nằm trên đầu News Feed kèm nhãn `📌 Ghim từ NipponMaster`.
- **Files:** `V45__create_social_reports.sql`, `SocialModerationDtos.java`, `SocialModerationRepository.java`, `SocialModerationService.java`, `SocialReportController.java`, `AdminSocialController.java`, `SocialModerationServiceTest.java`, `ReportModal.tsx`, `SocialModerationConsole.tsx`, cập nhật `PostCard.tsx`, `ReelsStrip.tsx`, `DashboardAdmin.tsx`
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
  - [x] Vượt ngưỡng rate-limit trả `HTTP 429 Too Many Requests` kèm header `Retry-After` và thông báo tiếng Việt thân thiện (`GlobalExceptionHandler` + `SocialRateLimiter` tự hồi phục TTL).
  - [x] Zero lỗi High/Critical còn tồn đọng sau khi xử lý triệt để toàn bộ phát hiện từ `security-auditor` & `code-reviewer` (fix Block Bypass, fix bảng `social_post_comments`, rate-limit media upload, fail-closed Supabase URL check, enforcement `BLOCKED` trên Reels/Stories, giới hạn `MAX_ROOM_MEMBERS`, fix race condition outbox MiniChat).
- **Files:** `SocialRateLimiter.java`, `SocialRateLimitException.java`, `SocialRateLimiterTest.java`, `GlobalExceptionHandler.java`, `SocialSecurityLimits.java`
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
  - [x] `mvn -q test` pass 100% toàn bộ module `social` và `auth` (`MVN_TEST_EXIT=0`).
  - [x] `npx tsc --noEmit` đạt `0` lỗi (`TSC_EXIT=0`).
  - [ ] Toàn bộ 6 kịch bản E2E Chrome sau khi khởi động lại backend (nạp `V44` + `V45`).
  - [x] `graphify update .` hoàn tất sạch (`GRAPHIFY_EXIT=0`).

---

## Checkpoint Hoàn tất (Go-Live)
- [x] Toàn bộ code Phase 0 → Phase 6 hoàn tất, unit test + typecheck + Graphify pass 100%.
- [x] Security audit & Code review (IDOR, XSS, Upload, RBAC, Rate-limit, Block Bypass, Outbox race) đạt 0 lỗi Critical/High.
- [ ] Khởi động lại backend nạp `V44` + `V45` và chạy kiểm thử trực tiếp tab `Kiểm Duyệt Cộng Đồng` trong `DashboardAdmin`.
