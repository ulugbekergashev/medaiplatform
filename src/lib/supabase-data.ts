/**
 * Supabase data layer — types + CRUD helpers used across ProfessorPanel,
 * CoursesListPage, CourseView, LessonView.
 */
import { supabase } from '../services/supabase';

// ─── Types ───────────────────────────────────────────────────────────────────

export type AssignmentType =
  | 'flashcards'
  | 'quiz'
  | 'podcast'
  | 'clinical'
  | 'presentation'
  | 'mindmap'
  | 'patient';

export interface SupaCourse {
  id: string;
  title: string;
  subject: string;
  description?: string;
  teacher_id: string;
  is_active: boolean;
  join_code: string;
  created_at: string;
}

export interface SupaLesson {
  id: string;
  course_id: string;
  title: string;
  topic: string;
  order_index: number;
  description?: string;
  due_at?: string | null; // 0005 migratsiyasidan keyin mavjud; undefined bo'lsa chip chiqmaydi
  created_at: string;
}

export interface SupaAnnouncement {
  id: string;
  course_id: string;
  teacher_id: string;
  title: string | null;
  body: string;
  created_at: string;
  courseTitle?: string; // join orqali to'ldiriladi
}

export interface SupaAssignment {
  id: string;
  course_id: string;
  lesson_id: string;
  material_id?: string;
  title: string;
  type: AssignmentType;
  content_json: any;  // already-parsed JSONB from Supabase
  order_index: number;
  assigned_at: string;
}

export interface SupaMaterial {
  id: string;
  course_id: string;
  lesson_id?: string;
  title: string;
  type: 'pdf' | 'docx' | 'url' | 'text';
  full_text: string;
  source_url?: string;
  created_at: string;
}

export interface SupaProgress {
  id: string;
  assignment_id: string;
  student_id: string;
  status: 'not_started' | 'in_progress' | 'completed';
  quiz_score?: number;
  cards_studied?: number;
  started_at?: string;
  completed_at?: string;
}

// ─── Course CRUD ─────────────────────────────────────────────────────────────

export async function getCourses(teacherId: string): Promise<SupaCourse[]> {
  if (!supabase) return [];
  const { data } = await supabase
    .from('courses')
    .select('*')
    .eq('teacher_id', teacherId)
    .order('created_at', { ascending: false });
  return data || [];
}

/** Courses the student is actually enrolled in (via `enrollments`) — not every active course. */
export async function getEnrolledCourses(studentId: string): Promise<SupaCourse[]> {
  if (!supabase) return [];
  const { data } = await supabase
    .from('enrollments')
    .select('course:courses(*)')
    .eq('student_id', studentId);
  return (data || [])
    .map((row: any) => row.course as SupaCourse)
    .filter((c): c is SupaCourse => Boolean(c));
}

/** Join a course via its 6-char join code (case-insensitive). */
export async function enrollByCode(studentId: string, code: string): Promise<SupaCourse> {
  if (!supabase) throw new Error('Supabase sozlanmagan');
  const normalized = code.trim().toUpperCase();
  const { data: course, error: findErr } = await supabase
    .from('courses')
    .select('*')
    .eq('join_code', normalized)
    .eq('is_active', true)
    .maybeSingle();
  if (findErr) throw findErr;
  if (!course) throw new Error("Bu kod bo'yicha kurs topilmadi");

  const { error: enrollErr } = await supabase
    .from('enrollments')
    .insert({ course_id: course.id, student_id: studentId });
  if (enrollErr && enrollErr.code !== '23505') throw enrollErr; // 23505 = already enrolled, ignore
  return course;
}

export interface CourseProgressSummary extends SupaCourse {
  lessonCount: number;
  total: number;
  completed: number;
  pct: number;
}

export interface StudentDashboardData {
  courses: CourseProgressSummary[];
  totalAssignments: number;
  completedCount: number;
  inProgressCount: number;
}

const EMPTY_DASHBOARD: StudentDashboardData = {
  courses: [], totalAssignments: 0, completedCount: 0, inProgressCount: 0,
};

/**
 * Everything the student Dashboard/Analytics need in one round trip:
 * enrolled courses + per-course lesson/assignment/progress counts.
 * Source of truth for "what am I assigned / how far am I" is always Supabase —
 * Dexie is reserved for device-local gamification (XP/streak) and FSRS state.
 */
