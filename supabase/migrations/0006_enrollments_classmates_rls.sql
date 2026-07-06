-- ════════════════════════════════════════════════════════════════════════════
-- 0006: Let enrolled students see their classmates' enrollment rows.
--
-- Bug: enroll_read only allowed a student to see their OWN row
-- (student_id = auth.uid()) or a teacher to see their course's rows. That made
-- the cohort leaderboard (getCohortLeaderboard) always resolve to a peer group
-- of exactly 1 (the caller) — a student could never discover classmates,
-- since the query that finds "who else is in course X" was blocked by RLS
-- before it could return any other student's row.
--
-- Fix: also allow read when the caller is enrolled in the same course
-- (is_enrolled(course_id)) — i.e. classmates can see each other's enrollment,
-- which is exactly what a "guruh" (cohort) roster/leaderboard needs. This does
-- not expose anything beyond "who is in this course" — no grades or personal
-- data live on this table.
-- ════════════════════════════════════════════════════════════════════════════

drop policy if exists enroll_read on enrollments;
create policy enroll_read on enrollments for select
  using (student_id = auth.uid() or is_course_teacher(course_id) or is_enrolled(course_id));
