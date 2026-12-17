import { useMemo, useState } from 'react';
import { CalendarCheck, Check, ChevronRight, Languages, MapPin, MessagesSquare, Pencil, Radar, ShieldCheck, type LucideIcon } from 'lucide-react';
import toast from 'react-hot-toast';
import { Avatar, cx } from '../components/ui';
import { useEvents } from '../lib/api';
import { areaName } from '../lib/events';
import { useLocation } from '../lib/location';
import { MY_ID, useMyName } from '../lib/me';

function Row({ icon: Icon, label, value, onClick }: { icon: LucideIcon; label: string; value?: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="w-full flex items-center justify-between min-h-[56px] px-gutter-lg py-gutter-md hover:bg-surface-container-low text-left">
      <span className="flex items-center gap-gutter-md">
        <Icon size={21} className="text-primary" aria-hidden />
        <span className="font-title text-title-md text-on-surface">{label}</span>
      </span>
      <span className="flex items-center gap-gutter-xs text-on-surface-variant">
        {value && <span className="font-label text-label-md tabular-nums">{value}</span>}
        <ChevronRight size={20} aria-hidden />
      </span>
    </button>
  );
}

export default function Profile({ onOpenHosting, onOpenGoing, onOpenChat }: { onOpenHosting: () => void; onOpenGoing: () => void; onOpenChat: () => void }) {
  const { data: events } = useEvents();
  const loc = useLocation();
  const [name, setName] = useMyName();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(name);

  const stats = useMemo(() => {
    const list = events ?? [];
    const hosted = list.filter((e) => e.reporter_email === MY_ID);
    return {
      going: list.filter((e) => Boolean(Number(e.is_going))).length,
      shared: hosted.length,
      fed: hosted.reduce((n, e) => n + (Number(e.participant_count) || 0), 0),
    };
  }, [events]);

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    setName(draft);
    setEditing(false);
    toast.success('Pseudo enregistré');
  };

  const soon = () => toast('Bientôt disponible 🔜');

  return (
    <div className="min-h-full flex flex-col">
      <header className="px-page-margin pt-gutter-lg pb-gutter-md">
        <h1 className="font-headline text-headline-lg-mobile text-on-surface">Profil</h1>
      </header>

      <main className="px-page-margin pb-gutter-xl flex flex-col gap-gutter-xl">
        <section className="bg-surface-container-lowest rounded-xl p-gutter-lg border border-surface-container shadow-card flex flex-col gap-gutter-md">
          <div className="flex items-center gap-gutter-md">
            <Avatar userId={MY_ID} label={name || 'Toi'} size={64} className="border-primary-container" />
            <div className="flex-1 min-w-0 flex flex-col gap-gutter-xs">
              {editing ? (
                <form onSubmit={save} className="flex items-center gap-gutter-sm">
                  <label className="flex-1">
                    <span className="sr-only">Ton pseudo</span>
                    <input
                      autoFocus
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      maxLength={30}
                      placeholder="Ton pseudo"
                      className="w-full min-h-[44px] px-gutter-md rounded-md bg-surface-container-lowest border border-outline-variant focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary-container font-body text-body-md"
                    />
                  </label>
                  <button type="submit" aria-label="Enregistrer" className="w-11 h-11 rounded-full bg-primary text-on-primary flex items-center justify-center shrink-0">
                    <Check size={20} aria-hidden />
                  </button>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setDraft(name);
                    setEditing(true);
                  }}
                  className="flex items-center gap-gutter-sm text-left group"
                >
                  <span className={cx('font-headline text-headline-sm truncate', name ? 'text-on-surface' : 'text-on-surface-variant')}>{name || 'Choisis un pseudo'}</span>
                  <Pencil size={16} className="text-primary shrink-0" aria-label="Modifier le pseudo" />
                </button>
              )}
              <span className="flex items-center gap-gutter-xs text-on-surface-variant font-body text-body-sm">
                <MapPin size={15} className="text-primary" aria-hidden />
                {loc.isReal ? areaName(loc.coords) : 'Lomé, Togo'}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-gutter-sm pt-gutter-md border-t border-surface-container text-center">
            <button type="button" onClick={onOpenGoing} className="flex flex-col gap-gutter-xs rounded-md py-gutter-xs hover:bg-surface-container-low">
              <span className="font-headline text-headline-md text-primary tabular-nums">{stats.going}</span>
              <span className="font-body text-body-sm text-on-surface-variant">J'y vais</span>
            </button>
            <button type="button" onClick={onOpenHosting} className="flex flex-col gap-gutter-xs rounded-md py-gutter-xs hover:bg-surface-container-low">
              <span className="font-headline text-headline-md text-primary tabular-nums">{stats.shared}</span>
              <span className="font-body text-body-sm text-on-surface-variant">Partagés</span>
            </button>
            <div className="flex flex-col gap-gutter-xs py-gutter-xs">
              <span className="font-headline text-headline-md text-primary tabular-nums">{stats.fed}</span>
              <span className="font-body text-body-sm text-on-surface-variant">Invités attirés</span>
            </div>
          </div>
        </section>

        <section className="bg-surface-container-lowest rounded-xl border border-surface-container shadow-card overflow-hidden flex flex-col divide-y divide-surface-container">
          <Row icon={CalendarCheck} label="Mes événements partagés" value={String(stats.shared)} onClick={onOpenHosting} />
          <Row icon={MessagesSquare} label="Discussion de la communauté" onClick={onOpenChat} />
          <Row icon={Radar} label="Rayon d'alerte" value="5 km" onClick={soon} />
          <Row icon={Languages} label="Langue" value="Français" onClick={soon} />
        </section>

        <section className="rounded-xl p-gutter-lg bg-surface-container-low flex items-start gap-gutter-md">
          <ShieldCheck size={22} className="text-primary shrink-0 mt-0.5" aria-hidden />
          <p className="font-body text-body-sm text-on-surface-variant text-pretty">
            Les comptes arrivent bientôt. En attendant, ton profil et tes événements sont liés à ce téléphone : pas besoin de mot de passe.
          </p>
        </section>
      </main>
    </div>
  );
}
