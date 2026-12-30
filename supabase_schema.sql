-- ============================================================================
-- منصة سراج (Siraj) لتعليم أحكام التجويد ومراجعة التلاوات
-- Complete & Idempotent Supabase PostgreSQL Schema (Safe for Fresh & Upgrade Runs)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================================
-- 1. PROFILES TABLE (4-Tier Role System)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL DEFAULT 'student'
    CHECK (role IN ('student', 'supervisor', 'teacher', 'admin')),
  is_active BOOLEAN NOT NULL DEFAULT true,
  can_manage_curriculum BOOLEAN NOT NULL DEFAULT false,
  assigned_teacher_id UUID NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  points INTEGER NOT NULL DEFAULT 0,
  current_streak INTEGER NOT NULL DEFAULT 0,
  last_activity_date DATE NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS can_manage_curriculum BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS current_streak INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS last_activity_date DATE NULL;

CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles(role);
CREATE INDEX IF NOT EXISTS idx_profiles_phone ON public.profiles(phone);
CREATE INDEX IF NOT EXISTS idx_profiles_assigned_teacher ON public.profiles(assigned_teacher_id);

CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role FROM public.profiles WHERE id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.current_user_is_active()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE((SELECT is_active FROM public.profiles WHERE id = auth.uid()), false);
$$;

CREATE OR REPLACE FUNCTION public.current_user_gender()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE((SELECT gender FROM public.profiles WHERE id = auth.uid()), 'male');
$$;

CREATE OR REPLACE FUNCTION public.current_user_can_manage_curriculum()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (
      SELECT (role = 'admin') OR (role = 'teacher' AND can_manage_curriculum = true)
      FROM public.profiles
      WHERE id = auth.uid() AND is_active = true
    ),
    false
  );
$$;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_full_name TEXT;
  v_phone TEXT;
  v_gender TEXT;
BEGIN
  v_full_name := LEFT(
    COALESCE(
      NULLIF(TRIM(NEW.raw_user_meta_data->>'full_name'), ''),
      'مستخدم سراج'
    ),
    100
  );

  v_phone := COALESCE(
    NULLIF(TRIM(NEW.raw_user_meta_data->>'phone'), ''),
    SPLIT_PART(COALESCE(NEW.email, ''), '@', 1)
  );

  v_gender := CASE
    WHEN LOWER(TRIM(COALESCE(NEW.raw_user_meta_data->>'gender', ''))) = 'female' THEN 'female'
    ELSE 'male'
  END;

  -- SECURITY: Always enforce 'student' role on signup; never trust client metadata for role!
  -- Only an authenticated Admin can promote roles via protected UPDATE on public.profiles.
  INSERT INTO public.profiles (id, full_name, phone, role, gender, assigned_teacher_id)
  VALUES (NEW.id, v_full_name, v_phone, 'student', v_gender, NULL)
  ON CONFLICT (id) DO UPDATE
    SET full_name = EXCLUDED.full_name,
        phone = EXCLUDED.phone,
        gender = EXCLUDED.gender;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- Column-level security guard preventing non-admins from tampering with sensitive profile columns
CREATE OR REPLACE FUNCTION public.protect_profile_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_role TEXT;
BEGIN
  -- Allow trusted internal RPCs and direct SQL Editor superuser queries
  IF auth.uid() IS NULL OR current_setting('app.bypass_profile_guard', true) = 'true' THEN
    RETURN NEW;
  END IF;

  SELECT role INTO v_caller_role FROM public.profiles WHERE id = auth.uid() AND is_active = true;

  IF v_caller_role = 'admin' THEN
    RETURN NEW;
  END IF;

  -- Non-admins can NEVER modify role, gender, active status, curriculum permission, phone, teacher assignment, or streak columns directly
  NEW.role := OLD.role;
  NEW.gender := OLD.gender;
  NEW.is_active := OLD.is_active;
  NEW.can_manage_curriculum := OLD.can_manage_curriculum;
  NEW.phone := OLD.phone;
  NEW.assigned_teacher_id := OLD.assigned_teacher_id;
  NEW.current_streak := OLD.current_streak;
  NEW.last_activity_date := OLD.last_activity_date;

  IF OLD.id = auth.uid() THEN
    -- Self-update: user may only update full_name, not points
    NEW.points := OLD.points;
    NEW.full_name := LEFT(TRIM(COALESCE(NEW.full_name, OLD.full_name)), 100);
  ELSIF v_caller_role IN ('supervisor', 'teacher') AND OLD.role = 'student' THEN
    -- Staff awarding points to a student: lock full_name
    NEW.full_name := OLD.full_name;
  ELSE
    RAISE EXCEPTION 'غير مصرح بتعديل هذا الحساب';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_profile_columns ON public.profiles;
