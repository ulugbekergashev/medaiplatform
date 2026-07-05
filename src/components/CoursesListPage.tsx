import { useState, useEffect } from 'react';
import { BookOpen, ChevronRight, Plus, KeyRound, Loader2, Search } from 'lucide-react';
import { Card } from './ui/card';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { motion } from 'motion/react';
import { toast } from 'sonner';
import { getEnrolledCourses, enrollByCode, getProgress, SupaCourse } from '../lib/supabase-data';
import { supabase } from '../services/supabase';
import { useAuth } from '../hooks/useAuth';

interface CoursesListPageProps {
  onSelectCourse: (courseId: string) => void;
  onGoToProfessor?: () => void;
  searchQuery?: string;
}

const SUBJECT_COLORS: Record<string, string> = {
  Anatomiya:    'text-med-blue border-med-blue/20 bg-med-blue/5',
  Fiziologiya:  'text-med-green border-med-green/20 bg-med-green/5',
  Biokimyo:     'text-med-yellow border-med-yellow/20 bg-med-yellow/5',
  Patologiya:   'text-med-red border-med-red/20 bg-med-red/5',
  Farmakologiya:'text-med-purple border-med-purple/20 bg-med-purple/5',
  Terapiya:     'text-cyan-400 border-cyan-400/20 bg-cyan-400/5',
  Jarrohlik:    'text-orange-400 border-orange-400/20 bg-orange-400/5',
};

