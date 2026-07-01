-- ════════════════════════════════════════════════════════════════════════════
-- Row Level Security. With 10k+ students sharing one DB, RLS is the access wall.
--
-- Model:
--   • teachers own courses (full control over their courses + nested rows)
--   • students read content for courses they're enrolled in
--   • students read/write only their OWN progress
--   • the backend service-role key bypasses RLS (used by server for ingest/admin)
-- ════════════════════════════════════════════════════════════════════════════

alter table profiles          enable row level security;
alter table courses           enable row level security;
alter table enrollments       enable row level security;
alter table lessons           enable row level security;
alter table materials         enable row level security;
alter table chunks            enable row level security;
alter table assignments       enable row level security;
alter table student_progress  enable row level security;

-- Helper: is the current user a teacher of this course?
create or replace function is_course_teacher(p_course uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from courses c where c.id = p_course and c.teacher_id = auth.uid());
$$;

-- Helper: is the current user enrolled in this course?
create or replace function is_enrolled(p_course uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from enrollments e
                 where e.course_id = p_course and e.student_id = auth.uid());
$$;

-- ─── profiles ───────────────────────────────────────────────────────────────
drop policy if exists profiles_self_read on profiles;
create policy profiles_self_read on profiles for select
  using (true);                                   -- names are readable to peers
drop policy if exists profiles_self_write on profiles;
create policy profiles_self_write on profiles for update
  using (id = auth.uid()) with check (id = auth.uid());

-- ─── courses ────────────────────────────────────────────────────────────────
drop policy if exists courses_read on courses;
create policy courses_read on courses for select
  using (teacher_id = auth.uid() or is_enrolled(id) or is_active);
drop policy if exists courses_teacher_all on courses;
create policy courses_teacher_all on courses for all
  using (teacher_id = auth.uid()) with check (teacher_id = auth.uid());

-- ─── enrollments ────────────────────────────────────────────────────────────
drop policy if exists enroll_read on enrollments;
create policy enroll_read on enrollments for select
  using (student_id = auth.uid() or is_course_teacher(course_id));
drop policy if exists enroll_self on enrollments;       -- students self-enroll
create policy enroll_self on enrollments for insert
  with check (student_id = auth.uid() or is_course_teacher(course_id));
drop policy if exists enroll_delete on enrollments;
create policy enroll_delete on enrollments for delete
  using (student_id = auth.uid() or is_course_teacher(course_id));

-- ─── lessons / materials / assignments: read if teacher or enrolled ─────────
drop policy if exists lessons_read on lessons;
create policy lessons_read on lessons for select
  using (is_course_teacher(course_id) or is_enrolled(course_id));
drop policy if exists lessons_write on lessons;
create policy lessons_write on lessons for all
  using (is_course_teacher(course_id)) with check (is_course_teacher(course_id));

drop policy if exists materials_read on materials;
create policy materials_read on materials for select
  using (course_id is null or is_course_teacher(course_id) or is_enrolled(course_id));
drop policy if exists materials_write on materials;
create policy materials_write on materials for all
  using (course_id is null or is_course_teacher(course_id))
  with check (course_id is null or is_course_teacher(course_id));

drop policy if exists assign_read on assignments;
create policy assign_read on assignments for select
  using (is_course_teacher(course_id) or is_enrolled(course_id));
drop policy if exists assign_write on assignments;
create policy assign_write on assignments for all
  using (is_course_teacher(course_id)) with check (is_course_teacher(course_id));

-- ─── chunks: read if teacher/enrolled; writes via service role only ──────────
drop policy if exists chunks_read on chunks;
create policy chunks_read on chunks for select
  using (course_id is null or is_course_teacher(course_id) or is_enrolled(course_id));

-- ─── student_progress: each student owns their rows; teachers read course rows
drop policy if exists progress_self on student_progress;
create policy progress_self on student_progress for all
  using (student_id = auth.uid()) with check (student_id = auth.uid());
drop policy if exists progress_teacher_read on student_progress;
create policy progress_teacher_read on student_progress for select
  using (student_id = auth.uid()
         or exists (select 1 from assignments a
                    where a.id = assignment_id and is_course_teacher(a.course_id)));
