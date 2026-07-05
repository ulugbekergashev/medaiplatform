# MedAI Backend (AI Gateway)

Secure server-side gateway for all AI generation. **Provider keys live here only** —
the browser never holds them. Built for 10k+ students: model fallback chains,
rate limiting, response caching, retries, robust structured-output parsing.

## Run

```bash
# 1. configure keys (all optional except at least one AI provider)
cp .env.example .env
# fill OPENROUTER_API_KEY and/or GEMINI_API_KEY — plus, for more free
# capacity, GROQ_API_KEY (console.groq.com/keys) and/or
# CEREBRAS_API_KEY (cloud.cerebras.ai). No provider is required to run.

# 2a. backend only
npm run server         # http://localhost:8787/api/health

# 2b. backend + web together (dev)
npm run dev:all        # api on :8787, web on :3001 (Vite proxies /api → :8787)
```

## Architecture

```
browser ──/api/*──▶ Express gateway ──▶ provider chain (free → ~free paid)
                       │                  ├─ google-direct/*  → Gemini (free tier)
                       │                  ├─ groq/*           → Groq (free, lowest latency)
                       │                  ├─ cerebras/*       → Cerebras (free, highest daily volume)
                       │                  └─ everything else  → OpenRouter
                       ├─ rate limit (per IP/user)
                       ├─ LRU+TTL cache (deterministic gens)
                       └─ JSON extract + 1 self-repair pass
```

Each provider is independently free-tier rate-limited, so stacking them
multiplies total free capacity — the chain only uses providers whose API key
is actually set (`hasGroq()`/`hasCerebras()`/`hasGemini()` guards), so the app
runs fine with just one provider configured.

- `ai/models.ts` — tier → ordered fallback chain (override via `MODELS_*` env)
- `ai/gateway.ts` — routing, retries, caching, structured output
- `ai/providers/` — OpenRouter, Google direct, Groq, Cerebras
- `generation/generators.ts` — all prompts (moved off the client)
- `routes/generate.ts` — `/api/generate/*` endpoints (+ `/raw` passthrough)
- `routes/tts.ts` — `/api/tts` (Edge TTS free O'zbek voices → ElevenLabs → Gemini TTS)
- `middleware/rateLimit.ts`, `lib/{cache,json,logger}.ts`

## Endpoints

| Method | Path | Purpose |
|--------|------|---------|
| GET  | `/api/health` | providers, model chains, cache stats |
| POST | `/api/generate/flashcards` | `{subject, topic, materialText?, config?}` |
| POST | `/api/generate/quiz` | MCQ test |
| POST | `/api/generate/mindmap` | concept map |
| POST | `/api/generate/podcast` | `{topic, materialText?}` |
| POST | `/api/generate/presentation` | slides |
| POST | `/api/generate/patient` | virtual patient |
| POST | `/api/generate/clinical` | `{topic, specialty, difficulty, materialText?}` |
| POST | `/api/generate/patient/chat` | interactive patient |
| POST | `/api/generate/patient/test-result` | lab/imaging result |
| POST | `/api/generate/ddx` | differential diagnosis |
| POST | `/api/generate/evaluate` | grade a diagnosis (judge tier) |
| POST | `/api/generate/tutor` | RAG tutor chat |
| POST | `/api/generate/raw` | generic `{tier, messages, schema?}` |
| GET  | `/api/tts/status` · POST `/api/tts` | text-to-speech |

All responses: `{ ok: true, data }` or `{ ok: false, error, message }`.

## Production notes
- Set `ALLOWED_ORIGINS` to exact origins (not `*`).
- In-process cache/rate-limit are single-instance. For horizontal scaling move
  both behind Redis (the interfaces are isolated in `lib/cache.ts` / `middleware/rateLimit.ts`).
- Phase 2 adds Supabase auth → `/raw` and generation should be gated per user.
