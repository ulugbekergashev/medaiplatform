import { useState, useMemo, useEffect } from 'react';
import { useAuth } from '../hooks/useAuth';
import { supabase } from '../services/supabase';
import { SupaCourse, SupaLesson, SupaAssignment } from '../lib/supabase-data';
import { db } from '../lib/db';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Check,
  Lock,
  Play,
  BookOpen,
  Star,
  Target,
  Crown,
  ChevronLeft,
  ArrowRight,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { Card } from './ui/card';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { cn } from '../lib/utils';
import { deadlineInfo } from '../lib/deadline';

interface CourseViewProps {
  courseId: string;
  onBack: () => void;
  onSelectLesson: (lessonId: string) => void;
}

type NodeState = 'completed' | 'active' | 'locked';

interface CourseStructureEntry {
  lesson: SupaLesson;
  assignments: SupaAssignment[];
}

const CATEGORIES = [
  { name: 'Fundamental', color: 'text-med-blue bg-med-blue/10 border-med-blue/20', hex: '#3B82F6' },
  { name: 'Diagnostika', color: 'text-med-purple bg-med-purple/10 border-med-purple/20', hex: '#8B5CF6' },
  { name: 'Patologiya', color: 'text-med-yellow bg-med-yellow/10 border-med-yellow/20', hex: '#F59E0B' },
  { name: 'Klinik', color: 'text-med-red bg-med-red/10 border-med-red/20', hex: '#EF4444' },
  { name: 'Farmakologiya', color: 'text-med-green bg-med-green/10 border-med-green/20', hex: '#10B981' },
];

