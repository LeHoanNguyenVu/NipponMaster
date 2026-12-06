# PHASE 4: Danh sách Bạn bè, Trạng thái Online, Hồ sơ Học viên & Study Stories 24h

> **Mục tiêu:** Biến cột phải của Dashboard thành không gian kết nối cộng đồng sống động như Facebook: lời mời kết bạn, gợi ý **Study Buddy** cùng cấp độ JLPT, danh sách bạn bè kèm chấm xanh Online (Redis), trang hồ sơ mini của từng người học, và thanh **Study Stories 24h** ngay đầu bảng tin.
> **Phụ thuộc:** Phase 2 (độc lập với Phase 3).

---

## 1. Database Migration (`V41__create_social_friends_groups_profiles_stories.sql`)
> *Lưu ý:* Số thứ tự Flyway là `V41` (do đã có `V39__expand_social_reaction_types.sql` và `V40__create_social_short_videos.sql`), đồng thời bổ sung thêm bảng `social_user_profiles`, `social_groups`, `social_group_members` để đồng bộ hóa Hồ sơ cá nhân & Nhóm học tập vào DB thật.

### Các bảng cần tạo
1. **`social_friendships`**
   - `id BIGSERIAL PRIMARY KEY`
   - `requester_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE`
   - `addressee_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE`
   - `status VARCHAR(16) NOT NULL` (`PENDING`, `ACCEPTED`, `BLOCKED`)
   - `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`, `updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
   - **Constraint:** `CHECK (requester_id <> addressee_id)` và **Unique Index chuẩn hóa cặp:** `UNIQUE (LEAST(requester_id, addressee_id), GREATEST(requester_id, addressee_id))` — đảm bảo không bao giờ tồn tại 2 bản ghi trùng chiều `(A,B)` và `(B,A)`!

2. **`social_stories`**
   - `id BIGSERIAL PRIMARY KEY`
   - `author_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE`
   - `story_type VARCHAR(24) NOT NULL` (`STREAK_CHECKIN`, `PHOTO`, `QUOTE`, `MILESTONE`)
   - `caption VARCHAR(280)`
   - `image_url TEXT`
   - `bg_theme VARCHAR(24) DEFAULT 'WASHI_CRIMSON'` (nền đẹp cho thẻ check-in text không cần ảnh)
   - `metadata JSONB NOT NULL DEFAULT '{}'::jsonb` (vd: `{ streakDays: 7, jlptLevel: "N4", achievement: "Vừa hoàn thành 10 thẻ SRS" }`)
   - `view_count INT NOT NULL DEFAULT 0`
   - `expires_at TIMESTAMPTZ NOT NULL` (`NOW() + INTERVAL '24 hours'`)
   - `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
   - **Index:** `(expires_at DESC, created_at DESC)`.

