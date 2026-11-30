import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { PublicUser } from '../shared/types';

const AuthContext = createContext<PublicUser | null>(null);

export function AuthProvider({ user, children }: { user: PublicUser; children: ReactNode }) {
  return <AuthContext.Provider value={user}>{children}</AuthContext.Provider>;
}

export function useAuth(): PublicUser {
  const user = useContext(AuthContext);
  if (!user) throw new Error('useAuth called outside AuthProvider');
  return user;
}

export function useDebounced<T>(value: T, delay = 250): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}
