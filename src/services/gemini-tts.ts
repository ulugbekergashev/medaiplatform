/**
 * Gemini 2.5 Flash TTS
 * Free tier: 3 req/min → retry with backoff on 429
 */

const VOICE_MAP: Record<string, string> = {
  MENTOR:  'Charon',
  SARDOR:  'Charon',
  EKSPERT: 'Aoede',
  DEFAULT: 'Charon',
};

function getVoice(speaker: string): string {
  return VOICE_MAP[(speaker ?? '').toUpperCase()] ?? VOICE_MAP.DEFAULT;
}

// PCM → WAV blob
function pcmToWav(pcmBase64: string, sampleRate = 24000, channels = 1, bitsPerSample = 16): Blob {
  const pcm = Uint8Array.from(atob(pcmBase64), c => c.charCodeAt(0));
  const byteRate = (sampleRate * channels * bitsPerSample) / 8;
  const blockAlign = (channels * bitsPerSample) / 8;
  const buf = new ArrayBuffer(44);
  const v = new DataView(buf);
  const s = (o: number, str: string) => { for (let i = 0; i < str.length; i++) v.setUint8(o + i, str.charCodeAt(i)); };
  s(0, 'RIFF'); v.setUint32(4, 36 + pcm.byteLength, true);
  s(8, 'WAVE'); s(12, 'fmt '); v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); v.setUint16(22, channels, true);
  v.setUint32(24, sampleRate, true); v.setUint32(28, byteRate, true);
  v.setUint16(32, blockAlign, true); v.setUint16(34, bitsPerSample, true);
  s(36, 'data'); v.setUint32(40, pcm.byteLength, true);
  return new Blob([buf, pcm], { type: 'audio/wav' });
}

// Simple request queue — ensures max 3 req/min by spacing requests 20s apart
// (3 req/min = 1 req/20s to stay safe)
let lastRequestTime = 0;
const MIN_INTERVAL_MS = 21_000; // 21s between requests = ~2.8/min, safe under 3/min

async function throttledFetch(url: string, init: RequestInit): Promise<Response> {
  const now = Date.now();
  const wait = Math.max(0, lastRequestTime + MIN_INTERVAL_MS - now);
  if (wait > 0) await new Promise(r => setTimeout(r, wait));
  lastRequestTime = Date.now();
  return fetch(url, init);
}

export async function generateLineTTS(text: string, speaker: string): Promise<Blob> {
  const apiKey = import.meta.env.VITE_GEMINI_API_KEY;
  if (!apiKey) throw new Error('VITE_GEMINI_API_KEY topilmadi');

  const voice = getVoice(speaker);
  const body = JSON.stringify({
    contents: [{ parts: [{ text }] }],
    generationConfig: {
      responseModalities: ['AUDIO'],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
    },
  });
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent?key=${apiKey}`;
  const init: RequestInit = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body };

  // Retry up to 4 times on 429
  for (let attempt = 0; attempt < 4; attempt++) {
    const response = await throttledFetch(url, init);

    if (response.status === 429) {
      // Parse retryDelay from response if available, else use 20s
      const errText = await response.text().catch(() => '');
      const retryMatch = errText.match(/"retryDelay":\s*"(\d+)s"/);
      const delay = retryMatch ? parseInt(retryMatch[1]) * 1000 + 1000 : 22_000;
      lastRequestTime = Date.now() + delay - MIN_INTERVAL_MS; // push queue forward
      await new Promise(r => setTimeout(r, delay));
      continue;
    }

    if (!response.ok) {
      const err = await response.text().catch(() => response.statusText);
      throw new Error(`Gemini TTS ${response.status}: ${err}`);
    }

    const data = await response.json();
    const b64 = data?.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!b64) throw new Error('Gemini TTS: audio data topilmadi');
    return pcmToWav(b64);
  }

  throw new Error('Gemini TTS: quota limitiga yetildi, keyinroq urinib ko\'ring');
}

export function hasElevenLabsKey(): boolean { return true; }
