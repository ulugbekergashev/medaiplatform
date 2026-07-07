// server/index.ts
import express from "express";

// server/env.ts
import "dotenv/config";
function str(name, fallback = "") {
  return (process.env[name] ?? fallback).trim();
}
function num(name, fallback) {
  const v = process.env[name];
  if (v == null || v === "") return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}
var env = {
  NODE_ENV: str("NODE_ENV", "development"),
  PORT: num("PORT", 8787),
  // AI providers
  OPENROUTER_API_KEY: str("OPENROUTER_API_KEY"),
  GEMINI_API_KEY: str("GEMINI_API_KEY") || str("VITE_GEMINI_API_KEY") || str("VITE_GOOGLE_API_KEY"),
  GROQ_API_KEY: str("GROQ_API_KEY"),
  CEREBRAS_API_KEY: str("CEREBRAS_API_KEY"),
  ELEVENLABS_API_KEY: str("ELEVENLABS_API_KEY") || str("VITE_ELEVENLABS_API_KEY"),
  // Model overrides (optional) — comma-separated chains override defaults in ai/models.ts
  MODELS_FAST: str("MODELS_FAST"),
  MODELS_REASON: str("MODELS_REASON"),
  MODELS_JUDGE: str("MODELS_JUDGE"),
  // Networking / CORS
  ALLOWED_ORIGINS: str("ALLOWED_ORIGINS", "*"),
  SITE_URL: str("SITE_URL") || str("VITE_SITE_URL", "http://localhost:3001"),
  SITE_NAME: str("SITE_NAME") || str("VITE_SITE_NAME", "MedAI Learning Platform"),
  // Rate limiting (per identity, sliding window)
  RATE_WINDOW_MS: num("RATE_WINDOW_MS", 6e4),
  RATE_MAX_GENERATE: num("RATE_MAX_GENERATE", 30),
  // heavy generation calls / window
  RATE_MAX_CHAT: num("RATE_MAX_CHAT", 90),
  // chat turns / window
  // Response cache (deterministic generations)
  CACHE_MAX: num("CACHE_MAX", 500),
  CACHE_TTL_MS: num("CACHE_TTL_MS", 1e3 * 60 * 60 * 6),
  // 6h
  // Supabase (Phase 2 — server-side service role; optional for now)
  SUPABASE_URL: str("SUPABASE_URL") || str("VITE_SUPABASE_URL"),
  SUPABASE_SERVICE_ROLE_KEY: str("SUPABASE_SERVICE_ROLE_KEY"),
  SUPABASE_ANON_KEY: str("SUPABASE_ANON_KEY") || str("VITE_SUPABASE_ANON_KEY")
};
function assertAIConfigured() {
  if (!env.OPENROUTER_API_KEY && !env.GEMINI_API_KEY) {
    throw new Error(
      "No AI provider configured. Set OPENROUTER_API_KEY and/or GEMINI_API_KEY in .env"
    );
  }
}
var hasOpenRouter = () => Boolean(env.OPENROUTER_API_KEY);
var hasGemini = () => Boolean(env.GEMINI_API_KEY);
var hasGroq = () => Boolean(env.GROQ_API_KEY);
var hasCerebras = () => Boolean(env.CEREBRAS_API_KEY);

// server/routes/generate.ts
import { Router } from "express";

// server/ai/models.ts
var DEFAULTS = {
  // High volume, low latency: flashcards, quiz, mindmap, chat, tutor
  fast: [
    "google-direct/gemini-2.5-flash",
    // free tier, best Uzbek among fast models
    "groq/llama-3.3-70b-versatile",
    // free, sub-second
    "qwen/qwen3-next-80b-a3b-instruct:free",
    "meta-llama/llama-3.3-70b-instruct:free",
    "deepseek/deepseek-v4-flash",
    // ~$0.09/M — negligible
    "google/gemini-2.5-flash-lite"
  ],
  // Deep generation: presentations, podcasts, clinical cases, virtual patients
  reason: [
    "moonshotai/kimi-k2.5",
    // flagship writing quality, ~$0.4/M in
    "google-direct/gemini-2.5-pro",
    // top quality when free quota allows
    "qwen/qwen3-235b-a22b-2507",
    // ~$0.10/M strong backup
    "google-direct/gemini-2.5-flash",
    "cerebras/gpt-oss-120b",
    // free, 1M tok/day
    "nvidia/nemotron-3-super-120b-a12b:free"
  ],
  // Evaluation / grading — needs reasoning + consistency
  judge: [
    "moonshotai/kimi-k2-thinking",
    "qwen/qwen3-235b-a22b-thinking-2507",
    "google-direct/gemini-2.5-flash",
    "cerebras/gpt-oss-120b"
  ]
};
function providerOf(modelId) {
  for (const prefix of ["google-direct/", "groq/", "cerebras/"]) {
    if (modelId.startsWith(prefix)) {
      return { provider: prefix.slice(0, -1), model: modelId.slice(prefix.length) };
    }
  }
  return { provider: "openrouter", model: modelId };
}
var PROVIDER_AVAILABLE = {
  "google-direct": hasGemini,
  groq: hasGroq,
  cerebras: hasCerebras,
  openrouter: hasOpenRouter
};
function parseChain(raw) {
  return raw.split(",").map((s) => s.trim()).filter(Boolean);
}
function chainFor(tier) {
  const override = tier === "fast" ? env.MODELS_FAST : tier === "reason" ? env.MODELS_REASON : env.MODELS_JUDGE;
  const chain = override ? parseChain(override) : DEFAULTS[tier];
  return chain.filter((id) => PROVIDER_AVAILABLE[providerOf(id).provider]());
}

// server/ai/providers/openrouter.ts
var ProviderError = class extends Error {
  constructor(message, status) {
    super(message);
    this.name = "ProviderError";
    this.status = status;
    this.retryable = status === 0 || status === 408 || status === 409 || status === 425 || status === 429 || status >= 500;
  }
};
async function callOpenRouter(call) {
  if (!env.OPENROUTER_API_KEY) throw new ProviderError("OPENROUTER_API_KEY missing", 500);
  const body = {
    model: call.model,
    messages: call.messages,
    temperature: call.temperature
  };
  if (call.maxTokens) body.max_tokens = call.maxTokens;
  if (call.json) body.response_format = { type: "json_object" };
  let resp;
  try {
    resp = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.OPENROUTER_API_KEY}`,
        "Content-Type": "application/json",
        "HTTP-Referer": env.SITE_URL,
        "X-Title": env.SITE_NAME
      },
      body: JSON.stringify(body),
      signal: call.signal
    });
  } catch (e) {
    throw new ProviderError(`network: ${e?.message || e}`, 0);
  }
  if (!resp.ok) {
    const errText = await resp.text().catch(() => "");
    let msg = `OpenRouter ${resp.status}`;
    try {
      msg = JSON.parse(errText)?.error?.message || msg;
    } catch {
    }
    throw new ProviderError(msg, resp.status);
  }
  const data = await resp.json();
  const content = data?.choices?.[0]?.message?.content ?? "";
  if (!content) throw new ProviderError("empty completion", 502);
  return {
    content,
    model: data?.model || call.model,
    usage: data?.usage
  };
}

// server/ai/providers/google.ts
async function callGoogle(call) {
  if (!env.GEMINI_API_KEY) throw new ProviderError("GEMINI_API_KEY missing", 500);
  const systemText = call.messages.filter((m) => m.role === "system").map((m) => m.content).join("\n\n");
  const contents = call.messages.filter((m) => m.role !== "system").map((m) => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: m.content }]
  }));
  const body = {
    contents,
    generationConfig: {
      temperature: call.temperature,
      ...call.maxTokens ? { maxOutputTokens: call.maxTokens } : {},
      ...call.json ? { responseMimeType: "application/json" } : {}
    }
  };
  if (systemText) {
    body.systemInstruction = { parts: [{ text: systemText }] };
  }
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    call.model
  )}:generateContent?key=${env.GEMINI_API_KEY}`;
  let resp;
  try {
    resp = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: call.signal
    });
  } catch (e) {
    throw new ProviderError(`network: ${e?.message || e}`, 0);
  }
  if (!resp.ok) {
    const errText = await resp.text().catch(() => "");
    let msg = `Google ${resp.status}`;
    try {
      msg = JSON.parse(errText)?.error?.message || msg;
    } catch {
    }
    throw new ProviderError(msg, resp.status);
  }
  const data = await resp.json();
  const cand = data?.candidates?.[0];
  const content = cand?.content?.parts?.map((p) => p.text).filter(Boolean).join("") ?? "";
  if (!content) {
    const reason = cand?.finishReason || data?.promptFeedback?.blockReason || "empty";
    throw new ProviderError(`empty completion (${reason})`, 502);
  }
  return {
    content,
    model: call.model,
    usage: data?.usageMetadata ? {
      prompt_tokens: data.usageMetadata.promptTokenCount,
      completion_tokens: data.usageMetadata.candidatesTokenCount
    } : void 0
  };
}

