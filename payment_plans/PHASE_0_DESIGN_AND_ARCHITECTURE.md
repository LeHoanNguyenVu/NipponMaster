# PHASE 0: Design & Architecture — Payment, Wallet & Auto-Split System

> **Mục tiêu:** Chốt toàn bộ thiết kế Cơ sở dữ liệu (`V54`–`V55`), nguyên tắc kế toán bất biến (Ledger), đặc tả kết nối **VNPay Sandbox (NCB)**, hợp đồng REST API cho 3 vai trò và ma trận bảo mật tài chính trước khi viết dòng code đầu tiên.

---

## 1. Thiết kế Cơ sở dữ liệu (PostgreSQL / Supabase)

### Migration `V54__create_wallet_and_payment_orders.sql`
1. **`public.wallets`** — Mỗi user 1 ví + 1 ví duy nhất cho Kho bạc Hệ thống (`PLATFORM`):
   - `id BIGSERIAL PRIMARY KEY`
   - `owner_type VARCHAR(20) NOT NULL CHECK (owner_type IN ('USER', 'PLATFORM'))`
   - `user_id BIGINT UNIQUE REFERENCES public.users(id) ON DELETE CASCADE` (`NULL` chỉ khi `owner_type = 'PLATFORM'`)
   - `balance_vnd BIGINT NOT NULL DEFAULT 0 CHECK (balance_vnd >= 0)` (số dư khả dụng)
   - `locked_balance_vnd BIGINT NOT NULL DEFAULT 0 CHECK (locked_balance_vnd >= 0)` (tạm khóa khi Teacher đang có yêu cầu rút tiền `PENDING`)
   - `total_deposited_vnd BIGINT NOT NULL DEFAULT 0`
   - `total_earned_vnd BIGINT NOT NULL DEFAULT 0`
   - `total_spent_vnd BIGINT NOT NULL DEFAULT 0`
   - `total_withdrawn_vnd BIGINT NOT NULL DEFAULT 0`
   - `updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
   - Seed ngay 1 dòng duy nhất cho `owner_type = 'PLATFORM'` (`UNIQUE INDEX uq_wallets_platform ON wallets(owner_type) WHERE owner_type = 'PLATFORM'`).

2. **`public.payment_orders`** — Đơn thanh toán cổng ngoài (VNPay Sandbox / Dev Simulator):
   - `id BIGSERIAL PRIMARY KEY`
   - `txn_ref VARCHAR(64) NOT NULL UNIQUE` (mã giao dịch gửi sang `vnp_TxnRef`, chống trùng)
   - `user_id BIGINT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE`
   - `order_type VARCHAR(30) NOT NULL CHECK (order_type IN ('WALLET_TOPUP', 'COURSE_DIRECT', 'SUBSCRIPTION_DIRECT'))`
   - `target_id BIGINT` (`classroom_id` hoặc `plan_id`, `NULL` nếu `WALLET_TOPUP`)
   - `amount_vnd BIGINT NOT NULL CHECK (amount_vnd > 0)`
   - `gateway VARCHAR(30) NOT NULL DEFAULT 'VNPAY_SANDBOX'` (`VNPAY_SANDBOX` | `DEV_SIMULATOR`)
   - `status VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'PAID', 'FAILED', 'EXPIRED', 'CANCELLED'))`
   - `gateway_transaction_no VARCHAR(100)` (`vnp_TransactionNo`)
   - `bank_code VARCHAR(30)` (`vnp_BankCode`, VD: `NCB`)
   - `response_code VARCHAR(20)` (`vnp_ResponseCode`, `00` = thành công)
   - `raw_callback_json JSONB`
   - `paid_at TIMESTAMPTZ`, `expires_at TIMESTAMPTZ NOT NULL`, `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`

3. **`public.wallet_transactions`** — Sổ cái bất biến (Append-only Ledger):
   - `id BIGSERIAL PRIMARY KEY`
   - `wallet_id BIGINT NOT NULL REFERENCES public.wallets(id) ON DELETE RESTRICT`
   - `tx_type VARCHAR(30) NOT NULL CHECK (tx_type IN ('TOP_UP', 'COURSE_PURCHASE', 'SUBSCRIPTION_PURCHASE', 'TEACHER_EARNING', 'PLATFORM_COMMISSION', 'SUBSCRIPTION_REVENUE', 'PAYOUT_LOCK', 'PAYOUT_COMPLETED', 'PAYOUT_REFUND', 'ADMIN_ADJUSTMENT'))`
   - `direction VARCHAR(10) NOT NULL CHECK (direction IN ('CREDIT', 'DEBIT'))`
   - `amount_vnd BIGINT NOT NULL CHECK (amount_vnd > 0)`
   - `balance_after_vnd BIGINT NOT NULL CHECK (balance_after_vnd >= 0)`
   - `reference_type VARCHAR(30)` (`PAYMENT_ORDER`, `COURSE_PAYMENT`, `SUBSCRIPTION`, `PAYOUT_REQUEST`)
   - `reference_id BIGINT`
   - `idempotency_key VARCHAR(120) UNIQUE` (chống ghi sổ kép ở mức DB!)
   - `description VARCHAR(300) NOT NULL`
   - `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`

4. **`public.payment_settings`** — Cấu hình tài chính do Admin quản lý:
   - `setting_key VARCHAR(64) PRIMARY KEY`
   - `setting_value VARCHAR(255) NOT NULL`
   - `updated_by BIGINT REFERENCES public.users(id)`
   - `updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
   - Seed mặc định:
     - `platform_commission_rate = '15.00'` (15% hệ thống / 85% giảng viên)
     - `min_topup_vnd = '10000'`
     - `max_topup_vnd = '50000000'`
     - `min_payout_vnd = '50000'`