export async function getStudentDashboardData(studentId: string): Promise<StudentDashboardData> {
  if (!supabase) return EMPTY_DASHBOARD;
  const courses = await getEnrolledCourses(studentId);
  if (courses.length === 0) return EMPTY_DASHBOARD;
  const courseIds = courses.map(c => c.id);

  const [{ data: lessons }, { data: assignments }, { data: progress }] = await Promise.all([
    supabase.from('lessons').select('id, course_id').in('course_id', courseIds),
    supabase.from('assignments').select('id, course_id, content_json').in('course_id', courseIds),
    supabase.from('student_progress').select('assignment_id, status').eq('student_id', studentId),
  ]);

  const statusByAssignment = new Map<string, string>(
    (progress || []).map((p: any) => [p.assignment_id, p.status])
  );

  let totalAssignments = 0, completedCount = 0, inProgressCount = 0;
  const courseSummaries: CourseProgressSummary[] = courses.map(course => {
    const lessonCount = (lessons || []).filter((l: any) => l.course_id === course.id).length;
    const courseAssignments = (assignments || []).filter(
      (a: any) => a.course_id === course.id && !a.content_json?._placeholder
    );
    const completed = courseAssignments.filter((a: any) => statusByAssignment.get(a.id) === 'completed').length;
    const inProgress = courseAssignments.filter((a: any) => statusByAssignment.get(a.id) === 'in_progress').length;
    totalAssignments += courseAssignments.length;
    completedCount += completed;
    inProgressCount += inProgress;
    return {
      ...course,
      lessonCount,
      total: courseAssignments.length,
      completed,
      pct: courseAssignments.length > 0 ? Math.round((completed / courseAssignments.length) * 100) : 0,
    };
  });

  return { courses: courseSummaries, totalAssignments, completedCount, inProgressCount };
}

export interface RecentCompletion {
  assignmentId: string;
  title: string;
  type: string;
  quizScore?: number;
  completedAt: number; // unix ms
}

export interface StudentActivitySummary {
  completedCount: number;
  quizAvg: number;
  quizCount: number;
  recent: RecentCompletion[];
}

const EMPTY_ACTIVITY: StudentActivitySummary = { completedCount: 0, quizAvg: 0, quizCount: 0, recent: [] };

/** Quiz average + recent completions for the Analytics page — all from Supabase (shared progress). */
export async function getStudentActivitySummary(
  studentId: string, recentLimit = 5,
): Promise<StudentActivitySummary> {
  if (!supabase) return EMPTY_ACTIVITY;

  const { data: progress } = await supabase
    .from('student_progress')
    .select('assignment_id, quiz_score, completed_at')
    .eq('student_id', studentId)
    .eq('status', 'completed')
    .order('completed_at', { ascending: false });

  const rows = progress || [];
  if (rows.length === 0) return EMPTY_ACTIVITY;

  const withScore = rows.filter((r: any) => r.quiz_score !== null && r.quiz_score !== undefined);
  const quizAvg = withScore.length > 0
    ? Math.round(withScore.reduce((s: number, r: any) => s + r.quiz_score, 0) / withScore.length)
    : 0;

  const recentRows = rows.slice(0, recentLimit);
  const recentIds = recentRows.map((r: any) => r.assignment_id);
  const { data: assignments } = recentIds.length > 0
    ? await supabase.from('assignments').select('id, title, type').in('id', recentIds)
    : { data: [] as any[] };
  const byId = new Map((assignments || []).map((a: any) => [a.id, a]));

  const recent: RecentCompletion[] = recentRows.map((r: any) => ({
    assignmentId: r.assignment_id,
    title: byId.get(r.assignment_id)?.title || 'Topshiriq',
    type: byId.get(r.assignment_id)?.type || '',
    quizScore: r.quiz_score ?? undefined,
    completedAt: r.completed_at ? new Date(r.completed_at).getTime() : Date.now(),
  }));

  return { completedCount: rows.length, quizAvg, quizCount: withScore.length, recent };
}

