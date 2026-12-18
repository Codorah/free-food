import { addDays, differenceInCalendarDays, differenceInMinutes, format, isSameDay, startOfDay } from 'date-fns';
import { fr } from 'date-fns/locale';
import { GraduationCap, HandHeart, Laptop, PartyPopper, type LucideIcon } from 'lucide-react';
import type { Reaction } from './community';

export type Certainty = 'confirmed' | 'probable' | 'unknown';

export interface EventSummary {
  id: number;
  name: string;
  location: string;
  latitude: number | null;
  longitude: number | null;
  date: string; // YYYY-MM-DD
  time: string | null; // HH:mm
  type: string | null;
  food_certainty: Certainty;
  description: string | null;
  poster_url: string | null;
  reporter_email: string | null;
  created_at: string;
  participant_count: number;
  comment_count?: number;
  is_going?: number | boolean;
  /** Boosted by its organizer, or put forward by the admin. */
  featured?: number | boolean;
  /** Shared by a validated organizer. */
  host_organizer?: number | boolean | null;
  /** Free, but you must sign up before coming. */
  registration_required?: number | boolean;
  registration_url?: string | null;
  registration_info?: string | null;
  registration_deadline?: string | null; // YYYY-MM-DD
}

export interface EventComment {
  id: number;
  event_id: number;
  user_email: string;
  /** Pseudo of the account, or null for anonymous history. */
  user_name: string | null;
  content: string;
  created_at: string;
  reactions?: Reaction[];
}

export interface EventDetail extends EventSummary {
  host_name?: string | null;
  participants: { user_email: string; user_name: string | null }[];
  comments: EventComment[];
}

/* ---------- Categories ---------- */

export type CategoryId = 'tech' | 'fete' | 'campus' | 'communaute';

export interface Category {
  id: CategoryId;
  label: string; // stored in `type`
  plural: string;
  icon: LucideIcon;
  image: string;
}

export const CATEGORIES: Category[] = [
  { id: 'tech', label: 'Event tech', plural: 'Tech', icon: Laptop, image: '/images/event_tech.jpg' },
  { id: 'fete', label: 'Fête', plural: 'Fêtes', icon: PartyPopper, image: '/images/event_party.jpg' },
  { id: 'campus', label: 'Campus', plural: 'Campus', icon: GraduationCap, image: '/images/event_campus.jpg' },
  { id: 'communaute', label: 'Communauté', plural: 'Repas partagés', icon: HandHeart, image: '/images/onboarding_hero.jpg' },
];

const normalize = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function categoryOf(type: string | null | undefined): Category {
  const t = normalize(type ?? '');
  const find = (id: CategoryId) => CATEGORIES.find((c) => c.id === id)!;
  if (/tech|conf|hackathon|meetup|devfest|atelier|workshop|startup/.test(t)) return find('tech');
  // « Mariage » n'est plus une catégorie : les mariages déjà publiés sont rangés avec les fêtes.
  if (/fete|party|anniv|soiree|concert|bapteme|mariage|wedding|dot|noce/.test(t)) return find('fete');
  if (/campus|univ|etudiant|ecole|lycee/.test(t)) return find('campus');
  return find('communaute');
}

export const eventImage = (e: Pick<EventSummary, 'poster_url' | 'type'>) =>
  e.poster_url || categoryOf(e.type).image;

/* ---------- Registration ---------- */

export interface Registration {
  url: string | null;
  info: string | null;
  /** "ven. 18 déc." (read inside a sentence), or null when there is no deadline. */
  deadline: string | null;
  /** The deadline has passed (it is included: the whole day is still open). */
  closed: boolean;
}

type WithRegistration = Pick<EventSummary, 'registration_required' | 'registration_url' | 'registration_info' | 'registration_deadline'>;

/** « forms.gle/abc » or « wa.me/228… » → https://…; anything else is kept as typed (the server checks it). */
export const toLink = (raw: string) => {
  const s = raw.trim();
  return s && !/^[a-z][a-z0-9+.-]*:/i.test(s) && /^[\w-]+(\.[\w-]+)+(\/|$)/.test(s) ? `https://${s}` : s;
};
export const isWebLink = (s: string) => /^https?:\/\/[\w-]+(\.[\w-]+)+(:\d+)?(\/\S*)?$/i.test(s);

export function registrationOf(e: WithRegistration, now = new Date()): Registration | null {
  if (!e.registration_required) return null;
  const dl = e.registration_deadline ? eventDate({ date: e.registration_deadline, time: '00:00' }) : null;
  return {
    url: e.registration_url || null,
    info: e.registration_info || null,
    deadline: dl ? format(dl, 'EEE d MMM', { locale: fr }) : null,
    closed: dl != null && differenceInCalendarDays(dl, now) < 0,
  };
}

