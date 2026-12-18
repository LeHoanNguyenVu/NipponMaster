package com.nihongo.api.modules.payment.wallet;

import com.nihongo.api.modules.payment.wallet.WalletDtos.WalletTransactionDto;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.*;

@Repository
@RequiredArgsConstructor
public class WalletRepository {

    private final JdbcTemplate jdbc;

    public record WalletRow(
            Long id,
            String ownerType,
            Long userId,
            long balanceVnd,
            long lockedBalanceVnd,
            long totalDepositedVnd,
            long totalEarnedVnd,
            long totalSpentVnd,
            long totalWithdrawnVnd
    ) {
    }

    public record PaymentOrderRow(
            Long id,
            String txnRef,
            Long userId,
            String orderType,
            Long targetId,
            long amountVnd,
            String gateway,
            String status,
            String metadataJson,
            String gatewayTransactionNo,
            String bankCode,
            String responseCode,
            OffsetDateTime paidAt,
            OffsetDateTime expiresAt,
            OffsetDateTime createdAt
    ) {
    }

    // --- Wallets ---

    public WalletRow getOrCreateUserWallet(Long userId) {
        Optional<WalletRow> existing = findWalletByUserId(userId);
        if (existing.isPresent()) {
            return existing.get();
        }
        jdbc.update("""
                INSERT INTO public.wallets (owner_type, user_id)
                VALUES ('USER', ?)
                ON CONFLICT (user_id) DO NOTHING
                """, userId);
        return findWalletByUserId(userId)
                .orElseThrow(() -> new IllegalStateException("Không thể khởi tạo ví cho user " + userId));
    }

    public Optional<WalletRow> findWalletByUserId(Long userId) {
        List<WalletRow> rows = jdbc.query(
                "SELECT id, owner_type, user_id, balance_vnd, locked_balance_vnd, total_deposited_vnd, total_earned_vnd, total_spent_vnd, total_withdrawn_vnd FROM public.wallets WHERE user_id = ?",
                (rs, i) -> mapWallet(rs),
                userId
        );
        return rows.isEmpty() ? Optional.empty() : Optional.of(rows.get(0));
    }

    public WalletRow getOrCreatePlatformWallet() {
        List<WalletRow> rows = jdbc.query(
                "SELECT id, owner_type, user_id, balance_vnd, locked_balance_vnd, total_deposited_vnd, total_earned_vnd, total_spent_vnd, total_withdrawn_vnd FROM public.wallets WHERE owner_type = 'PLATFORM' LIMIT 1",
                (rs, i) -> mapWallet(rs)
        );
        if (!rows.isEmpty()) {
            return rows.get(0);
        }
        jdbc.update("INSERT INTO public.wallets (owner_type, user_id) VALUES ('PLATFORM', NULL) ON CONFLICT DO NOTHING");
        return jdbc.queryForObject(
                "SELECT id, owner_type, user_id, balance_vnd, locked_balance_vnd, total_deposited_vnd, total_earned_vnd, total_spent_vnd, total_withdrawn_vnd FROM public.wallets WHERE owner_type = 'PLATFORM' LIMIT 1",
                (rs, i) -> mapWallet(rs)
        );
    }

    public WalletRow lockWalletById(Long walletId) {
        return jdbc.queryForObject("""
                SELECT id, owner_type, user_id, balance_vnd, locked_balance_vnd,
                       total_deposited_vnd, total_earned_vnd, total_spent_vnd, total_withdrawn_vnd
                FROM public.wallets
                WHERE id = ?
                FOR UPDATE
                """, (rs, i) -> mapWallet(rs), walletId);
    }

    /**
     * Khóa nhiều ví theo thứ tự id tăng dần để tuyệt đối tránh deadlock khi tự động chia tiền giữa Student -> Teacher + Platform.
     */
    public Map<Long, WalletRow> lockWalletsOrdered(Collection<Long> walletIds) {
        List<Long> sorted = walletIds.stream().filter(Objects::nonNull).distinct().sorted().toList();
        Map<Long, WalletRow> locked = new LinkedHashMap<>();
        for (Long id : sorted) {
            locked.put(id, lockWalletById(id));
        }
        return locked;
    }

    public void updateWalletBalances(
            Long walletId,
            long balanceVnd,
            long lockedBalanceVnd,
            long totalDepositedVnd,
            long totalEarnedVnd,
            long totalSpentVnd,
            long totalWithdrawnVnd
    ) {
        jdbc.update("""
                UPDATE public.wallets
                SET balance_vnd = ?,
                    locked_balance_vnd = ?,
                    total_deposited_vnd = ?,
                    total_earned_vnd = ?,
                    total_spent_vnd = ?,
                    total_withdrawn_vnd = ?,
                    updated_at = NOW()
                WHERE id = ?
                """,
                balanceVnd, lockedBalanceVnd, totalDepositedVnd, totalEarnedVnd, totalSpentVnd, totalWithdrawnVnd, walletId
        );
    }

