import { useLiveQuery } from 'dexie-react-hooks';
import {
  Flame, Trophy, Brain, ChevronRight,
  CheckCircle2, Sparkles, Megaphone, PartyPopper, ArrowRight,
} from 'lucide-react';
import { Card, CardContent } from './ui/card';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import { Page } from '../App';
import { cn } from '../lib/utils';
import { motion } from 'motion/react';
import { db, getDailyReviewCount } from '../lib/db';
import { useEffect, useState } from 'react';
import { useAuth } from '../hooks/useAuth';
import {
  getTodayPlan, getStudentAnnouncements, getCohortLeaderboard,
  TodayPlan, SupaAnnouncement, LeaderboardEntry,
} from '../lib/supabase-data';
import { deadlineInfo } from '../lib/deadline';

interface DashboardProps {
  onNavigate: (page: string, topic?: string, courseId?: string, lessonId?: string) => void;
}

const EMPTY_PLAN: TodayPlan = { deadlines: [], continueLessons: [] };

const UZBEK_MONTHS = [
  'yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun',
  'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr',
];
const UZBEK_WEEKDAYS = ['yakshanba', 'dushanba', 'seshanba', 'chorshanba', 'payshanba', 'juma', 'shanba'];

function todayLabel(): string {
  const d = new Date();
  return `${UZBEK_WEEKDAYS[d.getDay()]}, ${d.getDate()}-${UZBEK_MONTHS[d.getMonth()]}`;
}

