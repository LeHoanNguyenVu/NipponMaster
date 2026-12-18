# PHASE 3: Student Wallet, Top-Up & Unified Checkout UI

> **Mục tiêu:** Xây dựng giao diện **Ví & Thanh toán** cho Học viên (`#/wallet`), màn hình kết quả giao dịch (`#/payment-result`), hộp nạp tiền qua **VNPay Sandbox (NCB)** / **Dev Simulator**, và nâng cấp trải nghiệm thanh toán trên trang **Gói JLPT (`#/pricing`)** và **Khóa học (`#/courses`)**.

---

## 1. Hạng mục Triển khai Frontend

### A. API Client & Store (`frontend/src/api/paymentApi.ts`)
- [x] Định nghĩa TypeScript interfaces: `WalletSummary`, `WalletTransaction`, `PaymentOrder`, `PaymentMethodOption`.
- [x] Các hàm gọi API: `getMyWallet()`, `createTopUp(amountVnd, gateway)`, `getOrderStatus(txnRef)`, `confirmSandboxOrder(txnRef, otp)`, `checkoutPlan(planId, paymentMethod)`.
- [x] Helper `formatVnd(amount)` & `notifyWalletChanged()` thống nhất toàn app.

### B. Trang Ví Student (`frontend/src/screens/payment/WalletScreen.tsx` — `#/wallet`)
- [x] **Thẻ Số dư Ví chính:** Hiển thị `Số dư khả dụng (VND)`, `Tổng đã nạp`, `Tổng đã chi tiêu`, nút **"+ Nạp tiền vào Ví"** nổi bật.
- [x] **Modal Nạp tiền (`TopUpModal.tsx` — dùng `createPortal`):**
  - Chọn mệnh giá nhanh: `50.000đ`, `100.000đ`, `200.000đ`, `500.000đ`, `1.000.000đ`, `2.000.000đ` hoặc nhập số tiền tùy chỉnh (tối thiểu `10.000đ`).
  - Chọn cổng thanh toán:
    - **VNPay Sandbox (Ngân hàng NCB)** — kèm hộp hướng dẫn nhỏ copy nhanh số thẻ test `9704198526191432198`, tên `NGUYEN VAN A`, ngày `07/15`, OTP `123456` để dev test cực tiện!
    - **Giả lập Ngân hàng NCB (Dev Sandbox)** — hiển thị form nhập OTP `123456` nội bộ khi chưa cấu hình key VNPay.
- [x] **Bảng Lịch sử giao dịch Ví:** Lọc theo *Tất cả / Nạp tiền / Mua học liệu / Doanh thu*, hiển thị dấu `+` (xanh) / `-` (đỏ), số dư sau giao dịch, mô tả và thời gian.

### C. Trang Kết quả Thanh toán (`PaymentResultScreen.tsx` — `#/payment-result`)
- [x] Đọc `txnRef` và `status` từ hash URL (`#/payment-result?txnRef=...&status=PAID`).
- [x] Gọi `GET /api/v1/payments/orders/{txnRef}` xác minh trạng thái thật từ Backend (không tin query param trên URL!).
- [x] Hiển thị biên lai đẹp chuẩn Editorial Washi: Thành công / Thất bại / Form OTP Simulator + nút quay về `#/wallet`, `#/courses`, hoặc `#/pricing`.

### D. Tích hợp vào App, Sidebar, TopBar, Pricing & Courses
- [x] [App.tsx](file:///d:/Japanese%20Project/frontend/src/App.tsx): Thêm route `'wallet'` (`#/wallet`) và `'payment-result'` (`#/payment-result`).
- [x] [Sidebar.tsx](file:///d:/Japanese%20Project/frontend/src/components/Sidebar.tsx): Thêm mục **"Ví & Thanh toán"** cho Student (và Teacher).
- [x] [TopBar.tsx](file:///d:/Japanese%20Project/frontend/src/components/TopBar.tsx): Hiển thị pill **Số dư Ví** nhỏ gọn (click mở nhanh `#/wallet`, tự cập nhật qua SSE `WALLET_UPDATED`) + kích hoạt nút **Ví & Nạp tiền** trong menu Avatar.
- [x] [Pricing.tsx](file:///d:/Japanese%20Project/frontend/src/screens/Pricing.tsx): Nâng cấp modal mua gói JLPT (N5–N1 / Full Bundle) chọn giữa **Thanh toán bằng Ví** (hiển thị số dư & cảnh báo nếu thiếu tiền + nút Nạp ngay) hoặc **VNPay Sandbox (NCB)**.
- [x] [CoursesHub.tsx](file:///d:/Japanese%20Project/frontend/src/screens/courses/components/CoursesHub.tsx): Nâng cấp modal thanh toán khóa học có phí của Teacher chọn giữa **Số dư Ví** (trừ ví + ghi danh + chia 85%/15% ngay) hoặc **VNPay Sandbox (NCB)**.

---

## Tiêu chí Hoàn thành Phase 3
- `npx tsc --noEmit` & `npm run build` PASS.
- Live browser test: Student nạp tiền thành công → số dư TopBar & `#/wallet` cập nhật ngay → mua gói JLPT bằng Ví → mở khóa level → mua lớp Teacher bằng Ví → ghi danh thành công & hiện đủ lịch sử trừ tiền.