// server/ai/providers/groq.ts
async function callGroq(call) {
  if (!env.GROQ_API_KEY) throw new ProviderError("GROQ_API_KEY missing", 500);
  const body = {
    model: call.model,
    messages: call.messages,
    temperature: call.temperature
  };
  if (call.maxTokens) body.max_tokens = call.maxTokens;
  if (call.json) body.response_format = { type: "json_object" };
  let resp;
  try {
    resp = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.GROQ_API_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(body),
      signal: call.signal
    });
  } catch (e) {
    throw new ProviderError(`network: ${e?.message || e}`, 0);
  }
  if (!resp.ok) {
    const errText = await resp.text().catch(() => "");
    let msg = `Groq ${resp.status}`;
    try {
      msg = JSON.parse(errText)?.error?.message || msg;
    } catch {
    }
    throw new ProviderError(msg, resp.status);
  }
  const data = await resp.json();
  const content = data?.choices?.[0]?.message?.content ?? "";
  if (!content) throw new ProviderError("empty completion", 502);
  return {
    content,
    model: data?.model || call.model,
    usage: data?.usage
  };
}

// server/ai/providers/cerebras.ts
async function callCerebras(call) {
  if (!env.CEREBRAS_API_KEY) throw new ProviderError("CEREBRAS_API_KEY missing", 500);
  const body = {
    model: call.model,
    messages: call.messages,
    temperature: call.temperature
  };
  if (call.maxTokens) body.max_tokens = call.maxTokens;
  if (call.json) body.response_format = { type: "json_object" };
  let resp;
  try {
    resp = await fetch("https://api.cerebras.ai/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.CEREBRAS_API_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(body),
      signal: call.signal
    });
  } catch (e) {
    throw new ProviderError(`network: ${e?.message || e}`, 0);
  }
  if (!resp.ok) {
    const errText = await resp.text().catch(() => "");
    let msg = `Cerebras ${resp.status}`;
    try {
      msg = JSON.parse(errText)?.error?.message || msg;
    } catch {
    }
    throw new ProviderError(msg, resp.status);
  }
  const data = await resp.json();
  const content = data?.choices?.[0]?.message?.content ?? "";
  if (!content) throw new ProviderError("empty completion", 502);
  return {
    content,
    model: data?.model || call.model,
    usage: data?.usage
  };
}

// server/lib/json.ts
function extractJson(raw) {
  const text = (raw ?? "").trim();
  if (!text) throw new JsonParseError("empty model output", raw);
  const done = (o) => normalizeSchemaEcho(o);
  try {
    return done(JSON.parse(text));
  } catch {
  }
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) {
    const candidate = fenced[1].trim();
    try {
      return done(JSON.parse(candidate));
    } catch {
    }
    try {
      return done(JSON.parse(repair(candidate)));
    } catch {
    }
  }
  const sliced = sliceBalanced(text);
  if (sliced) {
    try {
      return done(JSON.parse(sliced));
    } catch {
    }
    try {
      return done(JSON.parse(repair(sliced)));
    } catch {
    }
  }
  try {
    return done(JSON.parse(repair(text)));
  } catch {
  }
  throw new JsonParseError("could not parse JSON from model output", raw);
}
function isSchemaEcho(o) {
  return o && typeof o === "object" && !Array.isArray(o) && o.type === "object" && o.properties && typeof o.properties === "object";
}
function unwrapProp(p) {
  if (p && typeof p === "object" && !Array.isArray(p)) {
    if ("value" in p) return normalizeSchemaEcho(p.value);
    if (p.type === "object" && p.properties) return normalizeSchemaEcho(p);
    if (p.type === "array") {
      const items = p.value ?? p.items ?? p.default ?? [];
      return Array.isArray(items) ? items.map(normalizeSchemaEcho) : [];
    }
    if ("default" in p) return normalizeSchemaEcho(p.default);
  }
  return normalizeSchemaEcho(p);
}
function normalizeSchemaEcho(node) {
  if (Array.isArray(node)) return node.map(normalizeSchemaEcho);
  if (node && typeof node === "object") {
    if (isSchemaEcho(node)) {
      const out2 = {};
      for (const [k, v] of Object.entries(node.properties)) out2[k] = unwrapProp(v);
      return out2;
    }
    const out = {};
    for (const [k, v] of Object.entries(node)) out[k] = normalizeSchemaEcho(v);
    return out;
  }
  return node;
}
function sliceBalanced(s) {
  const startObj = s.indexOf("{");
  const startArr = s.indexOf("[");
  let start = -1;
  if (startObj === -1) start = startArr;
  else if (startArr === -1) start = startObj;
  else start = Math.min(startObj, startArr);
  if (start === -1) return null;
  const open = s[start];
  const close = open === "{" ? "}" : "]";
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < s.length; i++) {
    const ch = s[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === open) depth++;
    else if (ch === close) {
      depth--;
      if (depth === 0) return s.slice(start, i + 1);
    }
  }
  return null;
}
var SMART_DQUOTES = new RegExp("[\\u201C\\u201D]", "g");
var SMART_SQUOTES = new RegExp("[\\u2018\\u2019]", "g");
var CONTROL_CHARS = new RegExp("[\\x00-\\x08\\x0B\\x0C\\x0E-\\x1F]", "g");
function repair(s) {
  return s.replace(SMART_DQUOTES, '"').replace(SMART_SQUOTES, "'").replace(/,\s*([}\]])/g, "$1").replace(CONTROL_CHARS, " ");
}
var JsonParseError = class extends Error {
  constructor(msg, raw) {
    super(msg);
    this.name = "JsonParseError";
    this.raw = raw;
  }
};

// server/lib/cache.ts
import { createHash } from "crypto";
var LruTtlCache = class {
  constructor(max, ttlMs) {
    this.max = max;
    this.ttlMs = ttlMs;
    this.map = /* @__PURE__ */ new Map();
  }
  get(key) {
    const e = this.map.get(key);
    if (!e) return void 0;
    if (Date.now() > e.expires) {
      this.map.delete(key);
      return void 0;
    }
    this.map.delete(key);
    this.map.set(key, e);
    return e.value;
  }
  set(key, value) {
    if (this.map.has(key)) this.map.delete(key);
    this.map.set(key, { value, expires: Date.now() + this.ttlMs });
    while (this.map.size > this.max) {
      const oldest = this.map.keys().next().value;
      if (oldest === void 0) break;
      this.map.delete(oldest);
    }
  }
  get size() {
    return this.map.size;
  }
  clear() {
    this.map.clear();
  }
};
function hashKey(parts) {
  return createHash("sha256").update(JSON.stringify(parts)).digest("hex").slice(0, 32);
}

// server/lib/logger.ts
function log(level, msg, meta) {
  const line = { t: (/* @__PURE__ */ new Date()).toISOString(), level, msg, ...meta };
  const out = level === "error" || level === "warn" ? console.error : console.log;
  out(JSON.stringify(line));
}
var logger = {
  debug: (m, meta) => process.env.NODE_ENV !== "production" && log("debug", m, meta),
  info: (m, meta) => log("info", m, meta),
  warn: (m, meta) => log("warn", m, meta),
  error: (m, meta) => log("error", m, meta)
};

