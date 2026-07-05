-- ════════════════════════════════════════════════════════════════════════════
-- 0005: Dars muddatlari (deadline) + E'lonlar (announcements)
-- Qo'lda ishga tushirish: Supabase Dashboard → SQL Editor → paste & Run.
-- 0001..0004 dan keyin ishga tushiriladi (is_course_teacher/is_enrolled kerak).
-- ════════════════════════════════════════════════════════════════════════════

-- ─── Dars muddati ────────────────────────────────────────────────────────────
-- due_at lessons jadvalida turadi (assignments emas): assignmentlar AI
-- regeneratsiyasida o'chirilib qayta yaratiladi, lessons barqaror.
alter table lessons add column if not exists due_at timestamptz;

create index if not exists idx_lessons_due
  on lessons(course_id, due_at) where due_at is not null;

-- RLS o'zgarishi kerak emas: lessons_write (is_course_teacher) update'ni,
-- lessons_read (is_enrolled) esa talabaning due_at ko'rishini qoplaydi.

-- ─── E'lonlar ────────────────────────────────────────────────────────────────
create table if not exists announcements (
  id         uuid primary key default gen_random_uuid(),
  course_id  uuid not null references courses(id) on delete cascade,
  teacher_id uuid not null references profiles(id) on delete cascade,
  title      text,
  body       text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_announcements_course
  on announcements(course_id, created_at desc);

alter table announcements enable row level security;

drop policy if exists ann_read on announcements;
create policy ann_read on announcements for select
  using (is_course_teacher(course_id) or is_enrolled(course_id));

drop policy if exists ann_teacher_write on announcements;
create policy ann_teacher_write on announcements for all
  using (is_course_teacher(course_id))
  with check (is_course_teacher(course_id) and teacher_id = auth.uid());
