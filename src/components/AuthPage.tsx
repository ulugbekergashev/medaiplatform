import { useState } from 'react';
import { GraduationCap, Mail, Lock, User, Loader2, Eye, EyeOff } from 'lucide-react';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { toast } from 'sonner';
import { useAuth } from '../hooks/useAuth';
import { motion, AnimatePresence } from 'motion/react';
import { cn } from '../lib/utils';

export default function AuthPage() {
  const { login, signup } = useAuth();

  const [tab, setTab] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<'student' | 'teacher'>('student');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password.trim()) {
      toast.error("Email va parol kiriting");
      return;
    }
    if (tab === 'signup' && !fullName.trim()) {
      toast.error("Ism-familiyangizni kiriting");
      return;
    }
    if (password.length < 6) {
      toast.error("Parol kamida 6 ta belgi bo'lishi kerak");
      return;
    }

    setLoading(true);
    try {
      if (tab === 'login') {
        await login(email.trim(), password);
        toast.success("Xush kelibsiz!");
      } else {
        await signup(email.trim(), password, fullName.trim(), role);
        toast.success("Hisob yaratildi! Emailingizni tasdiqlang.");
      }
    } catch (err: any) {
      const msg = err?.message || 'Xatolik yuz berdi';
      if (msg.includes('Invalid login credentials')) {
        toast.error("Email yoki parol noto'g'ri");
      } else if (msg.includes('already registered') || msg.includes('already exists')) {
        toast.error("Bu email allaqachon ro'yxatdan o'tgan. Kirish tugmasini bosing.");
        setTab('login');
      } else {
        toast.error(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-bg-primary flex items-center justify-center p-4">
      <motion.div
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        className="w-full max-w-md"
      >
        {/* Logo */}
        <div className="text-center mb-8">
          <div className="w-16 h-16 bg-med-blue rounded-2xl flex items-center justify-center mx-auto mb-4 shadow-xl shadow-med-blue/20">
            <GraduationCap className="w-8 h-8 text-white" />
          </div>
          <h1 className="text-2xl font-bold font-heading">MedAI Learning</h1>
          <p className="text-text-3 text-sm mt-1">Tibbiy ta'lim platformasi</p>
        </div>

        {/* Card */}
        <div className="bg-bg-card border border-border-custom rounded-2xl shadow-2xl overflow-hidden">
          {/* Tabs */}
          <div className="flex border-b border-border-custom">
            <button
              onClick={() => setTab('login')}
              className={cn(
                "flex-1 py-4 text-sm font-bold transition-colors",
                tab === 'login'
                  ? "text-med-blue border-b-2 border-med-blue bg-med-blue/5"
                  : "text-text-3 hover:text-text-1"
              )}
            >
              Kirish
            </button>
            <button
              onClick={() => setTab('signup')}
              className={cn(
                "flex-1 py-4 text-sm font-bold transition-colors",
                tab === 'signup'
                  ? "text-med-blue border-b-2 border-med-blue bg-med-blue/5"
                  : "text-text-3 hover:text-text-1"
              )}
            >
              Ro'yxatdan o'tish
            </button>
          </div>

          <form onSubmit={handleSubmit} className="p-6 space-y-4">
            <AnimatePresence mode="wait">
              {tab === 'signup' && (
                <motion.div
                  key="signup-extra"
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className="space-y-4 overflow-hidden"
                >
                  {/* Full name */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-text-3 uppercase tracking-wider">Ism-familiya</label>
                    <div className="relative">
                      <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-3" />
                      <Input
                        type="text"
                        placeholder="Masalan: Alisher Navoiy"
                        value={fullName}
                        onChange={e => setFullName(e.target.value)}
                        className="pl-10 bg-bg-secondary border-border-custom h-11"
                        autoComplete="name"
                      />
                    </div>
                  </div>

                  {/* Role */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-text-3 uppercase tracking-wider">Rolim</label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setRole('student')}
                        className={cn(
                          "py-3 rounded-xl border text-sm font-bold transition-all",
                          role === 'student'
                            ? "bg-med-blue/10 border-med-blue text-med-blue"
                            : "border-border-custom text-text-3 hover:border-med-blue/30"
                        )}
                      >
                        🎓 Talaba
                      </button>
                      <button
                        type="button"
                        onClick={() => setRole('teacher')}
                        className={cn(
                          "py-3 rounded-xl border text-sm font-bold transition-all",
                          role === 'teacher'
                            ? "bg-med-purple/10 border-med-purple text-med-purple"
                            : "border-border-custom text-text-3 hover:border-med-purple/30"
                        )}
                      >
                        👨‍🏫 O'qituvchi
                      </button>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Email */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-text-3 uppercase tracking-wider">Email</label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-3" />
                <Input
                  type="email"
                  placeholder="email@misol.com"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  className="pl-10 bg-bg-secondary border-border-custom h-11"
                  autoComplete="email"
                  required
                />
              </div>
            </div>

            {/* Password */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-text-3 uppercase tracking-wider">Parol</label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-3" />
                <Input
                  type={showPass ? 'text' : 'password'}
                  placeholder="Kamida 6 ta belgi"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  className="pl-10 pr-10 bg-bg-secondary border-border-custom h-11"
                  autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPass(v => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-text-3 hover:text-text-1 transition-colors"
                >
                  {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <Button
              type="submit"
              disabled={loading}
              className="w-full h-12 bg-med-blue hover:bg-blue-600 rounded-xl font-bold text-base mt-2"
            >
              {loading ? (
                <><Loader2 className="w-4 h-4 animate-spin mr-2" />Yuklanmoqda...</>
              ) : tab === 'login' ? (
                "Kirish"
              ) : (
                "Ro'yxatdan o'tish"
              )}
            </Button>

            {tab === 'signup' && (
              <p className="text-xs text-text-3 text-center leading-relaxed">
                Ro'yxatdan o'tish orqali siz platformaning foydalanish shartlariga rozisiz.
              </p>
            )}
          </form>
        </div>
      </motion.div>
    </div>
  );
}
