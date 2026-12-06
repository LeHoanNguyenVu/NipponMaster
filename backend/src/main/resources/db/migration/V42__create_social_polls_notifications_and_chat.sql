-- Phase 5: Interactive Learning Polls, Real Social Notifications & 1-1 Friend Mini-Chat

-- 1. Poll Votes (câu hỏi & lựa chọn lưu trong social_posts.metadata JSONB)
CREATE TABLE IF NOT EXISTS social_poll_votes (
    post_id     BIGINT      NOT NULL REFERENCES social_posts(id) ON DELETE CASCADE,
    user_id     BIGINT      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    option_idx  SMALLINT    NOT NULL CHECK (option_idx >= 0 AND option_idx <= 3),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (post_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_social_poll_votes_post
    ON social_poll_votes (post_id, option_idx);

-- 2. Real Social Notifications (thông báo tương tác thật cho TopBar)
CREATE TABLE IF NOT EXISTS social_notifications (
    id           BIGSERIAL   PRIMARY KEY,
    recipient_id BIGINT      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    actor_id     BIGINT      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type         VARCHAR(32) NOT NULL CHECK (
        type IN (
            'POST_REACTION',
            'POST_COMMENT',
            'COMMENT_REPLY',
            'FRIEND_REQUEST',
            'FRIEND_ACCEPTED',
            'VIDEO_LIKE',
            'VIDEO_COMMENT'
        )
    ),
    target_type  VARCHAR(24),
    target_id    BIGINT,
    preview_text VARCHAR(160),
    is_read      BOOLEAN     NOT NULL DEFAULT FALSE,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_social_notifications_recipient
    ON social_notifications (recipient_id, is_read, created_at DESC);

-- 3. 1-1 Friend Mini-Chat Messages
CREATE TABLE IF NOT EXISTS social_messages (
    id          BIGSERIAL     PRIMARY KEY,
    sender_id   BIGINT        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    receiver_id BIGINT        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    content     VARCHAR(1000) NOT NULL,
    is_read     BOOLEAN       NOT NULL DEFAULT FALSE,
    created_at  TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_social_messages_no_self CHECK (sender_id <> receiver_id)
);

CREATE INDEX IF NOT EXISTS idx_social_messages_pair
    ON social_messages (LEAST(sender_id, receiver_id), GREATEST(sender_id, receiver_id), id DESC);

CREATE INDEX IF NOT EXISTS idx_social_messages_unread
    ON social_messages (receiver_id, is_read, created_at DESC);

-- 4. Seed 1 bài Poll trắc nghiệm tiếng Nhật mẫu nếu chưa có bài POLL nào
DO $$
DECLARE
    v_author_id BIGINT;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM social_posts WHERE post_type = 'POLL' AND status = 'ACTIVE') THEN
        SELECT id INTO v_author_id
        FROM users
        ORDER BY CASE WHEN role = 'ADMIN' THEN 0 WHEN role = 'TEACHER' THEN 1 ELSE 2 END, id ASC
        LIMIT 1;

        IF v_author_id IS NOT NULL THEN
            INSERT INTO social_posts (author_id, post_type, content, jlpt_tag, topic_tag, visibility, media_urls, metadata)
            VALUES (
                v_author_id,
                'POLL',
                E'Mini-Quiz Ngữ pháp N4: Chọn trợ từ đúng điền vào chỗ trống!\n「毎日 7時 ( ___ ) 起きます。」',
                'N4',
                'QA',
                'PUBLIC',
                '[]'::jsonb,
                '{
                  "question": "「毎日 7時 ( ___ ) 起きます。」— Trợ từ nào đúng?",
                  "options": [
                    { "idx": 0, "text": "に (ni) — chỉ thời điểm cụ thể" },
                    { "idx": 1, "text": "で (de) — chỉ địa điểm hành động" },
                    { "idx": 2, "text": "を (wo) — chỉ tân ngữ trực tiếp" },
                    { "idx": 3, "text": "へ (e) — chỉ phương hướng" }
                  ],
                  "correctOptionIdx": 0
                }'::jsonb
            );
        END IF;
    END IF;
END $$;
