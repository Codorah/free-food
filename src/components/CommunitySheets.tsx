import { useId, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Check, Flag, ScrollText, ShieldAlert, Trash2, X } from 'lucide-react';
import { motion } from 'motion/react';
import { REACTIONS, REPORT_REASONS, type Reaction, type TargetType } from '../lib/community';
import { useDeleteMessage, useReact, useReport, type Scope } from '../lib/useCommunity';
import { useDialog } from '../lib/useDialog';
import { IconButton, PrimaryButton, cx } from './ui';

/** Bottom sheet over the whole app (rendered in the app shell, so page scroll doesn't matter). */
function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useDialog<HTMLDivElement>(onClose);
  const id = useId();
  const shell = document.getElementById('app-shell') ?? document.body;
  return createPortal(
    <motion.div className="absolute inset-0 z-[75] flex flex-col justify-end" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
      <button type="button" tabIndex={-1} aria-hidden="true" className="absolute inset-0 bg-black/40" onClick={onClose} />
      <motion.div
        ref={ref}
        data-layer
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        initial={{ y: 40 }}
        animate={{ y: 0 }}
        transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
        className="relative bg-surface rounded-t-2xl px-page-margin pt-gutter-sm pb-[max(24px,env(safe-area-inset-bottom))] flex flex-col gap-gutter-md max-h-[88%] overflow-y-auto outline-none"
      >
        <span aria-hidden className="mx-auto w-10 h-1.5 rounded-full bg-outline-variant" />
        <div className="flex items-center justify-between gap-gutter-md">
          <h2 id={id} className="font-headline text-headline-sm text-on-surface">
            {title}
          </h2>
          <IconButton label="Fermer" icon={X} onClick={onClose} />
        </div>
        {children}
      </motion.div>
    </motion.div>,
    shell,
  );
}

function ReportForm({ type, id, onDone, onOpenRules }: { type: TargetType; id: number; onDone: () => void; onOpenRules?: () => void }) {
  const [reason, setReason] = useState<string | null>(null);
  const report = useReport();
  return (
    <div className="flex flex-col gap-gutter-md">
      <p className="font-body text-body-md text-on-surface-variant">
        Ton signalement est anonyme. {type === 'event' ? "L'équipe vérifie l'événement." : 'Après 3 signalements, le message est caché en attendant que l’équipe vérifie.'}
      </p>
      <div role="radiogroup" aria-label="Pourquoi ?" className="flex flex-col gap-gutter-xs">
        {REPORT_REASONS.map((r) => (
          <button
            key={r}
            type="button"
            role="radio"
            aria-checked={reason === r}
            onClick={() => setReason(r)}
            className={cx(
              'flex items-center justify-between gap-gutter-md min-h-[52px] px-gutter-lg rounded-lg border text-left font-body text-body-md',
              reason === r ? 'border-primary bg-primary/5 ring-2 ring-primary-container text-on-surface' : 'border-outline-variant bg-surface-container-lowest text-on-surface',
            )}
          >
            {r}
            {reason === r && <Check size={18} className="text-primary shrink-0" aria-hidden />}
          </button>
        ))}
      </div>
      <PrimaryButton
        icon={Flag}
        disabled={!reason || report.isPending}
        loading={report.isPending}
        onClick={() =>
          reason &&
          report.mutate(
            { type, id, reason },
            {
              onSettled: (_d, err) => (!err || /déjà/.test(err.message)) && onDone(),
            },
          )
        }
      >
        Envoyer le signalement
      </PrimaryButton>
      {onOpenRules && (
        <button type="button" onClick={onOpenRules} className="self-center inline-flex items-center gap-gutter-xs min-h-[44px] px-gutter-md font-label text-label-md text-primary">
          <ScrollText size={16} aria-hidden /> Lire les règles de la communauté
        </button>
      )}
    </div>
  );
}

/** Report an event (or anything else) straight away. */
export function ReportSheet({ type, id, title, onClose, onOpenRules }: { type: TargetType; id: number; title: string; onClose: () => void; onOpenRules?: () => void }) {
  return (
    <Sheet title={title} onClose={onClose}>
      <ReportForm type={type} id={id} onDone={onClose} onOpenRules={onOpenRules} />
    </Sheet>
  );
}

export interface SheetMessage {
  id: number;
  author: string;
  content: string;
  mine: boolean;
  reactions: Reaction[];
}

