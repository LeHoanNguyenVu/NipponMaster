# PHASE 1: Wallet Ledger & VNPay Sandbox Integration (DB + Backend)

> **Mục tiêu:** Xây dựng nền móng Ví nội bộ (`wallets` + `wallet_transactions`), đơn thanh toán (`payment_orders`), cấu hình hệ thống (`payment_settings`) và cổng **VNPay Sandbox (HMAC-SHA512)** để bất kỳ user nào (Student/Teacher/Admin) đều có thể **nạp tiền vào Ví** an toàn, chống cộng trùng.

---

## 1. Hạng mục Triển khai

### A. Flyway Migration (`V54__create_wallet_and_payment_orders.sql`)
- [x] Tạo bảng `public.wallets` + unique partial index cho ví `PLATFORM` + seed sẵn dòng ví `PLATFORM`.
- [x] Tạo bảng `public.payment_orders` + index theo `(user_id, created_at DESC)` và `(status, expires_at)`.
- [x] Tạo bảng `public.wallet_transactions` với `idempotency_key UNIQUE` + index theo `(wallet_id, created_at DESC)`.
- [x] Tạo bảng `public.payment_settings` + seed mặc định `platform_commission_rate=15.00`, `min_topup_vnd=10000`, `max_topup_vnd=50000000`, `min_payout_vnd=50000`.
- [x] Bật `ENABLE ROW LEVEL SECURITY` trên cả 4 bảng mới.

### B. Wallet Core Engine (`modules/payment/wallet/`)
- [x] `WalletRepository.java` (JDBC thuần có `SELECT ... FOR UPDATE` lock ví theo thứ tự `wallet_id ASC` để chống deadlock khi chuyển tiền giữa 2 ví!).
- [x] `WalletService.java`:
  - `getOrCreateUserWallet(Long userId)` (idempotent `INSERT ... ON CONFLICT DO NOTHING`).
  - `getOrCreatePlatformWallet()`.
  - `credit(walletId, amount, txType, refType, refId, idempotencyKey, description)` — kiểm tra `idempotencyKey` trước khi cộng.
  - `debit(walletId, amount, txType, refType, refId, idempotencyKey, description)` — kiểm tra `balance_vnd >= amount` dưới lock `FOR UPDATE`, ném `BusinessException("Số dư ví không đủ...")` nếu thiếu.
  - `getCommissionRate()` đọc từ `payment_settings` (fallback `15.00`).
- [x] `WalletController.java`: `GET /api/v1/wallet/me`, `POST /api/v1/wallet/topup`, `GET /api/v1/payments/orders/{txnRef}`.

### C. VNPay Sandbox Gateway + Dev Simulator (`modules/payment/gateway/`)
- [x] `VnPayConfig.java`: Đọc `vnpay.tmn-code`, `vnpay.hash-secret`, `vnpay.pay-url`, `vnpay.return-url`, `vnpay.frontend-result-url` từ `application.properties` / `.env` (không bao giờ log secret).
- [x] `VnPayGatewayService.java`:
  - Tạo URL thanh toán chuẩn VNPay v2.1.0 (`vnp_Amount = amountVnd * 100`, `vnp_CreateDate` & `vnp_ExpireDate` theo múi giờ `Asia/Ho_Chi_Minh`, `HMAC-SHA512`).
  - Verify chữ ký callback (`verifyCallbackSignature(Map<String, String> params)` dùng `MessageDigest.isEqual`).
- [x] `WalletController.java` + `PaymentOrderService.java`:
  - `GET /api/v1/payments/vnpay/return` (public, không cần JWT vì VNPay redirect trình duyệt về → xác thực HMAC → hoàn tất đơn nếu đang `PENDING` → redirect `302` về `#/payment-result?txnRef=...&status=...`).
  - `GET /api/v1/payments/vnpay/ipn` (public, server-to-server → trả JSON `{"RspCode":"00","Message":"Confirm Success"}` đúng spec VNPay).
  - `POST /api/v1/payments/sandbox/confirm` (chỉ hoạt động khi đơn có `gateway = 'DEV_SIMULATOR'` và profile không phải `prod` → kiểm tra OTP `123456` → chốt đơn & cộng ví).
- [x] Cập nhật `SecurityConfig.java`: mở `permitAll()` cho `/api/v1/payments/vnpay/return` và `/api/v1/payments/vnpay/ipn` (bảo vệ bằng chữ ký HMAC-SHA512).

### D. Unit Tests
- [x] Test ký và verify chữ ký HMAC-SHA512 (đúng chữ ký → pass, sửa 1 ký tự `vnp_Amount` → fail).
- [x] Test idempotency: gọi IPN/Return 2 lần liên tiếp cùng `txnRef` → chỉ cộng ví đúng **1 lần**.
- [x] Test `debit()` khi số dư không đủ → throw `BusinessException`, số dư không âm.

---

## Tiêu chí Hoàn thành Phase 1
- `mvn -q test` PASS 100% cho toàn bộ test payment & wallet.
- Nạp tiền thử qua VNPay Sandbox (hoặc Dev Simulator OTP `123456`) cộng đúng `balance_vnd`, ghi đủ bản ghi `payment_orders` + `wallet_transactions`, F5/gọi lại callback không cộng lặp.
