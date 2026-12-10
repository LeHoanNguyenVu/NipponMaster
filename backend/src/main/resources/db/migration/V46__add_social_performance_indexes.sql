-- Phase 6.1: Performance Indexes cho High-Traffic Social Dashboard (1,000+ CCU)

CREATE INDEX IF NOT EXISTS idx_social_friendships_status_req_addr
    ON social_friendships (status, requester_id, addressee_id);

CREATE INDEX IF NOT EXISTS idx_social_friendships_status_addr_req
    ON social_friendships (status, addressee_id, requester_id);

CREATE INDEX IF NOT EXISTS idx_social_posts_active_feed
    ON social_posts (is_pinned DESC, id DESC)
    WHERE status = 'ACTIVE';

CREATE INDEX IF NOT EXISTS idx_social_posts_active_jlpt
    ON social_posts (jlpt_tag, id DESC)
    WHERE status = 'ACTIVE';

CREATE INDEX IF NOT EXISTS idx_social_short_videos_active_id
    ON social_short_videos (id DESC)
    WHERE status = 'ACTIVE';

CREATE INDEX IF NOT EXISTS idx_social_messages_sender_id_desc
    ON social_messages (sender_id, id DESC);

CREATE INDEX IF NOT EXISTS idx_social_messages_receiver_id_desc
    ON social_messages (receiver_id, id DESC);
