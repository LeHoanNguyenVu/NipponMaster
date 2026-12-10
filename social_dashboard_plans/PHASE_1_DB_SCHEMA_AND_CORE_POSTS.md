# PHASE 1: Database Schema & Core Posts API (Backend Foundation)

> **Mục tiêu:** Xây dựng nền tảng dữ liệu và API đầy đủ cho News Feed: tạo/sửa/xóa bài viết, upload ảnh đính kèm, thả reaction đa cảm xúc, bình luận 2 cấp, lưu bài viết (`bookmark`), và truy vấn Feed theo cursor pagination không N+1.
> **Phụ thuộc:** Phase 0.

---

## 1. Database Migration (`V38__create_social_core_tables.sql`)

### Các bảng cần tạo
1. **`social_posts`**
   - `id BIGSERIAL PRIMARY KEY`
   - `author_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE`
   - `post_type VARCHAR(24) NOT NULL DEFAULT 'TEXT'` (`TEXT`, `QUESTION`, `ACHIEVEMENT`, `POLL`, `RESOURCE_SHARE`)
   - `content TEXT NOT NULL` (tối đa 3000 ký tự)
   - `jlpt_tag VARCHAR(12)` (`STARTER`, `N5`, `N4`, `N3`, `N2`, `N1`, nullable)
   - `topic_tag VARCHAR(32)` (`QA`, `STUDY_LOG`, `TIP`, `CULTURE`, `MILESTONE`, nullable)
   - `visibility VARCHAR(16) NOT NULL DEFAULT 'PUBLIC'` (`PUBLIC`, `FRIENDS`)
   - `media_urls JSONB NOT NULL DEFAULT '[]'::jsonb` (mảng tối đa 4 object `{ url, width, height, alt }`)
   - `metadata JSONB NOT NULL DEFAULT '{}'::jsonb` (mở rộng sẵn cho Poll / Resource Share ở Phase 5)
   - `reaction_count INT NOT NULL DEFAULT 0`
   - `comment_count INT NOT NULL DEFAULT 0`
   - `is_pinned BOOLEAN NOT NULL DEFAULT FALSE`
   - `status VARCHAR(16) NOT NULL DEFAULT 'ACTIVE'` (`ACTIVE`, `HIDDEN`, `DELETED`)
   - `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`, `updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
   - **Index:** `(status, created_at DESC, id DESC)`, `(author_id, created_at DESC)`, `(jlpt_tag, created_at DESC)`.

2. **`social_post_reactions`**
   - `post_id BIGINT NOT NULL REFERENCES social_posts(id) ON DELETE CASCADE`
   - `user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE`
   - `reaction_type VARCHAR(16) NOT NULL` (`LIKE`, `HELPFUL`, `FIRE`)
   - `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
   - `PRIMARY KEY (post_id, user_id)` (mỗi user chỉ chọn 1 loại reaction trên 1 bài, bấm lại để gỡ hoặc đổi loại).

3. **`social_post_comments`**
   - `id BIGSERIAL PRIMARY KEY`
   - `post_id BIGINT NOT NULL REFERENCES social_posts(id) ON DELETE CASCADE`
   - `author_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE`
   - `parent_id BIGINT REFERENCES social_post_comments(id) ON DELETE CASCADE` (chỉ cho lồng tối đa 2 cấp)
   - `content TEXT NOT NULL` (tối đa 1000 ký tự)
   - `status VARCHAR(16) NOT NULL DEFAULT 'ACTIVE'` (`ACTIVE`, `DELETED`)
   - `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
   - **Index:** `(post_id, status, created_at ASC)`.

4. **`social_saved_posts`**
   - `user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE`
   - `post_id BIGINT NOT NULL REFERENCES social_posts(id) ON DELETE CASCADE`
   - `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
   - `PRIMARY KEY (user_id, post_id)`.

---

## 2. Danh sách Task Chi tiết

### Task 1.1: Tạo Migration `V38__create_social_core_tables.sql` & Dữ liệu Seed
- **Mô tả:** Viết migration tạo 4 bảng trên + index tối ưu cho feed cursor pagination. Bổ sung 6–8 bài đăng mẫu tiếng Nhật (nếu bảng rỗng và có user trong DB) để tránh màn hình trống khi demo.
- **Tiêu chí nghiệm thu:**
  - [x] File migration `V38` hoàn thiện 4 bảng + index + seed 6 bài tiếng Nhật an toàn (chạy khi khởi động lại backend).
  - [x] Mọi foreign key tới `users(id)` khớp đúng kiểu dữ liệu (`BIGINT`).
