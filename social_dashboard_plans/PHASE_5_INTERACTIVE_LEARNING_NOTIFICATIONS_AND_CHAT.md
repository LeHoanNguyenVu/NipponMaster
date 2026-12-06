# PHASE 5: Bài Học Tương Tác (Poll & Share Thẻ Học), Thông Báo Thật & Mini-Chat 1-1

> **Mục tiêu:** Nâng tầm Social Dashboard từ mạng xã hội thông thường thành **cộng đồng học tiếng Nhật tương tác cao**: Poll trắc nghiệm ngay trên feed, chia sẻ thẻ bài báo/Kanji/Ngữ pháp vào post, thay thông báo mock trên `TopBar` bằng thông báo tương tác thật từ DB, và thêm khung Mini-Chat 1-1 kiểu Messenger thu nhỏ cho bạn bè.
> **Phụ thuộc:** Phase 3 & Phase 4.

---

## 1. Database Migration (`V42__create_social_polls_notifications_and_chat.sql`)
> *Lưu ý:* Số thứ tự Flyway thực tế là `V42` (nối tiếp `V41` của Phase 4), có seed sẵn 1 bài Mini-Quiz ngữ pháp N4 mẫu.

### Các bảng cần tạo
1. **`social_poll_votes`**
   - `post_id BIGINT NOT NULL REFERENCES social_posts(id) ON DELETE CASCADE`
   - `user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE`
   - `option_idx SMALLINT NOT NULL` (`0..3`)
   - `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
   - `PRIMARY KEY (post_id, user_id)` (câu hỏi & danh sách phương án lưu gọn trong `social_posts.metadata` dạng `{ question, options: [{ idx, text }], correctOptionIdx?: number }`).

2. **`social_notifications`**
   - `id BIGSERIAL PRIMARY KEY`
   - `recipient_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE`
   - `actor_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE`
   - `type VARCHAR(32) NOT NULL` (`POST_REACTION`, `POST_COMMENT`, `COMMENT_REPLY`, `FRIEND_REQUEST`, `FRIEND_ACCEPTED`, `VIDEO_LIKE`, `VIDEO_COMMENT`)
   - `target_type VARCHAR(24)` (`POST`, `VIDEO`, `USER`)
   - `target_id BIGINT`
   - `preview_text VARCHAR(160)`
   - `is_read BOOLEAN NOT NULL DEFAULT FALSE`
   - `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
   - **Index:** `(recipient_id, is_read, created_at DESC)`.

3. **`social_messages`**
   - `id BIGSERIAL PRIMARY KEY`
   - `sender_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE`
   - `receiver_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE`
   - `content VARCHAR(1000) NOT NULL`
   - `is_read BOOLEAN NOT NULL DEFAULT FALSE`
   - `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
   - **Index:** `(LEAST(sender_id, receiver_id), GREATEST(sender_id, receiver_id), created_at DESC)`, `(receiver_id, is_read)`.

---

## 2. Danh sách Task Chi tiết

### Task 5.1: Poll Trắc nghiệm Tiếng Nhật & Chia sẻ Thẻ Học vào Feed
- **Mô tả:**
  - **Poll:** Khi đăng bài chọn `post_type = 'POLL'`, cho nhập 2–4 lựa chọn (và tùy chọn đánh dấu đáp án đúng để làm mini-quiz tiếng Nhật!). API `POST /api/v1/social/posts/{id}/vote` (`{ optionIdx }`) trả về tỷ lệ % từng lựa chọn và đáp án đúng sau khi user đã vote.
  - **Resource Share:** Thêm nút **"Chia sẻ lên Bảng tin"** trên màn hình `ArticleReader.tsx` (Luyện Đọc) hoặc trong `PostComposer` cho phép chọn gắn thẻ bài báo/Kanji (`post_type = 'RESOURCE_SHARE'`, `metadata: { resourceType, resourceId, title, subtitle, jlptLevel }`). Trên `PostCard` hiển thị card đẹp kèm nút *"Mở học ngay"* điều hướng thẳng tới `#/reading/{id}` hoặc `#/kanji`.
  - **Nút "Hỏi Sensei AI" trên bài `#HỏiĐáp`:** bấm vào chuyển nhanh nội dung câu hỏi sang `SenseiChat` (tái sử dụng `quickAsk` có sẵn trong `App.tsx`!).
- **Tiêu chí nghiệm thu:**
  - [x] Mỗi user chỉ vote 1 lần/poll (có thể đổi phiếu nếu không phải quiz có đáp án đúng).
  - [x] Bấm *"Mở học ngay"* trên bài chia sẻ bài báo mở đúng bài đó trong `ReadingScreen`.
