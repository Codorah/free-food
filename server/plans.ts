import type { Db } from './db.js';

/**
 * Who can publish what, and what organizers can buy besides pinning.
 *
 * - A member « repère » a free meal: at most 2 upcoming at a time, never « sur inscription ».
 * - A validated organizer publishes official events: 3 upcoming at a time for free, unlimited with Pro.
 * - Posters from the studio: the first is free, then 500 F each or 5 for 2 000 F, unlimited with Pro.
 */
export const LIMITS = { member_upcoming: 2, organizer_upcoming: 3, free_posters: 1 } as const;

export const PURCHASES = {
  pro: { label: 'Organisateur Pro (30 jours)', amount: 10000, days: 30, posters: 0 },
  poster: { label: '1 affiche', amount: 500, days: 0, posters: 1 },
  poster_pack: { label: 'Pack de 5 affiches', amount: 2000, days: 0, posters: 5 },
} as const;
export type PurchaseKey = keyof typeof PURCHASES;

/** Price of one poster added when pinning (« + 1 affiche »). */
export const POSTER_PRICE = PURCHASES.poster.amount;

export interface PlanUser {
  role: string;
  pro_until: number | null;
  poster_credits: number;
  alert_credits: number;
}

export const isPro = (u: Pick<PlanUser, 'role' | 'pro_until'> | undefined, now = Date.now()) => u?.role === 'organizer' && Number(u.pro_until ?? 0) > now;

/** Today in Lomé (UTC+0). */
export const today = () => new Date().toISOString().slice(0, 10);

export const planUser = (db: Db, id: string) =>
  db.get<PlanUser>('SELECT role, pro_until, poster_credits, alert_credits FROM users WHERE id = ?', id);

/** How many upcoming events this person may have at once (null = no limit). */
export function upcomingLimit(u: Pick<PlanUser, 'role' | 'pro_until'> | undefined): number | null {
  if (isPro(u)) return null;
  return u?.role === 'organizer' ? LIMITS.organizer_upcoming : LIMITS.member_upcoming;
}

export async function upcomingCount(db: Db, userId: string): Promise<number> {
  return Number((await db.get<{ n: number }>('SELECT COUNT(*) AS n FROM events WHERE reporter_email = ? AND date >= ?', userId, today()))!.n);
}

/** The sentence shown when the limit is reached. */
export function limitMessage(u: Pick<PlanUser, 'role'> | undefined, limit: number): string {
  return u?.role === 'organizer'
    ? `Tu as déjà ${limit} événements à venir, le maximum de l'offre gratuite. Passe Organisateur Pro pour en publier autant que tu veux.`
    : `Tu as déjà ${limit} repas repérés à venir. Attends qu'ils soient passés ou supprimes-en un. Tu organises toi-même ? Deviens organisateur.`;
}

/** Everything the app needs to explain the plans (prices come from here only). */
export const plansInfo = () => ({ limits: LIMITS, purchases: PURCHASES, poster_price: POSTER_PRICE });