- **Files:** `backend/src/main/resources/db/migration/V38__create_social_core_tables.sql`
- **Scope:** Small (1 file).

### Task 1.2: Service Upload Ảnh An toàn (`SocialMediaService`)
- **Mô tả:** Viết service kiểm tra magic bytes (`JPEG`, `PNG`, `WEBP`), giới hạn `<= 5MB`, sinh path `social/posts/{userId}/{uuid}.{ext}` và upload lên Supabase Storage qua `StorageService`.
- **Tiêu chí nghiệm thu:**
  - [x] Từ chối file giả đuôi `.png` nhưng nội dung là text/HTML/SVG (`400 Bad Request`).
  - [x] Từ chối file vượt quá `5MB`.
  - [x] Trả về `{ url, contentType, sizeBytes }`.
- **Files:** `SocialMediaService.java`, `SocialMediaController.java`, `SocialMediaServiceTest.java`
- **Scope:** Small (3 files).

### Task 1.3: Backend CRUD Bài đăng & Feed Cursor Pagination (`SocialPostService`)
- **Mô tả:** Triển khai:
  - `GET /api/v1/social/posts?tab=ALL|FRIENDS|SAVED&jlpt=N5&topic=QA&q=...&cursor=...&limit=10`
  - `POST /api/v1/social/posts` (validate content, tối đa 4 ảnh từ domain Supabase hợp lệ)
  - `PUT /api/v1/social/posts/{id}` (chỉ chính chủ sửa được nội dung/tag)
  - `DELETE /api/v1/social/posts/{id}` (soft-delete `status='DELETED'`, chỉ chính chủ hoặc `ROLE_ADMIN`)
  - `POST /api/v1/social/posts/{id}/furigana` (tái sử dụng `ReadingTokenizerService` để trả token Furigana cho đoạn tiếng Nhật trong bài post).
- **Tiêu chí nghiệm thu:**
  - [x] Truy vấn Feed trả kèm thông tin tác giả (`fullName`, `avatarUrl`, `jlptLevel`, `role`), `myReaction`, `isSaved`, `reactionCountsByType` theo batch (không N+1).
  - [x] Bài `visibility = 'FRIENDS'` chỉ hiển thị với chính chủ và Admin (Phase 4 sẽ bổ sung bạn bè `ACCEPTED`).
  - [x] User B không thể sửa/xóa bài của User A (`403 Forbidden`).
- **Files:** `SocialPostDtos.java`, `SocialPostRepository.java`, `SocialPostService.java`, `SocialPostController.java`, `SocialPostServiceTest.java`
- **Scope:** Medium (5 files).

### Task 1.4: Backend Reactions, Comments 2 Cấp & Bookmark
- **Mô tả:** Triển khai:
  - `PUT /api/v1/social/posts/{id}/reaction` (`{ type: "LIKE" | "HELPFUL" | "FIRE" | null }` — toggle/switch atomic và cập nhật `reaction_count`).
  - `GET /api/v1/social/posts/{id}/comments?cursor=...&limit=20` (trả danh sách comment gốc kèm replies lồng cấp 2).
  - `POST /api/v1/social/posts/{id}/comments` (hỗ trợ `parentId`; nếu `parentId` trỏ tới 1 reply cấp 2 thì tự quy về comment gốc để giữ phẳng 2 cấp như Facebook).
  - `DELETE /api/v1/social/comments/{commentId}` (chính chủ comment, chủ bài viết hoặc Admin).
  - `POST /api/v1/social/posts/{id}/save` (toggle lưu/bỏ lưu).
- **Tiêu chí nghiệm thu:**
  - [x] `reaction_count` và `comment_count` luôn đồng bộ chính xác sau khi thêm/xóa/toggle.
  - [x] Không cho bình luận vào bài viết đã `DELETED` hoặc `HIDDEN`.
- **Files:** `SocialPostService.java`, `SocialPostController.java`, `SocialPostServiceTest.java`
- **Scope:** Medium (3–4 files).

---

## Checkpoint Phase 1
- [x] `mvn -q test "-Dtest=com.nihongo.api.modules.social.**"` pass 100%.
- [x] Đã khởi động lại backend, Flyway `V38` tạo bảng & seed 6 bài mẫu thành công, kiểm thử live end-to-end toàn bộ API (POST/GET/PUT/DELETE/reaction/comment/save/furigana) trả `200`/`201`.
- [x] Chạy `graphify update .`.
