/**
 * Content generation client.
 *
 * Every function here is a thin wrapper over the backend gateway
 * (POST /api/generate/*). Prompts, model routing and provider keys live on the
 * server (see server/generation/generators.ts). The exported signatures are kept
 * identical to the previous client-side implementation so all components keep
 * working unchanged.
 */
import {
  Flashcard, MindMap, Podcast, VirtualPatient, Quiz, AudioPodcast,
  ClinicalCase, GenerationConfig, Presentation,
} from "../types";
import { generate } from "./api";

// ─── Content generation ───────────────────────────────────────────────────────

export const generateFlashcards = (
  subject: string, topic: string, materialText?: string, config?: GenerationConfig,
): Promise<Flashcard[]> =>
  generate<Flashcard[]>('flashcards', { subject, topic, materialText, config });

export const generateQuiz = (
  subject: string, topic: string, materialText?: string, config?: GenerationConfig,
): Promise<Quiz> =>
  generate<Quiz>('quiz', { subject, topic, materialText, config });

export const generateMindMap = (
  subject: string, topic: string, materialText?: string, config?: GenerationConfig,
): Promise<MindMap> =>
  generate<MindMap>('mindmap', { subject, topic, materialText, config });

export const generatePodcast = (topic: string): Promise<Podcast> =>
  generate<Podcast>('podcast', { topic });

export const generatePodcastFromMaterial = (topic: string, materialText: string): Promise<Podcast> =>
  generate<Podcast>('podcast', { topic, materialText });

export const generateAudioPodcast = async (
  topic: string, materialText?: string,
): Promise<AudioPodcast> => {
  const data = await generate<Podcast>('podcast', { topic, materialText });
  return { ...data, audioBase64: undefined };
};

export const generatePresentation = (
  topic: string, materialText?: string, config?: GenerationConfig,
): Promise<Presentation> =>
  generate<Presentation>('presentation', { topic, materialText, config });

export const generateVirtualPatient = (
  topic: string, materialText?: string, config?: GenerationConfig,
): Promise<VirtualPatient> =>
  generate<VirtualPatient>('patient', { topic, materialText, config });

export const generateClinicalCase = (
  topic: string, specialty: string, difficulty: 1 | 2 | 3 = 2, materialText?: string,
): Promise<ClinicalCase> =>
  generate<ClinicalCase>('clinical', { topic, specialty, difficulty, materialText });

// ─── Virtual patient interaction ──────────────────────────────────────────────

export const chatWithPatient = async (
  patient: VirtualPatient,
  history: { role: 'user' | 'model'; text: string }[],
  message: string,
): Promise<string> => {
  const { reply } = await generate<{ reply: string }>('patient/chat', { patient, history, message });
  return reply;
};

export const generateTestResult = async (
  patient: VirtualPatient, testType: string,
): Promise<string> => {
  const { result } = await generate<{ result: string }>('patient/test-result', { patient, testType });
  return result;
};

// ─── Evaluation ───────────────────────────────────────────────────────────────

export interface EvaluationResult {
  score: number;
  feedback: string;
  breakdown: {
    anamnesis: number;
    examination: number;
    diagnosis: number;
    treatment: number;
    safety: number;
  };
  weak_topic?: string;
}

export const evaluateDiagnosis = (
  patient: VirtualPatient,
  history: { role: 'user' | 'model'; text: string }[],
  diagnosis: string,
): Promise<EvaluationResult> =>
  generate<EvaluationResult>('evaluate', { patient, history, diagnosis });

// ─── Differential diagnosis ───────────────────────────────────────────────────

export interface DDxItem {
  diagnosis: string;
  probability: number;
  reasoning: string;
  key_finding: string;
}

export const generateDDx = (
  patient: VirtualPatient,
  chatHistory: { role: 'user' | 'model'; text: string; isTest?: boolean }[],
  orderedTests: string[],
): Promise<DDxItem[]> =>
  generate<DDxItem[]>('ddx', { patient, chatHistory, orderedTests });
