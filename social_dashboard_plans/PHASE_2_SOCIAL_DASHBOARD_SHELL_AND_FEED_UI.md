# PHASE 2: Giao diện Social Dashboard 3 Cột & News Feed UI

> **Mục tiêu:** Thay đổi hoàn toàn trang Tổng quan học viên (`DashboardStudent.tsx`) sang giao diện Social kiểu Facebook với bố cục 3 cột, composer đăng bài, feed bài post mượt mà, reaction/comment/bookmark, và giữ gọn thanh học tập nhanh ở cột trái.
> **Phụ thuộc:** Phase 1.

---

## 1. Thiết kế Giao diện Chi tiết

### Cột Trái (`LeftStudyRail.tsx` — cố định `sticky top-4`)
1. **Mini Profile & Streak Card:**
   - Avatar, Họ tên, Badge cấp độ (`STARTER` / `N5`..`N1`), chuỗi Streak lửa hiện tại + số phút học tuần này.
   - Nếu là `STARTER`: hiển thị thanh tiến độ nhỏ `Khóa Nhập Môn (X/5 chương)` + nút *"Học tiếp"* nổi bật.
2. **Nút Ôn nhanh 1-Click:**
   - *"Ôn 10 Flashcard hôm nay"* → mở `QuickFlashcardWidget` dưới dạng **Modal gọn** (giữ nguyên toàn bộ logic SRS cũ mà không chiếm chỗ trên feed!).
   - *"Đọc 1 bài báo mới"* → chuyển sang `#/reading`.
3. **Bộ lọc Feed & Lối tắt:**
   - Feed filter: `Bảng tin chung`, `Hỏi đáp tiếng Nhật`, `Chia sẻ kinh nghiệm`, `Nhật ký học tập`, `Bài viết đã lưu`.
   - Lối tắt nhanh sang: `Kho Hán Tự`, `Ngữ Pháp`, `Luyện Đọc`, `Đề JLPT`, `Trợ lý Sensei AI`.

### Cột Giữa (`CenterNewsFeed.tsx`)
1. **Slot trên cùng:** (Chờ Phase 4 gắn `StoriesBar` — Phase 2 để placeholder gọn hoặc bỏ trống sạch sẽ).
2. **`PostComposer.tsx`:**
   - Ô bấm *"Hôm nay bạn học được từ mới hay có câu hỏi tiếng Nhật nào không?"* → bung form soạn bài.
   - Chọn loại bài (`Chia sẻ`, `Hỏi đáp`, `Nhật ký JP`), chọn tag JLPT (`N5`..`N1`), chọn quyền xem (`Công khai` / `Bạn bè`).
   - Đính kèm tối đa 4 ảnh (preview thumbnail + nút xóa ảnh trước khi đăng, gọi `POST /api/v1/social/media/upload`).
3. **Slot Reels Strip:** (Gắn ở Phase 3).
4. **Thanh lọc nhanh:** Tabs (`Mới nhất` | `Bạn bè` | `Đã lưu`) + thanh tìm kiếm từ khóa + chips lọc cấp độ `#N5`..`#N1`.
5. **Danh sách `PostCard.tsx` + nút `Tải thêm` / Infinite Scroll (`IntersectionObserver`):**
   - Header: Avatar + Tên + Badge JLPT/Role (nếu là Giảng viên có nhãn `Sensei` nổi bật) + Thời gian tương đối + Tag chủ đề + Menu `⋯` (Sửa / Xóa / Lưu / Báo cáo).
   - Nội dung: Hỗ trợ nút **"あ Hiện Furigana"** cho bài có chữ Kanji (gọi API Kuromoji và cache trên state), hiển thị lưới 1–4 ảnh đẹp (bấm vào phóng to Lightbox).
   - Thanh tương tác kiểu Facebook:
     - Nút Reaction (hover/bấm chọn `❤️ Thích`, `💡 Hữu ích`, `🔥 Cố lên`) với Optimistic UI.
     - Nút `💬 Bình luận` (bung danh sách comment 2 cấp + ô nhập comment/reply ngay dưới bài).
     - Nút `🔖 Lưu bài`.

