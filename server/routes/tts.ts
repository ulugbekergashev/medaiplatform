/** /api/tts — server-side text-to-speech (keys stay on the server). */
import { Router, type Request, type Response } from 'express';
import { synthesize, ttsAvailable } from '../audio/tts';
import { rateLimit } from '../middleware/rateLimit';
import { env } from '../env';
import { logger } from '../lib/logger';

export const ttsRouter = Router();

ttsRouter.get('/status', (_req, res) => res.json({ ok: true, providers: ttsAvailable() }));

ttsRouter.post('/', rateLimit(env.RATE_MAX_CHAT), async (req: Request, res: Response) => {
  const { text, speaker } = req.body ?? {};
  if (typeof text !== 'string' || !text.trim()) {
    return res.status(400).json({ ok: false, error: 'bad_request', message: '"text" majburiy' });
  }
  try {
    const { bytes, contentType } = await synthesize(text.slice(0, 5000), speaker ?? 'DEFAULT');
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'no-store');
    res.send(bytes);
  } catch (e: any) {
    logger.error('tts.error', { msg: e?.message });
    res.status(502).json({ ok: false, error: 'tts_failed', message: e?.message });
  }
});
