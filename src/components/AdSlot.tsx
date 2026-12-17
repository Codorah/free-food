import { Megaphone } from 'lucide-react';

/**
 * Reserved ad space in the event list. Fixed height so the list never jumps
 * when a real ad loads. `slot` names the position (for the future ad server).
 * Until ads are sold it advertises the space itself.
 */
export default function AdSlot({ slot }: { slot: string }) {
  return (
    <aside
      aria-label="Publicité"
      data-ad-slot={slot}
      className="relative h-[112px] rounded-xl border border-dashed border-outline-variant bg-surface-container-low flex items-center gap-gutter-md px-gutter-lg overflow-hidden"
    >
      <span className="absolute top-gutter-sm right-gutter-md font-label text-label-sm text-on-surface-variant uppercase tracking-wide">Publicité</span>
      <div className="w-12 h-12 rounded-md bg-secondary-container text-on-secondary-container flex items-center justify-center shrink-0">
        <Megaphone size={22} aria-hidden />
      </div>
      <div className="flex flex-col gap-gutter-xs min-w-0">
        <p className="font-title text-title-md text-on-surface">Ton annonce ici</p>
        <p className="font-body text-body-sm text-on-surface-variant text-pretty">Fais connaître ton événement ou ta marque à toute la communauté.</p>
      </div>
    </aside>
  );
}