CREATE TRIGGER trg_protect_profile_columns
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_profile_columns();

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- Privacy guard: Students can only view their own profile + staff names (never other students' phone numbers!)
DROP POLICY IF EXISTS "profiles_select_authenticated" ON public.profiles;
CREATE POLICY "profiles_select_authenticated"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (
    id = auth.uid()
    OR role IN ('supervisor', 'teacher', 'admin')
    OR public.current_user_role() IN ('supervisor', 'teacher', 'admin')
  );

DROP POLICY IF EXISTS "profiles_update_admin" ON public.profiles;
CREATE POLICY "profiles_update_admin"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (public.current_user_role() = 'admin')
  WITH CHECK (public.current_user_role() = 'admin');

DROP POLICY IF EXISTS "profiles_update_self_basic" ON public.profiles;
CREATE POLICY "profiles_update_self_basic"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (id = auth.uid())
  WITH CHECK (
    id = auth.uid()
    AND role = (SELECT p.role FROM public.profiles p WHERE p.id = auth.uid())
    AND is_active = (SELECT p.is_active FROM public.profiles p WHERE p.id = auth.uid())
    AND points = (SELECT p.points FROM public.profiles p WHERE p.id = auth.uid())
  );

DROP POLICY IF EXISTS "profiles_update_teacher_points" ON public.profiles;
CREATE POLICY "profiles_update_teacher_points"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (
    public.current_user_role() IN ('supervisor', 'teacher', 'admin')
    AND public.current_user_is_active()
    AND role = 'student'
  )
  WITH CHECK (
    public.current_user_role() IN ('supervisor', 'teacher', 'admin')
    AND role = 'student'
  );

-- ============================================================================
-- 2. CHAPTERS TABLE (الأبواب الدراسية مثل: باب التجويد)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.chapters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sort_order INTEGER NOT NULL DEFAULT 1,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  thumbnail_url TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_chapters_sort_order ON public.chapters(sort_order ASC);

ALTER TABLE public.chapters ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "chapters_select_all" ON public.chapters;
CREATE POLICY "chapters_select_all"
  ON public.chapters FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "chapters_admin_insert" ON public.chapters;
CREATE POLICY "chapters_admin_insert"
  ON public.chapters FOR INSERT
  TO authenticated
  WITH CHECK (public.current_user_can_manage_curriculum());

DROP POLICY IF EXISTS "chapters_admin_update" ON public.chapters;
CREATE POLICY "chapters_admin_update"
  ON public.chapters FOR UPDATE
  TO authenticated
  USING (public.current_user_can_manage_curriculum())
  WITH CHECK (public.current_user_can_manage_curriculum());

DROP POLICY IF EXISTS "chapters_admin_delete" ON public.chapters;
CREATE POLICY "chapters_admin_delete"
  ON public.chapters FOR DELETE
  TO authenticated
  USING (public.current_user_can_manage_curriculum());

-- ============================================================================
-- 2B. COURSES TABLE (الدورات)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.courses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'التجويد',
  thumbnail_url TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.courses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "courses_select_all" ON public.courses;
CREATE POLICY "courses_select_all"
  ON public.courses FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "courses_staff_insert" ON public.courses;
CREATE POLICY "courses_staff_insert"
  ON public.courses FOR INSERT
  TO authenticated
  WITH CHECK (public.current_user_can_manage_curriculum());

DROP POLICY IF EXISTS "courses_staff_update" ON public.courses;
CREATE POLICY "courses_staff_update"
  ON public.courses FOR UPDATE
  TO authenticated
  USING (public.current_user_can_manage_curriculum())
  WITH CHECK (public.current_user_can_manage_curriculum());

DROP POLICY IF EXISTS "courses_staff_delete" ON public.courses;
CREATE POLICY "courses_staff_delete"
  ON public.courses FOR DELETE
  TO authenticated
  USING (public.current_user_can_manage_curriculum());

-- ============================================================================
-- 3. LESSONS TABLE (Linked to Chapters & Courses + R2 Video/Audio + Attachments)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.lessons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  chapter_id UUID NULL REFERENCES public.chapters(id) ON DELETE SET NULL,
  course_id UUID NULL REFERENCES public.courses(id) ON DELETE SET NULL,
  level_order INTEGER NOT NULL DEFAULT 1,
  order_index INTEGER NOT NULL DEFAULT 1,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  video_url TEXT NULL,
  audio_url TEXT NULL,
  thumbnail_url TEXT NULL,
  requires_recitation BOOLEAN NOT NULL DEFAULT true,
  has_assignment BOOLEAN NOT NULL DEFAULT false,
  attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
  quran_text TEXT NOT NULL,
  tajweed_rules_summary TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Upgrade existing lessons table if columns were not present yet
ALTER TABLE public.lessons
  ADD COLUMN IF NOT EXISTS chapter_id UUID NULL REFERENCES public.chapters(id) ON DELETE SET NULL;
ALTER TABLE public.lessons
  ADD COLUMN IF NOT EXISTS course_id UUID NULL REFERENCES public.courses(id) ON DELETE SET NULL;
ALTER TABLE public.lessons
  ADD COLUMN IF NOT EXISTS order_index INTEGER NOT NULL DEFAULT 1;
ALTER TABLE public.lessons
  ADD COLUMN IF NOT EXISTS audio_url TEXT NULL;
ALTER TABLE public.lessons
  ADD COLUMN IF NOT EXISTS thumbnail_url TEXT NULL;
ALTER TABLE public.lessons
  ADD COLUMN IF NOT EXISTS requires_recitation BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE public.lessons
  ADD COLUMN IF NOT EXISTS has_assignment BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.lessons
  ADD COLUMN IF NOT EXISTS attachments JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.lessons
  ALTER COLUMN quran_text SET DEFAULT '';
ALTER TABLE public.lessons
  ADD COLUMN IF NOT EXISTS item_type TEXT NOT NULL DEFAULT 'lesson'
    CHECK (item_type IN ('lesson', 'assignment'));
ALTER TABLE public.lessons
  ADD COLUMN IF NOT EXISTS required_lesson_ids UUID[] NOT NULL DEFAULT '{}'::UUID[];

-- Sync order_index with level_order for any existing rows
UPDATE public.lessons SET order_index = level_order WHERE order_index = 1 AND level_order <> 1;

CREATE INDEX IF NOT EXISTS idx_lessons_level_order ON public.lessons(level_order ASC);
CREATE INDEX IF NOT EXISTS idx_lessons_order_index ON public.lessons(order_index ASC);
CREATE INDEX IF NOT EXISTS idx_lessons_chapter_id ON public.lessons(chapter_id);
CREATE INDEX IF NOT EXISTS idx_lessons_course_id ON public.lessons(course_id);
CREATE INDEX IF NOT EXISTS idx_lessons_item_type ON public.lessons(item_type);

-- ============================================================================
-- 3B. LESSON PROGRESS TABLE (تتبع نسبة المشاهدة/الاستماع 70% وفتح الدروس)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.lesson_progress (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  lesson_id UUID NOT NULL REFERENCES public.lessons(id) ON DELETE CASCADE,
  progress_percent INTEGER NOT NULL DEFAULT 0 CHECK (progress_percent >= 0 AND progress_percent <= 100),
  completed BOOLEAN NOT NULL DEFAULT false,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id, lesson_id)
);

CREATE INDEX IF NOT EXISTS idx_lesson_progress_user ON public.lesson_progress(user_id);
CREATE INDEX IF NOT EXISTS idx_lesson_progress_lesson ON public.lesson_progress(lesson_id);

ALTER TABLE public.lesson_progress ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "lesson_progress_select_own_or_staff" ON public.lesson_progress;
CREATE POLICY "lesson_progress_select_own_or_staff"
  ON public.lesson_progress FOR SELECT
  TO authenticated
  USING (
    user_id = auth.uid()
    OR (
      public.current_user_role() IN ('supervisor', 'teacher', 'admin')
      AND public.current_user_is_active()
    )
  );

DROP POLICY IF EXISTS "lesson_progress_insert_own" ON public.lesson_progress;
CREATE POLICY "lesson_progress_insert_own"
  ON public.lesson_progress FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid() AND public.current_user_is_active());

DROP POLICY IF EXISTS "lesson_progress_update_own" ON public.lesson_progress;
CREATE POLICY "lesson_progress_update_own"
  ON public.lesson_progress FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid() AND public.current_user_is_active())
  WITH CHECK (user_id = auth.uid());

ALTER TABLE public.lessons ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "lessons_select_all" ON public.lessons;
CREATE POLICY "lessons_select_all"
  ON public.lessons FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "lessons_admin_insert" ON public.lessons;
CREATE POLICY "lessons_admin_insert"
  ON public.lessons FOR INSERT
  TO authenticated
  WITH CHECK (public.current_user_can_manage_curriculum());

DROP POLICY IF EXISTS "lessons_admin_update" ON public.lessons;
CREATE POLICY "lessons_admin_update"
  ON public.lessons FOR UPDATE
  TO authenticated
  USING (public.current_user_can_manage_curriculum())
  WITH CHECK (public.current_user_can_manage_curriculum());

DROP POLICY IF EXISTS "lessons_admin_delete" ON public.lessons;
CREATE POLICY "lessons_admin_delete"
  ON public.lessons FOR DELETE
  TO authenticated
  USING (public.current_user_can_manage_curriculum());

-- ============================================================================
-- 4. CHAPTER SUBSCRIPTIONS TABLE (اشتراك الطالب في الأبواب)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.chapter_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  chapter_id UUID NOT NULL REFERENCES public.chapters(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id, chapter_id)
);

CREATE INDEX IF NOT EXISTS idx_chapter_subs_user ON public.chapter_subscriptions(user_id);
CREATE INDEX IF NOT EXISTS idx_chapter_subs_chapter ON public.chapter_subscriptions(chapter_id);

ALTER TABLE public.chapter_subscriptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "chapter_subs_select_own" ON public.chapter_subscriptions;
CREATE POLICY "chapter_subs_select_own"
  ON public.chapter_subscriptions FOR SELECT
  TO authenticated
  USING (user_id = auth.uid() OR public.current_user_role() = 'admin');

DROP POLICY IF EXISTS "chapter_subs_insert_own" ON public.chapter_subscriptions;
CREATE POLICY "chapter_subs_insert_own"
  ON public.chapter_subscriptions FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid() AND public.current_user_is_active());

DROP POLICY IF EXISTS "chapter_subs_delete_own" ON public.chapter_subscriptions;
CREATE POLICY "chapter_subs_delete_own"
  ON public.chapter_subscriptions FOR DELETE
  TO authenticated
  USING (user_id = auth.uid());

-- ============================================================================
-- 5. SUBMISSIONS TABLE (Includes 15-day audio_expired lifecycle column)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  lesson_id UUID NOT NULL REFERENCES public.lessons(id) ON DELETE CASCADE,
  audio_url TEXT NULL,
  duration_seconds INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'supervisor_checked', 'approved', 'needs_revision')),
  reviewed_by UUID NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewer_role TEXT NULL,
  teacher_audio_url TEXT NULL,
  teacher_notes TEXT NULL DEFAULT '',
  timestamp_comments JSONB NOT NULL DEFAULT '[]'::jsonb,
  score INTEGER NULL,
  audio_expired BOOLEAN NOT NULL DEFAULT false,
  locked_by UUID NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  locked_by_name TEXT NULL,
  locked_at TIMESTAMPTZ NULL,
  reviewed_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.submissions
  ADD COLUMN IF NOT EXISTS score INTEGER NULL;
