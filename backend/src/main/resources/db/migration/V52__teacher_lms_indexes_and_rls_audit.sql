-- Phase 6: Teacher LMS Composite Indexes & Automated RLS Security Audit

-- 1. Composite indexes for high-traffic LMS, Schedule, Meet & Gradebook queries
CREATE INDEX IF NOT EXISTS idx_classroom_students_student_status
    ON public.classroom_students(student_id, status);

CREATE INDEX IF NOT EXISTS idx_course_item_completions_student_item
    ON public.course_item_completions(student_id, item_id);

CREATE INDEX IF NOT EXISTS idx_class_schedules_classroom_start_status
    ON public.class_schedules(classroom_id, start_time, status);

CREATE INDEX IF NOT EXISTS idx_meeting_participants_room_user
    ON public.meeting_participants(room_id, user_id);

CREATE INDEX IF NOT EXISTS idx_course_submissions_assignment_status
    ON public.course_submissions(assignment_id, status);

-- 2. Safety-net RLS audit: bật RLS cho mọi bảng trong schema public còn sót
-- Spring Boot kết nối bằng role owner nên vẫn vận hành bình thường; Supabase PostgREST anon/authenticated bị chặn mặc định.
DO $$
DECLARE
    tbl RECORD;
BEGIN
    FOR tbl IN
        SELECT schemaname, tablename
        FROM pg_tables
        WHERE schemaname = 'public'
          AND rowsecurity = FALSE
          AND tablename NOT LIKE 'flyway_%'
    LOOP
        EXECUTE format('ALTER TABLE %I.%I ENABLE ROW LEVEL SECURITY', tbl.schemaname, tbl.tablename);
    END LOOP;
END $$;