### Migration `V55__create_payout_requests_and_bank_accounts.sql`
1. **`public.teacher_bank_accounts`** — Thông tin ngân hàng nhận tiền của Teacher:
   - `id BIGSERIAL PRIMARY KEY`, `teacher_id BIGINT NOT NULL UNIQUE REFERENCES public.users(id) ON DELETE CASCADE`
   - `bank_code VARCHAR(30) NOT NULL`, `bank_name VARCHAR(120) NOT NULL`
   - `account_number VARCHAR(50) NOT NULL`, `account_holder_name VARCHAR(150) NOT NULL`
   - `branch_name VARCHAR(150)`, `updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
2. **`public.payout_requests`** — Phiếu yêu cầu rút tiền:
   - `id BIGSERIAL PRIMARY KEY`, `teacher_id BIGINT NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT`
   - `amount_vnd BIGINT NOT NULL CHECK (amount_vnd > 0)`
   - `bank_name VARCHAR(120) NOT NULL`, `account_number VARCHAR(50) NOT NULL`, `account_holder_name VARCHAR(150) NOT NULL`
   - `status VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED'))`
   - `teacher_note VARCHAR(300)`, `admin_note VARCHAR(300)`, `transfer_ref VARCHAR(100)`
   - `reviewed_by BIGINT REFERENCES public.users(id)`, `reviewed_at TIMESTAMPTZ`, `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`

*Tất cả bảng mới bắt buộc bật `ALTER TABLE ... ENABLE ROW LEVEL SECURITY;` ngay trong migration.*

---

## 2. Đặc tả Kỹ thuật VNPay Sandbox (v2.1.0 — HMAC-SHA512)

- **Endpoint thanh toán Sandbox:** `https://sandbox.vnpayment.vn/paymentv2/vpcpay.html`
- **Biến môi trường (`backend/.env` — KHÔNG commit):**
  - `VNPAY_TMN_CODE=` (cấp từ `sandbox.vnpayment.vn/devreg`)
  - `VNPAY_HASH_SECRET=` (khóa bí mật HMAC-SHA512)
  - `VNPAY_RETURN_URL=http://localhost:8088/api/v1/payments/vnpay/return`
  - `VNPAY_FRONTEND_RESULT_URL=http://localhost:3000/#/payment-result`
- **Quy tắc ký & xác thực:**
  1. Sắp xếp tất cả tham số `vnp_*` (trừ `vnp_SecureHash`, `vnp_SecureHashType`) theo thứ tự tăng dần ASCII.
  2. Encode URL theo `US_ASCII` (`URLEncoder.encode(val, StandardCharsets.US_ASCII)`), nối `key=encodedVal&...`.
  3. Tính `HMAC-SHA512(vnp_HashSecret, hashData)` dạng hex thường, so sánh bằng `MessageDigest.isEqual` (constant-time, chống timing attack).
  4. Kiểm tra đủ 4 lớp khi nhận IPN/Return: **Chữ ký hợp lệ → Tìm thấy `vnp_TxnRef` → `vnp_Amount == order.amountVnd * 100` → Trạng thái đơn đang `PENDING`**.
  5. Dùng `SELECT ... FROM payment_orders WHERE txn_ref = ? FOR UPDATE` để đảm bảo ReturnURL và IPN gọi đồng thời **chỉ cộng tiền đúng 1 lần duy nhất**.

---

## 3. Hợp đồng API (REST Endpoints)