ALTER TABLE public.submissions
  ADD COLUMN IF NOT EXISTS locked_by UUID NULL REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE public.submissions
  ADD COLUMN IF NOT EXISTS locked_by_name TEXT NULL;
ALTER TABLE public.submissions
  ADD COLUMN IF NOT EXISTS locked_at TIMESTAMPTZ NULL;

CREATE INDEX IF NOT EXISTS idx_submissions_locked_by ON public.submissions(locked_by, locked_at);

CREATE INDEX IF NOT EXISTS idx_submissions_student ON public.submissions(student_id);
CREATE INDEX IF NOT EXISTS idx_submissions_lesson ON public.submissions(lesson_id);
CREATE INDEX IF NOT EXISTS idx_submissions_status_created ON public.submissions(status, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_submissions_cleanup ON public.submissions(status, audio_expired, reviewed_at);

ALTER TABLE public.submissions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "submissions_select_student_or_staff" ON public.submissions;
CREATE POLICY "submissions_select_student_or_staff"
  ON public.submissions FOR SELECT
  TO authenticated
  USING (
    student_id = auth.uid()
    OR (
      public.current_user_role() = 'admin'
      AND public.current_user_is_active()
    )
    OR (
      public.current_user_role() IN ('supervisor', 'teacher')
      AND public.current_user_is_active()
      AND COALESCE((SELECT p.gender FROM public.profiles p WHERE p.id = student_id), 'male') = public.current_user_gender()
    )
  );

DROP POLICY IF EXISTS "submissions_insert_student" ON public.submissions;
CREATE POLICY "submissions_insert_student"
  ON public.submissions FOR INSERT
  TO authenticated
  WITH CHECK (
    student_id = auth.uid()
    AND public.current_user_is_active()
    AND status = 'pending'
  );

DROP POLICY IF EXISTS "submissions_update_teacher_admin" ON public.submissions;
CREATE POLICY "submissions_update_teacher_admin"
  ON public.submissions FOR UPDATE
  TO authenticated
  USING (
    public.current_user_is_active()
    AND (
      public.current_user_role() = 'admin'
      OR (
        public.current_user_role() = 'teacher'
        AND COALESCE((SELECT p.gender FROM public.profiles p WHERE p.id = student_id), 'male') = public.current_user_gender()
      )
    )
  )
  WITH CHECK (
    public.current_user_role() IN ('teacher', 'admin')
  );

DROP POLICY IF EXISTS "submissions_update_supervisor" ON public.submissions;
CREATE POLICY "submissions_update_supervisor"
  ON public.submissions FOR UPDATE
  TO authenticated
  USING (
    public.current_user_role() = 'supervisor'
    AND public.current_user_is_active()
    AND COALESCE((SELECT p.gender FROM public.profiles p WHERE p.id = student_id), 'male') = public.current_user_gender()
  )
  WITH CHECK (
    public.current_user_role() = 'supervisor'
    AND status IN ('pending', 'supervisor_checked', 'approved', 'needs_revision')
  );

DROP POLICY IF EXISTS "submissions_delete_admin" ON public.submissions;
CREATE POLICY "submissions_delete_admin"
  ON public.submissions FOR DELETE
  TO authenticated
  USING (
    public.current_user_role() = 'admin'
    AND public.current_user_is_active()
  );

-- ============================================================================
-- 5B. PERMANENT STUDENT GRADES TABLE (Preserved even if audio/submission deleted)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.student_grades (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  lesson_id UUID NOT NULL REFERENCES public.lessons(id) ON DELETE CASCADE,
  score INTEGER NOT NULL DEFAULT 0,
  max_score INTEGER NOT NULL DEFAULT 100,
  status TEXT NOT NULL DEFAULT 'approved'
    CHECK (status IN ('approved', 'needs_revision', 'supervisor_checked')),
  notes TEXT NULL DEFAULT '',
  graded_by UUID NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  graded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(student_id, lesson_id)
);

CREATE INDEX IF NOT EXISTS idx_student_grades_student ON public.student_grades(student_id);
CREATE INDEX IF NOT EXISTS idx_student_grades_lesson ON public.student_grades(lesson_id);

ALTER TABLE public.student_grades ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "student_grades_select_own_or_staff" ON public.student_grades;
CREATE POLICY "student_grades_select_own_or_staff"
  ON public.student_grades FOR SELECT
  TO authenticated
  USING (
    student_id = auth.uid()
    OR (
      public.current_user_role() IN ('supervisor', 'teacher', 'admin')
      AND public.current_user_is_active()
    )
  );

DROP POLICY IF EXISTS "student_grades_upsert_staff" ON public.student_grades;
CREATE POLICY "student_grades_upsert_staff"
  ON public.student_grades FOR INSERT
  TO authenticated
  WITH CHECK (
    public.current_user_role() IN ('supervisor', 'teacher', 'admin')
    AND public.current_user_is_active()
  );

DROP POLICY IF EXISTS "student_grades_update_staff" ON public.student_grades;
CREATE POLICY "student_grades_update_staff"
  ON public.student_grades FOR UPDATE
  TO authenticated
  USING (
    public.current_user_role() IN ('supervisor', 'teacher', 'admin')
    AND public.current_user_is_active()
  )
  WITH CHECK (
    public.current_user_role() IN ('supervisor', 'teacher', 'admin')
  );

DROP POLICY IF EXISTS "student_grades_delete_admin" ON public.student_grades;
CREATE POLICY "student_grades_delete_admin"
  ON public.student_grades FOR DELETE
  TO authenticated
  USING (
    public.current_user_role() = 'admin'
    AND public.current_user_is_active()
  );

-- ============================================================================
-- 6. ANNOUNCEMENTS TABLE (إعلانات وتنويهات المشايخ)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.announcements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'urgent' CHECK (type IN ('info', 'urgent')),
  is_active BOOLEAN NOT NULL DEFAULT true,
  expires_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_announcements_active ON public.announcements(is_active, expires_at, created_at DESC);

ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "announcements_select_authenticated" ON public.announcements;
CREATE POLICY "announcements_select_authenticated"
  ON public.announcements FOR SELECT
  TO authenticated
  USING (
    (is_active = true AND (expires_at IS NULL OR expires_at > NOW()))
    OR public.current_user_role() IN ('teacher', 'admin')
  );

DROP POLICY IF EXISTS "announcements_insert_staff" ON public.announcements;
CREATE POLICY "announcements_insert_staff"
  ON public.announcements FOR INSERT
  TO authenticated
  WITH CHECK (
    public.current_user_role() IN ('teacher', 'admin')
    AND public.current_user_is_active()
    AND author_id = auth.uid()
  );

DROP POLICY IF EXISTS "announcements_update_staff" ON public.announcements;
CREATE POLICY "announcements_update_staff"
  ON public.announcements FOR UPDATE
  TO authenticated
  USING (
    public.current_user_role() IN ('teacher', 'admin')
    AND public.current_user_is_active()
  )
  WITH CHECK (
    public.current_user_role() IN ('teacher', 'admin')
  );

DROP POLICY IF EXISTS "announcements_delete_staff" ON public.announcements;
CREATE POLICY "announcements_delete_staff"
  ON public.announcements FOR DELETE
  TO authenticated
  USING (
    public.current_user_role() IN ('teacher', 'admin')
    AND public.current_user_is_active()
  );

-- ============================================================================
-- 6B. PLATFORM ALERTS TABLE (تنبيه رسمي باسم منصة سراج — يتحكم به الأدمن فقط ويظهر للجميع)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.platform_alerts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  message TEXT NOT NULL DEFAULT '',
  bg_color TEXT NOT NULL DEFAULT '#0F5132',
  text_color TEXT NOT NULL DEFAULT '#FAF8F5',
  accent_color TEXT NOT NULL DEFAULT '#D4AF37',
  links JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT true,
  expires_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_platform_alerts_active ON public.platform_alerts(is_active, expires_at, created_at DESC);

ALTER TABLE public.platform_alerts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "platform_alerts_select_everyone" ON public.platform_alerts;
CREATE POLICY "platform_alerts_select_everyone"
  ON public.platform_alerts FOR SELECT
  TO anon, authenticated
  USING (
    (is_active = true AND (expires_at IS NULL OR expires_at > NOW()))
    OR public.current_user_role() = 'admin'
  );

DROP POLICY IF EXISTS "platform_alerts_insert_admin_only" ON public.platform_alerts;
CREATE POLICY "platform_alerts_insert_admin_only"
  ON public.platform_alerts FOR INSERT
  TO authenticated
  WITH CHECK (
    public.current_user_role() = 'admin'
    AND public.current_user_is_active()
  );

DROP POLICY IF EXISTS "platform_alerts_update_admin_only" ON public.platform_alerts;
CREATE POLICY "platform_alerts_update_admin_only"
  ON public.platform_alerts FOR UPDATE
  TO authenticated
  USING (
    public.current_user_role() = 'admin'
    AND public.current_user_is_active()
  )
  WITH CHECK (
    public.current_user_role() = 'admin'
  );

DROP POLICY IF EXISTS "platform_alerts_delete_admin_only" ON public.platform_alerts;
CREATE POLICY "platform_alerts_delete_admin_only"
  ON public.platform_alerts FOR DELETE
  TO authenticated
  USING (
    public.current_user_role() = 'admin'
    AND public.current_user_is_active()
  );

-- ============================================================================
-- 7. NOTIFICATIONS TABLE & AUTOMATIC NOTIFICATION TRIGGERS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'general'
    CHECK (type IN ('new_lesson', 'new_submission', 'submission_reviewed', 'password_reset', 'general')),
  related_id TEXT NULL,
  is_read BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_recipient ON public.notifications(recipient_id, is_read, created_at DESC);

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "notifications_select_own" ON public.notifications;
CREATE POLICY "notifications_select_own"
  ON public.notifications FOR SELECT
  TO authenticated
  USING (recipient_id = auth.uid());

DROP POLICY IF EXISTS "notifications_update_own" ON public.notifications;
CREATE POLICY "notifications_update_own"
  ON public.notifications FOR UPDATE
  TO authenticated
  USING (recipient_id = auth.uid())
  WITH CHECK (recipient_id = auth.uid());

DROP POLICY IF EXISTS "notifications_delete_own" ON public.notifications;
CREATE POLICY "notifications_delete_own"
  ON public.notifications FOR DELETE
  TO authenticated
  USING (recipient_id = auth.uid());

-- Trigger 1: Notify chapter subscribers when a new lesson or assignment is published
CREATE OR REPLACE FUNCTION public.notify_chapter_subscribers_on_new_lesson()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_chapter_title TEXT;
  v_is_assignment BOOLEAN;
BEGIN
  IF NEW.chapter_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT title INTO v_chapter_title FROM public.chapters WHERE id = NEW.chapter_id;
  v_is_assignment := COALESCE(NEW.item_type, 'lesson') = 'assignment';

  INSERT INTO public.notifications (recipient_id, title, message, type, related_id)
  SELECT
    cs.user_id,
    CASE WHEN v_is_assignment
      THEN 'واجب جديد في ' || COALESCE(v_chapter_title, 'الباب')
      ELSE 'درس جديد في ' || COALESCE(v_chapter_title, 'الباب')
    END,
    CASE WHEN v_is_assignment
      THEN 'تمت إضافة واجب «' || NEW.title || '» إلى ' || COALESCE(v_chapter_title, 'الباب') || '. أتمّ سماع الدروس المطلوبة وسجّل تلاوتك.'
      ELSE 'تمت إضافة «' || NEW.title || '» إلى ' || COALESCE(v_chapter_title, 'الباب') || '. تفضل بالمشاهدة والاستماع.'
    END,
    'new_lesson',
    NEW.id::TEXT
  FROM public.chapter_subscriptions cs
  WHERE cs.chapter_id = NEW.chapter_id;

  RETURN NEW;
END;
$$;

-- Trigger 1B: Enforce assignment prerequisite lessons (70%+) & block re-recording approved/pending assignments
CREATE OR REPLACE FUNCTION public.enforce_assignment_prerequisites_on_submission()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_req_ids UUID[];
  v_has_incomplete BOOLEAN;
  v_latest_status TEXT;
  v_grade_status TEXT;
BEGIN
  IF public.current_user_role() <> 'student' THEN
    RETURN NEW;
  END IF;

  -- Block re-recording if latest submission is already approved or still awaiting review
  SELECT status INTO v_latest_status
  FROM public.submissions
  WHERE student_id = NEW.student_id
    AND lesson_id = NEW.lesson_id
  ORDER BY created_at DESC
  LIMIT 1;

  IF v_latest_status = 'approved' THEN
    RAISE EXCEPTION 'تم اعتماد هذا الواجب واجتيازه بالفعل، ولا يمكن إعادة التسجيل إلا إذا طلب الشيخ إعادة التصحيح';
  END IF;

  IF v_latest_status IN ('pending', 'supervisor_checked') THEN
    RAISE EXCEPTION 'لديك تسجيل قيد المراجعة بالفعل لهذا الواجب';
  END IF;

  -- Even if old submission audio row was deleted, preserve approved lock via student_grades
  IF v_latest_status IS NULL THEN
    SELECT status INTO v_grade_status
    FROM public.student_grades
    WHERE student_id = NEW.student_id
      AND lesson_id = NEW.lesson_id
    LIMIT 1;

    IF v_grade_status = 'approved' THEN
      RAISE EXCEPTION 'تم اعتماد هذا الواجب واجتيازه بالفعل، ولا يمكن إعادة التسجيل إلا إذا طلب الشيخ إعادة التصحيح';
    END IF;
  END IF;

  SELECT required_lesson_ids INTO v_req_ids
  FROM public.lessons
  WHERE id = NEW.lesson_id;

  IF v_req_ids IS NULL OR cardinality(v_req_ids) = 0 THEN
    RETURN NEW;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.lessons req
    WHERE req.id = ANY(v_req_ids)
      AND NOT EXISTS (
        SELECT 1
        FROM public.lesson_progress lp
        WHERE lp.user_id = NEW.student_id
          AND lp.lesson_id = req.id
          AND (lp.completed = true OR lp.progress_percent >= 70)
      )
  ) INTO v_has_incomplete;

  IF v_has_incomplete THEN
    RAISE EXCEPTION 'لا يمكن تسليم هذا الواجب قبل إتمام سماع جميع الدروس المرتبطة به بنسبة ٧٠٪ على الأقل';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_assignment_prerequisites ON public.submissions;