/** Progress for a single course (used where a full dashboard fetch would be overkill). */
export async function getCourseProgressForStudent(
  studentId: string, courseId: string,
): Promise<{ completed: number; total: number; pct: number }> {
  if (!supabase) return { completed: 0, total: 0, pct: 0 };
  const { data: assignments } = await supabase
    .from('assignments')
    .select('id, content_json')
    .eq('course_id', courseId);
  const valid = (assignments || []).filter((a: any) => !a.content_json?._placeholder);
  if (valid.length === 0) return { completed: 0, total: 0, pct: 0 };
  const ids = valid.map((a: any) => a.id);
  const { data: progress } = await supabase
    .from('student_progress')
    .select('assignment_id, status')
    .eq('student_id', studentId)
    .in('assignment_id', ids);
  const completed = (progress || []).filter((p: any) => p.status === 'completed').length;
  return { completed, total: valid.length, pct: Math.round((completed / valid.length) * 100) };
}

// ─── Bugun (Today) plan ──────────────────────────────────────────────────────

export interface TodayLessonTask {
  lessonId: string;
  courseId: string;
  lessonTitle: string;
  courseTitle: string;
  dueAt: string | null;
  total: number;
  completed: number;
  inProgress: number;
}

export interface TodayPlan {
  deadlines: TodayLessonTask[];
  continueLessons: TodayLessonTask[];
}

const EMPTY_TODAY: TodayPlan = { deadlines: [], continueLessons: [] };

/**
 * "Bugun" ekrani uchun vazifalar: muddati yaqin darslar + davom ettiriladigan
 * darslar. getStudentDashboardData bilan bir xil batch pattern, lekin dars
 * darajasida aggregatsiya qiladi.
 */
export async function getTodayPlan(studentId: string): Promise<TodayPlan> {
  if (!supabase) return EMPTY_TODAY;
  const courses = await getEnrolledCourses(studentId);
  if (courses.length === 0) return EMPTY_TODAY;
  const courseIds = courses.map(c => c.id);
  const titleByCourse = new Map(courses.map(c => [c.id, c.title]));

  const [{ data: lessons }, { data: assignments }, { data: progress }] = await Promise.all([
    supabase.from('lessons')
      .select('id, course_id, title, due_at, order_index')
      .in('course_id', courseIds)
      .order('order_index'),
    supabase.from('assignments').select('id, lesson_id, course_id, content_json').in('course_id', courseIds),
    supabase.from('student_progress').select('assignment_id, status').eq('student_id', studentId),
  ]);

  const statusByAssignment = new Map<string, string>(
    (progress || []).map((p: any) => [p.assignment_id, p.status])
  );

  const tasks: TodayLessonTask[] = (lessons || []).map((l: any) => {
    const lessonAssignments = (assignments || []).filter(
      (a: any) => a.lesson_id === l.id && !a.content_json?._placeholder
    );
    const completed = lessonAssignments.filter((a: any) => statusByAssignment.get(a.id) === 'completed').length;
    const inProgress = lessonAssignments.filter((a: any) => statusByAssignment.get(a.id) === 'in_progress').length;
    return {
      lessonId: l.id,
      courseId: l.course_id,
      lessonTitle: l.title,
      courseTitle: titleByCourse.get(l.course_id) || 'Kurs',
      dueAt: l.due_at ?? null,
      total: lessonAssignments.length,
      completed,
      inProgress,
    };
  });

  // Muddatli va tugallanmagan darslar — muddati o'tganlar birinchi
  const deadlines = tasks
    .filter(t => t.dueAt && (t.total === 0 || t.completed < t.total))
    .sort((a, b) => new Date(a.dueAt!).getTime() - new Date(b.dueAt!).getTime())
    .slice(0, 5);
  const deadlineIds = new Set(deadlines.map(t => t.lessonId));

  // Boshlangan-lekin-tugallanmagan darslar (deadline ro'yxatidagilar chiqarilgan)
  const started = tasks.filter(t =>
    !deadlineIds.has(t.lessonId) &&
    t.total > 0 && t.completed < t.total &&
    (t.inProgress > 0 || t.completed > 0)
  );

  // Fallback: hech narsa boshlanmagan bo'lsa — har kursdan birinchi tugallanmagan dars
  let continueLessons = started;
  if (continueLessons.length === 0) {
    const seen = new Set<string>();
    continueLessons = tasks.filter(t => {
      if (deadlineIds.has(t.lessonId) || t.total === 0 || t.completed >= t.total) return false;
      if (seen.has(t.courseId)) return false;
      seen.add(t.courseId);
      return true;
    });
  }

  return { deadlines, continueLessons: continueLessons.slice(0, 4) };
}

