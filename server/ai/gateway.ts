/**
 * AI Gateway — the single entry point for every model call in the platform.
 *
 * Responsibilities:
 *  - route by tier → ordered model fallback chain (free-first)
 *  - per-model retry with backoff on retryable errors
 *  - structured (JSON) output with extraction + one self-repair pass
 *  - deterministic-response caching (temperature 0)
 *  - usage/cost logging
 *
 * Keys never leave the server. The browser calls /api/* which calls this.
 */
import { chainFor, providerOf, type Tier } from './models';
import {
  callOpenRouter,
  ProviderError,
  type ChatMessage,
  type ProviderResult,
} from './providers/openrouter';
import { callGoogle } from './providers/google';
import { callGroq } from './providers/groq';
import { callCerebras } from './providers/cerebras';
import { extractJson, JsonParseError } from '../lib/json';
import { LruTtlCache, hashKey } from '../lib/cache';
import { logger } from '../lib/logger';
import { env } from '../env';

export type { ChatMessage };
export type { Tier };

export interface GenerateOptions {
  tier?: Tier;
  messages: ChatMessage[];
  /** When set, output is parsed as JSON of this shape (schema is a hint to the model). */
  schema?: unknown;
  temperature?: number;
  maxTokens?: number;
  /** Skip cache (e.g. interactive chat). */
  noCache?: boolean;
  signal?: AbortSignal;
}

const cache = new LruTtlCache<string>(env.CACHE_MAX, env.CACHE_TTL_MS);
const MAX_RETRIES_PER_MODEL = 2;

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

async function callModel(modelId: string, opts: {
  messages: ChatMessage[];
  temperature: number;
  maxTokens?: number;
  json: boolean;
  signal?: AbortSignal;
}): Promise<ProviderResult> {
  const { provider, model } = providerOf(modelId);
  const call = { ...opts, model };
  switch (provider) {
    case 'google-direct': return callGoogle(call);
    case 'groq': return callGroq(call);
    case 'cerebras': return callCerebras(call);
    default: return callOpenRouter(call);
  }
}

/** Raw text generation across the fallback chain. */
export async function generateText(opts: GenerateOptions): Promise<{ text: string; model: string }> {
  const tier = opts.tier ?? 'fast';
  const temperature = opts.temperature ?? (tier === 'fast' ? 0.4 : 0.2);
  const chain = chainFor(tier);

  const cacheable = !opts.noCache && temperature <= 0.05;
  const cacheK = cacheable ? hashKey([tier, opts.messages, opts.maxTokens, !!opts.schema]) : '';
  if (cacheable) {
    const hit = cache.get(cacheK);
    if (hit) { logger.debug('cache hit', { tier }); return JSON.parse(hit); }
  }

  let lastErr: unknown;
  for (const modelId of chain) {
    for (let attempt = 0; attempt <= MAX_RETRIES_PER_MODEL; attempt++) {
      try {
        const res = await callModel(modelId, {
          messages: opts.messages,
          temperature,
          maxTokens: opts.maxTokens,
          json: !!opts.schema,
          signal: opts.signal,
        });
        const out = { text: res.content, model: res.model };
        if (cacheable) cache.set(cacheK, JSON.stringify(out));
        logger.info('ai.ok', { tier, model: res.model, usage: res.usage, attempt });
        return out;
      } catch (e) {
        lastErr = e;
        const retryable = e instanceof ProviderError ? e.retryable : false;
        logger.warn('ai.fail', {
          tier, model: modelId, attempt,
          status: e instanceof ProviderError ? e.status : undefined,
          msg: (e as Error)?.message, retryable,
        });
        if (retryable && attempt < MAX_RETRIES_PER_MODEL) {
          await sleep(300 * (attempt + 1) + Math.random() * 200);
          continue;
        }
        break; // move to next model in chain
      }
    }
  }
  throw new GatewayError(
    `All models failed for tier=${tier}: ${(lastErr as Error)?.message || lastErr}`,
    502,
  );
}

/** Structured generation: returns parsed JSON of type T, with one repair retry. */
export async function generateJson<T = any>(opts: GenerateOptions & { schema: unknown }): Promise<{
  data: T; model: string;
}> {
  const schemaHint =
    `\n\nFAQAT quyidagi JSON strukturasida javob bering — boshqa hech qanday matn, izoh yoki \`\`\` belgisi qo'shmang:\n` +
    JSON.stringify(opts.schema, null, 2);

  const messages = [...opts.messages];
  messages[messages.length - 1] = {
    ...messages[messages.length - 1],
    content: messages[messages.length - 1].content + schemaHint,
  };

  const first = await generateText({ ...opts, messages });
  try {
    return { data: extractJson<T>(first.text), model: first.model };
  } catch (e) {
    if (!(e instanceof JsonParseError)) throw e;
    logger.warn('ai.json.repair', { model: first.model });
    // One repair pass: hand the broken output back and demand pure JSON.
    const repairMessages: ChatMessage[] = [
      { role: 'system', content: 'You fix malformed JSON. Output ONLY valid JSON. No prose, no code fences.' },
      {
        role: 'user',
        content:
          `Quyidagi matnni belgilangan strukturaga mos TO'LIQ va TO'G'RI JSON ga aylantiring.\n\n` +
          `Struktura:\n${JSON.stringify(opts.schema)}\n\nXato chiqqan matn:\n${first.text.slice(0, 12000)}`,
      },
    ];
    const repaired = await generateText({
      tier: opts.tier, messages: repairMessages, schema: opts.schema, temperature: 0,
    });
    return { data: extractJson<T>(repaired.text), model: repaired.model };
  }
}

export class GatewayError extends Error {
  status: number;
  constructor(message: string, status = 500) {
    super(message);
    this.name = 'GatewayError';
    this.status = status;
  }
}

export function cacheStats() {
  return { size: cache.size, max: env.CACHE_MAX };
}
