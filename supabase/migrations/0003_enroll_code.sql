-- ════════════════════════════════════════════════════════════════════════════
-- Enrollment via join code.
-- Students no longer see every active course — they join a specific course by
-- entering a 6-char code the teacher shares (e.g. in class or via chat).
-- ════════════════════════════════════════════════════════════════════════════

alter table courses add column if not exists join_code text;

create or replace function generate_join_code()
returns text language plpgsql as $$
declare
  chars text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; -- no O/0/I/1 (visually ambiguous)
  code text;
  taken boolean;
begin
  loop
    code := '';
    for i in 1..6 loop
      code := code || substr(chars, floor(random() * length(chars) + 1)::int, 1);
    end loop;
    select exists(select 1 from courses where join_code = code) into taken;
    if not taken then
      return code;
    end if;
  end loop;
end; $$;

create or replace function set_join_code()
returns trigger language plpgsql as $$
begin
  if new.join_code is null then
    new.join_code := generate_join_code();
  end if;
  return new;
end; $$;

drop trigger if exists trg_courses_join_code on courses;
create trigger trg_courses_join_code before insert on courses
  for each row execute function set_join_code();

-- Backfill any pre-existing rows created before this migration.
update courses set join_code = generate_join_code() where join_code is null;

alter table courses alter column join_code set not null;
create unique index if not exists idx_courses_join_code on courses(join_code);
