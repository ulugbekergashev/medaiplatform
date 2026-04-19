import { useState, useRef } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  FileText, Link2, Type, Upload, X, Plus, ChevronRight,
  Mic, Library, ListChecks, Layout, Trash2, ArrowUp, ArrowDown,
  Brain, Loader2, Sparkles, BookOpen, Play, Check,
  GraduationCap, RefreshCw, ChevronDown, AlertTriangle, Monitor,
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
import { db, AssignmentRow, LessonRow, CourseRow } from '../lib/db';
import { ingestFile, ingestURL, ingestText as ingestTextService } from '../services/ingest';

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

  // ── Professor profile (localStorage) ────────────────────────────────────
  const [profName, setProfName]       = useState(() => localStorage.getItem('prof_name') || 'Professor');
  const [profSubject, setProfSubject] = useState(() => localStorage.getItem('prof_subject') || 'Tibbiyot');
  const [profUniv, setProfUniv]       = useState(() => localStorage.getItem('prof_univ') || '');
  const [showProfForm, setShowProfForm] = useState(false);

  const saveProfProfile = () => {
    localStorage.setItem('prof_name', profName);
    localStorage.setItem('prof_subject', profSubject);
    localStorage.setItem('prof_univ', profUniv);
    setShowProfForm(false);
    toast.success("Profil saqlandi");
  };

  // ── Selection state ──────────────────────────────────────────────────────
  const [activeCourseId, setActiveCourseId] = useState<number | null>(null);
  const [activeLessonId, setActiveLessonId] = useState<number | null>(null);
  const [activeTool, setActiveTool]         = useState<Tool>('overview');

  // ── Course form ──────────────────────────────────────────────────────────
  const [showCourseForm, setShowCourseForm]       = useState(false);
  const [newCourseTitle, setNewCourseTitle]       = useState('');
  const [newCourseSubject, setNewCourseSubject]   = useState('Anatomiya');
  const [newCourseDesc, setNewCourseDesc]         = useState('');
  const [deleteCourseId, setDeleteCourseId]       = useState<number | null>(null);

  // ── Lesson form ──────────────────────────────────────────────────────────
  const [showLessonForm, setShowLessonForm]       = useState(false);
  const [newLessonTitle, setNewLessonTitle]       = useState('');
  const [deleteLessonId, setDeleteLessonId]       = useState<number | null>(null);

  // ── Content state ────────────────────────────────────────────────────────
  const [generatedContent, setGeneratedContent]   = useState<GeneratedContent | null>(null);
  const [showFlashcardStudy, setShowFlashcardStudy] = useState(false);
  const [isGenerating, setIsGenerating]           = useState(false);
  const [generateStep, setGenerateStep]           = useState('');
  const [completedSteps, setCompletedSteps]       = useState<Set<string>>(new Set());
  const [regenType, setRegenType]                 = useState<Tool | null>(null);
  const [expandedMaterialId, setExpandedMaterialId] = useState<number | null>(null);

  // ── Upload modal ─────────────────────────────────────────────────────────
  const [showUploadModal, setShowUploadModal]     = useState(false);
  const [uploadTab, setUploadTab]                 = useState<UploadTab>('file');
  const [selectedFile, setSelectedFile]           = useState<File | null>(null);
  const [urlInput, setUrlInput]                   = useState('');
  const [textInput, setTextInput]                 = useState('');
  const [uploadTopic, setUploadTopic]             = useState('');
  const [isUploading, setIsUploading]             = useState(false);
  const [isDragging, setIsDragging]               = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // ── DB queries ───────────────────────────────────────────────────────────
  const courses = useLiveQuery(() =>
    db.courses.orderBy('created_at').reverse().toArray(), []);

  const activeCourse = courses?.find(c => c.id === activeCourseId) ?? null;

  const lessons = useLiveQuery(() =>
    activeCourseId != null
      ? db.lessons.where('course_id').equals(activeCourseId).sortBy('order_index')
      : Promise.resolve([]),
    [activeCourseId]);

  const activeLesson = lessons?.find(l => l.id === activeLessonId) ?? null;

  const lessonAssignments = useLiveQuery(() =>
    activeLessonId != null
      ? db.assignments.where('lesson_id').equals(activeLessonId).sortBy('order_index')
      : Promise.resolve([]),
    [activeLessonId]);

  const rawMaterials = useLiveQuery(async () => {
    if (!activeLessonId || !activeCourseId) return [];
    const assignments = await db.assignments.where('lesson_id').equals(activeLessonId).toArray();
    const matIds = [...new Set(assignments.map(a => a.material_id).filter(Boolean))];
    if (matIds.length === 0) return [];
    const mats = await Promise.all(matIds.map(id => db.materials.get(id)));
    return mats.filter(Boolean) as NonNullable<typeof mats[0]>[];
  }, [activeLessonId, lessonAssignments]);

  // Student progress stats per course
  const courseStatsMap = useLiveQuery(async () => {
    if (!courses || courses.length === 0) return {};
    const map: Record<number, { total: number; completed: number; pct: number }> = {};
    for (const c of courses) {
      const asgns = await db.assignments.where('course_id').equals(c.id!).toArray();
      const real = asgns.filter(a => !JSON.parse(a.content_json)?._placeholder);
      const total = real.length;
      let completed = 0;
      for (const a of real) {
        const p = await db.student_progress.where('assignment_id').equals(a.id!).first();
        if (p?.status === 'completed') completed++;
      }
      map[c.id!] = { total, completed, pct: total > 0 ? Math.round((completed / total) * 100) : 0 };
    }
    return map;
  }, [courses]);

  // Lesson progress counts for course column
  const lessonProgressMap = useLiveQuery(async () => {
    if (!lessons || lessons.length === 0) return {};
    const map: Record<number, { materials: number; hasContent: boolean }> = {};
    for (const l of lessons) {
      const asgns = await db.assignments.where('lesson_id').equals(l.id!).toArray();
      const matIds = [...new Set(asgns.map(a => a.material_id).filter(Boolean))];
      const hasContent = asgns.some(a => !JSON.parse(a.content_json)?._placeholder);
      map[l.id!] = { materials: matIds.length, hasContent };
    }
    return map;
  }, [lessons]);

  // ── Course handlers ──────────────────────────────────────────────────────
  const handleCreateCourse = async () => {
    if (!newCourseTitle.trim()) { toast.error("Kurs nomini kiriting"); return; }
    const id = await db.courses.add({
      title: newCourseTitle.trim(),
      subject: newCourseSubject,
      description: newCourseDesc.trim() || undefined,
      teacher_name: profName,
      created_at: Date.now(),
      is_active: 1,
    });
    setActiveCourseId(id as number);
    setActiveLessonId(null);
    setGeneratedContent(null);
    setNewCourseTitle('');
    setNewCourseDesc('');
    setShowCourseForm(false);
    toast.success(`"${newCourseTitle}" kursi yaratildi`);
  };

  const handleDeleteCourse = async (id: number) => {
    // Cascade delete: lessons → assignments → then course
    const lsns = await db.lessons.where('course_id').equals(id).toArray();
    for (const l of lsns) {
      const asgns = await db.assignments.where('lesson_id').equals(l.id!).toArray();
      await db.assignments.bulkDelete(asgns.map(a => a.id!));
    }
    await db.lessons.where('course_id').equals(id).delete();
    await db.courses.delete(id);
    if (activeCourseId === id) { setActiveCourseId(null); setActiveLessonId(null); setGeneratedContent(null); }
    setDeleteCourseId(null);
    toast.success("Kurs o'chirildi");
  };

  // ── Lesson handlers ──────────────────────────────────────────────────────
  const handleCreateLesson = async () => {
    if (!newLessonTitle.trim()) { toast.error("Dars nomini kiriting"); return; }
    if (!activeCourseId) { toast.error("Avval kurs tanlang"); return; }
    const count = await db.lessons.where('course_id').equals(activeCourseId).count();
    const id = await db.lessons.add({
      course_id: activeCourseId,
      title: newLessonTitle.trim(),
      topic: newLessonTitle.trim(),
      order_index: count,
      created_at: Date.now(),
    } as LessonRow);
    setActiveLessonId(id as number);
    setGeneratedContent(null);
    setNewLessonTitle('');
    setShowLessonForm(false);
    toast.success(`"${newLessonTitle}" darsi qo'shildi`);
  };

  const handleDeleteLesson = async (id: number) => {
    const asgns = await db.assignments.where('lesson_id').equals(id).toArray();
    await db.assignments.bulkDelete(asgns.map(a => a.id!));
    await db.lessons.delete(id);
    if (activeLessonId === id) { setActiveLessonId(null); setGeneratedContent(null); }
    setDeleteLessonId(null);
    toast.success("Dars o'chirildi");
  };

  const handleMoveLesson = async (lessonId: number, dir: 'up' | 'down') => {
    if (!lessons) return;
    const idx = lessons.findIndex(l => l.id === lessonId);
    const swapIdx = dir === 'up' ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= lessons.length) return;
    const a = lessons[idx];
    const b = lessons[swapIdx];
    await db.lessons.update(a.id!, { order_index: b.order_index });
    await db.lessons.update(b.id!, { order_index: a.order_index });
  };

  // ── Upload handler ───────────────────────────────────────────────────────
  const handleUploadMaterial = async () => {
    if (!activeCourseId) { toast.error("Avval kurs tanlang"); return; }
    if (!activeLessonId) { toast.error("Avval dars tanlang"); return; }
    if (!uploadTopic.trim()) { toast.error("Material nomini kiriting"); return; }

    setIsUploading(true);
    try {
      let ingestResult;
      if (uploadTab === 'file') {
        if (!selectedFile) { toast.error("Fayl tanlang"); return; }
        ingestResult = await ingestFile(selectedFile);
      } else if (uploadTab === 'url') {
        if (!urlInput.trim()) { toast.error("URL kiriting"); return; }
        ingestResult = await ingestURL(urlInput.trim());
      } else {
        if (!textInput.trim()) { toast.error("Matn kiriting"); return; }
        ingestResult = await ingestTextService(uploadTopic.trim(), textInput.trim(), 'text');
      }

      const { materialId } = ingestResult;
      await db.materials.update(materialId, { course_id: activeCourseId });

      const existingCount = await db.assignments.where('lesson_id').equals(activeLessonId!).count();
      await db.assignments.add({
        course_id: activeCourseId!,
        lesson_id: activeLessonId!,
        material_id: materialId,
        title: uploadTopic.trim(),
        type: 'presentation',
        content_json: JSON.stringify({ _placeholder: true }),
        assigned_at: Date.now(),
        order_index: existingCount,
      });

      setShowUploadModal(false);
      setSelectedFile(null);
      setUrlInput('');
      setTextInput('');
      setUploadTopic('');
      toast.success("Material qo'shildi");
    } catch (err) {
      console.error(err);
      toast.error("Xatolik yuz berdi");
    } finally {
      setIsUploading(false);
    }
  };

  // ── Generate all content ─────────────────────────────────────────────────
  const handleGenerateAll = async (regenerateType?: Tool) => {
    if (!activeLessonId || !activeCourseId) return;

    const assignments = await db.assignments.where('lesson_id').equals(activeLessonId).toArray();
    const matIds = [...new Set(assignments.map(a => a.material_id).filter(Boolean))];
    if (matIds.length === 0) { toast.error("Avval material qo'shing"); return; }

    const materials = await Promise.all(matIds.map(id => db.materials.get(id)));
    const validMats = materials.filter(Boolean) as NonNullable<typeof materials[0]>[];
    const combinedText = validMats.map(m => m.full_text).join('\n\n---\n\n');
    const topic   = activeLesson?.title ?? 'Mavzu';
    const subject = activeCourse?.subject ?? 'Tibbiyot';

    setIsGenerating(true);
    setRegenType(regenerateType ?? null);
    setCompletedSteps(new Set());

    try {
      if (regenerateType) {
        // Faqat bitta turni qayta yaratish
        setGenerateStep(`${regenerateType} qayta yaratilmoqda...`);
        const dbTypeToDelete = regenerateType === 'slides' ? 'presentation' : regenerateType;
        const oldOfType = assignments.filter(a => a.type === dbTypeToDelete);
        await db.assignments.bulkDelete(oldOfType.map(a => a.id!));

        let data: any = null;
        if (regenerateType === 'flashcards') data = await generateFlashcards(subject, topic, combinedText);
        else if (regenerateType === 'quiz')   data = await generateQuiz(subject, topic, combinedText);
        else if (regenerateType === 'podcast') data = await generatePodcastFromMaterial(topic, combinedText).catch(() => generateAudioPodcast(topic));
        else if (regenerateType === 'clinical') data = await generateClinicalCase(topic, subject, 2, combinedText);
        else if (regenerateType === 'slides') data = await generatePresentation(topic, combinedText);

        if (data) {
          const labels: Record<string, string> = { flashcards: 'Flashcards', quiz: 'Test', podcast: 'Podcast', clinical: 'Klinik Keis', slides: 'Prezentatsiya' };
          // 'slides' tool → 'presentation' DB type
          const dbType: AssignmentRow['type'] = regenerateType === 'slides' ? 'presentation' : regenerateType as AssignmentRow['type'];
          // 'slides' tool → 'presentation' GeneratedContent key
          const contentKey = regenerateType === 'slides' ? 'presentation' : regenerateType;
          await db.assignments.add({
            course_id: activeCourseId!,
            lesson_id: activeLessonId!,
            material_id: matIds[0],
            title: `${topic} — ${labels[regenerateType]}`,
            type: dbType,
            content_json: JSON.stringify(data),
            assigned_at: Date.now(),
            order_index: assignments.length,
          });
          setGeneratedContent(prev => prev ? { ...prev, [contentKey]: data } : null);
          toast.success(`${labels[regenerateType]} qayta yaratildi`);
        }
      } else {
        // Hammasi
        await db.assignments.bulkDelete(assignments.map(a => a.id!));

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

        const types: Array<{ type: AssignmentRow['type']; title: string; data: any }> = [
          { type: 'flashcards',   title: `${topic} — Flashcards`,    data: flashcards },
          { type: 'quiz',         title: `${topic} — Test`,          data: quiz },
          { type: 'podcast',      title: `${topic} — Podcast`,       data: podcast },
          { type: 'clinical',     title: `${topic} — Klinik Keis`,   data: clinical },
          { type: 'presentation', title: `${topic} — Prezentatsiya`, data: presentation },
        ];
        for (let i = 0; i < types.length; i++) {
          const a = types[i];
          if (a.data) {
            await db.assignments.add({
              course_id: activeCourseId!,
              lesson_id: activeLessonId!,
              material_id: matIds[0],
              title: a.title,
              type: a.type,
              content_json: JSON.stringify(a.data),
              assigned_at: Date.now(),
              order_index: i,
            });
          }
        }
        setGeneratedContent({ flashcards, podcast: podcast as AudioPodcast, quiz, clinical: clinical as ClinicalCase | null, presentation: presentation as Presentation, topic, subject });
        setActiveTool('overview');
        toast.success("Kontent yaratildi!");
      }
    } catch (err) {
      console.error(err);
      toast.error("Xatolik yuz berdi");
    } finally {
      setIsGenerating(false);
      setGenerateStep('');
      setRegenType(null);
    }
  };

  // Load existing content when lesson selected
  const handleSelectLesson = async (lessonId: number) => {
    setActiveLessonId(lessonId);
    setGeneratedContent(null);
    setShowFlashcardStudy(false);
    setActiveTool('overview');

    // Load existing assignments into state
    const asgns = await db.assignments.where('lesson_id').equals(lessonId).toArray();
    const base: GeneratedContent = { flashcards: [], podcast: null, quiz: null, clinical: null, presentation: null };
    let found = false;
    for (const a of asgns) {
      const data = JSON.parse(a.content_json);
      if (data?._placeholder) continue;
      found = true;
      if (a.type === 'flashcards') base.flashcards = data;
      else if (a.type === 'quiz')   base.quiz = data;
      else if (a.type === 'podcast') base.podcast = data;
      else if (a.type === 'clinical') base.clinical = data;
      else if (a.type === 'presentation') base.presentation = data;
    }
    const lesson = await db.lessons.get(lessonId);
    base.topic = lesson?.title;
    base.subject = activeCourse?.subject;
    if (found) setGeneratedContent(base);
  };

  // ── Helpers ──────────────────────────────────────────────────────────────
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
                className="flex-1 bg-med-blue hover:bg-blue-600 rounded-xl font-bold flex items-center justify-center gap-2">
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
            <p className="text-xs text-text-3 mt-0.5">{courses?.length ?? 0} ta</p>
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
                    className="flex-1 h-7 text-xs bg-med-blue hover:bg-blue-600">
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
            {!courses || courses.length === 0 ? (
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
                      setActiveCourseId(course.id!);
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
                        const stats = courseStatsMap?.[course.id!];
                        if (!stats || stats.total === 0) return null;
                        return (
                          <div className="mt-1.5 space-y-0.5">
                            <div className="flex items-center justify-between text-[10px] text-text-3">
                              <span>{stats.completed}/{stats.total}</span>
                              <span className={stats.pct === 100 ? 'text-med-green font-bold' : ''}>{stats.pct}%</span>
                            </div>
                            <div className="h-1 bg-bg-secondary rounded-full overflow-hidden">
                              <div
                                className={cn('h-full rounded-full transition-all', stats.pct === 100 ? 'bg-med-green' : 'bg-med-blue')}
                                style={{ width: `${stats.pct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                    <button
                      onClick={e => { e.stopPropagation(); setDeleteCourseId(course.id!); }}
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
              <Input placeholder="Ism Familiya" className="bg-bg-primary border-border-custom h-8 text-xs"
                value={profName} onChange={e => setProfName(e.target.value)} />
              <Input placeholder="Fan" className="bg-bg-primary border-border-custom h-8 text-xs"
                value={profSubject} onChange={e => setProfSubject(e.target.value)} />
              <Input placeholder="Universitet" className="bg-bg-primary border-border-custom h-8 text-xs"
                value={profUniv} onChange={e => setProfUniv(e.target.value)} />
              <div className="flex gap-1.5">
                <Button size="sm" onClick={saveProfProfile}
                  className="flex-1 h-7 text-xs bg-med-blue hover:bg-blue-600">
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
                {!lessons || lessons.length === 0 ? (
                  <div className="py-8 text-center space-y-2">
                    <p className="text-xs text-text-3">Hali dars yo'q</p>
                    <button onClick={() => setShowLessonForm(true)}
                      className="text-xs text-med-green hover:underline">+ Dars qo'shing</button>
                  </div>
                ) : (
                  lessons.map((lesson, li) => {
                    const isActive = activeLessonId === lesson.id;
                    const info = lessonProgressMap?.[lesson.id!];
                    return (
                      <div key={lesson.id}
                        className={cn('group relative rounded-xl transition-all border',
                          isActive
                            ? 'bg-med-blue/10 border-med-blue/20'
                            : 'border-transparent hover:bg-bg-secondary hover:border-border-custom')}>
                        <button className="w-full text-left px-3 py-2.5 pr-16"
                          onClick={() => handleSelectLesson(lesson.id!)}>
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
                              <div className="flex items-center gap-1.5 mt-1">
                                {info?.materials ? (
                                  <span className="text-[10px] text-text-3">{info.materials} material</span>
                                ) : null}
                                {info?.hasContent && (
                                  <span className="text-[10px] text-med-green font-bold">✓ Tayyor</span>
                                )}
                              </div>
                            </div>
                          </div>
                        </button>

                        {/* Action buttons */}
                        <div className="absolute right-2 top-1/2 -translate-y-1/2 flex flex-col gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                          <button onClick={() => handleMoveLesson(lesson.id!, 'up')} disabled={li === 0}
                            className="w-5 h-5 flex items-center justify-center rounded text-text-3 hover:text-text-1 disabled:opacity-20">
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button onClick={() => handleMoveLesson(lesson.id!, 'down')}
                            disabled={li === (lessons?.length ?? 0) - 1}
                            className="w-5 h-5 flex items-center justify-center rounded text-text-3 hover:text-text-1 disabled:opacity-20">
                            <ArrowDown className="w-3 h-3" />
                          </button>
                          <button onClick={() => setDeleteLessonId(lesson.id!)}
                            className="w-5 h-5 flex items-center justify-center rounded text-text-3 hover:text-med-red">
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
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
                {rawMaterials && rawMaterials.length > 0 && (
                  <div className="space-y-1">
                    <p className="text-[10px] font-bold text-text-3 uppercase tracking-widest">Materiallar</p>
                    {rawMaterials.map(mat => {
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
                              onClick={() => setExpandedMaterialId(isExpanded ? null : mat.id!)}
                              className="text-text-3 hover:text-med-blue transition-colors shrink-0"
                              title="Matn ko'rish">
                              <ChevronDown className={cn('w-3 h-3 transition-transform', isExpanded && 'rotate-180')} />
                            </button>
                            <button onClick={async () => {
                              await db.materials.delete(mat.id!);
                              const related = await db.assignments.where('material_id').equals(mat.id!).toArray();
                              await db.assignments.bulkDelete(related.map(a => a.id!));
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

                {rawMaterials && rawMaterials.length > 0 && (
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
                ? activeCourse ? `${activeCourse.subject} · ${lessons?.length ?? 0} ta dars` : 'Kurs tanlang'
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
                  const lessonCount = lessons?.length ?? 0;
                  return (
                    <div className="grid grid-cols-3 gap-4">
                      {[
                        { label: 'Darslar', value: lessonCount, color: 'med-blue', icon: BookOpen },
                        { label: 'Topshiriqlar', value: stats?.total ?? 0, color: 'med-purple', icon: ListChecks },
                        { label: 'Bajarildi', value: `${stats?.pct ?? 0}%`, color: stats?.pct === 100 ? 'med-green' : 'med-yellow', icon: Check },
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

                {/* Progress bar */}
                {(() => {
                  const stats = courseStatsMap?.[activeCourseId];
                  if (!stats || stats.total === 0) return null;
                  return (
                    <div className="bg-bg-secondary/40 border border-border-custom rounded-2xl p-5 space-y-3">
                      <div className="flex items-center justify-between">
                        <p className="text-sm font-bold">Student progressi</p>
                        <span className={cn('text-sm font-black', stats.pct === 100 ? 'text-med-green' : 'text-text-2')}>
                          {stats.completed}/{stats.total}
                        </span>
                      </div>
                      <div className="h-2.5 bg-bg-secondary rounded-full overflow-hidden">
                        <motion.div
                          className={cn('h-full rounded-full', stats.pct === 100 ? 'bg-med-green' : 'bg-med-blue')}
                          initial={{ width: 0 }}
                          animate={{ width: `${stats.pct}%` }}
                          transition={{ duration: 0.8 }}
                        />
                      </div>
                      <p className="text-xs text-text-3">
                        {stats.pct === 100 ? 'Barcha topshiriqlar bajarildi!' : `${stats.pct}% bajarildi`}
                      </p>
                    </div>
                  );
                })()}

                {/* Lesson list summary */}
                {lessons && lessons.length > 0 ? (
                  <div className="space-y-2">
                    <p className="text-xs font-black text-text-3 uppercase tracking-widest">Darslar</p>
                    <div className="space-y-2">
                      {lessons.map((l, li) => {
                        const info = lessonProgressMap?.[l.id!];
                        return (
                          <button key={l.id}
                            onClick={() => handleSelectLesson(l.id!)}
                            className="w-full flex items-center gap-3 p-3 rounded-xl border border-border-custom hover:border-med-blue/30 bg-bg-secondary/30 hover:bg-med-blue/5 transition-all text-left">
                            <span className="text-[11px] font-black text-text-3 w-5 shrink-0">
                              {String(li + 1).padStart(2, '0')}
                            </span>
                            <span className="text-sm font-bold flex-1 truncate">{l.title}</span>
                            <div className="flex items-center gap-1.5 shrink-0">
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
                  <div className="flex flex-col items-center justify-center py-12 space-y-4 text-center">
                    <GraduationCap className="w-10 h-10 text-text-3/20" />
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
                    {rawMaterials && rawMaterials.length > 0
                      ? `${rawMaterials.length} ta material tayyor`
                      : 'Material qo\'shing'}
                  </h3>
                  <p className="text-text-3 text-sm mt-1 max-w-sm">
                    {rawMaterials && rawMaterials.length > 0
                      ? 'O\'rta paneldagi "Kontent yaratish" tugmasini bosib AI kontent yarating'
                      : 'O\'rta paneldan material qo\'shing, keyin AI kontent yaratadi'}
                  </p>
                </div>
                {(!rawMaterials || rawMaterials.length === 0) && (
                  <Button onClick={() => setShowUploadModal(true)}
                    className="bg-med-blue hover:bg-blue-600 rounded-xl px-6 h-10 font-bold flex items-center gap-2">
                    <Plus className="w-4 h-4" />Material qo'shish
                  </Button>
                )}
                {rawMaterials && rawMaterials.length > 0 && (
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
                        className="bg-med-blue hover:bg-blue-600 rounded-xl px-6 font-bold flex items-center gap-2 h-9">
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
