/**
 * Model routing config.
 *
 * Three tiers map to ordered fallback chains. The gateway walks the chain on
 * failure (rate limit / 5xx / invalid JSON), so a free model can degrade to a
 * near-free paid one without breaking the request.
 *
 * Provider is inferred from the id prefix:
 *   "google-direct/..."  → Google Generative Language API (uses GEMINI_API_KEY, free tier)
 *   "groq/..."           → Groq (uses GROQ_API_KEY, free tier, LPU — lowest latency)
 *   "cerebras/..."       → Cerebras (uses CEREBRAS_API_KEY, free tier, highest daily volume)
 *   everything else      → OpenRouter
 *
 * All chains are overridable via env (MODELS_FAST / MODELS_REASON / MODELS_JUDGE),
 * comma-separated, so ops can retune models without a redeploy.
 *
 * Verified available on OpenRouter (2026-06) and directly against Groq/Cerebras
 * docs (2026-07). Free-first, then ~free paid.
 */
import { env, hasGemini, hasGroq, hasCerebras } from '../env';

export type Tier = 'fast' | 'reason' | 'judge';

const DEFAULTS: Record<Tier, string[]> = {
  // High volume, low latency: flashcards, quiz, mindmap, simple chat
  fast: [
    'qwen/qwen3-next-80b-a3b-instruct:free',
    'meta-llama/llama-3.3-70b-instruct:free',
    'deepseek/deepseek-v4-flash',            // ~$0.09/M in — negligible
    'google/gemini-2.5-flash-lite',          // paid fallback, 1M ctx
  ],
  // Deep generation: clinical cases, presentations, DDx, virtual patient
  reason: [
    'nvidia/nemotron-3-super-120b-a12b:free', // 1M ctx, strong, free
    'qwen/qwen3-235b-a22b-2507',              // ~$0.10/M — excellent quality/price
    'qwen/qwen3-next-80b-a3b-instruct:free',
    'deepseek/deepseek-v4-flash',
  ],
  // Evaluation / grading — needs reasoning + consistency
  judge: [
    'qwen/qwen3-235b-a22b-thinking-2507',    // ~$0.10/M reasoning
    'nvidia/nemotron-3-super-120b-a12b:free',
    'qwen/qwen3-235b-a22b-2507',
  ],
};

// Direct-Gemini gets priority prepended when a GEMINI_API_KEY is present —
// Google's free tier is generous and high quality.
const GEMINI_PRIORITY: Record<Tier, string[]> = {
  fast: ['google-direct/gemini-2.5-flash'],
  reason: ['google-direct/gemini-2.5-flash'],
  judge: ['google-direct/gemini-2.5-flash'],
};

// Groq: sub-second inference on its LPUs — ideal ahead of the fast tier's
// other free models. Prepended (after Gemini, if configured) when a
// GROQ_API_KEY is present.
const GROQ_PRIORITY: Record<Tier, string[]> = {
  fast: ['groq/llama-3.3-70b-versatile'],
  reason: ['groq/openai/gpt-oss-120b'],
  judge: [],
};

// Cerebras: highest free daily token volume of any chain member, no credit
// card required — best suited to the heavier reason/judge generations.
const CEREBRAS_PRIORITY: Record<Tier, string[]> = {
  fast: [],
  reason: ['cerebras/gpt-oss-120b'],
  judge: ['cerebras/gpt-oss-120b'],
};

function parseChain(raw: string): string[] {
  return raw.split(',').map(s => s.trim()).filter(Boolean);
}

export function chainFor(tier: Tier): string[] {
  const override =
    tier === 'fast' ? env.MODELS_FAST :
    tier === 'reason' ? env.MODELS_REASON :
    env.MODELS_JUDGE;

  if (override) return parseChain(override);

  let chain = [...DEFAULTS[tier]];
  if (hasCerebras()) chain = [...CEREBRAS_PRIORITY[tier], ...chain];
  if (hasGroq()) chain = [...GROQ_PRIORITY[tier], ...chain];
  if (hasGemini()) chain = [...GEMINI_PRIORITY[tier], ...chain];
  return chain;
}

export type Provider = 'google-direct' | 'groq' | 'cerebras' | 'openrouter';

export function providerOf(modelId: string): { provider: Provider; model: string } {
  for (const prefix of ['google-direct/', 'groq/', 'cerebras/'] as const) {
    if (modelId.startsWith(prefix)) {
      return { provider: prefix.slice(0, -1) as Provider, model: modelId.slice(prefix.length) };
    }
  }
  return { provider: 'openrouter', model: modelId };
}
