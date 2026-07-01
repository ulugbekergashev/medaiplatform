/**
 * Embedding client.
 * Primary: backend /api/embed (Google text-embedding-004, key stays server-side).
 * Fallback: client-side hashed bag-of-words (768-dim) so RAG works offline / if
 * the API is unreachable. Both produce 768-dim vectors for a uniform pipeline.
 */
const DIM = 768;
const API_BASE = ((import.meta as any).env?.VITE_API_BASE || '').replace(/\/$/, '');

/* ─────────────────────────── Hashed BoW fallback ─────────────────────────── */
const STOPWORDS = new Set([
  'va', 'bilan', 'ham', 'uchun', 'lekin', 'agar', 'qachon', 'qayer', 'kim', 'nima',
  'bu', "o'sha", 'shu', 'qanday', 'qaysi', 'a', 'an', 'the', 'and', 'or', 'but', 'if',
  'is', 'are', 'was', 'were', 'be', 'in', 'on', 'at', 'to', 'of', 'for', 'with', 'by',
]);

function tokenize(text: string): string[] {
  return text.toLowerCase().replace(/[^\p{L}\p{N}\s'’-]/gu, ' ').split(/\s+/)
    .filter(t => t.length > 2 && !STOPWORDS.has(t));
}
function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = (h * 16777619) >>> 0; }
  return h >>> 0;
}
function hashedBoW(text: string): number[] {
  const v = new Array(DIM).fill(0);
  const tokens = tokenize(text);
  if (tokens.length === 0) return v;
  for (let i = 0; i < tokens.length; i++) {
    v[hashStr(tokens[i]) % DIM] += 1;
    if (i + 1 < tokens.length) v[hashStr(tokens[i] + ' ' + tokens[i + 1]) % DIM] += 0.5;
  }
  let norm = 0;
  for (const x of v) norm += x * x;
  norm = Math.sqrt(norm) || 1;
  return v.map(x => x / norm);
}

/* ─────────────────────────── Public API ─────────────────────────── */
export async function embed(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return [];
  try {
    const r = await fetch(`${API_BASE}/api/embed`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ texts }),
    });
    if (r.ok) {
      const j = await r.json();
      if (j?.ok && Array.isArray(j.data?.vectors)) return j.data.vectors as number[][];
    }
  } catch {
    // network/API down → local fallback
  }
  return texts.map(hashedBoW);
}

export async function embedOne(text: string): Promise<number[]> {
  return (await embed([text]))[0];
}

export function cosine(a: number[], b: number[]): number {
  if (a.length !== b.length) return 0;
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return dot / (Math.sqrt(na) * Math.sqrt(nb) || 1);
}

export const EMBED_DIM = DIM;
