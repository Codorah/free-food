import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { EventDetail, EventSummary } from './events';
import { MY_ID } from './me';

/** Message the server sends with a 401 (see server/auth.ts). */
export const NEED_ACCOUNT = 'Connecte-toi pour continuer.';

let onUnauthorized: ((message: string) => void) | null = null;

/** Called when a write is refused because the session is missing or expired. */
export function setUnauthorizedHandler(fn: ((message: string) => void) | null): void {
  onUnauthorized = fn;
}

export async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const message = body.error || `Erreur ${res.status}`;
    // A refused write means the session is missing or expired. (A wrong password on /api/auth is not that.)
    if (res.status === 401 && init?.method && init.method !== 'GET' && !url.startsWith('/api/auth/')) onUnauthorized?.(message);
    throw new Error(message);
  }
  return res.json() as Promise<T>;
}

export { friendlyError } from './errors';

const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

export function useEvents() {
  return useQuery({
    queryKey: ['events'],
    queryFn: () => request<EventSummary[]>(`/api/events?user=${encodeURIComponent(MY_ID)}`),
    refetchInterval: 60_000,
  });
}

export function useEvent(id: number) {
  return useQuery({
    queryKey: ['event', id],
    queryFn: () => request<EventDetail>(`/api/events/${id}`),
    refetchInterval: 20_000,
  });
}

export function useToggleGoing(id: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (going: boolean) =>
      request(`/api/events/${id}/join`, json(going ? 'POST' : 'DELETE', { user_email: MY_ID })),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['event', id] });
      qc.invalidateQueries({ queryKey: ['events'] });
    },
  });
}

export function useAddComment(id: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (content: string) => request(`/api/events/${id}/comments`, json('POST', { user_email: MY_ID, content })),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['event', id] });
      qc.invalidateQueries({ queryKey: ['events'] });
    },
  });
}

export interface NewEvent {
  name: string;
  type: string;
  date: string;
  time: string;
  location: string;
  latitude: number;
  longitude: number;
  description: string | null;
  food_certainty: string;
  registration_required: boolean;
  registration_url: string | null;
  registration_info: string | null;
  registration_deadline: string | null;
  photo: File | null;
}

export function useCreateEvent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ photo, ...event }: NewEvent) => {
      let poster_url: string | null = null;
      if (photo) {
        const form = new FormData();
        form.append('image', photo);
        poster_url = (await request<{ url: string }>('/api/upload', { method: 'POST', body: form })).url;
      }
      return request<{ id: number }>('/api/events', json('POST', { ...event, poster_url, reporter_email: MY_ID }));
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['events'] });
      // « 2/3 à venir » in the organizer space and the limit on this screen.
      void qc.invalidateQueries({ queryKey: ['organizer'] });
    },
  });
}
