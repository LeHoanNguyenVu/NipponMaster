# PHASE 6: Financial Security Audit, Sandbox E2E Verification & QA Sign-off

> **Mục tiêu:** Rà soát toàn diện bảo mật tài chính (zero double-spend, zero HMAC bypass, zero IDOR, zero Supabase RLS warning) và kiểm thử End-to-End trọn vòng đời dòng tiền qua **3 vai trò (Student → Teacher → Admin)** trên môi trường **VNPay Sandbox**.

---

## 1. Danh mục Kiểm toán Bảo mật Tài chính (`security-auditor` + `code-reviewer`)
- [x] **HMAC-SHA512 Verification:** Callback `/vnpay/return` và `/vnpay/ipn` từ chối mọi request thiếu hoặc sai `vnp_SecureHash`, dùng so sánh hằng thời gian (`MessageDigest.isEqual`), chặn triệt để HMAC Parameter Smuggling (`^vnp_[A-Za-z0-9]+$`), bắt buộc `vnp_TransactionStatus == "00"` và khớp `vnp_TmnCode`.
- [x] **Replay & Double-Credit Protection:** Gửi lại cùng 1 callback IPN/Return → số dư ví chỉ tăng đúng **1 lần**, trả `RspCode = 02`, `idempotency_key UNIQUE` + `WHERE status = 'PENDING'` chặn triệt để ở tầng DB.
- [x] **Amount Tampering:** Sửa `vnp_Amount` khác `order.amountVnd * 100` → từ chối ngay (`RspCode = 04`), không cộng tiền.
- [x] **Race Condition / Double-Spend:** `SELECT ... FOR UPDATE` khóa ví theo thứ tự `id` tăng dần (`lockWalletsOrdered`), số dư không bao giờ âm (`CHECK (balance_vnd >= 0)`), chặn rút vượt doanh thu giảng dạy thực kiếm & tự hoàn tiền về Ví nếu đơn direct gặp cạnh tranh (lớp đầy/đã sở hữu).
- [x] **RBAC & IDOR:**
  - Student không thể gọi `/api/v1/teacher/wallet/**` hay `/api/v1/admin/payments/**` (`403`).
  - Teacher không thể duyệt phiếu rút tiền của chính mình hoặc xem ví Teacher khác (`403`), Admin không thể tự duyệt phiếu rút tiền của chính mình (Separation of Duties).
  - Student/Teacher không thể tra cứu `payment_orders` của người khác qua `/orders/{txnRef}` (`403`).
- [x] **DEV_SIMULATOR & Admin Sandbox Guard:** Fail-closed theo allowlist profile (`dev/local/test`), khóa hoàn toàn `/api/v1/payments/sandbox/confirm` và `/api/v1/admin/payments/sandbox-credit` trên `prod`/`staging`/profile lạ.
- [x] **Supabase RLS & Secret Hygiene:** 100% bảng mới (`wallets`, `wallet_transactions`, `payment_orders`, `payment_settings`, `teacher_bank_accounts`, `payout_requests`) bật `ENABLE ROW LEVEL SECURITY` + `REVOKE ALL FROM anon, authenticated`; không log hay commit `VNPAY_HASH_SECRET`; gỡ bỏ endpoint `/api/v1/payments/webhook` cũ không xác thực.

---

## 2. Kịch bản Test E2E Trọn vòng đời 3 Vai trò (API + Live Browser)
- [x] **Bước 1 (Student Nạp tiền):** Kiểm thử tạo URL VNPay Sandbox thật ký HMAC-SHA512 + callback IPN ký thật (`+500.000đ`, replay trả `02`) + Dev Simulator OTP `123456` (`+1.000.000đ`, sai OTP bị chặn `400`). UI `#/wallet` & `TopUpModal` hiển thị đúng thẻ test NCB `9704198526191432198`.
- [x] **Bước 2 (Student mua Gói Level JLPT Hệ thống — 0% chia):** Student mua Gói N5 Nền Tảng (`99.000đ`) bằng Ví → Ví Student giảm `99.000đ`, Ví Kho bạc Hệ thống Admin tăng **`+99.000đ` (100%)**, Ví Teacher **`+0đ`**.
- [x] **Bước 3 (Student mua Khóa học Teacher — tự chia 85%/15%):** Student mua Khóa học #5 (`500.000đ`) bằng Ví → Ví Student giảm `500.000đ`, Ví Teacher tự động tăng **`+425.000đ` (85%)**, Ví Hệ thống Admin tăng **`+75.000đ` (15%)**.
- [x] **Bước 4 (Teacher nhận tiền & Rút tiền):** Teacher lưu TK ngân hàng NCB, tạo 2 yêu cầu rút (`200.000đ` & `100.000đ`) → khóa `locked_balance_vnd = 300.000đ`, khả dụng giảm tương ứng.
- [x] **Bước 5 (Admin Đối soát & Duyệt Payout):** Admin mở `#/dashboard/payments` → Kho bạc tách chính xác `Gói JLPT: 99.000đ` + `Hoa hồng 15%: 75.000đ` = `174.000đ` → Duyệt phiếu #1 (`200.000đ`, ghi `PAYOUT_COMPLETED` chiều `SETTLE` không bị trừ kép) & Từ chối phiếu #2 (`100.000đ`, tự hoàn về ví Teacher) → Teacher còn `Khả dụng: 225.000đ`, `Chờ duyệt: 0đ`, `Đã rút: 200.000đ` → Xuất CSV Sổ cái UTF-8 BOM + chống Formula Injection thành công.
- [x] **Bước 6 (Kiểm tra Bảo toàn Kế toán):** Xác minh trên PostgreSQL Supabase: `SUM(CREDIT) - SUM(DEBIT) == balance_vnd` và `SUM(PAYOUT_LOCK) - SUM(PAYOUT_COMPLETED + PAYOUT_REFUND) == locked_balance_vnd` khớp **100% (0đ sai lệch)** trên toàn bộ ví.

---

## 3. Nghiệm thu & Tài liệu
- [x] Chạy unit test toàn bộ Payment + Course (`PAY_TEST_EXIT=0`), `npx tsc --noEmit` (`TSC_EXIT=0`), `npm run build` (`BUILD_EXIT=0`), `graphify update .` (`GRAPHIFY_EXIT=0`).
- [x] Chạy `security-auditor` & `code-reviewer`, xử lý dứt điểm 100% lỗi Critical/High.
- [x] Cập nhật trạng thái `[x]` trong `MASTER_PLAN.md` và xuất báo cáo nghiệm thu `PAYMENT_MODULE_ACCEPTANCE_REPORT.md`.
