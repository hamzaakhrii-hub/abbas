import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, post, setCsrf } from './api';
import { navigate } from './router';

export interface User { id: number; role: 'admin' | 'teacher' | 'student' | 'parent'; username: string; full_name: string; email: string | null; phone: string | null }

interface AuthState { user: User | null; loading: boolean; login: (u: string, p: string) => Promise<User>; logout: () => Promise<void>; refresh: () => Promise<void> }
const Ctx = createContext<AuthState>(null as any);

export const homeFor = (role: User['role']) => `/${role}`;

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const r = await api<{ user: User | null; csrfToken: string | null }>('/api/auth/me');
      setCsrf(r.csrfToken);
      setUser(r.user);
    } catch { setUser(null); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => {
    refresh();
    const onUnauthorized = () => { setUser(null); setCsrf(null); navigate('/login?expired=1'); };
    window.addEventListener('aps:unauthorized', onUnauthorized);
    return () => window.removeEventListener('aps:unauthorized', onUnauthorized);
  }, [refresh]);

  const login = async (username: string, password: string) => {
    const r = await post<{ user: User; csrfToken: string }>('/api/auth/login', { username, password });
    setCsrf(r.csrfToken);
    setUser(r.user);
    return r.user;
  };
  const logout = async () => {
    try { await post('/api/auth/logout'); } catch { /* ignore */ }
    setCsrf(null);
    setUser(null);
    navigate('/login');
  };

  return <Ctx.Provider value={{ user, loading, login, logout, refresh }}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);