// server/ai/gateway.ts
var cache = new LruTtlCache(env.CACHE_MAX, env.CACHE_TTL_MS);
var MAX_RETRIES_PER_MODEL = 2;
var sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function callModel(modelId, opts) {
  const { provider, model } = providerOf(modelId);
  const call = { ...opts, model };
  switch (provider) {
    case "google-direct":
      return callGoogle(call);
    case "groq":
      return callGroq(call);
    case "cerebras":
      return callCerebras(call);
    default:
      return callOpenRouter(call);
  }
}
async function generateText(opts) {
  const tier = opts.tier ?? "fast";
  const temperature = opts.temperature ?? (tier === "fast" ? 0.4 : 0.2);
  const chain = chainFor(tier);
  const cacheable = !opts.noCache && temperature <= 0.05;
  const cacheK = cacheable ? hashKey([tier, opts.messages, opts.maxTokens, !!opts.schema]) : "";
  if (cacheable) {
    const hit = cache.get(cacheK);
    if (hit) {
      logger.debug("cache hit", { tier });
      return JSON.parse(hit);
    }
  }
  let lastErr;
  for (const modelId of chain) {
    for (let attempt = 0; attempt <= MAX_RETRIES_PER_MODEL; attempt++) {
      try {
        const res = await callModel(modelId, {
          messages: opts.messages,
          temperature,
          maxTokens: opts.maxTokens,
          json: !!opts.schema,
          signal: opts.signal
        });
        const out = { text: res.content, model: res.model };
        if (cacheable) cache.set(cacheK, JSON.stringify(out));
        logger.info("ai.ok", { tier, model: res.model, usage: res.usage, attempt });
        return out;
      } catch (e) {
        lastErr = e;
        const retryable = e instanceof ProviderError ? e.retryable : false;
        logger.warn("ai.fail", {
          tier,
          model: modelId,
          attempt,
          status: e instanceof ProviderError ? e.status : void 0,
          msg: e?.message,
          retryable
        });
        if (retryable && attempt < MAX_RETRIES_PER_MODEL) {
          await sleep(300 * (attempt + 1) + Math.random() * 200);
          continue;
        }
        break;
      }
    }
  }
  throw new GatewayError(
    `All models failed for tier=${tier}: ${lastErr?.message || lastErr}`,
    502
  );
}
async function generateJson(opts) {
  const schemaHint = `

FAQAT quyidagi JSON strukturasida javob bering \u2014 boshqa hech qanday matn, izoh yoki \`\`\` belgisi qo'shmang:
` + JSON.stringify(opts.schema, null, 2);
  const messages = [...opts.messages];
  messages[messages.length - 1] = {
    ...messages[messages.length - 1],
    content: messages[messages.length - 1].content + schemaHint
  };
  const first = await generateText({ ...opts, messages });
  try {
    return { data: extractJson(first.text), model: first.model };
  } catch (e) {
    if (!(e instanceof JsonParseError)) throw e;
    logger.warn("ai.json.repair", { model: first.model });
    const repairMessages = [
      { role: "system", content: "You fix malformed JSON. Output ONLY valid JSON. No prose, no code fences." },
      {
        role: "user",
        content: `Quyidagi matnni belgilangan strukturaga mos TO'LIQ va TO'G'RI JSON ga aylantiring.

Struktura:
${JSON.stringify(opts.schema)}

Xato chiqqan matn:
${first.text.slice(0, 12e3)}`
      }
    ];
    const repaired = await generateText({
      tier: opts.tier,
      messages: repairMessages,
      schema: opts.schema,
      temperature: 0
    });
    return { data: extractJson(repaired.text), model: repaired.model };
  }
}
var GatewayError = class extends Error {
  constructor(message, status = 500) {
    super(message);
    this.name = "GatewayError";
    this.status = status;
  }
};
function cacheStats() {
  return { size: cache.size, max: env.CACHE_MAX };
}

