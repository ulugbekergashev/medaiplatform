/**
 * /api/data/* — privileged persistence the client can't do under RLS.
 * Primarily material ingestion: store material → chunk → embed → write chunks
 * (chunk inserts need the service role). Everything else (course/lesson/assignment
 * CRUD, progress, RAG search) the client does directly via supabase-js + RLS.
 */
import { Router, type Request, type Response } from 'express';
import { supabaseAdmin, supabaseEnabled, verifyUser } from '../db/supabase';
import { chunkText } from '../lib/chunk';
import { embedTexts } from '../ai/embeddings';
import { rateLimit } from '../middleware/rateLimit';
import { env } from '../env';
import { logger } from '../lib/logger';

export const dataRouter = Router();

dataRouter.get('/status', (_req, res) =>
  res.json({ ok: true, supabase: supabaseEnabled() }));

/**
 * POST /api/data/materials/ingest
 * Body: { courseId, lessonId?, title, type, fullText, sourceUrl?, storagePath? }
 * Auth: Bearer <supabase access token> — must be the course's teacher.
 */
dataRouter.post('/materials/ingest', rateLimit(env.RATE_MAX_GENERATE), async (req: Request, res: Response) => {
  const admin = supabaseAdmin();
  if (!admin) return res.status(503).json({ ok: false, error: 'supabase_disabled', message: 'Supabase sozlanmagan' });

  const user = await verifyUser(req.headers.authorization);
  if (!user) return res.status(401).json({ ok: false, error: 'unauthorized' });

  const { courseId, lessonId, title, type, fullText, sourceUrl, storagePath } = req.body ?? {};
  if (!courseId || !title || typeof fullText !== 'string' || !fullText.trim()) {
    return res.status(400).json({ ok: false, error: 'bad_request', message: 'courseId, title, fullText majburiy' });
  }

  // Authorize: only the owning teacher (or admin) may ingest into a course.
  const { data: course } = await admin.from('courses').select('teacher_id').eq('id', courseId).single();
  if (!course) return res.status(404).json({ ok: false, error: 'course_not_found' });
  if (course.teacher_id !== user.id && user.role !== 'admin') {
    return res.status(403).json({ ok: false, error: 'forbidden' });
  }

  try {
    // 1. material row
    const { data: material, error: matErr } = await admin.from('materials').insert({
      course_id: courseId, lesson_id: lessonId ?? null, uploaded_by: user.id,
      title, type: type ?? 'text', source_url: sourceUrl ?? null,
      storage_path: storagePath ?? null, full_text: fullText,
    }).select('id').single();
    if (matErr) throw matErr;

    // 2. chunk + embed
    const chunks = chunkText(fullText);
    const vectors = await embedTexts(chunks.map(c => c.text));

    // 3. bulk insert chunks (batches of 200)
    const rows = chunks.map((c, i) => ({
      material_id: material.id, course_id: courseId, page: c.page ?? null,
      text: c.text, token_count: Math.ceil(c.text.length / 4), embedding: vectors[i],
    }));
    for (let i = 0; i < rows.length; i += 200) {
      const { error } = await admin.from('chunks').insert(rows.slice(i, i + 200));
      if (error) throw error;
    }

    logger.info('ingest.ok', { materialId: material.id, chunks: rows.length, courseId });
    res.json({ ok: true, data: { materialId: material.id, chunks: rows.length } });
  } catch (e: any) {
    logger.error('ingest.error', { msg: e?.message });
    res.status(500).json({ ok: false, error: 'ingest_failed', message: e?.message });
  }
});
