-- =============================================================================
-- Flyway Migration: V50 - Online Classroom (Google Meet-style) & Auto-Attendance
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.meeting_rooms (
    id            BIGSERIAL     PRIMARY KEY,
    room_code     VARCHAR(64)   NOT NULL UNIQUE,
    title         VARCHAR(200)  NOT NULL,
    classroom_id  BIGINT        REFERENCES public.classrooms(id) ON DELETE SET NULL,
    schedule_id   BIGINT        REFERENCES public.class_schedules(id) ON DELETE SET NULL,
    host_id       BIGINT        NOT NULL REFERENCES public.users(id),
    access_mode   VARCHAR(20)   NOT NULL DEFAULT 'CLASS_ONLY',
    passcode_hash VARCHAR(255),
    status        VARCHAR(20)   NOT NULL DEFAULT 'LIVE',
    started_at    TIMESTAMPTZ   DEFAULT NOW(),
    ended_at      TIMESTAMPTZ,
    created_at    TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_meeting_rooms_host
    ON public.meeting_rooms (host_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_meeting_rooms_classroom
    ON public.meeting_rooms (classroom_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.meeting_participants (
    id                BIGSERIAL   PRIMARY KEY,
    room_id           BIGINT      NOT NULL REFERENCES public.meeting_rooms(id) ON DELETE CASCADE,
    user_id           BIGINT      NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    role_in_room      VARCHAR(20) NOT NULL DEFAULT 'PARTICIPANT',
    joined_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    left_at           TIMESTAMPTZ,
    duration_seconds  INT         NOT NULL DEFAULT 0,
    attendance_status VARCHAR(20) NOT NULL DEFAULT 'PRESENT',
    CONSTRAINT uq_meeting_participant UNIQUE (room_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_meeting_participants_room
    ON public.meeting_participants (room_id, user_id);

CREATE TABLE IF NOT EXISTS public.meeting_chat_messages (
    id         BIGSERIAL   PRIMARY KEY,
    room_id    BIGINT      NOT NULL REFERENCES public.meeting_rooms(id) ON DELETE CASCADE,
    sender_id  BIGINT      NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    content    TEXT        NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_meeting_chat_room_created
    ON public.meeting_chat_messages (room_id, created_at ASC);

-- Bảo mật Supabase: Bật RLS ngay khi tạo bảng
ALTER TABLE public.meeting_rooms         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.meeting_participants  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.meeting_chat_messages ENABLE ROW LEVEL SECURITY;
