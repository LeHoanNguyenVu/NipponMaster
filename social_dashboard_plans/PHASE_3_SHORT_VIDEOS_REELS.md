# PHASE 3: Short Videos / Reels Học Tiếng Nhật

> **Mục tiêu:** Đưa trải nghiệm **Short Videos (Reels)** chuẩn mạng xã hội vào đầu bảng tin: thanh thẻ dọc 9:16 cuộn ngang trên Dashboard, trình xem toàn màn hình lướt dọc kiểu Facebook Reels / TikTok, hỗ trợ học viên & giảng viên đăng video ngắn luyện phát âm/mẹo Kanji/kaiwa kèm phụ đề song ngữ JP–VI.
> **Phụ thuộc:** Phase 2 (độc lập với Phase 4).

---

## 1. Database Migration (`V39__create_social_short_videos.sql`)

### Các bảng cần tạo
1. **`social_short_videos`**
   - `id BIGSERIAL PRIMARY KEY`
   - `author_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE`
   - `title VARCHAR(160) NOT NULL`
   - `description VARCHAR(500)`
   - `video_url TEXT NOT NULL` (Supabase Storage `social-videos` public URL)
   - `thumbnail_url TEXT` (ảnh bìa 9:16 tự chụp từ frame đầu trên client bằng `<canvas>` khi upload!)
   - `duration_sec INT NOT NULL DEFAULT 0` (tối đa `60` giây)
   - `jlpt_tag VARCHAR(12)` (`STARTER`, `N5`..`N1`)
   - `category VARCHAR(32) NOT NULL DEFAULT 'KAIWA'` (`KAIWA`, `PRONUNCIATION`, `KANJI_TIP`, `GRAMMAR_TIP`, `CULTURE`, `JLPT_HACK`)
   - `subtitles JSONB NOT NULL DEFAULT '[]'::jsonb` (tùy chọn: mảng `{ startSec, endSec, textJa, textVi }` để hiện phụ đề học tập đồng bộ theo `currentTime`!)
   - `view_count BIGINT NOT NULL DEFAULT 0`
   - `like_count INT NOT NULL DEFAULT 0`
   - `comment_count INT NOT NULL DEFAULT 0`
   - `status VARCHAR(16) NOT NULL DEFAULT 'ACTIVE'` (`ACTIVE`, `HIDDEN`, `DELETED`)
   - `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
   - **Index:** `(status, created_at DESC, id DESC)`, `(jlpt_tag, created_at DESC)`.

2. **`social_video_likes`**
   - `video_id BIGINT NOT NULL REFERENCES social_short_videos(id) ON DELETE CASCADE`
   - `user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE`
   - `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
   - `PRIMARY KEY (video_id, user_id)`.

3. **`social_video_comments`**
   - `id BIGSERIAL PRIMARY KEY`
   - `video_id BIGINT NOT NULL REFERENCES social_short_videos(id) ON DELETE CASCADE`
   - `author_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE`
   - `content TEXT NOT NULL` (tối đa 500 ký tự)
   - `status VARCHAR(16) NOT NULL DEFAULT 'ACTIVE'`
   - `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`.

---

## 2. Danh sách Task Chi tiết

### Task 3.1: Migration `V39` & Backend Upload Video Ngắn + CRUD (`ShortVideoService`)
- **Mô tả:**
  - Validate file video upload: định dạng `video/mp4` hoặc `video/webm`, kiểm tra magic bytes (`ftyp` cho MP4, `1A 45 DF A3` cho WebM), dung lượng `<= 30MB`, thời lượng `<= 60s`.
  - Hỗ trợ upload kèm ảnh `thumbnail` JPEG (`<= 1MB`) do trình duyệt trích xuất từ frame 0.5s để thẻ Reels hiển thị ảnh sắc nét ngay mà không cần tải file video.
  - API:
    - `GET /api/v1/social/videos?jlpt=...&category=...&cursor=...&limit=10`
    - `POST /api/v1/social/videos` (multipart: `video`, `thumbnail`, `metadataJson`)
    - `DELETE /api/v1/social/videos/{id}` (chính chủ hoặc `ROLE_ADMIN`)
    - `POST /api/v1/social/videos/{id}/view` (chống spam đếm view bằng Redis key `social:vview:{videoId}:{userId}` TTL 5 phút)
    - `POST /api/v1/social/videos/{id}/like` (toggle)
    - `GET/POST /api/v1/social/videos/{id}/comments`.
