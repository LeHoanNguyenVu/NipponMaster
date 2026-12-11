-- V53: Course Tuition Pricing & 15% Platform Revenue Split (Teacher LMS)

ALTER TABLE public.classrooms
    ADD COLUMN IF NOT EXISTS price_vnd BIGINT NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS public.course_payments (
    id                BIGSERIAL PRIMARY KEY,
    classroom_id      BIGINT NOT NULL REFERENCES public.classrooms(id) ON DELETE CASCADE,
    teacher_id        BIGINT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    student_id        BIGINT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    amount_vnd        BIGINT NOT NULL CHECK (amount_vnd >= 0),
    platform_fee_rate NUMERIC(5,2) NOT NULL DEFAULT 15.00,
    platform_fee_vnd  BIGINT NOT NULL CHECK (platform_fee_vnd >= 0),
    teacher_net_vnd   BIGINT NOT NULL CHECK (teacher_net_vnd >= 0),
    payment_method    VARCHAR(30) NOT NULL DEFAULT 'MOCK',
    status            VARCHAR(20) NOT NULL DEFAULT 'PAID',
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_course_payments_classroom_student UNIQUE (classroom_id, student_id)
);

CREATE INDEX IF NOT EXISTS idx_course_payments_teacher
    ON public.course_payments(teacher_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_course_payments_classroom
    ON public.course_payments(classroom_id);

CREATE INDEX IF NOT EXISTS idx_course_payments_student
    ON public.course_payments(student_id);

ALTER TABLE public.course_payments ENABLE ROW LEVEL SECURITY;
