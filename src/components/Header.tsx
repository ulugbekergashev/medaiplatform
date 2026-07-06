import { useEffect, useState } from 'react';
import { useTheme } from 'next-themes';
import { Search, User, Menu, Sun, Moon } from 'lucide-react';
import { Input } from './ui/input';
import type { AuthUser } from '../hooks/useAuth';

interface HeaderProps {
  user: AuthUser | null;
  searchQuery?: string;
  onSearchChange?: (value: string) => void;
  onMenuClick?: () => void;
}

export default function Header({ user, searchQuery, onSearchChange, onMenuClick }: HeaderProps) {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const initials = (user?.full_name || user?.email || '?')
    .split(' ').filter(Boolean).slice(0, 2).map(s => s[0]?.toUpperCase()).join('') || '?';
  const roleLabel = user?.role === 'teacher' ? "O'qituvchi" : user?.role === 'admin' ? 'Admin' : 'Talaba';

  return (
    <header className="h-[60px] bg-bg-primary border-bottom border-border-custom px-4 md:px-6 flex items-center justify-between shrink-0 gap-3">
      <button onClick={onMenuClick} className="md:hidden text-text-2 hover:text-text-1 shrink-0">
        <Menu className="w-5 h-5" />
      </button>
      <div className="flex-1 max-w-96 relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-3" />
        <Input
          placeholder="Kurslar, darslar, mavzular..."
          value={searchQuery ?? ''}
          onChange={e => onSearchChange?.(e.target.value)}
          className="bg-bg-secondary border-border-custom pl-10 h-9 text-sm"
        />
      </div>

      <div className="flex items-center gap-4">
        <button
          onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          title={theme === 'dark' ? "Yorug' rejim" : "Qorong'i rejim"}
          className="p-2 rounded-lg text-text-2 hover:text-text-1 hover:bg-bg-secondary transition-colors shrink-0"
        >
          {mounted && theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>
        <div className="h-8 w-[1px] bg-border-custom"></div>
        <div className="flex items-center gap-3 pl-2">
          <div className="text-right hidden sm:block">
            <p className="text-sm font-medium text-text-1">{user?.full_name || user?.email || 'Foydalanuvchi'}</p>
            <p className="text-xs text-text-3">{roleLabel}</p>
          </div>
          <div className="w-9 h-9 rounded-full bg-bg-card border border-border-custom flex items-center justify-center text-xs font-bold text-text-2">
            {initials !== '?' ? initials : <User className="w-5 h-5 text-text-2" />}
          </div>
        </div>
      </div>
    </header>
  );
}
