-- Phase 5.1: Hỗ trợ gửi Ảnh & Video trong Mini-Chat 1-1

ALTER TABLE social_messages
    ADD COLUMN IF NOT EXISTS media_type VARCHAR(16),
    ADD COLUMN IF NOT EXISTS media_url  TEXT;

ALTER TABLE social_messages
    ALTER COLUMN content SET DEFAULT '';

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_social_messages_media_type'
    ) THEN
        ALTER TABLE social_messages
            ADD CONSTRAINT chk_social_messages_media_type
            CHECK (media_type IS NULL OR media_type IN ('IMAGE', 'VIDEO'));
    END IF;
END $$;
