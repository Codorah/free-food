import { useQuery } from '@tanstack/react-query';
import { request } from './api';
import type { Offer, OfferKey } from './offers';

export interface OrgEvent {
  id: number;
  name: string;
  date: string;
  time: string | null;
  location: string;
  type: string | null;
  latitude: number | null;
  longitude: number | null;
  poster_url: string | null;
  /** 1 once a studio poster was paid for this event: changing it again is free. */
  studio_poster: number;
  view_count: number;
  featured_until: number | null;
  participant_count: number;
  comment_count: number;
}
export interface BoostRow {
  id: number;
  event_id: number;
  event_name: string;
  offer: string;
  amount: number;
  days: number;
  city: string | null;
  posters: number;
  status: 'pending' | 'approved' | 'refused';
}
export type PurchaseKey = 'pro' | 'poster' | 'poster_pack';
export interface PurchaseItem {
  label: string;
  amount: number;
  days: number;
  posters: number;
}
export interface PurchaseRow {
  id: number;
  item: PurchaseKey;
  amount: number;
  status: 'pending' | 'approved' | 'refused';
  created_at: string;
}
export interface Plan {
  pro: boolean;
  pro_until: number | null;
  poster_credits: number;
  /** « Épinglé + Alerte » included with Pro, not used yet. */
  alert_credits: number;
  upcoming: number;
  /** null = no limit (Pro). */
  upcoming_limit: number | null;
  limits: { member_upcoming: number; organizer_upcoming: number; free_posters: number };
}
export interface OrganizerMe {
  role: 'user' | 'organizer';
  account_type: 'user' | 'organizer';
  request: { org_name: string; kind: string | null; status: 'pending' | 'approved' | 'refused'; created_at: string } | null;
  events: OrgEvent[];
  boosts: BoostRow[];
  offers: Record<OfferKey, Offer>;
  /** Every offer name, old ones included, for the history. */
  offer_labels: Record<string, string>;
  purchases: PurchaseRow[];
  prices: Record<PurchaseKey, PurchaseItem>;
  poster_price: number;
  plan: Plan;
  payment_number: string | null;
  /** Accounts on the app: who can see a pinned event. */
  members: number;
}

/** My space: events, pins, plan and purchases. Shared by the organizer space and the « Publier » screen. */
export function useOrganizer(enabled = true) {
  return useQuery({ queryKey: ['organizer'], queryFn: () => request<OrganizerMe>('/api/organizer/me'), enabled });
}

/** Full = the free limit is reached (members 2, organizers 3, Pro never). */
export const isFull = (plan: Plan | undefined) => !!plan && plan.upcoming_limit !== null && plan.upcoming >= plan.upcoming_limit;

/** Can a studio poster be saved for this event right now? */
export const canSavePoster = (plan: Plan, e: Pick<OrgEvent, 'studio_poster'>) => plan.pro || Number(e.studio_poster) === 1 || plan.poster_credits > 0;