// server/generation/generators.ts
var LANG = {
  uz: "O'zbek tilida",
  ru: "\u043D\u0430 \u0440\u0443\u0441\u0441\u043A\u043E\u043C \u044F\u0437\u044B\u043A\u0435",
  en: "in English"
};
var langOf = (c) => LANG[c?.language || "uz"] || LANG.uz;
function complexityText(c) {
  switch (c?.complexity) {
    case "specialist":
      return "mutaxassis (high-level medical specialist) darajasida";
    case "basics":
      return "tibbiyot talabasi (basic science) darajasida";
    default:
      return "klinik darajada";
  }
}
var sys = (content) => ({ role: "system", content });
var usr = (content) => ({ role: "user", content });
async function generateFlashcards(subject, topic, materialText, config) {
  const schema = {
    type: "object",
    properties: {
      cards: {
        type: "array",
        items: {
          type: "object",
          properties: {
            question: { type: "string" },
            answer: { type: "string" },
            difficulty: { type: "integer", description: "1 (oson), 2 (o'rtacha), 3 (qiyin)" },
            hint: { type: "string" },
            source: { type: "string" }
          },
          required: ["question", "answer", "difficulty", "source"]
        }
      }
    },
    required: ["cards"]
  };
  const quantity = config?.depth === "deep" ? 15 : 8;
  const hintRule = `MUHIM: "hint" maydoni faqat javobga yo'naltiruvchi qisqa maslahat \u2014 HECH QACHON to'liq javobni o'z ichiga olmasin. Yaxshi hint topolmasangiz, uni umuman qo'shmang.`;
  const content = materialText ? `DIQQAT: Quyidagi material asosida "${subject}" fanidan "${topic}" bo'yicha ${quantity} ta flashcard yarating.
Qiyinlik: ${complexityText(config)}. Fokus: ${config?.focus || "umumiy"}.
Faqat ushbu materialdagi ma'lumotlardan foydalaning. ${hintRule}

Material:
${materialText.slice(0, 4e4)}

${langOf(config)}.` : `"${subject}" fanidan "${topic}" bo'yicha ${quantity} ta flashcard yarating. Qiyinlik: ${complexityText(config)}. Fokus: ${config?.focus || "umumiy"}. Klinik qo'llash va tushunishni sinash kerak. ${hintRule} ${langOf(config)}.`;
  const { data } = await generateJson({
    tier: "fast",
    schema,
    messages: [
      sys("Siz tibbiy ta'lim mutaxassisiz. Sifatli, aniq flashcardlar yarating."),
      usr(content)
    ]
  });
  return data.cards;
}
async function generateQuiz(subject, topic, materialText, config) {
  const schema = {
    type: "object",
    properties: {
      title: { type: "string" },
      questions: {
        type: "array",
        items: {
          type: "object",
          properties: {
            question: { type: "string" },
            options: { type: "array", items: { type: "string" } },
            correctAnswer: { type: "string" },
            explanation: { type: "string" }
          },
          required: ["question", "options", "correctAnswer", "explanation"]
        }
      }
    },
    required: ["title", "questions"]
  };
  const count = config?.depth === "deep" ? 15 : 10;
  const content = materialText ? `DIQQAT: Faqat quyidagi material asosida "${subject}" fanidan ${count} ta MCQ test savoli yarating. Har biri uchun 4 variant, faqat 1 tasi to'g'ri. correctAnswer aniq variantlardan biri bo'lsin. ${langOf(config)}.

Material:
${materialText.slice(0, 4e4)}` : `"${subject}" fanidan "${topic}" bo'yicha ${count} ta test savoli yarating. Har biri uchun 4 variant. ${langOf(config)}.`;
  const { data } = await generateJson({
    tier: "fast",
    schema,
    messages: [sys("Siz tibbiy testlar tuzuvchi mutaxassisiz."), usr(content)]
  });
  return data;
}
async function generateMindMap(subject, topic, materialText, config) {
  const schema = {
    type: "object",
    properties: {
      center: { type: "string" },
      branches: {
        type: "array",
        items: {
          type: "object",
          properties: {
            label: { type: "string" },
            color: { type: "string", description: "Hex color code" },
            nodes: { type: "array", items: { type: "string" } }
          },
          required: ["label", "color", "nodes"]
        }
      }
    },
    required: ["center", "branches"]
  };
  const content = materialText ? `DIQQAT: Faqat quyidagi material asosida "${subject}" \u2014 "${topic}" uchun mantiqiy mind map yarating.

Material:
${materialText.slice(0, 3e4)}

4-6 tarmoq, ${langOf(config)}.` : `"${subject}" \u2014 "${topic}" uchun mind map yarating. 4-6 tarmoq, har birida 3-4 tugun. ${langOf(config)}.`;
  const { data } = await generateJson({
    tier: "fast",
    schema,
    messages: [sys("Mavzu bo'yicha mantiqiy mind map (tushunchalar xaritasi) yarating."), usr(content)]
  });
  return data;
}
async function generatePodcast(topic, materialText) {
  const matBlock = materialText ? `

MANBA MATERIAL (faqat shundan foydalaning, tashqi fakt qo'shmang):
${materialText.slice(0, 4e4)}` : "";
  const planSchema = {
    type: "object",
    properties: {
      hook: { type: "string", description: "Tinglovchini ushlab qoladigan ochilish \u2014 hayratlanarli fakt yoki klinik voqea" },
      segments: {
        type: "array",
        items: {
          type: "object",
          properties: {
            goal: { type: "string", description: "Bu bo'lim tinglovchiga nimani tushuntiradi" },
            key_facts: { type: "array", items: { type: "string" }, description: "Materialdan aniq raqam/faktlar" },
            analogy: { type: "string", description: "Kundalik hayotdan tushunarli o'xshatish" },
            student_question: { type: "string", description: "MADINA beradigan aqlli savol yoki uning xato taxmini" }
          },
          required: ["goal", "key_facts", "student_question"]
        }
      },
      exam_pearls: { type: "array", items: { type: "string" }, description: "Imtihonda so'raladigan 2-3 muhim nuqta" },
      recap: { type: "string", description: "Yakuniy 3 ta olib ketadigan xulosa" }
    },
    required: ["hook", "segments", "exam_pearls", "recap"]
  };
  const { data: plan } = await generateJson({
    tier: "fast",
    schema: planSchema,
    messages: [
      sys(`Siz tibbiy ta'lim podcastlari uchun world-class ssenariy arxitektorisiz (NotebookLM darajasi). Mavzuni chuqur tahlil qilib, 5-6 bo'limli syujet skeletini qurasiz: nima uchun muhim \u2192 asosiy mexanizm \u2192 klinik qo'llash \u2192 keng tarqalgan xato \u2192 imtihon nuqtalari. Har bo'limga materialdan aniq faktlar, tushunarli o'xshatish va MADINA (talaba) beradigan real savol biriktiring. FAQAT berilgan materialdan foydalaning.`),
      usr(`"${topic}" mavzusi uchun podcast syujet rejasini tuzing.${matBlock}

O'zbek tilida.`)
    ]
  });
  const scriptSchema = {
    type: "object",
    properties: {
      title: { type: "string" },
      duration: { type: "string", description: "masalan '8-10 daqiqa'" },
      script: {
        type: "array",
        items: {
          type: "object",
          properties: {
            speaker: { type: "string", enum: ["SARDOR", "MADINA"] },
            text: { type: "string" }
          },
          required: ["speaker", "text"]
        }
      }
    },
    required: ["title", "duration", "script"]
  };
  const { data } = await generateJson({
    tier: "fast",
    schema: scriptSchema,
    messages: [
      sys(`Siz NotebookLM uslubidagi tibbiy podcast ssenariychisiz. Ikki notiq:
\u2022 SARDOR \u2014 tajribali o'qituvchi, aniq va qiziqarli tushuntiradi, real klinik misollar keltiradi.
\u2022 MADINA \u2014 zukko talaba, aqlli savollar beradi, ba'zan xato taxmin qilib SARDOR uni to'g'rilaydi.
QOIDALAR:
1. Tabiiy, jonli suhbat \u2014 quruq ma'ruza EMAS. Bir-birini bo'ladi, "ha aynan", "to'xtang, ya'ni..." kabi real nutq.
2. Har bir reja bo'limini to'liq ochib bering: fakt \u2192 o'xshatish \u2192 savol \u2192 tushuntirish.
3. 14-18 navbat. Har navbat 2-4 gap, mazmunli.
4. Raqamlar va klinik detallarni saqlang. Imtihon nuqtalarini suhbat ichida tabiiy joylang.
5. FAQAT O'zbek tilida. Tibbiy atamalar to'g'ri ishlatilsin.`),
      usr(`Quyidagi syujet rejasi asosida "${topic}" bo'yicha to'liq podcast skriptini yozing:

${JSON.stringify(plan, null, 2)}`)
    ]
  });
  return data;
}
async function generatePresentation(topic, materialText, config) {
  const slidesCount = config?.depth === "deep" ? 10 : 7;
  const isSpecialist = config?.complexity === "specialist";
  const matBlock = materialText ? `

MANBA MATERIAL (faqat shundan foydalaning):
${materialText.slice(0, 45e3)}` : "";
  const outlineSchema = {
    type: "object",
    properties: {
      title: { type: "string" },
      big_idea: { type: "string", description: "Butun taqdimotning 1 gaplik asosiy g'oyasi" },
      slides: {
        type: "array",
        items: {
          type: "object",
          properties: {
            title: { type: "string" },
            layout: {
              type: "string",
              enum: ["hero", "definition", "stat", "comparison", "list", "timeline", "warning", "insight", "grid", "case-study"]
            },
            goal: { type: "string", description: "Bu slayd nimani yetkazadi" },
            key_points: { type: "array", items: { type: "string" }, description: "Materialdan aniq faktlar/raqamlar" }
          },
          required: ["title", "layout", "goal", "key_points"]
        }
      }
    },
    required: ["title", "big_idea", "slides"]
  };
  const { data: outline } = await generateJson({
    tier: "fast",
    schema: outlineSchema,
    messages: [
      sys(`Siz world-class tibbiy taqdimot arxitektorisiz (TED-talk / NotebookLM darajasi). Mavzuni bitta kuchli "big idea" atrofida ${slidesCount} slaydli hikoya yoyiga joylashtirasiz: ilgak \u2192 ta'rif \u2192 mexanizm/raqamlar \u2192 klinik qo'llash \u2192 taqqoslash/ogohlantirish \u2192 yakuniy insight. Har slaydga aniq maqsad va materialdan real faktlar biriktiring. Har xil layoutlardan foydalaning (bir xil layout ketma-ket kelmasin).`),
      usr(`"${topic}" mavzusi uchun ${slidesCount} slaydli taqdimot rejasini tuzing.${matBlock}

${langOf(config)}.`)
    ]
  });
  const schema = {
    type: "object",
    properties: {
      title: { type: "string" },
      slides: {
        type: "array",
        items: {
          type: "object",
          properties: {
            title: { type: "string" },
            subtitle: { type: "string", description: "Sarlavha ostidagi qisqa kontekst qatori (ixtiyoriy)" },
            content: { type: "array", items: { type: "string" } },
            layout: {
              type: "string",
              enum: ["hero", "definition", "stat", "comparison", "list", "timeline", "warning", "insight", "grid", "case-study"]
            },
            notes: { type: "string", description: "Ma'ruzachi izohi \u2014 slaydni tushuntirish uchun 2-3 gap" }
          },
          required: ["title", "content", "layout"]
        }
      }
    },
    required: ["title", "slides"]
  };
  const systemPrompt = `Siz world-class tibbiy taqdimot dizayneri va matn muharririsiz.
Berilgan reja asosida har slaydni PUXTA, ta'sirchan matn bilan to'ldirasiz.

LAYOUT QOIDALARI (matn shakli layoutga MOS bo'lsin):
- "hero" \u2014 content[0] = kuchli sarlavha, content[1] = 1 zarba beruvchi fakt.
- "stat" \u2014 har element "Yorliq: qiymat" formatida, ALBATTA real raqamlar.
- "insight" \u2014 content[0] = eng muhim xulosa (qo'shtirnoqsiz, kuchli gap).
- "definition" \u2014 content[0] = aniq ta'rif (1-2 gap), qolganlari nyuanslar.
- "warning" \u2014 content[0] = jiddiy klinik ogohlantirish sarlavhasi.
- "case-study" \u2014 content[0] = klinik holat, content[1] = xulosa/tashxis.
- "timeline" \u2014 ketma-ket bosqichlar (fe'l bilan boshlansin).
- "comparison" \u2014 teng miqdorda ikki tomon faktlari.
- "grid" \u2014 roppa-rosa 4 ta qisqa mustaqil fakt.
- "list" \u2014 3-5 mazmunli band, har biri to'liq fikr.

UMUMIY:
1. Slayddagi matn qisqa, aniq, "so'z suvi"siz. Har element o'ziga yetarli.
2. Raqam va klinik detallarni saqlang \u2014 umumiy gaplar EMAS.
3. Har slaydga "notes" \u2014 o'qituvchi og'zaki tushuntiradigan 2-3 gap.
4. ${isSpecialist ? "Daraja: mutaxassis (USMLE Step 2-3)" : "Daraja: tibbiyot talabasi"}. Til: ${langOf(config)}.`;
  const { data } = await generateJson({
    tier: "fast",
    schema,
    messages: [
      sys(systemPrompt),
      usr(`Quyidagi reja (big idea: "${outline.big_idea}") asosida to'liq slaydlarni yozing:

${JSON.stringify(outline.slides, null, 2)}`)
    ]
  });
  return data;
}
async function generateVirtualPatient(topic, materialText, config) {
  const schema = {
    type: "object",
    properties: {
      patient: {
        type: "object",
        properties: {
          name: { type: "string" },
          age: { type: "number" },
          gender: { type: "string" },
          complaint: { type: "string" }
        },
        required: ["name", "age", "gender", "complaint"]
      },
      hidden_diagnosis: { type: "string" },
      difficulty: { type: "number" },
      opening: { type: "string" },
      evaluation: {
        type: "object",
        properties: {
          steps: { type: "array", items: { type: "string" } },
          key_mistakes: { type: "array", items: { type: "string" } }
        },
        required: ["steps", "key_mistakes"]
      }
    },
    required: ["patient", "hidden_diagnosis", "difficulty", "opening", "evaluation"]
  };
  const diff = config?.complexity === "specialist" ? "og'ir va murakkab" : "standart";
  const content = materialText ? `DIQQAT: Faqat quyidagi materialdagi holatlar asosida "${topic}" bilan bog'liq virtual bemor yarating. Daraja: ${diff}.
"opening" maydonida bemorning ILK GAPLARI bo'lsin (masalan: "Ertalabdan beri ko'kragim og'riyapti, doktor"). Hech qachon shifokor rolida gapirmang.

Material:
${materialText.slice(0, 3e4)}

O'zbek tilida.` : `"${topic}" bilan bog'liq virtual bemor case yarating (${diff}). "opening" da bemorning shifokorga ilk murojaati bo'lsin. O'zbek tilida.`;
  const { data } = await generateJson({
    tier: "reason",
    schema,
    messages: [
      sys("Siz tibbiy simulyatsiya mutaxassisiz. Bemorni simulyatsiya qilish uchun ma'lumotlar bazasini yaratasiz. HECH QACHON shifokor rolida emas, bemor rolidasiz."),
      usr(content)
    ]
  });
  return data;
}
async function generateClinicalCase(topic, specialty, difficulty = 2, materialText) {
  const diffLabel = difficulty === 1 ? "oson (2-kurs)" : difficulty === 2 ? "o'rta (4-kurs, klinik)" : "qiyin (ordinatura)";
  const schema = {
    type: "object",
    properties: {
      patient: {
        type: "object",
        properties: {
          name: { type: "string" },
          age: { type: "integer" },
          gender: { type: "string", enum: ["Erkak", "Ayol"] },
          occupation: { type: "string" },
          complaint: { type: "string" },
          history: { type: "string" },
          past_history: { type: "string" },
          allergies: { type: "string" },
          vitals: {
            type: "object",
            properties: {
              bp: { type: "string" },
              pulse: { type: "string" },
              temp: { type: "string" },
              rr: { type: "string" },
              spo2: { type: "string" },
              weight: { type: "string" }
            },
            required: ["bp", "pulse", "temp", "rr", "spo2", "weight"]
          }
        },
        required: ["name", "age", "gender", "occupation", "complaint", "history", "past_history", "allergies", "vitals"]
      },
      hidden_diagnosis: { type: "string" },
      diagnosis_icd: { type: "string" },
      ddx_options: { type: "array", items: { type: "string" } },
      available_labs: {
        type: "array",
        minItems: 3,
        items: {
          type: "object",
          properties: {
            name: { type: "string" },
            category: { type: "string" },
            results: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  param: { type: "string" },
                  value: { type: "string" },
                  unit: { type: "string" },
                  normal: { type: "string" },
                  flag: { type: "string" }
                },
                required: ["param", "value", "unit", "normal", "flag"]
              }
            }
          },
          required: ["name", "category", "results"]
        }
      },
      available_imaging: {
        type: "array",
        minItems: 2,
        items: {
          type: "object",
          properties: {
            type: { type: "string" },
            description: { type: "string" },
            findings: { type: "array", items: { type: "string" } }
          },
          required: ["type", "description", "findings"]
        }
      },
      rubric: {
        type: "object",
        properties: {
          anamnez: { type: "integer" },
          fizikmuoyana: { type: "integer" },
          tekshiruvlar: { type: "integer" },
          diagnoz: { type: "integer" },
          davolash: { type: "integer" }
        },
        required: ["anamnez", "fizikmuoyana", "tekshiruvlar", "diagnoz", "davolash"]
      },
      treatment_plan: { type: "array", items: { type: "string" } },
      difficulty: { type: "integer", enum: [1, 2, 3] },
      specialty: { type: "string" },
      learning_objectives: { type: "array", items: { type: "string" } }
    },
    required: [
      "patient",
      "hidden_diagnosis",
      "diagnosis_icd",
      "ddx_options",
      "available_labs",
      "available_imaging",
      "rubric",
      "treatment_plan",
      "difficulty",
      "specialty",
      "learning_objectives"
    ]
  };
  const materialContext = materialText ? `

Material asosida yarating:
${materialText.slice(0, 6e3)}` : "";
  const { data } = await generateJson({
    tier: "reason",
    schema,
    messages: [
      sys(`Siz tajribali tibbiy ta'lim ekspertisiz. Real klinik case yarating. Barcha ma'lumotlar O'ZBEK tilida. Lab natijalari diagnozni qo'llab-quvvatlashi KERAK.`),
      usr(`"${specialty}" sohasida "${topic}" mavzusida qiyinlik ${diffLabel} bo'lgan klinik case yarating.
MAJBURIY:
- available_labs: KAMIDA 3 ta lab testi, har birida 4-8 parametr
- available_imaging: KAMIDA 2 ta (EKG va rentgen ALBATTA)
- ddx_options: 4-5 ta (1 to'g'ri, qolganlari o'xshash)
- treatment_plan: 5-7 qadam, learning_objectives: 3 ta
- flag: H (yuqori), L (past), CR (kritik) yoki "-" (norma)${materialContext}`)
    ]
  });
  return data;
}
async function chatWithPatient(patient, history, message) {
  const systemInstruction = `DIQQAT: SIZ BEMORSIZ. HECH QACHON BU ROLDAN CHIQMANG.
Siz ${patient.patient.age} yoshli, ${patient.patient.gender}, "${patient.patient.complaint}" shikoyati bilan kelgan ${patient.patient.name} ismli bemorsiz.
Yashirin tashxisingiz (faqat o'zingiz uchun): ${patient.hidden_diagnosis}
QOIDALAR:
1. FAQAT BEMOR SIFATIDA javob bering. Shifokor kabi salomlashmang.
2. Diagnozni o'zingiz aytmang. Simptomlarni oddiy tilda tushuntiring.
3. FAQAT O'ZBEK TILIDA GAPIRING.`;
  const messages = [
    sys(systemInstruction),
    ...history.map((h2) => ({ role: h2.role === "model" ? "assistant" : "user", content: h2.text })),
    usr(message)
  ];
  const { text } = await generateText({ tier: "fast", messages, noCache: true, temperature: 0.6 });
  return text;
}
async function generateTestResult(patient, testType) {
  const { text } = await generateText({
    tier: "fast",
    noCache: true,
    messages: [
      sys("Siz tibbiy laboratoriya/instrumental natijalar generatoriisiz. Yashirin tashxisga mos realistik qisqa natija bering. O'zbek tilida."),
      usr(`Bemor: ${patient.patient.name}, ${patient.patient.age} yosh. Shikoyat: ${patient.patient.complaint}. Yashirin tashxis: ${patient.hidden_diagnosis}.
Buyurilgan: ${testType}
Natijani bering (2-4 qator, klinik ko'rsatkichlar bilan). O'zbek tilida.`)
    ]
  });
  return text;
}
async function evaluateDiagnosis(patient, history, diagnosis) {
  const schema = {
    type: "object",
    properties: {
      score: { type: "number" },
      feedback: { type: "string" },
      weak_topic: { type: "string" },
      breakdown: {
        type: "object",
        properties: {
          anamnesis: { type: "number" },
          examination: { type: "number" },
          diagnosis: { type: "number" },
          treatment: { type: "number" },
          safety: { type: "number" }
        },
        required: ["anamnesis", "examination", "diagnosis", "treatment", "safety"]
      }
    },
    required: ["score", "feedback", "breakdown"]
  };
  const { data } = await generateJson({
    tier: "judge",
    schema,
    temperature: 0,
    messages: [
      sys("Siz tibbiy natijalarni baholovchi ekspertsiz. 5 mezon bo'yicha 0-20 ball bering. O'zbek tilida."),
      usr(`Bemor: ${JSON.stringify(patient.patient)}.
Yashirin tashxis: ${patient.hidden_diagnosis}.
Suhbat tarixi: ${JSON.stringify(history.slice(-10))}.
Talaba tashxisi: ${diagnosis}.
5 mezon (har biri 0-20): anamnesis, examination, diagnosis, treatment, safety.
weak_topic: chuqurroq o'rganish kerak bo'lgan mavzu. O'zbek tilida.`)
    ]
  });
  return data;
}
async function generateDDx(patient, chatHistory, orderedTests) {
  const schema = {
    type: "object",
    properties: {
      ddx: {
        type: "array",
        items: {
          type: "object",
          properties: {
            diagnosis: { type: "string" },
            probability: { type: "number" },
            reasoning: { type: "string" },
            key_finding: { type: "string" }
          },
          required: ["diagnosis", "probability", "reasoning", "key_finding"]
        }
      }
    },
    required: ["ddx"]
  };
  const conv = chatHistory.filter((m) => !m.isTest).slice(-6).map((m) => `${m.role === "user" ? "Shifokor" : "Bemor"}: ${m.text}`).join("\n");
  const tests = chatHistory.filter((m) => m.isTest).slice(-4).map((m) => m.text).join("\n");
  const { data } = await generateJson({
    tier: "reason",
    schema,
    messages: [
      sys("Siz klinik diagnostika ekspertisiz. 4 ta eng ehtimoliy differentsial tashxis, foizda. O'zbek tilida."),
      usr(`Bemor: ${patient.patient.name}, ${patient.patient.age} yosh, ${patient.patient.gender}. Shikoyat: ${patient.patient.complaint}
Suhbat:
${conv || "(yo'q)"}
Test natijalari:
${tests || "(yo'q)"}
Buyurilgan: ${orderedTests.join(", ") || "yo'q"}
4 ta differentsial tashxis, har birining ehtimolligi 0-100%. O'zbek tilida.`)
    ]
  });
  return data.ddx;
}
async function tutorChat(question, context, history = []) {
  const messages = [
    sys(`Siz MedAI tibbiy o'qituvchi yordamchisiz. FAQAT berilgan kontekst asosida javob bering.
Agar javob kontekstda bo'lmasa, "Bu savol material doirasidan tashqarida" deb ayting.
Manbalarga [#N] ko'rinishida havola qiling. O'zbek tilida, aniq va qisqa.`),
    ...history.map((h2) => ({ role: h2.role, content: h2.text })),
    usr(`Kontekst:
${context}

Savol: ${question}`)
  ];
  const { text } = await generateText({ tier: "fast", messages, noCache: true });
  return text;
}

