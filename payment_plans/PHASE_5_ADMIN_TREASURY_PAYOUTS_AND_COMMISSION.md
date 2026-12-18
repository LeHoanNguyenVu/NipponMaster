# PHASE 5: Admin Treasury, Auto-Split Oversight, Payout Approvals & Commission Settings

> **Mục tiêu:** Cung cấp cho **Role Admin** trung tâm quản trị tài chính hoàn chỉnh (**Tab "Tài chính & Thanh toán"** tại `#/dashboard/payments`): giám sát Kho bạc Hệ thống (tách rõ **100% doanh thu gói JLPT** vs **15% hoa hồng lớp Teacher**), duyệt/từ chối rút tiền của Teacher, cấu hình tỷ lệ % ăn chia, nạp/điều chỉnh ví Sandbox và xuất sổ cái CSV.

---

## 1. Hạng mục Triển khai

### A. Backend Admin Finance (`AdminPaymentService.java` & `AdminPaymentController.java`)
- [x] Bảo vệ toàn bộ route `/api/v1/admin/payments/**` bằng `@PreAuthorize("hasRole('ADMIN')")` + kiểm tra trong `SecurityConfig.java`.
- [x] **`GET /api/v1/admin/payments/overview`**:
  - Số dư Ví Hệ thống (`platformWalletBalanceVnd`).
  - **Doanh thu 100% từ Gói Level JLPT Hệ thống** (`subscriptionRevenueVnd`, `subscriptionOrdersCount`) — không chia %.
  - **Doanh thu 15% Hoa hồng từ Khóa học Teacher** (`courseCommissionVnd`, `courseGrossVolumeVnd`, `courseOrdersCount`).
  - **Tổng tiền đã tự động chia về Ví Teachers** (`totalTeacherEarnedVnd`).
  - Tổng tiền nạp vào qua VNPay Sandbox (`totalTopUpVnd`), tổng yêu cầu rút tiền đang chờ duyệt (`pendingPayoutCount`, `pendingPayoutVnd`).
  - Cấu hình hiện tại (`platformCommissionRate`, `minTopupVnd`, `maxTopupVnd`, `minPayoutVnd`).
- [x] **`GET /api/v1/admin/payments/payouts`** (lọc theo `PENDING` / `APPROVED` / `REJECTED`).
- [x] **`POST /api/v1/admin/payments/payouts/{id}/approve`**:
  - Lock `payout_requests` + lock ví Teacher (`FOR UPDATE`), kiểm tra trạng thái phải là `PENDING`.
  - Trừ `locked_balance_vnd -= amount`, tăng `total_withdrawn_vnd += amount`.
  - Ghi `wallet_transactions` (`PAYOUT_COMPLETED`), lưu `transferRef` & `adminNote`, `reviewed_by = adminId`.
  - Bắn thông báo SSE cho Teacher (`"Yêu cầu rút ... đã được duyệt!"`).
- [x] **`POST /api/v1/admin/payments/payouts/{id}/reject`**:
  - Lock `payout_requests` + lock ví Teacher (`FOR UPDATE`), kiểm tra `PENDING`.
  - Hoàn tiền `locked_balance_vnd -= amount`, `balance_vnd += amount`.
  - Ghi `wallet_transactions` (`PAYOUT_REFUND`), lưu lý do từ chối.
  - Bắn thông báo SSE cho Teacher kèm lý do.
- [x] **`PUT /api/v1/admin/payments/settings`**:
  - Cập nhật `platform_commission_rate` (validate `0.00 <= rate <= 50.00`), `min_topup_vnd`, `max_topup_vnd`, `min_payout_vnd`.
- [x] **`GET /api/v1/admin/payments/transactions`** & **`GET /api/v1/admin/payments/transactions/export` (CSV)**:
  - Sổ cái toàn hệ thống có lọc theo `txType`, tìm kiếm email/tên/mô tả, chống CSV Formula Injection.
- [x] **`POST /api/v1/admin/payments/sandbox-credit`**:
  - Cho phép Admin nạp tiền/điều chỉnh số dư vào ví bất kỳ (hoặc ví `PLATFORM`) để test nhanh trên Sandbox (bắt buộc ghi rõ `reason` vào `wallet_transactions` loại `ADMIN_ADJUSTMENT`).

### B. Frontend Admin Console (`frontend/src/screens/admin/PaymentManagementConsole.tsx`)
- [x] Thêm Tab mới **"Tài chính & Thanh toán"** (`id: 'payments'`) vào [DashboardAdmin.tsx](file:///d:/Japanese%20Project/frontend/src/screens/DashboardAdmin.tsx) (cập nhật `AdminTabId`, `ADMIN_TABS`, nav bar & tab renderer).
- [x] **4 KPI Kho bạc Hệ thống:**
  1. `Ví Hệ thống (Platform Treasury)` (tổng thực có)
  2. `Gói JLPT Hệ thống (100% — Không chia %)`
  3. `Hoa hồng Khóa học Teacher (15%)`
  4. `Đã tự động chia cho Teachers (85%)`
- [x] **Sub-tab 1 — Duyệt Yêu cầu Rút tiền (Payout Queue):** Badge đỏ đếm số phiếu `PENDING`, hiển thị STK/Ngân hàng/Chủ TK, modal nhập mã giao dịch chuyển khoản khi Duyệt hoặc nhập lý do khi Từ chối.
- [x] **Sub-tab 2 — Sổ cái Giao dịch Toàn hệ thống:** Bộ lọc theo loại giao dịch, tìm theo email, nút **Xuất báo cáo CSV** (tải bằng `axiosClient` kèm JWT).
- [x] **Sub-tab 3 — Cấu hình Ăn chia & Nạp tiền Sandbox:** Chỉnh `%` hoa hồng nền tảng (kèm preview trực quan: *"Khóa học 1.000.000đ → Hệ thống 150.000đ / Giảng viên 850.000đ"*), và form Admin nạp thử tiền vào ví Student/Teacher bất kỳ để test.

---

## Tiêu chí Hoàn thành Phase 5
- `mvn -q test` & `npm run build` PASS.
- Live browser test: Admin vào `#/dashboard/payments` thấy rõ tách biệt tiền gói JLPT (100%) & hoa hồng Teacher (15%), duyệt phiếu rút `200.000đ` của Teacher → trạng thái đổi `APPROVED`, Teacher nhận thông báo SSE và số dư `locked` giảm về `0`.