CREATE TRIGGER trg_enforce_assignment_prerequisites
  BEFORE INSERT ON public.submissions
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_assignment_prerequisites_on_submission();

DROP TRIGGER IF EXISTS trg_notify_new_lesson ON public.lessons;
CREATE TRIGGER trg_notify_new_lesson
  AFTER INSERT ON public.lessons
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_chapter_subscribers_on_new_lesson();

-- Trigger 2: Notify Matching-Gender Sheikhs/Female Teachers, Supervisors & Admins when a student records a submission
CREATE OR REPLACE FUNCTION public.notify_staff_on_new_submission()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_student_name TEXT;
  v_student_gender TEXT;
  v_lesson_title TEXT;
BEGIN
  SELECT full_name, COALESCE(gender, 'male')
  INTO v_student_name, v_student_gender
  FROM public.profiles
  WHERE id = NEW.student_id;

  SELECT title INTO v_lesson_title FROM public.lessons WHERE id = NEW.lesson_id;

  INSERT INTO public.notifications (recipient_id, title, message, type, related_id)
  SELECT
    p.id,
    'تلاوة جديدة بانتظار المراجعة',
    CASE WHEN v_student_gender = 'female'
      THEN 'سجّلت الطالبة «' || COALESCE(v_student_name, 'طالبة') || '» تلاوتها في «' || COALESCE(v_lesson_title, 'الواجب') || '».'
      ELSE 'سجّل الطالب «' || COALESCE(v_student_name, 'طالب') || '» تلاوته في «' || COALESCE(v_lesson_title, 'الواجب') || '».'
    END,
    'new_submission',
    NEW.id::TEXT
  FROM public.profiles p
  WHERE p.is_active = true
    AND p.id <> NEW.student_id
    AND (
      p.role = 'admin'
      OR (
        p.role IN ('teacher', 'supervisor')
        AND COALESCE(p.gender, 'male') = v_student_gender
      )
    );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_new_submission ON public.submissions;
