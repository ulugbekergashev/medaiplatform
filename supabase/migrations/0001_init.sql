-- ════════════════════════════════════════════════════════════════════════════
-- MedAI Learning Platform — initial schema (Phase 2)
-- Postgres + Supabase Auth + pgvector. Designed for 10,000+ students.
--
-- Apply: Supabase Dashboard → SQL Editor → paste & run, OR `supabase db push`.
-- Idempotent-ish: uses IF NOT EXISTS where practical.
-- ════════════════════════════════════════════════════════════════════════════

create extension if not exists "pgcrypto";   -- gen_random_uuid()
create extension if not exists "vector";     -- pgvector embeddings

-- ─── Profiles (1:1 with auth.users) ─────────────────────────────────────────
create table if not exists profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  full_name   text,
  role        text not null default 'student' check (role in ('student','teacher','admin')),
  university   text,
  specialty    text,
  created_at  timestamptz not null default now()
);

-- Auto-create a profile row when a new auth user signs up.
create or replace function handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, role)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', ''),
          coalesce(new.raw_user_meta_data->>'role', 'student'))
  on conflict (id) do nothing;
  return new;
end; $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users for each row execute function handle_new_user();

-- ─── Courses ─────────────────────────────────────────────────────────────────
create table if not exists courses (
  id          uuid primary key default gen_random_uuid(),
  teacher_id  uuid not null references profiles(id) on delete cascade,
  title       text not null,
  subject     text not null,
  description text,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists idx_courses_teacher on courses(teacher_id);
create index if not exists idx_courses_active  on courses(is_active) where is_active;

-- ─── Enrollments (which students belong to a course) ─────────────────────────
create table if not exists enrollments (
  id          uuid primary key default gen_random_uuid(),
  course_id   uuid not null references courses(id) on delete cascade,
  student_id  uuid not null references profiles(id) on delete cascade,
  enrolled_at timestamptz not null default now(),
  unique (course_id, student_id)
);
create index if not exists idx_enroll_student on enrollments(student_id);
create index if not exists idx_enroll_course  on enrollments(course_id);

-- ─── Lessons ─────────────────────────────────────────────────────────────────
create table if not exists lessons (
  id          uuid primary key default gen_random_uuid(),
  course_id   uuid not null references courses(id) on delete cascade,
  title       text not null,
  topic       text,
  description text,
  order_index int not null default 0,
  created_at  timestamptz not null default now()
);
create index if not exists idx_lessons_course on lessons(course_id, order_index);

-- ─── Materials (uploaded sources; full_text in DB, file in Storage) ─────────
create table if not exists materials (
  id          uuid primary key default gen_random_uuid(),
  course_id   uuid references courses(id) on delete cascade,
  lesson_id   uuid references lessons(id) on delete set null,
  uploaded_by uuid references profiles(id) on delete set null,
  title       text not null,
  type        text not null default 'text' check (type in ('pdf','docx','url','text')),
  source_url  text,
  storage_path text,                 -- Supabase Storage object path (original file)
  full_text   text not null default '',
  created_at  timestamptz not null default now()
);
create index if not exists idx_materials_course on materials(course_id);
create index if not exists idx_materials_lesson on materials(lesson_id);

-- ─── Chunks + embeddings (RAG over pgvector) ────────────────────────────────
-- 768-dim = Google gemini-embedding-001 with outputDimensionality=768.
create table if not exists chunks (
  id          bigint generated always as identity primary key,
  material_id uuid not null references materials(id) on delete cascade,
  course_id   uuid references courses(id) on delete cascade,
  page        int,
  text        text not null,
  token_count int,
  embedding   vector(768)
);
create index if not exists idx_chunks_material on chunks(material_id);
create index if not exists idx_chunks_course   on chunks(course_id);
-- ANN index for cosine similarity search (build after bulk load for best results).
create index if not exists idx_chunks_embedding on chunks
  using hnsw (embedding vector_cosine_ops);

-- ─── Assignments (AI-generated study content attached to a lesson) ───────────
create table if not exists assignments (
  id          uuid primary key default gen_random_uuid(),
  course_id   uuid not null references courses(id) on delete cascade,
  lesson_id   uuid references lessons(id) on delete cascade,
  material_id uuid references materials(id) on delete set null,
  title       text not null,
  type        text not null check (type in
    ('flashcards','quiz','mindmap','podcast','patient','presentation','clinical')),
  content_json jsonb not null,
  order_index int not null default 0,
  created_at  timestamptz not null default now()
);
create index if not exists idx_assign_course on assignments(course_id);
create index if not exists idx_assign_lesson on assignments(lesson_id, order_index);

-- ─── Student progress (per student, per assignment) ─────────────────────────
create table if not exists student_progress (
  id            uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references assignments(id) on delete cascade,
  student_id    uuid not null references profiles(id) on delete cascade,
  status        text not null default 'not_started'
                check (status in ('not_started','in_progress','completed')),
  quiz_score    int,
  cards_studied int,
  started_at    timestamptz,
  completed_at  timestamptz,
  updated_at    timestamptz not null default now(),
  unique (assignment_id, student_id)
);
create index if not exists idx_progress_student on student_progress(student_id);
create index if not exists idx_progress_assign  on student_progress(assignment_id);

-- ─── RAG similarity search RPC (callable from client with anon key under RLS) ─
create or replace function match_chunks(
  query_embedding vector(768),
  p_course_id     uuid,
  match_count     int default 6
)
returns table (id bigint, material_id uuid, page int, text text, similarity float)
language sql stable as $$
  select c.id, c.material_id, c.page, c.text,
         1 - (c.embedding <=> query_embedding) as similarity
  from chunks c
  where c.embedding is not null
    and (p_course_id is null or c.course_id = p_course_id)
  order by c.embedding <=> query_embedding
  limit match_count;
$$;

-- updated_at touch trigger
create or replace function touch_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end; $$;
drop trigger if exists trg_courses_touch on courses;
create trigger trg_courses_touch before update on courses
  for each row execute function touch_updated_at();
drop trigger if exists trg_progress_touch on student_progress;
create trigger trg_progress_touch before update on student_progress
  for each row execute function touch_updated_at();
