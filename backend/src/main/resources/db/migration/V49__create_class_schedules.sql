-- =============================================================================
-- Flyway Migration: V49 - Class Schedules & Calendar Events (Teacher LMS)
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.class_schedules (
    id                  BIGSERIAL     PRIMARY KEY,
    classroom_id        BIGINT        NOT NULL REFERENCES public.classrooms(id) ON DELETE CASCADE,
    teacher_id          BIGINT        NOT NULL REFERENCES public.users(id),
    title               VARCHAR(200)  NOT NULL,
    description         TEXT,
    start_time          TIMESTAMPTZ   NOT NULL,
    end_time            TIMESTAMPTZ   NOT NULL,
    meeting_room_code   VARCHAR(80),
    meeting_url         VARCHAR(1000),
    location            VARCHAR(150),
    recurrence_group_id VARCHAR(64),
    status              VARCHAR(20)   NOT NULL DEFAULT 'SCHEDULED',
    created_at          TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_class_schedule_time CHECK (end_time > start_time)
);

CREATE INDEX IF NOT EXISTS idx_class_schedules_classroom_time
    ON public.class_schedules (classroom_id, start_time);

CREATE INDEX IF NOT EXISTS idx_class_schedules_teacher_time
    ON public.class_schedules (teacher_id, start_time);

CREATE INDEX IF NOT EXISTS idx_class_schedules_recurrence
    ON public.class_schedules (recurrence_group_id)
    WHERE recurrence_group_id IS NOT NULL;

-- Bảo mật Supabase: Bật RLS ngay khi tạo bảng
ALTER TABLE public.class_schedules ENABLE ROW LEVEL SECURITY;
