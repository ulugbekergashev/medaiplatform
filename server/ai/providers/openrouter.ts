/** OpenRouter chat-completions provider. */
import { env } from '../../env';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ProviderCall {
  model: string;
  messages: ChatMessage[];
  temperature: number;
  maxTokens?: number;
  /** Ask for a JSON object response when the model supports it. */
  json?: boolean;
  signal?: AbortSignal;
}

export interface ProviderResult {
  content: string;
  model: string;
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

export class ProviderError extends Error {
  status: number;
  retryable: boolean;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ProviderError';
    this.status = status;
    // 408 timeout, 409, 425, 429 rate, 5xx → worth trying the next model
    this.retryable = status === 0 || status === 408 || status === 409 ||
      status === 425 || status === 429 || status >= 500;
  }
}

export async function callOpenRouter(call: ProviderCall): Promise<ProviderResult> {
  if (!env.OPENROUTER_API_KEY) throw new ProviderError('OPENROUTER_API_KEY missing', 500);

  const body: Record<string, unknown> = {
    model: call.model,
    messages: call.messages,
    temperature: call.temperature,
  };
  if (call.maxTokens) body.max_tokens = call.maxTokens;
  if (call.json) body.response_format = { type: 'json_object' };

  let resp: Response;
  try {
    resp = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.OPENROUTER_API_KEY}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': env.SITE_URL,
        'X-Title': env.SITE_NAME,
      },
      body: JSON.stringify(body),
      signal: call.signal,
    });
  } catch (e: any) {
    throw new ProviderError(`network: ${e?.message || e}`, 0);
  }

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    let msg = `OpenRouter ${resp.status}`;
    try { msg = JSON.parse(errText)?.error?.message || msg; } catch { /* keep */ }
    throw new ProviderError(msg, resp.status);
  }

  const data = await resp.json();
  const content: string = data?.choices?.[0]?.message?.content ?? '';
  if (!content) throw new ProviderError('empty completion', 502);
  return {
    content,
    model: data?.model || call.model,
    usage: data?.usage,
  };
}