### Cột Phải (`RightSocialRail.tsx` — Phase 2 khung chuẩn, Phase 4 nối dữ liệu Bạn bè thật)
- Phase 2 hiển thị sẵn 2 khối hữu ích ngay lập tức:
  1. **Bài báo Luyện Đọc đề xuất hôm nay** (tái sử dụng `readingApi` đã có trong `DashboardStudent.tsx`).
  2. **Bảng tin Xu hướng / Tag nổi bật & Khung Bạn bè** (sẵn sàng cắm `RightFriendsPanel` ở Phase 4).

---

## 2. Danh sách Task Chi tiết

### Task 2.1: Tạo `socialApi.ts` & `useSocialStore.ts`
- **Mô tả:** Định nghĩa đầy đủ TypeScript interfaces (`SocialPost`, `SocialComment`, `ReactionType`, `CursorPage<T>`) và các hàm gọi `/api/v1/social/**`, quản lý state feed, optimistic reaction, comment cache, bộ lọc tab/tag.
- **Tiêu chí nghiệm thu:**
  - [x] Có hỗ trợ hủy/tránh race condition khi user chuyển nhanh giữa các tab lọc (`Mới nhất` → `Đã lưu`).
  - [x] Optimistic update reaction & rollback sạch nếu API báo lỗi.
- **Files:** `frontend/src/api/socialApi.ts`, `frontend/src/store/useSocialStore.ts`
- **Scope:** Small (2 files).

### Task 2.2: Xây dựng `PostComposer.tsx` & `PostCard.tsx` (kèm `CommentSection.tsx` & Lightbox ảnh)
- **Mô tả:** Xây dựng UI đăng bài, upload ảnh có thanh tiến độ, thẻ bài post với lưới ảnh 1/2/3/4 thông minh, reaction bar, bình luận 2 cấp và nút bật Furigana.
- **Tiêu chí nghiệm thu:**
  - [x] Upload ảnh hiển thị preview ngay; báo lỗi rõ ràng nếu ảnh > 5MB hoặc sai định dạng.
  - [x] Bấm trả lời (`Phản hồi`) 1 bình luận hiển thị đúng cấp 2 và tự động cuộn/focus ô nhập.
  - [x] Nút bật Furigana hiển thị `<ruby>` rõ đẹp trên câu tiếng Nhật.
- **Files:** `PostComposer.tsx`, `PostCard.tsx`, `CommentSection.tsx`, `ImageLightboxModal.tsx`
- **Scope:** Medium (4 files).

### Task 2.3: Xây dựng `LeftStudyRail.tsx` & Tích hợp `SocialDashboard.tsx` vào `DashboardStudent.tsx`
- **Mô tả:** Tạo cột trái gọn gàng (tái sử dụng `loadStreakState`, `getBeginnerCourseSummary`, và mở `QuickFlashcardWidget` trong Modal), dựng layout 3 cột chuẩn Facebook và thay thế phần thân `DashboardStudent.tsx` (giữ nguyên toàn bộ `DashboardStudentProps` để `App.tsx` không bị vỡ).
- **Tiêu chí nghiệm thu:**
  - [x] Không làm hỏng bất kỳ prop/luồng nào từ `App.tsx` (`onNavigate`, `onOpenBeginnerCourse`, auto-upgrade `STARTER -> N5`).
  - [x] Bấm *"Ôn 10 Flashcard"* mở modal ôn thẻ đầy đủ chức năng và cộng Streak bình thường.
  - [x] Responsive tốt trên màn hình `1440px`, `1024px`, và `390px` (không tràn ngang).
- **Files:** `LeftStudyRail.tsx`, `SocialDashboard.tsx`, `DashboardStudent.tsx`
- **Scope:** Medium (3 files).

---

## Checkpoint Phase 2
- [x] `npx tsc --noEmit` đạt `0` lỗi.
- [x] Mở Chrome `http://localhost:3000/#/dashboard` bằng tài khoản học viên: đăng bài viết → bật Furigana (`<ruby>`) → thả reaction → bình luận & phản hồi 2 cấp → lưu bài → chuyển tab `Đã lưu` thấy đúng bài vừa lưu → mở Modal Ôn 10 Flashcard hoạt động bình thường → xóa bài sạch.
- [x] `0` console error, `0` console warning, 20/20 API calls `200`/`201`.
- [x] Chạy `graphify update .`.