| Role | Method & Path | Mô tả |
|---|---|---|
| Authenticated | `GET /api/v1/wallet/me` | Lấy số dư ví (`balanceVnd`, `lockedBalanceVnd`, tổng nạp/thu/chi/rút) + 30 giao dịch gần nhất |
| Authenticated | `POST /api/v1/wallet/topup` | Tạo đơn nạp tiền (`amountVnd`, `gateway`: `VNPAY_SANDBOX` \| `DEV_SIMULATOR`) → trả `paymentUrl` |
| Public (Signed) | `GET /api/v1/payments/vnpay/return` | Callback trình duyệt từ VNPay → verify HMAC → chốt đơn → redirect về `#/payment-result?txnRef=...&status=...` |
| Public (Signed) | `GET /api/v1/payments/vnpay/ipn` | Server-to-server IPN từ VNPay → verify HMAC → chốt đơn → trả `{ RspCode, Message }` |
| Authenticated (Dev) | `POST /api/v1/payments/sandbox/confirm` | Chỉ chạy ở profile `dev` cho `DEV_SIMULATOR`: xác nhận OTP giả lập `123456` |
| Authenticated | `GET /api/v1/payments/orders/{txnRef}` | Tra cứu trạng thái đơn thanh toán của chính user |
| Student | `POST /api/v1/courses/{id}/checkout` | Nâng cấp: chọn `paymentMethod = 'WALLET'` (trừ ví + chia 85%/15% ngay) hoặc `'VNPAY_SANDBOX'` (tạo đơn VNPay) |
| Student | `POST /api/v1/payments/checkout` | Nâng cấp mua gói JLPT hệ thống: chọn `paymentMethod = 'WALLET'` (trừ ví + 100% về Admin ngay) hoặc `'VNPAY_SANDBOX'` |
| Teacher | `GET /api/v1/teacher/wallet` | Số dư ví doanh thu, danh sách đơn học viên (85%/15%), TK ngân hàng & lịch sử rút tiền |
| Teacher | `PUT /api/v1/teacher/wallet/bank-account` | Lưu/cập nhật TK ngân hàng nhận tiền |
| Teacher | `POST /api/v1/teacher/wallet/payouts` | Gửi yêu cầu rút tiền (khóa `locked_balance_vnd`) |
| Admin | `GET /api/v1/admin/payments/overview` | Kho bạc Hệ thống: số dư ví Platform, tách doanh thu JLPT 100% vs Hoa hồng 15%, tổng đã chia Teacher, số đơn chờ duyệt |
| Admin | `GET /api/v1/admin/payments/transactions` | Sổ cái giao dịch toàn hệ thống (phân trang, lọc loại/email/ngày) + `/export` CSV |
| Admin | `GET /api/v1/admin/payments/payouts` | Danh sách yêu cầu rút tiền của Teacher |
| Admin | `POST /api/v1/admin/payments/payouts/{id}/approve` | Duyệt rút tiền (kèm `transferRef`, trừ `locked_balance_vnd`, bắn SSE cho Teacher) |
| Admin | `POST /api/v1/admin/payments/payouts/{id}/reject` | Từ chối rút tiền (kèm lý do, hoàn `locked_balance_vnd` → `balance_vnd`, bắn SSE cho Teacher) |
| Admin | `PUT /api/v1/admin/payments/settings` | Cập nhật tỷ lệ hoa hồng (`platform_commission_rate`) & hạn mức nạp/rút |
| Admin | `POST /api/v1/admin/payments/sandbox-credit` | Cộng/điều chỉnh số dư ví sandbox cho user bất kỳ (ghi audit ledger) |

---

## Checklist Tiến độ Phase 0
- [x] Xác nhận schema `V54` (`wallets`, `wallet_transactions`, `payment_orders`, `payment_settings`) và `V55` (`teacher_bank_accounts`, `payout_requests`) — kiểm tra Supabase `LATEST_FLYWAY = 53`, 0 xung đột tên bảng
- [x] Xác nhận không xung đột với `V53__add_course_pricing_and_payments.sql` và `subscriptions`
- [x] Chốt cổng Sandbox mặc định: **VNPay Sandbox (NCB Test Bank)** + fallback `DEV_SIMULATOR` khi chưa nhập key `.env`, đã cấu hình thuộc tính `vnpay.*` trong `application.properties`
- [x] Chốt quy tắc bảo mật: `SELECT ... FOR UPDATE`, `idempotency_key UNIQUE`, HMAC-SHA512 constant-time, RLS bật 100%, đã mở route callback ký HMAC (`/vnpay/return`, `/vnpay/ipn`) trong `SecurityConfig`
