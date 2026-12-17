/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { getDataSource } from '../data';
import type { DataSource, Profile, Session, SignUpInput } from '../data/types';

interface AppContextValue {
  source: DataSource;
  session: Session | null;
  profile: Profile | null;
  loading: boolean;
  refreshProfile: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<{ session: Session; profile: Profile | null }>;
  signUp: (input: SignUpInput) => Promise<{ session: Session; profile: Profile | null }>;
  signOut: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ source: providedSource, children }: { source?: DataSource; children: ReactNode }) {
  const source = useMemo(() => providedSource ?? getDataSource(), [providedSource]);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const s = await source.auth.getSession();
        if (cancelled) return;
        if (s) {
          const p = await source.getProfile(s.userId).catch(() => null);
          if (cancelled) return;
          setSession(s);
          setProfile(p);
        } else {
          setSession(null);
          setProfile(null);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [source]);

  const refreshProfile = useCallback(async () => {
    const s = await source.auth.getSession();
    if (!s) {
      setSession(null);
      setProfile(null);
      return;
    }
    const p = await source.getProfile(s.userId).catch(() => null);
    setSession(s);
    setProfile(p);
  }, [source]);

  const signIn = useCallback(
    async (email: string, password: string) => {
      const s = await source.auth.signIn(email, password);
      const p = await source.getProfile(s.userId).catch(() => null);
      setSession(s);
      setProfile(p);
      return { session: s, profile: p };
    },
    [source],
  );

  const signUp = useCallback(
    async (input: SignUpInput) => {
      const s = await source.auth.signUp(input);
      const p = await source.getProfile(s.userId).catch(() => null);
      setSession(s);
      setProfile(p);
      return { session: s, profile: p };
    },
    [source],
  );

  const signOut = useCallback(async () => {
    await source.auth.signOut();
    setSession(null);
    setProfile(null);
  }, [source]);

  const value = useMemo<AppContextValue>(
    () => ({ source, session, profile, loading, refreshProfile, signIn, signUp, signOut }),
    [source, session, profile, loading, refreshProfile, signIn, signUp, signOut],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp debe usarse dentro de AppProvider');
  return ctx;
}
