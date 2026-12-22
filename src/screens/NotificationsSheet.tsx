import { useEffect, useState } from 'react';
import { Bell, BellOff, ChevronRight, Megaphone, Pin, UserRound, X } from 'lucide-react';
import { motion } from 'motion/react';
import { IconButton, Spinner, cx } from '../components/ui';
import { useLocation } from '../lib/location';
import { lastSeenNotification, markNotificationsSeen, useNotifications, type AppNotification } from '../lib/notifications';
import { timeAgo } from '../lib/timeAgo';
import { useDialog } from '../lib/useDialog';

/** The bell: what concerns me, my town's alerts (« Épinglé + Alerte ») and the team's announcements. */
export default function NotificationsSheet({ onClose, onOpenEvent, onOpenCity }: { onClose: () => void; onOpenEvent: (id: number) => void; onOpenCity: () => void }) {
  const loc = useLocation();
  const { data, isLoading, isError, refetch } = useNotifications(loc.city.id);
  const dialogRef = useDialog<HTMLDivElement>(onClose);
  // What was new when the sheet opened stays highlighted while it is open.
  const [seenBefore] = useState(lastSeenNotification);

  useEffect(() => {
    if (data) markNotificationsSeen(data);
  }, [data]);

  const icon = (n: AppNotification) => (Number(n.personal) ? UserRound : n.event_id ? Pin : Megaphone);

  return (
    <motion.div
      ref={dialogRef}
      data-layer
      role="dialog"
      aria-modal="true"
      aria-labelledby="notif-title"
      initial={{ y: '100%' }}
      animate={{ y: 0 }}
      exit={{ y: '100%' }}
      transition={{ duration: 0.24, ease: [0.2, 0, 0, 1] }}
      className="absolute inset-0 z-50 bg-surface flex flex-col outline-none"
    >
      <header className="px-page-margin py-gutter-md border-b border-surface-container flex items-center gap-gutter-md">
        <IconButton label="Fermer" icon={X} onClick={onClose} />
        <h1 id="notif-title" className="font-headline text-headline-sm text-on-surface">
          Notifications
        </h1>
      </header>

      <div className="flex-1 overflow-y-auto px-page-margin py-gutter-lg flex flex-col gap-gutter-lg">
        <button type="button" onClick={onOpenCity} className="self-start inline-flex items-center gap-gutter-xs min-h-[44px] font-body text-body-sm text-on-surface-variant">
          <Bell size={15} className="text-primary" aria-hidden />
          Alertes pour <span className="font-label text-label-md text-primary underline underline-offset-2">{loc.city.name}</span>
        </button>

        {isLoading ? (
          <Spinner />
        ) : isError ? (
          <div className="flex flex-col items-start gap-gutter-sm">
            <p className="font-body text-body-md text-on-surface-variant">Les notifications n'ont pas pu être chargées.</p>
            <button type="button" onClick={() => refetch()} className="min-h-[44px] font-label text-label-lg text-primary">
              Réessayer
            </button>
          </div>
        ) : !data?.length ? (
          <div className="flex flex-col items-center text-center gap-gutter-md py-section">
            <span className="w-16 h-16 rounded-full bg-secondary-container text-on-secondary-container flex items-center justify-center">
              <BellOff size={28} aria-hidden />
            </span>
            <p className="font-title text-title-lg text-on-surface">Rien de nouveau</p>
            <p className="font-body text-body-md text-on-surface-variant text-pretty">
              Tu verras ici les grands événements annoncés à {loc.city.name}, les messages de l'équipe et ce qui concerne ton compte.
            </p>
          </div>
        ) : (
          <ul className="flex flex-col gap-gutter-sm">
            {data.map((n) => {
              const Icon = icon(n);
              const fresh = n.id > seenBefore;
              const inner = (
                <>
                  <span className={cx('w-10 h-10 shrink-0 rounded-full flex items-center justify-center', n.event_id && !Number(n.personal) ? 'bg-success text-on-success' : 'bg-secondary-container text-on-secondary-container')}>
                    <Icon size={18} aria-hidden />
                  </span>
                  <span className="flex-1 min-w-0 flex flex-col gap-0.5">
                    <span className="font-title text-title-md text-on-surface break-words">
                      {fresh && <span className="sr-only">Nouveau : </span>}
                      {n.title}
                    </span>
                    {n.body && <span className="font-body text-body-sm text-on-surface-variant break-words">{n.body}</span>}
                    <span className="font-body text-body-sm text-on-surface-variant">{timeAgo(new Date(Number(n.created_at)))}</span>
                  </span>
                  {fresh && <span className="mt-1.5 w-2.5 h-2.5 shrink-0 rounded-full bg-primary" aria-hidden />}
                  {n.event_id && <ChevronRight size={20} className="mt-2 shrink-0 text-on-surface-variant" aria-hidden />}
                </>
              );
              const cls = cx('w-full flex items-start gap-gutter-md p-gutter-md rounded-xl border text-left', fresh ? 'bg-secondary-container/30 border-secondary-container' : 'bg-surface-container-lowest border-surface-container');
              return (
                <li key={n.id}>
                  {n.event_id ? (
                    <button type="button" onClick={() => onOpenEvent(n.event_id!)} className={cx(cls, 'hover:bg-surface-container-low')}>
                      {inner}
                    </button>
                  ) : (
                    <div className={cls}>{inner}</div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </motion.div>
  );
}
