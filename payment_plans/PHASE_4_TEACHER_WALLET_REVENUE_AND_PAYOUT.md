# PHASE 4: Teacher Revenue Wallet, Bank Setup & Payout Requests

> **Mục tiêu:** Xây dựng không gian tài chính hoàn chỉnh cho **Role Teacher** — theo dõi dòng tiền 85% đổ về tự động từng học viên, cài đặt tài khoản ngân hàng, tạo yêu cầu rút tiền (khóa số dư chống rút trùng), và nhận thông báo SSE tức thì khi có tiền vào hoặc Admin duyệt rút tiền.

---

## 1. Hạng mục Triển khai

### A. Flyway Migration (`V55__create_payout_requests_and_bank_accounts.sql`)
- [ ] Tạo bảng `public.teacher_bank_accounts` (1 TK ngân hàng chính mỗi Teacher) + RLS.
- [ ] Tạo bảng `public.payout_requests` (`PENDING` / `APPROVED` / `REJECTED`) + index `(teacher_id, created_at DESC)` và `(status, created_at ASC)` + RLS.

### B. Backend Teacher Wallet & Payout (`modules/payment/payout/`)
- [ ] `PayoutRepository.java` & `TeacherPayoutService.java`:
  - `getTeacherWalletDashboard(teacherId)`: Trả về số dư khả dụng (`balanceVnd`), đang chờ rút (`lockedBalanceVnd`), tổng thu nhập ròng (`totalEarnedVnd`), tổng đã rút (`totalWithdrawnVnd`), tỷ lệ hoa hồng hệ thống hiện tại, danh sách TK ngân hàng, lịch sử giao dịch ví Teacher, bảng chi tiết đơn học viên mua lớp (85%/15%), và danh sách phiếu rút tiền.
  - `upsertBankAccount(teacherId, req)`: Validate mã ngân hàng VN, số tài khoản (6–30 ký tự số/chữ), tên chủ tài khoản viết hoa không dấu.
  - `requestPayout(teacherId, amountVnd, note)`:
    - Kiểm tra đã cấu hình TK ngân hàng & `amountVnd >= min_payout_vnd` (`50.000đ`).
    - Lock ví Teacher (`FOR UPDATE`) → kiểm tra `balance_vnd >= amountVnd`.
    - Chuyển `balance_vnd -= amountVnd`, `locked_balance_vnd += amountVnd`.
    - Ghi `wallet_transactions` (`PAYOUT_LOCK`) + tạo dòng `payout_requests` (`PENDING`).
    - Bắn thông báo SSE cho Admin có yêu cầu rút tiền mới.
- [ ] `TeacherWalletController.java`:
  - `GET /api/v1/teacher/wallet`
  - `PUT /api/v1/teacher/wallet/bank-account`
  - `POST /api/v1/teacher/wallet/payouts`
  - (Giữ khả năng Teacher cũng có thể nạp tiền vào ví cá nhân qua `POST /api/v1/wallet/topup` nếu muốn).

### C. Frontend Teacher Finance UI (`TeacherWalletConsole.tsx`)
- [ ] Tích hợp vào **Tab "Ví & Doanh thu"** trong [DashboardTeacher.tsx](file:///d:/Japanese%20Project/frontend/src/screens/DashboardTeacher.tsx) VÀ khi Teacher mở `#/wallet` từ Sidebar/TopBar:
  - 4 KPI tài chính thật: **Số dư khả dụng**, **Đang chờ duyệt rút**, **Tổng thực nhận (85%)**, **Tổng đã rút**.
  - **Khu vực 1 — Chi tiết doanh thu theo khóa học & từng học viên:** Hiển thị rõ `Học phí gốc (100%)` | `Phí hệ thống (15%)` | `Thực nhận vào ví (85%)` + trạng thái đã cộng ví.
  - **Khu vực 2 — Cài đặt Tài khoản Ngân hàng & Yêu cầu Rút tiền:**
    - Chọn ngân hàng Việt Nam (NCB, Vietcombank, Techcombank, MB Bank, ACB, VPBank, BIDV, VietinBank, TPBank...).
    - Form nhập số tiền rút (có nút *"Rút toàn bộ số dư khả dụng"*), kiểm tra tối thiểu `50.000đ`.
    - Bảng trạng thái các phiếu rút tiền (`Đang chờ Admin duyệt` / `Đã chuyển khoản + mã tham chiếu` / `Bị từ chối + lý do`).
  - **Khu vực 3 — Nạp tiền vào Ví (tùy chọn)** & **Sổ lịch sử giao dịch Ví Teacher**.

---

## Tiêu chí Hoàn thành Phase 4
- `mvn -q test` PASS (bao gồm test khóa số dư `locked_balance_vnd` khi rút tiền, không cho rút vượt số dư khả dụng).
- `npm run build` PASS.
- Live browser test: Teacher thấy ngay `+425.000đ` từ học viên mua lớp `500.000đ`, lưu TK ngân hàng NCB, tạo yêu cầu rút `200.000đ` → `Số dư khả dụng` giảm còn `225.000đ`, `Đang chờ rút` hiện `200.000đ`.
