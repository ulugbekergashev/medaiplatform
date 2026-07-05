import { useState, useRef, useEffect } from 'react';
import {
  FileText, Link2, Type, Upload, X, Plus, ChevronRight,
  Mic, Library, ListChecks, Layout, Trash2, ArrowUp, ArrowDown,
  Brain, Loader2, Sparkles, BookOpen, Play, Check,
  GraduationCap, RefreshCw, ChevronDown, AlertTriangle, Monitor, Copy,
  CalendarDays,
} from 'lucide-react';
import { Card } from './ui/card';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { Badge } from './ui/badge';
import { ScrollArea } from './ui/scroll-area';
import { toast } from 'sonner';
import { motion, AnimatePresence } from 'motion/react';
import { cn } from '../lib/utils';
import {
  generateFlashcards, generateQuiz,
  generateAudioPodcast, generatePodcastFromMaterial, generateClinicalCase, generatePresentation,
} from '../services/gemini';
import { Flashcard, AudioPodcast, Quiz, ClinicalCase, Presentation } from '../types';
import FlashcardStudy from './FlashcardStudy';
import QuizModule from './QuizModule';
import AudioPlayer from './AudioPlayer';
import ClinicalCaseModule from './ClinicalCaseModule';
import Slideshow from './Slideshow';
import { useAuth } from '../hooks/useAuth';
import { supabase } from '../services/supabase';
import {
  SupaCourse, SupaLesson, SupaAssignment, SupaMaterial,
  getCourses, getLessons, getAssignments, getMaterials,
  createCourse, deleteCourse,
  createLesson, deleteLesson, updateLessonOrder, updateLessonDueDate,
  createAssignment, deleteAssignmentsByType,
  ingestMaterialToSupabase,
} from '../lib/supabase-data';
import { extractFileText, extractURLText } from '../services/ingest';
import { deadlineInfo, endOfDayISO } from '../lib/deadline';

// ─── Types ────────────────────────────────────────────────────────────────────
type UploadTab = 'file' | 'url' | 'text';
type Tool = 'overview' | 'podcast' | 'flashcards' | 'quiz' | 'clinical' | 'slides';

interface GeneratedContent {
  flashcards: Flashcard[];
  podcast: AudioPodcast | null;
  quiz: Quiz | null;
  clinical: ClinicalCase | null;
  presentation: Presentation | null;
  topic?: string;
  subject?: string;
}

interface ProfessorPanelProps {
  onBack: () => void;
}

const SUBJECTS = ['Anatomiya', 'Fiziologiya', 'Biokimyo', 'Patologiya', 'Farmakologiya', 'Terapiya', 'Jarrohlik'];

const SUBJECT_COLORS: Record<string, string> = {
  Anatomiya:    'bg-med-blue/10 text-med-blue',
  Fiziologiya:  'bg-med-green/10 text-med-green',
  Biokimyo:     'bg-med-yellow/10 text-med-yellow',
  Patologiya:   'bg-med-red/10 text-med-red',
  Farmakologiya:'bg-med-purple/10 text-med-purple',
  Terapiya:     'bg-cyan-400/10 text-cyan-400',
  Jarrohlik:    'bg-orange-400/10 text-orange-400',
};

