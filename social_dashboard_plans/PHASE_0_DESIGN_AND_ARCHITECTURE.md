# PHASE 0: Thiết kế Kiến trúc, Hợp đồng API & Chuẩn Bảo mật

> **Mục tiêu:** Chốt toàn bộ quyết định kỹ thuật trước khi viết dòng code đầu tiên để 6 Phase sau không phải đập đi xây lại.

---

## 1. Phạm vi & Nguyên tắc Thiết kế
- **Chỉ thay đổi màn hình Học viên (`DashboardStudent.tsx`):** Không ảnh hưởng `DashboardAdmin.tsx`, `DashboardTeacher.tsx` hay `DashboardGuest.tsx` (ngoại trừ bổ sung 1 tab *Kiểm duyệt Cộng đồng* cho `DashboardAdmin` ở Phase 6).
- **Ngôn ngữ thiết kế:** Giữ bảng màu & chất liệu **Editorial Washi** (`bg-surface`, `bg-surface-container-lowest`, `border-outline-variant`, `text-primary`, `rounded-sm / 2px–8px`), áp dụng bố cục thẻ Facebook thoáng, hiện đại, dễ quét mắt (không trộn style neon hay tím đại trà).
- **Hạ tầng tái sử dụng (không thêm dịch vụ bên thứ 3 không cần thiết):**
  - **PostgreSQL (Supabase):** Lưu bài viết, bình luận, reaction, short video metadata, friendships, stories, notifications, chat messages, reports.
  - **Supabase Storage (`StorageService` có sẵn):** Dùng bucket `social-media` cho ảnh bài post/story và `social-videos` cho video ngắn + thumbnail.
  - **Redis (`nihongo-redis` cổng `16379`):** Trạng thái Online Presence (`social:online:{userId}` TTL `90s`), đếm rate-limit chống spam (`social:rl:{action}:{userId}`), và cache nhẹ feed hot nếu cần.
  - **Kuromoji (`ReadingTokenizerService` sẵn có):** Tùy chọn tạo Furigana cho đoạn tiếng Nhật trong bài đăng mà không tốn thêm thư viện.

---

## 2. Cấu trúc Module Backend & Frontend

### Backend (`backend/src/main/java/com/nihongo/api/modules/social/`)
```text
modules/social/
├── post/       (PostController, PostService, PostRepository, PostDtos)
├── video/      (ShortVideoController, ShortVideoService, ShortVideoRepository, ShortVideoDtos)
├── friend/     (FriendController, FriendService, FriendRepository, PresenceService, FriendDtos)
├── story/      (StoryController, StoryService, StoryRepository, StoryDtos)
├── interaction/(NotificationController, ChatController, SocialNotificationService, ChatService)
└── moderation/ (ReportController, AdminModerationController, ModerationService)
```
> Dùng `JdbcTemplate` hoặc Spring Data JPA nhất quán theo từng sub-module (ưu tiên JPA cho CRUD chuẩn + native/Jdbc query cho feed cursor pagination & aggregate count để tránh N+1 query).

### Frontend (`frontend/src/screens/social/` & `frontend/src/api/socialApi.ts`)
```text
frontend/src/
├── api/socialApi.ts
├── store/useSocialStore.ts
└── screens/social/
    ├── SocialDashboard.tsx          (bố cục 3 cột thay nội dung DashboardStudent)
    ├── components/
    │   ├── LeftStudyRail.tsx        (Mini profile, Streak, Quick Flashcard modal trigger, Feed filters)
    │   ├── StoriesBar.tsx           (Study Stories 24h + Check-in 1-click)
    │   ├── PostComposer.tsx         (Đăng bài text/ảnh/tag/poll/thẻ học)
    │   ├── ReelsStrip.tsx           (Thanh cuộn ngang Short Videos trên feed)
    │   ├── ReelsViewerModal.tsx     (Trình xem Reels toàn màn hình lướt dọc)
    │   ├── PostCard.tsx             (Thẻ bài đăng, reactions, comments, bookmark, Furigana)
    │   ├── RightSocialRail.tsx      (Lời mời kết bạn, Study Buddy, Friends Online, BXH tuần)
    │   ├── UserProfileModal.tsx     (Xem tường & thông tin bạn học)
    │   └── MiniChatDock.tsx         (Khung chat 1-1 nổi góc phải dưới)
```