/* ---------- Food certainty ---------- */

export const CERTAINTY: Record<Certainty, { label: string; hint: string; dot: string; text: string }> = {
  confirmed: { label: 'Confirmé', hint: 'Je vois la nourriture', dot: 'bg-success', text: 'text-success' },
  probable: { label: 'Probable', hint: "On m'a dit qu'il y en a", dot: 'bg-warm-yellow', text: 'text-secondary' },
  unknown: { label: 'À vérifier', hint: 'Pas encore sûr', dot: 'bg-outline', text: 'text-on-surface-variant' },
};

export const certaintyOf = (c: string | null | undefined) => CERTAINTY[(c as Certainty) in CERTAINTY ? (c as Certainty) : 'unknown'];

/* ---------- Dates ---------- */

export function eventDate(e: Pick<EventSummary, 'date' | 'time'>): Date {
  const [y, m, d] = e.date.split('-').map(Number);
  const [hh, mm] = (e.time || '12:00').split(':').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, hh || 0, mm || 0);
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export const formatTime = (e: Pick<EventSummary, 'time'>) => (e.time || '12:00').slice(0, 5).replace(':', 'h');

/** "Ce soir · 19h30", "Demain · 13h00", "Sam. 19 déc. · 18h00" */
export function formatWhen(e: Pick<EventSummary, 'date' | 'time'>, now = new Date()): string {
  const d = eventDate(e);
  const diff = differenceInCalendarDays(d, now);
  const time = formatTime(e);
  if (diff === 0) return `${d.getHours() >= 17 ? 'Ce soir' : "Aujourd'hui"} · ${time}`;
  if (diff === 1) return `Demain · ${time}`;
  if (diff === -1) return `Hier · ${time}`;
  return `${cap(format(d, 'EEE d MMM', { locale: fr }))} · ${time}`;
}

/** "Samedi 19 décembre" */
export const formatDayHeading = (d: Date) => cap(format(d, 'EEEE d MMMM', { locale: fr }));

export const isPastDay = (e: Pick<EventSummary, 'date' | 'time'>, now = new Date()) =>
  differenceInCalendarDays(eventDate(e), now) < 0;

export const sortByDate = <T extends Pick<EventSummary, 'date' | 'time'>>(list: T[]) =>
  [...list].sort((a, b) => eventDate(a).getTime() - eventDate(b).getTime());

/** Seuil après le début pendant lequel un événement reste « En cours ». */
const LIVE_MINUTES = 180;

/** Badge horaire pour un événement du jour : "En cours", "Dans 45 min", "Dans 2 h"… */
export function nowBadge(
  e: Pick<EventSummary, 'date' | 'time'>,
  now = new Date(),
): { label: string; live: boolean } {
  const m = differenceInMinutes(eventDate(e), now);
  if (m <= 0 && m > -LIVE_MINUTES) return { label: 'En cours', live: true };
  if (m <= -LIVE_MINUTES) return { label: "Plus tôt aujourd'hui", live: false };
  if (m < 60) return { label: `Dans ${m} min`, live: false };
  return { label: `Dans ${Math.floor(m / 60)} h`, live: false };
}

/** Today's events with what is live first, then upcoming, then earlier ones (stable). */
export function rankToday<T extends Pick<EventSummary, 'date' | 'time'>>(events: T[], now = new Date()): T[] {
  const rank = (e: T) => {
    const m = differenceInMinutes(eventDate(e), now);
    return m <= 0 && m > -LIVE_MINUTES ? 0 : m > 0 ? 1 : 2;
  };
  return events
    .map((e, i) => ({ e, i, r: rank(e) }))
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .map((x) => x.e);
}

export interface FeedDay<T> {
  key: string;
  label: string;
  items: T[];
}

/** Sépare une liste déjà filtrée et triée en « aujourd'hui » et jours suivants. */
export function splitFeed<T extends Pick<EventSummary, 'date' | 'time'>>(
  events: T[],
  now = new Date(),
): { today: T[]; later: FeedDay<T>[] } {
  const today: T[] = [];
  const later: FeedDay<T>[] = [];
  for (const e of events) {
    const diff = differenceInCalendarDays(eventDate(e), now);
    if (diff === 0) {
      today.push(e);
      continue;
    }
    let day = later.find((d) => d.key === e.date);
    if (!day) {
      day = { key: e.date, label: diff === 1 ? 'Demain' : formatDayHeading(eventDate(e)), items: [] };
      later.push(day);
    }
    day.items.push(e);
  }
  return { today, later };
}

/* ---------- Distance ---------- */

export interface Coords {
  lat: number;
  lng: number;
}