export default function CoursesListPage({ onSelectCourse, onGoToProfessor, searchQuery }: CoursesListPageProps) {
  const { user } = useAuth();
  const [courses, setCourses] = useState<SupaCourse[] | null>(null);
  const [lessonCounts, setLessonCounts] = useState<Record<string, number>>({});
  const [progressData, setProgressData] = useState<Record<string, { completed: number; total: number }>>({});
  const [joinCode, setJoinCode] = useState('');
  const [joining, setJoining] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  const load = async () => {
    if (!user?.id) { setCourses([]); return; }
    const allCourses = await getEnrolledCourses(user.id);
    setCourses(allCourses);

    if (allCourses.length === 0 || !supabase) return;

    // Lesson counts per course
    const { data: lessons } = await supabase
      .from('lessons')
      .select('course_id')
      .in('course_id', allCourses.map(c => c.id));

    const counts: Record<string, number> = {};
    (lessons || []).forEach((l: any) => {
      counts[l.course_id] = (counts[l.course_id] || 0) + 1;
    });
    setLessonCounts(counts);

    // Assignment progress for current user
    const { data: assignments } = await supabase
      .from('assignments')
      .select('id, course_id')
      .in('course_id', allCourses.map(c => c.id));

    const progress = await getProgress(user.id);
    const progressByAssignment = new Map(progress.map(p => [p.assignment_id, p.status]));

    const pmap: Record<string, { completed: number; total: number }> = {};
    for (const course of allCourses) {
      const courseAsgns = (assignments || []).filter((a: any) =>
        a.course_id === course.id && !(a.content_json?._placeholder)
      );
      const completed = courseAsgns.filter((a: any) =>
        progressByAssignment.get(a.id) === 'completed'
      ).length;
      pmap[course.id] = { completed, total: courseAsgns.length };
    }
    setProgressData(pmap);
  };

  useEffect(() => {
    load().catch(console.error);
  }, [user?.id, refreshKey]);

  const handleJoin = async () => {
    if (!joinCode.trim()) { toast.error("Kurs kodini kiriting"); return; }
    if (!user?.id) { toast.error("Tizimga kiring"); return; }
    setJoining(true);
    try {
      const course = await enrollByCode(user.id, joinCode.trim());
      toast.success(`"${course.title}" kursiga qo'shildingiz!`);
      setJoinCode('');
      setRefreshKey(k => k + 1);
    } catch (err: any) {
      toast.error(err?.message || "Kodni tekshirib bo'lmadi");
    } finally {
      setJoining(false);
    }
  };

  if (courses === null) {
    return (
      <div className="space-y-8">
        <div className="h-9 w-48 skeleton" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {[0, 1, 2].map(i => (
            <div key={i} className="h-44 rounded-2xl skeleton" />
          ))}
        </div>
      </div>
    );
  }

  const q = (searchQuery ?? '').trim().toLowerCase();
  const filteredCourses = q
    ? courses.filter(c => c.title.toLowerCase().includes(q) || c.subject.toLowerCase().includes(q))
    : courses;

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold font-heading">Kurslar</h1>
          <p className="text-text-3 mt-1">Siz yozilgan kurslar</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-3" />
            <Input
              value={joinCode}
              onChange={e => setJoinCode(e.target.value.toUpperCase())}
              onKeyDown={e => e.key === 'Enter' && handleJoin()}
              placeholder="Kurs kodi (masalan AB3XQ9)"
              maxLength={6}
              className="pl-9 w-48 bg-bg-secondary border-border-custom uppercase tracking-widest"
            />
          </div>
          <Button onClick={handleJoin} disabled={joining} className="bg-med-teal hover:bg-teal-600 shrink-0">
            {joining ? <Loader2 className="w-4 h-4 animate-spin" /> : "Qo'shilish"}
          </Button>
        </div>
        {onGoToProfessor && (
          <Button
            onClick={onGoToProfessor}
            variant="outline"
            className="border-border-custom flex items-center gap-2"
          >
            <Plus className="w-4 h-4" /> Yangi kurs yaratish
          </Button>
        )}
      </div>

      {courses.length === 0 ? (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex flex-col items-center justify-center py-24 space-y-6 text-center"
        >
          <div className="w-24 h-24 bg-med-teal/10 rounded-3xl flex items-center justify-center">
            <KeyRound className="w-12 h-12 text-med-teal" />
          </div>
          <div className="space-y-2">
            <h3 className="text-2xl font-bold">Hali kursga yozilmagansiz</h3>
            <p className="text-text-2 max-w-sm">
              O'qituvchingizdan kurs kodini so'rang va yuqoridagi maydonga kiritib qo'shiling.
            </p>
          </div>
          {onGoToProfessor && (
            <Button
              onClick={onGoToProfessor}
              className="bg-med-teal hover:bg-teal-600 rounded-xl px-8 h-12 font-bold"
            >
              Professor paneliga o'tish
            </Button>
          )}
        </motion.div>
      ) : filteredCourses.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-24 gap-3 text-center text-text-3">
          <Search className="w-10 h-10 opacity-30" />
          <p className="font-bold text-text-2">"{searchQuery}" bo'yicha hech narsa topilmadi</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredCourses.map((course, i) => {
            const lessonCount = lessonCounts[course.id] ?? 0;
            const progress = progressData[course.id] ?? { completed: 0, total: 0 };
            const pct = progress.total > 0 ? Math.round((progress.completed / progress.total) * 100) : 0;
            const colorClass = SUBJECT_COLORS[course.subject] ?? 'text-text-2 border-border-custom bg-bg-secondary/30';

            return (
              <motion.div
                key={course.id}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.05 }}
              >
                <Card
                  className="bg-bg-card border-border-custom p-6 space-y-5 hover:border-med-blue/30 transition-all cursor-pointer group card-hover"
                  onClick={() => onSelectCourse(course.id)}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1.5 min-w-0">
                      <h3 className="font-bold text-text-1 leading-tight group-hover:text-med-blue transition-colors">
                        {course.title}
                      </h3>
                      <Badge variant="outline" className={`text-[10px] ${colorClass}`}>
                        {course.subject}
                      </Badge>
                    </div>
                    <div className="w-10 h-10 rounded-xl bg-med-blue/5 flex items-center justify-center shrink-0 group-hover:bg-med-blue/10 transition-colors">
                      <BookOpen className="w-5 h-5 text-med-blue" />
                    </div>
                  </div>

                  {/* Progress */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-text-3">{lessonCount} ta dars</span>
                      <span className={pct === 100 ? 'text-med-green font-bold' : 'text-text-3'}>
                        {pct}% bajarildi
                      </span>
                    </div>
                    <div className="h-1.5 bg-bg-secondary rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${pct === 100 ? 'bg-med-green' : 'bg-med-blue'}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  <div className="flex items-center gap-2 text-xs font-bold text-med-blue group-hover:translate-x-1 transition-transform">
                    O'rganishni boshlash <ChevronRight className="w-3.5 h-3.5" />
                  </div>
                </Card>
              </motion.div>
            );
          })}
        </div>
      )}
    </div>
  );
}
