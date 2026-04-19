import { useState, useRef, useEffect } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ChevronLeft, CheckCircle2, Circle, Clock,
  BookOpen, FileText,
  Microscope, Send, Bot, User, Loader2, Sparkles,
  ExternalLink, RefreshCw,
} from 'lucide-react';
import { Card } from './ui/card';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { ScrollArea } from './ui/scroll-area';
import { motion, AnimatePresence } from 'motion/react';
import { cn } from '../lib/utils';
import {
  db, AssignmentRow,
  markAssignmentComplete, markAssignmentStarted, awardXP,
  getLessonAssignments,
} from '../lib/db';
import { Flashcard, AudioPodcast, Quiz, ClinicalCase } from '../types';
import FlashcardStudy from './FlashcardStudy';
import QuizModule from './QuizModule';
import AudioPlayer from './AudioPlayer';
import Slideshow from './Slideshow';
import ClinicalCaseModule from './ClinicalCaseModule';
import { retrieveForCourse, formatContext, chunksToCitations } from '../lib/rag';
import { callAI } from '../services/ai-router';

interface LessonViewProps {
  lessonId: number;
  courseId: number;
  onBack: () => void;
}

// ── PubMed article type ─────────────────────────────────────────────────────
interface PubMedArticle {
  pmid: string;
  title: string;
  authors: string;
  journal: string;
  year: string;
  abstract: string;
  url: string;
}

// ── Chat message type ────────────────────────────────────────────────────────
interface ChatMsg {
  role: 'user' | 'assistant';
  text: string;
  citations?: { source_title: string; quote: string }[];
}

const ASSIGNMENT_ICONS: Record<AssignmentRow['type'], string> = {
  flashcards: '🃏',
  quiz: '📝',
  mindmap: '🗺️',  // kept for DB compat
  podcast: '🎧',
  patient: '🏥',
  presentation: '📊',
  clinical: '🩺',
};

const ASSIGNMENT_LABELS: Record<AssignmentRow['type'], string> = {
  flashcards: 'Flashcards',
  quiz: 'Test',
  mindmap: 'Bilimlar xaritasi',  // kept for DB compat
  podcast: 'Podcast',
  patient: 'Virtual Bemor',
  presentation: 'Taqdimot',
  clinical: 'Klinik Keis',
};

// ── PubMed search ────────────────────────────────────────────────────────────
async function searchPubMed(query: string): Promise<PubMedArticle[]> {
  try {
    const searchUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&term=${encodeURIComponent(query)}&retmax=5&retmode=json&sort=relevance`;
    const searchRes = await fetch(searchUrl);
    const searchData = await searchRes.json();
    const ids: string[] = searchData?.esearchresult?.idlist ?? [];
    if (ids.length === 0) return [];

    const summaryUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&id=${ids.join(',')}&retmode=json`;
    const summaryRes = await fetch(summaryUrl);
    const summaryData = await summaryRes.json();
    const result = summaryData?.result ?? {};

    return ids.map(id => {
      const item = result[id] ?? {};
      const authors = (item.authors ?? []).slice(0, 3).map((a: any) => a.name).join(', ');
      return {
        pmid: id,
        title: item.title ?? 'Sarlavha yo\'q',
        authors: authors || 'Mualliflar noma\'lum',
        journal: item.fulljournalname ?? item.source ?? '',
        year: (item.pubdate ?? '').slice(0, 4),
        abstract: '',
        url: `https://pubmed.ncbi.nlm.nih.gov/${id}/`,
      };
    }).filter(a => a.title && a.title !== 'Sarlavha yo\'q');
  } catch {
    return [];
  }
}

const SYSTEM_PROMPT = `Siz tibbiy ta'lim AI yordamchisisiz.
O'qituvchi materiallaridan ma'lumot izlang, topilmasa umumiy tibbiy bilimdan foydalaning.
Har doim O'zbek tilida qisqa va aniq javob bering.
Mavzuga oid qo'shimcha o'rganish uchun savol tavsiya eting.`;

// ── Suggested questions per topic ────────────────────────────────────────────
function getSuggestedQuestions(topic: string): string[] {
  return [
    `${topic} bo'yicha asosiy tushunchalarni tushuntiring`,
    `${topic} klinik ahamiyati qanday?`,
    `${topic} bo'yicha tez-tez uchraydigan xatolar nimalar?`,
    `${topic} va boshqa mavzular orasidagi bog'liqlik?`,
  ];
}

