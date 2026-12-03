-- ============================================================
-- V38: Social Learning Dashboard — Core Posts, Reactions, Comments & Bookmarks
-- ============================================================

CREATE TABLE IF NOT EXISTS social_posts (
    id              BIGSERIAL PRIMARY KEY,
    author_id       BIGINT       NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    post_type       VARCHAR(24)  NOT NULL DEFAULT 'TEXT',
    content         TEXT         NOT NULL,
    jlpt_tag        VARCHAR(12),
    topic_tag       VARCHAR(32),
    visibility      VARCHAR(16)  NOT NULL DEFAULT 'PUBLIC',
    media_urls      JSONB        NOT NULL DEFAULT '[]'::jsonb,
    metadata        JSONB        NOT NULL DEFAULT '{}'::jsonb,
    reaction_count  INT          NOT NULL DEFAULT 0,
    comment_count   INT          NOT NULL DEFAULT 0,
    is_pinned       BOOLEAN      NOT NULL DEFAULT FALSE,
    status          VARCHAR(16)  NOT NULL DEFAULT 'ACTIVE',
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_social_posts_visibility CHECK (visibility IN ('PUBLIC', 'FRIENDS')),
    CONSTRAINT chk_social_posts_status CHECK (status IN ('ACTIVE', 'HIDDEN', 'DELETED'))
);

CREATE INDEX IF NOT EXISTS idx_social_posts_feed
    ON social_posts (status, is_pinned DESC, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_social_posts_author
    ON social_posts (author_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_social_posts_jlpt
    ON social_posts (jlpt_tag, created_at DESC)
    WHERE jlpt_tag IS NOT NULL;

CREATE TABLE IF NOT EXISTS social_post_reactions (
    post_id         BIGINT       NOT NULL REFERENCES social_posts(id) ON DELETE CASCADE,
    user_id         BIGINT       NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    reaction_type   VARCHAR(16)  NOT NULL,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    PRIMARY KEY (post_id, user_id),
    CONSTRAINT chk_social_reaction_type CHECK (reaction_type IN ('LIKE', 'HELPFUL', 'FIRE'))
);

CREATE TABLE IF NOT EXISTS social_post_comments (
    id              BIGSERIAL PRIMARY KEY,
    post_id         BIGINT       NOT NULL REFERENCES social_posts(id) ON DELETE CASCADE,
    author_id       BIGINT       NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    parent_id       BIGINT       REFERENCES social_post_comments(id) ON DELETE CASCADE,
    content         TEXT         NOT NULL,
    status          VARCHAR(16)  NOT NULL DEFAULT 'ACTIVE',
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_social_comment_status CHECK (status IN ('ACTIVE', 'DELETED'))
);

CREATE INDEX IF NOT EXISTS idx_social_comments_post
    ON social_post_comments (post_id, status, created_at ASC, id ASC);

CREATE TABLE IF NOT EXISTS social_saved_posts (
    user_id         BIGINT       NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    post_id         BIGINT       NOT NULL REFERENCES social_posts(id) ON DELETE CASCADE,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, post_id)
);

-- Seed 6 bài viết cộng đồng mẫu tiếng Nhật (chỉ chạy khi bảng social_posts đang trống)
DO $$
DECLARE
    seed_author_id BIGINT;
    alt_author_id  BIGINT;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM social_posts LIMIT 1) THEN
        SELECT id INTO seed_author_id FROM users ORDER BY (CASE WHEN role = 'ADMIN' THEN 0 ELSE 1 END), id ASC LIMIT 1;
        SELECT id INTO alt_author_id FROM users WHERE id <> seed_author_id ORDER BY id ASC LIMIT 1;
        IF alt_author_id IS NULL THEN
            alt_author_id := seed_author_id;
        END IF;

        IF seed_author_id IS NOT NULL THEN
            INSERT INTO social_posts (author_id, post_type, content, jlpt_tag, topic_tag, visibility, is_pinned, created_at)
            VALUES
            (
                seed_author_id,
                'TEXT',
                E'Chào mừng bạn đến với Bảng tin Cộng đồng NipponMaster! 🎌\nTại đây bạn có thể chia sẻ nhật ký tiếng Nhật, hỏi đáp ngữ pháp — Kanji, khoe chuỗi Streak mỗi ngày và kết bạn học cùng cấp độ JLPT.\n\n皆さん、一緒に日本語の勉強を頑張りましょう！',
                NULL,
                'CULTURE',
                'PUBLIC',
                TRUE,
                NOW() - INTERVAL '6 hours'
            ),
            (
                alt_author_id,
                'QUESTION',
                E'Mọi người ơi cho mình hỏi cách phân biệt 「は」 và 「が」 trong câu này với ạ:\n「私は学生です。」 vs 「私が学生です。」\nKhi nào thì dùng が để nhấn mạnh chủ ngữ vậy mọi người?',
                'N5',
                'QA',
                'PUBLIC',
                FALSE,
                NOW() - INTERVAL '5 hours'
            ),
            (
                seed_author_id,
                'TEXT',
                E'Mẹo nhớ nhanh 3 chữ Kanji hay nhầm ở N4/N3:\n• 待つ (まつ - chờ đợi): có bộ 彳 (bước đi) + 寺 (chùa) → đứng trước chùa chờ ai đó.\n• 持つ (もつ - cầm nắm): có bộ 扌 (bàn tay) + 寺 → dùng tay cầm đồ.\n• 時 (とき - thời gian): có bộ 日 (mặt trời) + 寺 → nhìn mặt trời xem giờ.\n\nThấy hữu ích nhớ bấm 💡 Lưu lại ôn nhé!',
                'N4',
                'TIP',
                'PUBLIC',
                FALSE,
                NOW() - INTERVAL '4 hours'
            ),
            (
                alt_author_id,
                'TEXT',
                E'Nhật ký tiếng Nhật ngày thứ 7 🔥\n今日は新しい新聞の記事を一つ読みました。知らない漢字がまだ多いですが、毎日少しずつ続けていればきっと上手になると思います。\nHôm nay mình đọc xong 1 bài báo N3 ở phòng Luyện Đọc, bật giọng đọc nghe theo thấy thấm hơn hẳn!',
                'N3',
                'STUDY_LOG',
                'PUBLIC',
                FALSE,
                NOW() - INTERVAL '3 hours'
            ),
            (
                seed_author_id,
                'TEXT',
                E'Kinh nghiệm luyện Đọc hiểu N2 không bị thiếu giờ:\n1. Đọc câu hỏi trước rồi mới quét đoạn văn.\n2. Gạch chân các từ nối mang ý chuyển ngoặt như しかし、ところが、むしろ vì đáp án thường nằm ngay phía sau.\n3. Mỗi sáng đọc 1 bài báo ngắn 5 phút để giữ phản xạ đọc Kanji.',
                'N2',
                'TIP',
                'PUBLIC',
                FALSE,
                NOW() - INTERVAL '2 hours'
            ),
            (
                alt_author_id,
                'QUESTION',
                E'Mẫu ngữ pháp 「〜わけにはいかない」 và 「〜わけではない」 trong N3/N2 có bạn nào hay nhầm giống mình không?\nVí dụ: 「明日は大切な試験があるので、休むわけにはいかない。」 — dịch là "không thể nghỉ được" đúng không ạ?',
                'N3',
                'QA',
                'PUBLIC',
                FALSE,
                NOW() - INTERVAL '1 hour'
            );
        END IF;
    END IF;
END $$;
