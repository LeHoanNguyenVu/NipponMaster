-- V54: Wallet Double-Entry Ledger, VNPay Sandbox Payment Orders & Commission Settings

CREATE TABLE IF NOT EXISTS public.wallets (
    id                  BIGSERIAL PRIMARY KEY,
    owner_type          VARCHAR(20) NOT NULL CHECK (owner_type IN ('USER', 'PLATFORM')),
    user_id             BIGINT UNIQUE REFERENCES public.users(id) ON DELETE CASCADE,
    balance_vnd         BIGINT NOT NULL DEFAULT 0 CHECK (balance_vnd >= 0),
    locked_balance_vnd  BIGINT NOT NULL DEFAULT 0 CHECK (locked_balance_vnd >= 0),
    total_deposited_vnd BIGINT NOT NULL DEFAULT 0 CHECK (total_deposited_vnd >= 0),
    total_earned_vnd    BIGINT NOT NULL DEFAULT 0 CHECK (total_earned_vnd >= 0),
    total_spent_vnd     BIGINT NOT NULL DEFAULT 0 CHECK (total_spent_vnd >= 0),
    total_withdrawn_vnd BIGINT NOT NULL DEFAULT 0 CHECK (total_withdrawn_vnd >= 0),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_wallets_owner_user CHECK (
        (owner_type = 'PLATFORM' AND user_id IS NULL)
        OR (owner_type = 'USER' AND user_id IS NOT NULL)
    )
);

-- Đảm bảo chỉ có duy nhất 1 ví Kho bạc Hệ thống (PLATFORM)
CREATE UNIQUE INDEX IF NOT EXISTS uq_wallets_platform
    ON public.wallets(owner_type)
    WHERE owner_type = 'PLATFORM';

INSERT INTO public.wallets (owner_type, user_id)
VALUES ('PLATFORM', NULL)
ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS public.payment_orders (
    id                     BIGSERIAL PRIMARY KEY,
    txn_ref                VARCHAR(64) NOT NULL UNIQUE,
    user_id                BIGINT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    order_type             VARCHAR(30) NOT NULL CHECK (order_type IN ('WALLET_TOPUP', 'COURSE_DIRECT', 'SUBSCRIPTION_DIRECT')),
    target_id              BIGINT,
    amount_vnd             BIGINT NOT NULL CHECK (amount_vnd > 0),
    gateway                VARCHAR(30) NOT NULL DEFAULT 'VNPAY_SANDBOX' CHECK (gateway IN ('VNPAY_SANDBOX', 'DEV_SIMULATOR')),
    status                 VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'PAID', 'FAILED', 'EXPIRED', 'CANCELLED')),
    metadata_json          TEXT,
    gateway_transaction_no VARCHAR(100),
    bank_code              VARCHAR(30),
    response_code          VARCHAR(20),
    raw_callback_json      TEXT,
    paid_at                TIMESTAMPTZ,
    expires_at             TIMESTAMPTZ NOT NULL,
    created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payment_orders_user_created
    ON public.payment_orders(user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_payment_orders_status_expires
    ON public.payment_orders(status, expires_at);

CREATE TABLE IF NOT EXISTS public.wallet_transactions (
    id              BIGSERIAL PRIMARY KEY,
    wallet_id       BIGINT NOT NULL REFERENCES public.wallets(id) ON DELETE RESTRICT,
    tx_type         VARCHAR(30) NOT NULL CHECK (tx_type IN (
                        'TOP_UP',
                        'COURSE_PURCHASE',
                        'SUBSCRIPTION_PURCHASE',
                        'TEACHER_EARNING',
                        'PLATFORM_COMMISSION',
                        'SUBSCRIPTION_REVENUE',
                        'PAYOUT_LOCK',
                        'PAYOUT_COMPLETED',
                        'PAYOUT_REFUND',
                        'ADMIN_ADJUSTMENT'
                    )),
    direction       VARCHAR(10) NOT NULL CHECK (direction IN ('CREDIT', 'DEBIT', 'SETTLE')),
    amount_vnd      BIGINT NOT NULL CHECK (amount_vnd > 0),
    balance_after_vnd BIGINT NOT NULL CHECK (balance_after_vnd >= 0),
    reference_type  VARCHAR(30),
    reference_id    BIGINT,
    idempotency_key VARCHAR(120) UNIQUE,
    description     VARCHAR(300) NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_wallet_transactions_wallet_created
    ON public.wallet_transactions(wallet_id, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_wallet_transactions_type_created
    ON public.wallet_transactions(tx_type, created_at DESC);

CREATE TABLE IF NOT EXISTS public.payment_settings (
    setting_key   VARCHAR(64) PRIMARY KEY,
    setting_value VARCHAR(255) NOT NULL,
    updated_by    BIGINT REFERENCES public.users(id) ON DELETE SET NULL,
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.payment_settings (setting_key, setting_value) VALUES
    ('platform_commission_rate', '15.00'),
    ('min_topup_vnd', '10000'),
    ('max_topup_vnd', '50000000'),
    ('min_payout_vnd', '50000')
ON CONFLICT (setting_key) DO NOTHING;

-- Supabase RLS: khóa toàn bộ truy cập PostgREST công khai, chỉ Backend service role truy cập
ALTER TABLE public.wallets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_settings ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        REVOKE ALL ON TABLE public.wallets, public.payment_orders, public.wallet_transactions, public.payment_settings FROM anon, authenticated;
    END IF;
END $$;
