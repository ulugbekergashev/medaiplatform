/** /api/embed — server-side text embeddings (keeps the Google key off the client). */
import { Router } from 'express';
import { embedTexts, EMBED_DIM } from '../ai/embeddings';
import { rateLimit } from '../middleware/rateLimit';
import { env } from '../env';

export const embedRouter = Router();

embedRouter.post('/', rateLimit(env.RATE_MAX_GENERATE), async (req, res) => {
  const { texts } = req.body ?? {};
  const arr = Array.isArray(texts) ? texts : typeof texts === 'string' ? [texts] : null;
  if (!arr || arr.length === 0) {
    return res.status(400).json({ ok: false, error: 'bad_request', message: '"texts" majburiy' });
  }
  if (arr.length > 256) {
    return res.status(400).json({ ok: false, error: 'too_many', message: 'Max 256 matn' });
  }
  try {
    const vectors = await embedTexts(arr.map((t: unknown) => String(t ?? '')));
    res.json({ ok: true, data: { vectors, dim: EMBED_DIM } });
  } catch (e: any) {
    res.status(502).json({ ok: false, error: 'embed_failed', message: e?.message });
  }
});