CREATE TRIGGER trg_notify_new_submission
  AFTER INSERT ON public.submissions
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_staff_on_new_submission();

-- Trigger 3: Notify Student (and Sheikhs when Supervisor reviews) on submission review
CREATE OR REPLACE FUNCTION public.notify_on_submission_reviewed()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_student_name TEXT;
  v_reviewer_name TEXT;
  v_lesson_title TEXT;
  v_status_text TEXT;
BEGIN
  IF NEW.status IS NOT DISTINCT FROM OLD.status AND NEW.reviewed_at IS NOT DISTINCT FROM OLD.reviewed_at THEN
    RETURN NEW;
  END IF;

  IF NEW.status = 'pending' THEN
    RETURN NEW;
  END IF;

  SELECT full_name INTO v_student_name FROM public.profiles WHERE id = NEW.student_id;
  SELECT full_name INTO v_reviewer_name FROM public.profiles WHERE id = NEW.reviewed_by;
  SELECT title INTO v_lesson_title FROM public.lessons WHERE id = NEW.lesson_id;

  v_status_text := CASE NEW.status
    WHEN 'approved' THEN 'مقبول - أحسنت (+١٠ نقاط)'
    WHEN 'needs_revision' THEN 'يحتاج إعادة التلاوة'
    WHEN 'supervisor_checked' THEN 'تمت المراجعة المبدئية من المشرف'
    ELSE NEW.status
  END;

  -- Notify student
  INSERT INTO public.notifications (recipient_id, title, message, type, related_id)
  VALUES (
    NEW.student_id,
    'تم تصحيح تلاوتك في ' || COALESCE(v_lesson_title, 'الدرس'),
    'الحالة: ' || v_status_text || ' — بواسطة ' || COALESCE(v_reviewer_name, 'المصحح'),
    'submission_reviewed',
    NEW.id::TEXT
  );

  -- Notify Matching-Gender Teachers & Admins when a submission is reviewed
  INSERT INTO public.notifications (recipient_id, title, message, type, related_id)
  SELECT
    p.id,
    CASE WHEN NEW.status = 'supervisor_checked'
      THEN 'تلاوة جاهزة للاعتماد'
      ELSE 'تم تصحيح تلاوة'
    END,
    'قام ' || COALESCE(v_reviewer_name, 'المصحح') || ' بتصحيح تلاوة «' || COALESCE(v_student_name, 'طالب') || '» في «' || COALESCE(v_lesson_title, 'الواجب') || '» (' || v_status_text || ').',
    'submission_reviewed',
    NEW.id::TEXT
  FROM public.profiles p
  WHERE p.is_active = true
    AND p.id <> COALESCE(NEW.reviewed_by, '00000000-0000-0000-0000-000000000000'::UUID)
    AND (
      p.role = 'admin'
      OR (
        p.role = 'teacher'
        AND COALESCE(p.gender, 'male') = COALESCE((SELECT gender FROM public.profiles WHERE id = NEW.student_id), 'male')
      )
    );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_submission_reviewed ON public.submissions;
CREATE TRIGGER trg_notify_submission_reviewed
  AFTER UPDATE ON public.submissions
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_on_submission_reviewed();

