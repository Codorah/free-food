import { useMemo } from 'react';
import { Bell, ChevronDown, Loader2, MapPin, Plus, Search, SearchX, SlidersHorizontal, UtensilsCrossed, WifiOff } from 'lucide-react';
import toast from 'react-hot-toast';
import EventCard from '../components/EventCard';
import { Chip, EmptyState, IconButton, PrimaryButton, SkeletonCard } from '../components/ui';
import { useEvents } from '../lib/api';
import { CATEGORIES, DEFAULT_FILTERS, activeFilterCount, applyFilters, areaName, type CategoryId, type Filters } from '../lib/events';
import { useLocation } from '../lib/location';

export interface FeedProps {
  filters: Filters;
  setFilters: (f: Filters) => void;
  onOpenFilters: () => void;
  onOpenEvent: (id: number) => void;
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

export default function HomeFeed({ filters, setFilters, onOpenFilters, onOpenEvent, onShare }: FeedProps & { onShare: () => void }) {
  const { data: events, isLoading, isError, refetch } = useEvents();
  const loc = useLocation();
  const visible = useMemo(() => applyFilters(events ?? [], filters, loc.coords), [events, filters, loc.coords]);
  const nActive = activeFilterCount(filters);

  const askLocation = async () => {
    const c = await loc.locate();
    if (!c) toast.error("Impossible d'accéder à ta position. Vérifie les autorisations du navigateur.");
  };

  return (
    <div className="flex flex-col min-h-full">
      <header className="sticky top-0 z-30 bg-surface/95 backdrop-blur px-page-margin pt-gutter-lg pb-gutter-md flex flex-col gap-gutter-md">
        <div className="flex items-center justify-between gap-gutter-sm">
          <button type="button" onClick={askLocation} className="flex items-center gap-gutter-sm min-h-[44px] pr-gutter-sm rounded-full hover:bg-surface-container-low text-left min-w-0">
            <span className="w-10 h-10 shrink-0 rounded-full bg-secondary-container text-on-secondary-container flex items-center justify-center">
              {loc.status === 'locating' ? <Loader2 size={20} className="animate-spin" aria-hidden /> : <MapPin size={20} aria-hidden />}
            </span>
            <span className="flex flex-col items-start min-w-0">
              <span className="font-label text-label-md text-on-surface-variant">{loc.isReal ? 'Ta zone' : 'Touche pour te localiser'}</span>
              <span className="flex items-center gap-gutter-xs font-title text-title-md text-on-surface truncate">
                {loc.isReal ? areaName(loc.coords) : 'Lomé, Togo'}
                <ChevronDown size={16} aria-hidden />
              </span>
            </span>
          </button>
          <div className="flex items-center gap-gutter-sm">
            <IconButton label="Notifications" icon={Bell} onClick={() => toast('Les notifications arrivent bientôt 🔔')} />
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
            placeholder="Jollof, mariage, Tokoin…"
            className="w-full min-h-[48px] pl-11 pr-gutter-lg rounded-full bg-surface-container-lowest text-on-surface placeholder:text-on-surface-variant border border-outline-variant focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary-container font-body text-body-md"
          />
        </label>

        <CategoryChips filters={filters} setFilters={setFilters} />
      </header>

      <main className="px-page-margin pb-gutter-xl flex flex-col gap-gutter-lg">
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
                  Voir tout Lomé
                </PrimaryButton>
              }
            />
          ) : (
            <EmptyState
              icon={UtensilsCrossed}
              title="Pas encore de repas prévu"
              text="Tu connais un mariage, une fête ou un event tech où on mange gratuitement ? Préviens la communauté !"
              action={
                <PrimaryButton icon={Plus} className="w-auto min-h-[44px]" onClick={onShare}>
                  Partager un événement
                </PrimaryButton>
              }
            />
          )
        ) : (
          <div className="grid grid-cols-1 gap-gutter-lg">
            {visible.map((e) => (
              <EventCard key={e.id} event={e} from={loc.coords} onOpen={onOpenEvent} />
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
