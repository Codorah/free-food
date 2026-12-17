import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Utensils } from 'lucide-react';
import { request, setUnauthorizedHandler } from './api';
import { DEVICE_ID, setSessionUser } from './me';

export interface PublicUser {
  id: string;
  phone: string;
  pseudo: string;
  /** Private: only ever returned to its owner. */
  real_name: string | null;
  verified: boolean;
}

export interface SignupInput {
  phone: string;
  password: string;
  pseudo: string;
  realName: string;
}

interface AuthValue {
  user: PublicUser | null;
  signup: (input: SignupInput) => Promise<void>;
  login: (phone: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  updateProfile: (p: { pseudo?: string; real_name?: string }) => Promise<void>;
  /** Why the sign-up screen was opened by an action (« Crée ton compte pour… »), or null. */
  prompt: string | null;
  askAccount: (reason: string) => void;
  closePrompt: () => void;
}

const AuthContext = createContext<AuthValue | null>(null);

const post = (body: unknown, method = 'POST'): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

/** Signing in or out changes who "me" is everywhere: start again from a clean page. */
const restart = () => window.location.reload();

export function AuthProvider({ children }: { children: ReactNode }) {
  // undefined = still asking the server; the app waits so MY_ID is right on first render.
  const [user, setUser] = useState<PublicUser | null | undefined>(undefined);
  const [prompt, setPrompt] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    request<PublicUser | null>('/api/auth/me')
      .catch(() => null) // offline or server down: browse as a visitor
      .then((me) => {
        if (!alive) return;
        setSessionUser(me?.id ?? null);
        setUser(me);
      });
    return () => {
      alive = false;
    };
  }, []);

  const askAccount = useCallback((reason: string) => setPrompt(reason), []);
  const closePrompt = useCallback(() => setPrompt(null), []);

  useEffect(() => {
    setUnauthorizedHandler(askAccount);
    return () => setUnauthorizedHandler(null);
  }, [askAccount]);

  const value = useMemo<AuthValue>(
    () => ({
      user: user ?? null,
      prompt,
      askAccount,
      closePrompt,
      signup: async ({ phone, password, pseudo, realName }) => {
        await request('/api/auth/signup', post({ phone, password, pseudo, real_name: realName, device_id: DEVICE_ID }));
        restart();
      },
      login: async (phone, password) => {
        await request('/api/auth/login', post({ phone, password }));
        restart();
      },
      logout: async () => {
        await request('/api/auth/logout', post({}));
        restart();
      },
      updateProfile: async (p) => {
        setUser(await request<PublicUser>('/api/auth/me', post(p, 'PATCH')));
      },
    }),
    [user, prompt, askAccount, closePrompt],
  );

  if (user === undefined) {
    return (
      <div className="h-[100dvh] flex flex-col items-center justify-center gap-gutter-md bg-surface" role="status" aria-label="Chargement">
        <div className="w-14 h-14 rounded-xl bg-primary flex items-center justify-center text-on-primary shadow-sm animate-pulse">
          <Utensils size={28} aria-hidden />
        </div>
        <span className="font-headline text-headline-md text-on-surface">Mivadounuu</span>
      </div>
    );
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
