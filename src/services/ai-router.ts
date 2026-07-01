/**
 * Client-side AI router → backend gateway.
 *
 * Historically this called OpenRouter directly with a baked-in API key (leaked
 * in the bundle). It now forwards to the backend /api/generate/raw endpoint,
 * which holds the keys, routes models, retries, and parses structured output.
 * The public surface (callAI / fast / reason / judge) is unchanged so existing
 * call sites keep working.
 */
import { generate } from './api';

export type Tier = 'fast' | 'reason' | 'judge';

export interface RouterMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface RouterCall {
  tier: Tier;
  messages: RouterMessage[];
  schema?: any;
  schemaName?: string;
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
}

export async function callAI<T = any>(req: RouterCall): Promise<T | string> {
  return generate<T | string>('raw', {
    tier: req.tier,
    messages: req.messages,
    schema: req.schema,
    temperature: req.temperature,
    maxTokens: req.maxTokens,
  }, { signal: req.signal, retries: 1 });
}

export const fast   = <T = any>(req: Omit<RouterCall, 'tier'>) => callAI<T>({ ...req, tier: 'fast' });
export const reason = <T = any>(req: Omit<RouterCall, 'tier'>) => callAI<T>({ ...req, tier: 'reason' });
export const judge  = <T = any>(req: Omit<RouterCall, 'tier'>) => callAI<T>({ ...req, tier: 'judge' });
