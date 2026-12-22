import { Fragment, useEffect, useMemo, useState } from 'react';
import { Bell, Briefcase, ChevronDown, ClipboardList, Clock, Loader2, MapPin, MessageCircle, Pin, Plus, Search, SearchX, SlidersHorizontal, UtensilsCrossed, WifiOff } from 'lucide-react';
import AdSlot from '../components/AdSlot';
import EventCard from '../components/EventCard';
import { Chip, EmptyState, IconButton, PrimaryButton, SkeletonCard, Tag, cx } from '../components/ui';
import { useEvents } from '../lib/api';
import { useAuth } from '../lib/auth';
import { lastSeenChatId, unreadCount, useChatMessages } from '../lib/chat';
import { lastSeenNotification, unreadNotifications, useNotifications } from '../lib/notifications';
import { MY_ID } from '../lib/me';
import {
  CATEGORIES,
  DEFAULT_FILTERS,
  activeFilterCount,
  applyFilters,
  eventImage,
  formatTime,
  nowBadge,
  rankToday,
  splitFeed,
  type CategoryId,
  type Coords,
  type EventSummary,
  type Filters,
} from '../lib/events';
import { AD_EVERY, adAfter } from '../lib/ads';
import { placeName, whereLabel } from '../lib/cities';
import { useLocation } from '../lib/location';

export interface FeedProps {
  filters: Filters;
  setFilters: (f: Filters) => void;
  onOpenFilters: () => void;
  onOpenEvent: (id: number) => void;
}

/** New community messages since the last visit, polled gently in the background. */
function useUnreadChat(): number {
  const { data } = useChatMessages(30_000);
  const [seen, setSeen] = useState(lastSeenChatId);
  useEffect(() => {
    const sync = () => setSeen(lastSeenChatId());
    window.addEventListener('midounu:chat-seen', sync);
    return () => window.removeEventListener('midounu:chat-seen', sync);
  }, []);
  return unreadCount(data, seen, MY_ID);
}

/** New notifications (mine, my town's alerts, the team's announcements) since the bell was last opened. */
function useUnreadNotifications(city: string): number {
  const { data } = useNotifications(city);
  const [seen, setSeen] = useState(lastSeenNotification);
  useEffect(() => {
    const sync = () => setSeen(lastSeenNotification());
    window.addEventListener('midounu:notif-seen', sync);
    return () => window.removeEventListener('midounu:notif-seen', sync);
  }, []);
  return unreadNotifications(data, seen);
}

/** Quick category chips share the `types` filter with the Filters sheet. */
export function CategoryChips({ filters, setFilters, compact }: Pick<FeedProps, 'filters' | 'setFilters'> & { compact?: boolean }) {
  const select = (id: CategoryId | null) => setFilters({ ...filters, types: id ? [id] : [] });
  const single = filters.types.length === 1 ? filters.types[0] : null;
  return (
    <div className="flex items-center gap-gutter-sm overflow-x-auto no-scrollbar -mx-page-margin px-page-margin pb-gutter-xs" aria-label="Catégories">
      <Chip active={filters.types.length === 0} onClick={() => select(null)} className={compact ? 'min-h-[36px] shadow-sm' : ''}>
        Tout
      </Chip>
      {CATEGORIES.map((c) => (
        <Chip key={c.id} icon={compact ? undefined : c.icon} active={single === c.id} onClick={() => select(single === c.id ? null : c.id)} className={compact ? 'min-h-[36px] shadow-sm' : ''}>
          {c.plural}
        </Chip>
      ))}
    </div>
  );
}

/** Current time, refreshed every minute and when the tab becomes visible again. */
function useNow(intervalMs = 60_000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const tick = () => setNow(new Date());
    const id = window.setInterval(tick, intervalMs);
    const onVisible = () => document.visibilityState === 'visible' && tick();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [intervalMs]);
  return now;
}

