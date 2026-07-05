import { useEffect, useState } from 'react';
import { Users, Flame, Trophy, Sparkles, BarChart3 } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { Card, CardContent } from './ui/card';
import { Badge } from './ui/badge';
import { cn } from '../lib/utils';
import { useAuth } from '../hooks/useAuth';
import { getCohortLeaderboard, LeaderboardEntry } from '../lib/supabase-data';

interface CohortViewProps {
  onNavigate: (page: any) => void;
}

type TabType = 'overview' | 'leaderboard';

const initialsOf = (name: string) =>
  name.split(' ').filter(Boolean).slice(0, 2).map(s => s[0]?.toUpperCase()).join('') || '?';

export default function CohortView({ onNavigate }: CohortViewProps) {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<TabType>('overview');
  const [members, setMembers] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user?.id) { setMembers([]); setLoading(false); return; }
    getCohortLeaderboard(user.id)
      .then(m => { setMembers(m); setLoading(false); })
      .catch(() => setLoading(false));
  }, [user?.id]);

  const myRank = members.findIndex(m => m.userId === user?.id) + 1;
  const top3 = members.slice(0, 3);

  const tabs: { id: TabType; label: string; icon: any }[] = [
    { id: 'overview', label: 'Asosiy', icon: Sparkles },
    { id: 'leaderboard', label: 'Reyting', icon: BarChart3 },
  ];

  return (
    <div className="h-full flex flex-col gap-6 overflow-hidden max-w-[1400px] mx-auto w-full py-4 px-2">

      {/* HEADER & TABS */}
      <div className="shrink-0 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-black text-white flex items-center gap-3">
              <span className="w-10 h-10 rounded-2xl bg-med-teal/20 text-med-teal flex items-center justify-center border-2 border-med-teal/20">
                <Users className="w-5 h-5" />
              </span>
              Guruh
            </h1>
            <p className="text-text-3 font-medium mt-2 flex items-center gap-3">
              <span className="text-sm">{members.length} ta kursdosh</span>
              {myRank > 0 && (
                <>
                  <span className="w-1.5 h-1.5 rounded-full bg-border-custom" />
                  <span className="text-sm text-med-teal font-bold">Sizning o'rningiz: {myRank}</span>
                </>
              )}
            </p>
          </div>

          <div className="flex items-center gap-2 bg-bg-card p-1.5 rounded-2xl border border-border-custom self-start">
            {tabs.map(tab => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  "flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold text-sm transition-all duration-300",
                  activeTab === tab.id
                    ? "bg-med-teal text-white shadow-lg shadow-med-teal/20"
                    : "text-text-2 hover:bg-bg-secondary hover:text-white"
                )}
              >
                <tab.icon className={cn("w-4 h-4", activeTab === tab.id ? "text-white" : "text-text-3")} />
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* CONTENT AREA */}
      <div className="flex-1 overflow-y-auto pr-2 pb-10">
        {loading ? (
          <div className="grid grid-cols-1 gap-3">
            {[0, 1, 2, 3].map(i => <div key={i} className="h-20 rounded-2xl skeleton" />)}
          </div>
        ) : members.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-64 gap-3 text-center">
            <Users className="w-12 h-12 text-text-3/30" />
            <div>
              <p className="text-text-1 font-bold">Hali guruhdoshlar yo'q</p>
              <p className="text-text-3 text-sm mt-1">Kursga yozilgan boshqa talabalar shu yerda ko'rinadi.</p>
            </div>
          </div>
        ) : (
          <AnimatePresence mode="wait">
            {activeTab === 'overview' && (
              <motion.div
                key="overview"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="space-y-4"
              >
                <h2 className="text-xl font-black text-white">Top 3</h2>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {top3.map((m, i) => (
                    <Card key={m.userId} className={cn("border-2 overflow-hidden",
                      i === 0 ? "bg-med-yellow/5 border-med-yellow/30" :
                      i === 1 ? "bg-slate-300/5 border-slate-300/30" :
                      "bg-amber-700/5 border-amber-700/30"
                    )}>
                      <CardContent className="p-4 flex items-center gap-4">
                        <div className="flex-1 min-w-0">
                          <div className="text-xs font-black text-text-3 uppercase tracking-widest flex items-center gap-2 mb-1">
                            <Trophy className={cn("w-3.5 h-3.5",
                              i === 0 ? "text-med-yellow" : i === 1 ? "text-slate-400" : "text-amber-600")} />
                            {i + 1}-O'RIN
                          </div>
                          <p className="font-black text-white truncate text-base">
                            {m.fullName}{m.userId === user?.id ? ' (Siz)' : ''}
                          </p>
                          <p className="text-sm font-bold text-text-3 mt-1">{m.totalXp.toLocaleString()} XP</p>
                        </div>
                        <div className="w-11 h-11 rounded-2xl bg-bg-secondary flex items-center justify-center font-black text-text-2 shadow-inner border border-white/5 shrink-0">
                          {initialsOf(m.fullName)}
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </motion.div>
            )}

            {activeTab === 'leaderboard' && (
              <motion.div
                key="leaderboard"
                initial={{ opacity: 0, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0 }}
                className="max-w-3xl mx-auto space-y-3"
              >
                {members.map((m, i) => {
                  const isSelf = m.userId === user?.id;
                  const rank = i + 1;
                  return (
                    <Card key={m.userId} className={cn(
                      "border-2 transition-all duration-200 group overflow-hidden",
                      isSelf ? "bg-med-teal/[0.08] border-med-teal/30 shadow-lg shadow-med-teal/5" : "bg-bg-card border-transparent hover:border-white/5"
                    )}>
                      <CardContent className="p-4 flex items-center gap-4 sm:gap-6">
                        <div className={cn("w-8 text-center font-black text-base italic shrink-0",
                          rank <= 3 ? "text-med-yellow" : "text-text-3")}>
                          {rank < 10 ? `0${rank}` : rank}
                        </div>

                        <div className="relative shrink-0">
                          <div className={cn(
                            "w-12 h-12 rounded-2xl flex items-center justify-center font-black text-base transition-transform group-hover:scale-105",
                            isSelf ? "bg-med-teal text-white" : "bg-bg-secondary text-text-2"
                          )}>
                            {initialsOf(m.fullName)}
                          </div>
                          {rank <= 3 && (
                            <div className="absolute -top-2 -left-2 w-6 h-6 bg-med-yellow rounded-full flex items-center justify-center shadow-lg border-2 border-bg-card">
                              <Trophy className="w-3 h-3 text-black" />
                            </div>
                          )}
                        </div>

                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-0.5">
                            <h3 className="font-black text-white truncate text-base">{m.fullName}</h3>
                            {isSelf && (
                              <Badge className="bg-med-teal text-black font-black text-[9px] h-4 px-1.5 leading-none">SIZ</Badge>
                            )}
                          </div>
                          <p className="text-xs text-text-3 font-medium uppercase tracking-wide">Daraja {m.level}</p>
                        </div>

                        <div className="flex items-center gap-6 sm:gap-10 shrink-0 px-1 sm:px-4">
                          <div className="text-right">
                            <p className="text-lg font-black text-white leading-none tracking-tight">
                              {m.totalXp.toLocaleString()}
                            </p>
                            <p className="text-[10px] font-bold text-text-3 uppercase mt-1 tracking-widest">XP</p>
                          </div>
                          <div className="flex items-center gap-2 min-w-[50px] justify-end">
                            <Flame className={cn("w-5 h-5", m.streak > 0 ? "text-orange-500" : "text-text-3/30")} />
                            <span className="font-black text-lg text-white">{m.streak || '—'}</span>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </motion.div>
            )}
          </AnimatePresence>
        )}
      </div>
    </div>
  );
}
