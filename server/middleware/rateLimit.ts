/**
 * Sliding-window rate limiter keyed by identity (auth user id if present, else IP).
 * In-process; for multi-instance prod move the counters to Redis.
 */
import type { Request, Response, NextFunction } from 'express';
import { env } from '../env';

interface Window { hits: number[]; }
const buckets = new Map<string, Window>();

function identityOf(req: Request): string {
  const uid = (req as any).userId as string | undefined;
  if (uid) return `u:${uid}`;
  const fwd = (req.headers['x-forwarded-for'] as string | undefined)?.split(',')[0]?.trim();
  return `ip:${fwd || req.ip || req.socket.remoteAddress || 'unknown'}`;
}

export function rateLimit(maxPerWindow: number, windowMs = env.RATE_WINDOW_MS) {
  return (req: Request, res: Response, next: NextFunction) => {
    const key = `${req.baseUrl}${req.path}|${identityOf(req)}`;
    const now = Date.now();
    const w = buckets.get(key) ?? { hits: [] };
    w.hits = w.hits.filter(t => now - t < windowMs);

    if (w.hits.length >= maxPerWindow) {
      const retryMs = windowMs - (now - w.hits[0]);
      res.setHeader('Retry-After', Math.ceil(retryMs / 1000));
      return res.status(429).json({
        error: 'rate_limited',
        message: 'Juda ko\'p so\'rov. Biroz kuting.',
        retry_after_ms: retryMs,
      });
    }

    w.hits.push(now);
    buckets.set(key, w);
    res.setHeader('X-RateLimit-Limit', maxPerWindow);
    res.setHeader('X-RateLimit-Remaining', Math.max(0, maxPerWindow - w.hits.length));
    next();
  };
}

// Periodic GC so the map doesn't grow unbounded.
setInterval(() => {
  const now = Date.now();
  for (const [k, w] of buckets) {
    if (w.hits.every(t => now - t > env.RATE_WINDOW_MS)) buckets.delete(k);
  }
}, env.RATE_WINDOW_MS).unref?.();