/** Touching a message: react, report it, or delete it (mine, or as the event's host). */
export function MessageSheet({
  scope,
  message,
  canDelete,
  onClose,
  onOpenRules,
  ensureAccount,
}: {
  scope: Scope;
  message: SheetMessage;
  canDelete: boolean;
  onClose: () => void;
  onOpenRules?: () => void;
  /** False (and asks to sign up) when there is no account. */
  ensureAccount: (why: string) => boolean;
}) {
  const [mode, setMode] = useState<'menu' | 'report'>('menu');
  const react = useReact(scope);
  const remove = useDeleteMessage(scope);
  const mine = message.reactions.find((r) => r.mine)?.emoji;
  const type = scope.kind === 'chat' ? 'chat' : 'comment';

  return (
    <Sheet title={mode === 'report' ? 'Signaler ce message' : `Message de ${message.author}`} onClose={onClose}>
      <blockquote className="px-gutter-md py-gutter-sm rounded-lg bg-surface-container-low border-l-4 border-primary-container font-body text-body-md text-on-surface-variant line-clamp-3 break-words">
        {message.content}
      </blockquote>
      {mode === 'report' ? (
        <ReportForm type={type} id={message.id} onDone={onClose} onOpenRules={onOpenRules} />
      ) : (
        <>
          <div role="group" aria-label="Réagir" className="flex justify-between gap-gutter-sm">
            {REACTIONS.map((e) => (
              <button
                key={e}
                type="button"
                aria-pressed={mine === e}
                aria-label={mine === e ? `Retirer ma réaction ${e}` : `Réagir ${e}`}
                onClick={() => {
                  if (!ensureAccount('Crée ton compte pour réagir aux messages.')) return;
                  react.mutate({ id: message.id, emoji: e });
                  onClose();
                }}
                className={cx(
                  'flex-1 h-14 rounded-xl text-[26px] leading-none flex items-center justify-center border active:scale-95 transition duration-120',
                  mine === e ? 'border-primary bg-primary/10 ring-2 ring-primary-container' : 'border-outline-variant bg-surface-container-lowest',
                )}
              >
                <span aria-hidden>{e}</span>
              </button>
            ))}
          </div>
          <div className="flex flex-col divide-y divide-surface-container rounded-xl border border-surface-container bg-surface-container-lowest overflow-hidden">
            {!message.mine && (
              <button
                type="button"
                onClick={() => ensureAccount('Crée ton compte pour signaler un message.') && setMode('report')}
                className="flex items-center gap-gutter-md min-h-[56px] px-gutter-lg text-left font-title text-title-md text-on-surface hover:bg-surface-container-low"
              >
                <Flag size={20} className="text-primary" aria-hidden /> Signaler
              </button>
            )}
            {canDelete && (
              <button
                type="button"
                disabled={remove.isPending}
                onClick={() => confirm('Supprimer ce message pour tout le monde ?') && remove.mutate(message.id, { onSuccess: onClose })}
                className="flex items-center gap-gutter-md min-h-[56px] px-gutter-lg text-left font-title text-title-md text-error hover:bg-error/5 disabled:opacity-50"
              >
                <Trash2 size={20} aria-hidden /> Supprimer
              </button>
            )}
          </div>
        </>
      )}
    </Sheet>
  );
}

/** Small counters under a message; touching one adds or takes back my reaction. */
export function ReactionChips({ reactions, onToggle, align = 'start' }: { reactions: Reaction[]; onToggle: (emoji: string) => void; align?: 'start' | 'end' }) {
  if (!reactions.length) return null;
  return (
    <div className={cx('flex flex-wrap gap-1', align === 'end' && 'justify-end')}>
      {reactions.map((r) => (
        <button
          key={r.emoji}
          type="button"
          aria-pressed={r.mine}
          aria-label={`${r.emoji} ${r.count} ${r.count > 1 ? 'réactions' : 'réaction'}${r.mine ? ', dont la tienne : toucher pour la retirer' : ''}`}
          onClick={() => onToggle(r.emoji)}
          className={cx(
            'inline-flex items-center gap-1 min-h-[32px] px-2.5 rounded-full border font-label text-label-md tabular-nums active:scale-95 transition duration-120',
            r.mine ? 'border-primary bg-primary/10 text-primary' : 'border-outline-variant bg-surface-container-lowest text-on-surface-variant',
          )}
        >
          <span aria-hidden>{r.emoji}</span>
          <span aria-hidden>{r.count}</span>
        </button>
      ))}
    </div>
  );
}

/** Shown in place of the message box while the account is suspended. */
export function SuspendedNotice({ until, onOpenRules }: { until: number; onOpenRules: () => void }) {
  const date = new Date(until).toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'long',
  });
  return (
    <div role="status" className="flex items-start gap-gutter-md p-gutter-lg rounded-xl bg-error/10 text-on-surface">
      <ShieldAlert size={20} className="text-error shrink-0 mt-0.5" aria-hidden />
      <p className="font-body text-body-md">
        Ton compte est suspendu jusqu'au {date} : une règle de la communauté n'a pas été respectée. Tu peux toujours lire.{' '}
        <button type="button" onClick={onOpenRules} className="font-label text-label-md text-primary underline underline-offset-2 min-h-[44px]">
          Lire les règles
        </button>
      </p>
    </div>
  );
}
