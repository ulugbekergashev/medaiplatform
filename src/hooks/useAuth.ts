import { useState, useEffect } from 'react';
import { supabase } from '../services/supabase';

export interface AuthUser {
  id: string;
  email: string;
  role: 'teacher' | 'student' | 'admin';
  full_name: string;
}

export function useAuth() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchProfile = async (userId: string): Promise<AuthUser | null> => {
    if (!supabase) return null;
    const { data: session } = await supabase.auth.getSession();
    const email = session?.session?.user?.email || '';
    const { data } = await supabase.from('profiles').select('*').eq('id', userId).single();
    if (!data) return null;
    return {
      id: userId,
      email,
      role: data.role || 'student',
      full_name: data.full_name || email.split('@')[0] || 'User',
    };
  };

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }

    supabase.auth.getSession().then(async ({ data: { session } }) => {
      if (session?.user) {
        const profile = await fetchProfile(session.user.id);
        setUser(profile);
      }
      setLoading(false);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (session?.user) {
        const profile = await fetchProfile(session.user.id);
        setUser(profile);
      } else {
        setUser(null);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  const login = async (email: string, password: string) => {
    if (!supabase) throw new Error('Supabase sozlanmagan');
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
  };

  const signup = async (email: string, password: string, fullName: string, role: 'teacher' | 'student') => {
    if (!supabase) throw new Error('Supabase sozlanmagan');
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { full_name: fullName, role } },
    });
    if (error) throw error;
  };

  const logout = async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
  };

  return { user, loading, login, signup, logout };
}
