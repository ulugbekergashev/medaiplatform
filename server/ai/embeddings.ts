/**
 * Server-side embeddings. Primary: Google text-embedding-004 (768-dim) via the
 * server GEMINI_API_KEY. Falls back to a deterministic hashed bag-of-words so
 * RAG keeps working with no key. 768 dims everywhere → uniform with pgvector.
 */
import { env } from '../env';

export const EMBED_DIM = 768;

export async function embedTexts(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return [];
  if (env.GEMINI_API_KEY) {
    try {
      const out: number[][] = [];
      for (let i = 0; i < texts.length; i += 100) {
        out.push(...(await googleBatch(texts.slice(i, i + 100))));
      }
      return out;
    } catch {
      // fall through to BoW
    }
  }
  return texts.map(hashedBoW);
}

// gemini-embedding-001 (current as of 2026; text-embedding-004 was retired).
// Native dim is 3072; we request 768 via outputDimensionality for pgvector parity.
const EMBED_MODEL = 'gemini-embedding-001';

async function googleBatch(texts: string[]): Promise<number[][]> {
  const r = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${EMBED_MODEL}:batchEmbedContents?key=${env.GEMINI_API_KEY}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        requests: texts.map(t => ({
          model: `models/${EMBED_MODEL}`,
          content: { parts: [{ text: t.slice(0, 9000) }] },
          outputDimensionality: EMBED_DIM,
        })),
      }),
    },
  );
  if (!r.ok) throw new Error(`Google embed ${r.status}`);
  const data = await r.json();
  return data.embeddings.map((e: any) => normalize(e.values as number[]));
}

// gemini-embedding-001 truncated dims aren't unit-normalized; normalize for cosine.
function normalize(v: number[]): number[] {
  let n = 0;
  for (const x of v) n += x * x;
  n = Math.sqrt(n) || 1;
  return v.map(x => x / n);
}

// ─── Hashed BoW fallback (no key, deterministic) ────────────────────────────
const STOP = new Set(['va', 'bilan', 'ham', 'uchun', 'bu', 'shu', 'the', 'and', 'or', 'of', 'to', 'in', 'a', 'is', 'are']);

function hashedBoW(text: string): number[] {
  const v = new Array(EMBED_DIM).fill(0);
  const toks = text.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/)
    .filter(t => t.length > 2 && !STOP.has(t));
  for (let i = 0; i < toks.length; i++) {
    v[hash(toks[i]) % EMBED_DIM] += 1;
    if (i + 1 < toks.length) v[hash(toks[i] + ' ' + toks[i + 1]) % EMBED_DIM] += 0.5;
  }
  let norm = 0;
  for (const x of v) norm += x * x;
  norm = Math.sqrt(norm) || 1;
  return v.map(x => x / norm);
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = (h * 16777619) >>> 0; }
  return h >>> 0;
}
