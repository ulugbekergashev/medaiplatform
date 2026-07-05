/**
 * MedAI backend — secure API gateway.
 * All AI provider keys live here; the browser only ever talks to /api/*.
 */
import express, { type Request, type Response, type NextFunction } from 'express';
import { env, assertAIConfigured, hasOpenRouter, hasGemini, hasGroq, hasCerebras } from './env';
import { generateRouter } from './routes/generate';
import { ttsRouter } from './routes/tts';
import { embedRouter } from './routes/embed';
import { dataRouter } from './routes/data';
import { cacheStats } from './ai/gateway';
import { chainFor } from './ai/models';
import { logger } from './lib/logger';

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '12mb' })); // large materialText payloads

// ─── CORS ─────────────────────────────────────────────────────────────────────
const allowed = env.ALLOWED_ORIGINS.split(',').map(s => s.trim()).filter(Boolean);
app.use((req: Request, res: Response, next: NextFunction) => {
  const origin = req.headers.origin;
  if (allowed.includes('*')) {
    res.setHeader('Access-Control-Allow-Origin', '*');
  } else if (origin && allowed.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

// ─── Health / diagnostics ──────────────────────────────────────────────────────
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    providers: { openrouter: hasOpenRouter(), gemini: hasGemini(), groq: hasGroq(), cerebras: hasCerebras() },
    models: { fast: chainFor('fast'), reason: chainFor('reason'), judge: chainFor('judge') },
    cache: cacheStats(),
    env: env.NODE_ENV,
  });
});

// ─── API ────────────────────────────────────────────────────────────────────────
app.use('/api/generate', generateRouter);
app.use('/api/tts', ttsRouter);
app.use('/api/embed', embedRouter);
app.use('/api/data', dataRouter);

// 404
app.use('/api', (_req, res) => res.status(404).json({ ok: false, error: 'not_found' }));

// Error fallback
app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
  logger.error('unhandled', { msg: err?.message });
  res.status(500).json({ ok: false, error: 'internal', message: err?.message });
});

try {
  assertAIConfigured();
} catch (e: any) {
  logger.warn('startup', { msg: e.message });
}

let server: any;
if (!process.env.VERCEL) {
  server = app.listen(env.PORT, () => {
    logger.info('server.listen', { port: env.PORT, env: env.NODE_ENV });
    // eslint-disable-next-line no-console
    console.log(`\n  MedAI API → http://localhost:${env.PORT}/api/health\n`);
  });

  process.on('SIGTERM', () => server.close(() => process.exit(0)));
  process.on('SIGINT', () => server.close(() => process.exit(0)));
}

export { app };
