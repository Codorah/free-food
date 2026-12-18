import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Utensils } from 'lucide-react';
import { request, setUnauthorizedHandler } from './api';
import { setSessionUser } from './me';

export interface PublicUser {
  id: string;
  phone: string;
  pseudo: string;
  /** Private: only ever returned to its owner. */
  real_name: string | null;
  /** As on the ID card (private). Null for older accounts that gave one « nom réel ». */
  first_name?: string | null;
  last_name?: string | null;
  verified: boolean;
  /** What they chose at sign-up. */
  account_type?: 'user' | 'organizer';
  /** Organizer validated by the admin (badge, boosts). */
  organizer?: boolean;
  /** Accepted the community rules (at sign-up, or later). */
  rules_accepted?: boolean;
  /** Set while suspended by the moderation team (ms timestamp). */
  suspended_until?: number | null;
}

export interface SignupInput {
  phone: string;
  password: string;
  pseudo: string;
  firstName: string;
  lastName: string;
  accountType: 'user' | 'organizer';
  /** Ticked « J'accepte les règles de la communauté ». */
  acceptRules: boolean;
  orgName?: string;
  orgKind?: string;
}

interface AuthValue {
  user: PublicUser | null;
  signup: (input: SignupInput) => Promise<void>;
  login: (phone: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  updateProfile: (p: { pseudo?: string; real_name?: string; first_name?: string; last_name?: string }) => Promise<void>;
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

/**
 * Last known account on this phone, so a slow or missing network at startup
 * doesn't turn a signed-in person into a visitor. Only id and pseudo: the
 * private details are fetched again from the server.
 */
const CACHE_KEY = 'midounu:me';
const readCache = (): PublicUser | null => {
  try {
    const c = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null');
    return c && typeof c.id === 'string' ? { id: c.id, pseudo: String(c.pseudo ?? ''), phone: '', real_name: null, verified: Boolean(c.verified) } : null;
  } catch {
    return null;
  }
};
const writeCache = (u: PublicUser | null) => {
  if (u) localStorage.setItem(CACHE_KEY, JSON.stringify({ id: u.id, pseudo: u.pseudo, verified: u.verified }));
  else localStorage.removeItem(CACHE_KEY);
};

/** Asks the server who is signed in. `undefined` = could not reach it. */
async function fetchMe(timeoutMs = 5000): Promise<PublicUser | null | undefined> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await request<PublicUser | null>('/api/auth/me', { signal: ctrl.signal });
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  // undefined = still asking the server; the app waits so MY_ID is right on first render.
  const [user, setUser] = useState<PublicUser | null | undefined>(undefined);
  const [prompt, setPrompt] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void fetchMe().then((me) => {
      if (!alive) return;
      // Server unreachable: keep the last known account instead of becoming a visitor.
      const who = me === undefined ? readCache() : me;
      if (me !== undefined) writeCache(me);
      setSessionUser(who?.id ?? null);
      setUser(who);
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
      signup: async ({ phone, password, pseudo, firstName, lastName, accountType, acceptRules, orgName, orgKind }) => {
        writeCache(
          await request<PublicUser>(
            '/api/auth/signup',
            post({ phone, password, pseudo, first_name: firstName, last_name: lastName, account_type: accountType, accept_rules: acceptRules, org_name: orgName, org_kind: orgKind }),
          ),
        );
        restart();
      },
      login: async (phone, password) => {
        const me = await request<PublicUser>('/api/auth/login', post({ phone, password }));
        writeCache(me);
        // Same account whose session had expired: carry on where they were (drafts, typed comment).
        if (user && me.id === user.id) {
          setUser(me);
          setPrompt(null);
          return;
        }
        restart();
      },
      logout: async () => {
        await request('/api/auth/logout', post({}));
        writeCache(null);
        restart();
      },
      updateProfile: async (p) => {
        const me = await request<PublicUser>('/api/auth/me', post(p, 'PATCH'));
        writeCache(me);
        setUser(me);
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
