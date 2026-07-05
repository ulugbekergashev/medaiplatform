import { useEffect, useState } from 'react';
import { Megaphone, Send, Trash2, Loader2 } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { toast } from 'sonner';
import { cn } from '../lib/utils';
import { useAuth } from '../hooks/useAuth';
import {
  getCourses, getCourseAnnouncements, createAnnouncement, deleteAnnouncement,
  SupaCourse, SupaAnnouncement,
} from '../lib/supabase-data';

const timeAgo = (iso: string) => {
  const diff = Date.now() - new Date(iso).getTime();
  const d = Math.floor(diff / 86400000);
  const h = Math.floor(diff / 3600000);
  if (d > 0) return `${d} kun oldin`;
  if (h > 0) return `${h} soat oldin`;
  return 'Hozirgina';
};

export default function TeacherAnnouncements() {
  const { user } = useAuth();
  const [courses, setCourses] = useState<SupaCourse[] | null>(null);
  const [activeCourseId, setActiveCourseId] = useState<string | null>(null);
  const [announcements, setAnnouncements] = useState<SupaAnnouncement[]>([]);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!user?.id) return;
    getCourses(user.id).then(cs => {
      setCourses(cs);
      if (cs.length > 0) setActiveCourseId(cs[0].id);
    });
  }, [user?.id]);

  useEffect(() => {
    if (!activeCourseId) { setAnnouncements([]); return; }
    getCourseAnnouncements(activeCourseId).then(setAnnouncements);
  }, [activeCourseId]);

  const handleSend = async () => {
    if (!body.trim()) { toast.error("E'lon matnini kiriting"); return; }
    if (!activeCourseId || !user?.id) return;
    setSending(true);
    try {
      await createAnnouncement({
        courseId: activeCourseId,
        teacherId: user.id,
        title: title.trim() || undefined,
        body: body.trim(),
      });
      setTitle('');
      setBody('');
      toast.success("E'lon yuborildi");
      setAnnouncements(await getCourseAnnouncements(activeCourseId));
    } catch (err: any) {
      toast.error(err?.message || "E'lon yuborishda xatolik");
    } finally {
      setSending(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteAnnouncement(id);
      setAnnouncements(prev => prev.filter(a => a.id !== id));
      toast.success("E'lon o'chirildi");
    } catch (err: any) {
      toast.error(err?.message || "O'chirishda xatolik");
    }
  };

  if (courses === null) {
    return (
      <div className="space-y-6 max-w-4xl mx-auto">
        <div className="h-8 w-56 skeleton" />
        <div className="h-40 rounded-2xl skeleton" />
      </div>
    );
  }

  if (courses.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-3 text-center">
        <Megaphone className="w-12 h-12 text-text-3/30" />
        <div>
          <p className="text-text-1 font-bold">Avval kurs yarating</p>
          <p className="text-text-3 text-sm mt-1">E'lonlar kursga bog'lanadi — Studio'da kurs yaratganingizdan so'ng shu yerdan talabalarga xabar yuborasiz.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <h1 className="text-2xl font-bold">E'lonlar</h1>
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

      {/* Composer */}
      <Card className="bg-bg-card border-border-custom">
        <CardHeader className="pb-2">
          <CardTitle className="text-base font-bold flex items-center gap-2">
            <Megaphone className="w-4 h-4 text-med-teal" /> Yangi e'lon
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <Input
            placeholder="Sarlavha (ixtiyoriy)"
            value={title}
            onChange={e => setTitle(e.target.value)}
            className="bg-bg-secondary border-border-custom h-10"
          />
          <textarea
            placeholder="E'lon matni... (masalan: Ertaga kollokvium, 4-darsni takrorlab keling)"
            value={body}
            onChange={e => setBody(e.target.value)}
            className="w-full h-24 bg-bg-secondary border border-border-custom rounded-xl p-3 text-sm focus:outline-none focus:border-med-teal resize-none text-text-1 placeholder:text-text-3"
          />
          <div className="flex justify-end">
            <Button
              onClick={handleSend}
              disabled={sending || !body.trim()}
              className="bg-med-teal hover:bg-teal-600 rounded-xl px-6 font-bold flex items-center gap-2"
            >
              {sending
                ? <><Loader2 className="w-4 h-4 animate-spin" />Yuborilmoqda...</>
                : <><Send className="w-4 h-4" />Yuborish</>}
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* List */}
      {announcements.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-12 gap-2 text-text-3">
          <Megaphone className="w-8 h-8 opacity-30" />
          <p className="text-sm">Bu kursda hali e'lon yo'q</p>
        </div>
      ) : (
        <div className="space-y-3">
          {announcements.map(a => (
            <Card key={a.id} className="bg-bg-card border-border-custom group">
              <CardContent className="p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    {a.title && <p className="font-bold text-text-1 mb-1">{a.title}</p>}
                    <p className="text-sm text-text-2 whitespace-pre-wrap leading-relaxed">{a.body}</p>
                    <p className="text-[11px] text-text-3 mt-2">{timeAgo(a.created_at)}</p>
                  </div>
                  <button
                    onClick={() => handleDelete(a.id)}
                    className="opacity-0 group-hover:opacity-100 text-text-3 hover:text-med-red transition-all shrink-0 p-1"
                    title="O'chirish"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
