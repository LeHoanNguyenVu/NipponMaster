-- V56: Allow SEPAY_VIETQR gateway on payment_orders for real-time VietQR automatic top-ups

ALTER TABLE public.payment_orders
    DROP CONSTRAINT IF EXISTS payment_orders_gateway_check;

ALTER TABLE public.payment_orders
    ADD CONSTRAINT payment_orders_gateway_check
    CHECK (gateway IN ('VNPAY_SANDBOX', 'DEV_SIMULATOR', 'SEPAY_VIETQR'));
