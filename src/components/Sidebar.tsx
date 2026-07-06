import {
  Sun, BarChart3, Trophy, Dna, BookOpen, Brain, Stethoscope, Sparkles,
  ShieldCheck, User as UserIcon, GraduationCap, Megaphone, LogOut, X,
} from 'lucide-react';
import { Page, Role } from '../App';
import { cn } from '../lib/utils';
import type { AuthUser } from '../hooks/useAuth';

interface NavItem { id: Page; label: string; icon: any; }
interface NavSection { title: string; items: NavItem[]; }

interface SidebarProps {
  currentPage: Page;
  onNavigate: (page: Page) => void;
  role: Role;
  onToggleRole: () => void;
  user: AuthUser | null;
  onLogout: () => void;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

const STUDENT_SECTIONS: NavSection[] = [
  {
    title: 'ASOSIY',
    items: [
      { id: 'dashboard', label: 'Bugun',      icon: Sun },
      { id: 'courses',   label: 'Kurslarim',  icon: BookOpen },
      { id: 'review',    label: 'Takrorlash', icon: Brain },
    ],
  },
  {
    title: 'AMALIYOT',
    items: [
      { id: 'vp',    label: 'Virtual bemor',      icon: Stethoscope },
      { id: 'learn', label: "Mustaqil o'rganish", icon: Sparkles },
    ],
  },
  {
    title: 'KUZATUV',
    items: [
      { id: 'cohort',    label: 'Reyting',   icon: Trophy },
      { id: 'analytics', label: 'Tahlillar', icon: BarChart3 },
    ],
  },
];

const INSTRUCTOR_SECTIONS: NavSection[] = [
  {
    title: 'PROFESSOR',
    items: [
      { id: 'professor',         label: 'Studio',    icon: GraduationCap },
      { id: 'teacher-analytics', label: 'Talabalar', icon: BarChart3 },
      { id: 'announcements',     label: "E'lonlar",  icon: Megaphone },
    ],
  },
];

const isActive = (currentPage: Page, itemId: Page) =>
  currentPage === itemId ||
  (itemId === 'courses' && (currentPage === 'course' || currentPage === 'lesson'));

export default function Sidebar({ currentPage, onNavigate, role, onToggleRole, user, onLogout, mobileOpen, onCloseMobile }: SidebarProps) {
  const sections = role === 'student' ? STUDENT_SECTIONS : INSTRUCTOR_SECTIONS;
  const displayName = user?.full_name || user?.email || 'Foydalanuvchi';
  const initials = displayName
    .split(' ').filter(Boolean).slice(0, 2).map(s => s[0]?.toUpperCase()).join('') || '?';

  const handleNavigate = (page: Page) => {
    onNavigate(page);
    onCloseMobile?.();
  };

  return (
    <>
      {mobileOpen && (
        <div
          className="fixed inset-0 bg-black/60 z-40 md:hidden"
          onClick={onCloseMobile}
        />
      )}
      <aside className={cn(
        'w-64 bg-bg-secondary border-r border-border-custom flex flex-col shrink-0',
        'fixed inset-y-0 left-0 z-50 transition-transform duration-300 md:static md:translate-x-0',
        mobileOpen ? 'translate-x-0' : '-translate-x-full'
      )}>
        {/* Logo */}
        <div className="p-8 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-med-teal to-emerald-500 flex items-center justify-center shadow-lg shadow-med-teal/20">
              <Dna className="w-6 h-6 text-white" />
            </div>
            <span className="text-2xl font-bold tracking-tight text-text-1 font-heading">MedAI</span>
          </div>
          <button onClick={onCloseMobile} className="md:hidden text-text-3 hover:text-text-1">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Nav items */}
        <nav className="flex-1 px-4 overflow-y-auto py-4 space-y-6">
          {sections.map(sec => (
            <div key={sec.title} className="space-y-3">
              <h3 className="px-4 text-[10px] font-bold text-text-3 uppercase tracking-[0.2em]">
                {sec.title}
              </h3>
              <div className="space-y-1">
                {sec.items.map(item => {
                  const active = isActive(currentPage, item.id);
                  return (
                    <button
                      key={item.id}
                      onClick={() => handleNavigate(item.id)}
                      className={cn(
                        'w-full flex items-center gap-3 px-4 py-3 text-sm font-bold transition-all duration-200 group',
                        active ? 'active-sidebar-item' : 'text-text-2 hover:text-text-1 hover:bg-bg-card/50 rounded-xl'
                      )}
                    >
                      <item.icon className={cn(
                        'w-5 h-5 transition-colors',
                        active ? 'text-med-teal' : 'text-text-3 group-hover:text-text-1'
                      )} />
                      <span className="flex-1 text-left">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Bottom: role toggle + user info */}
        <div className="p-6 border-t border-border-custom bg-bg-primary/30 space-y-4">
          <button
            onClick={onToggleRole}
            className="w-full flex items-center justify-center gap-2 py-2 px-4 rounded-xl border border-border-custom bg-bg-card hover:bg-bg-secondary transition-all text-[10px] font-bold text-text-3 uppercase tracking-widest group"
          >
            {role === 'student'
              ? <ShieldCheck className="w-3 h-3 text-med-teal group-hover:scale-110 transition-transform" />
              : <UserIcon    className="w-3 h-3 text-med-purple group-hover:scale-110 transition-transform" />
            }
            {role === 'student' ? "O'qituvchiga o'tish" : "Talabaga o'tish"}
          </button>

          <div className="flex items-center gap-4">
            <div className="relative">
              <div className={cn(
                'w-10 h-10 rounded-xl flex items-center justify-center font-bold border text-sm',
                role === 'student'
                  ? 'bg-med-teal/20 text-med-teal border-med-teal/20'
                  : 'bg-med-purple/20 text-med-purple border-med-purple/20'
              )}>
                {initials}
              </div>
              <div className="absolute -bottom-0.5 -right-0.5 w-3 h-3 bg-med-green border-2 border-bg-secondary rounded-full" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-bold text-text-1 truncate">
                {displayName}
              </p>
              <p className="text-[10px] text-text-3 font-bold uppercase tracking-wider">
                {role === 'student' ? 'Talaba' : "O'qituvchi"}
              </p>
            </div>
            <button
              onClick={onLogout}
              title="Chiqish"
              className="w-8 h-8 rounded-lg flex items-center justify-center text-text-3 hover:text-med-red hover:bg-med-red/10 transition-all">
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