// ─── Announcements (E'lonlar) ────────────────────────────────────────────────

export async function createAnnouncement(params: {
  courseId: string;
  teacherId: string;
  title?: string;
  body: string;
}): Promise<SupaAnnouncement> {
  if (!supabase) throw new Error('Supabase sozlanmagan');
  const { data, error } = await supabase
    .from('announcements')
    .insert({
      course_id: params.courseId,
      teacher_id: params.teacherId,
      title: params.title?.trim() || null,
      body: params.body,
    })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function deleteAnnouncement(id: string): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('announcements').delete().eq('id', id);
  if (error) throw error;
}

export async function getCourseAnnouncements(courseId: string): Promise<SupaAnnouncement[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('announcements')
    .select('*')
    .eq('course_id', courseId)
    .order('created_at', { ascending: false });
  if (error) return []; // migratsiya hali ishga tushmagan bo'lsa ham yiqilmaymiz
  return data || [];
}

/** Talabaning enrolled kurslaridagi oxirgi e'lonlar (Bugun ekrani uchun). */
export async function getStudentAnnouncements(studentId: string, limit = 3): Promise<SupaAnnouncement[]> {
  if (!supabase) return [];
  try {
    const { data: enrollments } = await supabase
      .from('enrollments')
      .select('course_id')
      .eq('student_id', studentId);
    const courseIds = (enrollments || []).map((e: any) => e.course_id);
    if (courseIds.length === 0) return [];

    const { data, error } = await supabase
      .from('announcements')
      .select('*, course:courses(title)')
      .in('course_id', courseIds)
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) return [];
    return (data || []).map((row: any) => ({
      ...row,
      courseTitle: row.course?.title,
      course: undefined,
    }));
  } catch {
    return [];
  }
}

export async function createCourse(params: {
  title: string;
  subject: string;
  description?: string;
  teacherId: string;
}): Promise<SupaCourse | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('courses')
    .insert({
      title: params.title,
      subject: params.subject,
      description: params.description || null,
      teacher_id: params.teacherId,
      is_active: true,
    })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function deleteCourse(courseId: string): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('courses').delete().eq('id', courseId);
  if (error) throw error;
}

// ─── Teacher analytics ─────────────────────────────────────────────────────────

export interface TeacherCourseStats extends SupaCourse {
  studentCount: number;
  assignmentCount: number;
  avgProgressPct: number;
  avgQuizScore: number;
}

/** Per-course rollup for the teacher's "who's learning" dashboard. */
export async function getTeacherCourseStats(teacherId: string): Promise<TeacherCourseStats[]> {
  if (!supabase) return [];
  const courses = await getCourses(teacherId);
  if (courses.length === 0) return [];
  const courseIds = courses.map(c => c.id);

  const [{ data: enrollments }, { data: assignments }] = await Promise.all([
    supabase.from('enrollments').select('course_id, student_id').in('course_id', courseIds),
    supabase.from('assignments').select('id, course_id, content_json').in('course_id', courseIds),
  ]);

  const validAssignments = (assignments || []).filter((a: any) => !a.content_json?._placeholder);
  const assignmentIds = validAssignments.map((a: any) => a.id);

  const { data: progress } = assignmentIds.length > 0
    ? await supabase.from('student_progress').select('assignment_id, student_id, status, quiz_score').in('assignment_id', assignmentIds)
    : { data: [] as any[] };

  return courses.map(course => {
    const studentIds = new Set(
      (enrollments || []).filter((e: any) => e.course_id === course.id).map((e: any) => e.student_id)
    );
    const courseAssignments = validAssignments.filter((a: any) => a.course_id === course.id);
    const courseAssignmentIds = new Set(courseAssignments.map((a: any) => a.id));
    const courseProgress = (progress || []).filter((p: any) => courseAssignmentIds.has(p.assignment_id));

    let progressSum = 0;
    if (studentIds.size > 0 && courseAssignments.length > 0) {
      for (const sid of studentIds) {
        const completed = courseProgress.filter((p: any) => p.student_id === sid && p.status === 'completed').length;
        progressSum += completed / courseAssignments.length;
      }
    }
    const avgProgressPct = studentIds.size > 0 ? Math.round((progressSum / studentIds.size) * 100) : 0;

    const scored = courseProgress.filter((p: any) => p.quiz_score !== null && p.quiz_score !== undefined);
    const avgQuizScore = scored.length > 0
      ? Math.round(scored.reduce((s: number, p: any) => s + p.quiz_score, 0) / scored.length)
      : 0;

    return {
      ...course,
      studentCount: studentIds.size,
      assignmentCount: courseAssignments.length,
      avgProgressPct,
      avgQuizScore,
    };
  });
}