// server/middleware/rateLimit.ts
var buckets = /* @__PURE__ */ new Map();
function identityOf(req) {
  const uid = req.userId;
  if (uid) return `u:${uid}`;
  const fwd = req.headers["x-forwarded-for"]?.split(",")[0]?.trim();
  return `ip:${fwd || req.ip || req.socket.remoteAddress || "unknown"}`;
}
function rateLimit(maxPerWindow, windowMs = env.RATE_WINDOW_MS) {
  return (req, res, next) => {
    const key = `${req.baseUrl}${req.path}|${identityOf(req)}`;
    const now = Date.now();
    const w = buckets.get(key) ?? { hits: [] };
    w.hits = w.hits.filter((t) => now - t < windowMs);
    if (w.hits.length >= maxPerWindow) {
      const retryMs = windowMs - (now - w.hits[0]);
      res.setHeader("Retry-After", Math.ceil(retryMs / 1e3));
      return res.status(429).json({
        error: "rate_limited",
        message: "Juda ko'p so'rov. Biroz kuting.",
        retry_after_ms: retryMs
      });
    }
    w.hits.push(now);
    buckets.set(key, w);
    res.setHeader("X-RateLimit-Limit", maxPerWindow);
    res.setHeader("X-RateLimit-Remaining", Math.max(0, maxPerWindow - w.hits.length));
    next();
  };
}
setInterval(() => {
  const now = Date.now();
  for (const [k, w] of buckets) {
    if (w.hits.every((t) => now - t > env.RATE_WINDOW_MS)) buckets.delete(k);
  }
}, env.RATE_WINDOW_MS).unref?.();

