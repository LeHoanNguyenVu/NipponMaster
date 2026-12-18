-- V55: Teacher Bank Accounts & Payout Requests (Teacher Revenue Withdrawals)

CREATE TABLE IF NOT EXISTS public.teacher_bank_accounts (
    id                  BIGSERIAL PRIMARY KEY,
    teacher_id          BIGINT NOT NULL UNIQUE REFERENCES public.users(id) ON DELETE CASCADE,
    bank_code           VARCHAR(30) NOT NULL,
    bank_name           VARCHAR(120) NOT NULL,
    account_number      VARCHAR(50) NOT NULL,
    account_holder_name VARCHAR(150) NOT NULL,
    branch_name         VARCHAR(150),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.payout_requests (
    id                  BIGSERIAL PRIMARY KEY,
    teacher_id          BIGINT NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
    amount_vnd          BIGINT NOT NULL CHECK (amount_vnd > 0),
    bank_code           VARCHAR(30) NOT NULL,
    bank_name           VARCHAR(120) NOT NULL,
    account_number      VARCHAR(50) NOT NULL,
    account_holder_name VARCHAR(150) NOT NULL,
    status              VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
    teacher_note        VARCHAR(300),
    admin_note          VARCHAR(300),
    transfer_ref        VARCHAR(100),
    reviewed_by         BIGINT REFERENCES public.users(id) ON DELETE SET NULL,
    reviewed_at         TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payout_requests_teacher_created
    ON public.payout_requests(teacher_id, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_payout_requests_status_created
    ON public.payout_requests(status, created_at ASC, id ASC);

-- Supabase RLS: khóa toàn bộ truy cập PostgREST công khai
ALTER TABLE public.teacher_bank_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payout_requests ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        REVOKE ALL ON TABLE public.teacher_bank_accounts, public.payout_requests FROM anon, authenticated;
    END IF;
END $$;
