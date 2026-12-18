package com.nihongo.api.modules.payment.admin;

import com.nihongo.api.modules.payment.admin.AdminPaymentDtos.AdminLedgerItemDto;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Optional;

@Repository
@RequiredArgsConstructor
public class AdminPaymentRepository {

    private final JdbcTemplate jdbc;

    public record OverviewMetricsRow(
            long subscriptionRevenueVnd,
            long subscriptionOrdersCount,
            long courseCommissionVnd,
            long courseGrossVolumeVnd,
            long courseOrdersCount,
            long totalTeacherEarnedVnd,
            long totalTopUpVnd,
            long totalWithdrawnVnd,
            long pendingPayoutCount,
            long pendingPayoutVnd
    ) {
    }

    public OverviewMetricsRow loadOverviewMetrics() {
        long[] wt = jdbc.queryForObject("""
                SELECT COALESCE(SUM(amount_vnd) FILTER (WHERE tx_type = 'SUBSCRIPTION_REVENUE'), 0),
                       COUNT(*) FILTER (WHERE tx_type = 'SUBSCRIPTION_REVENUE'),
                       COALESCE(SUM(amount_vnd) FILTER (WHERE tx_type = 'PLATFORM_COMMISSION'), 0),
                       COALESCE(SUM(amount_vnd) FILTER (WHERE tx_type = 'TEACHER_EARNING'), 0),
                       COALESCE(SUM(amount_vnd) FILTER (WHERE tx_type = 'TOP_UP'), 0),
                       COALESCE(SUM(amount_vnd) FILTER (WHERE tx_type = 'PAYOUT_COMPLETED'), 0)
                FROM public.wallet_transactions
                """, (rs, i) -> new long[]{
                rs.getLong(1), rs.getLong(2), rs.getLong(3),
                rs.getLong(4), rs.getLong(5), rs.getLong(6)
        });
        long[] cp = jdbc.queryForObject("""
                SELECT COALESCE(SUM(amount_vnd), 0), COUNT(*)
                FROM public.course_payments
                WHERE status = 'PAID'
                """, (rs, i) -> new long[]{rs.getLong(1), rs.getLong(2)});
        long[] pr = jdbc.queryForObject("""
                SELECT COUNT(*), COALESCE(SUM(amount_vnd), 0)
                FROM public.payout_requests
                WHERE status = 'PENDING'
                """, (rs, i) -> new long[]{rs.getLong(1), rs.getLong(2)});

        long[] safeWt = wt != null ? wt : new long[6];
        long[] safeCp = cp != null ? cp : new long[2];
        long[] safePr = pr != null ? pr : new long[2];

        return new OverviewMetricsRow(
                safeWt[0], safeWt[1], safeWt[2], safeCp[0], safeCp[1],
                safeWt[3], safeWt[4], safeWt[5], safePr[0], safePr[1]
        );
    }

    public List<AdminLedgerItemDto> findLedger(String txType, String emailQuery, int limit) {
        int safeLimit = Math.max(1, Math.min(limit, 500));
        StringBuilder sql = new StringBuilder("""
                SELECT wt.id, wt.wallet_id, w.owner_type, w.user_id,
                       COALESCE(u.full_name, CASE WHEN w.owner_type = 'PLATFORM' THEN 'Kho bạc Hệ thống' ELSE 'Người dùng' END) AS user_name,
                       COALESCE(u.email, CASE WHEN w.owner_type = 'PLATFORM' THEN 'platform@nipponmaster' ELSE '' END) AS user_email,
                       COALESCE(u.role, 'PLATFORM') AS user_role,
                       wt.tx_type, wt.direction, wt.amount_vnd, wt.balance_after_vnd,
                       wt.reference_type, wt.reference_id, wt.description, wt.created_at
                FROM public.wallet_transactions wt
                JOIN public.wallets w ON w.id = wt.wallet_id
                LEFT JOIN public.users u ON u.id = w.user_id
                WHERE 1=1
                """);
        List<Object> params = new ArrayList<>();
        if (txType != null && !txType.isBlank() && !"ALL".equalsIgnoreCase(txType)) {
            sql.append(" AND wt.tx_type = ? ");
            params.add(txType.trim().toUpperCase(Locale.ROOT));
        }
        if (emailQuery != null && !emailQuery.isBlank()) {
            String pat = "%" + emailQuery.trim().toLowerCase(Locale.ROOT) + "%";
            sql.append(" AND (LOWER(COALESCE(u.email, '')) LIKE ? OR LOWER(COALESCE(u.full_name, '')) LIKE ? OR LOWER(wt.description) LIKE ?) ");
            params.add(pat);
            params.add(pat);
            params.add(pat);
        }
        sql.append(" ORDER BY wt.created_at DESC, wt.id DESC LIMIT ? ");
        params.add(safeLimit);

        return jdbc.query(sql.toString(), (rs, i) -> new AdminLedgerItemDto(
                rs.getLong("id"),
                rs.getLong("wallet_id"),
                rs.getString("owner_type"),
                rs.getObject("user_id") != null ? rs.getLong("user_id") : null,
                rs.getString("user_name"),
                rs.getString("user_email"),
                rs.getString("user_role"),
                rs.getString("tx_type"),
                rs.getString("direction"),
                rs.getLong("amount_vnd"),
                rs.getLong("balance_after_vnd"),
                rs.getString("reference_type"),
                rs.getObject("reference_id") != null ? rs.getLong("reference_id") : null,
                rs.getString("description"),
                toOffset(rs.getTimestamp("created_at"))
        ), params.toArray());
    }

    public Optional<Long> findUserIdByEmail(String email) {
        List<Long> rows = jdbc.queryForList(
                "SELECT id FROM public.users WHERE LOWER(email) = LOWER(?) LIMIT 1",
                Long.class,
                email.trim()
        );
        return rows.isEmpty() ? Optional.empty() : Optional.of(rows.get(0));
    }

    private long queryLong(String sql) {
        Long val = jdbc.queryForObject(sql, Long.class);
        return val != null ? val : 0L;
    }

    private static OffsetDateTime toOffset(Timestamp ts) {
        return ts == null ? null : ts.toInstant().atOffset(ZoneOffset.UTC);
    }
}