- **Tiêu chí nghiệm thu:**
  - [ ] Từ chối file không phải MP4/WebM hoặc vượt `30MB` (`400 Bad Request`).
  - [ ] Đếm view chỉ tăng 1 lần/user trong cửa sổ 5 phút (Redis deduplication).
  - [ ] Chính chủ mới xóa được video (kiểm tra IDOR bằng unit test).
- **Files:** `V39__create_social_short_videos.sql`, `ShortVideoDtos.java`, `ShortVideoRepository.java`, `ShortVideoService.java`, `ShortVideoController.java`, `ShortVideoServiceTest.java`
- **Scope:** Medium (6 files).

### Task 3.2: Frontend `ReelsStrip.tsx` & `UploadShortVideoModal.tsx`
- **Mô tả:**
  - Gắn `ReelsStrip` ngay dưới `PostComposer` trên `CenterNewsFeed`: thanh cuộn ngang gồm thẻ đầu tiên `+ Tạo Short Video` và 4–8 thẻ video dọc 9:16 (hiển thị thumbnail, badge JLPT, tiêu đề 2 dòng, lượt xem, thời lượng).
  - `UploadShortVideoModal`: chọn file MP4/WebM, tự kiểm tra `video.duration <= 60s` trên trình duyệt + tự chụp thumbnail bằng `<canvas>` ẩn, nhập tiêu đề, chọn tag JLPT & danh mục, tùy chọn nhập dòng phụ đề JP/VI đơn giản, hiển thị progress bar khi upload.
- **Tiêu chí nghiệm thu:**
  - [ ] Chặn ngay ở client nếu video > 60 giây hoặc > 30MB với thông báo rõ ràng.
  - [ ] Tự sinh thumbnail từ video thành công trước khi upload.
- **Files:** `ReelsStrip.tsx`, `UploadShortVideoModal.tsx`, cập nhật `socialApi.ts` & `SocialDashboard.tsx`
- **Scope:** Medium (4 files).

### Task 3.3: Frontend `ReelsViewerModal.tsx` (Trình xem dọc toàn màn hình kiểu Reels)
- **Mô tả:**
  - Mở khi bấm vào bất kỳ thẻ nào trên `ReelsStrip` hoặc link `#/dashboard/reels/{id}`.
  - Hỗ trợ lướt dọc bằng cuộn chuột / phím `↑ ↓` / vuốt cảm ứng (CSS `snap-y snap-mandatory`).
  - Nút bên phải: Tim (`like_count`), Bình luận (mở drawer comment bên cạnh video), Tốc độ phát (`0.75x` / `1x` / `1.25x` — cực hữu ích khi luyện nghe tiếng Nhật!), Bật/tắt tiếng, Bật/tắt phụ đề JP–VI.
  - Chỉ phát video đang nằm trong khung nhìn (`IntersectionObserver`), tự động pause video đã lướt qua và ghi nhận 1 lượt xem sau khi xem >= 3 giây.
- **Tiêu chí nghiệm thu:**
  - [ ] Lướt mượt qua nhiều video, không bị phát chồng tiếng 2 video cùng lúc.
  - [ ] Chuyển tốc độ `0.75x` và bật/tắt phụ đề hoạt động tức thì.
  - [ ] Bấm `ESC` hoặc nút đóng dừng phát video hoàn toàn.
- **Files:** `ReelsViewerModal.tsx`
- **Scope:** Small–Medium (1–2 files).

---

## Checkpoint Phase 3
- [ ] `mvn -q test "-Dtest=com.nihongo.api.modules.social.**"` pass.
- [ ] `npx tsc --noEmit` đạt `0` lỗi.
- [ ] Test trực tiếp trên Chrome: upload 1 video MP4 ngắn (5–10s) → thấy ngay trên `ReelsStrip` kèm thumbnail → mở `ReelsViewerModal` xem, đổi tốc độ `0.75x`, thả tim, bình luận, đóng modal kiểm tra tắt tiếng sạch.
- [ ] Chạy `graphify update .`.
