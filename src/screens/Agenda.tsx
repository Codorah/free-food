import { useMemo, useState } from 'react';
import { addDays, addWeeks, format, isSameDay, startOfDay, startOfWeek } from 'date-fns';
import { fr } from 'date-fns/locale';
import { ChevronLeft, ChevronRight, Compass, HandHeart, Plus } from 'lucide-react';
import { CertaintyLabel, EmptyState, PrimaryButton, Spinner, cx } from '../components/ui';
import { useEvents } from '../lib/api';
import { eventDate, eventImage, formatDayHeading, formatTime, isPastDay, sortByDate, type EventSummary } from '../lib/events';
import { MY_ID } from '../lib/me';

type AgendaTab = 'going' | 'hosting';

export default function Agenda({ initialTab = 'going', onOpenEvent, onFind, onShare }: { initialTab?: AgendaTab; onOpenEvent: (id: number) => void; onFind: () => void; onShare: () => void }) {
  const { data: events, isLoading } = useEvents();
  const [tab, setTab] = useState<AgendaTab>(initialTab);
  const [weekStart, setWeekStart] = useState(() => startOfWeek(new Date(), { weekStartsOn: 1 }));
  const [day, setDay] = useState<Date | null>(null);
  const today = startOfDay(new Date());

  const going = useMemo(() => sortByDate((events ?? []).filter((e) => Boolean(Number(e.is_going)) && !isPastDay(e))), [events]);
  const hosting = useMemo(() => sortByDate((events ?? []).filter((e) => e.reporter_email === MY_ID && !isPastDay(e))), [events]);
  const list = tab === 'going' ? going : hosting;
  const shown = day ? list.filter((e) => isSameDay(eventDate(e), day)) : list;

  const groups = useMemo(() => {
    const map = new Map<string, { date: Date; items: EventSummary[] }>();
    for (const e of shown) {
      const g = map.get(e.date) ?? { date: eventDate(e), items: [] };
      g.items.push(e);
      map.set(e.date, g);
    }
    return [...map.values()];
  }, [shown]);

  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const hasEvent = (d: Date) => list.some((e) => isSameDay(eventDate(e), d));
  const monthLabel = format(addDays(weekStart, 3), 'MMMM yyyy', { locale: fr });

  return (
    <div className="min-h-full flex flex-col">
      <header className="bg-surface px-page-margin pt-gutter-lg pb-gutter-md flex flex-col gap-gutter-lg border-b border-surface-container">
        <div className="flex items-center justify-between">
          <h1 className="font-headline text-headline-lg-mobile text-on-surface">Mon agenda</h1>
          <div className="flex items-center gap-gutter-xs">
            <button type="button" aria-label="Semaine précédente" onClick={() => { setWeekStart((w) => addWeeks(w, -1)); setDay(null); }} className="w-11 h-11 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container-low">
              <ChevronLeft size={20} aria-hidden />
            </button>
            <span className="font-title text-title-md text-primary capitalize min-w-[118px] text-center">{monthLabel}</span>
            <button type="button" aria-label="Semaine suivante" onClick={() => { setWeekStart((w) => addWeeks(w, 1)); setDay(null); }} className="w-11 h-11 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container-low">
              <ChevronRight size={20} aria-hidden />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-7 gap-gutter-xs text-center">
          {days.map((d) => {
            const selected = day != null && isSameDay(d, day);
            const isToday = isSameDay(d, today);
            const dot = hasEvent(d);
            return (
              <button
                key={d.toISOString()}
                type="button"
                aria-pressed={selected}
                onClick={() => setDay(selected ? null : d)}
                className={cx(
                  'flex flex-col items-center gap-gutter-xs py-gutter-sm rounded-md transition duration-120 active:scale-95',
                  selected ? 'bg-primary text-on-primary shadow-sm' : isToday ? 'bg-secondary-container text-on-secondary-container' : 'text-on-surface-variant hover:bg-surface-container-low',
                )}
              >
                <span className="font-label text-label-md capitalize" aria-hidden>{format(d, 'EEEEE', { locale: fr })}</span>
                <span className="font-title text-title-md tabular-nums">{format(d, 'd')}</span>
                <span className="sr-only">{format(d, 'EEEE MMMM', { locale: fr })}{dot ? ', il y a des événements' : ''}</span>
                <span className={cx('w-1.5 h-1.5 rounded-full', dot ? (selected ? 'bg-on-primary' : 'bg-primary') : 'bg-transparent')} aria-hidden />
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-2 gap-gutter-xs p-gutter-xs rounded-full bg-surface-container-low" role="tablist">
          {(
            [
              ['going', `J'y vais (${going.length})`],
              ['hosting', `J'organise (${hosting.length})`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={cx('min-h-[44px] rounded-full font-label text-label-md transition duration-120', tab === id ? 'bg-surface-container-lowest text-on-surface shadow-sm' : 'text-on-surface-variant')}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      <div className="px-page-margin pt-gutter-lg pb-gutter-xl flex flex-col gap-gutter-lg">
        {isLoading ? (
          <Spinner />
        ) : shown.length === 0 ? (
          day && list.length > 0 ? (
            <EmptyState icon={Compass} title="Rien ce jour-là" text="Tu n'as rien de prévu à cette date." action={<PrimaryButton variant="soft" className="w-auto min-h-[44px]" onClick={() => setDay(null)}>Voir tout mon agenda</PrimaryButton>} />
          ) : tab === 'going' ? (
            <EmptyState
              icon={Compass}
              title="Rien de prévu pour l'instant"
              text="Touche « J'y vais » sur un événement et il s'affichera ici."
              action={<PrimaryButton icon={Compass} className="w-auto min-h-[44px]" onClick={onFind}>Trouver à manger</PrimaryButton>}
            />
          ) : (
            <EmptyState
              icon={HandHeart}
              title="Tu n'as encore rien partagé"
              text="Une fête, un meetup ou un repas d’asso avec des plats en trop ? Préviens le quartier en quelques secondes."
              action={<PrimaryButton icon={Plus} className="w-auto min-h-[44px]" onClick={onShare}>Partager un événement</PrimaryButton>}
            />
          )
        ) : (
          groups.map((g) => (
            <section key={g.date.toISOString()} className="flex flex-col gap-gutter-md">
              <h2 className="font-label text-label-md text-on-surface-variant">{isSameDay(g.date, today) ? `Aujourd'hui · ${formatDayHeading(g.date)}` : formatDayHeading(g.date)}</h2>
              {g.items.map((e) => (
                <button
                  key={e.id}
                  type="button"
                  onClick={() => onOpenEvent(e.id)}
                  className="text-left bg-surface-container-lowest rounded-xl p-gutter-md border border-surface-container shadow-card flex items-center gap-gutter-md active:scale-[0.99] transition duration-120"
                >
                  <img src={eventImage(e)} alt="" className="w-20 h-20 rounded-md object-cover shrink-0" />
                  <div className="flex-1 min-w-0 flex flex-col gap-gutter-xs">
                    <div className="flex items-center justify-between gap-gutter-xs">
                      <CertaintyLabel value={e.food_certainty} />
                      <span className="font-body text-body-sm text-on-surface-variant tabular-nums">{formatTime(e)}</span>
                    </div>
                    <h3 className="font-title text-title-md text-on-surface truncate">{e.name}</h3>
                    <p className="font-body text-body-sm text-on-surface-variant truncate">
                      {Boolean(Number(e.registration_required)) && <span className="font-label text-label-md text-secondary">Sur inscription · </span>}
                      {e.location}
                    </p>
                  </div>
                </button>
              ))}
            </section>
          ))
        )}
      </div>
    </div>
  );
}