// ═══════════════════════════════════════════════════════════════════════════
export default function LessonView({ lessonId, courseId, onBack }: LessonViewProps) {
  // ── active tab state ──────────────────────────────────────────────────────
  type Tab = 'material' | AssignmentRow['type'] | 'pubmed';
  const [activeTab, setActiveTab]         = useState<Tab>('material');
  const [activeAssignmentId, setActiveAssignmentId] = useState<number | null>(null);

  // ── PubMed ────────────────────────────────────────────────────────────────
  const [pubmedArticles, setPubmedArticles] = useState<PubMedArticle[]>([]);
  const [pubmedLoading, setPubmedLoading]   = useState(false);
  const [pubmedLoaded, setPubmedLoaded]     = useState(false);

  // ── Material summary ──────────────────────────────────────────────────────
  const [summary, setSummary]           = useState<string | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(false);

  // ── AI Chat ───────────────────────────────────────────────────────────────
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const chatBottomRef = useRef<HTMLDivElement>(null);
  const chatInputRef  = useRef<HTMLTextAreaElement>(null);

  // ── DB queries ────────────────────────────────────────────────────────────
  const lesson      = useLiveQuery(() => db.lessons.get(lessonId), [lessonId]);
  const course      = useLiveQuery(() => db.courses.get(courseId), [courseId]);
  const assignments = useLiveQuery(() => getLessonAssignments(lessonId), [lessonId]);

  const progressMap = useLiveQuery(async () => {
    const all = await db.student_progress.toArray();
    const map = new Map<number, string>();
    all.forEach(p => map.set(p.assignment_id, p.status));
    return map;
  }, []);

  // All unique materials for this lesson
  const allMaterials = useLiveQuery(async () => {
    if (!assignments || assignments.length === 0) return [];
    const matIds = [...new Set(assignments.map(a => a.material_id).filter(Boolean))];
    const mats = await Promise.all(matIds.map(id => db.materials.get(id)));
    return mats.filter(Boolean) as NonNullable<typeof mats[0]>[];
  }, [assignments]);

  // First material (for backward compat)
  const material = allMaterials?.[0] ?? null;

  const activeAssignment = assignments?.find(a => a.id === activeAssignmentId) ?? null;

  // ── scroll chat ───────────────────────────────────────────────────────────
  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // ── init welcome message ──────────────────────────────────────────────────
  useEffect(() => {
    if (lesson && messages.length === 0) {
      setMessages([{
        role: 'assistant',
        text: `Salom! Men "${lesson.topic}" mavzusi bo'yicha savollaringizga javob beraman. Quyidagi savollardan birini tanlang yoki o'z savolingizni yozing.`,
      }]);
    }
  }, [lesson]);

  // ── PubMed load ───────────────────────────────────────────────────────────
  const loadPubMed = async () => {
    if (!lesson) return;
    setPubmedLoading(true);
    const articles = await searchPubMed(lesson.topic);
    setPubmedArticles(articles);
    setPubmedLoading(false);
    setPubmedLoaded(true);
  };

  useEffect(() => {
    if (activeTab === 'pubmed' && !pubmedLoaded) loadPubMed();
  }, [activeTab]);

  // ── handlers ──────────────────────────────────────────────────────────────
  const handleSelectAssignment = async (a: AssignmentRow) => {
    setActiveAssignmentId(a.id!);
    setActiveTab(a.type);
    await markAssignmentStarted(a.id!);
  };

  const handleFlashcardComplete = async (stats: { known: number; unknown: number }) => {
    if (!activeAssignmentId) return;
    const total = stats.known + stats.unknown;
    const score = total > 0 ? Math.round((stats.known / total) * 100) : 0;
    await markAssignmentComplete(activeAssignmentId, score, total);
    await awardXP(50);
  };

  const handleQuizComplete = async (score: number) => {
    if (!activeAssignmentId) return;
    await markAssignmentComplete(activeAssignmentId, score);
    await awardXP(30);
  };

  const handleDone = async (xp: number) => {
    if (!activeAssignmentId) return;
    await markAssignmentComplete(activeAssignmentId);
    await awardXP(xp);
  };

  // ── AI Chat send ──────────────────────────────────────────────────────────
  const handleChatSend = async (text?: string) => {
    const question = (text ?? chatInput).trim();
    if (!question || chatLoading) return;
    setChatInput('');
    setMessages(prev => [...prev, { role: 'user', text: question }]);
    setChatLoading(true);
    try {
      const chunks = await retrieveForCourse(question, courseId, 5);
      const citations = chunksToCitations(chunks);
      let contextBlock = '';
      if (chunks.length > 0) {
        contextBlock = `\nO'qituvchi materiallari:\n${formatContext(chunks)}\n\n`;
      }
      const userMsg = contextBlock
        ? `${contextBlock}Savol: ${question}`
        : question;

      const response = await callAI<string>({
        tier: 'fast',
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          ...messages.slice(-6).map(m => ({ role: m.role as 'user' | 'assistant', content: m.text })),
          { role: 'user', content: userMsg },
        ],
        temperature: 0.5,
        maxTokens: 700,
      });

      const assistantText = typeof response === 'string' ? response : JSON.stringify(response);
      setMessages(prev => [...prev, {
        role: 'assistant',
        text: assistantText,
        citations: citations.length > 0 ? citations : undefined,
      }]);

      // Save to db
      await db.chats.add({ session_id: `lesson-${lessonId}`, role: 'user', text: question, module: 'tutor', created_at: Date.now() });
      await db.chats.add({ session_id: `lesson-${lessonId}`, role: 'assistant', text: assistantText, module: 'tutor', citations: citations.length > 0 ? citations : undefined, created_at: Date.now() });
    } catch {
      setMessages(prev => [...prev, { role: 'assistant', text: 'Xatolik yuz berdi. Qayta urinib ko\'ring.' }]);
    } finally {
      setChatLoading(false);
    }
  };

  // ── Generate material summary ─────────────────────────────────────────────
  const generateSummary = async (text: string) => {
    if (summary || summaryLoading) return;
    setSummaryLoading(true);
    try {
      const result = await callAI<string>({
        tier: 'fast',
        messages: [
          { role: 'system', content: 'Siz tibbiy ta\'lim yordamchisisiz. Faqat O\'zbek tilida javob bering.' },
          { role: 'user', content: `Quyidagi tibbiy materialni O'zbek tilida qisqa va tushunarli xulosa qiling. 5-7 asosiy nuqtani ajratib ko'rsating. Har bir nuqta 1-2 jumla bo'lsin.\n\nMaterial:\n${text.slice(0, 8000)}` },
        ],
        temperature: 0.3,
        maxTokens: 600,
      });
      setSummary(typeof result === 'string' ? result : JSON.stringify(result));
    } catch {
      setSummary(null);
    } finally {
      setSummaryLoading(false);
    }
  };

  // ── content renderer ───────────────────────────────────────────────────────
  const renderContent = () => {
    // ── Material tab ──
    if (activeTab === 'material') {
      if (!allMaterials || allMaterials.length === 0) {
        return (
          <div className="flex flex-col items-center justify-center h-64 space-y-4 text-center">
            <FileText className="w-12 h-12 text-text-3/30" />
            <div>
              <p className="font-bold text-text-2">Material yuklanmagan</p>
              <p className="text-sm text-text-3 mt-1">O'qituvchi bu dars uchun material qo'shmagan</p>
            </div>
          </div>
        );
      }
      // auto-generate summary (combined text) when material tab opens
      const combinedText = (allMaterials ?? []).map(m => m.full_text).join('\n\n---\n\n');
      if (combinedText && !summary && !summaryLoading) {
        generateSummary(combinedText);
      }

      return (
        <div className="space-y-4">
          {/* Materials list */}
          <div className="space-y-2">
            <p className="text-[10px] font-black text-text-3 uppercase tracking-widest px-1">
              Yuklangan materiallar ({(allMaterials ?? []).length} ta)
            </p>
            {(allMaterials ?? []).map((mat, i) => (
              <div key={mat.id} className="flex items-center gap-3 p-3 bg-bg-secondary/30 rounded-2xl border border-border-custom">
                <div className="w-8 h-8 bg-med-blue/10 rounded-lg flex items-center justify-center shrink-0">
                  <FileText className="w-4 h-4 text-med-blue" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-bold truncate">{mat.title}</p>
                  <p className="text-[11px] text-text-3 mt-0.5 uppercase font-bold">{mat.type} · {Math.round(mat.full_text.length / 5)} so'z</p>
                </div>
                {mat.source_url && (
                  <a href={mat.source_url} target="_blank" rel="noreferrer"
                    className="text-med-blue hover:text-blue-400 transition-colors shrink-0">
                    <ExternalLink className="w-4 h-4" />
                  </a>
                )}
              </div>
            ))}
          </div>

          {/* AI Summary */}
          <div className="bg-med-blue/[0.04] border border-med-blue/15 rounded-2xl p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-med-blue" />
              <p className="text-xs font-black text-med-blue uppercase tracking-widest">AI Xulosa — O'zbek tilida</p>
            </div>
            {summaryLoading ? (
              <div className="flex items-center gap-2 text-text-3 text-sm py-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Xulosa tayyorlanmoqda...</span>
              </div>
            ) : summary ? (
              <p className="text-sm text-text-1 leading-relaxed whitespace-pre-wrap">{summary}</p>
            ) : null}
          </div>

          {/* Raw texts (collapsed per material) */}
          {(allMaterials ?? []).map((mat, i) => mat.full_text && (
            <details key={mat.id} className="group">
              <summary className="cursor-pointer text-xs font-bold text-text-3 hover:text-text-1 transition-colors flex items-center gap-1.5 py-1">
                <span className="group-open:rotate-90 transition-transform inline-block">▶</span>
                {mat.title} — to'liq matn
              </summary>
              <div className="mt-3 bg-bg-secondary/20 border border-border-custom rounded-2xl p-5">
                <p className="text-sm text-text-2 leading-relaxed whitespace-pre-wrap">
                  {mat.full_text}
                </p>
              </div>
            </details>
          ))}
        </div>
      );
    }

    // ── PubMed tab ──
    if (activeTab === 'pubmed') {
      return (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-bold text-text-1">PubMed Maqolalar</h3>
              <p className="text-xs text-text-3 mt-0.5">Mavzuga aloqador ilmiy adabiyotlar</p>
            </div>
            <Button variant="outline" size="sm" onClick={loadPubMed}
              className="border-border-custom text-xs gap-1.5 h-8">
              <RefreshCw className="w-3.5 h-3.5" /> Yangilash
            </Button>
          </div>

          {pubmedLoading ? (
            <div className="flex items-center justify-center h-40 gap-3 text-text-3">
              <Loader2 className="w-5 h-5 animate-spin" />
              <span className="text-sm">PubMed dan qidirilmoqda...</span>
            </div>
          ) : pubmedArticles.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-40 space-y-2 text-center">
              <Microscope className="w-10 h-10 text-text-3/30" />
              <p className="text-sm text-text-3">Maqola topilmadi</p>
            </div>
          ) : (
            <div className="space-y-3">
              {pubmedArticles.map(article => (
                <a key={article.pmid} href={article.url} target="_blank" rel="noreferrer"
                  className="block p-4 bg-bg-secondary/20 border border-border-custom rounded-2xl hover:border-med-blue/30 hover:bg-med-blue/[0.03] transition-all group">
                  <div className="flex items-start gap-3">
                    <div className="w-8 h-8 bg-med-green/10 rounded-lg flex items-center justify-center shrink-0 mt-0.5">
                      <Microscope className="w-4 h-4 text-med-green" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-bold text-text-1 leading-snug group-hover:text-med-blue transition-colors line-clamp-2">
                        {article.title}
                      </p>
                      <p className="text-[11px] text-text-3 mt-1">{article.authors}</p>
                      <div className="flex items-center gap-2 mt-1.5">
                        {article.journal && (
                          <Badge variant="outline" className="text-[9px] border-border-custom text-text-3 px-1.5 py-0">
                            {article.journal.slice(0, 30)}
                          </Badge>
                        )}
                        {article.year && (
                          <Badge variant="outline" className="text-[9px] border-border-custom text-text-3 px-1.5 py-0">
                            {article.year}
                          </Badge>
                        )}
                        <Badge variant="outline" className="text-[9px] border-med-blue/20 text-med-blue px-1.5 py-0">
                          PMID {article.pmid}
                        </Badge>
                      </div>
                    </div>
                    <ExternalLink className="w-3.5 h-3.5 text-text-3 group-hover:text-med-blue shrink-0 mt-1 transition-colors" />
                  </div>
                </a>
              ))}
            </div>
          )}
        </div>
      );
    }

    // ── Assignment tabs ──
    if (!activeAssignment) {
      return (
        <div className="flex flex-col items-center justify-center h-64 space-y-4 text-center">
          <BookOpen className="w-12 h-12 text-text-3/30" />
          <div>
            <p className="font-bold text-text-2">Topshiriqni tanlang</p>
            <p className="text-sm text-text-3 mt-1">Chap paneldan topshiriqni bosing</p>
          </div>
        </div>
      );
    }

    const data = JSON.parse(activeAssignment.content_json);
    const status = progressMap?.get(activeAssignment.id!) ?? 'not_started';
    const isCompleted = status === 'completed';

    const completedBadge = isCompleted ? (
      <Badge className="bg-med-green/10 text-med-green border-med-green/20 text-xs">
        <CheckCircle2 className="w-3 h-3 mr-1" /> Bajarildi
      </Badge>
    ) : null;

    // flashcards
    if (activeAssignment.type === 'flashcards') {
      const cards = data as Flashcard[];
      return (
        <motion.div key="fc" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
          <FlashcardStudy
            cards={cards}
            onBack={() => setActiveTab('material')}
            onComplete={handleFlashcardComplete}
          />
        </motion.div>
      );
    }

    // quiz
    if (activeAssignment.type === 'quiz') {
      const quiz = data as Quiz;
      return (
        <motion.div key="quiz" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
          <div className="mb-4 flex items-start justify-between flex-wrap gap-3">
            <div>
              <h3 className="text-lg font-bold">{activeAssignment.title}</h3>
              <p className="text-sm text-text-3 mt-0.5">{quiz.questions.length} ta savol</p>
            </div>
            {completedBadge}
          </div>
          <QuizModule quiz={quiz} onBack={() => setActiveAssignmentId(null)} onComplete={handleQuizComplete} />
        </motion.div>
      );
    }

    // podcast — special: no scroll, takes full height
    if (activeAssignment.type === 'podcast') {
      const podcast = data as AudioPodcast;
      return (
        <motion.div key="pod" initial={{ opacity: 0 }} animate={{ opacity: 1 }}
          className="flex flex-col gap-3 h-full p-6">
          <div className="flex items-start justify-between flex-wrap gap-2 shrink-0">
            <h3 className="text-base font-bold">{activeAssignment.title}</h3>
            {isCompleted ? completedBadge : (
              <Button variant="outline" size="sm" onClick={() => handleDone(20)}
                className="border-border-custom text-xs h-8">
                <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" /> Tingladim
              </Button>
            )}
          </div>
          <div className="flex-1 min-h-0">
            <AudioPlayer title={podcast.title ?? activeAssignment.title} script={podcast.script} />
          </div>
        </motion.div>
      );
    }

    // presentation
    if (activeAssignment.type === 'presentation') {
      return (
        <motion.div key="pres" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-4">
          <div className="flex items-start justify-between flex-wrap gap-3">
            <h3 className="text-lg font-bold">{activeAssignment.title}</h3>
            {isCompleted ? completedBadge : (
              <Button variant="outline" size="sm" onClick={() => handleDone(25)}
                className="border-border-custom text-xs h-8">
                <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" /> Ko'rib chiqdim
              </Button>
            )}
          </div>
          <Slideshow data={data} />
        </motion.div>
      );
    }

    // clinical case
    if (activeAssignment.type === 'clinical') {
      const clinicalCase = data as ClinicalCase;
      return (
        <motion.div key="clinical" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
          <ClinicalCaseModule
            clinicalCase={clinicalCase}
            onBack={() => setActiveTab('material')}
            onComplete={async (score) => {
              if (!activeAssignmentId) return;
              await markAssignmentComplete(activeAssignmentId, score);
              await awardXP(100);
            }}
          />
        </motion.div>
      );
    }

    return null;
  };

  // ── loading ────────────────────────────────────────────────────────────────
  if (!lesson || !assignments) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-8 h-8 border-2 border-med-blue border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const completedCount = assignments.filter(a => progressMap?.get(a.id!) === 'completed').length;
  const lessonPct = assignments.length > 0 ? Math.round((completedCount / assignments.length) * 100) : 0;
  const suggestedQs = getSuggestedQuestions(lesson.topic);

  // ── tabs list — fixed order: material, non-eval, quiz, clinical, pubmed ──
  const TAB_ORDER: Tab[] = ['material', 'flashcards', 'podcast', 'presentation', 'mindmap', 'patient', 'quiz', 'clinical', 'pubmed'];

  const assignmentsByType = new Map(assignments.map(a => [a.type as Tab, a]));

  const tabs: { id: Tab; icon: string; label: string; badge?: string }[] = [];
  for (const tabId of TAB_ORDER) {
    if (tabId === 'material') {
      tabs.push({ id: 'material', icon: '📄', label: 'Material' });
    } else if (tabId === 'pubmed') {
      tabs.push({ id: 'pubmed', icon: '🔬', label: 'PubMed' });
    } else {
      const a = assignmentsByType.get(tabId);
      if (a) {
        tabs.push({
          id: tabId,
          icon: ASSIGNMENT_ICONS[a.type],
          label: ASSIGNMENT_LABELS[a.type],
          badge: progressMap?.get(a.id!) === 'completed' ? '✓' : undefined,
        });
      }
    }
  }

  const uniqueTabs = tabs; // already deduplicated via Map

  return (
    <div className="flex flex-col h-[calc(100vh-80px)] overflow-hidden">
      {/* ── Top breadcrumb bar ── */}
      <div className="flex items-center gap-3 px-2 pb-3 shrink-0">
        <button onClick={onBack}
          className="flex items-center gap-1.5 text-xs text-text-3 hover:text-text-1 font-bold transition-colors">
          <ChevronLeft className="w-3.5 h-3.5" /> Darslarga qaytish
        </button>
        <span className="text-text-3/40 text-xs">·</span>
        <span className="text-xs text-text-3 font-medium">{course?.title}</span>
        <span className="text-text-3/40 text-xs">·</span>
        <span className="text-xs text-text-1 font-bold">{lesson.title}</span>
        <div className="ml-auto flex items-center gap-2">
          <div className="h-1 w-24 bg-bg-secondary rounded-full overflow-hidden">
            <div className={cn("h-full rounded-full transition-all duration-500",
              lessonPct === 100 ? "bg-med-green" : "bg-med-blue")}
              style={{ width: `${lessonPct}%` }} />
          </div>
          <span className={cn("text-[10px] font-bold", lessonPct === 100 ? "text-med-green" : "text-text-3")}>
            {lessonPct}%
          </span>
        </div>
      </div>

      {/* ── Tab nav — har doim gorizontal, tepada ── */}
      <div className="flex items-center gap-1 p-1 bg-bg-card border border-border-custom rounded-xl shrink-0 overflow-x-auto">
        {uniqueTabs.map(tab => {
          const asgn = assignments.find(a => a.type === tab.id);
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => {
                setActiveTab(tab.id);
                if (asgn) { setActiveAssignmentId(asgn.id!); markAssignmentStarted(asgn.id!); }
                else setActiveAssignmentId(null);
              }}
              className={cn(
                "flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all shrink-0 whitespace-nowrap",
                isActive ? "bg-med-blue/10 text-med-blue" : "text-text-3 hover:text-text-1"
              )}
            >
              <span className="text-sm">{tab.icon}</span>
              <span>{tab.label}</span>
              {tab.badge && <CheckCircle2 className="w-3 h-3 text-med-green" />}
            </button>
          );
        })}
      </div>

      {/* ── layout: content (+ AI chat only on pubmed) ── */}
      <div className="flex flex-1 gap-4 min-h-0">

        {/* ── CENTER: Content ── */}
        <main className="flex-1 min-w-0 flex flex-col min-h-0">
          <Card className="flex-1 bg-bg-card border-border-custom flex flex-col min-h-0 overflow-hidden relative">
            <div className={cn(
              "flex-1 min-h-0",
              activeTab === 'podcast' ? "relative overflow-hidden" : "overflow-y-auto p-6"
            )}>
              <AnimatePresence mode="wait">
                <motion.div
                  key={activeTab}
                  initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
                  className={activeTab === 'podcast' ? "absolute inset-0" : undefined}
                >
                  {renderContent()}
                </motion.div>
              </AnimatePresence>
            </div>
          </Card>
        </main>

        {/* ── RIGHT: AI Chat — only on PubMed tab ── */}
        {activeTab === 'pubmed' && (
          <aside className="w-80 flex flex-col shrink-0">
            <Card className="bg-bg-card border-border-custom h-full flex flex-col overflow-hidden">
              {/* Chat header */}
              <div className="px-4 py-3 border-b border-border-custom bg-med-purple/5 shrink-0">
                <div className="flex items-center gap-2.5">
                  <div className="w-7 h-7 bg-med-purple/15 rounded-full flex items-center justify-center">
                    <Sparkles className="w-3.5 h-3.5 text-med-purple" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-text-1">AI Chat</p>
                    <p className="text-[10px] text-text-3 truncate max-w-[170px]">{lesson.topic}</p>
                  </div>
                </div>
              </div>

              {/* Suggested questions (shown if no user messages yet) */}
              {messages.filter(m => m.role === 'user').length === 0 && (
                <div className="px-3 pt-3 pb-2 space-y-1.5 shrink-0 border-b border-border-custom">
                  <p className="text-[10px] font-bold text-text-3 uppercase tracking-widest px-1">Tavsiya etilgan savollar</p>
                  {suggestedQs.map((q, i) => (
                    <button key={i} onClick={() => handleChatSend(q)}
                      className="w-full text-left text-[11px] text-text-2 hover:text-text-1 px-3 py-2 bg-bg-secondary/30 hover:bg-med-purple/10 border border-transparent hover:border-med-purple/20 rounded-xl transition-all leading-snug">
                      {q}
                    </button>
                  ))}
                </div>
              )}

              {/* Messages */}
              <ScrollArea className="flex-1">
                <div className="p-3 space-y-3">
                  {messages.map((msg, i) => (
                    <div key={i} className={cn('flex gap-2', msg.role === 'user' ? 'flex-row-reverse' : 'flex-row')}>
                      <div className={cn('w-6 h-6 rounded-full flex items-center justify-center shrink-0 mt-0.5',
                        msg.role === 'user' ? 'bg-med-blue/10' : 'bg-med-purple/10')}>
                        {msg.role === 'user'
                          ? <User className="w-3 h-3 text-med-blue" />
                          : <Bot className="w-3 h-3 text-med-purple" />}
                      </div>
                      <div className={cn('max-w-[85%] space-y-1', msg.role === 'user' ? 'items-end' : 'items-start')}>
                        <div className={cn('px-3 py-2 rounded-2xl text-[12px] leading-relaxed',
                          msg.role === 'user'
                            ? 'bg-med-blue text-white rounded-tr-sm'
                            : 'bg-bg-secondary text-text-1 rounded-tl-sm')}>
                          {msg.text}
                        </div>
                        {msg.citations && msg.citations.length > 0 && (
                          <div className="space-y-1">
                            {msg.citations.slice(0, 2).map((c, ci) => (
                              <div key={ci} className="px-2 py-1.5 bg-med-purple/5 border border-med-purple/10 rounded-lg">
                                <p className="text-[10px] font-bold text-med-purple truncate">{c.source_title}</p>
                                <p className="text-[10px] text-text-3 line-clamp-2 mt-0.5">{c.quote}</p>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                  {chatLoading && (
                    <div className="flex gap-2">
                      <div className="w-6 h-6 rounded-full bg-med-purple/10 flex items-center justify-center shrink-0">
                        <Bot className="w-3 h-3 text-med-purple" />
                      </div>
                      <div className="px-3 py-2 bg-bg-secondary rounded-2xl rounded-tl-sm">
                        <Loader2 className="w-3.5 h-3.5 text-text-3 animate-spin" />
                      </div>
                    </div>
                  )}
                  <div ref={chatBottomRef} />
                </div>
              </ScrollArea>

              {/* Input */}
              <div className="p-3 border-t border-border-custom shrink-0">
                <div className="flex items-end gap-2">
                  <textarea
                    ref={chatInputRef}
                    value={chatInput}
                    onChange={e => setChatInput(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleChatSend(); }
                    }}
                    placeholder="Savol yozing..."
                    className="flex-1 bg-bg-secondary border border-border-custom rounded-xl px-3 py-2 text-[12px] resize-none focus:outline-none focus:border-med-purple/50 transition-colors text-text-1 placeholder:text-text-3 min-h-[38px] max-h-[100px]"
                    rows={1}
                  />
                  <Button onClick={() => handleChatSend()} disabled={chatLoading || !chatInput.trim()}
                    size="sm" className="h-[38px] w-[38px] p-0 bg-med-purple hover:bg-purple-700 rounded-xl shrink-0">
                    <Send className="w-3.5 h-3.5" />
                  </Button>
                </div>
              </div>
            </Card>
          </aside>
        )}

      </div>
    </div>
  );
}
