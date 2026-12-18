package com.nihongo.api.modules.payment.payout;

import com.nihongo.api.modules.payment.payout.PayoutDtos.BankAccountDto;
import com.nihongo.api.modules.payment.payout.PayoutDtos.PayoutRequestDto;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;

@Repository
@RequiredArgsConstructor
public class PayoutRepository {

    private final JdbcTemplate jdbc;

    // --- Bank Accounts ---

    public Optional<BankAccountDto> findBankAccountByTeacher(Long teacherId) {
        List<BankAccountDto> rows = jdbc.query("""
                SELECT id, teacher_id, bank_code, bank_name, account_number, account_holder_name, branch_name, updated_at
                FROM public.teacher_bank_accounts
                WHERE teacher_id = ?
                """, (rs, i) -> mapBank(rs), teacherId);
        return rows.isEmpty() ? Optional.empty() : Optional.of(rows.get(0));
    }

    public BankAccountDto upsertBankAccount(
            Long teacherId,
            String bankCode,
            String bankName,
            String accountNumber,
            String accountHolderName,
            String branchName
    ) {
        return jdbc.queryForObject("""
                INSERT INTO public.teacher_bank_accounts
                    (teacher_id, bank_code, bank_name, account_number, account_holder_name, branch_name, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, NOW(), NOW())
                ON CONFLICT (teacher_id)
                DO UPDATE SET bank_code = EXCLUDED.bank_code,
                              bank_name = EXCLUDED.bank_name,
                              account_number = EXCLUDED.account_number,
                              account_holder_name = EXCLUDED.account_holder_name,
                              branch_name = EXCLUDED.branch_name,
                              updated_at = NOW()
                RETURNING id, teacher_id, bank_code, bank_name, account_number, account_holder_name, branch_name, updated_at
                """, (rs, i) -> mapBank(rs),
                teacherId, bankCode, bankName, accountNumber, accountHolderName, branchName
        );
    }

    // --- Payout Requests ---

    public Long insertPayoutRequest(
            Long teacherId,
            long amountVnd,
            String bankCode,
            String bankName,
            String accountNumber,
            String accountHolderName,
            String teacherNote
    ) {
        return jdbc.queryForObject("""
                INSERT INTO public.payout_requests
                    (teacher_id, amount_vnd, bank_code, bank_name, account_number, account_holder_name, status, teacher_note, created_at)
                VALUES (?, ?, ?, ?, ?, ?, 'PENDING', ?, NOW())
                RETURNING id
                """, Long.class,
                teacherId, amountVnd, bankCode, bankName, accountNumber, accountHolderName, teacherNote
        );
    }

    public Optional<PayoutRequestDto> findPayoutById(Long payoutId) {
        List<PayoutRequestDto> rows = jdbc.query(PAYOUT_SELECT + " WHERE p.id = ?", (rs, i) -> mapPayout(rs), payoutId);
        return rows.isEmpty() ? Optional.empty() : Optional.of(rows.get(0));
    }

    public Optional<PayoutRequestDto> lockPayoutById(Long payoutId) {
        List<PayoutRequestDto> rows = jdbc.query(
                PAYOUT_SELECT + " WHERE p.id = ? FOR UPDATE OF p",
                (rs, i) -> mapPayout(rs),
                payoutId
        );
        return rows.isEmpty() ? Optional.empty() : Optional.of(rows.get(0));
    }

    public List<PayoutRequestDto> findPayoutsByTeacher(Long teacherId, int limit) {
        int safeLimit = Math.max(1, Math.min(limit, 100));
        return jdbc.query(
                PAYOUT_SELECT + " WHERE p.teacher_id = ? ORDER BY p.created_at DESC, p.id DESC LIMIT ?",
                (rs, i) -> mapPayout(rs),
                teacherId, safeLimit
        );
    }

    public List<PayoutRequestDto> findPayoutsForAdmin(String statusFilter, int limit) {
        int safeLimit = Math.max(1, Math.min(limit, 200));
        if (statusFilter != null && !statusFilter.isBlank() && !"ALL".equalsIgnoreCase(statusFilter)) {
            return jdbc.query(
                    PAYOUT_SELECT + " WHERE p.status = ? ORDER BY p.created_at DESC, p.id DESC LIMIT ?",
                    (rs, i) -> mapPayout(rs),
                    statusFilter.trim().toUpperCase(), safeLimit
            );
        }
        return jdbc.query(
                PAYOUT_SELECT + " ORDER BY CASE WHEN p.status = 'PENDING' THEN 0 ELSE 1 END, p.created_at DESC, p.id DESC LIMIT ?",
                (rs, i) -> mapPayout(rs),
                safeLimit
        );
    }

    public int updatePayoutDecision(
            Long payoutId,
            String newStatus,
            String transferRef,
            String adminNote,
            Long adminId
    ) {
        return jdbc.update("""
                UPDATE public.payout_requests
                SET status = ?,
                    transfer_ref = ?,
                    admin_note = ?,
                    reviewed_by = ?,
                    reviewed_at = NOW()
                WHERE id = ? AND status = 'PENDING'
                """, newStatus, transferRef, adminNote, adminId, payoutId);
    }

    public List<Long> findActiveAdminIds() {
        return jdbc.queryForList(
                "SELECT id FROM public.users WHERE role = 'ADMIN' AND COALESCE(is_active, TRUE) = TRUE LIMIT 20",
                Long.class
        );
    }

    private static final String PAYOUT_SELECT = """
            SELECT p.id, p.teacher_id, COALESCE(u.full_name, 'Giảng viên') AS teacher_name, u.email AS teacher_email,
                   p.amount_vnd, p.bank_code, p.bank_name, p.account_number, p.account_holder_name,
                   p.status, p.teacher_note, p.admin_note, p.transfer_ref,
                   p.reviewed_by, p.reviewed_at, p.created_at
            FROM public.payout_requests p
            LEFT JOIN public.users u ON u.id = p.teacher_id
            """;

    private static BankAccountDto mapBank(ResultSet rs) throws SQLException {
        return new BankAccountDto(
                rs.getLong("id"),
                rs.getLong("teacher_id"),
                rs.getString("bank_code"),
                rs.getString("bank_name"),
                rs.getString("account_number"),
                rs.getString("account_holder_name"),
                rs.getString("branch_name"),
                toOffset(rs.getTimestamp("updated_at"))
        );
    }

    private static PayoutRequestDto mapPayout(ResultSet rs) throws SQLException {
        return new PayoutRequestDto(
                rs.getLong("id"),
                rs.getLong("teacher_id"),
                rs.getString("teacher_name"),
                rs.getString("teacher_email"),
                rs.getLong("amount_vnd"),
                rs.getString("bank_code"),
                rs.getString("bank_name"),
                rs.getString("account_number"),
                rs.getString("account_holder_name"),
                rs.getString("status"),
                rs.getString("teacher_note"),
                rs.getString("admin_note"),
                rs.getString("transfer_ref"),
                rs.getObject("reviewed_by") != null ? rs.getLong("reviewed_by") : null,
                toOffset(rs.getTimestamp("reviewed_at")),
                toOffset(rs.getTimestamp("created_at"))
        );
    }

    private static OffsetDateTime toOffset(Timestamp ts) {
        return ts == null ? null : ts.toInstant().atOffset(ZoneOffset.UTC);
    }
}