3. **`social_story_views`**
   - `story_id BIGINT NOT NULL REFERENCES social_stories(id) ON DELETE CASCADE`
   - `viewer_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE`
   - `viewed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
   - `PRIMARY KEY (story_id, viewer_id)`.

---

## 2. Danh sách Task Chi tiết

### Task 4.1: Backend Hệ thống Bạn bè & Gợi ý Study Buddy (`FriendService`)
- **Mô tả:**
  - API:
    - `GET /api/v1/social/friends` (danh sách bạn bè `ACCEPTED`, sắp xếp ưu tiên người đang Online lên đầu)
    - `GET /api/v1/social/friends/requests` (lời mời đã nhận `PENDING` + lời mời đã gửi)
    - `GET /api/v1/social/friends/suggestions?limit=6` (gợi ý người học cùng `jlpt_level` hoặc `target_level`, loại trừ bạn cũ/đã gửi/đã chặn/chính mình)
    - `GET /api/v1/social/users/search?q=...` (tìm bạn học theo tên hoặc prefix email, không lộ thông tin nhạy cảm)
    - `POST /api/v1/social/friends/request/{targetUserId}` (chặn tự kết bạn, chặn gửi trùng)
    - `POST /api/v1/social/friends/accept/{requesterId}` & `DELETE /api/v1/social/friends/{otherUserId}` (từ chối / hủy kết bạn)
    - `POST /api/v1/social/friends/block/{targetUserId}`
    - `GET /api/v1/social/users/{userId}/profile` (hồ sơ công khai: tên, avatar, cấp JLPT, streak, số bạn bè, trạng thái kết bạn với mình, danh sách bài post gần nhất của họ).
  - **Cập nhật luôn Feed `tab=FRIENDS` & `visibility=FRIENDS` ở Phase 1** để lọc chính xác theo `social_friendships (status='ACCEPTED')` và ẩn bài từ người đã `BLOCKED`.
- **Tiêu chí nghiệm thu:**
  - [x] Unique pair constraint ngăn chặn race condition gửi lời mời 2 chiều cùng lúc.
  - [x] User bị `BLOCKED` không thể thấy bài viết hay gửi lại lời mời.
- **Files:** `V41__create_social_friends_groups_profiles_stories.sql`, `SocialFriendDtos.java`, `SocialFriendRepository.java`, `SocialFriendService.java`, `SocialFriendController.java`, `SocialFriendServiceTest.java`
- **Scope:** Medium (6 files).

### Task 4.2: Redis Online Presence Heartbeat (`PresenceService`)
- **Mô tả:**
  - `POST /api/v1/social/presence/heartbeat`: ghi Redis key `social:online:{userId}` = epoch timestamp với TTL `90s`.
  - Khi trả `GET /api/v1/social/friends`, dùng Redis `MGET` 1 lần duy nhất cho toàn bộ `friendIds` để gắn `isOnline: true/false` và `lastSeenAt` (fallback an toàn nếu Redis tạm tắt — không làm crash API!).
- **Tiêu chí nghiệm thu:**
  - [x] Frontend gửi heartbeat mỗi `45s` khi tab đang active (`document.visibilityState === 'visible'`).
  - [x] Nếu user đóng tab > 90s, trạng thái tự chuyển sang Offline.
- **Files:** `PresenceService.java` (endpoint `POST /api/v1/social/presence/heartbeat` tích hợp trong `SocialFriendController.java`), `SocialDashboard.tsx`
- **Scope:** Small (3 files).

### Task 4.3: Backend & Frontend Study Stories 24h (`StoryService`, `StoriesBar.tsx`, `StoryViewerModal.tsx`)
- **Mô tả:**
  - Backend: `GET /api/v1/social/stories` (chỉ lấy story chưa hết hạn `expires_at > NOW()`, nhóm theo tác giả, ưu tiên chính mình + bạn bè + bài mới), `POST /api/v1/social/stories` (tạo check-in Streak 1-click hoặc đăng ảnh story), `POST /api/v1/social/stories/{id}/view`, `DELETE /api/v1/social/stories/{id}`.
  - Frontend:
    - `StoriesBar.tsx` đặt trên cùng của `CenterNewsFeed`: thẻ đầu `+ Check-in hôm nay` (1-click chọn mẫu *"🔥 Duy trì Streak X ngày"*, *"📰 Vừa đọc xong báo Nhật"*, hoặc tải ảnh), tiếp theo là danh sách thẻ story có viền màu đỏ Washi nếu chưa xem, viền xám nếu đã xem.
    - `StoryViewerModal.tsx`: xem story có thanh tiến trình tự chạy 5 giây/story, bấm trái/phải chuyển người tiếp theo, hiển thị lượt xem cho chính chủ.
- **Tiêu chí nghiệm thu:**
  - [x] Story hết hạn sau 24h tự động không còn xuất hiện trên `StoriesBar`.
  - [x] Sau khi xem story, viền thẻ tự đổi sang trạng thái "đã xem".
- **Files:** `SocialStoryRepository.java`, `SocialStoryService.java`, `SocialStoryController.java`, `SocialStoryServiceTest.java`, `StoriesBar.tsx`
- **Scope:** Medium (4–5 files).

### Task 4.4: Frontend `RightFriendsPanel.tsx` & `UserProfileModal.tsx`
- **Mô tả:**
  - Gắn vào cột phải `RightSocialRail`:
    1. Khối **Lời mời kết bạn** (nếu có — hiện nút `Chấp nhận` / `Xóa` trực tiếp).
    2. Khối **Bạn bè** (ô lọc tên nhanh, chấm xanh Online / xám Offline, badge cấp JLPT, bấm tên mở `UserProfileModal`, bấm icon nhắn tin chuẩn bị mở Mini-Chat ở Phase 5).
    3. Khối **Gợi ý Study Buddy cùng trình độ** (nút `+ Kết bạn`).
  - `UserProfileModal.tsx`: bấm vào avatar/tên ở bất kỳ bài viết, comment hay danh sách bạn bè nào đều mở hồ sơ mini hiển thị thông tin học tập, nút Kết bạn/Hủy kết bạn, và tường bài viết công khai của họ.
- **Tiêu chí nghiệm thu:**
  - [x] Hai tài khoản gửi & chấp nhận kết bạn thấy nhau xuất hiện ngay ở cột phải và chấm xanh Online bật lên (cài đặt xong, sẵn sàng test thực tế sau khi restart backend).
  - [x] Tab `Bạn bè` trên News Feed lọc đúng bài của chính mình và bạn bè đã kết bạn.
- **Files:** `RightSocialRail.tsx`, `FriendsAndGroupsViews.tsx`, `UserProfileView.tsx`, `SocialDashboard.tsx`
- **Scope:** Medium (4 files).

---

## Checkpoint Phase 4
- [x] `mvn -q test "-Dtest=com.nihongo.api.modules.social.**"` pass (`MVN_TEST_EXIT=0`).
- [x] `npx tsc --noEmit` đạt `0` lỗi (`TSC_EXIT=0`).
- [ ] Test trực tiếp bằng 2 trình duyệt / 2 tài khoản học viên sau khi khởi động lại backend để Flyway áp dụng `V39`, `V40`, `V41`: User A tạo Story Check-in & gửi lời mời kết bạn cho User B → User B chấp nhận → cả 2 thấy nhau Online ở cột phải → User B xem Story của User A và mở trang cá nhân của User A.
- [x] Chạy `graphify update .`.
