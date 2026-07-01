/**
 * RAG retrieval.
 * Primary path: supabase.rpc('match_chunks') with pgvector cosine similarity.
 * Fallback: Dexie-based cosine search (local only, used when Supabase is unavailable).
 */
import { db, ChunkRow, Citation } from './db';
import { embed, embedOne, cosine } from '../services/embed';
import { supabase } from '../services/supabase';

export interface RetrievedChunk {
  chunk: { id?: number | string; material_id: number | string; page?: number; text: string };
  material_title: string;
  page?: number;
  score: number;
}

/** Format retrieved chunks as a context block for an LLM prompt. */
export function formatContext(chunks: RetrievedChunk[]): string {
  return chunks
    .map((c, i) => `[#${i + 1}] (${c.material_title}${c.page ? `, p.${c.page}` : ''})\n${c.chunk.text}`)
    .join('\n\n---\n\n');
}

/** Build inline citations array from chunks. */
export function chunksToCitations(chunks: RetrievedChunk[]): Citation[] {
  return chunks.map(c => ({
    chunk_id: typeof c.chunk.id === 'number' ? c.chunk.id : undefined,
    source_title: c.material_title,
    page: c.page,
    quote: c.chunk.text.slice(0, 220),
  }));
}

/**
 * Course-scoped retrieval.
 * Uses Supabase match_chunks RPC when available; falls back to Dexie cosine search.
 */
export async function retrieveForCourse(
  query: string,
  courseId: string | number,
  k = 6,
  _lambda = 0.6
): Promise<RetrievedChunk[]> {
  // ── Supabase path (pgvector) ──────────────────────────────────────────────
  if (supabase && typeof courseId === 'string') {
    try {
      const qvec = await embedOne(query);
      const { data, error } = await supabase.rpc('match_chunks', {
        query_embedding: qvec,
        p_course_id: courseId,
        match_count: k,
      });
      if (!error && data && data.length > 0) {
        return (data as any[]).map(row => ({
          chunk: {
            id: row.id,
            material_id: row.material_id,
            page: row.page ?? undefined,
            text: row.text,
          },
          score: row.similarity ?? 0,
          page: row.page ?? undefined,
          material_title: row.material_title || 'Unknown',
        }));
      }
    } catch {
      // fall through to Dexie
    }
  }

  // ── Dexie fallback (local cosine) ─────────────────────────────────────────
  const numericCourseId = typeof courseId === 'number' ? courseId : NaN;
  if (isNaN(numericCourseId)) return [];

  const courseMaterials = await db.materials.where('course_id').equals(numericCourseId).toArray();
  const matIds = courseMaterials.map(m => m.id!);
  let chunks: ChunkRow[] = matIds.length > 0
    ? await db.chunks.where('material_id').anyOf(matIds).toArray()
    : await db.chunks.toArray();

  if (chunks.length === 0) return [];

  const qvec = await embedOne(query);
  const need = chunks.filter(c => !c.embedding || c.embedding.length === 0);
  if (need.length > 0) {
    const vecs = await embed(need.map(c => c.text));
    for (let i = 0; i < need.length; i++) {
      need[i].embedding = vecs[i];
      await db.chunks.update(need[i].id!, { embedding: vecs[i] });
    }
  }

  const scored = chunks
    .map(c => ({ chunk: c, score: cosine(qvec, c.embedding || []) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, k);

  const allMatIds = Array.from(new Set(scored.map(s => s.chunk.material_id)));
  const mats = await db.materials.bulkGet(allMatIds);
  const titleById = new Map<number, string>();
  mats.forEach(m => m && titleById.set(m.id!, m.title));

  return scored.map(s => ({
    chunk: s.chunk,
    score: s.score,
    page: s.chunk.page,
    material_title: titleById.get(s.chunk.material_id) || 'Unknown',
  }));
}

/** Global retrieve (no course filter) — used by LearningModule. */
export async function retrieve(query: string, k = 6, lambda = 0.6): Promise<RetrievedChunk[]> {
  const allChunks = await db.chunks.toArray();
  if (allChunks.length === 0) return [];

  const qvec = await embedOne(query);
  const need = allChunks.filter(c => !c.embedding || c.embedding.length === 0);
  if (need.length > 0) {
    const vecs = await embed(need.map(c => c.text));
    for (let i = 0; i < need.length; i++) {
      need[i].embedding = vecs[i];
      await db.chunks.update(need[i].id!, { embedding: vecs[i] });
    }
  }

  const scored = allChunks
    .map(c => ({ chunk: c, score: cosine(qvec, c.embedding || []) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, k);

  const allMatIds = Array.from(new Set(scored.map(s => s.chunk.material_id)));
  const mats = await db.materials.bulkGet(allMatIds);
  const titleById = new Map<number, string>();
  mats.forEach(m => m && titleById.set(m.id!, m.title));

  return scored.map(s => ({
    chunk: s.chunk,
    score: s.score,
    page: s.chunk.page,
    material_title: titleById.get(s.chunk.material_id) || 'Unknown',
  }));
}

/** Backfill embeddings for local Dexie chunks (used by legacy flows). */
export async function backfillEmbeddings(materialId?: number) {
  const where = materialId
    ? db.chunks.where('material_id').equals(materialId)
    : db.chunks.toCollection();
  const chunks = await where.toArray();
  const missing = chunks.filter(c => !c.embedding || c.embedding.length === 0);
  if (missing.length === 0) return;
  const vecs = await embed(missing.map(m => m.text));
  for (let i = 0; i < missing.length; i++) {
    await db.chunks.update(missing[i].id!, { embedding: vecs[i] });
  }
}
