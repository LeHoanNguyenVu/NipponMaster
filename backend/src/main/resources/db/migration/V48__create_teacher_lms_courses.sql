-- =============================================================================
-- Flyway Migration: V48 - Teacher LMS Courses, Sections, Materials & Completions
-- =============================================================================

-- 1. Mở rộng bảng classrooms (kế thừa dữ liệu lớp học sẵn có)
ALTER TABLE public.classrooms
    ADD COLUMN IF NOT EXISTS course_code      VARCHAR(40),
    ADD COLUMN IF NOT EXISTS semester         VARCHAR(40),
    ADD COLUMN IF NOT EXISTS cover_theme      VARCHAR(40)  NOT NULL DEFAULT 'emerald',
    ADD COLUMN IF NOT EXISTS enrollment_mode  VARCHAR(20)  NOT NULL DEFAULT 'PUBLIC',
    ADD COLUMN IF NOT EXISTS status           VARCHAR(20)  NOT NULL DEFAULT 'PUBLISHED',
    ADD COLUMN IF NOT EXISTS default_meet_url VARCHAR(500);

-- Backfill course_code cho các lớp cũ nếu chưa có
UPDATE public.classrooms
SET course_code = COALESCE(course_code, join_code)
WHERE course_code IS NULL;

-- 2. Mở rộng bảng classroom_students (gắn sao ★ Starred & trạng thái tham gia)
ALTER TABLE public.classroom_students
    ADD COLUMN IF NOT EXISTS is_starred BOOLEAN     NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS status     VARCHAR(20) NOT NULL DEFAULT 'ACTIVE';

CREATE INDEX IF NOT EXISTS idx_classroom_students_student_status
    ON public.classroom_students (student_id, status);

-- 3. Bảng course_sections (Chương / Tuần học bên trong khóa học)
CREATE TABLE IF NOT EXISTS public.course_sections (
    id           BIGSERIAL    PRIMARY KEY,
    classroom_id BIGINT       NOT NULL REFERENCES public.classrooms(id) ON DELETE CASCADE,
    title        VARCHAR(200) NOT NULL,
    summary      TEXT,
    sort_order   INT          NOT NULL DEFAULT 0,
    is_visible   BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at   TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at   TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_course_sections_classroom_order
    ON public.course_sections (classroom_id, sort_order, id);

-- 4. Bảng course_items (Học liệu / Hoạt động trong từng Section: ANNOUNCEMENT, FILE, LINK, QUIZ, ASSIGNMENT, MEET_LINK, SYSTEM_RESOURCE)
CREATE TABLE IF NOT EXISTS public.course_items (
    id                 BIGSERIAL     PRIMARY KEY,
    section_id         BIGINT        NOT NULL REFERENCES public.course_sections(id) ON DELETE CASCADE,
    classroom_id       BIGINT        NOT NULL REFERENCES public.classrooms(id) ON DELETE CASCADE,
    item_type          VARCHAR(30)   NOT NULL,
    title              VARCHAR(250)  NOT NULL,
    content            TEXT,
    file_url           VARCHAR(1000),
    file_name          VARCHAR(255),
    file_ext           VARCHAR(20),
    file_size_bytes    BIGINT,
    external_url       VARCHAR(1000),
    linked_entity_id   BIGINT,
    linked_entity_type VARCHAR(40),
    sort_order         INT           NOT NULL DEFAULT 0,
    is_visible         BOOLEAN       NOT NULL DEFAULT TRUE,
    created_at         TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
    updated_at         TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_course_items_section_order
    ON public.course_items (section_id, sort_order, id);

CREATE INDEX IF NOT EXISTS idx_course_items_classroom_visible
    ON public.course_items (classroom_id, is_visible);

-- 5. Bảng course_item_completions (Trạng thái Mark as done / ✓ Done của từng học viên)
CREATE TABLE IF NOT EXISTS public.course_item_completions (
    id           BIGSERIAL   PRIMARY KEY,
    item_id      BIGINT      NOT NULL REFERENCES public.course_items(id) ON DELETE CASCADE,
    student_id   BIGINT      NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    completed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_course_item_completion UNIQUE (item_id, student_id)
);

CREATE INDEX IF NOT EXISTS idx_course_item_completions_student
    ON public.course_item_completions (student_id, item_id);

-- 6. Bảo mật Supabase: Bật RLS ngay khi tạo bảng (Spring Boot kết nối qua role owner nên không ảnh hưởng)
ALTER TABLE public.course_sections         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.course_items            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.course_item_completions ENABLE ROW LEVEL SECURITY;
