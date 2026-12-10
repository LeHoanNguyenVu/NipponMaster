# PHASE 2: Giao diện Module `"Khóa học"` (Student) & Course Builder (Teacher)

> **Mục tiêu:** Đưa hệ thống khóa học lên giao diện thật cho cả **Student** (module mới `"Khóa học"` trên Sidebar, giao diện trực quan kiểu cổng Elearning ĐH Việt Nam kết hợp Editorial Washi) và **Teacher** (tạo lớp, quản lý Section/học liệu/tài liệu ngay trong trang khóa học với `Edit Mode` và `Preview as Student`).
> **Phụ thuộc:** Phase 1.

---

## 1. Routing, Sidebar & API Client

- [x] Tạo `frontend/src/api/courseApi.ts` với đầy đủ TypeScript types (`CourseCard`, `CourseDetail`, `CourseSection`, `CourseItem`, `CourseMaterialUploadResult`).
- [x] Cập nhật `ScreenType` trong [App.tsx](file:///d:/Japanese%20Project/frontend/src/App.tsx) thêm `'courses'` (hỗ trợ hash `#/courses` và `#/courses/:id`).
- [x] Cập nhật [Sidebar.tsx](file:///d:/Japanese%20Project/frontend/src/components/Sidebar.tsx) & i18n (`sidebar.json` VI/EN):
  - Hiển thị mục **`Khóa học`** (icon `BookMarked`) cho **tất cả Student** (gồm cả `STARTER` lẫn `N5–N1`), **Teacher** và **Admin**.
- [x] Cập nhật [DashboardTeacher.tsx](file:///d:/Japanese%20Project/frontend/src/screens/DashboardTeacher.tsx): bấm `"Mở khóa học →"` trên thẻ lớp sẽ mở thẳng vào `CourseDetailView` (`#/courses/:id`) ở chế độ giảng viên!

---

## 2. Màn hình `"Khóa học của tôi"` & Khám phá lớp (`CoursesHub.tsx`)

Tham khảo ảnh 2 (UTH Elearning):
- [x] **Header Banner** phong cách Editorial Washi: `"Khóa học của tôi"` + lời chào cá nhân hóa `"Chào bạn, {fullName}! 👋"` + nút **`+ Nhập mã tham gia lớp`** (Student) hoặc **`+ Tạo khóa học mới`** (Teacher).
- [x] **Tabs chuyển đổi:**
  - `Khóa học của tôi` (lớp đã đăng ký / lớp đang giảng dạy)
  - `Khám phá & Đăng ký` (danh sách lớp `PUBLIC` do các giảng viên mở, có lọc theo JLPT `N5–N1`, tìm kiếm và nút `Đăng ký ngay`)
- [x] **Thanh công cụ giống UTH:**
  - Dropdown lọc: `Tất cả` / `Đã gắn sao (★ Starred)`
  - Ô tìm kiếm khóa học (debounce 300ms)
  - Dropdown sắp xếp: `Theo tên khóa học (A–Z)` / `Mới nhất`
  - Nút chuyển hiển thị `Danh sách ngang` (giống ảnh UTH) hoặc `Lưới thẻ`.
- [x] **Thẻ khóa học (`CourseRowCard`):**
  - Thumbnail hình học màu sắc theo `coverTheme` + badge cấp độ JLPT
  - Nút **Gắn sao (`★`)** lưu DB ngay lập tức
  - Tiêu đề chuẩn `[HK1-2026] - [MÃ LỚP] - Tên khóa học` + tên Giảng viên + thanh tiến độ `% hoàn thành (X/Y mục)`

---

## 3. Màn hình Chi tiết Khóa học (`CourseDetailView.tsx`)

Tham khảo ảnh 1 (UTH Elearning):
- [x] **Breadcrumb & Header:** `Khóa học của tôi > [Mã lớp] Tên khóa học`, kèm thanh **Tabs**:
  - `Khóa học (Course)` — Nội dung các Section & Học liệu
  - `Bảng điểm (Grades)` — Điểm Quiz & Bài tập (khung sẵn, nối dữ liệu ở Phase 5)
  - `Lịch học (Schedule)` — Danh sách buổi học của lớp (nối dữ liệu ở Phase 3)
  - `Học viên (Participants)` — Chỉ hiện cho Teacher (danh sách học viên, mã mời lớp `Copy Join Code`, thêm học viên theo email, xóa học viên, xem % hoàn thành từng bạn)
- [x] **Bố cục 2 cột (Responsive):**
  - **Cột trái (chính):**
    - Nút **`Thu gọn tất cả / Mở rộng tất cả (Collapse all)`**.
    - Danh sách **Section Accordion** (`▼ Thông tin chung`, `▼ Tuần 1: ...`):
      - Mỗi Item hiển thị icon đúng loại (`Thông báo`, `PDF`, `DOCX`, `XLSX`, `PPTX`, `Audio`, `Link`, `Học liệu NipponMaster`, `Phòng học Online`) kèm badge định dạng file nổi bật (`PDF`, `DOCX`, `XLSX`) giống ảnh UTH.
      - Item dạng `ANNOUNCEMENT` hiển thị đầy đủ nội dung (GV phụ trách, email, link phòng học, lịch sinh hoạt...) ngay trong thẻ.
      - Item dạng `FILE` cho bấm mở xem/tải về an toàn (`rel="noopener noreferrer"`).
      - **Nút `Mark as done` / `✓ Done` ở góc phải mỗi item** cho Student (bấm gọi API lưu tiến độ và cập nhật thanh `%` tức thì!).
  - **Cột phải (Sticky Rail):**
    - Slot **`Calendar`** (hiển thị lịch tháng mini — sẽ nối dữ liệu chấm đỏ thật ở Phase 3).
    - Hộp **Tiến độ khóa học** (`X/Y mục đã hoàn thành`) & thông tin Giảng viên phụ trách + mã lớp + nút vào **Phòng học Online** mặc định của lớp (nếu có).

---

## 4. Teacher Course Builder (`Edit Mode` & `Preview as Student`)

- [x] **Nút bật/tắt `Chế độ chỉnh sửa (Edit mode)`** và nút **`Xem như học viên (Preview as Student)`** ở góc phải header khóa học (chỉ hiện với Teacher chủ lớp / Admin).
- [x] Khi bật `Edit mode`:
  - Nút **`+ Thêm chương mới`**, sửa tên/mô tả Section, ẩn/hiện Section với học viên, đổi thứ tự lên/xuống, xóa Section.
  - Trong mỗi Section có nút **`+ Thêm học liệu / hoạt động`** mở `CourseItemEditorModal` cho chọn loại:
    1. `Thông báo / Thông tin lớp` (text multiline)
    2. `Tài liệu tải lên` (chọn file `PDF, DOCX, XLSX, PPTX, MP3, WAV, PNG/JPG, TXT` ≤ 20MB lên Supabase `course-materials`)
    3. `Đường dẫn / Link ngoài` (YouTube, Google Drive, Zalo nhóm, link phòng học...)
    4. `Tài nguyên NipponMaster` (ô tìm kiếm & chọn nhanh bài Luyện Đọc / Đề JLPT / Bài Ngữ pháp / Chương Kanji sẵn có → hiển thị thẻ học liệu kèm nút **`Mở học ngay →`** điều hướng thẳng vào màn hình học tương ứng)
    5. *(Phase 5 nối tiếp)* `Quiz trắc nghiệm` & `Bài tập nộp bài`.
  - Nút sửa / đổi thứ tự / xóa ngay trên từng Item.

---

## 5. Verification & Checkpoint Phase 2

- [x] `npx tsc --noEmit` & `npm run build` đạt **0 lỗi**.
- [ ] **Kiểm thử E2E trực quan trên Chrome (Teacher ↔ Student):** *(Chờ bạn bấm Allow Remote Debugging trong Chrome + restart backend để chạy V48)*
- [x] Chạy `graphify update .`.