export interface TeacherStudentRow {
  studentId: string;
  fullName: string;
  completed: number;
  total: number;
  pct: number;
  avgQuizScore: number;
  lastActivity: number | null; // unix ms — oxirgi topshiriq bajarilgan vaqt
  lastSeen: number | null;     // unix ms — user_stats.last_activity (oxirgi faollik)
}

export interface TeacherLessonStat {
  lessonId: string;
  title: string;
  avgQuizScore: number;
  completedCount: number;
  totalPossible: number;
}

/** Student roster + per-lesson difficulty breakdown for one course. */
export async function getTeacherCourseDetail(courseId: string): Promise<{
  students: TeacherStudentRow[];
  lessons: TeacherLessonStat[];
}> {
  const empty = { students: [] as TeacherStudentRow[], lessons: [] as TeacherLessonStat[] };
  if (!supabase) return empty;

  const [{ data: enrollments }, { data: lessons }, { data: assignments }] = await Promise.all([
    supabase.from('enrollments').select('student_id').eq('course_id', courseId),
    supabase.from('lessons').select('id, title').eq('course_id', courseId).order('order_index'),
    supabase.from('assignments').select('id, lesson_id, content_json').eq('course_id', courseId),
  ]);

  const studentIds = (enrollments || []).map((e: any) => e.student_id as string);
  const validAssignments = (assignments || []).filter((a: any) => !a.content_json?._placeholder);
  const assignmentIds = validAssignments.map((a: any) => a.id);

  const [{ data: profiles }, { data: stats }] = studentIds.length > 0
    ? await Promise.all([
        supabase.from('profiles').select('id, full_name').in('id', studentIds),
        supabase.from('user_stats').select('user_id, last_activity').in('user_id', studentIds),
      ])
    : [{ data: [] as any[] }, { data: [] as any[] }];
  const nameById = new Map((profiles || []).map((p: any) => [p.id, p.full_name]));
  const lastSeenById = new Map<string, number>(
    (stats || [])
      .filter((s: any) => s.last_activity)
      .map((s: any) => [s.user_id, new Date(s.last_activity).getTime()])
  );

  const lessonStatsEmpty = (lessons || []).map((l: any) => ({
    lessonId: l.id, title: l.title, avgQuizScore: 0, completedCount: 0, totalPossible: 0,
  }));

  if (studentIds.length === 0 || assignmentIds.length === 0) {
    return {
      students: studentIds.map(id => ({
        studentId: id, fullName: nameById.get(id) || 'Talaba',
        completed: 0, total: validAssignments.length, pct: 0, avgQuizScore: 0,
        lastActivity: null, lastSeen: lastSeenById.get(id) ?? null,
      })),
      lessons: lessonStatsEmpty,
    };
  }

  const { data: progress } = await supabase
    .from('student_progress')
    .select('student_id, assignment_id, status, quiz_score, completed_at')
    .in('student_id', studentIds)
    .in('assignment_id', assignmentIds);
  const rows = progress || [];

  const students: TeacherStudentRow[] = studentIds.map(id => {
    const mine = rows.filter((r: any) => r.student_id === id);
    const completed = mine.filter((r: any) => r.status === 'completed').length;
    const scored = mine.filter((r: any) => r.quiz_score !== null && r.quiz_score !== undefined);
    const avgQuizScore = scored.length > 0
      ? Math.round(scored.reduce((s: number, r: any) => s + r.quiz_score, 0) / scored.length)
      : 0;
    const lastActivity = mine.reduce<number | null>((max, r: any) => {
      if (!r.completed_at) return max;
      const t = new Date(r.completed_at).getTime();
      return max === null || t > max ? t : max;
    }, null);
    return {
      studentId: id, fullName: nameById.get(id) || 'Talaba',
      completed, total: validAssignments.length,
      pct: validAssignments.length > 0 ? Math.round((completed / validAssignments.length) * 100) : 0,
      avgQuizScore, lastActivity,
      lastSeen: lastSeenById.get(id) ?? null,
    };
  });

  const assignmentsByLesson = new Map<string, string[]>();
  for (const a of validAssignments as any[]) {
    const list = assignmentsByLesson.get(a.lesson_id) || [];
    list.push(a.id);
    assignmentsByLesson.set(a.lesson_id, list);
  }

  const lessonStats: TeacherLessonStat[] = (lessons || []).map((l: any) => {
    const ids = new Set(assignmentsByLesson.get(l.id) || []);
    const lessonRows = rows.filter((r: any) => ids.has(r.assignment_id));
    const scored = lessonRows.filter((r: any) => r.quiz_score !== null && r.quiz_score !== undefined);
    const avgQuizScore = scored.length > 0
      ? Math.round(scored.reduce((s: number, r: any) => s + r.quiz_score, 0) / scored.length)
      : 0;
    return {
      lessonId: l.id, title: l.title, avgQuizScore,
      completedCount: lessonRows.filter((r: any) => r.status === 'completed').length,
      totalPossible: ids.size * studentIds.length,
    };
  });

  return { students, lessons: lessonStats };
}

