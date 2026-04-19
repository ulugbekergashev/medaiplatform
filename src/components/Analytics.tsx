import { useLiveQuery } from 'dexie-react-hooks';
import { motion } from 'motion/react';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Progress } from './ui/progress';
import { Badge } from './ui/badge';
import {
  BarChart3, TrendingUp, Target, Brain, Clock,
  Flame, Trophy, CheckCircle2, BookOpen, Zap,
} from 'lucide-react';
import { cn } from '../lib/utils';
import { db } from '../lib/db';

export default function Analytics() {
  // ── Real data from IndexedDB ──────────────────────────────────────────────

  const userStats = useLiveQuery(() => db.user_stats.get('me'));

  // Total completed assignments
  const completedAssignments = useLiveQuery(async () => {
    return db.student_progress.where('status').equals('completed').count();
  });

  // Quiz scores — average score from completed quiz assignments
  const quizStats = useLiveQuery(async () => {
    const completed = await db.student_progress
      .where('status').equals('completed')
      .filter(p => p.quiz_score !== undefined && p.quiz_score !== null)
      .toArray();
    if (completed.length === 0) return { avg: 0, count: 0 };
    const total = completed.reduce((sum, p) => sum + (p.quiz_score ?? 0), 0);
    return { avg: Math.round(total / completed.length), count: completed.length };
  });

  // Course progress breakdown
  const courseProgress = useLiveQuery(async () => {
    const courses = await db.courses.where('is_active').equals(1).toArray();
    return Promise.all(courses.map(async c => {
      const assignments = await db.assignments.where('course_id').equals(c.id!).toArray();
      const total = assignments.length;
      let completed = 0;
      for (const a of assignments) {
        const p = await db.student_progress.where('assignment_id').equals(a.id!).first();
        if (p?.status === 'completed') completed++;
      }
      return {
        name: c.title,
        subject: c.subject,
        score: total > 0 ? Math.round((completed / total) * 100) : 0,
        completed,
        total,
      };
    }));
  });

  // Last 7 days: reviews per day
  const weeklyActivity = useLiveQuery(async () => {
    const days: { label: string; count: number }[] = [];
    const DAY_LABELS = ['Yak', 'Dush', 'Sesh', 'Chor', 'Pay', 'Jum', 'Shan'];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      d.setHours(0, 0, 0, 0);
      const end = new Date(d);
      end.setDate(end.getDate() + 1);
      const count = await db.student_progress
        .filter(p => p.status === 'completed' && !!p.completed_at && p.completed_at >= d.getTime() && p.completed_at < end.getTime())
        .count();
      days.push({ label: DAY_LABELS[d.getDay()], count });
    }
    return days;
  });

  // Mastery: concept breakdown
  const masteryData = useLiveQuery(async () => {
    const all = await db.mastery.orderBy('mastery').reverse().toArray();
    return {
      strong: all.filter(m => m.mastery >= 0.7),
      weak:   all.filter(m => m.mastery < 0.5),
      all:    all.slice(0, 8),
    };
  });

  // Recent activity (last 5 completed)
  const recentActivity = useLiveQuery(async () => {
    const recents = await db.student_progress
      .where('status').equals('completed')
      .filter(p => !!p.completed_at)
      .toArray();
    recents.sort((a, b) => (b.completed_at ?? 0) - (a.completed_at ?? 0));
    const top = recents.slice(0, 5);
    return Promise.all(top.map(async p => {
      const assignment = await db.assignments.get(p.assignment_id);
      return { progress: p, assignment };
    }));
  });

  // ── Helpers ───────────────────────────────────────────────────────────────

  const maxWeekly = Math.max(...(weeklyActivity?.map(d => d.count) ?? [1]), 1);

  const SUBJECT_COLORS: Record<string, string> = {
    Anatomiya:    'text-med-blue',
    Fiziologiya:  'text-med-green',
    Biokimyo:     'text-med-yellow',
    Patologiya:   'text-med-red',
    Farmakologiya:'text-med-purple',
    Terapiya:     'text-cyan-400',
    Jarrohlik:    'text-orange-400',
  };

  const TYPE_LABELS: Record<string, string> = {
    flashcards: '🃏 Flashcards',
    quiz:       '📝 Test',
    mindmap:    '🗺️ Xarita',
    podcast:    '🎧 Podcast',
    patient:    '🏥 Bemor',
    presentation: '📊 Taqdimot',
  };

  const timeAgo = (ts?: number) => {
    if (!ts) return '';
    const diff = Date.now() - ts;
    const m = Math.floor(diff / 60000);
    const h = Math.floor(diff / 3600000);
    const d = Math.floor(diff / 86400000);
    if (d > 0) return `${d} kun oldin`;
    if (h > 0) return `${h} soat oldin`;
    return `${m} daqiqa oldin`;
  };

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="space-y-8 max-w-7xl mx-auto">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold">Tahlillar</h1>
        <p className="text-sm text-text-3 mt-1">Haqiqiy o'quv ma'lumotlaringiz</p>
      </div>

      {/* Stats grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          {
            label: 'Streak',
            value: `${userStats?.streak ?? 0} kun`,
            icon: Flame,
            color: 'text-orange-400',
            bg: 'bg-orange-400/10',
          },
          {
            label: 'Umumiy XP',
            value: `${userStats?.total_xp ?? 0}`,
            icon: Trophy,
            color: 'text-med-yellow',
            bg: 'bg-med-yellow/10',
          },
          {
            label: "O'rtacha ball",
            value: `${quizStats?.avg ?? 0}%`,
            icon: Target,
            color: 'text-med-blue',
            bg: 'bg-med-blue/10',
          },
          {
            label: 'Bajarildi',
            value: `${completedAssignments ?? 0}`,
            icon: CheckCircle2,
            color: 'text-med-green',
            bg: 'bg-med-green/10',
          },
        ].map((s, i) => (
          <motion.div key={i} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.08 }}>
            <Card className="bg-bg-card border-border-custom">
              <CardContent className="p-5 flex items-center gap-4">
                <div className={cn("w-11 h-11 rounded-2xl flex items-center justify-center shrink-0", s.bg, s.color)}>
                  <s.icon className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-[10px] font-bold text-text-3 uppercase tracking-widest">{s.label}</p>
                  <p className="text-2xl font-bold text-text-1">{s.value}</p>
                </div>
              </CardContent>
            </Card>
          </motion.div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Weekly activity bar chart */}
        <Card className="lg:col-span-2 bg-bg-card border-border-custom">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-base font-bold">Haftalik faollik</CardTitle>
            <BarChart3 className="w-4 h-4 text-text-3" />
          </CardHeader>
          <CardContent>
            {!weeklyActivity ? (
              <div className="h-40 flex items-center justify-center">
                <div className="w-6 h-6 border-2 border-med-blue border-t-transparent rounded-full animate-spin" />
              </div>
            ) : weeklyActivity.every(d => d.count === 0) ? (
              <div className="h-40 flex flex-col items-center justify-center gap-2 text-text-3">
                <Zap className="w-8 h-8 opacity-30" />
                <p className="text-sm">Hali faollik yo'q</p>
              </div>
            ) : (
              <div className="h-48 flex items-end justify-between gap-2 px-2 pt-4">
                {weeklyActivity.map((d, i) => {
                  const pct = maxWeekly > 0 ? (d.count / maxWeekly) * 100 : 0;
                  return (
                    <div key={i} className="flex-1 flex flex-col items-center gap-2 group">
                      <span className="text-[10px] font-bold text-text-3 opacity-0 group-hover:opacity-100 transition-opacity">
                        {d.count}
                      </span>
                      <div className="w-full relative" style={{ height: '140px' }}>
                        <motion.div
                          initial={{ height: 0 }}
                          animate={{ height: `${Math.max(pct, d.count > 0 ? 8 : 0)}%` }}
                          transition={{ duration: 0.7, delay: i * 0.07 }}
                          className={cn(
                            "absolute bottom-0 w-full rounded-t-lg",
                            i === weeklyActivity.length - 1 ? "bg-med-blue" : "bg-med-blue/25 group-hover:bg-med-blue/50"
                          )}
                        />
                      </div>
                      <span className="text-[10px] font-bold text-text-3 uppercase">{d.label}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Course progress breakdown */}
        <Card className="bg-bg-card border-border-custom">
          <CardHeader className="pb-2">
            <CardTitle className="text-base font-bold flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-text-3" />
              Kurslar bo'yicha
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            {!courseProgress ? (
              <div className="flex items-center justify-center h-32">
                <div className="w-6 h-6 border-2 border-med-blue border-t-transparent rounded-full animate-spin" />
              </div>
            ) : courseProgress.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-32 gap-2 text-text-3">
                <BookOpen className="w-8 h-8 opacity-30" />
                <p className="text-sm">Kurs yo'q</p>
              </div>
            ) : (
              courseProgress.map((c, i) => (
                <div key={i} className="space-y-1.5">
                  <div className="flex items-center justify-between text-sm">
                    <div className="min-w-0 flex-1">
                      <p className="font-bold text-text-1 truncate text-xs">{c.name}</p>
                      <p className={cn("text-[10px] font-bold", SUBJECT_COLORS[c.subject] ?? 'text-text-3')}>
                        {c.subject}
                      </p>
                    </div>
                    <span className="font-bold text-text-1 ml-2 shrink-0">{c.score}%</span>
                  </div>
                  <Progress value={c.score} className="h-1.5 bg-bg-secondary" />
                  <p className="text-[10px] text-text-3">{c.completed}/{c.total} topshiriq</p>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Mastery breakdown */}
        <Card className="bg-bg-card border-border-custom">
          <CardHeader className="pb-2">
            <CardTitle className="text-base font-bold flex items-center gap-2">
              <Brain className="w-4 h-4 text-text-3" />
              Kontsept o'zlashtirish
            </CardTitle>
          </CardHeader>
          <CardContent>
            {!masteryData ? (
              <div className="flex items-center justify-center h-32">
                <div className="w-6 h-6 border-2 border-med-blue border-t-transparent rounded-full animate-spin" />
              </div>
            ) : masteryData.all.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-32 gap-2 text-text-3">
                <Brain className="w-8 h-8 opacity-30" />
                <p className="text-sm">Hali kontsept o'rganilmagan</p>
              </div>
            ) : (
              <div className="space-y-3">
                {masteryData.all.map((m, i) => {
                  const pct = Math.round(m.mastery * 100);
                  return (
                    <div key={i} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-text-2 font-medium truncate max-w-[60%]">{m.concept}</span>
                        <span className={cn(
                          "font-bold",
                          pct >= 70 ? "text-med-green" : pct >= 40 ? "text-med-yellow" : "text-med-red"
                        )}>
                          {pct}%
                        </span>
                      </div>
                      <div className="h-1.5 bg-bg-secondary rounded-full overflow-hidden">
                        <motion.div
                          initial={{ width: 0 }}
                          animate={{ width: `${pct}%` }}
                          transition={{ duration: 0.6, delay: i * 0.05 }}
                          className={cn(
                            "h-full rounded-full",
                            pct >= 70 ? "bg-med-green" : pct >= 40 ? "bg-med-yellow" : "bg-med-red"
                          )}
                        />
                      </div>
                    </div>
                  );
                })}
                <div className="flex items-center gap-4 pt-2 text-[10px] font-bold text-text-3 border-t border-border-custom">
                  <span className="text-med-green">{masteryData.strong.length} kuchli</span>
                  <span className="text-med-red">{masteryData.weak.length} zaif</span>
                  <span>{masteryData.all.length} jami</span>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Recent activity */}
        <Card className="bg-bg-card border-border-custom">
          <CardHeader className="pb-2">
            <CardTitle className="text-base font-bold flex items-center gap-2">
              <Clock className="w-4 h-4 text-text-3" />
              So'nggi faollik
            </CardTitle>
          </CardHeader>
          <CardContent>
            {!recentActivity ? (
              <div className="flex items-center justify-center h-32">
                <div className="w-6 h-6 border-2 border-med-blue border-t-transparent rounded-full animate-spin" />
              </div>
            ) : recentActivity.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-32 gap-2 text-text-3">
                <TrendingUp className="w-8 h-8 opacity-30" />
                <p className="text-sm">Hali faollik yo'q</p>
              </div>
            ) : (
              <div className="space-y-3">
                {recentActivity.map(({ progress: p, assignment: a }, i) => (
                  <div key={i} className="flex items-center gap-3 p-3 rounded-xl bg-bg-secondary/40 border border-border-custom">
                    <span className="text-lg shrink-0">
                      {a ? (TYPE_LABELS[a.type]?.split(' ')[0] ?? '📚') : '📚'}
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-bold text-text-1 truncate">
                        {a ? a.title : 'Topshiriq'}
                      </p>
                      <p className="text-[10px] text-text-3 mt-0.5 flex items-center gap-2">
                        {a && (
                          <span className={cn("font-bold", SUBJECT_COLORS[a.type] ?? 'text-text-3')}>
                            {a.type}
                          </span>
                        )}
                        <span>{timeAgo(p.completed_at)}</span>
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      {p.quiz_score !== undefined && p.quiz_score !== null ? (
                        <Badge className={cn(
                          "text-[10px] font-bold",
                          p.quiz_score >= 70 ? "bg-med-green/10 text-med-green border-med-green/20"
                            : "bg-med-red/10 text-med-red border-med-red/20"
                        )}>
                          {p.quiz_score}%
                        </Badge>
                      ) : (
                        <CheckCircle2 className="w-4 h-4 text-med-green" />
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
