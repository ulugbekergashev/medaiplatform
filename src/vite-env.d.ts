/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SITE_URL: string;
  readonly VITE_SITE_NAME: string;
  // Optional: override API base when the backend is on a different host.
  readonly VITE_API_BASE: string;
  // Optional: enable shared persistence (Phase 2).
  readonly VITE_SUPABASE_URL: string;
  readonly VITE_SUPABASE_ANON_KEY: string;
  // NOTE: AI provider keys (OpenRouter/Gemini/ElevenLabs) are NOT read by the
  // client anymore — they live on the backend gateway only.
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
