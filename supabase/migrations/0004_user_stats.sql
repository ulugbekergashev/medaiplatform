-- ════════════════════════════════════════════════════════════════════════════
-- Shared gamification stats — lets a real leaderboard exist.
-- Source of truth for "what am I assigned" stays Supabase; XP/streak stay
-- Dexie-first for instant local UI, but are also mirrored here so students in
-- the same course can see each other's rank.
-- ════════════════════════════════════════════════════════════════════════════

create table if not exists user_stats (
  user_id       uuid primary key references profiles(id) on delete cascade,
  total_xp      int not null default 0,
  level         int not null default 1,
  streak        int not null default 0,
  last_activity timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

alter table user_stats enable row level security;

drop policy if exists user_stats_read on user_stats;
create policy user_stats_read on user_stats for select
  using (true); -- leaderboard needs peers' XP/streak; names are already public via profiles

drop policy if exists user_stats_write on user_stats;
create policy user_stats_write on user_stats for insert
  with check (user_id = auth.uid());
drop policy if exists user_stats_update on user_stats;
create policy user_stats_update on user_stats for update
  using (user_id = auth.uid()) with check (user_id = auth.uid());

drop trigger if exists trg_user_stats_touch on user_stats;
create trigger trg_user_stats_touch before update on user_stats
  for each row execute function touch_updated_at();
