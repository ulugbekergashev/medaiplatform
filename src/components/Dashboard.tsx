import { useLiveQuery } from 'dexie-react-hooks';
import {
  Flame, Trophy, Zap, BookOpen, Brain, Target, ChevronRight,
  CheckCircle2, Clock, TrendingUp, Sparkles, BarChart3, GraduationCap,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import { Page } from '../App';
import { cn } from '../lib/utils';
import { motion } from 'motion/react';
import { db, getDailyReviewCount, getWeakConcepts } from '../lib/db';
import { useEffect, useState } from 'react';

interface DashboardProps {
  onNavigate: (page: Page) => void;
}

const MEDICAL_QUOTES = [
  "Medicina — bu fan va san'atning uyg'unligi.",
  "Har bir bemor — yangi bir dars.",
  "Bilim — eng yaxshi dori.",
  "Shifokor bo'lish — umr bo'yi o'rganishdir.",
  "Amaliyot — nazariyaning ko'zgusi.",
];

export default function Dashboard({ onNavigate }: DashboardProps) {
  const stats       = useLiveQuery(() => db.user_stats.get('me'));
  const courses     = useLiveQuery(() => db.courses.where('is_active').equals(1).toArray());
  const assignments = useLiveQuery(() => db.assignments.toArray());
  const progress    = useLiveQuery(() => db.student_progress.toArray());
  const mastery     = useLiveQuery(() => db.mastery.orderBy('mastery').reverse().limit(5).toArray());

  const [reviewCounts, setReviewCounts] = useState({ due: 0, new: 0 });
  const [weakConcepts, setWeakConcepts] = useState<{ concept: string; mastery: number }[]>([]);
  const [todayReviews, setTodayReviews] = useState(0);

  useEffect(() => {
    (async () => {
      const c = await getDailyReviewCount();
      setReviewCounts(c);
      const w = await getWeakConcepts(4);
      setWeakConcepts(w.map(x => ({ concept: x.concept, mastery: x.mastery })));
      const dayStart = new Date(); dayStart.setHours(0, 0, 0, 0);
      setTodayReviews(await db.reviews.where('reviewed_at').above(dayStart.getTime()).count());
    })();
  }, []);

  // Derived stats
  const totalAssignments  = assignments?.length ?? 0;
  const completedCount    = progress?.filter(p => p.status === 'completed').length ?? 0;
  const inProgressCount   = progress?.filter(p => p.status === 'in_progress').length ?? 0;
  const overallPct        = totalAssignments > 0 ? Math.round((completedCount / totalAssignments) * 100) : 0;
  const dueTotal          = reviewCounts.due + reviewCounts.new;
  const xp                = stats?.total_xp ?? 0;
  const level             = stats?.level ?? 1;
  const streak            = stats?.streak ?? 0;
  const xpInLevel         = xp % 1000;
  const xpNeeded          = 1000;
  const quote             = MEDICAL_QUOTES[new Date().getDay() % MEDICAL_QUOTES.length];

  // Course progress
  const courseProgress = (courses ?? []).map(course => {
    const courseAssignments = (assignments ?? []).filter(a => a.course_id === course.id);
    const courseCompleted   = courseAssignments.filter(a =>
      progress?.some(p => p.assignment_id === a.id && p.status === 'completed')
    ).length;
    const pct = courseAssignments.length > 0
      ? Math.round((courseCompleted / courseAssignments.length) * 100)
      : 0;
    return { ...course, total: courseAssignments.length, completed: courseCompleted, pct };
  });

  return (
    <div className="space-y-6 max-w-[1400px] mx-auto py-4 pb-20">

      {/* ── Header ── */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white flex items-center gap-2">
            Boshqaruv paneli <Sparkles className="w-5 h-5 text-med-yellow" />
          </h1>
          <p className="text-xs text-text-3 mt-1 italic">"{quote}"</p>
        </div>
        <Badge variant="outline" className="bg-white/5 border-white/10 text-text-3 text-xs font-bold px-3 py-1.5 shrink-0">
          Daraja {level}
        </Badge>
      </div>

      {/* ── Top stat cards ── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          {
            icon: Flame, color: 'text-orange-400', bg: 'bg-orange-400/10',
            label: 'Streak', value: `${streak} kun`,
            sub: streak > 0 ? "Davom eting!" : "Bugun boshlang",
          },
          {
            icon: Trophy, color: 'text-med-yellow', bg: 'bg-med-yellow/10',
            label: 'Umumiy XP', value: xp.toLocaleString(),
            sub: `${xpInLevel}/${xpNeeded} keyingi daraja`,
          },
          {
            icon: CheckCircle2, color: 'text-med-green', bg: 'bg-med-green/10',
            label: 'Bajarilgan', value: `${completedCount}`,
            sub: `${totalAssignments} ta topshiriqdan`,
          },
          {
            icon: Brain, color: 'text-med-purple', bg: 'bg-med-purple/10',
            label: 'Takrorlash', value: `${dueTotal}`,
            sub: dueTotal > 0 ? `${reviewCounts.due} muddatli, ${reviewCounts.new} yangi` : "Hammasi tayyor!",
          },
        ].map((item, i) => {
          const Icon = item.icon;
          return (
            <motion.div key={i} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.07 }}>
              <Card className="bg-white/[0.02] border-white/5 hover:border-white/10 transition-all">
                <CardContent className="p-5 space-y-3">
                  <div className={cn('w-9 h-9 rounded-xl flex items-center justify-center', item.bg)}>
                    <Icon className={cn('w-4.5 h-4.5', item.color)} />
                  </div>
                  <div>
                    <p className="text-[10px] font-black text-text-3 uppercase tracking-widest">{item.label}</p>
                    <p className="text-2xl font-black text-white mt-0.5">{item.value}</p>
                    <p className="text-[11px] text-text-3 mt-0.5">{item.sub}</p>
                  </div>
                </CardContent>
              </Card>
            </motion.div>
          );
        })}
      </div>

      {/* ── XP Progress bar ── */}
      <Card className="bg-white/[0.02] border-white/5">
        <CardContent className="p-4">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2">
              <Zap className="w-4 h-4 text-med-yellow" />
              <span className="text-xs font-black text-text-2 uppercase tracking-widest">Daraja {level} → {level + 1}</span>
            </div>
            <span className="text-xs font-bold text-text-3">{xpInLevel} / {xpNeeded} XP</span>
          </div>
          <div className="h-2 bg-white/5 rounded-full overflow-hidden">
            <motion.div
              className="h-full bg-gradient-to-r from-med-yellow to-med-blue rounded-full"
              initial={{ width: 0 }}
              animate={{ width: `${(xpInLevel / xpNeeded) * 100}%` }}
              transition={{ duration: 1, ease: 'easeOut' }}
            />
          </div>
        </CardContent>
      </Card>

      {/* ── Main grid ── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

        {/* ── Kurslar progress ── */}
        <div className="lg:col-span-2 space-y-4">
          <Card className="bg-white/[0.02] border-white/5">
            <CardHeader className="pb-3 pt-5 px-5 flex flex-row items-center justify-between">
              <div className="flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-med-blue" />
                <CardTitle className="text-sm font-black text-white">Kurslar holati</CardTitle>
              </div>
              <Button variant="ghost" size="sm" onClick={() => onNavigate('courses')}
                className="text-xs text-text-3 hover:text-white h-7 gap-1">
                Barchasi <ChevronRight className="w-3 h-3" />
              </Button>
            </CardHeader>
            <CardContent className="px-5 pb-5 space-y-4">
              {courseProgress.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-10 space-y-3 text-center">
                  <GraduationCap className="w-10 h-10 text-text-3/30" />
                  <div>
                    <p className="text-sm font-bold text-text-2">Hali kurs yo'q</p>
                    <p className="text-xs text-text-3 mt-0.5">O'qituvchi kurs tayinlashini kuting</p>
                  </div>
                </div>
              ) : (
                courseProgress.map((course, i) => (
                  <motion.div key={course.id}
                    initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.08 }}
                    onClick={() => onNavigate('courses')}
                    className="group cursor-pointer space-y-2 p-3 rounded-xl hover:bg-white/[0.03] transition-all border border-transparent hover:border-white/5"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 min-w-0">
                        <div className={cn("w-2 h-2 rounded-full shrink-0",
                          course.pct === 100 ? "bg-med-green" : course.pct > 0 ? "bg-med-blue animate-pulse" : "bg-white/20")} />
                        <p className="text-sm font-bold text-text-1 group-hover:text-white transition-colors truncate">
                          {course.title}
                        </p>
                        <Badge variant="outline" className="text-[9px] border-white/10 text-text-3 shrink-0">
                          {course.subject}
                        </Badge>
                      </div>
                      <div className="flex items-center gap-2 shrink-0 ml-2">
                        <span className="text-xs font-black text-text-3">{course.completed}/{course.total}</span>
                        <span className={cn("text-xs font-black",
                          course.pct === 100 ? "text-med-green" : course.pct > 50 ? "text-med-blue" : "text-text-3")}>
                          {course.pct}%
                        </span>
                      </div>
                    </div>
                    <div className="h-1.5 bg-white/5 rounded-full overflow-hidden">
                      <motion.div
                        className={cn("h-full rounded-full", course.pct === 100 ? "bg-med-green" : "bg-med-blue")}
                        initial={{ width: 0 }}
                        animate={{ width: `${course.pct}%` }}
                        transition={{ duration: 0.8, delay: i * 0.1 }}
                      />
                    </div>
                  </motion.div>
                ))
              )}
            </CardContent>
          </Card>

          {/* ── Overall progress ── */}
          <div className="grid grid-cols-3 gap-3">
            {[
              { label: "Bajarilgan", value: completedCount, color: "text-med-green", bg: "bg-med-green/10", icon: CheckCircle2 },
              { label: "Jarayonda", value: inProgressCount, color: "text-med-blue",  bg: "bg-med-blue/10",  icon: Clock },
              { label: "Umumiy",    value: totalAssignments, color: "text-text-2",   bg: "bg-white/5",      icon: BarChart3 },
            ].map((s, i) => {
              const Icon = s.icon;
              return (
                <Card key={i} className="bg-white/[0.02] border-white/5">
                  <CardContent className="p-4 flex items-center gap-3">
                    <div className={cn("w-8 h-8 rounded-lg flex items-center justify-center shrink-0", s.bg)}>
                      <Icon className={cn("w-4 h-4", s.color)} />
                    </div>
                    <div>
                      <p className="text-[10px] font-bold text-text-3 uppercase">{s.label}</p>
                      <p className={cn("text-xl font-black", s.color)}>{s.value}</p>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </div>

        {/* ── Right column ── */}
        <div className="space-y-4">

          {/* ── Takrorlash (FSRS) ── */}
          <Card className={cn("border transition-all",
            dueTotal > 0 ? "bg-med-blue/[0.04] border-med-blue/20" : "bg-white/[0.02] border-white/5")}>
            <CardContent className="p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Brain className={cn("w-4 h-4", dueTotal > 0 ? "text-med-blue" : "text-text-3")} />
                  <p className="text-sm font-black text-white">Bugungi takrorlash</p>
                </div>
                {dueTotal > 0 && (
                  <Badge className="bg-med-blue text-black text-xs font-black px-2 py-0.5">{dueTotal}</Badge>
                )}
              </div>

              {dueTotal > 0 ? (
                <>
                  <div className="space-y-2">
                    <div className="flex justify-between text-xs text-text-3">
                      <span>Bugun bajarildi</span>
                      <span className="font-bold text-text-1">{todayReviews} ta</span>
                    </div>
                    <div className="flex justify-between text-xs text-text-3">
                      <span>Muddatli kartalar</span>
                      <span className="font-bold text-med-red">{reviewCounts.due}</span>
                    </div>
                    <div className="flex justify-between text-xs text-text-3">
                      <span>Yangi kartalar</span>
                      <span className="font-bold text-med-blue">{reviewCounts.new}</span>
                    </div>
                  </div>
                  <Button onClick={() => onNavigate('dashboard')}
                    className="w-full h-9 bg-med-blue hover:bg-blue-600 rounded-xl font-bold text-xs flex items-center gap-2">
                    <Brain className="w-3.5 h-3.5" /> Takrorlashni boshlash
                  </Button>
                </>
              ) : (
                <div className="text-center py-2 space-y-1">
                  <CheckCircle2 className="w-8 h-8 text-med-green mx-auto" />
                  <p className="text-xs text-text-3">Bugungi takrorlash tugadi!</p>
                </div>
              )}
            </CardContent>
          </Card>

          {/* ── Zaif mavzular ── */}
          {weakConcepts.length > 0 && (
            <Card className="bg-white/[0.02] border-white/5">
              <CardContent className="p-5 space-y-3">
                <div className="flex items-center gap-2">
                  <Target className="w-4 h-4 text-med-red" />
                  <p className="text-sm font-black text-white">Zaif mavzular</p>
                </div>
                <div className="space-y-2">
                  {weakConcepts.map((w, i) => (
                    <div key={i} className="flex items-center gap-2">
                      <div className="flex-1 min-w-0">
                        <p className="text-xs text-text-2 truncate">{w.concept}</p>
                        <div className="h-1 bg-white/5 rounded-full overflow-hidden mt-1">
                          <div className={cn("h-full rounded-full",
                            w.mastery > 0.6 ? "bg-med-green" : w.mastery > 0.3 ? "bg-med-yellow" : "bg-med-red")}
                            style={{ width: `${Math.round(w.mastery * 100)}%` }} />
                        </div>
                      </div>
                      <span className={cn("text-[10px] font-black shrink-0",
                        w.mastery > 0.6 ? "text-med-green" : w.mastery > 0.3 ? "text-med-yellow" : "text-med-red")}>
                        {Math.round(w.mastery * 100)}%
                      </span>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          {/* ── Tez harakatlar ── */}
          <Card className="bg-white/[0.02] border-white/5">
            <CardContent className="p-5 space-y-2">
              <p className="text-xs font-black text-text-3 uppercase tracking-widest mb-3">Tez harakatlar</p>
              {[
                { label: "Kurslarga o'tish", icon: BookOpen, page: 'courses' as Page, color: "text-med-blue" },
                { label: "Tahlillarni ko'rish", icon: TrendingUp, page: 'analytics' as Page, color: "text-med-green" },
              ].map((item, i) => {
                const Icon = item.icon;
                return (
                  <button key={i} onClick={() => onNavigate(item.page)}
                    className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-white/[0.04] border border-transparent hover:border-white/5 transition-all text-left group">
                    <Icon className={cn("w-4 h-4 shrink-0", item.color)} />
                    <span className="text-xs font-bold text-text-2 group-hover:text-text-1 transition-colors">{item.label}</span>
                    <ChevronRight className="w-3 h-3 text-text-3 ml-auto" />
                  </button>
                );
              })}
            </CardContent>
          </Card>

          {/* ── Mastery top ── */}
          {mastery && mastery.length > 0 && (
            <Card className="bg-white/[0.02] border-white/5">
              <CardContent className="p-5 space-y-3">
                <div className="flex items-center gap-2">
                  <Zap className="w-4 h-4 text-med-yellow" />
                  <p className="text-sm font-black text-white">Eng kuchli mavzular</p>
                </div>
                <div className="space-y-1.5">
                  {mastery.slice(0, 4).map((m, i) => (
                    <div key={i} className="flex items-center gap-2">
                      <span className="text-[10px] font-black text-text-3 w-4">{i + 1}</span>
                      <p className="text-xs text-text-2 flex-1 truncate">{m.concept}</p>
                      <span className="text-[10px] font-black text-med-green">{Math.round(m.mastery * 100)}%</span>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      {/* ── FSRS Daily Queue widget ── */}
      {dueTotal > 0 && (
        <Card className="bg-med-blue/[0.03] border-med-blue/15">
          <CardContent className="p-5 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-med-blue/15 rounded-xl flex items-center justify-center">
                <Brain className="w-5 h-5 text-med-blue" />
              </div>
              <div>
                <p className="text-sm font-black text-white">Spaced Repetition navbati</p>
                <p className="text-xs text-text-3">
                  {reviewCounts.due} muddatli + {reviewCounts.new} yangi karta kutmoqda
                </p>
              </div>
            </div>
            <Button onClick={() => onNavigate('dashboard')}
              className="bg-med-blue hover:bg-blue-600 rounded-xl px-5 h-9 font-bold text-xs shrink-0 flex items-center gap-2">
              Boshlash <ChevronRight className="w-3.5 h-3.5" />
            </Button>
          </CardContent>
        </Card>
      )}

    </div>
  );
}