/** Compact card for the horizontal « En ce moment » strip. */
function NowCard({ event, from, now, onOpen }: { event: EventSummary; from: Coords; now: Date; onOpen: (id: number) => void }) {
  const badge = nowBadge(event, now);
  const km = whereLabel(event, from);
  return (
    <button
      type="button"
      onClick={() => onOpen(event.id)}
      className="snap-start shrink-0 w-[260px] text-left bg-surface-container-lowest rounded-xl p-gutter-sm shadow-card border border-surface-container flex flex-col gap-gutter-sm active:scale-[0.99] transition duration-120 ease-state hover:shadow-float"
    >
      <div className="relative w-full h-[120px] rounded-md overflow-hidden bg-surface-container">
        <img src={eventImage(event)} alt="" loading="lazy" className="w-full h-full object-cover" />
        <div className="absolute inset-x-gutter-sm top-gutter-sm flex flex-wrap items-start justify-between gap-gutter-xs">
          <span
            className={cx(
              'inline-flex items-center gap-gutter-xs px-gutter-sm py-[2px] rounded-full font-label text-label-md shadow-sm',
              badge.live ? 'bg-success text-on-success' : 'bg-secondary-container text-on-secondary-container',
            )}
          >
            {badge.live && <span className="w-1.5 h-1.5 rounded-full bg-on-success animate-pulse" aria-hidden />}
            {badge.label}
          </span>
          {km && (
            <Tag tone="white" className="ml-auto tabular-nums">
              {km}
            </Tag>
          )}
        </div>
        {Boolean(Number(event.registration_required)) && (
          <Tag tone="white" className="absolute bottom-gutter-sm left-gutter-sm">
            <ClipboardList size={14} aria-hidden />
            Sur inscription
          </Tag>
        )}
      </div>
      <div className="flex flex-col gap-gutter-xs px-gutter-xs pb-gutter-xs">
        <h3 className="font-title text-title-md text-on-surface line-clamp-2">{event.name}</h3>
        <p className="flex items-center gap-gutter-xs text-on-surface-variant font-body text-body-sm min-w-0">
          <Clock size={14} className="text-primary shrink-0" aria-hidden />
          <span className="truncate">
            {formatTime(event)} · {event.location}
          </span>
        </p>
      </div>
    </button>
  );
}