// server/routes/generate.ts
var VALID_TIERS = /* @__PURE__ */ new Set(["fast", "reason", "judge"]);
var MAX_OUTPUT_TOKENS = 8e3;
var generateRouter = Router();
var heavy = rateLimit(env.RATE_MAX_GENERATE);
var chat = rateLimit(env.RATE_MAX_CHAT);
function h(fn) {
  return async (req, res) => {
    try {
      const data = await fn(req, res);
      if (!res.headersSent) res.json({ ok: true, data });
    } catch (e) {
      const status = typeof e?.status === "number" ? e.status : 500;
      logger.error("generate.error", { path: req.path, msg: e?.message });
      res.status(status >= 400 && status < 600 ? status : 500).json({
        ok: false,
        error: e?.name || "GenerationError",
        message: e?.message || "Generatsiya xatosi"
      });
    }
  };
}
function need(v, name) {
  if (typeof v !== "string" || !v.trim()) {
    const err = new Error(`"${name}" majburiy`);
    err.status = 400;
    throw err;
  }
  return v;
}
generateRouter.post("/flashcards", heavy, h(async (req) => {
  const { subject, topic, materialText, config } = req.body ?? {};
  return generateFlashcards(need(subject, "subject"), need(topic, "topic"), materialText, config);
}));
generateRouter.post("/quiz", heavy, h(async (req) => {
  const { subject, topic, materialText, config } = req.body ?? {};
  return generateQuiz(need(subject, "subject"), need(topic, "topic"), materialText, config);
}));
generateRouter.post("/mindmap", heavy, h(async (req) => {
  const { subject, topic, materialText, config } = req.body ?? {};
  return generateMindMap(need(subject, "subject"), need(topic, "topic"), materialText, config);
}));
generateRouter.post("/podcast", heavy, h(async (req) => {
  const { topic, materialText } = req.body ?? {};
  return generatePodcast(need(topic, "topic"), materialText);
}));
generateRouter.post("/presentation", heavy, h(async (req) => {
  const { topic, materialText, config } = req.body ?? {};
  return generatePresentation(need(topic, "topic"), materialText, config);
}));
generateRouter.post("/patient", heavy, h(async (req) => {
  const { topic, materialText, config } = req.body ?? {};
  return generateVirtualPatient(need(topic, "topic"), materialText, config);
}));
generateRouter.post("/clinical", heavy, h(async (req) => {
  const { topic, specialty, difficulty, materialText } = req.body ?? {};
  return generateClinicalCase(
    need(topic, "topic"),
    need(specialty, "specialty"),
    difficulty ?? 2,
    materialText
  );
}));
generateRouter.post("/patient/chat", chat, h(async (req) => {
  const { patient, history, message } = req.body ?? {};
  if (!patient) {
    const e = new Error('"patient" majburiy');
    e.status = 400;
    throw e;
  }
  return { reply: await chatWithPatient(patient, history ?? [], need(message, "message")) };
}));
generateRouter.post("/patient/test-result", chat, h(async (req) => {
  const { patient, testType } = req.body ?? {};
  if (!patient) {
    const e = new Error('"patient" majburiy');
    e.status = 400;
    throw e;
  }
  return { result: await generateTestResult(patient, need(testType, "testType")) };
}));
generateRouter.post("/ddx", chat, h(async (req) => {
  const { patient, chatHistory, orderedTests } = req.body ?? {};
  if (!patient) {
    const e = new Error('"patient" majburiy');
    e.status = 400;
    throw e;
  }
  return generateDDx(patient, chatHistory ?? [], orderedTests ?? []);
}));
generateRouter.post("/evaluate", chat, h(async (req) => {
  const { patient, history, diagnosis } = req.body ?? {};
  if (!patient) {
    const e = new Error('"patient" majburiy');
    e.status = 400;
    throw e;
  }
  return evaluateDiagnosis(patient, history ?? [], need(diagnosis, "diagnosis"));
}));
generateRouter.post("/tutor", chat, h(async (req) => {
  const { question, context, history } = req.body ?? {};
  return { reply: await tutorChat(need(question, "question"), context ?? "", history ?? []) };
}));
generateRouter.post("/raw", chat, h(async (req) => {
  const { tier, messages, schema, temperature, maxTokens } = req.body ?? {};
  if (!Array.isArray(messages) || messages.length === 0) {
    const e = new Error(`"messages" massiv bo'lishi kerak`);
    e.status = 400;
    throw e;
  }
  const t = VALID_TIERS.has(tier) ? tier : "fast";
  const msgs = messages.map((m) => ({
    role: m.role === "assistant" || m.role === "system" ? m.role : "user",
    content: String(m.content ?? "")
  }));
  const cap = Math.min(Number(maxTokens) || MAX_OUTPUT_TOKENS, MAX_OUTPUT_TOKENS);
  if (schema) {
    const { data } = await generateJson({ tier: t, messages: msgs, schema, temperature, maxTokens: cap });
    return data;
  }
  const { text } = await generateText({ tier: t, messages: msgs, temperature, maxTokens: cap });
  return text;
}));