-- ============================================================================
-- 8. FORGOT PASSWORD REQUEST & ADMIN PASSWORD RESET RPCs
-- ============================================================================
-- Callable by unauthenticated users when clicking "نسيت كلمة المرور"
-- Returns TRUE only if the phone number is actually registered; returns FALSE (without notifying Admin) if not found.
CREATE OR REPLACE FUNCTION public.request_password_reset(
  p_phone TEXT,
  p_note TEXT DEFAULT ''
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user RECORD;
  v_clean_phone TEXT;
  v_safe_note TEXT;
  v_related_key TEXT;
  v_msg TEXT;
BEGIN
  -- Translate Eastern Arabic / Persian numerals to Western digits and strip non-digits
  v_clean_phone := TRANSLATE(
    TRIM(COALESCE(p_phone, '')),
    '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹',
    '01234567890123456789'
  );
  v_clean_phone := REGEXP_REPLACE(v_clean_phone, '[^0-9]', '', 'g');

  -- Normalize Egyptian international prefix (+20 / 0020) to local 01...
  IF v_clean_phone LIKE '0020%' AND LENGTH(v_clean_phone) >= 13 THEN
    v_clean_phone := '0' || SUBSTRING(v_clean_phone FROM 5);
  ELSIF v_clean_phone LIKE '201%' AND LENGTH(v_clean_phone) = 12 THEN
    v_clean_phone := '0' || SUBSTRING(v_clean_phone FROM 3);
  END IF;

  IF LENGTH(v_clean_phone) < 8 OR LENGTH(v_clean_phone) > 15 THEN
    RAISE EXCEPTION 'يرجى إدخال رقم موبايل صحيح';
  END IF;

  v_safe_note := LEFT(TRIM(COALESCE(p_note, '')), 150);

  -- Verify the phone number actually belongs to a registered account
  SELECT p.id, p.full_name, p.phone INTO v_user
  FROM public.profiles p
  WHERE p.phone = v_clean_phone
  LIMIT 1;

  IF v_user.id IS NULL THEN
    SELECT p.id, p.full_name, p.phone INTO v_user
    FROM public.profiles p
    JOIN auth.users u ON u.id = p.id
    WHERE LOWER(u.email) = LOWER(v_clean_phone || '@siraj.local')
    LIMIT 1;
  END IF;

  -- Phone number is NOT registered: reject immediately without sending Admin notification
  IF v_user.id IS NULL THEN
    RETURN false;
  END IF;

  v_related_key := v_user.id::TEXT;

  -- Anti-spam rate limit: ignore duplicate reset requests within 15 minutes
  IF EXISTS (
    SELECT 1
    FROM public.notifications
    WHERE type = 'password_reset'
      AND related_id = v_related_key
      AND created_at > NOW() - INTERVAL '15 minutes'
  ) THEN
    RETURN true;
  END IF;

  v_msg := 'طلب المستخدم «' || v_user.full_name || '» (رقم: ' || v_user.phone || ') استعادة كلمة المرور.';

  IF NULLIF(v_safe_note, '') IS NOT NULL THEN
    v_msg := v_msg || ' ملاحظة: ' || v_safe_note;
  END IF;

  INSERT INTO public.notifications (recipient_id, title, message, type, related_id)
  SELECT
    p.id,
    'طلب استعادة كلمة المرور',
    v_msg,
    'password_reset',
    v_related_key
  FROM public.profiles p
  WHERE p.role = 'admin'
    AND p.is_active = true;

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.request_password_reset(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.request_password_reset(TEXT, TEXT) TO anon, authenticated;

-- Callable ONLY by Admin from the Admin Dashboard to reset any member's password
-- Uses salted Bcrypt (Blowfish cost factor 10: $2a$10$...) so plaintext passwords NEVER exist in the database
CREATE OR REPLACE FUNCTION public.admin_reset_user_password(
  p_target_user_id UUID,
  p_new_password TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  v_caller_role TEXT;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'غير مصرح';
  END IF;

  SELECT role INTO v_caller_role FROM public.profiles WHERE id = auth.uid() AND is_active = true;
  IF v_caller_role <> 'admin' THEN
    RAISE EXCEPTION 'هذا الإجراء متاح لمدير المنصة فقط';
  END IF;

  IF LENGTH(COALESCE(p_new_password, '')) < 6 OR LENGTH(COALESCE(p_new_password, '')) > 72 THEN
    RAISE EXCEPTION 'كلمة المرور يجب أن تكون بين 6 و 72 حرفاً أو رقماً';
  END IF;

  UPDATE auth.users
  SET encrypted_password = crypt(p_new_password, gen_salt('bf', 10)),
      updated_at = NOW()
  WHERE id = p_target_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'لم يتم العثور على حساب المستخدم في نظام المصادقة';
  END IF;

  -- Mark password reset alerts for this user as read
  UPDATE public.notifications
  SET is_read = true
  WHERE type = 'password_reset'
    AND related_id = p_target_user_id::TEXT;

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_reset_user_password(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_reset_user_password(UUID, TEXT) TO authenticated;

-- Callable ONLY by Admin to permanently delete a user account (auth + profile)
-- Returns audio storage paths so the client deletes them via Supabase Storage API
DROP FUNCTION IF EXISTS public.admin_delete_user(UUID);
CREATE OR REPLACE FUNCTION public.admin_delete_user(
  p_target_user_id UUID
)
RETURNS TEXT[]
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_caller_role TEXT;
  v_object_paths TEXT[];
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'غير مصرح';
  END IF;

  SELECT role INTO v_caller_role
  FROM public.profiles
  WHERE id = auth.uid() AND is_active = true;

  IF v_caller_role <> 'admin' THEN
    RAISE EXCEPTION 'هذا الإجراء متاح لمدير المنصة فقط';
  END IF;

  IF p_target_user_id = auth.uid() THEN
    RAISE EXCEPTION 'لا يمكنك حذف حسابك الشخصي أثناء تسجيل الدخول';
  END IF;

  WITH paths AS (
    SELECT regexp_replace(audio_url, '^.*/recitations/', '') AS obj_name
    FROM public.submissions
    WHERE student_id = p_target_user_id
      AND audio_url IS NOT NULL AND audio_url <> ''
    UNION
    SELECT regexp_replace(teacher_audio_url, '^.*/recitations/', '') AS obj_name
    FROM public.submissions
    WHERE student_id = p_target_user_id
      AND teacher_audio_url IS NOT NULL AND teacher_audio_url <> ''
  )
  SELECT COALESCE(ARRAY_AGG(obj_name), ARRAY[]::TEXT[]) INTO v_object_paths FROM paths;

  DELETE FROM auth.users WHERE id = p_target_user_id;

  IF NOT FOUND THEN
    DELETE FROM public.profiles WHERE id = p_target_user_id;
  END IF;

  RETURN COALESCE(v_object_paths, ARRAY[]::TEXT[]);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_delete_user(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_delete_user(UUID) TO authenticated;

-- Callable ONLY by Admin to delete a specific submission
-- Returns audio storage paths so the client deletes them via Supabase Storage API
DROP FUNCTION IF EXISTS public.admin_delete_submission(UUID);
CREATE OR REPLACE FUNCTION public.admin_delete_submission(
  p_submission_id UUID
)
RETURNS TEXT[]
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_role TEXT;
  v_sub RECORD;
  v_paths TEXT[] := ARRAY[]::TEXT[];
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'غير مصرح';
  END IF;

  SELECT role INTO v_caller_role
  FROM public.profiles
  WHERE id = auth.uid() AND is_active = true;

  IF v_caller_role <> 'admin' THEN
    RAISE EXCEPTION 'هذا الإجراء متاح لمدير المنصة فقط';
  END IF;

  SELECT id, audio_url, teacher_audio_url INTO v_sub
  FROM public.submissions
  WHERE id = p_submission_id;

  IF v_sub.id IS NULL THEN
    RETURN ARRAY[]::TEXT[];
  END IF;

  IF v_sub.audio_url IS NOT NULL AND v_sub.audio_url <> '' THEN
    v_paths := array_append(v_paths, regexp_replace(v_sub.audio_url, '^.*/recitations/', ''));
  END IF;
  IF v_sub.teacher_audio_url IS NOT NULL AND v_sub.teacher_audio_url <> '' THEN
    v_paths := array_append(v_paths, regexp_replace(v_sub.teacher_audio_url, '^.*/recitations/', ''));
  END IF;

  DELETE FROM public.submissions WHERE id = p_submission_id;
  RETURN v_paths;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_delete_submission(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_delete_submission(UUID) TO authenticated;

-- ============================================================================
-- 8B. DAILY STREAK & REVIEW LOCKING RPCs
-- ============================================================================
CREATE OR REPLACE FUNCTION public.record_daily_activity()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_today DATE := CURRENT_DATE;
  v_last_date DATE;
  v_streak INTEGER;
BEGIN
  IF v_uid IS NULL THEN
    RETURN 0;
  END IF;

  SELECT current_streak, last_activity_date
  INTO v_streak, v_last_date
  FROM public.profiles
  WHERE id = v_uid;

  IF v_last_date = v_today THEN
    RETURN COALESCE(v_streak, 1);
  ELSIF v_last_date = (v_today - INTERVAL '1 day')::DATE THEN
    v_streak := COALESCE(v_streak, 0) + 1;
  ELSE
    v_streak := 1;
  END IF;

  PERFORM set_config('app.bypass_profile_guard', 'true', true);

  UPDATE public.profiles
  SET current_streak = v_streak,
      last_activity_date = v_today
  WHERE id = v_uid;

  RETURN v_streak;
END;
$$;

REVOKE ALL ON FUNCTION public.record_daily_activity() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_daily_activity() TO authenticated;

-- Acquire review lock atomically (succeeds if unlocked, owned by caller, or >20m stale)
CREATE OR REPLACE FUNCTION public.acquire_submission_lock(
  p_submission_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_role TEXT;
  v_name TEXT;
  v_target public.submissions%ROWTYPE;
  v_conflict public.submissions%ROWTYPE;
  v_updated public.submissions%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'غير مصرح';
  END IF;

  SELECT role, full_name INTO v_role, v_name
  FROM public.profiles
  WHERE id = v_uid AND is_active = true;

  IF v_role NOT IN ('supervisor', 'teacher', 'admin') THEN
    RAISE EXCEPTION 'هذا الإجراء متاح للمصححين فقط';
  END IF;

  SELECT * INTO v_target
  FROM public.submissions
  WHERE id = p_submission_id
  FOR UPDATE;

  IF v_target.id IS NULL THEN
    RAISE EXCEPTION 'لم يتم العثور على التسجيل';
  END IF;

  -- Check if ANY submission for this SAME student & lesson is actively locked (<20m) by another Sheikh
  SELECT * INTO v_conflict
  FROM public.submissions
  WHERE student_id = v_target.student_id
    AND lesson_id = v_target.lesson_id
    AND locked_by IS NOT NULL
    AND locked_by <> v_uid
    AND locked_at IS NOT NULL
    AND locked_at >= NOW() - INTERVAL '20 minutes'
  LIMIT 1;

  IF v_conflict.id IS NOT NULL THEN
    RETURN jsonb_build_object(
      'acquired', false,
      'locked_by', v_conflict.locked_by,
      'locked_by_name', v_conflict.locked_by_name,
      'locked_at', v_conflict.locked_at
    );
  END IF;

  UPDATE public.submissions
  SET locked_by = v_uid,
      locked_by_name = v_name,
      locked_at = NOW()
  WHERE id = p_submission_id
  RETURNING * INTO v_updated;

  RETURN jsonb_build_object(
    'acquired', true,
    'locked_by', v_updated.locked_by,
    'locked_by_name', v_updated.locked_by_name,
    'locked_at', v_updated.locked_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.acquire_submission_lock(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.acquire_submission_lock(UUID) TO authenticated;

-- Strict DB-level guard: prevents a second Sheikh from saving a review/grade while another Sheikh holds an active (<20m) lock
CREATE OR REPLACE FUNCTION public.enforce_submission_review_lock()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_conflict_name TEXT;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  IF OLD.locked_by IS NOT NULL
     AND OLD.locked_by <> auth.uid()
     AND OLD.locked_at IS NOT NULL
     AND OLD.locked_at >= NOW() - INTERVAL '20 minutes' THEN
    RAISE EXCEPTION 'هذا التسجيل قيد المراجعة الآن بواسطة الشيخ % ولا يمكن تعديله في نفس الوقت', COALESCE(OLD.locked_by_name, 'آخر');
  END IF;

  SELECT locked_by_name INTO v_conflict_name
  FROM public.submissions
  WHERE student_id = OLD.student_id
    AND lesson_id = OLD.lesson_id
    AND locked_by IS NOT NULL
    AND locked_by <> auth.uid()
    AND locked_at IS NOT NULL
    AND locked_at >= NOW() - INTERVAL '20 minutes'
  LIMIT 1;

  IF v_conflict_name IS NOT NULL THEN
    RAISE EXCEPTION 'هذا الطالب يتم تصحيح تلاوته الآن في هذا الدرس بواسطة الشيخ %', v_conflict_name;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_submission_review_lock ON public.submissions;
CREATE TRIGGER trg_enforce_submission_review_lock
  BEFORE UPDATE ON public.submissions
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_submission_review_lock();

CREATE OR REPLACE FUNCTION public.enforce_grade_review_lock()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_conflict_name TEXT;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT locked_by_name INTO v_conflict_name
  FROM public.submissions
  WHERE student_id = NEW.student_id
    AND lesson_id = NEW.lesson_id
    AND locked_by IS NOT NULL
    AND locked_by <> auth.uid()
    AND locked_at IS NOT NULL
    AND locked_at >= NOW() - INTERVAL '20 minutes'
  LIMIT 1;

  IF v_conflict_name IS NOT NULL THEN
    RAISE EXCEPTION 'لا يمكن حفظ الدرجة لأن الشيخ % يصحح لهذا الطالب في نفس الدرس حالياً', v_conflict_name;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_grade_review_lock ON public.student_grades;
CREATE TRIGGER trg_enforce_grade_review_lock
  BEFORE INSERT OR UPDATE ON public.student_grades
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_grade_review_lock();

-- Release review lock when leaving review without submitting
CREATE OR REPLACE FUNCTION public.release_submission_lock(
  p_submission_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_role TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RETURN false;
  END IF;

  SELECT role INTO v_role FROM public.profiles WHERE id = v_uid;

  UPDATE public.submissions
  SET locked_by = NULL,
      locked_by_name = NULL,
      locked_at = NULL
  WHERE id = p_submission_id
    AND (
      locked_by = v_uid
      OR v_role = 'admin'
      OR locked_at < NOW() - INTERVAL '20 minutes'
    );

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.release_submission_lock(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.release_submission_lock(UUID) TO authenticated;

-- ============================================================================
-- 9. SUPABASE STORAGE BUCKET ('recitations') & POLICIES
-- ============================================================================
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'recitations',
  'recitations',
  false,
  10485760,
  ARRAY['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/wav']
)
ON CONFLICT (id) DO UPDATE
  SET file_size_limit = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "recitations_insert_authenticated" ON storage.objects;
CREATE POLICY "recitations_insert_authenticated"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'recitations'
    AND public.current_user_is_active()
    AND (storage.foldername(name))[1] IN ('students', 'feedback')
    AND (storage.foldername(name))[2] = auth.uid()::TEXT
  );

DROP POLICY IF EXISTS "recitations_select_owner_or_staff" ON storage.objects;
CREATE POLICY "recitations_select_owner_or_staff"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'recitations'
    AND (
      owner = auth.uid()
      OR public.current_user_role() IN ('supervisor', 'teacher', 'admin')
      OR EXISTS (
        SELECT 1
        FROM public.submissions s
        WHERE s.student_id = auth.uid()
          AND (
            s.audio_url = storage.objects.name
            OR s.teacher_audio_url = storage.objects.name
          )
      )
    )
  );

DROP POLICY IF EXISTS "recitations_delete_admin" ON storage.objects;
CREATE POLICY "recitations_delete_admin"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'recitations'
    AND public.current_user_role() IN ('teacher', 'admin')
  );

-- Public storage bucket for Chapter & Lesson cover images
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'covers',
  'covers',
  true,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
ON CONFLICT (id) DO UPDATE
  SET public = true,
      file_size_limit = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "covers_select_all" ON storage.objects;
CREATE POLICY "covers_select_all"
  ON storage.objects FOR SELECT
  TO anon, authenticated
  USING (bucket_id = 'covers');

DROP POLICY IF EXISTS "covers_insert_staff" ON storage.objects;
CREATE POLICY "covers_insert_staff"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'covers'
    AND public.current_user_role() IN ('teacher', 'admin')
    AND public.current_user_is_active()
  );

DROP POLICY IF EXISTS "covers_update_staff" ON storage.objects;
CREATE POLICY "covers_update_staff"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'covers'
    AND public.current_user_role() IN ('teacher', 'admin')
    AND public.current_user_is_active()
  );

DROP POLICY IF EXISTS "covers_delete_staff" ON storage.objects;
CREATE POLICY "covers_delete_staff"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'covers'
    AND public.current_user_role() IN ('teacher', 'admin')
    AND public.current_user_is_active()
  );

-- Public storage bucket for Lesson Attachments (PDFs, Images & Assignment Model Audio)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'lesson_materials',
  'lesson_materials',
  true,
  20971520,
  ARRAY[
    'application/pdf',
    'image/jpeg', 'image/png', 'image/webp', 'image/gif',
    'audio/webm', 'audio/ogg', 'audio/mp4', 'audio/x-m4a', 'audio/mpeg', 'audio/wav', 'audio/aac'
  ]
)
ON CONFLICT (id) DO UPDATE
  SET public = true,
      file_size_limit = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "lesson_materials_select_all" ON storage.objects;
CREATE POLICY "lesson_materials_select_all"
  ON storage.objects FOR SELECT
  TO anon, authenticated
  USING (bucket_id = 'lesson_materials');

DROP POLICY IF EXISTS "lesson_materials_insert_staff" ON storage.objects;
CREATE POLICY "lesson_materials_insert_staff"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'lesson_materials'
    AND public.current_user_role() IN ('teacher', 'admin')
    AND public.current_user_is_active()
  );

DROP POLICY IF EXISTS "lesson_materials_delete_staff" ON storage.objects;
CREATE POLICY "lesson_materials_delete_staff"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'lesson_materials'
    AND public.current_user_role() IN ('teacher', 'admin')
    AND public.current_user_is_active()
  );

-- ============================================================================
-- 10. AUTOMATED 15-DAY AUDIO LIFECYCLE CLEANUP
-- ============================================================================
DROP FUNCTION IF EXISTS public.cleanup_expired_audio();
CREATE OR REPLACE FUNCTION public.cleanup_expired_audio()
RETURNS TEXT[]
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_role TEXT;
  v_object_paths TEXT[];
BEGIN
  IF auth.uid() IS NOT NULL THEN
    SELECT role INTO v_caller_role FROM public.profiles WHERE id = auth.uid();
    IF v_caller_role NOT IN ('teacher', 'admin') THEN
      RAISE EXCEPTION 'Unauthorized: only teacher or admin can trigger cleanup';
    END IF;
  END IF;

  WITH target_rows AS (
    SELECT id, audio_url, teacher_audio_url
    FROM public.submissions
    WHERE status IN ('approved', 'needs_revision')
      AND audio_expired = false
      AND reviewed_at IS NOT NULL
      AND reviewed_at < NOW() - INTERVAL '15 days'
  ),
  paths AS (
    SELECT regexp_replace(audio_url, '^.*/recitations/', '') AS obj_name
    FROM target_rows
    WHERE audio_url IS NOT NULL AND audio_url <> ''
    UNION
    SELECT regexp_replace(teacher_audio_url, '^.*/recitations/', '') AS obj_name
    FROM target_rows
    WHERE teacher_audio_url IS NOT NULL AND teacher_audio_url <> ''
  )
  SELECT COALESCE(ARRAY_AGG(obj_name), ARRAY[]::TEXT[]) INTO v_object_paths FROM paths;

  UPDATE public.submissions
  SET audio_url = NULL,
      teacher_audio_url = NULL,
      audio_expired = true
  WHERE status IN ('approved', 'needs_revision')
    AND audio_expired = false
    AND reviewed_at IS NOT NULL
    AND reviewed_at < NOW() - INTERVAL '15 days';

  RETURN COALESCE(v_object_paths, ARRAY[]::TEXT[]);
END;
$$;

REVOKE ALL ON FUNCTION public.cleanup_expired_audio() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cleanup_expired_audio() TO authenticated;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'pg_cron') THEN
    CREATE EXTENSION IF NOT EXISTS pg_cron;
    IF EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'schedule' AND pronamespace = 'cron'::regnamespace) THEN
      PERFORM cron.unschedule('purge-old-recitations')
      WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'purge-old-recitations');

      PERFORM cron.schedule(
        'purge-old-recitations',
        '0 3 * * *',
        'SELECT public.cleanup_expired_audio();'
      );
    END IF;
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'pg_cron scheduling skipped: %. Fallback RPC cleanup remains active.', SQLERRM;
END;
$$;

