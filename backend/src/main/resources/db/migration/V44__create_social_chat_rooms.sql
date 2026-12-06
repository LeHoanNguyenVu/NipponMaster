-- Phase 5.2: Multi-User Group Chat Rooms

CREATE TABLE IF NOT EXISTS social_chat_rooms (
    id         BIGSERIAL    PRIMARY KEY,
    name       VARCHAR(100) NOT NULL,
    creator_id BIGINT       NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS social_chat_room_members (
    room_id              BIGINT      NOT NULL REFERENCES social_chat_rooms(id) ON DELETE CASCADE,
    user_id              BIGINT      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role                 VARCHAR(16) NOT NULL DEFAULT 'MEMBER' CHECK (role IN ('OWNER', 'MEMBER')),
    last_read_message_id BIGINT      NOT NULL DEFAULT 0,
    joined_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (room_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_social_chat_room_members_user
    ON social_chat_room_members (user_id, room_id);

CREATE TABLE IF NOT EXISTS social_chat_room_messages (
    id         BIGSERIAL     PRIMARY KEY,
    room_id    BIGINT        NOT NULL REFERENCES social_chat_rooms(id) ON DELETE CASCADE,
    sender_id  BIGINT        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    content    VARCHAR(1000) NOT NULL DEFAULT '',
    media_type VARCHAR(16)   CHECK (media_type IS NULL OR media_type IN ('IMAGE', 'VIDEO')),
    media_url  TEXT,
    created_at TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_social_chat_room_messages_room
    ON social_chat_room_messages (room_id, id DESC);
