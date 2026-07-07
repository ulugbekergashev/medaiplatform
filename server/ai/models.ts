/**
 * Model routing config.
 *
 * Three tiers map to ordered fallback chains. The gateway walks the chain on
 * failure (rate limit / 5xx / invalid JSON), so the flagship model can degrade
 * to cheaper/free ones without breaking the request.
 *
 * Provider is inferred from the id prefix:
 *   "google-direct/..."  → Google Generative Language API (GEMINI_API_KEY)
 *   "groq/..."           → Groq (GROQ_API_KEY, free tier, LPU — lowest latency)
 *   "cerebras/..."       → Cerebras (CEREBRAS_API_KEY, free tier, highest daily volume)
 *   everything else      → OpenRouter (OPENROUTER_API_KEY)
 *
 * Quality policy (2026-07): teacher-facing deep generation (reason/judge) leads
 * with Kimi K2.5 — flagship writing quality at ~$0.4/M in, i.e. ~1 cent per
 * presentation — because single-shot free models produced thin, generic
 * content. High-volume fast calls stay free-first (Gemini Flash → Groq).
 *
 * All chains are overridable via env (MODELS_FAST / MODELS_REASON / MODELS_JUDGE),
 * comma-separated. Entries whose provider key is missing are filtered out, so
 * the app still works with any subset of keys configured.
 *
 * IDs verified live against OpenRouter /models and Groq /models (2026-07).
 */
import { env, hasGemini, hasGroq, hasCerebras, hasOpenRouter } from '../env';

export type Tier = 'fast' | 'reason' | 'judge';

const DEFAULTS: Record<Tier, string[]> = {
  // High volume, low latency: flashcards, quiz, mindmap, chat, tutor
  fast: [
    'google-direct/gemini-2.5-flash',         // free tier, best Uzbek among fast models
    'groq/llama-3.3-70b-versatile',           // free, sub-second
    'qwen/qwen3-next-80b-a3b-instruct:free',
    'meta-llama/llama-3.3-70b-instruct:free',
    'deepseek/deepseek-v4-flash',             // ~$0.09/M — negligible
    'google/gemini-2.5-flash-lite',
  ],
  // Deep generation: presentations, podcasts, clinical cases, virtual patients
  reason: [
    'moonshotai/kimi-k2.5',                   // flagship writing quality, ~$0.4/M in
    'google-direct/gemini-2.5-pro',           // top quality when free quota allows
    'qwen/qwen3-235b-a22b-2507',              // ~$0.10/M strong backup
    'google-direct/gemini-2.5-flash',
    'cerebras/gpt-oss-120b',                  // free, 1M tok/day
    'nvidia/nemotron-3-super-120b-a12b:free',
  ],
  // Evaluation / grading — needs reasoning + consistency
  judge: [
    'moonshotai/kimi-k2-thinking',
    'qwen/qwen3-235b-a22b-thinking-2507',
    'google-direct/gemini-2.5-flash',
    'cerebras/gpt-oss-120b',
  ],
};

export type Provider = 'google-direct' | 'groq' | 'cerebras' | 'openrouter';

export function providerOf(modelId: string): { provider: Provider; model: string } {
  for (const prefix of ['google-direct/', 'groq/', 'cerebras/'] as const) {
    if (modelId.startsWith(prefix)) {
      return { provider: prefix.slice(0, -1) as Provider, model: modelId.slice(prefix.length) };
    }
  }
  return { provider: 'openrouter', model: modelId };
}

const PROVIDER_AVAILABLE: Record<Provider, () => boolean> = {
  'google-direct': hasGemini,
  groq: hasGroq,
  cerebras: hasCerebras,
  openrouter: hasOpenRouter,
};

function parseChain(raw: string): string[] {
  return raw.split(',').map(s => s.trim()).filter(Boolean);
}

export function chainFor(tier: Tier): string[] {
  const override =
    tier === 'fast' ? env.MODELS_FAST :
    tier === 'reason' ? env.MODELS_REASON :
    env.MODELS_JUDGE;

  const chain = override ? parseChain(override) : DEFAULTS[tier];
  return chain.filter(id => PROVIDER_AVAILABLE[providerOf(id).provider]());
}
