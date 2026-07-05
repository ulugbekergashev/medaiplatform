/**
 * Text-to-speech providers (server-side, keys never leave the server).
 * Prefers Edge TTS (free, no key, natural Uzbek voices), then ElevenLabs (mp3,
 * paid, only if configured), then Gemini 2.5 Flash TTS (PCM → WAV) as last
 * resort. Returns raw audio bytes + content type for the route to stream.
 */
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import { env } from '../env';

export interface TtsResult { bytes: Buffer; contentType: string; }

const EL_VOICE: Record<string, string> = {
  MENTOR: 'pNInz6obpgDQGcFmaJgB', SARDOR: 'pNInz6obpgDQGcFmaJgB',
  EKSPERT: 'EXAVITQu4vr4xnSDxMaL', DEFAULT: 'pNInz6obpgDQGcFmaJgB',
};
const GEMINI_VOICE: Record<string, string> = {
  MENTOR: 'Charon', SARDOR: 'Charon', EKSPERT: 'Aoede', AZIZ: 'Puck', DEFAULT: 'Charon',
};
// Microsoft Edge neural voices — free, no key. Uzbek-native SARDOR/AZIZ (male)
// and MADINA/EKSPERT (female) map to the platform's own O'zbek voices.
const EDGE_VOICE: Record<string, string> = {
  SARDOR: 'uz-UZ-SardorNeural', AZIZ: 'uz-UZ-SardorNeural', MENTOR: 'uz-UZ-SardorNeural',
  MADINA: 'uz-UZ-MadinaNeural', EKSPERT: 'uz-UZ-MadinaNeural',
  DEFAULT: 'uz-UZ-SardorNeural',
};

const pick = (map: Record<string, string>, speaker: string) =>
  map[(speaker ?? '').toUpperCase()] ?? map.DEFAULT;

export function ttsAvailable(): { edge: boolean; elevenlabs: boolean; gemini: boolean } {
  return { edge: true, elevenlabs: Boolean(env.ELEVENLABS_API_KEY), gemini: Boolean(env.GEMINI_API_KEY) };
}

export async function synthesize(text: string, speaker: string): Promise<TtsResult> {
  try {
    return await edgeTts(text, speaker);
  } catch (e) {
    if (env.ELEVENLABS_API_KEY) {
      try { return await elevenLabs(text, speaker); }
      catch (e2) { if (!env.GEMINI_API_KEY) throw e2; /* else fall through */ }
    }
    if (env.GEMINI_API_KEY) return geminiTts(text, speaker);
    throw e;
  }
}

async function edgeTts(text: string, speaker: string): Promise<TtsResult> {
  const tts = new MsEdgeTTS();
  try {
    await tts.setMetadata(pick(EDGE_VOICE, speaker), OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3);
    const { audioStream } = tts.toStream(text);
    const chunks: Buffer[] = [];
    for await (const chunk of audioStream) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    const bytes = Buffer.concat(chunks);
    if (bytes.length === 0) throw new Error('Edge TTS: audio data topilmadi');
    return { bytes, contentType: 'audio/mpeg' };
  } finally {
    tts.close();
  }
}

async function elevenLabs(text: string, speaker: string): Promise<TtsResult> {
  const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${pick(EL_VOICE, speaker)}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'audio/mpeg',
      'xi-api-key': env.ELEVENLABS_API_KEY,
    },
    body: JSON.stringify({
      text,
      model_id: 'eleven_multilingual_v2',
      voice_settings: { stability: 0.45, similarity_boost: 0.8, style: 0.15, use_speaker_boost: true },
    }),
  });
  if (!r.ok) throw new Error(`ElevenLabs ${r.status}: ${await r.text().catch(() => '')}`);
  return { bytes: Buffer.from(await r.arrayBuffer()), contentType: 'audio/mpeg' };
}

async function geminiTts(text: string, speaker: string): Promise<TtsResult> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent?key=${env.GEMINI_API_KEY}`;
  const body = JSON.stringify({
    contents: [{ parts: [{ text }] }],
    generationConfig: {
      responseModalities: ['AUDIO'],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: pick(GEMINI_VOICE, speaker) } } },
    },
  });

  for (let attempt = 0; attempt < 4; attempt++) {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
    if (r.status === 429) {
      const t = await r.text().catch(() => '');
      const m = t.match(/"retryDelay":\s*"(\d+)s"/);
      await new Promise(res => setTimeout(res, (m ? +m[1] + 1 : 22) * 1000));
      continue;
    }
    if (!r.ok) throw new Error(`Gemini TTS ${r.status}: ${await r.text().catch(() => '')}`);
    const data = await r.json();
    const b64 = data?.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!b64) throw new Error('Gemini TTS: audio data topilmadi');
    return { bytes: pcmToWav(Buffer.from(b64, 'base64')), contentType: 'audio/wav' };
  }
  throw new Error('Gemini TTS: quota limitiga yetildi');
}

/** Wrap raw 24kHz/16-bit/mono PCM in a WAV container. */
function pcmToWav(pcm: Buffer, sampleRate = 24000, channels = 1, bits = 16): Buffer {
  const byteRate = (sampleRate * channels * bits) / 8;
  const blockAlign = (channels * bits) / 8;
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bits, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}
