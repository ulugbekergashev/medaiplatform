/**
 * Google Generative Language API (direct) provider.
 * Uses GEMINI_API_KEY — Google's free tier is generous and high quality.
 * Normalizes OpenAI-style messages into Gemini's contents + systemInstruction.
 */
import { env } from '../../env';
import { ProviderError, type ProviderCall, type ProviderResult } from './openrouter';

export async function callGoogle(call: ProviderCall): Promise<ProviderResult> {
  if (!env.GEMINI_API_KEY) throw new ProviderError('GEMINI_API_KEY missing', 500);

  const systemText = call.messages
    .filter(m => m.role === 'system')
    .map(m => m.content)
    .join('\n\n');

  const contents = call.messages
    .filter(m => m.role !== 'system')
    .map(m => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    }));

  const body: Record<string, unknown> = {
    contents,
    generationConfig: {
      temperature: call.temperature,
      ...(call.maxTokens ? { maxOutputTokens: call.maxTokens } : {}),
      ...(call.json ? { responseMimeType: 'application/json' } : {}),
    },
  };
  if (systemText) {
    body.systemInstruction = { parts: [{ text: systemText }] };
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    call.model,
  )}:generateContent?key=${env.GEMINI_API_KEY}`;

  let resp: Response;
  try {
    resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: call.signal,
    });
  } catch (e: any) {
    throw new ProviderError(`network: ${e?.message || e}`, 0);
  }

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    let msg = `Google ${resp.status}`;
    try { msg = JSON.parse(errText)?.error?.message || msg; } catch { /* keep */ }
    throw new ProviderError(msg, resp.status);
  }

  const data = await resp.json();
  const cand = data?.candidates?.[0];
  const content: string =
    cand?.content?.parts?.map((p: any) => p.text).filter(Boolean).join('') ?? '';

  if (!content) {
    // Safety blocks / empty → let the chain fall through to next model
    const reason = cand?.finishReason || data?.promptFeedback?.blockReason || 'empty';
    throw new ProviderError(`empty completion (${reason})`, 502);
  }

  return {
    content,
    model: call.model,
    usage: data?.usageMetadata
      ? {
          prompt_tokens: data.usageMetadata.promptTokenCount,
          completion_tokens: data.usageMetadata.candidatesTokenCount,
        }
      : undefined,
  };
}
