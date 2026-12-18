import { useMemo, useState } from 'react';
import { ArrowRight, LocateFixed, Loader2, Search, SlidersHorizontal } from 'lucide-react';
import toast from 'react-hot-toast';
import { EventsMap, type FlyTarget } from '../components/AppMap';
import { goingLabel } from '../components/EventCard';
import { IconButton, Tag } from '../components/ui';
import { useEvents } from '../lib/api';
import { whereLabel } from '../lib/cities';
import { activeFilterCount, applyFilters, categoryOf, eventCoords, eventDistance, eventImage, formatWhen, type Coords } from '../lib/events';
import { useLocation } from '../lib/location';
import { CategoryChips, type FeedProps } from './HomeFeed';

export default function MapScreen({ filters, setFilters, onOpenFilters, onOpenEvent }: FeedProps) {
  const { data: events } = useEvents();
  const loc = useLocation();
  const visible = useMemo(() => applyFilters(events ?? [], filters, loc.coords).filter((e) => eventCoords(e)), [events, filters, loc.coords]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [flyTarget, setFlyTarget] = useState<FlyTarget | null>(null);

  // Default selection: the closest visible event.
  const selected = useMemo(() => {
    const explicit = visible.find((e) => e.id === selectedId);
    if (explicit) return explicit;
    return [...visible].sort((a, b) => (eventDistance(a, loc.coords) ?? 1e9) - (eventDistance(b, loc.coords) ?? 1e9))[0] ?? null;
  }, [visible, selectedId, loc.coords]);

  const locateMe = async () => {
    const c = await loc.locate();
    if (c) setFlyTarget({ coords: c, zoom: 14, key: Date.now() });
    else toast.error("Impossible d'accéder à ta position.");
  };

  const select = (id: number) => {
    setSelectedId(id);
    const e = visible.find((v) => v.id === id);
    const c = e && eventCoords(e);
    if (c) setFlyTarget({ coords: c, zoom: 15, key: Date.now() });
  };

  return (
    <div className="relative isolate h-full w-full overflow-hidden bg-surface-container-low">
      <EventsMap
        center={loc.coords}
        userLocation={loc.isReal ? loc.coords : null}
        events={visible}
        selectedId={selected?.id ?? null}
        flyTarget={flyTarget}
        onSelect={select}
      />

      <header className="absolute top-0 inset-x-0 z-[500] px-page-margin pt-gutter-lg flex flex-col gap-gutter-md pointer-events-none">
        <div className="flex items-center gap-gutter-sm pointer-events-auto">
          <label className="relative flex-1 flex items-center">
            <Search size={19} className="text-on-surface-variant absolute left-gutter-lg pointer-events-none" aria-hidden />
            <span className="sr-only">Rechercher sur la carte</span>
            <input
              type="search"
              value={filters.search}
              onChange={(e) => setFilters({ ...filters, search: e.target.value })}
              placeholder="Chercher au Togo…"
              className="w-full min-h-[48px] pl-11 pr-gutter-lg rounded-full bg-surface-container-lowest text-on-surface placeholder:text-on-surface-variant border border-outline-variant shadow-card focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary-container font-body text-body-md"
            />
          </label>
          <IconButton label="Filtres" icon={SlidersHorizontal} badge={activeFilterCount(filters) || undefined} onClick={onOpenFilters} className="w-12 h-12 shadow-card" />
        </div>
        <div className="pointer-events-auto">
          <CategoryChips filters={filters} setFilters={setFilters} compact />
        </div>
      </header>

      <div className="absolute bottom-gutter-lg inset-x-page-margin z-[500] flex flex-col items-end gap-gutter-md">
        <IconButton label="Centrer sur ma position" icon={loc.status === 'locating' ? Loader2 : LocateFixed} onClick={locateMe} className={`shadow-float text-primary ${loc.status === 'locating' ? '[&>svg]:animate-spin' : ''}`} />

        {selected ? (
          <article className="w-full bg-surface-container-lowest rounded-xl p-gutter-md shadow-float border border-surface-container flex items-center gap-gutter-md">
            <img src={eventImage(selected)} alt="" className="w-24 h-24 rounded-md object-cover shrink-0" />
            <div className="flex-1 min-w-0 flex flex-col gap-gutter-xs">
              <div className="flex items-center justify-between gap-gutter-xs">
                <Tag className="shadow-none px-gutter-sm">{categoryOf(selected.type).label}</Tag>
                <span className="font-label text-label-md text-on-surface-variant tabular-nums">{whereLabel(selected, loc.coords)}</span>
              </div>
              <h2 className="font-title text-title-md text-on-surface truncate">{selected.name}</h2>
              <p className="font-body text-body-sm text-on-surface-variant truncate">
                {formatWhen(selected)} · {Number(selected.registration_required) ? 'Sur inscription' : goingLabel(Number(selected.participant_count) || 0)}
              </p>
              <button type="button" onClick={() => onOpenEvent(selected.id)} className="self-start inline-flex items-center gap-gutter-xs text-primary font-label text-label-md min-h-[44px] hover:underline underline-offset-2">
                Voir les détails
                <ArrowRight size={15} aria-hidden />
              </button>
            </div>
          </article>
        ) : (
          <div className="w-full bg-surface-container-lowest rounded-xl p-gutter-lg shadow-float border border-surface-container font-body text-body-md text-on-surface-variant text-center">
            {events?.length ? 'Aucun événement à afficher avec ces filtres.' : 'Aucun événement sur la carte pour le moment.'}
          </div>
        )}
      </div>
    </div>
  );
}
