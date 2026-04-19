/**
 * ElevenLabs TTS — Vite proxy orqali chaqiriladi.
 * Proxy: /api/elevenlabs → https://api.elevenlabs.io
 * API key server tomonida qoladi (vite.config.ts).
 */

export interface TTSLine { speaker: string; text: string; }
export interface GeneratedAudio { lineIndex: number; blob: Blob; url: string; }

const VOICE_MAP: Record<string, string> = {
  MENTOR:  'pNInz6obpgDQGcFmaJgB',  // Adam  — chuqur erkak
  SARDOR:  'pNInz6obpgDQGcFmaJgB',
  EKSPERT: 'EXAVITQu4vr4xnSDxMaL',  // Bella — ayol
  DEFAULT: 'pNInz6obpgDQGcFmaJgB',
};

function getVoiceId(speaker: string): string {
  return VOICE_MAP[(speaker ?? '').toUpperCase()] ?? VOICE_MAP.DEFAULT;
}

export async function generateLineTTS(text: string, speaker: string): Promise<Blob> {
  const apiKey = import.meta.env.VITE_ELEVENLABS_API_KEY;
  if (!apiKey) throw new Error('VITE_ELEVENLABS_API_KEY topilmadi');

  const response = await fetch(
    `https://api.elevenlabs.io/v1/text-to-speech/${getVoiceId(speaker)}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'audio/mpeg',
        'xi-api-key': apiKey,
      },
      body: JSON.stringify({
        text,
        model_id: 'eleven_multilingual_v2',
        voice_settings: {
          stability: 0.45,
          similarity_boost: 0.80,
          style: 0.15,
          use_speaker_boost: true,
        },
      }),
    }
  );

  if (!response.ok) {
    const err = await response.text().catch(() => response.statusText);
    throw new Error(`ElevenLabs ${response.status}: ${err}`);
  }

  return response.blob();
}

export function hasElevenLabsKey(): boolean { return true; }