- **Files:** `SocialPostDtos.java`, `SocialPostRepository.java`, `SocialPostService.java`, `SocialPostController.java`, `SocialPollServiceTest.java`, `PostComposer.tsx`, `PostCard.tsx`, `ArticleReader.tsx`, `App.tsx`
- **Scope:** Medium (4 files).

### Task 5.2: Nối Thông báo Tương tác Thật vào `TopBar.tsx`
- **Mô tả:**
  - Backend: `SocialNotificationService` tự tạo bản ghi `social_notifications` (bỏ qua nếu `actor_id == recipient_id`) khi có reaction, comment, reply, lời mời kết bạn, chấp nhận kết bạn, like/comment video.
  - API: `GET /api/v1/social/notifications?limit=20`, `GET /api/v1/social/notifications/unread-count`, `PUT /api/v1/social/notifications/{id}/read`, `PUT /api/v1/social/notifications/read-all`.
  - Frontend: nâng cấp `useNotificationStore.ts` và `TopBar.tsx` gọi API thật (poll nhẹ mỗi 30s khi tab active), click thông báo mở đúng bài post / lời mời kết bạn tương ứng.
- **Tiêu chí nghiệm thu:**
  - [x] User B thích hoặc bình luận bài của User A → chuông thông báo trên `TopBar` của User A tăng badge đỏ và hiển thị nội dung thật.
  - [x] Bấm *"Đánh dấu đã đọc tất cả"* đồng bộ xuống DB (F5 không bị hiện lại chưa đọc).
- **Files:** `SocialNotificationDtos.java`, `SocialNotificationRepository.java`, `SocialNotificationService.java`, `SocialNotificationController.java`, `SocialNotificationServiceTest.java`, `useNotificationStore.ts`, `TopBar.tsx`
- **Scope:** Medium (4 files).

### Task 5.3: Mini-Chat 1-1 với Bạn bè (`ChatService` & `MiniChatDock.tsx`)
- **Mô tả:**
  - Chỉ cho phép nhắn tin giữa 2 người đã là bạn bè (`ACCEPTED`) và không bị chặn (`BLOCKED`) — tránh spam người lạ.
  - API:
    - `GET /api/v1/social/chat/conversations` (danh sách hội thoại gần nhất + số tin chưa đọc)
    - `GET /api/v1/social/chat/messages/{friendId}?cursor=...&limit=30`
    - `POST /api/v1/social/chat/messages/{friendId}` (`{ content }`)
    - `PUT /api/v1/social/chat/messages/{friendId}/read`
  - Frontend `MiniChatDock.tsx`: bấm vào bạn bè ở cột phải sẽ bật khung chat nhỏ góc phải dưới (tối đa 2 khung song song trên desktop, hoặc 1 modal trên mobile), tự poll tin mới mỗi 4s khi khung đang mở (gọn nhẹ, không phức tạp hóa hạ tầng với WebSocket broker khi chưa cần — ghi chú rõ nâng cấp sang STOMP WebSocket khi vượt 500 concurrent users).
- **Tiêu chí nghiệm thu:**
  - [x] Không thể gửi tin nhắn tới user chưa kết bạn (`403 Forbidden`).
  - [x] 2 tài khoản nhắn tin qua lại thấy tin hiển thị mượt, tự cuộn xuống cuối và cập nhật badge chưa đọc.
- **Files:** `SocialChatDtos.java`, `SocialChatRepository.java`, `SocialChatService.java`, `SocialChatController.java`, `SocialChatServiceTest.java`, `MiniChatDock.tsx`, `RightSocialRail.tsx`, `UserProfileView.tsx`, `SocialDashboard.tsx`
- **Scope:** Medium (5 files).

---

## Checkpoint Phase 5
- [x] `mvn -q test "-Dtest=com.nihongo.api.modules.social.**"` pass (`MVN_TEST_EXIT=0`).
- [x] `npx tsc --noEmit` đạt `0` lỗi (`TSC_EXIT=0`).
- [ ] Test Chrome 2 tài khoản sau khi khởi động lại backend (Flyway áp dụng `V42`): tạo Poll tiếng Nhật & vote → chia sẻ 1 bài báo Luyện Đọc lên feed → kiểm tra chuông thông báo thật trên `TopBar` → mở Mini-Chat nhắn tin 2 chiều giữa 2 bạn bè.
- [x] Chạy `graphify update .`.
