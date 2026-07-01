/**
 * Text-to-speech client → backend /api/tts.
 * The backend picks ElevenLabs or Gemini TTS; keys stay server-side.
 * Returns an audio Blob (mp3 or wav) ready for URL.createObjectURL.
 */
const API_BASE = ((import.meta as any).env?.VITE_API_BASE || '').replace(/\/$/, '');

export async function generateLineTTS(text: string, speaker: string): Promise<Blob> {
  const r = await fetch(`${API_BASE}/api/tts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, speaker }),
  });
  if (!r.ok) {
    const msg = await r.json().then(j => j?.message).catch(() => r.statusText);
    throw new Error(`TTS xatosi: ${msg}`);
  }
  return r.blob();
}

export function hasElevenLabsKey(): boolean { return true; }
