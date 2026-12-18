import { Check, Loader2, LocateFixed, MapPin, X } from 'lucide-react';
import { motion } from 'motion/react';
import toast from 'react-hot-toast';
import { IconButton, cx } from '../components/ui';
import { CITIES } from '../lib/cities';
import { useLocation } from '../lib/location';
import { useDialog } from '../lib/useDialog';

/** « Où es-tu ? »: use my position, or choose my town among the big towns of Togo. */
export default function CitySheet({ onClose }: { onClose: () => void }) {
  const loc = useLocation();
  const dialogRef = useDialog<HTMLDivElement>(onClose);

  const useMyPosition = async () => {
    const c = await loc.locate();
    if (c) onClose();
    else toast.error("Impossible d'accéder à ta position. Choisis ta ville dans la liste.");
  };

  return (
    <motion.div
      ref={dialogRef}
      data-layer
      role="dialog"
      aria-modal="true"
      aria-labelledby="city-title"
      initial={{ y: '100%' }}
      animate={{ y: 0 }}
      exit={{ y: '100%' }}
      transition={{ duration: 0.24, ease: [0.2, 0, 0, 1] }}
      className="absolute inset-0 z-50 bg-surface flex flex-col outline-none"
    >
      <header className="px-page-margin py-gutter-md border-b border-surface-container flex items-center gap-gutter-md">
        <IconButton label="Fermer" icon={X} onClick={onClose} />
        <h1 id="city-title" className="font-headline text-headline-sm text-on-surface">
          Où es-tu&nbsp;?
        </h1>
      </header>

      <div className="flex-1 overflow-y-auto px-page-margin py-gutter-xl flex flex-col gap-gutter-xl">
        <button
          type="button"
          onClick={useMyPosition}
          className={cx(
            'flex items-center gap-gutter-md min-h-[56px] px-gutter-lg rounded-xl border text-left',
            loc.isReal ? 'border-primary bg-secondary-container/40' : 'border-outline-variant bg-surface-container-lowest hover:bg-surface-container-low',
          )}
        >
          <span className="w-10 h-10 shrink-0 rounded-full bg-primary text-on-primary flex items-center justify-center">
            {loc.status === 'locating' ? <Loader2 size={20} className="animate-spin" aria-hidden /> : <LocateFixed size={20} aria-hidden />}
          </span>
          <span className="flex-1 flex flex-col">
            <span className="font-title text-title-md text-on-surface">Utiliser ma position</span>
            <span className="font-body text-body-sm text-on-surface-variant">Les distances partent de là où tu es.</span>
          </span>
          {loc.isReal && <Check size={20} className="text-primary" aria-label="Choisi" />}
        </button>

        <section className="flex flex-col gap-gutter-md">
          <h2 className="font-title text-title-lg text-on-surface">Ou choisis ta ville</h2>
          <ul className="grid grid-cols-2 gap-gutter-sm" role="list">
            {CITIES.map((c) => {
              const active = !loc.isReal && loc.city.id === c.id;
              return (
                <li key={c.id}>
                  <button
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      loc.chooseCity(c.id);
                      onClose();
                    }}
                    className={cx(
                      'w-full flex items-center gap-gutter-sm min-h-[48px] px-gutter-md rounded-xl border font-label text-label-lg text-left',
                      active ? 'border-primary bg-primary text-on-primary' : 'border-outline-variant bg-surface-container-lowest text-on-surface hover:bg-surface-container-low',
                    )}
                  >
                    <MapPin size={16} className={active ? '' : 'text-primary'} aria-hidden />
                    {c.name}
                  </button>
                </li>
              );
            })}
          </ul>
          <p className="font-body text-body-sm text-on-surface-variant">Les événements de tout le Togo restent visibles : ta ville sert de point de départ pour les distances et la carte.</p>
        </section>
      </div>
    </motion.div>
  );
}
