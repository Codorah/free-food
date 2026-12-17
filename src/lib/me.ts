import { useCallback, useState } from 'react';

/**
 * Who "me" is. Every phone keeps an anonymous id (DEVICE_ID). Once signed in,
 * MY_ID becomes the account id (see AuthProvider, which sets it before the app
 * renders). The server uses its session for writes; MY_ID is for display
 * ("Toi", "Tu y vas") and for reads.
 */
const ID_KEY = 'midounu:id';
const NAME_KEY = 'midounu:name';

function readId(): string {
  let id = localStorage.getItem(ID_KEY);
  if (!id) {
    id = `u_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
    localStorage.setItem(ID_KEY, id);
  }
  return id;
}

export const DEVICE_ID = readId();

// `let` export: importers see the updated value (ES modules live binding).
export let MY_ID = DEVICE_ID;

export function setSessionUser(id: string | null): void {
  MY_ID = id ?? DEVICE_ID;
}

export function useMyName() {
  const [name, setNameState] = useState(() => localStorage.getItem(NAME_KEY) ?? '');
  const setName = useCallback((next: string) => {
    const clean = next.trim().slice(0, 30);
    localStorage.setItem(NAME_KEY, clean);
    setNameState(clean);
  }, []);
  return [name, setName] as const;
}

/** Human label for a participant/commenter id. */
export function displayName(userId: string | null | undefined, name?: string | null): string {
  if (!userId) return 'Voisin·e';
  if (userId === MY_ID) return 'Toi';
  if (name) return name;
  if (userId.includes('@')) {
    const local = userId.split('@')[0].replace(/[._-]+/g, ' ').trim();
    if (local && local !== 'anonymous') return local.charAt(0).toUpperCase() + local.slice(1);
  }
  return 'Voisin·e';
}

const AVATAR_COLORS = [
  'bg-secondary-container text-on-secondary-container',
  'bg-primary-container text-on-primary-container',
  'bg-surface-container-highest text-on-surface',
  'bg-[#d9f2e0] text-success',
  'bg-[#f5dcfb] text-[#590e6c]',
];

export function avatarStyle(userId: string): string {
  let h = 0;
  for (let i = 0; i < userId.length; i++) h = (h * 31 + userId.charCodeAt(i)) | 0;
  return AVATAR_COLORS[Math.abs(h) % AVATAR_COLORS.length];
}

export function initials(label: string): string {
  const parts = label.replace('·e', '').split(/\s+/).filter(Boolean);
  return (parts[0]?.[0] ?? '?').toUpperCase() + (parts[1]?.[0] ?? '').toUpperCase();
}
