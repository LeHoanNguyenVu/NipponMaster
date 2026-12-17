# PHASE 6: Financial Security Audit, Sandbox E2E Verification & QA Sign-off

> **Mục tiêu:** Rà soát toàn diện bảo mật tài chính (zero double-spend, zero HMAC bypass, zero IDOR, zero Supabase RLS warning) và kiểm thử End-to-End trọn vòng đời dòng tiền qua **3 vai trò (Student → Teacher → Admin)** trên môi trường **VNPay Sandbox**.

---

## 1. Danh mục Kiểm toán Bảo mật Tài chính (`security-auditor` + `code-reviewer`)
- [ ] **HMAC-SHA512 Verification:** Callback `/vnpay/return` và `/vnpay/ipn` từ chối mọi request thiếu hoặc sai `vnp_SecureHash`, dùng so sánh hằng thời gian (`MessageDigest.isEqual`).
- [ ] **Replay & Double-Credit Protection:** Gửi lại cùng 1 callback IPN/Return 5 lần (cả tuần tự lẫn song song) → số dư ví chỉ tăng đúng **1 lần**, `idempotency_key UNIQUE` chặn triệt để ở tầng DB.
- [ ] **Amount Tampering:** Sửa `vnp_Amount` khác `order.amountVnd * 100` → từ chối ngay (`RspCode = 04`), không cộng tiền.
- [ ] **Race Condition / Double-Spend:** 2 request mua khóa học hoặc 2 request rút tiền gửi đồng thời trên cùng 1 ví → `SELECT ... FOR UPDATE` tuần tự hóa giao dịch, số dư không bao giờ âm (`CHECK (balance_vnd >= 0)`).
- [ ] **RBAC & IDOR:**
  - Student không thể gọi `/api/v1/teacher/wallet/**` hay `/api/v1/admin/payments/**` (`403`).
  - Teacher không thể duyệt phiếu rút tiền của chính mình hoặc xem ví Teacher khác (`403`).
  - Student không thể tra cứu `payment_orders` của người khác qua `/orders/{txnRef}` (`403`/`404`).
- [ ] **DEV_SIMULATOR Guard:** Endpoint `/api/v1/payments/sandbox/confirm` bị khóa hoàn toàn khi chạy profile `prod`.
- [ ] **Supabase RLS & Secret Hygiene:** 100% bảng mới (`wallets`, `wallet_transactions`, `payment_orders`, `payment_settings`, `teacher_bank_accounts`, `payout_requests`) bật `ENABLE ROW LEVEL SECURITY`; không log hay commit `VNPAY_HASH_SECRET`.

---

## 2. Kịch bản Test E2E Trọn vòng đời 3 Vai trò (API + Live Browser Chrome)
- [ ] **Bước 1 (Student Nạp tiền):** Student vào `#/wallet` → nạp `1.000.000đ` qua **VNPay Sandbox (NCB `9704198526191432198`, OTP `123456`)** → redirect về `#/payment-result` hiển thị thành công → số dư Ví = `1.000.000đ`.
- [ ] **Bước 2 (Student mua Gói Level JLPT Hệ thống — 0% chia):** Student vào `#/pricing` → mua Gói N5/N4 (VD `299.000đ`) bằng Ví → mở khóa level JLPT ngay → Ví Student giảm `299.000đ`, Ví Hệ thống Admin tăng **`+299.000đ` (100%)**, Ví Teacher **`+0đ`**.
- [ ] **Bước 3 (Student mua Khóa học Teacher — tự chia 85%/15%):** Student vào `#/courses` → mua lớp Teacher `500.000đ` bằng Ví → ghi danh lớp ngay → Ví Student giảm `500.000đ`, Ví Teacher tự động tăng **`+425.000đ` (85%)**, Ví Hệ thống Admin tăng **`+75.000đ` (15%)**.
- [ ] **Bước 4 (Teacher nhận tiền & Rút tiền):** Teacher mở Tab Ví & Doanh thu → thấy biến động `+425.000đ`, lưu TK ngân hàng NCB, tạo yêu cầu rút `200.000đ` → `Khả dụng: 225.000đ`, `Chờ duyệt: 200.000đ`.
- [ ] **Bước 5 (Admin Đối soát & Duyệt Payout):** Admin mở `#/dashboard/payments` → xác nhận Kho bạc tách đúng `Gói JLPT: 299.000đ` + `Hoa hồng 15%: 75.000đ` = `374.000đ` → Duyệt phiếu rút `200.000đ` (kèm mã chuyển khoản) → Teacher nhận thông báo SSE, `Tổng đã rút: 200.000đ`, `Chờ duyệt: 0đ` → Xuất CSV Sổ cái toàn hệ thống thành công.
- [ ] **Bước 6 (Kiểm tra Bảo toàn Kế toán):** Xác minh tổng `SUM(balance_vnd + locked_balance_vnd + total_withdrawn_vnd)` khớp 100% với `SUM(total_deposited_vnd)` trên toàn DB, 0 lỗi console, 0 lỗi network 4xx/5xx.

---

## 3. Nghiệm thu & Tài liệu
- [ ] Chạy `mvn -q test` (toàn bộ suite), `npx tsc --noEmit`, `npm run build`, `graphify update .`.
- [ ] Chạy `security-auditor` & `code-reviewer`, xử lý dứt điểm mọi lỗi Critical/High.
- [ ] Cập nhật trạng thái `[x]` trong `MASTER_PLAN.md` và xuất báo cáo nghiệm thu `PAYMENT_MODULE_ACCEPTANCE_REPORT.md`.