export default function Dashboard({ onNavigate }: DashboardProps) {
  const { user } = useAuth();
  const stats = useLiveQuery(() => db.user_stats.get('me'));

  const [plan, setPlan] = useState<TodayPlan>(EMPTY_PLAN);
  const [announcements, setAnnouncements] = useState<SupaAnnouncement[]>([]);
  const [leaders, setLeaders] = useState<LeaderboardEntry[]>([]);
  const [reviewCounts, setReviewCounts] = useState({ due: 0, new: 0 });
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    getDailyReviewCount().then(setReviewCounts).catch(() => {});
  }, []);

  useEffect(() => {
    if (!user?.id) { setPlan(EMPTY_PLAN); setAnnouncements([]); setLeaders([]); setLoaded(true); return; }
    Promise.all([
      getTodayPlan(user.id).catch(() => EMPTY_PLAN),
      getStudentAnnouncements(user.id, 3).catch(() => []),
      getCohortLeaderboard(user.id, 5).catch(() => []),
    ]).then(([p, a, l]) => {
      setPlan(p);
      setAnnouncements(a);
      setLeaders(l);
      setLoaded(true);
    });
  }, [user?.id]);

  const dueTotal = reviewCounts.due + reviewCounts.new;
  const xp       = stats?.total_xp ?? 0;
  const level    = stats?.level ?? 1;
  const streak   = stats?.streak ?? 0;
  const xpInLevel = xp % 1000;

  const firstName = (user?.full_name || '').split(' ')[0] || 'Talaba';
  const hasAnyTask = dueTotal > 0 || plan.deadlines.length > 0 || plan.continueLessons.length > 0;

  return (
    <div className="space-y-6 max-w-[1400px] mx-auto py-4 pb-20">

      {/* ── Header ── */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white flex items-center gap-2">
            Bugun <Sparkles className="w-5 h-5 text-med-yellow" />
          </h1>
          <p className="text-xs text-text-3 mt-1">Xayrli kun, {firstName}! · {todayLabel()}</p>
        </div>
        <Badge variant="outline" className="bg-white/5 border-white/10 text-text-3 text-xs font-bold px-3 py-1.5 shrink-0">
          Daraja {level}
        </Badge>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

        {/* ── Chap: Bugungi reja ── */}
        <div className="lg:col-span-2 space-y-3">
          <p className="text-xs font-black text-text-3 uppercase tracking-widest px-1">Bugungi reja</p>

          {!loaded ? (
            <div className="space-y-3">
              {[0, 1, 2].map(i => <div key={i} className="h-20 rounded-2xl skeleton" />)}
            </div>
          ) : !hasAnyTask ? (
            <Card className="bg-white/[0.02] border-white/5">
              <CardContent className="p-8 flex flex-col items-center text-center gap-3">
                <PartyPopper className="w-10 h-10 text-med-yellow" />
                <div>
                  <p className="font-bold text-text-1">Bugungi reja bo'sh 🎉</p>
                  <p className="text-xs text-text-3 mt-1">Kurslarim sahifasidan yangi dars tanlang</p>
                </div>
                <Button onClick={() => onNavigate('courses')}
                  className="bg-med-blue hover:bg-blue-600 rounded-xl px-6 h-9 font-bold text-xs">
                  Kurslarga o'tish
                </Button>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-2.5">
              {/* SRS vazifasi */}
              {dueTotal > 0 && (
                <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
                  <Card className="bg-med-blue/[0.04] border-med-blue/20 hover:border-med-blue/40 transition-all cursor-pointer"
                    onClick={() => onNavigate('review')}>
                    <CardContent className="p-4 flex items-center gap-3">
                      <div className="w-10 h-10 bg-med-blue/15 rounded-xl flex items-center justify-center shrink-0">
                        <Brain className="w-5 h-5 text-med-blue" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-bold text-text-1">Takrorlash</p>
                        <p className="text-xs text-text-3 mt-0.5">
                          {reviewCounts.due} muddatli + {reviewCounts.new} yangi karta
                        </p>
                      </div>
                      <Button size="sm" className="bg-med-teal hover:bg-teal-600 h-8 text-xs font-bold rounded-xl shrink-0">
                        Boshlash
                      </Button>
                    </CardContent>
                  </Card>
                </motion.div>
              )}

              {/* Muddatli darslar */}
              {plan.deadlines.map((t, i) => {
                const info = deadlineInfo(t.dueAt!);
                return (
                  <motion.div key={t.lessonId} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.05 }}>
                    <Card className={cn('transition-all cursor-pointer hover:border-med-red/50',
                      info.overdue ? 'bg-med-red/[0.06] border-med-red/30' : 'bg-med-red/[0.03] border-med-red/15')}
                      onClick={() => onNavigate('lesson', undefined, t.courseId, t.lessonId)}>
                      <CardContent className="p-4 flex items-center gap-3">
                        <div className="w-10 h-10 bg-med-red/10 rounded-xl flex items-center justify-center shrink-0">
                          <Flame className="w-5 h-5 text-med-red" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <Badge variant="outline" className="text-[9px] border-white/10 text-text-3 shrink-0">
                              {t.courseTitle}
                            </Badge>
                            <span className="text-[10px] font-black text-med-red">{info.label}</span>
                          </div>
                          <p className="text-sm font-bold text-text-1 truncate mt-0.5">{t.lessonTitle}</p>
                        </div>
                        {t.total > 0 && (
                          <span className="text-xs font-black text-text-3 shrink-0">{t.completed}/{t.total}</span>
                        )}
                        <ChevronRight className="w-4 h-4 text-text-3 shrink-0" />
                      </CardContent>
                    </Card>
                  </motion.div>
                );
              })}

              {/* Davom ettirish */}
              {plan.continueLessons.map((t, i) => (
                <motion.div key={t.lessonId} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: (plan.deadlines.length + i) * 0.05 }}>
                  <Card className="bg-white/[0.02] border-white/5 hover:border-med-blue/30 transition-all cursor-pointer"
                    onClick={() => onNavigate('lesson', undefined, t.courseId, t.lessonId)}>
                    <CardContent className="p-4 flex items-center gap-3">
                      <div className="w-10 h-10 bg-med-blue/10 rounded-xl flex items-center justify-center shrink-0">
                        <ArrowRight className="w-5 h-5 text-med-blue" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <Badge variant="outline" className="text-[9px] border-white/10 text-text-3 shrink-0">
                            {t.courseTitle}
                          </Badge>
                          <span className="text-[10px] font-black text-med-blue">Davom ettirish</span>
                        </div>
                        <p className="text-sm font-bold text-text-1 truncate mt-0.5">{t.lessonTitle}</p>
                      </div>
                      <span className="text-xs font-black text-text-3 shrink-0">{t.completed}/{t.total}</span>
                      <ChevronRight className="w-4 h-4 text-text-3 shrink-0" />
                    </CardContent>
                  </Card>
                </motion.div>
              ))}
            </div>
          )}
        </div>

        {/* ── O'ng ustun ── */}
        <div className="space-y-4">

          {/* Streak/XP */}
          <Card className="bg-white/[0.02] border-white/5">
            <CardContent className="p-5 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-orange-400/10 flex items-center justify-center shrink-0">
                    <Flame className="w-4.5 h-4.5 text-orange-400" />
                  </div>
                  <div>
                    <p className="text-lg font-black text-white leading-none">{streak}</p>
                    <p className="text-[10px] text-text-3 font-bold">kun streak</p>
                  </div>
                </div>
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-med-yellow/10 flex items-center justify-center shrink-0">
                    <Trophy className="w-4.5 h-4.5 text-med-yellow" />
                  </div>
                  <div>
                    <p className="text-lg font-black text-white leading-none">{xp.toLocaleString()}</p>
                    <p className="text-[10px] text-text-3 font-bold">jami XP</p>
                  </div>
                </div>
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[10px] text-text-3 font-bold">
                  <span>Daraja {level} → {level + 1}</span>
                  <span>{xpInLevel}/1000</span>
                </div>
                <div className="h-1.5 bg-white/5 rounded-full overflow-hidden">
                  <motion.div className="h-full bg-gradient-to-r from-med-yellow to-med-blue rounded-full"
                    initial={{ width: 0 }} animate={{ width: `${(xpInLevel / 1000) * 100}%` }}
                    transition={{ duration: 1, ease: 'easeOut' }} />
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Mini reyting */}
          <Card className="bg-white/[0.02] border-white/5">
            <CardContent className="p-5 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Trophy className="w-4 h-4 text-med-yellow" />
                  <p className="text-sm font-black text-white">Reyting</p>
                </div>
              </div>
              {leaders.length === 0 ? (
                <p className="text-xs text-text-3 py-2">Hali reyting ma'lumoti yo'q</p>
              ) : (
                <div className="space-y-1.5">
                  {leaders.map((l, i) => (
                    <div key={l.userId} className={cn('flex items-center gap-2 px-2 py-1.5 rounded-lg',
                      l.userId === user?.id && 'bg-med-teal/10')}>
                      <span className="text-[10px] font-black text-text-3 w-4">{i + 1}</span>
                      <p className={cn('text-xs flex-1 truncate', l.userId === user?.id ? 'font-bold text-med-teal' : 'text-text-2')}>
                        {l.fullName}
                      </p>
                      <span className="text-[10px] font-black text-med-yellow">{l.totalXp.toLocaleString()}</span>
                    </div>
                  ))}
                </div>
              )}
              <button onClick={() => onNavigate('cohort')}
                className="w-full text-xs text-text-3 hover:text-text-1 font-bold flex items-center justify-center gap-1 pt-1">
                To'liq reyting <ChevronRight className="w-3 h-3" />
              </button>
            </CardContent>
          </Card>

          {/* E'lonlar */}
          <Card className="bg-white/[0.02] border-white/5">
            <CardContent className="p-5 space-y-3">
              <div className="flex items-center gap-2">
                <Megaphone className="w-4 h-4 text-med-purple" />
                <p className="text-sm font-black text-white">E'lonlar</p>
              </div>
              {announcements.length === 0 ? (
                <p className="text-xs text-text-3 py-2">Hozircha e'lon yo'q</p>
              ) : (
                <div className="space-y-3">
                  {announcements.map(a => (
                    <div key={a.id} className="space-y-1">
                      <div className="flex items-center gap-1.5">
                        <Badge variant="outline" className="text-[9px] border-white/10 text-text-3">
                          {a.courseTitle}
                        </Badge>
                      </div>
                      {a.title && <p className="text-xs font-bold text-text-1">{a.title}</p>}
                      <p className="text-[11px] text-text-3 line-clamp-3 leading-relaxed">{a.body}</p>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* ── SRS tayyor holati ── */}
      {loaded && dueTotal === 0 && (
        <Card className="bg-med-green/[0.03] border-med-green/15">
          <CardContent className="p-5 flex items-center gap-3">
            <CheckCircle2 className="w-8 h-8 text-med-green shrink-0" />
            <p className="text-sm text-text-2">Bugungi takrorlash tugadi — barcha kartalar yangilanguncha dam oling!</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
