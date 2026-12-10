-- V47: Harden Supabase public schema (fix all RLS Disabled CRITICAL, Always True policies, and Extension in Public)
-- Note: Spring Boot connects via PostgreSQL superuser/owner role (bypasses RLS unless FORCE is set).
-- Frontend never accesses Supabase PostgREST directly for DB tables, so enabling RLS with no permissive
-- anon/authenticated policy safely blocks direct PostgREST exposure while keeping backend 100% functional.

-- 1. Enable Row Level Security on every table in public schema that does not have it enabled yet
DO $$
DECLARE
    tbl RECORD;
BEGIN
    FOR tbl IN
        SELECT tablename
        FROM pg_tables
        WHERE schemaname = 'public'
          AND rowsecurity = false
    LOOP
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl.tablename);
    END LOOP;
END $$;

-- 2. Drop overly permissive "RLS Policy Always True" policies on jlpt_exam_* tables
DROP POLICY IF EXISTS allow_all_jlpt_exam_attempts ON public.jlpt_exam_attempts;
DROP POLICY IF EXISTS allow_all_jlpt_exam_comments ON public.jlpt_exam_comments;
DROP POLICY IF EXISTS allow_all_jlpt_exam_mondais ON public.jlpt_exam_mondais;
DROP POLICY IF EXISTS allow_all_jlpt_exam_papers ON public.jlpt_exam_papers;
DROP POLICY IF EXISTS allow_all_jlpt_exam_passages ON public.jlpt_exam_passages;
DROP POLICY IF EXISTS allow_all_jlpt_exam_questions ON public.jlpt_exam_questions;

-- 3. Move pgvector extension out of public schema into extensions schema (already in Supabase search_path)
DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM pg_extension e
        JOIN pg_namespace n ON n.oid = e.extnamespace
        WHERE e.extname = 'vector'
          AND n.nspname = 'public'
    ) THEN
        CREATE SCHEMA IF NOT EXISTS extensions;
        ALTER EXTENSION vector SET SCHEMA extensions;
    END IF;
END $$;