    // --- Ledger Transactions ---

    public boolean existsTransactionByIdempotencyKey(String idempotencyKey) {
        if (idempotencyKey == null || idempotencyKey.isBlank()) {
            return false;
        }
        Integer count = jdbc.queryForObject(
                "SELECT COUNT(*) FROM public.wallet_transactions WHERE idempotency_key = ?",
                Integer.class,
                idempotencyKey
        );
        return count != null && count > 0;
    }

    public Long insertTransaction(
            Long walletId,
            String txType,
            String direction,
            long amountVnd,
            long balanceAfterVnd,
            String referenceType,
            Long referenceId,
            String idempotencyKey,
            String description
    ) {
        String safeDesc = description == null ? "" : description.trim();
        if (safeDesc.length() > 300) {
            safeDesc = safeDesc.substring(0, 297) + "...";
        }
        return jdbc.queryForObject("""
                INSERT INTO public.wallet_transactions
                    (wallet_id, tx_type, direction, amount_vnd, balance_after_vnd,
                     reference_type, reference_id, idempotency_key, description, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())
                RETURNING id
                """,
                Long.class,
                walletId, txType, direction, amountVnd, balanceAfterVnd,
                referenceType, referenceId, idempotencyKey, safeDesc
        );
    }

    public List<WalletTransactionDto> findRecentTransactions(Long walletId, int limit) {
        int safeLimit = Math.max(1, Math.min(limit, 100));
        return jdbc.query("""
                SELECT id, wallet_id, tx_type, direction, amount_vnd, balance_after_vnd,
                       reference_type, reference_id, description, created_at
                FROM public.wallet_transactions
                WHERE wallet_id = ?
                ORDER BY created_at DESC, id DESC
                LIMIT ?
                """, (rs, i) -> new WalletTransactionDto(
                rs.getLong("id"),
                rs.getLong("wallet_id"),
                rs.getString("tx_type"),
                rs.getString("direction"),
                rs.getLong("amount_vnd"),
                rs.getLong("balance_after_vnd"),
                rs.getString("reference_type"),
                rs.getObject("reference_id") != null ? rs.getLong("reference_id") : null,
                rs.getString("description"),
                toOffset(rs.getTimestamp("created_at"))
        ), walletId, safeLimit);
    }

    // --- Settings ---

    public Optional<String> findSetting(String key) {
        List<String> rows = jdbc.query(
                "SELECT setting_value FROM public.payment_settings WHERE setting_key = ?",
                (rs, i) -> rs.getString("setting_value"),
                key
        );
        return rows.isEmpty() ? Optional.empty() : Optional.of(rows.get(0));
    }

    public void upsertSetting(String key, String value, Long updatedBy) {
        jdbc.update("""
                INSERT INTO public.payment_settings (setting_key, setting_value, updated_by, updated_at)
                VALUES (?, ?, ?, NOW())
                ON CONFLICT (setting_key)
                DO UPDATE SET setting_value = EXCLUDED.setting_value,
                              updated_by = EXCLUDED.updated_by,
                              updated_at = NOW()
                """, key, value, updatedBy);
    }

    // --- Payment Orders ---

    public PaymentOrderRow insertOrder(
            String txnRef,
            Long userId,
            String orderType,
            Long targetId,
            long amountVnd,
            String gateway,
            String metadataJson,
            OffsetDateTime expiresAt
    ) {
        return jdbc.queryForObject("""
                INSERT INTO public.payment_orders
                    (txn_ref, user_id, order_type, target_id, amount_vnd, gateway, status, metadata_json, expires_at, created_at)
                VALUES (?, ?, ?, ?, ?, ?, 'PENDING', ?, ?, NOW())
                RETURNING id, txn_ref, user_id, order_type, target_id, amount_vnd, gateway, status,
                          metadata_json, gateway_transaction_no, bank_code, response_code, paid_at, expires_at, created_at
                """,
                (rs, i) -> mapOrder(rs),
                txnRef, userId, orderType, targetId, amountVnd, gateway, metadataJson, Timestamp.from(expiresAt.toInstant())
        );
    }

    public Optional<PaymentOrderRow> findOrderByTxnRef(String txnRef) {
        List<PaymentOrderRow> rows = jdbc.query("""
                SELECT id, txn_ref, user_id, order_type, target_id, amount_vnd, gateway, status,
                       metadata_json, gateway_transaction_no, bank_code, response_code, paid_at, expires_at, created_at
                FROM public.payment_orders
                WHERE txn_ref = ?
                """, (rs, i) -> mapOrder(rs), txnRef);
        return rows.isEmpty() ? Optional.empty() : Optional.of(rows.get(0));
    }