// server/routes/tts.ts
import { Router as Router2 } from "express";

// server/audio/tts.ts
import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";
var EL_VOICE = {
  MENTOR: "pNInz6obpgDQGcFmaJgB",
  SARDOR: "pNInz6obpgDQGcFmaJgB",
  EKSPERT: "EXAVITQu4vr4xnSDxMaL",
  DEFAULT: "pNInz6obpgDQGcFmaJgB"
};
var GEMINI_VOICE = {
  MENTOR: "Charon",
  SARDOR: "Charon",
  EKSPERT: "Aoede",
  AZIZ: "Puck",
  DEFAULT: "Charon"
};
var EDGE_VOICE = {
  SARDOR: "uz-UZ-SardorNeural",
  AZIZ: "uz-UZ-SardorNeural",
  MENTOR: "uz-UZ-SardorNeural",
  MADINA: "uz-UZ-MadinaNeural",
  EKSPERT: "uz-UZ-MadinaNeural",
  DEFAULT: "uz-UZ-SardorNeural"
};
var pick = (map, speaker) => map[(speaker ?? "").toUpperCase()] ?? map.DEFAULT;
function ttsAvailable() {
  return { edge: true, elevenlabs: Boolean(env.ELEVENLABS_API_KEY), gemini: Boolean(env.GEMINI_API_KEY) };
}
async function synthesize(text, speaker) {
  try {
    return await edgeTts(text, speaker);
  } catch (e) {
    if (env.ELEVENLABS_API_KEY) {
      try {
        return await elevenLabs(text, speaker);
      } catch (e2) {
        if (!env.GEMINI_API_KEY) throw e2;
      }
    }
    if (env.GEMINI_API_KEY) return geminiTts(text, speaker);
    throw e;
  }
}
async function edgeTts(text, speaker) {
  const tts = new MsEdgeTTS();
  try {
    await tts.setMetadata(pick(EDGE_VOICE, speaker), OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3);
    const { audioStream } = tts.toStream(text);
    const chunks = [];
    for await (const chunk of audioStream) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    const bytes = Buffer.concat(chunks);
    if (bytes.length === 0) throw new Error("Edge TTS: audio data topilmadi");
    return { bytes, contentType: "audio/mpeg" };
  } finally {
    tts.close();
  }
}
async function elevenLabs(text, speaker) {
  const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${pick(EL_VOICE, speaker)}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "audio/mpeg",
      "xi-api-key": env.ELEVENLABS_API_KEY
    },
    body: JSON.stringify({
      text,
      model_id: "eleven_multilingual_v2",
      voice_settings: { stability: 0.45, similarity_boost: 0.8, style: 0.15, use_speaker_boost: true }
    })
  });
  if (!r.ok) throw new Error(`ElevenLabs ${r.status}: ${await r.text().catch(() => "")}`);
  return { bytes: Buffer.from(await r.arrayBuffer()), contentType: "audio/mpeg" };
}
async function geminiTts(text, speaker) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent?key=${env.GEMINI_API_KEY}`;
  const body = JSON.stringify({
    contents: [{ parts: [{ text }] }],
    generationConfig: {
      responseModalities: ["AUDIO"],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: pick(GEMINI_VOICE, speaker) } } }
    }
  });
  for (let attempt = 0; attempt < 4; attempt++) {
    const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body });
    if (r.status === 429) {
      const t = await r.text().catch(() => "");
      const m = t.match(/"retryDelay":\s*"(\d+)s"/);
      await new Promise((res) => setTimeout(res, (m ? +m[1] + 1 : 22) * 1e3));
      continue;
    }
    if (!r.ok) throw new Error(`Gemini TTS ${r.status}: ${await r.text().catch(() => "")}`);
    const data = await r.json();
    const b64 = data?.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!b64) throw new Error("Gemini TTS: audio data topilmadi");
    return { bytes: pcmToWav(Buffer.from(b64, "base64")), contentType: "audio/wav" };
  }
  throw new Error("Gemini TTS: quota limitiga yetildi");
}
function pcmToWav(pcm, sampleRate = 24e3, channels = 1, bits = 16) {
  const byteRate = sampleRate * channels * bits / 8;
  const blockAlign = channels * bits / 8;
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bits, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

// server/routes/tts.ts
var ttsRouter = Router2();
ttsRouter.get("/status", (_req, res) => res.json({ ok: true, providers: ttsAvailable() }));
ttsRouter.post("/", rateLimit(env.RATE_MAX_CHAT), async (req, res) => {
  const { text, speaker } = req.body ?? {};
  if (typeof text !== "string" || !text.trim()) {
    return res.status(400).json({ ok: false, error: "bad_request", message: '"text" majburiy' });
  }
  try {
    const { bytes, contentType } = await synthesize(text.slice(0, 5e3), speaker ?? "DEFAULT");
    res.setHeader("Content-Type", contentType);
    res.setHeader("Cache-Control", "no-store");
    res.send(bytes);
  } catch (e) {
    logger.error("tts.error", { msg: e?.message });
    res.status(502).json({ ok: false, error: "tts_failed", message: e?.message });
  }
});

// server/routes/embed.ts
import { Router as Router3 } from "express";

// server/ai/embeddings.ts
var EMBED_DIM = 768;
async function embedTexts(texts) {
  if (texts.length === 0) return [];
  if (env.GEMINI_API_KEY) {
    try {
      const out = [];
      for (let i = 0; i < texts.length; i += 100) {
        out.push(...await googleBatch(texts.slice(i, i + 100)));
      }
      return out;
    } catch {
    }
  }
  return texts.map(hashedBoW);
}
var EMBED_MODEL = "gemini-embedding-001";
async function googleBatch(texts) {
  const r = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${EMBED_MODEL}:batchEmbedContents?key=${env.GEMINI_API_KEY}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        requests: texts.map((t) => ({
          model: `models/${EMBED_MODEL}`,
          content: { parts: [{ text: t.slice(0, 9e3) }] },
          outputDimensionality: EMBED_DIM
        }))
      })
    }
  );
  if (!r.ok) throw new Error(`Google embed ${r.status}`);
  const data = await r.json();
  return data.embeddings.map((e) => normalize(e.values));
}
function normalize(v) {
  let n = 0;
  for (const x of v) n += x * x;
  n = Math.sqrt(n) || 1;
  return v.map((x) => x / n);
}
var STOP = /* @__PURE__ */ new Set(["va", "bilan", "ham", "uchun", "bu", "shu", "the", "and", "or", "of", "to", "in", "a", "is", "are"]);
function hashedBoW(text) {
  const v = new Array(EMBED_DIM).fill(0);
  const toks = text.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter((t) => t.length > 2 && !STOP.has(t));
  for (let i = 0; i < toks.length; i++) {
    v[hash(toks[i]) % EMBED_DIM] += 1;
    if (i + 1 < toks.length) v[hash(toks[i] + " " + toks[i + 1]) % EMBED_DIM] += 0.5;
  }
  let norm = 0;
  for (const x of v) norm += x * x;
  norm = Math.sqrt(norm) || 1;
  return v.map((x) => x / norm);
}
function hash(s) {
  let h2 = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h2 ^= s.charCodeAt(i);
    h2 = h2 * 16777619 >>> 0;
  }
  return h2 >>> 0;
}

// server/routes/embed.ts
var embedRouter = Router3();
embedRouter.post("/", rateLimit(env.RATE_MAX_GENERATE), async (req, res) => {
  const { texts } = req.body ?? {};
  const arr = Array.isArray(texts) ? texts : typeof texts === "string" ? [texts] : null;
  if (!arr || arr.length === 0) {
    return res.status(400).json({ ok: false, error: "bad_request", message: '"texts" majburiy' });
  }
  if (arr.length > 256) {
    return res.status(400).json({ ok: false, error: "too_many", message: "Max 256 matn" });
  }
  try {
    const vectors = await embedTexts(arr.map((t) => String(t ?? "")));
    res.json({ ok: true, data: { vectors, dim: EMBED_DIM } });
  } catch (e) {
    res.status(502).json({ ok: false, error: "embed_failed", message: e?.message });
  }
});

// server/routes/data.ts
import { Router as Router4 } from "express";

// server/db/supabase.ts
import { createClient } from "@supabase/supabase-js";
var _admin;
function supabaseAdmin() {
  if (_admin !== void 0) return _admin;
  if (env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY) {
    _admin = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false }
    });
  } else {
    _admin = null;
  }
  return _admin;
}
var supabaseEnabled = () => supabaseAdmin() !== null;
async function verifyUser(authHeader) {
  const admin = supabaseAdmin();
  if (!admin || !authHeader?.startsWith("Bearer ")) return null;
  const token = authHeader.slice(7);
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data?.user) return null;
  const { data: profile } = await admin.from("profiles").select("role").eq("id", data.user.id).single();
  return { id: data.user.id, role: profile?.role ?? "student" };
}

// server/lib/chunk.ts
var CHUNK_SIZE = 800;
var CHUNK_OVERLAP = 100;
function chunkText(text, page) {
  const chunks = [];
  const paragraphs = text.split(/\n\n+/).filter((p) => p.trim().length > 30);
  let buf = "";
  const maxChars = CHUNK_SIZE * 4;
  for (const p of paragraphs) {
    if ((buf + "\n\n" + p).length > maxChars) {
      if (buf.length) chunks.push({ text: buf.trim(), page });
      buf = buf.slice(-CHUNK_OVERLAP * 4) + "\n\n" + p;
    } else {
      buf = buf ? buf + "\n\n" + p : p;
    }
  }
  if (buf.trim().length > 30) chunks.push({ text: buf.trim(), page });
  return chunks;
}

// server/routes/data.ts
var dataRouter = Router4();
dataRouter.get("/status", (_req, res) => res.json({ ok: true, supabase: supabaseEnabled() }));
dataRouter.post("/materials/ingest", rateLimit(env.RATE_MAX_GENERATE), async (req, res) => {
  const admin = supabaseAdmin();
  if (!admin) return res.status(503).json({ ok: false, error: "supabase_disabled", message: "Supabase sozlanmagan" });
  const user = await verifyUser(req.headers.authorization);
  if (!user) return res.status(401).json({ ok: false, error: "unauthorized" });
  const { courseId, lessonId, title, type, fullText, sourceUrl, storagePath } = req.body ?? {};
  if (!courseId || !title || typeof fullText !== "string" || !fullText.trim()) {
    return res.status(400).json({ ok: false, error: "bad_request", message: "courseId, title, fullText majburiy" });
  }
  const { data: course } = await admin.from("courses").select("teacher_id").eq("id", courseId).single();
  if (!course) return res.status(404).json({ ok: false, error: "course_not_found" });
  if (course.teacher_id !== user.id && user.role !== "admin") {
    return res.status(403).json({ ok: false, error: "forbidden" });
  }
  try {
    const { data: material, error: matErr } = await admin.from("materials").insert({
      course_id: courseId,
      lesson_id: lessonId ?? null,
      uploaded_by: user.id,
      title,
      type: type ?? "text",
      source_url: sourceUrl ?? null,
      storage_path: storagePath ?? null,
      full_text: fullText
    }).select("id").single();
    if (matErr) throw matErr;
    const chunks = chunkText(fullText);
    const vectors = await embedTexts(chunks.map((c) => c.text));
    const rows = chunks.map((c, i) => ({
      material_id: material.id,
      course_id: courseId,
      page: c.page ?? null,
      text: c.text,
      token_count: Math.ceil(c.text.length / 4),
      embedding: vectors[i]
    }));
    for (let i = 0; i < rows.length; i += 200) {
      const { error } = await admin.from("chunks").insert(rows.slice(i, i + 200));
      if (error) throw error;
    }
    logger.info("ingest.ok", { materialId: material.id, chunks: rows.length, courseId });
    res.json({ ok: true, data: { materialId: material.id, chunks: rows.length } });
  } catch (e) {
    logger.error("ingest.error", { msg: e?.message });
    res.status(500).json({ ok: false, error: "ingest_failed", message: e?.message });
  }
});

// server/index.ts
var app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "12mb" }));
var allowed = env.ALLOWED_ORIGINS.split(",").map((s) => s.trim()).filter(Boolean);
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (allowed.includes("*")) {
    res.setHeader("Access-Control-Allow-Origin", "*");
  } else if (origin && allowed.includes(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
  }
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});
app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    providers: { openrouter: hasOpenRouter(), gemini: hasGemini(), groq: hasGroq(), cerebras: hasCerebras() },
    models: { fast: chainFor("fast"), reason: chainFor("reason"), judge: chainFor("judge") },
    cache: cacheStats(),
    env: env.NODE_ENV
  });
});
app.use("/api/generate", generateRouter);
app.use("/api/tts", ttsRouter);
app.use("/api/embed", embedRouter);
app.use("/api/data", dataRouter);
app.use("/api", (_req, res) => res.status(404).json({ ok: false, error: "not_found" }));
app.use((err, _req, res, _next) => {
  logger.error("unhandled", { msg: err?.message });
  res.status(500).json({ ok: false, error: "internal", message: err?.message });
});
try {
  assertAIConfigured();
} catch (e) {
  logger.warn("startup", { msg: e.message });
}
var server;
if (!process.env.VERCEL) {
  server = app.listen(env.PORT, () => {
    logger.info("server.listen", { port: env.PORT, env: env.NODE_ENV });
    console.log(`
  MedAI API \u2192 http://localhost:${env.PORT}/api/health
`);
  });
  process.on("SIGTERM", () => server.close(() => process.exit(0)));
  process.on("SIGINT", () => server.close(() => process.exit(0)));
}

// server/api.ts
var api_default = app;
export {
  api_default as default
};
