-- ============================================================
-- V40: Social Learning Dashboard — Short Videos / Reels (Phase 3)
-- ============================================================

CREATE TABLE IF NOT EXISTS social_short_videos (
    id              BIGSERIAL PRIMARY KEY,
    author_id       BIGINT        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title           VARCHAR(160)  NOT NULL,
    description     VARCHAR(500),
    video_url       TEXT          NOT NULL,
    thumbnail_url   TEXT,
    duration_sec    INT           NOT NULL DEFAULT 0,
    jlpt_tag        VARCHAR(12),
    category        VARCHAR(32)   NOT NULL DEFAULT 'KAIWA',
    subtitles       JSONB         NOT NULL DEFAULT '[]'::jsonb,
    view_count      BIGINT        NOT NULL DEFAULT 0,
    like_count      INT           NOT NULL DEFAULT 0,
    comment_count   INT           NOT NULL DEFAULT 0,
    status          VARCHAR(16)   NOT NULL DEFAULT 'ACTIVE',
    created_at      TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_social_video_status CHECK (status IN ('ACTIVE', 'HIDDEN', 'DELETED')),
    CONSTRAINT chk_social_video_duration CHECK (duration_sec >= 0 AND duration_sec <= 60)
);

CREATE INDEX IF NOT EXISTS idx_social_videos_feed
    ON social_short_videos (status, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_social_videos_jlpt
    ON social_short_videos (jlpt_tag, created_at DESC)
    WHERE jlpt_tag IS NOT NULL;

CREATE TABLE IF NOT EXISTS social_video_likes (
    video_id        BIGINT       NOT NULL REFERENCES social_short_videos(id) ON DELETE CASCADE,
    user_id         BIGINT       NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    PRIMARY KEY (video_id, user_id)
);

CREATE TABLE IF NOT EXISTS social_video_comments (
    id              BIGSERIAL PRIMARY KEY,
    video_id        BIGINT       NOT NULL REFERENCES social_short_videos(id) ON DELETE CASCADE,
    author_id       BIGINT       NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    content         TEXT         NOT NULL,
    status          VARCHAR(16)  NOT NULL DEFAULT 'ACTIVE',
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_social_video_comment_status CHECK (status IN ('ACTIVE', 'DELETED'))
);

CREATE INDEX IF NOT EXISTS idx_social_video_comments_video
    ON social_video_comments (video_id, status, created_at ASC, id ASC);

-- Seed 5 short videos tiếng Nhật (Wikimedia Commons bản quyền mở) phân bổ trên nhiều user hiện có
DO $$
DECLARE
    u_ids BIGINT[];
    u_cnt INT;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM social_short_videos LIMIT 1) THEN
        SELECT ARRAY(SELECT id FROM users ORDER BY id ASC LIMIT 5) INTO u_ids;
        u_cnt := COALESCE(array_length(u_ids, 1), 0);

        IF u_cnt > 0 THEN
            INSERT INTO social_short_videos
                (author_id, title, description, video_url, thumbnail_url, duration_sec, jlpt_tag, category, subtitles, view_count, created_at)
            VALUES
            (
                u_ids[1],
                'Chùa Byodoin ở Uji · Từ vựng đền chùa ⛩️',
                'Ngắm chùa Byodoin tại Kyoto và học từ vựng cơ bản khi đi tham quan đền chùa Nhật Bản.',
                'https://upload.wikimedia.org/wikipedia/commons/a/ac/Japan%2C_Uji_-_Byodoin_2014.webm',
                'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ac/Japan%2C_Uji_-_Byodoin_2014.webm/500px-Japan%2C_Uji_-_Byodoin_2014.webm.jpg',
                28,
                'N4',
                'CULTURE',
                '[{"startSec":0,"endSec":28,"textJa":"ここは京都の宇治にある平等院です。十円玉の建物ですよ。","textVi":"Đây là chùa Byodoin ở Uji, Kyoto — ngôi chùa in trên đồng 10 yên đấy!"}]'::jsonb,
                124,
                NOW() - INTERVAL '5 hours'
            ),
            (
                u_ids[1 + (1 % u_cnt)],
                'Shinkansen ga Tokyo · Nghe thông báo nhà ga 🚅',
                'Mẫu câu thông báo quen thuộc trên tàu cao tốc Shinkansen tuyến Tokaido.',
                'https://upload.wikimedia.org/wikipedia/commons/5/59/Shinkansen_N700_Series_Bullet_Train_Tokyo_Station_by_Don_Ramey_Logan.webm',
                'https://thumb.wikimedia.org/wikipedia/commons/thumb/5/59/Shinkansen_N700_Series_Bullet_Train_Tokyo_Station_by_Don_Ramey_Logan.webm/500px-Shinkansen_N700_Series_Bullet_Train_Tokyo_Station_by_Don_Ramey_Logan.webm.jpg',
                24,
                'N3',
                'KAIWA',
                '[{"startSec":0,"endSec":24,"textJa":"まもなく東京駅を出発します。次は品川に停まります。","textVi":"Tàu sắp rời ga Tokyo. Điểm dừng tiếp theo là ga Shinagawa."}]'::jsonb,
                215,
                NOW() - INTERVAL '4 hours'
            ),
            (
                u_ids[1 + (2 % u_cnt)],
                'Lễ hội Obon · Phân biệt 祭り & 盆踊り 🏮',
                'Tìm hiểu nhanh lễ hội Obon mùa hè và cách dùng từ liên quan trong JLPT N2–N1.',
                'https://upload.wikimedia.org/wikipedia/commons/6/6e/Obon_in_Japan_%28977174%29.webm',
                'https://thumb.wikimedia.org/wikipedia/commons/thumb/6/6e/Obon_in_Japan_%28977174%29.webm/500px-Obon_in_Japan_%28977174%29.webm.jpg',
                31,
                'N1',
                'CULTURE',
                '[{"startSec":0,"endSec":31,"textJa":"お盆は夏にご先祖様を迎える日本の大切な伝統行事です。","textVi":"Obon là dịp lễ truyền thống mùa hè đón tổ tiên về thăm gia đình ở Nhật."}]'::jsonb,
                310,
                NOW() - INTERVAL '3 hours'
            ),
            (
                u_ids[1 + (3 % u_cnt)],
                'Ven sông quê Nhật · 5 tính từ thiên nhiên 🌿',
                'Luyện nói với きれい (đẹp/trong), 静か (yên tĩnh), 涼しい (mát mẻ).',
                'https://upload.wikimedia.org/wikipedia/commons/e/e2/Walking_along_a_rural_riverside_path_in_Japan_June2025.webm',
                'https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e2/Walking_along_a_rural_riverside_path_in_Japan_June2025.webm/500px-Walking_along_a_rural_riverside_path_in_Japan_June2025.webm.jpg',
                35,
                'N5',
                'PRONUNCIATION',
                '[{"startSec":0,"endSec":35,"textJa":"川の水がとてもきれいで、静かな道ですね。","textVi":"Nước sông rất trong xanh và con đường thật yên tĩnh nhỉ."}]'::jsonb,
                94,
                NOW() - INTERVAL '2 hours'
            ),
            (
                u_ids[1 + (4 % u_cnt)],
                'Tuyết đầu mùa Phú Sĩ · Từ vựng 初冠雪 🗻',
                'Cách đọc và ý nghĩa của cụm từ báo chí hay gặp mùa thu đông: 初冠雪 (はつかんせつ).',
                'https://upload.wikimedia.org/wikipedia/commons/e/e6/First_Seasonal_Snowfall_on_Mount_Fuji_%28CIRA_2025-10-23_-_labels%29.webm',
                'https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e6/First_Seasonal_Snowfall_on_Mount_Fuji_%28CIRA_2025-10-23_-_labels%29.webm/500px-First_Seasonal_Snowfall_on_Mount_Fuji_%28CIRA_2025-10-23_-_labels%29.webm.jpg',
                18,
                'N2',
                'KANJI_TIP',
                '[{"startSec":0,"endSec":18,"textJa":"富士山の初冠雪が観測されました。もうすぐ冬ですね。","textVi":"Tuyết phủ đầu mùa trên đỉnh Phú Sĩ đã được ghi nhận. Sắp vào đông rồi!"}]'::jsonb,
                182,
                NOW() - INTERVAL '1 hour'
            );
        END IF;
    END IF;
END $$;