export const LOME_CENTER: Coords = { lat: 6.1375, lng: 1.2123 };

export function distanceKm(a: Coords, b: Coords): number {
  const R = 6371;
  const toRad = (x: number) => (x * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export const eventCoords = (e: Pick<EventSummary, 'latitude' | 'longitude'>): Coords | null =>
  e.latitude != null && e.longitude != null ? { lat: e.latitude, lng: e.longitude } : null;

export function eventDistance(e: Pick<EventSummary, 'latitude' | 'longitude'>, from: Coords): number | null {
  const c = eventCoords(e);
  return c ? distanceKm(from, c) : null;
}

export function formatKm(km: number | null): string | null {
  if (km == null) return null;
  if (km < 1) return `${Math.max(100, Math.round(km * 10) * 100)} m`;
  return `${km.toLocaleString('fr-FR', { maximumFractionDigits: km < 10 ? 1 : 0 })} km`;
}

/** Rough label for where the user is, from well-known Lomé neighbourhoods. */
const QUARTIERS: (Coords & { name: string })[] = [
  { name: 'Tokoin', lat: 6.15, lng: 1.215 },
  { name: 'Bè', lat: 6.14, lng: 1.235 },
  { name: 'Kodjoviakopé', lat: 6.127, lng: 1.2 },
  { name: 'Nyékonakpoè', lat: 6.131, lng: 1.21 },
  { name: 'Lomé centre', lat: 6.131, lng: 1.222 },
  { name: 'Hédzranawoé', lat: 6.17, lng: 1.24 },
  { name: 'Campus UL', lat: 6.175, lng: 1.213 },
  { name: 'Adidogomé', lat: 6.165, lng: 1.16 },
  { name: 'Agoè', lat: 6.215, lng: 1.205 },
  { name: 'Kégué', lat: 6.183, lng: 1.25 },
  { name: 'Adakpamé', lat: 6.19, lng: 1.27 },
  { name: 'Baguida', lat: 6.157, lng: 1.327 },
];

export function areaName(c: Coords): string {
  let best = QUARTIERS[0];
  let bestD = Infinity;
  for (const q of QUARTIERS) {
    const d = distanceKm(c, q);
    if (d < bestD) {
      bestD = d;
      best = q;
    }
  }
  return bestD < 6 ? `${best.name}, Lomé` : 'Autour de moi';
}

/* ---------- Filters ---------- */

export type When = 'any' | 'today' | 'tomorrow' | 'weekend' | 'week';

export const WHEN_OPTIONS: { id: When; label: string }[] = [
  { id: 'any', label: 'Tout' },
  { id: 'today', label: "Aujourd'hui" },
  { id: 'tomorrow', label: 'Demain' },
  { id: 'weekend', label: 'Ce week-end' },
  { id: 'week', label: 'Cette semaine' },
];

export const MAX_KM = 25; // slider maximum = no distance limit

export interface Filters {
  search: string;
  when: When;
  maxKm: number;
  types: CategoryId[];
}

export const DEFAULT_FILTERS: Filters = { search: '', when: 'any', maxKm: MAX_KM, types: [] };

export const activeFilterCount = (f: Filters) =>
  (f.when !== 'any' ? 1 : 0) + (f.maxKm < MAX_KM ? 1 : 0) + (f.types.length > 0 ? 1 : 0);

function matchesWhen(d: Date, when: When, now: Date): boolean {
  const today = startOfDay(now);
  switch (when) {
    case 'any':
      return true;
    case 'today':
      return isSameDay(d, today);
    case 'tomorrow':
      return isSameDay(d, addDays(today, 1));
    case 'weekend': {
      const dow = today.getDay(); // 0 = dimanche
      const sat = dow === 0 ? addDays(today, -1) : addDays(today, 6 - dow);
      return isSameDay(d, sat) || isSameDay(d, addDays(sat, 1));
    }
    case 'week': {
      const diff = differenceInCalendarDays(d, today);
      return diff >= 0 && diff < 7;
    }
  }
}

export function applyFilters<T extends EventSummary>(events: T[], f: Filters, from: Coords, now = new Date()): T[] {
  const q = normalize(f.search.trim());
  return sortByDate(
    events.filter((e) => {
      if (isPastDay(e, now)) return false;
      if (q && !normalize(`${e.name} ${e.location} ${e.type ?? ''} ${e.description ?? ''}`).includes(q)) return false;
      if (f.types.length && !f.types.includes(categoryOf(e.type).id)) return false;
      if (!matchesWhen(eventDate(e), f.when, now)) return false;
      if (f.maxKm < MAX_KM) {
        const d = eventDistance(e, from);
        if (d == null || d > f.maxKm) return false;
      }
      return true;
    }),
  );
}
