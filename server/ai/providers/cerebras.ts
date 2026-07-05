/**
 * Cerebras provider — OpenAI-compatible chat completions.
 * Free tier, highest daily token volume of any chain member (no credit card).
 * https://cloud.cerebras.ai
 */
import { env } from '../../env';
import { ProviderError, type ProviderCall, type ProviderResult } from './openrouter';

export async function callCerebras(call: ProviderCall): Promise<ProviderResult> {
  if (!env.CEREBRAS_API_KEY) throw new ProviderError('CEREBRAS_API_KEY missing', 500);

  const body: Record<string, unknown> = {
    model: call.model,
    messages: call.messages,
    temperature: call.temperature,
  };
  if (call.maxTokens) body.max_tokens = call.maxTokens;
  if (call.json) body.response_format = { type: 'json_object' };

  let resp: Response;
  try {
    resp = await fetch('https://api.cerebras.ai/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.CEREBRAS_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: call.signal,
    });
  } catch (e: any) {
    throw new ProviderError(`network: ${e?.message || e}`, 0);
  }

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    let msg = `Cerebras ${resp.status}`;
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
