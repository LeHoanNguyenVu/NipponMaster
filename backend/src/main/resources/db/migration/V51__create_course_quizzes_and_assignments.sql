-- Phase 5: Course Quizzes, Assignments, Submissions & RLS (Teacher LMS)

CREATE TABLE IF NOT EXISTS public.course_quizzes (
    id                        BIGSERIAL PRIMARY KEY,
    classroom_id              BIGINT NOT NULL REFERENCES public.classrooms(id) ON DELETE CASCADE,
    course_item_id            BIGINT REFERENCES public.course_items(id) ON DELETE CASCADE,
    title                     VARCHAR(200) NOT NULL,
    description               TEXT,
    time_limit_minutes        INT NOT NULL DEFAULT 15,
    max_attempts              INT NOT NULL DEFAULT 2,
    pass_score                INT NOT NULL DEFAULT 60,
    due_at                    TIMESTAMPTZ,
    show_answers_after_submit BOOLEAN NOT NULL DEFAULT TRUE,
    created_at                TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at                TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_course_quizzes_classroom
    ON public.course_quizzes(classroom_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_course_quizzes_due
    ON public.course_quizzes(due_at)
    WHERE due_at IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.course_quiz_questions (
    id                 BIGSERIAL PRIMARY KEY,
    quiz_id            BIGINT NOT NULL REFERENCES public.course_quizzes(id) ON DELETE CASCADE,
    question_text      TEXT NOT NULL,
    options_json       JSONB NOT NULL,
    correct_option_idx INT NOT NULL,
    explanation        TEXT,
    points             INT NOT NULL DEFAULT 1,
    sort_order         INT NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_course_quiz_questions_quiz
    ON public.course_quiz_questions(quiz_id, sort_order, id);

CREATE TABLE IF NOT EXISTS public.course_quiz_attempts (
    id           BIGSERIAL PRIMARY KEY,
    quiz_id      BIGINT NOT NULL REFERENCES public.course_quizzes(id) ON DELETE CASCADE,
    student_id   BIGINT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    answers_json JSONB NOT NULL,
    score        INT NOT NULL,
    max_score    INT NOT NULL,
    percent      NUMERIC(5,2) NOT NULL,
    started_at   TIMESTAMPTZ,
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_course_quiz_attempts_quiz_student
    ON public.course_quiz_attempts(quiz_id, student_id, submitted_at DESC);

CREATE TABLE IF NOT EXISTS public.course_assignments (
    id              BIGSERIAL PRIMARY KEY,
    classroom_id    BIGINT NOT NULL REFERENCES public.classrooms(id) ON DELETE CASCADE,
    course_item_id  BIGINT REFERENCES public.course_items(id) ON DELETE CASCADE,
    title           VARCHAR(200) NOT NULL,
    instructions    TEXT,
    submission_type VARCHAR(30) NOT NULL DEFAULT 'BOTH',
    max_score       INT NOT NULL DEFAULT 100,
    due_at          TIMESTAMPTZ,
    allow_late      BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_course_assignments_classroom
    ON public.course_assignments(classroom_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_course_assignments_due
    ON public.course_assignments(due_at)
    WHERE due_at IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.course_submissions (
    id               BIGSERIAL PRIMARY KEY,
    assignment_id    BIGINT NOT NULL REFERENCES public.course_assignments(id) ON DELETE CASCADE,
    student_id       BIGINT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    text_answer      TEXT,
    file_url         VARCHAR(1000),
    file_name        VARCHAR(255),
    file_ext         VARCHAR(20),
    status           VARCHAR(20) NOT NULL DEFAULT 'SUBMITTED',
    score            INT,
    teacher_feedback TEXT,
    graded_by        BIGINT REFERENCES public.users(id) ON DELETE SET NULL,
    submitted_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    graded_at        TIMESTAMPTZ,
    CONSTRAINT uq_course_submissions_assignment_student UNIQUE (assignment_id, student_id)
);

CREATE INDEX IF NOT EXISTS idx_course_submissions_assignment
    ON public.course_submissions(assignment_id, status);

CREATE INDEX IF NOT EXISTS idx_course_submissions_student
    ON public.course_submissions(student_id);

-- Security: bật RLS ngay khi tạo bảng để giữ 0 cảnh báo Supabase Security Advisor
ALTER TABLE public.course_quizzes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.course_quiz_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.course_quiz_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.course_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.course_submissions ENABLE ROW LEVEL SECURITY;
