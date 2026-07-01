/**
 * /api/generate/* — the professor's AI generation API.
 * Thin handlers: validate input → call a server-side generator → return JSON.
 */
import { Router, type Request, type Response } from 'express';
import * as G from '../generation/generators';
import { generateText, generateJson, type ChatMessage, type Tier } from '../ai/gateway';
import { rateLimit } from '../middleware/rateLimit';
import { env } from '../env';
import { logger } from '../lib/logger';

const VALID_TIERS = new Set<Tier>(['fast', 'reason', 'judge']);
const MAX_OUTPUT_TOKENS = 8000;

export const generateRouter = Router();

const heavy = rateLimit(env.RATE_MAX_GENERATE);
const chat = rateLimit(env.RATE_MAX_CHAT);

/** Wrap an async handler with uniform error → JSON mapping. */
function h(fn: (req: Request, res: Response) => Promise<unknown>) {
  return async (req: Request, res: Response) => {
    try {
      const data = await fn(req, res);
      if (!res.headersSent) res.json({ ok: true, data });
    } catch (e: any) {
      const status = typeof e?.status === 'number' ? e.status : 500;
      logger.error('generate.error', { path: req.path, msg: e?.message });
      res.status(status >= 400 && status < 600 ? status : 500).json({
        ok: false,
        error: e?.name || 'GenerationError',
        message: e?.message || 'Generatsiya xatosi',
      });
    }
  };
}

function need(v: unknown, name: string): string {
  if (typeof v !== 'string' || !v.trim()) {
    const err: any = new Error(`"${name}" majburiy`);
    err.status = 400;
    throw err;
  }
  return v;
}

// ─── Content generation (heavy) ──────────────────────────────────────────────
generateRouter.post('/flashcards', heavy, h(async (req) => {
  const { subject, topic, materialText, config } = req.body ?? {};
  return G.generateFlashcards(need(subject, 'subject'), need(topic, 'topic'), materialText, config);
}));

generateRouter.post('/quiz', heavy, h(async (req) => {
  const { subject, topic, materialText, config } = req.body ?? {};
  return G.generateQuiz(need(subject, 'subject'), need(topic, 'topic'), materialText, config);
}));

generateRouter.post('/mindmap', heavy, h(async (req) => {
  const { subject, topic, materialText, config } = req.body ?? {};
  return G.generateMindMap(need(subject, 'subject'), need(topic, 'topic'), materialText, config);
}));

generateRouter.post('/podcast', heavy, h(async (req) => {
  const { topic, materialText } = req.body ?? {};
  return G.generatePodcast(need(topic, 'topic'), materialText);
}));

generateRouter.post('/presentation', heavy, h(async (req) => {
  const { topic, materialText, config } = req.body ?? {};
  return G.generatePresentation(need(topic, 'topic'), materialText, config);
}));

generateRouter.post('/patient', heavy, h(async (req) => {
  const { topic, materialText, config } = req.body ?? {};
  return G.generateVirtualPatient(need(topic, 'topic'), materialText, config);
}));

generateRouter.post('/clinical', heavy, h(async (req) => {
  const { topic, specialty, difficulty, materialText } = req.body ?? {};
  return G.generateClinicalCase(need(topic, 'topic'), need(specialty, 'specialty'),
    (difficulty as 1 | 2 | 3) ?? 2, materialText);
}));

// ─── Interactive (chat-rate) ─────────────────────────────────────────────────
generateRouter.post('/patient/chat', chat, h(async (req) => {
  const { patient, history, message } = req.body ?? {};
  if (!patient) { const e: any = new Error('"patient" majburiy'); e.status = 400; throw e; }
  return { reply: await G.chatWithPatient(patient, history ?? [], need(message, 'message')) };
}));

generateRouter.post('/patient/test-result', chat, h(async (req) => {
  const { patient, testType } = req.body ?? {};
  if (!patient) { const e: any = new Error('"patient" majburiy'); e.status = 400; throw e; }
  return { result: await G.generateTestResult(patient, need(testType, 'testType')) };
}));

generateRouter.post('/ddx', chat, h(async (req) => {
  const { patient, chatHistory, orderedTests } = req.body ?? {};
  if (!patient) { const e: any = new Error('"patient" majburiy'); e.status = 400; throw e; }
  return G.generateDDx(patient, chatHistory ?? [], orderedTests ?? []);
}));

generateRouter.post('/evaluate', chat, h(async (req) => {
  const { patient, history, diagnosis } = req.body ?? {};
  if (!patient) { const e: any = new Error('"patient" majburiy'); e.status = 400; throw e; }
  return G.evaluateDiagnosis(patient, history ?? [], need(diagnosis, 'diagnosis'));
}));

generateRouter.post('/tutor', chat, h(async (req) => {
  const { question, context, history } = req.body ?? {};
  return { reply: await G.tutorChat(need(question, 'question'), context ?? '', history ?? []) };
}));

/**
 * Generic passthrough for app call sites that build their own prompts
 * (ClinicalCaseModule, LessonView, TutorChat). Keeps keys server-side.
 * TODO(phase2): gate behind auth — this is a general LLM endpoint.
 */
generateRouter.post('/raw', chat, h(async (req) => {
  const { tier, messages, schema, temperature, maxTokens } = req.body ?? {};
  if (!Array.isArray(messages) || messages.length === 0) {
    const e: any = new Error('"messages" massiv bo\'lishi kerak'); e.status = 400; throw e;
  }
  const t: Tier = VALID_TIERS.has(tier) ? tier : 'fast';
  const msgs: ChatMessage[] = messages.map((m: any) => ({
    role: m.role === 'assistant' || m.role === 'system' ? m.role : 'user',
    content: String(m.content ?? ''),
  }));
  const cap = Math.min(Number(maxTokens) || MAX_OUTPUT_TOKENS, MAX_OUTPUT_TOKENS);

  if (schema) {
    const { data } = await generateJson({ tier: t, messages: msgs, schema, temperature, maxTokens: cap });
    return data;
  }
  const { text } = await generateText({ tier: t, messages: msgs, temperature, maxTokens: cap });
  return text;
}));