-- ============================================================================
-- 11. SEED DEFAULT CHAPTER ("التجويد") & 3 AUTHENTIC LESSONS (Idempotent)
-- ============================================================================
INSERT INTO public.chapters (sort_order, title, description)
SELECT 1, 'التجويد', 'الأحكام الأساسية لتلاوة القرآن الكريم: النون الساكنة والتنوين والميم الساكنة والقلقلة.'
WHERE NOT EXISTS (SELECT 1 FROM public.chapters);

DO $$
DECLARE
  v_tajweed_chapter_id UUID;
BEGIN
  SELECT id INTO v_tajweed_chapter_id
  FROM public.chapters
  ORDER BY sort_order ASC, created_at ASC
  LIMIT 1;

  IF NOT EXISTS (SELECT 1 FROM public.lessons LIMIT 1) THEN
    INSERT INTO public.lessons (chapter_id, level_order, title, description, video_url, quran_text, tajweed_rules_summary)
    VALUES
      (
        v_tajweed_chapter_id,
        1,
        'الدرس الأول: الإظهار الحلقي والإدغام للنون الساكنة والتنوين',
        'تعلّم كيفية النطق الصحيح بالنون الساكنة والتنوين عند التقائهما بحروف الحلق الستة أو حروف الإدغام المجموعة في كلمة (يرملون).',
        'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
        E'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ\nإِذَا زُلْزِلَتِ الْأَرْضُ زِلْزَالَهَا ﴿١﴾ وَأَخْرَجَتِ الْأَرْضُ أَثْقَالَهَا ﴿٢﴾ وَقَالَ الْإِنسَانُ مَا لَهَا ﴿٣﴾ يَوْمَئِذٍ تُحَدِّثُ أَخْبَارَهَا ﴿٤﴾ بِأَنَّ رَبَّكَ أَوْحَىٰ لَهَا ﴿٥﴾ يَوْمَئِذٍ يَصْدُرُ النَّاسُ أَشْتَاتًا لِّيُرَوْا أَعْمَالَهُمْ ﴿٦﴾ فَمَن يَعْمَلْ مِثْقَالَ ذَرَّةٍ خَيْرًا يَرَهُ ﴿٧﴾ وَمَن يَعْمَلْ مِثْقَالَ ذَرَّةٍ شَرًّا يَرَهُ ﴿٨﴾',
        E'• الإظهار الحلقي: إخراج النون الساكنة أو التنوين من مخرجها بدون غنة زائدة إذا أتى بعدها أحد حروف الحلق (ء هـ ع ح غ خ)، مثل: (ذَرَّةٍ خَيْرًا).\n• الإدغام بغنة: إدخال النون الساكنة أو التنوين في أحد حروف (ينمو) مع غنة بمقدار حركتين، مثل: (فَمَن يَعْمَلْ) و(خَيْرًا يَرَهُ).\n• الإدغام بغير غنة: عند حرفي (اللام والراء)، مثل: (أَشْتَاتًا لِّيُرَوْا).'
      ),
      (
        v_tajweed_chapter_id,
        2,
        'الدرس الثاني: الإقلاب والإخفاء الحقيقي',
        'إتقان قلب النون الساكنة أو التنوين ميماً مخفاة بغنة عند الباء، ومراعاة الإخفاء الحقيقي عند باقي حروف الهجاء الخمسة عشر.',
        'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
        E'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ\nهَلْ أَتَاكَ حَدِيثُ الْغَاشِيَةِ ﴿١﴾ وُجُوهٌ يَوْمَئِذٍ خَاشِعَةٌ ﴿٢﴾ عَامِلَةٌ نَّاصِبَةٌ ﴿٣﴾ تَصْلَىٰ نَارًا حَامِيَةً ﴿٤﴾ تُسْقَىٰ مِنْ عَيْنٍ آنِيَةٍ ﴿٥﴾ لَّيْسَ لَهُمْ طَعَامٌ إِلَّا مِن ضَرِيعٍ ﴿٦﴾ لَّا يُسْمِنُ وَلَا يُغْنِي مِن جُوعٍ ﴿٧﴾',
        E'• الإقلاب: قلب النون الساكنة أو التنوين ميماً مخفاة مع غنة حركتين إذا جاء بعدها حرف الباء (ب)، مع تلامس لطيف للشفتين دون كزّ.\n• الإخفاء الحقيقي: حالة وسط بين الإظهار والإدغام مع بقاء الغنة بمقدار حركتين عند ١٥ حرفاً، مثل: (مِن ضَرِيعٍ) بغنة مفخمة، و(مِن جُوعٍ) بغنة مرققة.\n• انتبه لتفخيم غنة الإخفاء إذا تبعها حرف استعلاء مثل (ض، ص، ط، ظ، ق).'
      ),
      (
        v_tajweed_chapter_id,
        3,
        'الدرس الثالث: أحكام الميم الساكنة والقلقلة',
        'ضبط الإخفاء الشفوي والإدغام الشفوي والإظهار الشفوي للميم الساكنة، مع تطبيق مراتب القلقلة في حروف (قطب جد).',
        'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
        E'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ\nأَلَمْ تَرَ كَيْفَ فَعَلَ رَبُّكَ بِأَصْحَابِ الْفِيلِ ﴿١﴾ أَلَمْ يَجْعَلْ كَيْدَهُمْ فِي تَضْلِيلٍ ﴿٢﴾ وَأَرْسَلَ عَلَيْهِمْ طَيْرًا أَبَابِيلَ ﴿٣﴾ تَرْمِيهِم بِحِجَارَةٍ مِّن سِجِّيلٍ ﴿٤﴾ فَجَعَلَهُمْ كَعَصْفٍ مَّأْكُولٍ ﴿٥﴾',
        E'• الإخفاء الشفوي: إخفاء الميم الساكنة بغنة حركتين إذا أتى بعدها حرف الباء، مثل: (تَرْمِيهِم بِحِجَارَةٍ).\n• الإظهار الشفوي: إظهار الميم الساكنة عند باقي الحروف غير (ب، م)، ويكون أشد إظهاراً عند الفاء والواو، مثل: (كَيْدَهُمْ فِي).\n• القلقلة: اضطراب المخرج عند النطق بأحد حروف (ق ط ب ج د) حال سكونها، مثل: (يَجْعَلْ) قلقلة صغرى.'
      );
  ELSE
    -- Attach any existing lessons without a chapter to the default Tajweed chapter
    UPDATE public.lessons
    SET chapter_id = v_tajweed_chapter_id
    WHERE chapter_id IS NULL;
  END IF;
END;
$$;

-- ============================================================================
-- 12. SECURITY & ADMIN SETUP NOTES (Run in Supabase SQL Editor)
-- ============================================================================
-- 1) لترقية حسابك المسجل إلى مدير المنصة (Admin)، نفّذ الاستعلام التالي في SQL Editor فقط:
-- UPDATE public.profiles SET role = 'admin' WHERE phone = '<رقم_الموبايل_الخاص_بك>';
--
-- 2) التحقق من تشفير كلمات المرور (Bcrypt Hashing $2a$10$...):
-- لا تُحفظ أي كلمة مرور كنص عادي إطلاقاً؛ بل تُشفّر تلقائياً بخوارزمية Bcrypt مع Salt عشوائي في auth.users:
-- SELECT id, encrypted_password FROM auth.users LIMIT 5;

-- ============================================================================
-- 13. GENDER SEGREGATION MIGRATION (Male Sheikhs / Female Teachers Routing)
-- ============================================================================
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS gender TEXT NOT NULL DEFAULT 'male'
  CHECK (gender IN ('male', 'female'));

CREATE INDEX IF NOT EXISTS idx_profiles_gender_role
  ON public.profiles (role, gender);
