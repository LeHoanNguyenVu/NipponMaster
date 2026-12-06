-- Phase 6: Community Moderation Reports

CREATE TABLE IF NOT EXISTS social_reports (
    id          BIGSERIAL    PRIMARY KEY,
    reporter_id BIGINT       NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    target_type VARCHAR(24)  NOT NULL CHECK (target_type IN ('POST', 'COMMENT', 'VIDEO', 'STORY')),
    target_id   BIGINT       NOT NULL,
    reason      VARCHAR(32)  NOT NULL CHECK (reason IN ('SPAM', 'INAPPROPRIATE', 'HARASSMENT', 'MISINFORMATION', 'OTHER')),
    detail      VARCHAR(400),
    status      VARCHAR(16)  NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'RESOLVED_HIDDEN', 'DISMISSED')),
    reviewed_by BIGINT       REFERENCES users(id) ON DELETE SET NULL,
    reviewed_at TIMESTAMPTZ,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_social_reports_reporter_target
    ON social_reports (reporter_id, target_type, target_id);

CREATE INDEX IF NOT EXISTS idx_social_reports_status_created
    ON social_reports (status, created_at DESC);
