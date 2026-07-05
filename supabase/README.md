# Supabase setup (Phase 2 — shared persistence)

This is what makes the teacher→student pipeline actually work across devices for
10k+ students. Until it's configured the app runs client-only (Dexie, per-browser).

## One-time setup (~5 min)

1. Create a free project at https://supabase.com → New Project.
2. Open **SQL Editor** → run, in order:
   - `migrations/0001_init.sql`  (tables, pgvector, RAG RPC)
   - `migrations/0002_rls.sql`   (row-level security)
   - `migrations/0003_enroll_code.sql` (course join codes)
   - `migrations/0004_user_stats.sql`  (shared XP/streak for leaderboard)
   - `migrations/0005_deadlines_announcements.sql` (lesson due dates + announcements)
3. Project Settings → API → copy:
   - **Project URL**, **anon public key**, **service_role key**
4. Put them in `.env`:
   ```
   # backend (server-side)
   SUPABASE_URL="https://xxxx.supabase.co"
   SUPABASE_SERVICE_ROLE_KEY="eyJ...service_role..."
   # frontend (browser — safe, RLS protects data)
   VITE_SUPABASE_URL="https://xxxx.supabase.co"
   VITE_SUPABASE_ANON_KEY="eyJ...anon..."
   ```
5. (Optional) Storage: create a bucket `materials` for original PDF/DOCX files.

Verify: `GET /api/data/status` → `{ "supabase": true }`.

## Data model

```
auth.users ─1:1─ profiles(role: student|teacher|admin)
profiles ─< courses ─< lessons ─< assignments(content_json)
                   └─< materials ─< chunks(embedding vector768)
courses ─< enrollments >─ profiles(students)
assignments ─< student_progress >─ profiles
```

## Access rules (RLS)
- Teachers fully control their own courses + nested rows.
- Students read content for courses they're enrolled in; read/write only their own progress.
- `chunks` writes go through the backend service role (`/api/data/materials/ingest`).
- RAG search: client embeds the query via `/api/embed`, then calls the
  `match_chunks(query_embedding, course_id, k)` RPC (RLS-scoped).

## What the backend vs client does
- **Backend** (service role): material ingestion (chunk → embed → store), JWT verify.
- **Client** (anon key + RLS): course/lesson/assignment CRUD, enrollments, progress,
  and `match_chunks` RAG retrieval — all directly via `supabase-js`.
