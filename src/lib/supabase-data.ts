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
  created_at: string;
}

export interface SupaLesson {
  id: string;
  course_id: string;
  title: string;
  topic: string;
  order_index: number;
  description?: string;
  created_at: string;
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

export async function getAllActiveCourses(): Promise<SupaCourse[]> {
  if (!supabase) return [];
  const { data } = await supabase
    .from('courses')
    .select('*')
    .eq('is_active', true)
    .order('created_at', { ascending: false });
  return data || [];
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
