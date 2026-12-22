import { useQuery } from '@tanstack/react-query';
import { request } from './api';

export interface AppNotification {
  id: number;
  title: string;
  body: string | null;
  event_id: number | null;
  city: string | null;
  created_at: number;
  /** For me only (validation, promotion…), as opposed to my town's alerts. */
  personal: number | boolean;
}

const SEEN_KEY = 'midounu:notif-seen';
export const lastSeenNotification = () => Number(localStorage.getItem(SEEN_KEY)) || 0;
export const markNotificationsSeen = (list: AppNotification[] | undefined) => {
  const top = Math.max(0, ...(list ?? []).map((n) => n.id));
  if (top > lastSeenNotification()) localStorage.setItem(SEEN_KEY, String(top));
  window.dispatchEvent(new Event('midounu:notif-seen'));
};

/** Unread = newer than the last one seen on this phone. */
export const unreadNotifications = (list: AppNotification[] | undefined, seen: number) => (list ?? []).filter((n) => n.id > seen).length;

/** Mine, plus my town's alerts and the team's announcements. Checked every 2 minutes. */
export function useNotifications(city: string) {
  return useQuery({
    queryKey: ['notifications', city],
    queryFn: () => request<AppNotification[]>(`/api/notifications?city=${encodeURIComponent(city)}`),
    refetchInterval: 120_000,
  });
}