export default function CourseView({ courseId, onBack, onSelectLesson }: CourseViewProps) {
  const { user } = useAuth();
  const [selectedLessonId, setSelectedLessonId] = useState<string | null>(null);
  const [course, setCourse] = useState<SupaCourse | null>(null);
  const [courseStructure, setCourseStructure] = useState<CourseStructureEntry[] | null>(null);
  const [progressMap, setProgressMap] = useState<Map<string, string>>(new Map());

  // Local XP stats from Dexie (gamification is device-local)
  const stats = useLiveQuery(() => db.user_stats.get('me'));

  useEffect(() => {
    if (!supabase) return;
    let cancelled = false;

    async function load() {
      // Load course
      const { data: courseData } = await supabase!
        .from('courses')
        .select('*')
        .eq('id', courseId)
        .single();
      if (cancelled) return;
      setCourse(courseData);

      // Load lessons
      const { data: lessons } = await supabase!
        .from('lessons')
        .select('*')
        .eq('course_id', courseId)
        .order('order_index');
      if (cancelled) return;

      if (!lessons || lessons.length === 0) {
        setCourseStructure([]);
        return;
      }

      // Load all assignments for these lessons
      const lessonIds = lessons.map((l: SupaLesson) => l.id);
      const { data: assignments } = await supabase!
        .from('assignments')
        .select('*')
        .in('lesson_id', lessonIds)
        .order('order_index');
      if (cancelled) return;

      const allAsgns = (assignments || []) as SupaAssignment[];
      const structure: CourseStructureEntry[] = lessons.map((lesson: SupaLesson) => ({
        lesson,
        assignments: allAsgns.filter(
          a => a.lesson_id === lesson.id && !a.content_json?._placeholder
        ),
      }));
      setCourseStructure(structure);

      // Set initial selected lesson
      if (!selectedLessonId && structure.length > 0) {
        setSelectedLessonId(structure[0].lesson.id);
      }

      // Load student progress
      if (user?.id) {
        const { data: progress } = await supabase!
          .from('student_progress')
          .select('assignment_id, status')
          .eq('student_id', user.id);
        if (cancelled) return;
        const map = new Map<string, string>();
        (progress || []).forEach((p: any) => map.set(p.assignment_id, p.status));
        setProgressMap(map);
      }
    }

    load().catch(console.error);
    return () => { cancelled = true; };
  }, [courseId, user?.id]);

  const getLessonPct = (assignments: SupaAssignment[]) => {
    if (assignments.length === 0) return 0;
    const done = assignments.filter(a => progressMap.get(a.id) === 'completed').length;
    return Math.round((done / assignments.length) * 100);
  };

  const isLessonLocked = (index: number) => {
    if (index === 0) return false;
    for (let i = 0; i < index; i++) {
      const prev = courseStructure?.[i];
      if (!prev || getLessonPct(prev.assignments) < 100) return true;
    }
    return false;
  };

  const activeLessonIndex = useMemo(() => {
    if (!courseStructure) return 0;
    for (let i = 0; i < courseStructure.length; i++) {
      const pct = getLessonPct(courseStructure[i].assignments);
      if (pct < 100 && !isLessonLocked(i)) return i;
    }
    return 0;
  }, [courseStructure, progressMap]);

  // Auto-select active lesson once structure loads
  useMemo(() => {
    if (courseStructure && selectedLessonId === null && courseStructure.length > 0) {
      setSelectedLessonId(courseStructure[activeLessonIndex]?.lesson.id || null);
    }
  }, [courseStructure]);

  const selectedEntry = courseStructure?.find(s => s.lesson.id === selectedLessonId);
  const selectedPct = selectedEntry ? getLessonPct(selectedEntry.assignments) : 0;

  const getOffset = (index: number) => {
    const period = 4;
    const wave = Math.sin((index * Math.PI * 2) / period);
    return wave * 140;
  };

  if (!course || !courseStructure) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="w-8 h-8 border-2 border-med-blue border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col gap-6 overflow-hidden max-w-[1400px] mx-auto w-full">

      <div className="flex items-center justify-between shrink-0">
        <button
          onClick={onBack}
          className="flex items-center gap-1.5 text-sm text-text-3 hover:text-text-1 font-bold transition-colors"
        >
          <ChevronLeft className="w-4 h-4" /> Kurslarga qaytish
        </button>
      </div>

      <div className="flex-1 flex flex-col lg:flex-row gap-6 overflow-y-auto lg:overflow-hidden min-h-0">
        {/* LEFT: Gamified Scrolling Roadmap */}
        <div className="flex-1 bg-bg-card border-2 border-border-custom hover:border-border-custom/80 transition-colors rounded-3xl overflow-hidden shadow-2xl relative flex flex-col">
          {/* Header Block */}
          <div className="p-6 border-b border-border-custom bg-bg-secondary/40 shrink-0 z-10 flex items-center justify-between">
            <div>
              <Badge variant="outline" className="mb-2 bg-med-blue/10 text-med-blue border-med-blue/20">
                {course.subject}
              </Badge>
              <h1 className="text-2xl font-bold font-heading">{course.title}</h1>
              <p className="text-xs text-text-3 mt-1 truncate max-w-md">
                {course.description || "Noldan to Klinik amaliyotgacha bo'lgan to'liq daraja"}
              </p>
            </div>
            <div className="text-right space-y-1">
              <div className="flex items-center gap-2 justify-end text-med-yellow">
                <Crown className="w-5 h-5" />
                <span className="font-bold text-xl">{stats?.level || 1}</span>
              </div>
              <p className="text-[10px] uppercase font-bold text-text-3 tracking-widest">Hozirgi Daraja</p>
            </div>
          </div>

          {/* Scrollable Path Wrapper */}
          <div className="flex-1 overflow-y-auto relative p-10 pb-32 scrollbar-none">
            {/* The Trunk Line */}
            <div className="absolute top-0 bottom-0 left-1/2 w-2 -translate-x-1/2 bg-bg-secondary rounded-full overflow-hidden">
              <div
                className="bg-gradient-to-b from-med-blue via-med-purple to-transparent w-full transition-all duration-1000"
                style={{ height: `${courseStructure.length > 0 ? (activeLessonIndex / courseStructure.length) * 100 : 0}%` }}
              />
            </div>

            {courseStructure.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-64 space-y-4 text-center">
                <BookOpen className="w-12 h-12 text-text-3/20" />
                <p className="text-text-3 text-sm">Bu kursda hali darslar yo'q</p>
              </div>
            ) : (
              <div className="relative pt-6 space-y-[90px] flex flex-col items-center">
                {courseStructure.map(({ lesson, assignments }, i) => {
                  const xOffset = getOffset(i);
                  const isSelected = selectedLessonId === lesson.id;
                  const pct = getLessonPct(assignments);
                  const locked = isLessonLocked(i);
                  const done = pct === 100;
                  const cat = CATEGORIES[i % CATEGORIES.length];
                  const StatusIcon = done ? Check : locked ? Lock : pct > 0 ? Play : Star;

                  return (
                    <div key={lesson.id} className="relative z-10 w-full flex justify-center">
                      <motion.div
                        style={{ x: xOffset }}
                        initial={{ opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: i * 0.05, type: 'spring' }}
                      >
                        <button
                          onClick={() => setSelectedLessonId(lesson.id)}
                          className={cn(
                            "group relative flex items-center gap-4 transition-all duration-300",
                            locked ? "opacity-60 grayscale cursor-not-allowed" : "cursor-pointer"
                          )}
                        >
                          {xOffset > 0 && (
                            <div className="absolute right-full mr-6 text-right w-48 opacity-0 group-hover:opacity-100 xl:opacity-100 transition-opacity">
                              <p className="text-xs font-bold text-text-1">{lesson.title}</p>
                              <p className="text-[10px] text-text-3 uppercase">{cat.name}</p>
                              {lesson.due_at && !done && (
                                <p className={cn('text-[9px] font-black mt-0.5',
                                  deadlineInfo(lesson.due_at).urgent ? 'text-med-red' : 'text-med-yellow')}>
                                  {deadlineInfo(lesson.due_at).label}
                                </p>
                              )}
                            </div>
                          )}

                          <div className={cn(
                            "relative w-20 h-20 rounded-full flex items-center justify-center p-1 transition-all shadow-xl group-hover:scale-105 active:scale-95",
                            isSelected ? "ring-4 ring-white/20 bg-bg-primary" : "bg-bg-card",
                            !locked && !done && pct === 0 ? "ring-4 ring-med-blue ring-offset-4 ring-offset-bg-card animate-pulse shadow-med-blue/30" : "",
                          )}>
                            <svg className="absolute inset-0 w-full h-full -rotate-90">
                              <circle cx="40" cy="40" r="36" fill="none" strokeWidth="4" className="stroke-bg-secondary" />
                              {!locked && (
                                <circle
                                  cx="40" cy="40" r="36"
                                  fill="none"
                                  strokeWidth="4"
                                  strokeDasharray="226"
                                  strokeDashoffset={226 - (226 * pct) / 100}
                                  className={cn(done ? 'stroke-med-green' : 'stroke-med-blue', 'transition-all duration-1000')}
                                />
                              )}
                            </svg>

                            <div
                              className="w-14 h-14 rounded-full flex items-center justify-center text-white"
                              style={{ backgroundColor: locked ? '#374151' : cat.hex }}
                            >
                              <StatusIcon className="w-6 h-6" />
                            </div>

                            <AnimatePresence>
                              {isSelected && (
                                <motion.div
                                  initial={{ scale: 0 }}
                                  animate={{ scale: 1 }}
                                  exit={{ scale: 0 }}
                                  className="absolute -top-3 -right-3 w-8 h-8 bg-white rounded-full flex items-center justify-center shadow-lg border-2 border-border-custom"
                                >
                                  <Target className="w-4 h-4 text-bg-primary" />
                                </motion.div>
                              )}
                            </AnimatePresence>
                          </div>

                          {xOffset <= 0 && (
                            <div className="absolute left-full ml-6 text-left w-48 opacity-0 group-hover:opacity-100 xl:opacity-100 transition-opacity">
                              <p className="text-xs font-bold text-text-1">{lesson.title}</p>
                              <p className="text-[10px] text-text-3 uppercase">{cat.name}</p>
                              {lesson.due_at && !done && (
                                <p className={cn('text-[9px] font-black mt-0.5',
                                  deadlineInfo(lesson.due_at).urgent ? 'text-med-red' : 'text-med-yellow')}>
                                  {deadlineInfo(lesson.due_at).label}
                                </p>
                              )}
                            </div>
                          )}
                        </button>
                      </motion.div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* RIGHT: Selected Milestone Details Sidebar */}
        <AnimatePresence mode="wait">
          {selectedEntry ? (
            <motion.div
              key={selectedEntry.lesson.id}
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 20 }}
              className="w-full lg:w-[400px] shrink-0 bg-bg-card border-2 border-border-custom rounded-3xl p-6 shadow-2xl flex flex-col relative overflow-hidden"
            >
              {(() => {
                const i = courseStructure.findIndex(s => s.lesson.id === selectedEntry.lesson.id);
                const cat = CATEGORIES[i % CATEGORIES.length];
                return (
                  <div
                    className="absolute -top-20 -right-20 w-48 h-48 rounded-full blur-[80px] opacity-20"
                    style={{ backgroundColor: cat.hex }}
                  />
                );
              })()}

              <div className="flex-1 space-y-6 relative z-10 overflow-y-auto pr-2 scrollbar-none">
                {(() => {
                  const i = courseStructure.findIndex(s => s.lesson.id === selectedEntry.lesson.id);
                  const cat = CATEGORIES[i % CATEGORIES.length];
                  return (
                    <Badge variant="outline" className={cn("text-[10px] uppercase font-bold tracking-widest", cat.color)}>
                      {cat.name}
                    </Badge>
                  );
                })()}

                <h2 className="text-3xl font-bold font-heading leading-tight">{selectedEntry.lesson.title}</h2>
                <p className="text-text-2 text-sm leading-relaxed">
                  {selectedEntry.lesson.description || "Ushbu dars davomida mavzu bo'yicha nazariy va amaliy ko'nikmalarni shakllantiramiz."}
                </p>

                <div className="p-5 border border-border-custom bg-bg-secondary/50 rounded-2xl space-y-4">
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-text-3 font-bold">Holati:</span>
                    {getLessonPct(selectedEntry.assignments) === 100 ? (
                      <span className="text-med-green font-bold flex items-center gap-1"><Check className="w-4 h-4" /> Yakunlangan</span>
                    ) : isLessonLocked(courseStructure.findIndex(s => s.lesson.id === selectedEntry.lesson.id)) ? (
                      <span className="text-text-3 font-bold flex items-center gap-1"><Lock className="w-4 h-4" /> Qulflangan</span>
                    ) : (
                      <span className="text-med-blue font-bold flex items-center gap-1"><Play className="w-4 h-4" /> O'rganishda...</span>
                    )}
                  </div>

                  {selectedEntry.lesson.due_at && getLessonPct(selectedEntry.assignments) < 100 && (
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-text-3 font-bold">Muddat:</span>
                      <span className={cn('font-bold flex items-center gap-1',
                        deadlineInfo(selectedEntry.lesson.due_at).urgent ? 'text-med-red' : 'text-med-yellow')}>
                        {deadlineInfo(selectedEntry.lesson.due_at).label}
                      </span>
                    </div>
                  )}

                  <div className="flex items-center justify-between text-sm">
                    <span className="text-text-3 font-bold">Mukofot (XP):</span>
                    <span className="text-text-1 font-bold">+{selectedEntry.assignments.length * 100} XP</span>
                  </div>

                  <div className="flex items-center justify-between text-sm">
                    <span className="text-text-3 font-bold">Mahorat darajasi:</span>
                    <div className="flex gap-1">
                      {[1, 2, 3].map(s => (
                        <Crown key={s} className={cn("w-5 h-5", selectedPct >= (s * 33) ? "text-med-yellow" : "text-bg-primary")} />
                      ))}
                    </div>
                  </div>
                </div>

                <div className="space-y-3">
                  <h3 className="text-xs font-bold text-text-3 uppercase tracking-widest">Dars tarkibi</h3>
                  <ul className="space-y-2">
                    {selectedEntry.assignments.map((item) => (
                      <li key={item.id} className="flex items-center gap-3 text-sm text-text-1">
                        <div className="w-1.5 h-1.5 rounded-full bg-med-blue/50" />
                        {item.title}
                      </li>
                    ))}
                    {selectedEntry.assignments.length === 0 && (
                      <li className="text-xs text-text-3 italic">Hali topshiriqlar qo'shilmagan</li>
                    )}
                  </ul>
                </div>
              </div>

              <div className="pt-6 border-t border-border-custom relative z-10 space-y-3 shrink-0">
                {isLessonLocked(courseStructure.findIndex(s => s.lesson.id === selectedEntry.lesson.id)) ? (
                  <div className="flex flex-col items-center gap-2 p-4 bg-bg-secondary rounded-2xl text-center">
                    <Lock className="w-6 h-6 text-text-3" />
                    <p className="text-xs text-text-2">Bu modulni ochish uchun avvalgi mavzularni yakunlashingiz kerak.</p>
                  </div>
                ) : (
                  <>
                    <Button
                      className="w-full h-14 bg-med-teal hover:bg-teal-600 rounded-2xl font-bold text-lg"
                      onClick={() => onSelectLesson(selectedEntry.lesson.id)}
                    >
                      <BookOpen className="w-5 h-5 mr-2" />
                      {selectedPct === 100 ? "Takrorlash" : "O'rganishni boshlash"}
                    </Button>
                    <p className="text-[10px] text-center text-text-3 font-bold uppercase tracking-widest flex items-center justify-center gap-1">
                      Dars paneli ochiladi <ArrowRight className="w-3 h-3" />
                    </p>
                  </>
                )}
              </div>
            </motion.div>
          ) : (
            <div className="w-full lg:w-[400px] shrink-0 bg-bg-card border-2 border-border-custom rounded-3xl shadow-lg flex items-center justify-center border-dashed">
              <p className="text-text-3">Ma'lumot ko'rish uchun mavzuni tanlang</p>
            </div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
