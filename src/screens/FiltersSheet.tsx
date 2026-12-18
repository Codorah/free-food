import { useMemo, useState } from 'react';
import { CalendarDays, LayoutGrid, Navigation, X } from 'lucide-react';
import { motion } from 'motion/react';
import { Chip, IconButton, PrimaryButton, cx } from '../components/ui';
import { useEvents } from '../lib/api';
import { CATEGORIES, DEFAULT_FILTERS, MAX_KM, WHEN_OPTIONS, applyFilters, type CategoryId, type Filters } from '../lib/events';
import { useLocation } from '../lib/location';
import { useDialog } from '../lib/useDialog';

export default function FiltersSheet({ initial, onApply, onClose }: { initial: Filters; onApply: (f: Filters) => void; onClose: () => void }) {
  const [draft, setDraft] = useState<Filters>(initial);
  const { data: events } = useEvents();
  const loc = useLocation();
  const count = useMemo(() => applyFilters(events ?? [], draft, loc.coords).length, [events, draft, loc.coords]);

  const toggleType = (id: CategoryId) =>
    setDraft((d) => ({ ...d, types: d.types.includes(id) ? d.types.filter((t) => t !== id) : [...d.types, id] }));

  const dialogRef = useDialog<HTMLDivElement>(onClose);

  return (
    <motion.div
      ref={dialogRef}
      data-layer
      role="dialog"
      aria-modal="true"
      aria-labelledby="filters-title"
      initial={{ y: '100%' }}
      animate={{ y: 0 }}
      exit={{ y: '100%' }}
      transition={{ duration: 0.24, ease: [0.2, 0, 0, 1] }}
      className="absolute inset-0 z-50 bg-surface flex flex-col outline-none"
    >
      <header className="px-page-margin py-gutter-md border-b border-surface-container flex items-center justify-between">
        <IconButton label="Fermer les filtres" icon={X} onClick={onClose} />
        <h1 id="filters-title" className="font-headline text-headline-sm text-on-surface">
          Filtrer les événements
        </h1>
        <button
          type="button"
          onClick={() => setDraft({ ...DEFAULT_FILTERS, search: draft.search })}
          className="min-h-[44px] px-gutter-md rounded-full text-primary font-label text-label-lg hover:bg-surface-container-low"
        >
          Effacer
        </button>
      </header>

      <div className="flex-1 overflow-y-auto px-page-margin py-gutter-xl flex flex-col gap-section">
        <section className="flex flex-col gap-gutter-md">
          <h2 className="flex items-center gap-gutter-sm font-title text-title-lg text-on-surface">
            <CalendarDays size={20} className="text-primary" aria-hidden />
            Quand
          </h2>
          <div className="flex flex-wrap gap-gutter-sm">
            {WHEN_OPTIONS.map((o) => (
              <Chip key={o.id} active={draft.when === o.id} onClick={() => setDraft({ ...draft, when: o.id })} className="min-h-[44px]">
                {o.label}
              </Chip>
            ))}
          </div>
        </section>

        <section className="flex flex-col gap-gutter-md">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-gutter-sm font-title text-title-lg text-on-surface">
              <Navigation size={20} className="text-primary" aria-hidden />
              Distance
            </h2>
            <span className="font-label text-label-lg text-primary tabular-nums">
              {draft.maxKm >= MAX_KM ? 'Partout' : `Moins de ${draft.maxKm} km`}
            </span>
          </div>
          <div className="bg-surface-container-lowest rounded-xl p-gutter-lg border border-surface-container flex flex-col gap-gutter-md">
            <input
              type="range"
              min={1}
              max={MAX_KM}
              value={draft.maxKm}
              onChange={(e) => setDraft({ ...draft, maxKm: Number(e.target.value) })}
              aria-label="Distance maximale en kilomètres"
              className="w-full accent-primary cursor-pointer"
            />
            <div className="flex items-center justify-between text-on-surface-variant font-body text-body-sm tabular-nums">
              <span>1 km</span>
              <span>10 km</span>
              <span>Partout</span>
            </div>
            {!loc.isReal && (
              <p className="font-body text-body-sm text-on-surface-variant">
                Distance calculée depuis le centre de {loc.city.name}.{' '}
                <button type="button" onClick={() => loc.locate()} className="inline-flex items-center min-h-[44px] text-primary font-label underline-offset-2 hover:underline">
                  Utiliser ma position
                </button>
              </p>
            )}
          </div>
        </section>

        <section className="flex flex-col gap-gutter-md">
          <h2 className="flex items-center gap-gutter-sm font-title text-title-lg text-on-surface">
            <LayoutGrid size={20} className="text-primary" aria-hidden />
            Type d'événement
          </h2>
          <div className="grid grid-cols-2 gap-gutter-sm">
            {CATEGORIES.map((c, i) => {
              const on = draft.types.includes(c.id);
              return (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggleType(c.id)}
                  className={cx(
                    'flex items-center gap-gutter-sm min-h-[48px] px-gutter-md rounded-md border font-label text-label-md transition duration-120 ease-state active:scale-[0.98]',
                    CATEGORIES.length % 2 === 1 && i === CATEGORIES.length - 1 && 'col-span-2',
                    on ? 'bg-secondary-container text-on-secondary-container border-secondary-container' : 'bg-surface-container-lowest text-on-surface border-outline-variant',
                  )}
                >
                  <c.icon size={19} className={on ? '' : 'text-primary'} aria-hidden />
                  {c.plural}
                </button>
              );
            })}
          </div>
        </section>
      </div>

      <footer className="bg-surface-container-lowest border-t border-surface-container px-page-margin pt-gutter-lg pb-[max(16px,env(safe-area-inset-bottom))]">
        <PrimaryButton onClick={() => onApply(draft)} disabled={count === 0}>
          {count === 0 ? 'Aucun événement ne correspond' : `Voir ${count} ${count > 1 ? 'événements' : 'événement'}`}
        </PrimaryButton>
      </footer>
    </motion.div>
  );
}
