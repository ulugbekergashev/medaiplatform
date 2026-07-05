import { useEffect, useState } from 'react';
import { Users, TrendingUp, Target, AlertTriangle, Clock, BarChart3 } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Badge } from './ui/badge';
import { cn } from '../lib/utils';
import { useAuth } from '../hooks/useAuth';
import {
  getTeacherCourseStats, getTeacherCourseDetail,
  TeacherCourseStats, TeacherStudentRow, TeacherLessonStat,
} from '../lib/supabase-data';

const timeAgo = (ts: number | null) => {
  if (!ts) return 'Hali faol emas';
  const diff = Date.now() - ts;
  const d = Math.floor(diff / 86400000);
  const h = Math.floor(diff / 3600000);
  if (d > 0) return `${d} kun oldin`;
  if (h > 0) return `${h} soat oldin`;
  return 'Hozirgina';
};

const RISK_MS = 14 * 86400000;

function riskReason(s: TeacherStudentRow): string | null {
  if (s.avgQuizScore > 0 && s.avgQuizScore < 55) return "Test o'rtacha 55% dan past";
  const lastAny = s.lastActivity ?? s.lastSeen;
  if (lastAny === null || Date.now() - lastAny > RISK_MS) return '14 kundan beri faol emas';
  return null;
}

