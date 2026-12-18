import { formatDistanceStrict } from 'date-fns';
import { fr } from 'date-fns/locale';

/** Dates from the server: SQLite gives "2026-12-18 12:00:00" (UTC, no zone), Postgres gives ISO. */
export const sqlDate = (s: string) => new Date(s.includes('T') ? s : `${s.replace(' ', 'T')}Z`);

/**
 * "il y a 5 minutes". Anything under a minute old — or slightly in the future because
 * the phone's clock is not quite in step with the server's — reads "à l’instant".
 */
export function timeAgo(when: string | Date, now: Date = new Date()): string {
  const date = typeof when === 'string' ? sqlDate(when) : when;
  if (Number.isNaN(date.getTime())) return '';
  if (now.getTime() - date.getTime() < 60_000) return 'à l’instant';
  return formatDistanceStrict(date, now, { locale: fr, addSuffix: true });
}
