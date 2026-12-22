import { Megaphone, Star } from 'lucide-react';
import type { Coords, EventSummary } from '../lib/events';
import EventCard from './EventCard';

/**
 * Reserved ad space in the event list. Shows a boosted event (« À la une ») when
 * there is one; otherwise advertises the space itself. Fixed minimum height so
 * the list does not jump.
 */
export default function AdSlot({ slot, event, from, onOpen, onOpenOffers }: { slot: string; event?: EventSummary; from: Coords; onOpen: (id: number) => void; onOpenOffers: () => void }) {
  if (event) {
    return (
      <aside aria-label="À la une" data-ad-slot={slot} className="flex flex-col gap-gutter-xs">
        <span className="inline-flex items-center gap-1 font-label text-label-sm text-primary uppercase tracking-wide">
          <Star size={13} aria-hidden /> À la une · Sponsorisé
        </span>
        <EventCard event={event} from={from} onOpen={onOpen} headingLevel={4} />
      </aside>
    );
  }
  return (
    <aside aria-label="Emplacement à la une" data-ad-slot={slot}>
      <button
        type="button"
        onClick={onOpenOffers}
        className="relative w-full min-h-[112px] rounded-xl border border-dashed border-success/60 bg-[#effaf2] flex items-center gap-gutter-md px-gutter-lg py-gutter-md overflow-hidden text-left hover:bg-[#e3f5e8]"
      >
        <span className="absolute top-gutter-sm right-gutter-md font-label text-label-sm text-on-surface-variant uppercase tracking-wide">Libre</span>
        <div className="w-12 h-12 rounded-md bg-success text-on-success flex items-center justify-center shrink-0">
          <Megaphone size={22} aria-hidden />
        </div>
        <div className="flex flex-col gap-gutter-xs min-w-0">
          <p className="font-title text-title-md text-on-surface">Ton événement ici</p>
          <p className="font-body text-body-sm text-on-surface-variant text-pretty">Épingle-le en haut de l'accueil, en vert, devant tout le monde. Voir les offres</p>
        </div>
      </button>
    </aside>
  );
}
