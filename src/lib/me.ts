import { useCallback, useState } from 'react';

/**
 * Lightweight identity until real accounts exist: a random id kept on this
 * device, plus an optional display name. Sent as `user_email` to the API.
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

export const MY_ID = readId();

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
export function displayName(userId: string | null | undefined): string {
  if (!userId) return 'Voisin·e';
  if (userId === MY_ID) return 'Toi';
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