// ─── Lesson CRUD ─────────────────────────────────────────────────────────────

export async function getLessons(courseId: string): Promise<SupaLesson[]> {
  if (!supabase) return [];
  const { data } = await supabase
    .from('lessons')
    .select('*')
    .eq('course_id', courseId)
    .order('order_index');
  return data || [];
}

export async function createLesson(params: {
  courseId: string;
  title: string;
  orderIndex: number;
}): Promise<SupaLesson | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('lessons')
    .insert({
      course_id: params.courseId,
      title: params.title,
      topic: params.title,
      order_index: params.orderIndex,
    })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function deleteLesson(lessonId: string): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('lessons').delete().eq('id', lessonId);
  if (error) throw error;
}

export async function updateLessonOrder(lessonId: string, orderIndex: number): Promise<void> {
  if (!supabase) return;
  await supabase.from('lessons').update({ order_index: orderIndex }).eq('id', lessonId);
}

/** Dars muddatini o'rnatish/olib tashlash. dueAt = null → muddat olib tashlanadi. */
export async function updateLessonDueDate(lessonId: string, dueAt: string | null): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('lessons').update({ due_at: dueAt }).eq('id', lessonId);
  if (error) throw error;
}

// ─── Assignment CRUD ──────────────────────────────────────────────────────────

export async function getAssignments(lessonId: string): Promise<SupaAssignment[]> {
  if (!supabase) return [];
  const { data } = await supabase
    .from('assignments')
    .select('*')
    .eq('lesson_id', lessonId)
    .order('order_index');
  return data || [];
}

export async function createAssignment(params: {
  courseId: string;
  lessonId: string;
  materialId?: string;
  title: string;
  type: AssignmentType | string;
  contentJson: any;
  orderIndex: number;
}): Promise<SupaAssignment | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('assignments')
    .insert({
      course_id: params.courseId,
      lesson_id: params.lessonId,
      material_id: params.materialId || null,
      title: params.title,
      type: params.type,
      content_json: params.contentJson,
      order_index: params.orderIndex,
      assigned_at: new Date().toISOString(),
    })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function deleteAssignmentsByLesson(lessonId: string): Promise<void> {
  if (!supabase) return;
  await supabase.from('assignments').delete().eq('lesson_id', lessonId);
}

export async function deleteAssignmentsByType(
  lessonId: string,
  type: string
): Promise<void> {
  if (!supabase) return;
  await supabase.from('assignments').delete().eq('lesson_id', lessonId).eq('type', type);
}