export default function HomeFeed({
  filters,
  setFilters,
  onOpenFilters,
  onOpenEvent,
  onShare,
  onOpenChat,
  onOpenOrganizer,
  onOpenCity,
  onOpenNotifications,
  onOpenOffers,
}: FeedProps & { onShare: () => void; onOpenChat: () => void; onOpenOrganizer: () => void; onOpenCity: () => void; onOpenNotifications: () => void; onOpenOffers: () => void }) {
  const { user } = useAuth();
  const isOrganizer = Boolean(user && (user.organizer || user.account_type === 'organizer'));
  const { data: events, isLoading, isError, refetch } = useEvents();
  const unread = useUnreadChat();
  const loc = useLocation();
  const unreadBell = useUnreadNotifications(loc.city.id);
  const now = useNow();
  const visible = useMemo(() => applyFilters(events ?? [], filters, loc.coords, now), [events, filters, loc.coords, now]);
  const nActive = activeFilterCount(filters);
  // Paid « Épinglé » events go first, in green, and are not repeated in the days below.
  const pinned = useMemo(() => visible.filter((e) => Boolean(Number(e.featured))), [visible]);
  const { today, later } = useMemo(() => {
    const split = splitFeed(
      visible.filter((e) => !Number(e.featured)),
      now,
    );
    return { today: rankToday(split.today, now), later: split.later };
  }, [visible, now]);
  const laterCount = later.reduce((n, g) => n + g.items.length, 0);
  // The pinned events also take the « À la une » slots of the list, in turn.
  const featured = pinned;

  return (
    <div className="flex flex-col min-h-full">
      <header className="sticky top-0 z-30 bg-surface/95 backdrop-blur px-page-margin pt-gutter-lg pb-gutter-md flex flex-col gap-gutter-md">
        <div className="flex items-center justify-between gap-gutter-sm">
          <button type="button" onClick={onOpenCity} aria-label={`Ta ville : ${loc.isReal ? placeName(loc.coords) : loc.city.name}. Changer`} className="flex items-center gap-gutter-sm min-h-[44px] pr-gutter-sm rounded-full hover:bg-surface-container-low text-left min-w-0 flex-1">
            <span className="w-10 h-10 shrink-0 rounded-full bg-secondary-container text-on-secondary-container flex items-center justify-center">
              {loc.status === 'locating' ? <Loader2 size={20} className="animate-spin" aria-hidden /> : <MapPin size={20} aria-hidden />}
            </span>
            <span className="flex flex-col items-start min-w-0">
              <span className="font-label text-label-md text-on-surface-variant">{loc.isReal ? 'Ta zone' : 'Ta ville'}</span>
              <span className="flex items-center gap-gutter-xs font-title text-title-md text-on-surface max-w-full">
                {/* Long names (« Près de Niamtougou ») end with « … » instead of running under the buttons. */}
                <span className="truncate">{loc.isReal ? placeName(loc.coords) : `${loc.city.name}, Togo`}</span>
                <ChevronDown size={16} className="shrink-0" aria-hidden />
              </span>
            </span>
          </button>
          <div className="flex items-center gap-gutter-sm shrink-0">
            <IconButton
              label={unread ? `Communauté, ${unread} nouveau${unread > 1 ? 'x' : ''} message${unread > 1 ? 's' : ''}` : 'Communauté'}
              icon={MessageCircle}
              badge={unread ? Math.min(unread, 99) : undefined}
              onClick={onOpenChat}
            />
            <IconButton
              label={unreadBell ? `Notifications, ${unreadBell} nouvelle${unreadBell > 1 ? 's' : ''}` : 'Notifications'}
              icon={Bell}
              badge={unreadBell ? Math.min(unreadBell, 99) : undefined}
              onClick={onOpenNotifications}
            />
            <IconButton label="Filtres" icon={SlidersHorizontal} badge={nActive || undefined} onClick={onOpenFilters} />
          </div>
        </div>

        <label className="relative flex items-center">
          <Search size={19} className="text-on-surface-variant absolute left-gutter-lg pointer-events-none" aria-hidden />
          <span className="sr-only">Rechercher</span>
          <input
            type="search"
            value={filters.search}
            onChange={(e) => setFilters({ ...filters, search: e.target.value })}
            placeholder="Jollof, DevFest, Kara…"
            className="w-full min-h-[48px] pl-11 pr-gutter-lg rounded-full bg-surface-container-lowest text-on-surface placeholder:text-on-surface-variant border border-outline-variant focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary-container font-body text-body-md"
          />
        </label>

        <CategoryChips filters={filters} setFilters={setFilters} />
      </header>

      <div className="px-page-margin pb-gutter-xl flex flex-col gap-gutter-lg">
        {isOrganizer && (
          <section aria-label="Espace organisateur" className="flex items-center gap-gutter-sm rounded-xl p-gutter-sm pl-gutter-md bg-secondary-container">
            <button type="button" onClick={onOpenOrganizer} className="flex-1 min-w-0 flex items-center gap-gutter-sm min-h-[48px] text-left">
              <span className="w-10 h-10 shrink-0 rounded-full bg-surface-container-lowest text-primary flex items-center justify-center">
                <Briefcase size={20} aria-hidden />
              </span>
              <span className="flex flex-col min-w-0">
                <span className="font-title text-title-md text-on-secondary-container">Espace organisateur</span>
                <span className="font-body text-body-sm text-on-secondary-container/80 truncate">Gérer mes événements</span>
              </span>
            </button>
            <button type="button" onClick={onShare} className="shrink-0 inline-flex items-center gap-1.5 min-h-[44px] px-gutter-md rounded-full bg-primary text-on-primary font-label text-label-md active:scale-[0.97]">
              <Plus size={18} aria-hidden /> Créer
            </button>
          </section>
        )}

        <div className="flex items-baseline justify-between">
          <h1 className="font-headline text-headline-lg-mobile text-on-surface">À manger près de toi</h1>
          {!isLoading && !isError && (
            <span className="font-label text-label-md text-on-surface-variant tabular-nums">
              {visible.length} {visible.length > 1 ? 'événements' : 'événement'}
            </span>
          )}
        </div>

        {isLoading ? (
          <>
            <SkeletonCard />
            <SkeletonCard />
          </>
        ) : isError ? (
          <EmptyState
            icon={WifiOff}
            title="Connexion impossible"
            text="On n'arrive pas à charger les événements. Vérifie ta connexion et réessaie."
            action={
              <PrimaryButton className="w-auto min-h-[44px]" onClick={() => refetch()}>
                Réessayer
              </PrimaryButton>
            }
          />
        ) : visible.length === 0 ? (
          (events?.length ?? 0) > 0 && (nActive > 0 || filters.search) ? (
            <EmptyState
              icon={SearchX}
              title="Rien ne correspond pour l'instant"
              text="Aucun événement ne correspond à tes filtres. Élargis la distance ou retire une catégorie."
              action={
                <PrimaryButton className="w-auto min-h-[44px]" onClick={() => setFilters(DEFAULT_FILTERS)}>
                  Voir tout le Togo
                </PrimaryButton>
              }
            />
          ) : (
            <EmptyState
              icon={UtensilsCrossed}
              title="Pas encore de repas prévu"
              text="Tu connais une fête, un event tech ou un repas partagé où on mange gratuitement ? Préviens la communauté !"
              action={
                <PrimaryButton icon={Plus} className="w-auto min-h-[44px]" onClick={onShare}>
                  Partager un événement
                </PrimaryButton>
              }
            />
          )
        ) : (
          <>
            {pinned.length > 0 && (
              <section aria-labelledby="pinned-title" className="flex flex-col gap-gutter-md">
                <h2 id="pinned-title" className="flex items-center gap-gutter-xs font-title text-title-lg text-on-surface">
                  <Pin size={18} className="text-success" aria-hidden />
                  Épinglés
                </h2>
                {pinned.map((e) => (
                  <EventCard key={e.id} event={e} from={loc.coords} onOpen={onOpenEvent} headingLevel={3} pinned />
                ))}
              </section>
            )}
            {today.length > 0 && (
              <section aria-labelledby="now-title" className="flex flex-col gap-gutter-md">
                <div className="flex items-baseline justify-between">
                  <h2 id="now-title" className="font-title text-title-lg text-on-surface">
                    En ce moment
                  </h2>
                  <span className="font-label text-label-md text-on-surface-variant tabular-nums">{today.length} aujourd'hui</span>
                </div>
                <div className="flex gap-gutter-md overflow-x-auto no-scrollbar snap-x snap-mandatory -mx-page-margin px-page-margin pb-gutter-xs scroll-px-page-margin">
                  {today.map((e) => (
                    <NowCard key={e.id} event={e} from={loc.coords} now={now} onOpen={onOpenEvent} />
                  ))}
                </div>
              </section>
            )}
            {later.length > 0 && (
              <section aria-labelledby="soon-title" className="flex flex-col gap-gutter-md">
                <h2 id="soon-title" className="font-title text-title-lg text-on-surface">
                  Bientôt
                </h2>
                {later.map((day, d) => {
                  // Position of this day's first card in the whole « Bientôt » list (ads count across days).
                  const start = later.slice(0, d).reduce((n, g) => n + g.items.length, 0);
                  return (
                    <div key={day.key} className="flex flex-col gap-gutter-md">
                      <h3 className="font-label text-label-md text-on-surface-variant">{day.label}</h3>
                      {day.items.map((e, i) => (
                        <Fragment key={e.id}>
                          <EventCard event={e} from={loc.coords} onOpen={onOpenEvent} headingLevel={4} />
                          {adAfter(start + i, laterCount) && (
                            <AdSlot
                              slot={`accueil-${(start + i + 1) / AD_EVERY}`}
                              event={featured.length ? featured[((start + i + 1) / AD_EVERY - 1) % featured.length] : undefined}
                              from={loc.coords}
                              onOpen={onOpenEvent}
                              onOpenOffers={onOpenOffers}
                            />
                          )}
                        </Fragment>
                      ))}
                    </div>
                  );
                })}
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}