// ─── Main Component ───────────────────────────────────────────────────────────
export default function ProfessorPanel({ onBack }: ProfessorPanelProps) {
  const { user } = useAuth();

  // ── Professor profile ─────────────────────────────────────────────────────
  const profName    = user?.full_name || 'Professor';
  const profEmail   = user?.email || '';
  const [profSubject, setProfSubject] = useState(() => localStorage.getItem('prof_subject') || 'Tibbiyot');
  const [profUniv, setProfUniv]       = useState(() => localStorage.getItem('prof_univ') || '');
  const [showProfForm, setShowProfForm] = useState(false);

  const saveProfProfile = () => {
    localStorage.setItem('prof_subject', profSubject);
    localStorage.setItem('prof_univ', profUniv);
    setShowProfForm(false);
    toast.success("Profil saqlandi");
  };

  // ── Refresh trigger ───────────────────────────────────────────────────────
  const [refreshKey, setRefreshKey] = useState(0);
  const refresh = () => setRefreshKey(k => k + 1);

  // ── Selection state ───────────────────────────────────────────────────────
  const [activeCourseId, setActiveCourseId] = useState<string | null>(null);
  const [activeLessonId, setActiveLessonId] = useState<string | null>(null);
  const [activeTool, setActiveTool]         = useState<Tool>('overview');

  // ── Course form ───────────────────────────────────────────────────────────
  const [showCourseForm, setShowCourseForm]     = useState(false);
  const [newCourseTitle, setNewCourseTitle]     = useState('');
  const [newCourseSubject, setNewCourseSubject] = useState('Anatomiya');
  const [newCourseDesc, setNewCourseDesc]       = useState('');
  const [deleteCourseId, setDeleteCourseId]     = useState<string | null>(null);

  // ── Lesson form ───────────────────────────────────────────────────────────
  const [showLessonForm, setShowLessonForm] = useState(false);
  const [newLessonTitle, setNewLessonTitle] = useState('');
  const [deleteLessonId, setDeleteLessonId] = useState<string | null>(null);

  // ── Content state ─────────────────────────────────────────────────────────
  const [generatedContent, setGeneratedContent]     = useState<GeneratedContent | null>(null);
  const [showFlashcardStudy, setShowFlashcardStudy] = useState(false);
  const [isGenerating, setIsGenerating]             = useState(false);
  const [generateStep, setGenerateStep]             = useState('');
  const [completedSteps, setCompletedSteps]         = useState<Set<string>>(new Set());
  const [regenType, setRegenType]                   = useState<Tool | null>(null);
  const [expandedMaterialId, setExpandedMaterialId] = useState<string | null>(null);

  // ── Upload modal ──────────────────────────────────────────────────────────
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [uploadTab, setUploadTab]             = useState<UploadTab>('file');

  // ── Deadline editor ───────────────────────────────────────────────────────
  const [deadlineLessonId, setDeadlineLessonId] = useState<string | null>(null);
  const [deadlineDraft, setDeadlineDraft]       = useState('');
  const [selectedFile, setSelectedFile]       = useState<File | null>(null);
  const [urlInput, setUrlInput]               = useState('');
  const [textInput, setTextInput]             = useState('');
  const [uploadTopic, setUploadTopic]         = useState('');
  const [isUploading, setIsUploading]         = useState(false);
  const [isDragging, setIsDragging]           = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // ── Data state ────────────────────────────────────────────────────────────
  const [courses, setCourses]             = useState<SupaCourse[]>([]);
  const [lessons, setLessons]             = useState<SupaLesson[]>([]);
  const [lessonAssignments, setLessonAssignments] = useState<SupaAssignment[]>([]);
  const [lessonMaterials, setLessonMaterials]     = useState<SupaMaterial[]>([]);
  const [courseStatsMap, setCourseStatsMap] = useState<Record<string, { total: number; completed: number; pct: number }>>({});
  const [lessonProgressMap, setLessonProgressMap] = useState<Record<string, { materials: number; hasContent: boolean }>>({});

  const activeCourse = courses.find(c => c.id === activeCourseId) ?? null;
  const activeLesson = lessons.find(l => l.id === activeLessonId) ?? null;

  // ── Load courses ──────────────────────────────────────────────────────────
  useEffect(() => {
    if (!user?.id) return;
    getCourses(user.id).then(setCourses);
  }, [refreshKey, user?.id]);

  // ── Compute courseStatsMap from assignments ───────────────────────────────
  useEffect(() => {
    if (!supabase || courses.length === 0) { setCourseStatsMap({}); return; }
    supabase
      .from('assignments')
      .select('course_id, content_json')
      .in('course_id', courses.map(c => c.id))
      .then(({ data }) => {
        const map: Record<string, { total: number; completed: number; pct: number }> = {};
        for (const course of courses) {
          const asgns = (data || []).filter(
            (a: any) => a.course_id === course.id && !a.content_json?._placeholder
          );
          map[course.id] = { total: asgns.length, completed: 0, pct: 0 };
        }
        setCourseStatsMap(map);
      });
  }, [courses]);

  // ── Load lessons when course changes ─────────────────────────────────────
  useEffect(() => {
    if (!activeCourseId) { setLessons([]); setLessonProgressMap({}); return; }
    getLessons(activeCourseId).then(async (ls) => {
      setLessons(ls);

      if (!supabase || ls.length === 0) { setLessonProgressMap({}); return; }

      // Batch load materials + assignments for lesson stats
      const lessonIds = ls.map(l => l.id);
      const [{ data: mats }, { data: asgns }] = await Promise.all([
        supabase.from('materials').select('id, lesson_id').in('lesson_id', lessonIds),
        supabase.from('assignments').select('lesson_id, material_id, content_json').in('lesson_id', lessonIds),
      ]);

      const pmap: Record<string, { materials: number; hasContent: boolean }> = {};
      for (const lesson of ls) {
        const lessonMats = (mats || []).filter((m: any) => m.lesson_id === lesson.id);
        const lessonAsgns = (asgns || []).filter((a: any) => a.lesson_id === lesson.id);
        const hasContent = lessonAsgns.some((a: any) => !a.content_json?._placeholder);
        pmap[lesson.id] = { materials: lessonMats.length, hasContent };
      }
      setLessonProgressMap(pmap);
    });
  }, [activeCourseId, refreshKey]);

  // ── Load assignments + materials when lesson changes ──────────────────────
  useEffect(() => {
    if (!activeLessonId) {
      setLessonAssignments([]);
      setLessonMaterials([]);
      return;
    }

    Promise.all([
      getAssignments(activeLessonId),
      getMaterials(activeLessonId),
    ]).then(([asgns, mats]) => {
      setLessonAssignments(asgns);
      setLessonMaterials(mats);

      // Reconstruct generatedContent from existing Supabase assignments
      const base: GeneratedContent = { flashcards: [], podcast: null, quiz: null, clinical: null, presentation: null };
      let found = false;
      for (const a of asgns) {
        if (a.content_json?._placeholder) continue;
        found = true;
        if (a.type === 'flashcards') base.flashcards = a.content_json;
        else if (a.type === 'quiz') base.quiz = a.content_json;
        else if (a.type === 'podcast') base.podcast = a.content_json;
        else if (a.type === 'clinical') base.clinical = a.content_json;
        else if (a.type === 'presentation') base.presentation = a.content_json;
      }
      const lesson = lessons.find(l => l.id === activeLessonId);
      const course = courses.find(c => c.id === activeCourseId);
      base.topic = lesson?.title;
      base.subject = course?.subject;
      if (found) setGeneratedContent(base);
      else setGeneratedContent(null);
    });
  }, [activeLessonId, refreshKey]);

  // ── Course handlers ───────────────────────────────────────────────────────
  const handleCreateCourse = async () => {
    if (!newCourseTitle.trim()) { toast.error("Kurs nomini kiriting"); return; }
    if (!user?.id) { toast.error("Tizimga kiring"); return; }
    try {
      const course = await createCourse({
        title: newCourseTitle.trim(),
        subject: newCourseSubject,
        description: newCourseDesc.trim() || undefined,
        teacherId: user.id,
      });
      if (course) setActiveCourseId(course.id);
      setActiveLessonId(null);
      setGeneratedContent(null);
      setNewCourseTitle('');
      setNewCourseDesc('');
      setShowCourseForm(false);
      toast.success(`"${newCourseTitle}" kursi yaratildi`);
      refresh();
    } catch (err: any) {
      toast.error(err?.message || "Kurs yaratishda xatolik");
    }
  };

  const handleDeleteCourse = async (id: string) => {
    try {
      await deleteCourse(id);
      if (activeCourseId === id) {
        setActiveCourseId(null);
        setActiveLessonId(null);
        setGeneratedContent(null);
      }
      setDeleteCourseId(null);
      toast.success("Kurs o'chirildi");
      refresh();
    } catch (err: any) {
      toast.error(err?.message || "O'chirishda xatolik");
    }
  };

  // ── Lesson handlers ───────────────────────────────────────────────────────
  const handleCreateLesson = async () => {
    if (!newLessonTitle.trim()) { toast.error("Dars nomini kiriting"); return; }
    if (!activeCourseId) { toast.error("Avval kurs tanlang"); return; }
    try {
      const lesson = await createLesson({
        courseId: activeCourseId,
        title: newLessonTitle.trim(),
        orderIndex: lessons.length,
      });
      if (lesson) {
        setActiveLessonId(lesson.id);
        setGeneratedContent(null);
      }
      setNewLessonTitle('');
      setShowLessonForm(false);
      toast.success(`"${newLessonTitle}" darsi qo'shildi`);
      refresh();
    } catch (err: any) {
      toast.error(err?.message || "Dars qo'shishda xatolik");
    }
  };

  const handleDeleteLesson = async (id: string) => {
    try {
      await deleteLesson(id);
      if (activeLessonId === id) {
        setActiveLessonId(null);
        setGeneratedContent(null);
      }
      setDeleteLessonId(null);
      toast.success("Dars o'chirildi");
      refresh();
    } catch (err: any) {
      toast.error(err?.message || "O'chirishda xatolik");
    }
  };

  const handleMoveLesson = async (lessonId: string, dir: 'up' | 'down') => {
    const idx = lessons.findIndex(l => l.id === lessonId);
    const swapIdx = dir === 'up' ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= lessons.length) return;
    const a = lessons[idx];
    const b = lessons[swapIdx];
    await Promise.all([
      updateLessonOrder(a.id, b.order_index),
      updateLessonOrder(b.id, a.order_index),
    ]);
    refresh();
  };

  // ── Deadline handlers ─────────────────────────────────────────────────────
  const openDeadlineEditor = (lesson: SupaLesson) => {
    setDeadlineLessonId(lesson.id);
    setDeadlineDraft(lesson.due_at ? lesson.due_at.slice(0, 10) : '');
  };

  const handleSaveDeadline = async () => {
    if (!deadlineLessonId) return;
    try {
      if (!deadlineDraft) { toast.error('Sana tanlang'); return; }
      await updateLessonDueDate(deadlineLessonId, endOfDayISO(deadlineDraft));
      toast.success('Muddat saqlandi');
      setDeadlineLessonId(null);
      refresh();
    } catch (err: any) {
      toast.error(err?.message || 'Muddatni saqlashda xatolik');
    }
  };

  const handleClearDeadline = async () => {
    if (!deadlineLessonId) return;
    try {
      await updateLessonDueDate(deadlineLessonId, null);
      toast.success('Muddat olib tashlandi');
      setDeadlineLessonId(null);
      refresh();
    } catch (err: any) {
      toast.error(err?.message || 'Xatolik');
    }
  };

  // ── Select lesson ─────────────────────────────────────────────────────────
  const handleSelectLesson = (lessonId: string) => {
    setActiveLessonId(lessonId);
    setGeneratedContent(null);
    setShowFlashcardStudy(false);
    setActiveTool('overview');
  };

  // ── Upload handler ────────────────────────────────────────────────────────
  const handleUploadMaterial = async () => {
    if (!activeCourseId || !activeLessonId) { toast.error("Kurs va dars tanlang"); return; }
    if (!uploadTopic.trim()) { toast.error("Material nomini kiriting"); return; }
    if (!user?.id) { toast.error("Tizimga kiring"); return; }

    setIsUploading(true);
    try {
      let fullText = '';
      let type = 'text';

      if (uploadTab === 'file') {
        if (!selectedFile) { toast.error("Fayl tanlang"); return; }
        const result = await extractFileText(selectedFile);
        fullText = result.fullText;
        type = result.type;
      } else if (uploadTab === 'url') {
        if (!urlInput.trim()) { toast.error("URL kiriting"); return; }
        const result = await extractURLText(urlInput.trim());
        fullText = result.fullText;
        type = result.type;
      } else {
        if (!textInput.trim()) { toast.error("Matn kiriting"); return; }
        fullText = textInput.trim();
        type = 'text';
      }

      if (!fullText.trim()) throw new Error("Material bo'sh bo'lmasligi kerak");

      // Get auth token for backend ingest
      const { data: { session } } = await supabase!.auth.getSession();
      const token = session?.access_token;
      if (!token) throw new Error("Sessiya muddati tugagan. Qayta kiring.");

      // Call backend: chunk + embed + store in Supabase
      const { materialId } = await ingestMaterialToSupabase({
        courseId: activeCourseId,
        lessonId: activeLessonId,
        title: uploadTopic.trim(),
        type,
        fullText,
        token,
      });

      // Create a placeholder assignment to show material exists
      const existingCount = lessonAssignments.length;
      await createAssignment({
        courseId: activeCourseId,
        lessonId: activeLessonId,
        materialId,
        title: uploadTopic.trim(),
        type: 'presentation',
        contentJson: { _placeholder: true },
        orderIndex: existingCount,
      });

      setShowUploadModal(false);
      setSelectedFile(null);
      setUrlInput('');
      setTextInput('');
      setUploadTopic('');
      toast.success("Material qo'shildi");
      refresh();
    } catch (err: any) {
      console.error(err);
      toast.error(err?.message || "Material yuklashda xatolik yuz berdi");
    } finally {
      setIsUploading(false);
    }
  };

  // ── Generate all content ──────────────────────────────────────────────────
  const handleGenerateAll = async (regenerateType?: Tool) => {
    if (!activeLessonId || !activeCourseId || !supabase) return;

    // Use lessonMaterials for text (already loaded from Supabase)
    if (lessonMaterials.length === 0) { toast.error("Avval material qo'shing"); return; }

    const combinedText = lessonMaterials.map(m => m.full_text).join('\n\n---\n\n');
    const topic   = activeLesson?.title ?? 'Mavzu';
    const subject = activeCourse?.subject ?? 'Tibbiyot';
    const matId   = lessonMaterials[0]?.id;

    setIsGenerating(true);
    setRegenType(regenerateType ?? null);
    setCompletedSteps(new Set());

    try {
      if (regenerateType) {
        // Faqat bitta turni qayta yaratish
        setGenerateStep(`${regenerateType} qayta yaratilmoqda...`);
        const dbType = regenerateType === 'slides' ? 'presentation' : regenerateType;
        await deleteAssignmentsByType(activeLessonId, dbType);

        let data: any = null;
        if (regenerateType === 'flashcards') data = await generateFlashcards(subject, topic, combinedText);
        else if (regenerateType === 'quiz')   data = await generateQuiz(subject, topic, combinedText);
        else if (regenerateType === 'podcast') data = await generatePodcastFromMaterial(topic, combinedText).catch(() => generateAudioPodcast(topic));
        else if (regenerateType === 'clinical') data = await generateClinicalCase(topic, subject, 2, combinedText);
        else if (regenerateType === 'slides') data = await generatePresentation(topic, combinedText);

        if (data) {
          const labels: Record<string, string> = { flashcards: 'Flashcards', quiz: 'Test', podcast: 'Podcast', clinical: 'Klinik Keis', slides: 'Prezentatsiya' };
          await createAssignment({
            courseId: activeCourseId,
            lessonId: activeLessonId,
            materialId: matId,
            title: `${topic} — ${labels[regenerateType]}`,
            type: dbType as any,
            contentJson: data,
            orderIndex: lessonAssignments.length,
          });
          const contentKey = regenerateType === 'slides' ? 'presentation' : regenerateType;
          setGeneratedContent(prev => prev ? { ...prev, [contentKey]: data } : null);
          toast.success(`${labels[regenerateType]} qayta yaratildi`);
        }
      } else {
        // Hammasi — avval generatsiya, keyin atomik almashtirish
        setGenerateStep('flashcards');
        const flashcards = await generateFlashcards(subject, topic, combinedText);
        setCompletedSteps(prev => new Set([...prev, 'flashcards']));

        setGenerateStep('quiz');
        const quiz = await generateQuiz(subject, topic, combinedText);
        setCompletedSteps(prev => new Set([...prev, 'quiz']));

        setGenerateStep('podcast');
        const podcast = await generatePodcastFromMaterial(topic, combinedText).catch(() => generateAudioPodcast(topic));
        setCompletedSteps(prev => new Set([...prev, 'podcast']));

        setGenerateStep('clinical');
        const clinical = await generateClinicalCase(topic, subject, 2, combinedText);
        setCompletedSteps(prev => new Set([...prev, 'clinical']));

        setGenerateStep('slides');
        const presentation = await generatePresentation(topic, combinedText);
        setCompletedSteps(prev => new Set([...prev, 'slides']));

        // Eski non-placeholder assignmentlarni o'chirib, yangilarini qo'shamiz
        const { data: existing } = await supabase
          .from('assignments')
          .select('id, content_json')
          .eq('lesson_id', activeLessonId);

        const nonPlaceholderIds = (existing || [])
          .filter((a: any) => !a.content_json?._placeholder)
          .map((a: any) => a.id);

        if (nonPlaceholderIds.length > 0) {
          await supabase.from('assignments').delete().in('id', nonPlaceholderIds);
        }

        const types: { type: string; title: string; data: any }[] = [
          { type: 'flashcards',   title: `${topic} — Flashcards`,    data: flashcards },
          { type: 'quiz',         title: `${topic} — Test`,          data: quiz },
          { type: 'podcast',      title: `${topic} — Podcast`,       data: podcast },
          { type: 'clinical',     title: `${topic} — Klinik Keis`,   data: clinical },
          { type: 'presentation', title: `${topic} — Prezentatsiya`, data: presentation },
        ];

        const currentCount = (existing || []).filter((a: any) => a.content_json?._placeholder).length;
        for (let i = 0; i < types.length; i++) {
          if (types[i].data) {
            await createAssignment({
              courseId: activeCourseId,
              lessonId: activeLessonId,
              materialId: matId,
              title: types[i].title,
              type: types[i].type as any,
              contentJson: types[i].data,
              orderIndex: currentCount + i,
            });
          }
        }

        setGeneratedContent({
          flashcards,
          podcast: podcast as AudioPodcast,
          quiz,
          clinical: clinical as ClinicalCase | null,
          presentation: presentation as Presentation,
          topic,
          subject,
        });
        setActiveTool('overview');
        toast.success("Kontent yaratildi!");
      }
    } catch (err: any) {
      console.error(err);
      const msg = err?.status === 429
        ? "AI serveriga juda ko'p so'rov. Biroz kutib qayta urinib ko'ring."
        : err?.message || "Kontent yaratishda xatolik yuz berdi";
      toast.error(msg);
    } finally {
      setIsGenerating(false);
      setGenerateStep('');
      setRegenType(null);
      refresh();
    }
  };

  // ── Helpers ───────────────────────────────────────────────────────────────
  const handleFileSelect = (file: File) => {
    setSelectedFile(file);
    if (!uploadTopic) setUploadTopic(file.name.replace(/\.[^.]+$/, ''));
  };

  // ─────────────────────────────────────────────────────────────────────────
  // UPLOAD MODAL
  // ─────────────────────────────────────────────────────────────────────────
  const UploadModal = (
    <AnimatePresence>
      {showUploadModal && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          onClick={e => { if (e.target === e.currentTarget) setShowUploadModal(false); }}>
          <motion.div initial={{ scale: 0.95, y: 20 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.95, y: 20 }}
            className="bg-bg-card border border-border-custom rounded-2xl shadow-2xl w-full max-w-lg">
            <div className="flex items-center justify-between p-5 border-b border-border-custom">
              <div>
                <h3 className="text-base font-bold">Material qo'shish</h3>
                <p className="text-xs text-text-3 mt-0.5">{activeLesson?.title}</p>
              </div>
              <button onClick={() => setShowUploadModal(false)} className="text-text-3 hover:text-text-1">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {/* Source tabs */}
              <div className="grid grid-cols-3 gap-2 p-1 bg-bg-secondary rounded-xl">
                {([
                  { id: 'file' as UploadTab, label: 'PDF / DOCX', icon: FileText },
                  { id: 'url'  as UploadTab, label: 'URL',        icon: Link2 },
                  { id: 'text' as UploadTab, label: 'Matn',       icon: Type },
                ] as const).map(tab => (
                  <button key={tab.id} onClick={() => setUploadTab(tab.id)}
                    className={cn('flex items-center justify-center gap-2 py-2 rounded-lg text-xs font-bold transition-all',
                      uploadTab === tab.id ? 'bg-med-blue text-white' : 'text-text-3 hover:text-text-1')}>
                    <tab.icon className="w-3.5 h-3.5" />{tab.label}
                  </button>
                ))}
              </div>

              {/* File drop */}
              {uploadTab === 'file' && (
                <div onDragOver={e => { e.preventDefault(); setIsDragging(true); }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={e => { e.preventDefault(); setIsDragging(false); const f = e.dataTransfer.files[0]; if (f) handleFileSelect(f); }}
                  onClick={() => fileInputRef.current?.click()}
                  className={cn('h-32 rounded-xl border-2 border-dashed flex flex-col items-center justify-center gap-2 cursor-pointer transition-all',
                    isDragging ? 'border-med-blue bg-med-blue/10' : 'border-border-custom hover:border-med-blue/50 bg-bg-secondary/50')}>
                  <input ref={fileInputRef} type="file" accept=".pdf,.docx,.txt,.doc" className="hidden"
                    onChange={e => { const f = e.target.files?.[0]; if (f) handleFileSelect(f); }} />
                  {selectedFile ? (
                    <><div className="text-2xl">📄</div>
                      <p className="text-sm font-bold text-med-blue">{selectedFile.name}</p>
                      <p className="text-xs text-text-3">{(selectedFile.size / 1024).toFixed(1)} KB</p></>
                  ) : (
                    <><Upload className="w-7 h-7 text-text-3" />
                      <p className="text-sm text-text-2">Faylni tashlang yoki <span className="text-med-blue font-bold">tanlang</span></p></>
                  )}
                </div>
              )}

              {uploadTab === 'url' && (
                <div className="relative">
                  <Link2 className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-3" />
                  <Input placeholder="https://..." className="pl-10 bg-bg-secondary border-border-custom h-11"
                    value={urlInput} onChange={e => setUrlInput(e.target.value)} />
                </div>
              )}

              {uploadTab === 'text' && (
                <textarea placeholder="Matn kiriting..."
                  className="w-full h-32 bg-bg-secondary border border-border-custom rounded-xl p-3 text-sm focus:outline-none focus:border-med-blue resize-none text-text-1"
                  value={textInput} onChange={e => setTextInput(e.target.value)} />
              )}

              {/* Material name */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-text-3 uppercase tracking-wider">Material nomi *</label>
                <Input placeholder="Masalan: Yurak anatomiyasi — 1-bob"
                  className="bg-bg-secondary border-border-custom h-11"
                  value={uploadTopic} onChange={e => setUploadTopic(e.target.value)} />
              </div>
            </div>

            <div className="flex gap-3 px-5 pb-5">
              <Button variant="outline" onClick={() => setShowUploadModal(false)}
                className="flex-1 rounded-xl border-border-custom">Bekor</Button>
              <Button onClick={handleUploadMaterial} disabled={isUploading}
                className="flex-1 bg-med-teal hover:bg-teal-600 rounded-xl font-bold flex items-center justify-center gap-2">
                {isUploading
                  ? <><Loader2 className="w-4 h-4 animate-spin" />Yuklanmoqda...</>
                  : <><Upload className="w-4 h-4" />Qo'shish</>}
              </Button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  // ─────────────────────────────────────────────────────────────────────────
  // CONFIRM DELETE DIALOG
  // ─────────────────────────────────────────────────────────────────────────
  const ConfirmDialog = (
    <AnimatePresence>
      {(deleteCourseId || deleteLessonId) && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <motion.div initial={{ scale: 0.9 }} animate={{ scale: 1 }} exit={{ scale: 0.9 }}
            className="bg-bg-card border border-border-custom rounded-2xl p-6 w-full max-w-sm space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-med-red/10 rounded-xl flex items-center justify-center">
                <AlertTriangle className="w-5 h-5 text-med-red" />
              </div>
              <div>
                <p className="font-bold">O'chirishni tasdiqlang</p>
                <p className="text-xs text-text-3 mt-0.5">
                  {deleteCourseId ? "Kurs va barcha darslari o'chadi" : "Dars va barcha materiallari o'chadi"}
                </p>
              </div>
            </div>
            <div className="flex gap-3">
              <Button variant="outline" onClick={() => { setDeleteCourseId(null); setDeleteLessonId(null); }}
                className="flex-1 border-border-custom">Bekor</Button>
              <Button onClick={() => {
                if (deleteCourseId) handleDeleteCourse(deleteCourseId);
                else if (deleteLessonId) handleDeleteLesson(deleteLessonId);
              }} className="flex-1 bg-med-red hover:bg-red-700 text-white">O'chirish</Button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  // ─────────────────────────────────────────────────────────────────────────
  // MAIN RENDER
  // ─────────────────────────────────────────────────────────────────────────
  return (
    <div className="flex h-[calc(100vh-120px)] gap-0 overflow-hidden rounded-2xl border border-border-custom bg-bg-card shadow-2xl">
      {UploadModal}
      {ConfirmDialog}

      {/* ══ COL 1: Kurslar ══════════════════════════════════════════════════ */}
      <aside className="w-56 flex flex-col border-r border-border-custom bg-bg-secondary/20 shrink-0">
        {/* Header */}
        <div className="px-4 py-4 border-b border-border-custom flex items-center justify-between">
          <div>
            <p className="text-[10px] font-black text-text-3 uppercase tracking-widest">Kurslar</p>
            <p className="text-xs text-text-3 mt-0.5">{courses.length} ta</p>
          </div>
          <button onClick={() => { setShowCourseForm(v => !v); }}
            className="w-7 h-7 rounded-lg bg-med-blue/10 hover:bg-med-blue/20 flex items-center justify-center text-med-blue transition-colors"
            title="Yangi kurs">
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* New course form */}
        <AnimatePresence>
          {showCourseForm && (
            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
              <div className="p-3 space-y-2 border-b border-border-custom bg-bg-secondary/40">
                <Input placeholder="Kurs nomi" autoFocus
                  className="bg-bg-primary border-border-custom h-8 text-xs"
                  value={newCourseTitle} onChange={e => setNewCourseTitle(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') handleCreateCourse(); if (e.key === 'Escape') setShowCourseForm(false); }} />
                <Input placeholder="Tavsif (ixtiyoriy)"
                  className="bg-bg-primary border-border-custom h-8 text-xs"
                  value={newCourseDesc} onChange={e => setNewCourseDesc(e.target.value)} />
                <Select value={newCourseSubject} onValueChange={setNewCourseSubject}>
                  <SelectTrigger className="bg-bg-primary border-border-custom h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="bg-bg-card border-border-custom">
                    {SUBJECTS.map(s => <SelectItem key={s} value={s} className="text-xs">{s}</SelectItem>)}
                  </SelectContent>
                </Select>
                <div className="flex gap-1.5">
                  <Button size="sm" onClick={handleCreateCourse}
                    className="flex-1 h-7 text-xs bg-med-teal hover:bg-teal-600">
                    <Check className="w-3 h-3 mr-1" />Yaratish
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setShowCourseForm(false)}
                    className="h-7 text-xs border-border-custom px-2">✕</Button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Course list */}
        <ScrollArea className="flex-1">
          <div className="p-2 space-y-1">
            {courses.length === 0 ? (
              <div className="py-8 text-center space-y-2">
                <BookOpen className="w-8 h-8 text-text-3/30 mx-auto" />
                <p className="text-xs text-text-3">Hali kurs yo'q</p>
                <button onClick={() => setShowCourseForm(true)}
                  className="text-xs text-med-blue hover:underline">+ Birinchi kursni yarating</button>
              </div>
            ) : (
              courses.map(course => {
                const isActive = activeCourseId === course.id;
                const colorClass = SUBJECT_COLORS[course.subject] ?? 'bg-text-3/10 text-text-3';
                return (
                  <div key={course.id}
                    className={cn('group relative rounded-xl p-3 cursor-pointer transition-all border',
                      isActive
                        ? 'bg-med-blue/10 border-med-blue/20'
                        : 'border-transparent hover:bg-bg-secondary hover:border-border-custom')}
                    onClick={() => {
                      setActiveCourseId(course.id);
                      setActiveLessonId(null);
                      setGeneratedContent(null);
                      setShowCourseForm(false);
                    }}>
                    <div className="pr-5">
                      <p className={cn('text-xs font-bold truncate', isActive ? 'text-med-blue' : 'text-text-1')}>
                        {course.title}
                      </p>
                      <span className={cn('text-[10px] font-bold px-1.5 py-0.5 rounded-md mt-1 inline-block', colorClass)}>
                        {course.subject}
                      </span>
                      {(() => {
                        const stats = courseStatsMap?.[course.id];
                        if (!stats || stats.total === 0) return null;
                        return (
                          <div className="mt-1.5 space-y-0.5">
                            <div className="flex items-center justify-between text-[10px] text-text-3">
                              <span>{stats.total} topshiriq</span>
                            </div>
                          </div>
                        );
                      })()}
                      {course.join_code && (
                        <button
                          onClick={e => {
                            e.stopPropagation();
                            navigator.clipboard.writeText(course.join_code);
                            toast.success(`Kod nusxalandi: ${course.join_code}`);
                          }}
                          className="mt-1.5 flex items-center gap-1 text-[10px] font-bold text-med-teal hover:text-teal-300 transition-colors font-mono tracking-widest"
                          title="Talabalar uchun qo'shilish kodi"
                        >
                          <Copy className="w-2.5 h-2.5" /> {course.join_code}
                        </button>
                      )}
                    </div>
                    <button
                      onClick={e => { e.stopPropagation(); setDeleteCourseId(course.id); }}
                      className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 w-5 h-5 flex items-center justify-center rounded text-text-3 hover:text-med-red transition-all">
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </ScrollArea>

        {/* Professor profile */}
        <div className="border-t border-border-custom">
          {showProfForm ? (
            <div className="p-3 space-y-2">
              <div className="text-xs text-text-3 truncate px-1">{profName}</div>
              <Input placeholder="Fan" className="bg-bg-primary border-border-custom h-8 text-xs"
                value={profSubject} onChange={e => setProfSubject(e.target.value)} />
              <Input placeholder="Universitet" className="bg-bg-primary border-border-custom h-8 text-xs"
                value={profUniv} onChange={e => setProfUniv(e.target.value)} />
              <div className="flex gap-1.5">
                <Button size="sm" onClick={saveProfProfile}
                  className="flex-1 h-7 text-xs bg-med-teal hover:bg-teal-600">
                  <Check className="w-3 h-3 mr-1" />Saqlash
                </Button>
                <Button size="sm" variant="outline" onClick={() => setShowProfForm(false)}
                  className="h-7 text-xs border-border-custom px-2">✕</Button>
              </div>
            </div>
          ) : (
            <button onClick={() => setShowProfForm(true)}
              className="w-full flex items-center gap-2 px-3 py-2.5 hover:bg-bg-secondary/50 transition-colors">
              <div className="w-7 h-7 rounded-lg bg-med-purple/10 flex items-center justify-center shrink-0">
                <GraduationCap className="w-3.5 h-3.5 text-med-purple" />
              </div>
              <div className="min-w-0 text-left">
                <p className="text-[11px] font-bold text-text-1 truncate">{profName}</p>
                <p className="text-[10px] text-text-3 truncate">{profSubject}{profUniv ? ` · ${profUniv}` : ''}</p>
              </div>
            </button>
          )}
        </div>

        {/* Back button */}
        <div className="p-3 border-t border-border-custom">
          <button onClick={onBack}
            className="w-full text-xs text-text-3 hover:text-text-1 font-bold transition-colors py-1.5 flex items-center justify-center gap-1">
            ← Talabaga o'tish
          </button>
        </div>
      </aside>

      {/* ══ COL 2: Darslar ══════════════════════════════════════════════════ */}
      <aside className="w-64 flex flex-col border-r border-border-custom shrink-0">
        {!activeCourseId ? (
          <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-3">
            <GraduationCap className="w-10 h-10 text-text-3/20" />
            <p className="text-xs text-text-3">Kurs tanlang</p>
          </div>
        ) : (
          <>
            {/* Header */}
            <div className="px-4 py-4 border-b border-border-custom">
              <div className="flex items-center justify-between">
                <div className="min-w-0">
                  <p className="text-[10px] font-black text-text-3 uppercase tracking-widest">Darslar</p>
                  <p className="text-xs font-bold text-text-1 truncate mt-0.5">{activeCourse?.title}</p>
                </div>
                <button onClick={() => setShowLessonForm(v => !v)}
                  className="w-7 h-7 rounded-lg bg-med-green/10 hover:bg-med-green/20 flex items-center justify-center text-med-green transition-colors shrink-0"
                  title="Yangi dars">
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* New lesson form */}
            <AnimatePresence>
              {showLessonForm && (
                <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                  <div className="p-3 space-y-2 border-b border-border-custom bg-bg-secondary/40">
                    <Input placeholder="Dars nomi" autoFocus
                      className="bg-bg-primary border-border-custom h-8 text-xs"
                      value={newLessonTitle} onChange={e => setNewLessonTitle(e.target.value)}
                      onKeyDown={e => { if (e.key === 'Enter') handleCreateLesson(); if (e.key === 'Escape') setShowLessonForm(false); }} />
                    <div className="flex gap-1.5">
                      <Button size="sm" onClick={handleCreateLesson}
                        className="flex-1 h-7 text-xs bg-med-green hover:bg-green-600">
                        <Check className="w-3 h-3 mr-1" />Qo'shish
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => setShowLessonForm(false)}
                        className="h-7 text-xs border-border-custom px-2">✕</Button>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Lesson list */}
            <ScrollArea className="flex-1">
              <div className="p-2 space-y-1">
                {lessons.length === 0 ? (
                  <div className="py-8 text-center space-y-2">
                    <p className="text-xs text-text-3">Hali dars yo'q</p>
                    <button onClick={() => setShowLessonForm(true)}
                      className="text-xs text-med-green hover:underline">+ Dars qo'shing</button>
                  </div>
                ) : (
                  lessons.map((lesson, li) => {
                    const isActive = activeLessonId === lesson.id;
                    const info = lessonProgressMap?.[lesson.id];
                    return (
                      <div key={lesson.id}
                        className={cn('group relative rounded-xl transition-all border',
                          isActive
                            ? 'bg-med-blue/10 border-med-blue/20'
                            : 'border-transparent hover:bg-bg-secondary hover:border-border-custom')}>
                        <button className="w-full text-left px-3 py-2.5 pr-16"
                          onClick={() => handleSelectLesson(lesson.id)}>
                          <div className="flex items-start gap-2">
                            <span className={cn('text-[10px] font-black mt-0.5 shrink-0',
                              isActive ? 'text-med-blue' : 'text-text-3')}>
                              {String(li + 1).padStart(2, '0')}
                            </span>
                            <div className="min-w-0">
                              <p className={cn('text-xs font-bold leading-snug',
                                isActive ? 'text-med-blue' : 'text-text-1')}>
                                {lesson.title}
                              </p>
                              <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                                {info?.materials ? (
                                  <span className="text-[10px] text-text-3">{info.materials} material</span>
                                ) : null}
                                {info?.hasContent && (
                                  <span className="text-[10px] text-med-green font-bold">✓ Tayyor</span>
                                )}
                                {lesson.due_at && (
                                  <span className={cn('text-[10px] font-bold',
                                    deadlineInfo(lesson.due_at).urgent ? 'text-med-red' : 'text-med-yellow')}>
                                    📅 {deadlineInfo(lesson.due_at).label}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        </button>

                        {/* Action buttons */}
                        <div className="absolute right-2 top-1/2 -translate-y-1/2 flex flex-col gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                          <button onClick={() => handleMoveLesson(lesson.id, 'up')} disabled={li === 0}
                            className="w-5 h-5 flex items-center justify-center rounded text-text-3 hover:text-text-1 disabled:opacity-20">
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button onClick={() => handleMoveLesson(lesson.id, 'down')}
                            disabled={li === lessons.length - 1}
                            className="w-5 h-5 flex items-center justify-center rounded text-text-3 hover:text-text-1 disabled:opacity-20">
                            <ArrowDown className="w-3 h-3" />
                          </button>
                          <button onClick={() => openDeadlineEditor(lesson)}
                            title="Muddat belgilash"
                            className="w-5 h-5 flex items-center justify-center rounded text-text-3 hover:text-med-yellow">
                            <CalendarDays className="w-3 h-3" />
                          </button>
                          <button onClick={() => setDeleteLessonId(lesson.id)}
                            className="w-5 h-5 flex items-center justify-center rounded text-text-3 hover:text-med-red">
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>

                        {/* Inline deadline editor */}
                        {deadlineLessonId === lesson.id && (
                          <div className="px-3 pb-2.5 pt-1 space-y-1.5"
                            onClick={e => e.stopPropagation()}>
                            <input type="date" value={deadlineDraft}
                              onChange={e => setDeadlineDraft(e.target.value)}
                              min={new Date().toISOString().slice(0, 10)}
                              className="w-full bg-bg-primary border border-border-custom rounded-lg h-8 text-xs px-2 text-text-1 focus:outline-none focus:border-med-blue" />
                            <div className="flex gap-1.5">
                              <Button size="sm" onClick={handleSaveDeadline}
                                className="flex-1 h-7 text-xs bg-med-blue hover:bg-blue-600">
                                <Check className="w-3 h-3 mr-1" />Saqlash
                              </Button>
                              {lesson.due_at && (
                                <Button size="sm" variant="outline" onClick={handleClearDeadline}
                                  className="h-7 text-xs border-border-custom px-2 text-med-red">
                                  Olib tashlash
                                </Button>
                              )}
                              <Button size="sm" variant="outline" onClick={() => setDeadlineLessonId(null)}
                                className="h-7 text-xs border-border-custom px-2">✕</Button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </ScrollArea>

            {/* Materials + Generate for active lesson */}
            {activeLessonId && (
              <div className="p-3 border-t border-border-custom space-y-2">
                {/* Materials list */}
                {lessonMaterials.length > 0 && (
                  <div className="space-y-1">
                    <p className="text-[10px] font-bold text-text-3 uppercase tracking-widest">Materiallar</p>
                    {lessonMaterials.map(mat => {
                      const isExpanded = expandedMaterialId === mat.id;
                      const preview = mat.full_text.split(/\s+/).slice(0, 500).join(' ');
                      const hasMore = mat.full_text.split(/\s+/).length > 500;
                      return (
                        <div key={mat.id}
                          className="rounded-lg bg-bg-secondary/50 border border-border-custom overflow-hidden">
                          <div className="flex items-center gap-2 px-2 py-1.5">
                            <FileText className="w-3 h-3 text-text-3 shrink-0" />
                            <p className="text-[11px] text-text-2 flex-1 truncate">{mat.title}</p>
                            <button
                              onClick={() => setExpandedMaterialId(isExpanded ? null : mat.id)}
                              className="text-text-3 hover:text-med-blue transition-colors shrink-0"
                              title="Matn ko'rish">
                              <ChevronDown className={cn('w-3 h-3 transition-transform', isExpanded && 'rotate-180')} />
                            </button>
                            <button onClick={async () => {
                              if (!supabase) return;
                              await supabase.from('assignments').delete()
                                .eq('lesson_id', activeLessonId)
                                .eq('material_id', mat.id);
                              await supabase.from('materials').delete().eq('id', mat.id);
                              refresh();
                            }} className="text-text-3 hover:text-med-red transition-colors shrink-0">
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                          <AnimatePresence>
                            {isExpanded && (
                              <motion.div
                                initial={{ height: 0, opacity: 0 }}
                                animate={{ height: 'auto', opacity: 1 }}
                                exit={{ height: 0, opacity: 0 }}
                                className="overflow-hidden">
                                <div className="px-3 pb-3 pt-1 border-t border-border-custom">
                                  <p className="text-[10px] text-text-3 leading-relaxed line-clamp-6">
                                    {preview}{hasMore ? '…' : ''}
                                  </p>
                                </div>
                              </motion.div>
                            )}
                          </AnimatePresence>
                        </div>
                      );
                    })}
                  </div>
                )}

                <button onClick={() => setShowUploadModal(true)}
                  className="w-full flex items-center justify-center gap-1.5 py-2 border border-dashed border-med-blue/30 hover:border-med-blue/60 rounded-xl text-xs font-bold text-med-blue hover:bg-med-blue/5 transition-all">
                  <Upload className="w-3 h-3" /> Material qo'shish
                </button>

                {lessonMaterials.length > 0 && (
                  <button onClick={() => handleGenerateAll()}
                    disabled={isGenerating}
                    className="w-full flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-xs font-bold bg-med-purple hover:bg-purple-700 text-white transition-all disabled:opacity-60">
                    {isGenerating && !regenType
                      ? <><Loader2 className="w-3.5 h-3.5 animate-spin" />{generateStep || 'Yaratilmoqda...'}</>
                      : <><Sparkles className="w-3.5 h-3.5" />Kontent yaratish</>}
                  </button>
                )}
              </div>
            )}
          </>
        )}
      </aside>

      {/* ══ COL 3: Asosiy panel ═════════════════════════════════════════════ */}
      <main className="flex-1 min-w-0 flex flex-col overflow-hidden">
        {/* Panel header */}
        <div className="px-6 py-4 border-b border-border-custom flex items-center justify-between bg-bg-secondary/10 shrink-0">
          <div>
            <h2 className="text-base font-bold text-text-1">
              {!activeLessonId
                ? activeCourse ? activeCourse.title : 'Professor Studio'
                : activeLesson?.title ?? 'Dars'}
            </h2>
            <p className="text-xs text-text-3 mt-0.5">
              {!activeLessonId
                ? activeCourse ? `${activeCourse.subject} · ${lessons.length} ta dars` : 'Kurs tanlang'
                : generatedContent ? 'Kontent tayyor' : 'Material qo\'shing'}
            </p>
          </div>
          <Badge variant="outline" className="bg-med-purple/10 text-med-purple border-med-purple/20 text-xs">
            Professor Studio
          </Badge>
        </div>

        {/* Tool tabs (only when content exists) */}
        {generatedContent && (
          <div className="px-6 pt-4 shrink-0">
            <div className="flex items-center gap-1 p-1 bg-bg-secondary rounded-xl w-fit">
              {([
                { id: 'overview'   as Tool, label: "Ko'rinish",    icon: Layout },
                { id: 'slides'     as Tool, label: 'Slaydlar',    icon: Monitor },
                { id: 'podcast'    as Tool, label: 'Podcast',      icon: Mic },
                { id: 'flashcards' as Tool, label: 'Flashcards', icon: Library },
                { id: 'quiz'       as Tool, label: 'Test',       icon: ListChecks },
                { id: 'clinical'   as Tool, label: 'Klinik',     icon: Brain },
              ] as const).map(tab => (
                <button key={tab.id} onClick={() => { setActiveTool(tab.id); setShowFlashcardStudy(false); }}
                  className={cn('flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all',
                    activeTool === tab.id
                      ? 'bg-bg-card text-med-blue shadow-sm'
                      : 'text-text-3 hover:text-text-1')}>
                  <tab.icon className="w-3.5 h-3.5" />{tab.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Content area */}
        <div className="flex-1 overflow-y-auto min-h-0">
          <div className="p-6">

            {/* ── Empty: no course ── */}
            {!activeCourseId && (
              <div className="flex flex-col items-center justify-center h-[55vh] space-y-4 text-center">
                <div className="w-16 h-16 bg-med-blue/10 rounded-2xl flex items-center justify-center">
                  <BookOpen className="w-8 h-8 text-med-blue" />
                </div>
                <div>
                  <h3 className="text-xl font-bold">Kurs tanlang</h3>
                  <p className="text-text-3 text-sm mt-1">Chap paneldan kurs tanlang yoki yangi kurs yarating</p>
                </div>
              </div>
            )}

            {/* ── Course dashboard (no lesson selected) ── */}
            {activeCourseId && !activeLessonId && (
              <div className="space-y-6">
                {/* Course stats */}
                {(() => {
                  const stats = courseStatsMap?.[activeCourseId];
                  const lessonCount = lessons.length;
                  return (
                    <div className="grid grid-cols-3 gap-4">
                      {[
                        { label: 'Darslar', value: lessonCount, color: 'med-blue', icon: BookOpen },
                        { label: 'Topshiriqlar', value: stats?.total ?? 0, color: 'med-purple', icon: ListChecks },
                        { label: 'Tayyor', value: stats?.total ? '✓' : '—', color: 'med-green', icon: Check },
                      ].map((s, i) => (
                        <div key={i} className="bg-bg-secondary/40 border border-border-custom rounded-2xl p-4 text-center space-y-2">
                          <div className={`w-10 h-10 rounded-xl bg-${s.color}/10 flex items-center justify-center mx-auto`}>
                            <s.icon className={`w-5 h-5 text-${s.color}`} />
                          </div>
                          <p className="text-2xl font-black">{s.value}</p>
                          <p className="text-[10px] text-text-3 font-bold uppercase tracking-widest">{s.label}</p>
                        </div>
                      ))}
                    </div>
                  );
                })()}

                {/* Lesson list summary */}
                {lessons.length > 0 ? (
                  <div className="space-y-2">
                    <p className="text-xs font-black text-text-3 uppercase tracking-widest">Darslar</p>
                    <div className="space-y-2">
                      {lessons.map((l, li) => {
                        const info = lessonProgressMap?.[l.id];
                        return (
                          <button key={l.id}
                            onClick={() => handleSelectLesson(l.id)}
                            className="w-full flex items-center gap-3 p-3 rounded-xl border border-border-custom hover:border-med-blue/30 bg-bg-secondary/30 hover:bg-med-blue/5 transition-all text-left">
                            <span className="text-[11px] font-black text-text-3 w-5 shrink-0">
                              {String(li + 1).padStart(2, '0')}
                            </span>
                            <span className="text-sm font-bold flex-1 truncate">{l.title}</span>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {l.due_at && (
                                <Badge className={cn('text-[10px] py-0',
                                  deadlineInfo(l.due_at).urgent
                                    ? 'bg-med-red/10 text-med-red border-med-red/20'
                                    : 'bg-med-yellow/10 text-med-yellow border-med-yellow/20')}>
                                  {deadlineInfo(l.due_at).label}
                                </Badge>
                              )}
                              {info?.materials ? (
                                <Badge variant="outline" className="text-[10px] border-border-custom text-text-3 py-0">
                                  {info.materials} mat.
                                </Badge>
                              ) : null}
                              {info?.hasContent && (
                                <Badge className="text-[10px] bg-med-green/10 text-med-green border-med-green/20 py-0">
                                  Tayyor
                                </Badge>
                              )}
                            </div>
                            <ChevronRight className="w-3.5 h-3.5 text-text-3 shrink-0" />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col items-center justify-center h-[40vh] space-y-5 text-center">
                    <div className="w-16 h-16 bg-med-green/10 rounded-2xl flex items-center justify-center">
                      <GraduationCap className="w-10 h-10 text-text-3/20" />
                    </div>
                    <div>
                      <h3 className="text-lg font-bold">Dars qo'shing</h3>
                      <p className="text-text-3 text-sm mt-1">O'rta paneldan birinchi darsni qo'shing</p>
                    </div>
                    <Button onClick={() => setShowLessonForm(true)}
                      className="bg-med-green hover:bg-green-600 rounded-xl px-6 h-10 font-bold flex items-center gap-2">
                      <Plus className="w-4 h-4" />Birinchi darsni qo'shing
                    </Button>
                  </div>
                )}
              </div>
            )}

            {/* ── Empty: lesson selected but no content ── */}
            {activeLessonId && !generatedContent && !isGenerating && (
              <div className="flex flex-col items-center justify-center h-[55vh] space-y-5 text-center">
                <div className="w-16 h-16 bg-med-blue/10 rounded-2xl flex items-center justify-center">
                  <Upload className="w-8 h-8 text-med-blue" />
                </div>
                <div>
                  <h3 className="text-xl font-bold">
                    {lessonMaterials.length > 0
                      ? `${lessonMaterials.length} ta material tayyor`
                      : 'Material qo\'shing'}
                  </h3>
                  <p className="text-text-3 text-sm mt-1 max-w-sm">
                    {lessonMaterials.length > 0
                      ? 'O\'rta paneldagi "Kontent yaratish" tugmasini bosib AI kontent yarating'
                      : 'O\'rta paneldan material qo\'shing, keyin AI kontent yaratadi'}
                  </p>
                </div>
                {lessonMaterials.length === 0 && (
                  <Button onClick={() => setShowUploadModal(true)}
                    className="bg-med-teal hover:bg-teal-600 rounded-xl px-6 h-10 font-bold flex items-center gap-2">
                    <Plus className="w-4 h-4" />Material qo'shish
                  </Button>
                )}
                {lessonMaterials.length > 0 && (
                  <Button onClick={() => handleGenerateAll()}
                    className="bg-med-purple hover:bg-purple-700 rounded-xl px-6 h-10 font-bold flex items-center gap-2">
                    <Sparkles className="w-4 h-4" />Kontent yaratish
                  </Button>
                )}
              </div>
            )}

            {/* ── Generating ── */}
            {isGenerating && (
              <div className="flex flex-col items-center justify-center h-[55vh] space-y-6 text-center">
                <div className="w-16 h-16 bg-med-purple/10 rounded-2xl flex items-center justify-center">
                  <Sparkles className="w-8 h-8 text-med-purple animate-pulse" />
                </div>
                <div>
                  <h3 className="text-xl font-bold">AI kontent yaratmoqda...</h3>
                  <p className="text-text-3 text-sm mt-2 max-w-sm">Barcha materiallar birlashtirilib tahlil qilinmoqda</p>
                </div>
                {/* Step indicator */}
                <div className="flex flex-col gap-2 w-full max-w-xs text-left">
                  {([
                    { key: 'flashcards', label: 'Flashcards',    icon: '🃏' },
                    { key: 'quiz',       label: 'Test savollari', icon: '📝' },
                    { key: 'podcast',    label: 'Podcast',        icon: '🎧' },
                    { key: 'clinical',   label: 'Klinik Keis',   icon: '🩺' },
                    { key: 'slides',     label: 'Prezentatsiya',  icon: '📊' },
                  ] as const).map(step => {
                    const done    = completedSteps.has(step.key);
                    const active  = generateStep === step.key && !done;
                    return (
                      <div key={step.key}
                        className={cn('flex items-center gap-3 px-3 py-2 rounded-xl border transition-all',
                          done   ? 'bg-med-green/10 border-med-green/20' :
                          active ? 'bg-med-purple/10 border-med-purple/20' :
                                   'bg-bg-secondary/30 border-border-custom opacity-40')}>
                        <div className={cn('w-6 h-6 rounded-full flex items-center justify-center shrink-0 text-xs font-bold',
                          done   ? 'bg-med-green text-white' :
                          active ? 'bg-med-purple/20 text-med-purple' :
                                   'bg-bg-secondary text-text-3')}>
                          {done ? <Check className="w-3.5 h-3.5" /> : step.icon}
                        </div>
                        <span className={cn('text-sm font-bold',
                          done ? 'text-med-green' : active ? 'text-med-purple' : 'text-text-3')}>
                          {step.label}
                        </span>
                        {active && <Loader2 className="w-3.5 h-3.5 animate-spin text-med-purple ml-auto" />}
                        {done  && <Check className="w-3.5 h-3.5 text-med-green ml-auto" />}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* ══ OVERVIEW ══ */}
            {generatedContent && activeTool === 'overview' && (
              <AnimatePresence mode="wait">
                <motion.div key="overview" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
                  className="space-y-6">
                  <div className="grid grid-cols-2 gap-4">
                    {([
                      { id: 'podcast'    as Tool, icon: Mic,        color: 'med-purple', label: 'Audio Podcast',
                        sub: 'Mavzu bo\'yicha suhbat' },
                      { id: 'flashcards' as Tool, icon: Library,    color: 'med-blue',   label: 'Flashcards',
                        sub: `${generatedContent.flashcards.length} ta karta` },
                      { id: 'quiz'       as Tool, icon: ListChecks, color: 'med-green',  label: 'Test',
                        sub: `${generatedContent.quiz?.questions.length ?? 0} ta savol` },
                      { id: 'clinical'   as Tool, icon: Brain,      color: 'med-red',    label: 'Klinik Keis',
                        sub: generatedContent.clinical
                          ? `${generatedContent.clinical.patient?.name}, ${generatedContent.clinical.patient?.age} yosh`
                          : 'Yaratilmadi' },
                      { id: 'slides'     as Tool, icon: Monitor,    color: 'med-yellow', label: 'Prezentatsiya',
                        sub: generatedContent.presentation
                          ? `${generatedContent.presentation.slides.length} ta slayd`
                          : 'Yaratilmadi' },
                    ] as const).map(item => (
                      <Card key={item.id}
                        className="bg-bg-secondary/40 border-border-custom p-5 space-y-3 hover:border-med-blue/30 transition-all cursor-pointer group"
                        onClick={() => { setActiveTool(item.id); setShowFlashcardStudy(false); }}>
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2.5">
                            <div className={`w-9 h-9 rounded-xl bg-${item.color}/10 flex items-center justify-center`}>
                              <item.icon className={`w-4.5 h-4.5 text-${item.color}`} />
                            </div>
                            <p className="font-bold text-sm">{item.label}</p>
                          </div>
                          {/* Regenerate button */}
                          <button
                            onClick={e => { e.stopPropagation(); handleGenerateAll(item.id); }}
                            disabled={isGenerating}
                            title="Qayta yaratish"
                            className="opacity-0 group-hover:opacity-100 w-7 h-7 flex items-center justify-center rounded-lg text-text-3 hover:text-med-blue hover:bg-med-blue/10 transition-all disabled:opacity-30">
                            {isGenerating && regenType === item.id
                              ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              : <RefreshCw className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                        <p className="text-xs text-text-3">{item.sub}</p>
                        <div className="flex items-center gap-1 text-xs font-bold text-med-blue group-hover:translate-x-0.5 transition-transform">
                          Ko'rish <ChevronRight className="w-3 h-3" />
                        </div>
                      </Card>
                    ))}
                  </div>

                  {/* Topic summary */}
                  <div className="p-4 bg-bg-secondary/30 rounded-xl border border-border-custom">
                    <p className="text-xs font-black text-text-3 uppercase tracking-widest mb-2">Dars mavzusi</p>
                    <p className="text-sm text-text-2 leading-relaxed">
                      <strong>{generatedContent.topic}</strong> — {generatedContent.subject} fani bo'yicha
                      kontent tayyor. Flashcardlar, test, podcast, klinik keis va prezentatsiya yaratildi.
                    </p>
                  </div>
                </motion.div>
              </AnimatePresence>
            )}

            {/* ══ PODCAST ══ */}
            {generatedContent && activeTool === 'podcast' && generatedContent.podcast && (
              <motion.div key="podcast" initial={{ opacity: 0 }} animate={{ opacity: 1 }}
                className="max-w-3xl mx-auto space-y-6">
                <AudioPlayer title={generatedContent.podcast.title} script={generatedContent.podcast.script} />
                <div className="space-y-4">
                  {generatedContent.podcast.script.map((line, i) => (
                    <div key={i}>
                      <p className={cn('text-[10px] font-bold uppercase tracking-widest mb-1',
                        (['MENTOR', 'SARDOR'] as string[]).includes(line.speaker) ? 'text-med-blue' : 'text-med-green')}>
                        {line.speaker}
                      </p>
                      <p className="text-text-2 italic leading-relaxed">"{line.text}"</p>
                    </div>
                  ))}
                </div>
              </motion.div>
            )}

            {/* ══ FLASHCARDS ══ */}
            {generatedContent && activeTool === 'flashcards' && (
              <motion.div key="fc" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                {!showFlashcardStudy ? (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <p className="text-sm text-text-2">{generatedContent.flashcards.length} ta karta tayyorlandi</p>
                      <Button onClick={() => setShowFlashcardStudy(true)}
                        className="bg-med-teal hover:bg-teal-600 rounded-xl px-6 font-bold flex items-center gap-2 h-9">
                        <Play className="w-4 h-4" />O'rganishni boshlash
                      </Button>
                    </div>
                    <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
                      {generatedContent.flashcards.map((card, i) => (
                        <Card key={i} className="bg-bg-secondary/30 border-border-custom p-4 space-y-2 hover:border-med-blue/30 transition-all">
                          <p className="text-[10px] font-bold text-text-3 uppercase">Karta {i + 1}</p>
                          <p className="text-sm font-bold line-clamp-2">{card.question}</p>
                          <Badge variant="outline" className="text-[10px] border-med-blue/20 text-med-blue">
                            {card.difficulty === 1 ? 'Oson' : card.difficulty === 2 ? "O'rtacha" : 'Qiyin'}
                          </Badge>
                        </Card>
                      ))}
                    </div>
                  </div>
                ) : (
                  <FlashcardStudy cards={generatedContent.flashcards}
                    onBack={() => setShowFlashcardStudy(false)}
                    onComplete={() => setShowFlashcardStudy(false)} />
                )}
              </motion.div>
            )}

            {/* ══ QUIZ ══ */}
            {generatedContent && activeTool === 'quiz' && generatedContent.quiz && (
              <motion.div key="quiz" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                <QuizModule quiz={generatedContent.quiz}
                  onBack={() => setActiveTool('overview')}
                  onComplete={() => setActiveTool('overview')} />
              </motion.div>
            )}

            {/* ══ CLINICAL ══ */}
            {generatedContent && activeTool === 'clinical' && generatedContent.clinical && (
              <motion.div key="clinical" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                <ClinicalCaseModule clinicalCase={generatedContent.clinical}
                  onBack={() => setActiveTool('overview')}
                  onComplete={() => setActiveTool('overview')} />
              </motion.div>
            )}
            {generatedContent && activeTool === 'clinical' && !generatedContent.clinical && (
              <div className="flex flex-col items-center justify-center h-48 space-y-3 text-center">
                <Brain className="w-10 h-10 text-text-3/20" />
                <p className="text-sm text-text-3">Klinik keis yaratilmadi</p>
                <Button variant="outline" size="sm" onClick={() => handleGenerateAll('clinical')}
                  disabled={isGenerating}
                  className="border-border-custom gap-1.5">
                  <RefreshCw className="w-3.5 h-3.5" />Qayta yaratish
                </Button>
              </div>
            )}

            {/* ══ SLIDES ══ */}
            {generatedContent && activeTool === 'slides' && generatedContent.presentation && (
              <motion.div key="slides" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                <Slideshow data={generatedContent.presentation} />
              </motion.div>
            )}
            {generatedContent && activeTool === 'slides' && !generatedContent.presentation && (
              <div className="flex flex-col items-center justify-center h-48 space-y-3 text-center">
                <Monitor className="w-10 h-10 text-text-3/20" />
                <p className="text-sm text-text-3">Prezentatsiya yaratilmadi</p>
                <Button variant="outline" size="sm" onClick={() => handleGenerateAll('slides')}
                  disabled={isGenerating}
                  className="border-border-custom gap-1.5">
                  <RefreshCw className="w-3.5 h-3.5" />Yaratish
                </Button>
              </div>
            )}

          </div>
        </div>
      </main>
    </div>
  );
}
