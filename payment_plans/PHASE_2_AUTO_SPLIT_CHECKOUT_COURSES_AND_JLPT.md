# PHASE 2: Unified Checkout & Automatic Revenue Split Engine (Courses & JLPT)

> **Mục tiêu:** Nâng cấp luồng mua **Khóa học của Teacher** (`course_payments`) và mua **Gói Level JLPT hệ thống** (`subscriptions`) để hỗ trợ thanh toán bằng **Số dư Ví** hoặc **VNPay Sandbox**, đồng thời **tự động chia doanh thu ngay trong 1 transaction atomic**.

---

## 1. Quy tắc Chia tiền Cốt lõi

| Loại giao dịch | Nguồn thanh toán | Ví Student | Ví Teacher | Ví Hệ thống (Admin) |
|---|---|---|---|---|
| **Mua Khóa học Teacher** (`price_vnd > 0`) | Số dư Ví (`WALLET`) | `-100%` (`COURSE_PURCHASE`) | **`+85%`** (`TEACHER_EARNING`) *(theo % cấu hình)* | **`+15%`** (`PLATFORM_COMMISSION`) |
| **Mua Khóa học Teacher** (`price_vnd > 0`) | Trực tiếp VNPay (`VNPAY_SANDBOX`) | Không trừ ví (trả qua NH) | **`+85%`** (`TEACHER_EARNING`) | **`+15%`** (`PLATFORM_COMMISSION`) |
| **Mua Gói Level JLPT Hệ thống** (`SINGLE_LEVEL` / `FULL_BUNDLE`) | Số dư Ví (`WALLET`) | `-100%` (`SUBSCRIPTION_PURCHASE`) | **`0đ` (KHÔNG chia %)** | **`+100%`** (`SUBSCRIPTION_REVENUE`) |
| **Mua Gói Level JLPT Hệ thống** | Trực tiếp VNPay (`VNPAY_SANDBOX`) | Không trừ ví (trả qua NH) | **`0đ` (KHÔNG chia %)** | **`+100%`** (`SUBSCRIPTION_REVENUE`) |

---

## 2. Hạng mục Triển khai

### A. Unified Checkout Settlement Service (`PaymentSettlementService.java`)
- [x] **`checkoutCourse` (Wallet mode)**:
  - Lock `classrooms` + lock ví Student, ví Teacher, ví Platform (sắp xếp theo `wallet_id ASC` tránh deadlock).
  - Kiểm tra chưa đăng ký, chưa đóng phí, đúng `joinCode` (nếu `CODE_ONLY`), chưa đầy sĩ số.
  - Đọc `commissionRate` từ `payment_settings` (mặc định `15.00%`).
  - Tính `platformFee = round(price * commissionRate / 100)`, `teacherNet = price - platformFee`.
  - Trừ ví Student `-price` (`idempotency_key` riêng theo giao dịch).
  - Ghi `course_payments` (`payment_method = 'WALLET'`, `status = 'PAID'`).
  - Cộng ví Teacher `+teacherNet` (`idempotency_key = "course:teacher:{paymentId}"`).
  - Cộng ví Platform `+platformFee` (`idempotency_key = "course:platform:{paymentId}"`).
  - Ghi danh Student vào `classroom_students`.
  - Gửi thông báo SSE thời gian thực cho Teacher & sự kiện `WALLET_UPDATED`.
- [x] **`checkoutCourse` (Gateway mode — VNPay Sandbox / Dev Simulator)**:
  - Tạo `payment_orders` (`order_type = 'COURSE_DIRECT'`, `target_id = classroomId`, `amount_vnd = price`).
  - Trả về `paymentUrl` (VNPay Sandbox hoặc Dev Simulator).
  - Khi callback xác nhận `PAID` → tự động chạy bước ghi danh + chia **85% Teacher / 15% Admin** (idempotent, không trừ trùng ví Student).
- [x] **`checkoutSubscription` (Wallet mode)**:
  - Kiểm tra gói `isActive = true`, chưa sở hữu gói trùng còn hạn.
  - Trừ ví Student `-plan.price` (`SUBSCRIPTION_PURCHASE`).
  - Cộng **100%** `+plan.price` vào Ví **Platform / Admin** (`SUBSCRIPTION_REVENUE` — không chia Teacher!).
  - Gọi `subscriptionService.createSubscription(userId, planId, "WALLET", ref)` kích hoạt quyền truy cập JLPT ngay lập tức.
- [x] **`checkoutSubscription` (Gateway mode — VNPay Sandbox / Dev Simulator)**:
  - Tạo `payment_orders` (`order_type = 'SUBSCRIPTION_DIRECT'`, `target_id = planId`, `amount_vnd = plan.price`).
  - Khi callback xác nhận `PAID` → tự động kích hoạt `subscriptions` + cộng **100%** vào Ví Platform!

### B. Đồng bộ Controller & Backward Compatibility
- [x] Cập nhật `CourseController` (`POST /api/v1/courses/{id}/checkout`) nhận `paymentMethod = "WALLET" | "VNPAY_SANDBOX" | "DEV_SIMULATOR"`.
- [x] Cập nhật `PaymentController` (`POST /api/v1/payments/checkout`) nhận `planId` + `paymentMethod` (`WALLET` mặc định hoặc `VNPAY_SANDBOX` / `DEV_SIMULATOR`), bỏ chế độ MOCK cộng chùa không trừ tiền!

### C. Unit & Concurrency Tests
- [x] Test mua Khóa học 500.000đ bằng Ví (15%): Ví Student `-500.000`, Ví Teacher `+425.000`, Ví Platform `+75.000`, tổng bảo toàn (`delta = 0`).
- [x] Test mua Gói JLPT N3 399.000đ bằng Ví: Ví Student `-399.000`, Ví Platform `+399.000`, Ví Teacher không đổi (`0đ`).
- [x] Test đổi tỷ lệ hoa hồng sang `20%` → giao dịch mới chia đúng `80% / 20%`.
- [x] Test số dư không đủ → rollback sạch, không ghi danh, không cộng tiền Teacher/Admin.

---

## Tiêu chí Hoàn thành Phase 2
- `mvn -q test` PASS 100% cho toàn bộ test payment, subscription và teacher course.
- Bảo toàn tuyệt đối tổng tiền trên sổ cái (`SUM(CREDIT) - SUM(DEBIT)` khớp từng đồng `balance_vnd`).
