-- ============================================================
-- V41: Social Phase 4 — Friendships, User Profiles, Study Groups & 24h Stories
-- ============================================================

CREATE TABLE IF NOT EXISTS social_friendships (
    id              BIGSERIAL PRIMARY KEY,
    requester_id    BIGINT       NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    addressee_id    BIGINT       NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status          VARCHAR(16)  NOT NULL,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_social_friend_not_self CHECK (requester_id <> addressee_id),
    CONSTRAINT chk_social_friend_status CHECK (status IN ('PENDING', 'ACCEPTED', 'BLOCKED'))
);

-- Đảm bảo không bao giờ tồn tại 2 bản ghi trùng cặp (A,B) và (B,A)
CREATE UNIQUE INDEX IF NOT EXISTS uq_social_friendships_pair
    ON social_friendships (LEAST(requester_id, addressee_id), GREATEST(requester_id, addressee_id));

CREATE INDEX IF NOT EXISTS idx_social_friendships_requester ON social_friendships (requester_id, status);
CREATE INDEX IF NOT EXISTS idx_social_friendships_addressee ON social_friendships (addressee_id, status);

CREATE TABLE IF NOT EXISTS social_user_profiles (
    user_id         BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    cover_url       TEXT,
    bio             VARCHAR(280),
    study_goal      VARCHAR(160),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS social_groups (
    id              BIGSERIAL PRIMARY KEY,
    name            VARCHAR(120) NOT NULL,
    description     VARCHAR(400),
    jlpt_tag        VARCHAR(12)  NOT NULL DEFAULT 'ALL',
    creator_id      BIGINT       NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    member_count    INT          NOT NULL DEFAULT 1,
    status          VARCHAR(16)  NOT NULL DEFAULT 'ACTIVE',
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_social_group_status CHECK (status IN ('ACTIVE', 'DELETED'))
);

CREATE TABLE IF NOT EXISTS social_group_members (
    group_id        BIGINT       NOT NULL REFERENCES social_groups(id) ON DELETE CASCADE,
    user_id         BIGINT       NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role            VARCHAR(16)  NOT NULL DEFAULT 'MEMBER',
    joined_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    PRIMARY KEY (group_id, user_id),
    CONSTRAINT chk_social_group_member_role CHECK (role IN ('OWNER', 'MEMBER'))
);

CREATE TABLE IF NOT EXISTS social_stories (
    id              BIGSERIAL PRIMARY KEY,
    author_id       BIGINT       NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    story_type      VARCHAR(24)  NOT NULL DEFAULT 'STREAK_CHECKIN',
    caption         VARCHAR(280),
    image_url       TEXT,
    bg_theme        VARCHAR(24)  NOT NULL DEFAULT 'WASHI_CRIMSON',
    metadata        JSONB        NOT NULL DEFAULT '{}'::jsonb,
    view_count      INT          NOT NULL DEFAULT 0,
    expires_at      TIMESTAMPTZ  NOT NULL,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_social_story_type CHECK (story_type IN ('STREAK_CHECKIN', 'PHOTO', 'QUOTE', 'MILESTONE'))
);

CREATE INDEX IF NOT EXISTS idx_social_stories_active
    ON social_stories (expires_at DESC, created_at DESC);

CREATE TABLE IF NOT EXISTS social_story_views (
    story_id        BIGINT       NOT NULL REFERENCES social_stories(id) ON DELETE CASCADE,
    viewer_id       BIGINT       NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    viewed_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    PRIMARY KEY (story_id, viewer_id)
);

-- Seed 4 nhóm học tiếng Nhật mặc định nếu bảng social_groups đang trống
DO $$
DECLARE
    owner_id BIGINT;
    g1 BIGINT; g2 BIGINT; g3 BIGINT; g4 BIGINT;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM social_groups LIMIT 1) THEN
        SELECT id INTO owner_id FROM users ORDER BY (CASE WHEN role = 'ADMIN' THEN 0 ELSE 1 END), id ASC LIMIT 1;
        IF owner_id IS NOT NULL THEN
            INSERT INTO social_groups (name, description, jlpt_tag, creator_id, member_count)
            VALUES ('Chinh phục JLPT N3 trong 6 tháng', 'Thảo luận đọc hiểu, chia sẻ bài tập ngữ pháp và lịch ôn mỗi tuần.', 'N3', owner_id, 1)
            RETURNING id INTO g1;

            INSERT INTO social_groups (name, description, jlpt_tag, creator_id, member_count)
            VALUES ('Luyện Kaiwa & Phát âm Pitch Accent', 'Lập cặp nói chuyện tiếng Nhật, sửa phát âm và chia sẻ thước phim shadowing.', 'ALL', owner_id, 1)
            RETURNING id INTO g2;

            INSERT INTO social_groups (name, description, jlpt_tag, creator_id, member_count)
            VALUES ('Hội Cày 214 Bộ Thủ Kanji N5–N4', 'Chia sẻ câu chuyện nhớ Kanji vui, kiểm tra chéo từ vựng hằng ngày.', 'N5', owner_id, 1)
            RETURNING id INTO g3;

            INSERT INTO social_groups (name, description, jlpt_tag, creator_id, member_count)
            VALUES ('Đọc báo NHK mỗi sáng 10 phút', 'Cùng đọc và phân tích câu khó trong tin thời sự Nhật Bản.', 'N2', owner_id, 1)
            RETURNING id INTO g4;

            INSERT INTO social_group_members (group_id, user_id, role)
            VALUES (g1, owner_id, 'OWNER'), (g2, owner_id, 'OWNER'), (g3, owner_id, 'OWNER'), (g4, owner_id, 'OWNER')
            ON CONFLICT DO NOTHING;
        END IF;
    END IF;
END $$;
