import { CalendarDays, CirclePlus, House, Map, User, type LucideIcon } from 'lucide-react';
import { cx } from './ui';

export type Tab = 'home' | 'map' | 'create' | 'agenda' | 'profile';

const ITEMS: { id: Tab; label: string; icon: LucideIcon }[] = [
  { id: 'home', label: 'Accueil', icon: House },
  { id: 'map', label: 'Carte', icon: Map },
  { id: 'create', label: 'Partager', icon: CirclePlus },
  { id: 'agenda', label: 'Agenda', icon: CalendarDays },
  { id: 'profile', label: 'Profil', icon: User },
];

export default function BottomNav({ active, onChange }: { active: Tab | null; onChange: (tab: Tab) => void }) {
  return (
    <nav aria-label="Navigation principale" className="shrink-0 z-40 bg-surface-container-lowest border-t border-surface-container shadow-card pb-safe">
      <div className="grid grid-cols-5 items-center h-[72px] px-gutter-sm">
        {ITEMS.map(({ id, label, icon: Icon }) => {
          const isActive = active === id;
          const isCreate = id === 'create';
          return (
            <button
              key={id}
              type="button"
              onClick={() => onChange(id)}
              aria-current={isActive ? 'page' : undefined}
              className={cx(
                'flex flex-col items-center justify-center gap-gutter-xs min-h-[52px] mx-0.5 rounded-md font-label text-label-md transition duration-120 ease-state active:scale-95',
                isActive ? 'bg-surface-container-low text-primary' : 'text-on-surface-variant hover:text-on-surface',
              )}
            >
              <Icon
                size={isCreate ? 26 : 22}
                strokeWidth={isActive || isCreate ? 2.4 : 2}
                className={isCreate ? 'text-primary' : ''}
                fill={isActive && !isCreate ? 'currentColor' : 'none'}
                fillOpacity={0.15}
                aria-hidden
              />
              {label}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