export default function TeacherAnalytics() {
  const { user } = useAuth();
  const [courses, setCourses] = useState<TeacherCourseStats[] | null>(null);
  const [activeCourseId, setActiveCourseId] = useState<string | null>(null);
  const [detail, setDetail] = useState<{ students: TeacherStudentRow[]; lessons: TeacherLessonStat[] } | null>(null);
  const [riskOnly, setRiskOnly] = useState(false);

  useEffect(() => {
    if (!user?.id) return;
    getTeacherCourseStats(user.id).then(cs => {
      setCourses(cs);
      if (cs.length > 0) setActiveCourseId(cs[0].id);
    });
  }, [user?.id]);

  useEffect(() => {
    if (!activeCourseId) { setDetail(null); return; }
    getTeacherCourseDetail(activeCourseId).then(setDetail);
  }, [activeCourseId]);

  const activeCourse = courses?.find(c => c.id === activeCourseId) ?? null;
  const hardestLessons = (detail?.lessons ?? [])
    .filter(l => l.totalPossible > 0)
    .sort((a, b) => a.avgQuizScore - b.avgQuizScore)
    .slice(0, 4);

  const riskCount = (detail?.students ?? []).filter(s => riskReason(s) !== null).length;
  const visibleStudents = (detail?.students ?? [])
    .filter(s => !riskOnly || riskReason(s) !== null)
    .sort((a, b) => b.pct - a.pct);

  if (courses === null) {
    return (
      <div className="space-y-6 max-w-7xl mx-auto">
        <div className="h-8 w-56 skeleton" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[0, 1, 2].map(i => <div key={i} className="h-24 rounded-2xl skeleton" />)}
        </div>
      </div>
    );
  }

  if (courses.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-3 text-center">
        <BarChart3 className="w-12 h-12 text-text-3/30" />
        <div>
          <p className="text-text-1 font-bold">Hali kurs yo'q</p>
          <p className="text-text-3 text-sm mt-1">Kurs yaratib material yuklaganingizdan so'ng, talabalar statistikasi shu yerda ko'rinadi.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <h1 className="text-2xl font-bold">Talabalar tahlili</h1>
        <div className="flex gap-2 flex-wrap">
          {courses.map(c => (
            <button
              key={c.id}
              onClick={() => setActiveCourseId(c.id)}
              className={cn(
                'px-3 py-1.5 rounded-xl text-xs font-bold border transition-all',
                c.id === activeCourseId
                  ? 'bg-med-teal/10 border-med-teal/30 text-med-teal'
                  : 'border-border-custom text-text-3 hover:text-text-1 hover:border-white/20'
              )}
            >
              {c.title}
            </button>
          ))}
        </div>
      </div>

      {activeCourse && (
        <>
          {/* Top stat cards */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {[
              { label: 'Talabalar', value: activeCourse.studentCount, icon: Users, color: 'text-med-teal', bg: 'bg-med-teal/10' },
              { label: "O'rtacha progress", value: `${activeCourse.avgProgressPct}%`, icon: TrendingUp, color: 'text-med-blue', bg: 'bg-med-blue/10' },
              { label: "O'rtacha test bali", value: `${activeCourse.avgQuizScore}%`, icon: Target, color: 'text-med-green', bg: 'bg-med-green/10' },
              { label: 'Topshiriqlar', value: activeCourse.assignmentCount, icon: BarChart3, color: 'text-med-purple', bg: 'bg-med-purple/10' },
            ].map((s, i) => (
              <Card key={i} className="bg-bg-card border-border-custom">
                <CardContent className="p-5 flex items-center gap-4">
                  <div className={cn('w-11 h-11 rounded-2xl flex items-center justify-center shrink-0', s.bg, s.color)}>
                    <s.icon className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-[10px] font-bold text-text-3 uppercase tracking-widest">{s.label}</p>
                    <p className="text-2xl font-bold text-text-1">{s.value}</p>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Student roster */}
            <Card className="lg:col-span-2 bg-bg-card border-border-custom">
              <CardHeader className="pb-2 flex flex-row items-center justify-between flex-wrap gap-2">
                <CardTitle className="text-base font-bold flex items-center gap-2">
                  <Users className="w-4 h-4 text-text-3" /> Talabalar ro'yxati
                </CardTitle>
                {riskCount > 0 && (
                  <div className="flex items-center gap-2">
                    <Badge className="bg-med-red/10 text-med-red border-med-red/20 text-xs">
                      ⚠ Xavf guruhi: {riskCount} ta
                    </Badge>
                    <button
                      onClick={() => setRiskOnly(v => !v)}
                      className={cn('px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all',
                        riskOnly
                          ? 'bg-med-red/10 border-med-red/30 text-med-red'
                          : 'border-border-custom text-text-3 hover:text-text-1')}
                    >
                      Faqat xavf guruhi
                    </button>
                  </div>
                )}
              </CardHeader>
              <CardContent>
                {!detail || detail.students.length === 0 ? (
                  <div className="flex flex-col items-center justify-center h-32 gap-2 text-text-3">
                    <Users className="w-8 h-8 opacity-30" />
                    <p className="text-sm">Hali talaba yozilmagan</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm text-left">
                      <thead>
                        <tr className="text-text-3 uppercase text-[10px] tracking-widest border-b border-border-custom">
                          <th className="pb-3 font-bold">Talaba</th>
                          <th className="pb-3 font-bold text-center">Progress</th>
                          <th className="pb-3 font-bold text-center">Test o'rtacha</th>
                          <th className="pb-3 font-bold text-right">Oxirgi faollik</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border-custom">
                        {visibleStudents.map(s => {
                          const reason = riskReason(s);
                          return (
                            <tr key={s.studentId} className="hover:bg-bg-secondary/50 transition-colors">
                              <td className="py-3 font-bold text-text-1">
                                <span className="flex items-center gap-1.5">
                                  {reason && (
                                    <span title={reason}>
                                      <AlertTriangle className="w-3.5 h-3.5 text-med-red shrink-0" />
                                    </span>
                                  )}
                                  {s.fullName}
                                </span>
                              </td>
                              <td className="py-3 text-center">
                                <span className={cn('font-bold',
                                  s.pct >= 70 ? 'text-med-green' : s.pct >= 40 ? 'text-med-yellow' : 'text-med-red')}>
                                  {s.pct}%
                                </span>
                                <span className="text-text-3 text-xs ml-1">({s.completed}/{s.total})</span>
                              </td>
                              <td className="py-3 text-center">
                                {s.avgQuizScore > 0 ? (
                                  <span className={cn('font-bold', s.avgQuizScore >= 70 ? 'text-med-green' : 'text-med-yellow')}>
                                    {s.avgQuizScore}%
                                  </span>
                                ) : <span className="text-text-3">—</span>}
                              </td>
                              <td className="py-3 text-right text-text-3 text-xs">
                                <Clock className="w-3 h-3 inline mr-1" />{timeAgo(s.lastActivity ?? s.lastSeen)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Hardest lessons */}
            <Card className="bg-bg-card border-border-custom">
              <CardHeader className="pb-2">
                <CardTitle className="text-base font-bold flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-text-3" /> Eng qiyin darslar
                </CardTitle>
              </CardHeader>
              <CardContent>
                {hardestLessons.length === 0 ? (
                  <div className="flex flex-col items-center justify-center h-32 gap-2 text-text-3">
                    <AlertTriangle className="w-8 h-8 opacity-30" />
                    <p className="text-sm">Hali test natijasi yo'q</p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {hardestLessons.map(l => (
                      <div key={l.lessonId} className="space-y-1.5">
                        <div className="flex items-center justify-between text-sm">
                          <p className="font-bold text-text-1 truncate text-xs flex-1">{l.title}</p>
                          <span className={cn('font-bold text-xs',
                            l.avgQuizScore >= 60 ? 'text-med-yellow' : 'text-med-red')}>
                            {l.avgQuizScore}%
                          </span>
                        </div>
                        <div className="h-1.5 bg-bg-secondary rounded-full overflow-hidden">
                          <div
                            className={cn('h-full rounded-full', l.avgQuizScore >= 60 ? 'bg-med-yellow' : 'bg-med-red')}
                            style={{ width: `${l.avgQuizScore}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
