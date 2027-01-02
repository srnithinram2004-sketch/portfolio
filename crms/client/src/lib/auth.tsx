import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { api } from './api';

export type Role = 'admin' | 'officer' | 'student' | 'recruiter';
export interface User { id: string; name: string; email: string; role: Role; company: string | null }
export interface Meta { collegeName: string; departments: string[]; studentRegistration: boolean; recruiterRegistration: boolean }

interface Ctx {
  user: User | null; meta: Meta; ready: boolean; isStaff: boolean;
  setUser: (u: User | null) => void; logout: () => Promise<void>; refreshMeta: () => Promise<void>;
}
const AuthContext = createContext<Ctx>(null!);
export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [meta, setMeta] = useState<Meta>({ collegeName: '', departments: [], studentRegistration: true, recruiterRegistration: true });
  const refreshMeta = () => api<Meta>('/auth/meta').then(setMeta).catch(() => {});

  useEffect(() => {
    Promise.allSettled([refreshMeta(), api('/auth/me').then((d) => setUser(d.user))]).then(() => setReady(true));
    const out = () => setUser(null);
    window.addEventListener('crms:signed-out', out);
    return () => window.removeEventListener('crms:signed-out', out);
  }, []);

  const logout = async () => { await api('/auth/logout', 'POST').catch(() => {}); setUser(null); };
  const isStaff = user?.role === 'admin' || user?.role === 'officer';
  return <AuthContext.Provider value={{ user, meta, ready, isStaff, setUser, logout, refreshMeta }}>{children}</AuthContext.Provider>;
}