---

## 3. Quy ước Hợp đồng API (`/api/v1/social/**`)

| Quy tắc | Chuẩn áp dụng |
|---|---|
| **Response Wrapper** | Dùng chung `ApiResponse<T>` hiện tại (`{ success, message, data }`). |
| **Pagination** | **Cursor-based** cho Feed, Comments, Reels, Chat (`?cursor=<lastId>&limit=10`), trả kèm `{ items, nextCursor, hasMore }` để tránh lặp/nhảy bài khi có bài mới. |
| **Authentication** | Mọi endpoint `/api/v1/social/**` yêu cầu JWT hợp lệ (`Authentication.getPrincipal()` là `userId: Long`). Không nhận `userId` từ body để chống giả mạo danh tính. |
| **Upload Media** | Multipart upload qua backend (`POST /api/v1/social/media/upload`) kiểm tra kích thước & magic bytes rồi đẩy lên Supabase Storage qua `StorageService`. Ảnh: `JPEG/PNG/WEBP <= 5MB`. Video: `MP4/WEBM <= 30MB`. |
| **Privacy Visibility** | `PUBLIC` (mọi người), `FRIENDS` (chỉ bạn bè `ACCEPTED` + chính chủ), `PRIVATE` (chỉ chính chủ). |

---

## 4. Checklist Quyết định Cần Chốt Trước Khi Code Phase 1

### Task 0.1: Khởi tạo Bucket Supabase Storage & Cấu hình Properties
- **Mô tả:** Tạo 2 public bucket `social-media` và `social-videos` trên Supabase Storage (hoặc kiểm tra dùng chung bucket cấu hình qua `application.properties`), thêm giới hạn `spring.servlet.multipart.max-file-size=32MB` và `max-request-size=35MB`.
- **Tiêu chí nghiệm thu:**
  - [x] Upload thử 1 file PNG vào `social-media` và 1 file MP4 nhỏ vào `social-videos` trả về Public URL `HTTP 200`.
  - [x] Cấu hình `social.media.bucket` và `social.video.bucket` có giá trị mặc định trong `application.properties`.
- **Kiểm chứng:** Gọi thử `StorageService` hoặc endpoint smoke test.

### Task 0.2: Chốt Chính sách Bảo mật Social (Baseline cho Burp Suite Pentest)
- **Mô tả:** Thiết lập bộ quy tắc bắt buộc cho toàn bộ module `social`:
  1. **IDOR Protection:** Mọi thao tác `PUT/DELETE` bài viết, bình luận, video, story, chat phải kiểm tra `ownerId.equals(currentUserId)` (hoặc `ROLE_ADMIN`).
  2. **XSS Prevention:** Backend giới hạn độ dài text (`post <= 3000 chars`, `comment <= 1000 chars`), không trả HTML raw; Frontend chỉ render plain text React.
  3. **Upload Hardening:** Đọc magic bytes đầu file (`FF D8 FF`, `89 50 4E 47`, `52 49 46 46`, `ftyp`), từ chối SVG/HTML/JS/EXE; luôn sinh tên file UUID mới (`social/{userId}/{uuid}.{ext}`), không dùng tên file gốc từ client.
  4. **Rate Limiting (Redis):** Tối đa 5 bài post/10 phút, 20 comment/5 phút, 30 lời mời kết bạn/ngày, 30 tin nhắn/phút.
- **Tiêu chí nghiệm thu:**
  - [x] Đã liệt kê rõ constant giới hạn trong `SocialSecurityLimits` (dùng chung cho tất cả Phase sau).

---

## Checkpoint Phase 0
- [x] Bạn đã duyệt bố cục 3 cột và phạm vi tính năng trong `MASTER_PLAN.md`.
- [x] Đã xác nhận `SecurityConfig.java` bảo vệ `/api/v1/social/**` bằng JWT (`authenticated()`) và `/api/v1/admin/social/**` bằng `hasRole("ADMIN")`.
- [x] Đã khóa giới hạn dung lượng upload ảnh (`<= 5MB`) và video ngắn (`<= 30MB`, `<= 60s`) ở cả Supabase Storage bucket lẫn `SocialSecurityLimits`.
