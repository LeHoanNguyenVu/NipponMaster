-- Mở rộng bộ cảm xúc bài viết chuẩn 6 icon (LIKE, LOVE, HAHA, SAD, WOW, ANGRY)
UPDATE social_post_reactions SET reaction_type = 'LIKE' WHERE reaction_type = 'HELPFUL';
UPDATE social_post_reactions SET reaction_type = 'LOVE' WHERE reaction_type = 'FIRE';

ALTER TABLE social_post_reactions
    DROP CONSTRAINT IF EXISTS chk_social_reaction_type;

ALTER TABLE social_post_reactions
    ADD CONSTRAINT chk_social_reaction_type
    CHECK (reaction_type IN ('LIKE', 'LOVE', 'HAHA', 'SAD', 'WOW', 'ANGRY'));