    public Optional<PaymentOrderRow> lockOrderByTxnRef(String txnRef) {
        List<PaymentOrderRow> rows = jdbc.query("""
                SELECT id, txn_ref, user_id, order_type, target_id, amount_vnd, gateway, status,
                       metadata_json, gateway_transaction_no, bank_code, response_code, paid_at, expires_at, created_at
                FROM public.payment_orders
                WHERE txn_ref = ?
                FOR UPDATE
                """, (rs, i) -> mapOrder(rs), txnRef);
        return rows.isEmpty() ? Optional.empty() : Optional.of(rows.get(0));
    }

    public Optional<PaymentOrderRow> findActivePendingOrder(
            Long userId,
            String orderType,
            Long targetId,
            long amountVnd,
            String gateway
    ) {
        if (targetId == null) {
            return Optional.empty();
        }
        List<PaymentOrderRow> rows = jdbc.query("""
                SELECT id, txn_ref, user_id, order_type, target_id, amount_vnd, gateway, status,
                       metadata_json, gateway_transaction_no, bank_code, response_code, paid_at, expires_at, created_at
                FROM public.payment_orders
                WHERE user_id = ?
                  AND order_type = ?
                  AND target_id = ?
                  AND amount_vnd = ?
                  AND gateway = ?
                  AND status = 'PENDING'
                  AND expires_at > NOW()
                ORDER BY created_at DESC
                LIMIT 1
                """, (rs, i) -> mapOrder(rs), userId, orderType, targetId, amountVnd, gateway);
        return rows.isEmpty() ? Optional.empty() : Optional.of(rows.get(0));
    }

    public int markOrderPaid(
            Long orderId,
            String gatewayTransactionNo,
            String bankCode,
            String responseCode,
            String rawCallbackJson
    ) {
        return jdbc.update("""
                UPDATE public.payment_orders
                SET status = 'PAID',
                    gateway_transaction_no = ?,
                    bank_code = ?,
                    response_code = ?,
                    raw_callback_json = ?,
                    paid_at = NOW()
                WHERE id = ? AND status = 'PENDING'
                """, gatewayTransactionNo, bankCode, responseCode, rawCallbackJson, orderId);
    }

    public int markOrderExpired(Long orderId, String bankCode) {
        return jdbc.update("""
                UPDATE public.payment_orders
                SET status = 'EXPIRED',
                    bank_code = COALESCE(bank_code, ?),
                    response_code = 'EXPIRED'
                WHERE id = ? AND status = 'PENDING'
                """, bankCode, orderId);
    }

    public void markOrderFailed(
            Long orderId,
            String gatewayTransactionNo,
            String bankCode,
            String responseCode,
            String rawCallbackJson
    ) {
        jdbc.update("""
                UPDATE public.payment_orders
                SET status = 'FAILED',
                    gateway_transaction_no = ?,
                    bank_code = ?,
                    response_code = ?,
                    raw_callback_json = ?
                WHERE id = ? AND status = 'PENDING'
                """, gatewayTransactionNo, bankCode, responseCode, rawCallbackJson, orderId);
    }

    private static WalletRow mapWallet(ResultSet rs) throws SQLException {
        return new WalletRow(
                rs.getLong("id"),
                rs.getString("owner_type"),
                rs.getObject("user_id") != null ? rs.getLong("user_id") : null,
                rs.getLong("balance_vnd"),
                rs.getLong("locked_balance_vnd"),
                rs.getLong("total_deposited_vnd"),
                rs.getLong("total_earned_vnd"),
                rs.getLong("total_spent_vnd"),
                rs.getLong("total_withdrawn_vnd")
        );
    }

    private static PaymentOrderRow mapOrder(ResultSet rs) throws SQLException {
        return new PaymentOrderRow(
                rs.getLong("id"),
                rs.getString("txn_ref"),
                rs.getLong("user_id"),
                rs.getString("order_type"),
                rs.getObject("target_id") != null ? rs.getLong("target_id") : null,
                rs.getLong("amount_vnd"),
                rs.getString("gateway"),
                rs.getString("status"),
                rs.getString("metadata_json"),
                rs.getString("gateway_transaction_no"),
                rs.getString("bank_code"),
                rs.getString("response_code"),
                toOffset(rs.getTimestamp("paid_at")),
                toOffset(rs.getTimestamp("expires_at")),
                toOffset(rs.getTimestamp("created_at"))
        );
    }

    private static OffsetDateTime toOffset(Timestamp ts) {
        return ts == null ? null : ts.toInstant().atOffset(ZoneOffset.UTC);
    }
}