// ─── Material CRUD ────────────────────────────────────────────────────────────

export async function getMaterials(lessonId: string): Promise<SupaMaterial[]> {
  if (!supabase) return [];
  const { data } = await supabase
    .from('materials')
    .select('*')
    .eq('lesson_id', lessonId);
  return data || [];
}

// ─── Progress CRUD ────────────────────────────────────────────────────────────

export async function getProgress(studentId: string): Promise<SupaProgress[]> {
  if (!supabase) return [];
  const { data } = await supabase
    .from('student_progress')
    .select('*')
    .eq('student_id', studentId);
  return data || [];
}

export async function upsertProgress(params: {
  studentId: string;
  assignmentId: string;
  status: 'not_started' | 'in_progress' | 'completed';
  quizScore?: number;
  cardsStudied?: number;
}): Promise<void> {
  if (!supabase) return;
  await supabase.from('student_progress').upsert(
    {
      student_id: params.studentId,
      assignment_id: params.assignmentId,
      status: params.status,
      ...(params.status === 'in_progress' && { started_at: new Date().toISOString() }),
      ...(params.status === 'completed' && { completed_at: new Date().toISOString() }),
      ...(params.quizScore !== undefined && { quiz_score: params.quizScore }),
      ...(params.cardsStudied !== undefined && { cards_studied: params.cardsStudied }),
    },
    { onConflict: 'student_id,assignment_id' }
  );
}

// ─── Shared gamification (leaderboard) ────────────────────────────────────────

/** Mirror this device's Dexie XP/streak into the shared table. Fire-and-forget. */
export async function syncUserStats(
  userId: string, stats: { totalXp: number; level: number; streak: number },
): Promise<void> {
  if (!supabase) return;
  await supabase.from('user_stats').upsert({
    user_id: userId,
    total_xp: stats.totalXp,
    level: stats.level,
    streak: stats.streak,
    last_activity: new Date().toISOString(),
  });
}

export interface LeaderboardEntry {
  userId: string;
  fullName: string;
  totalXp: number;
  level: number;
  streak: number;
}

/** Ranks students who share at least one enrolled course with `userId`. */
export async function getCohortLeaderboard(userId: string, limit = 20): Promise<LeaderboardEntry[]> {
  if (!supabase) return [];
  const { data: myEnrollments } = await supabase
    .from('enrollments').select('course_id').eq('student_id', userId);
  const courseIds = (myEnrollments || []).map((e: any) => e.course_id);
  if (courseIds.length === 0) return [];

  const { data: peers } = await supabase
    .from('enrollments').select('student_id').in('course_id', courseIds);
  const peerIds = Array.from(new Set((peers || []).map((p: any) => p.student_id as string)));
  if (peerIds.length === 0) return [];

  const [{ data: stats }, { data: profiles }] = await Promise.all([
    supabase.from('user_stats').select('*').in('user_id', peerIds),
    supabase.from('profiles').select('id, full_name').in('id', peerIds),
  ]);

  const nameById = new Map((profiles || []).map((p: any) => [p.id, p.full_name]));
  const statsById = new Map((stats || []).map((s: any) => [s.user_id, s]));

  return peerIds
    .map(id => {
      const s = statsById.get(id);
      return {
        userId: id,
        fullName: nameById.get(id) || 'Talaba',
        totalXp: s?.total_xp ?? 0,
        level: s?.level ?? 1,
        streak: s?.streak ?? 0,
      };
    })
    .sort((a, b) => b.totalXp - a.totalXp)
    .slice(0, limit);
}

// ─── Backend ingest call ──────────────────────────────────────────────────────

export async function ingestMaterialToSupabase(params: {
  courseId: string;
  lessonId: string;
  title: string;
  type: string;
  fullText: string;
  token: string;
}): Promise<{ materialId: string; chunks: number }> {
  const res = await fetch('/api/data/materials/ingest', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${params.token}`,
    },
    body: JSON.stringify({
      courseId: params.courseId,
      lessonId: params.lessonId,
      title: params.title,
      type: params.type,
      fullText: params.fullText,
    }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as any).message || `Ingest failed: ${res.status}`);
  }
  const { data } = await res.json();
  return data;
}
