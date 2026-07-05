/**
 * Centralized, validated server environment.
 * Keys live ONLY on the server — never shipped to the client bundle.
 */
import 'dotenv/config';

function str(name: string, fallback = ''): string {
  return (process.env[name] ?? fallback).trim();
}
function num(name: string, fallback: number): number {
  const v = process.env[name];
  if (v == null || v === '') return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

export const env = {
  NODE_ENV: str('NODE_ENV', 'development'),
  PORT: num('PORT', 8787),

  // AI providers
  OPENROUTER_API_KEY: str('OPENROUTER_API_KEY'),
  GEMINI_API_KEY: str('GEMINI_API_KEY') || str('VITE_GEMINI_API_KEY') || str('VITE_GOOGLE_API_KEY'),
  GROQ_API_KEY: str('GROQ_API_KEY'),
  CEREBRAS_API_KEY: str('CEREBRAS_API_KEY'),
  ELEVENLABS_API_KEY: str('ELEVENLABS_API_KEY') || str('VITE_ELEVENLABS_API_KEY'),

  // Model overrides (optional) — comma-separated chains override defaults in ai/models.ts
  MODELS_FAST: str('MODELS_FAST'),
  MODELS_REASON: str('MODELS_REASON'),
  MODELS_JUDGE: str('MODELS_JUDGE'),

  // Networking / CORS
  ALLOWED_ORIGINS: str('ALLOWED_ORIGINS', '*'),
  SITE_URL: str('SITE_URL') || str('VITE_SITE_URL', 'http://localhost:3001'),
  SITE_NAME: str('SITE_NAME') || str('VITE_SITE_NAME', 'MedAI Learning Platform'),

  // Rate limiting (per identity, sliding window)
  RATE_WINDOW_MS: num('RATE_WINDOW_MS', 60_000),
  RATE_MAX_GENERATE: num('RATE_MAX_GENERATE', 30),   // heavy generation calls / window
  RATE_MAX_CHAT: num('RATE_MAX_CHAT', 90),           // chat turns / window

  // Response cache (deterministic generations)
  CACHE_MAX: num('CACHE_MAX', 500),
  CACHE_TTL_MS: num('CACHE_TTL_MS', 1000 * 60 * 60 * 6), // 6h

  // Supabase (Phase 2 — server-side service role; optional for now)
  SUPABASE_URL: str('SUPABASE_URL') || str('VITE_SUPABASE_URL'),
  SUPABASE_SERVICE_ROLE_KEY: str('SUPABASE_SERVICE_ROLE_KEY'),
  SUPABASE_ANON_KEY: str('SUPABASE_ANON_KEY') || str('VITE_SUPABASE_ANON_KEY'),
};

export function assertAIConfigured() {
  if (!env.OPENROUTER_API_KEY && !env.GEMINI_API_KEY) {
    throw new Error(
      'No AI provider configured. Set OPENROUTER_API_KEY and/or GEMINI_API_KEY in .env',
    );
  }
}

export const hasOpenRouter = () => Boolean(env.OPENROUTER_API_KEY);
export const hasGemini = () => Boolean(env.GEMINI_API_KEY);
export const hasGroq = () => Boolean(env.GROQ_API_KEY);
export const hasCerebras = () => Boolean(env.CEREBRAS_API_KEY);
