import { useEffect, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { formatDistanceToNowStrict } from 'date-fns';
import { fr } from 'date-fns/locale';
import { ArrowLeft, MessagesSquare, Send } from 'lucide-react';
import toast from 'react-hot-toast';
import { MessageSheet, ReactionChips, SuspendedNotice, type SheetMessage } from '../components/CommunitySheets';
import { Avatar, IconButton, Spinner, TopBar, cx } from '../components/ui';
import { NEED_ACCOUNT, request } from '../lib/api';
import { useAuth } from '../lib/auth';
import { markChatSeen, useChatMessages } from '../lib/chat';
import { MY_ID, displayName } from '../lib/me';
import { useReact } from '../lib/useCommunity';
import { useDialog } from '../lib/useDialog';

const sqlDate = (s: string) => new Date(s.includes('T') ? s : `${s.replace(' ', 'T')}Z`);
const SCOPE = { kind: 'chat' } as const;

export default function CommunityChat({ onBack, onOpenRules }: { onBack: () => void; onOpenRules: () => void }) {
  const qc = useQueryClient();
  const { user, askAccount } = useAuth();
  const [input, setInput] = useState('');
  const [selected, setSelected] = useState<SheetMessage | null>(null);
  const react = useReact(SCOPE);
  const suspended = user?.suspended_until && user.suspended_until > Date.now() ? user.suspended_until : null;
  const ensureAccount = (why: string) => {
    if (user) return true;
    askAccount(why);
    return false;
  };
  const bottomRef = useRef<HTMLDivElement>(null);

  const { data: messages, isLoading } = useChatMessages(4000);
  const dialogRef = useDialog<HTMLDivElement>(onBack);

  const send = useMutation({
    mutationFn: (content: string) =>
      request('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content }),
      }),
    onSuccess: () => {
      setInput('');
      qc.invalidateQueries({ queryKey: ['chat'] });
    },
    onError: (err) => err.message !== NEED_ACCOUNT && toast.error(/suspendu/.test(err.message) ? err.message : "Le message n'est pas parti, réessaie."),
  });

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages?.length]);

  // Everything on screen counts as read: clears the dot on the home icon.
  useEffect(() => markChatSeen(messages), [messages]);

  return (
    <div ref={dialogRef} data-layer role="dialog" aria-modal="true" aria-label="Discussion de la communauté" className="absolute inset-0 z-40 bg-surface flex flex-col outline-none">
      <TopBar left={<IconButton label="Retour" icon={ArrowLeft} onClick={onBack} />} title="Discussion de la communauté" />
      <p className="px-page-margin py-gutter-xs bg-surface-container-low font-body text-body-sm text-on-surface-variant text-center">
        Touche un message pour réagir ou le signaler ·{' '}
        <button type="button" onClick={onOpenRules} className="font-label text-label-sm text-primary underline underline-offset-2 min-h-[32px]">
          Règles
        </button>
      </p>

      <div className="flex-1 overflow-y-auto px-page-margin py-gutter-lg flex flex-col gap-gutter-md">
        {isLoading ? (
          <Spinner />
        ) : !messages?.length ? (
          <div className="m-auto text-center flex flex-col items-center gap-gutter-md max-w-[280px]">
            <span className="w-16 h-16 rounded-full bg-secondary-container text-on-secondary-container flex items-center justify-center">
              <MessagesSquare size={28} aria-hidden />
            </span>
            <p className="font-body text-body-md text-on-surface-variant">Aucun message pour l'instant. Dis bonjour à la communauté du Togo !</p>
          </div>
        ) : (
          messages.map((m) => {
            const mine = m.user_email === MY_ID;
            return (
              <div key={m.id} className={cx('flex items-end gap-gutter-sm max-w-[85%]', mine ? 'ml-auto flex-row-reverse' : 'mr-auto')}>
                {!mine && <Avatar userId={m.user_email} name={m.user_name} size={30} />}
                <div className={cx('flex flex-col gap-1', mine ? 'items-end' : 'items-start')}>
                  {!mine && <span className="font-label text-label-sm text-on-surface-variant px-1">{displayName(m.user_email, m.user_name)}</span>}
                  <button
                    type="button"
                    aria-haspopup="dialog"
                    aria-label={`${mine ? 'Ton message' : `Message de ${displayName(m.user_email, m.user_name)}`} : ${m.content}. Réagir ou signaler`}
                    onClick={() =>
                      setSelected({
                        id: m.id,
                        author: displayName(m.user_email, m.user_name),
                        content: m.content,
                        mine,
                        reactions: m.reactions ?? [],
                      })
                    }
                    className={cx(
                      'px-gutter-lg py-gutter-md font-body text-body-md break-words text-left whitespace-pre-wrap active:scale-[0.98] transition duration-120',
                      mine ? 'bg-primary text-on-primary rounded-2xl rounded-br-sm' : 'bg-surface-container-lowest text-on-surface border border-surface-container rounded-2xl rounded-bl-sm',
                    )}
                  >
                    {m.content}
                  </button>
                  <ReactionChips
                    reactions={m.reactions ?? []}
                    align={mine ? 'end' : 'start'}
                    onToggle={(emoji) => ensureAccount('Crée ton compte pour réagir aux messages.') && react.mutate({ id: m.id, emoji })}
                  />
                  <span className="font-body text-body-sm text-on-surface-variant px-1">
                    {formatDistanceToNowStrict(sqlDate(m.created_at), {
                      locale: fr,
                      addSuffix: true,
                    })}
                  </span>
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {suspended ? (
        <div className="px-page-margin pt-gutter-md pb-[max(16px,env(safe-area-inset-bottom))] bg-surface-container-lowest border-t border-surface-container">
          <SuspendedNotice until={suspended} onOpenRules={onOpenRules} />
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!input.trim()) return;
            if (!user) return askAccount('Crée ton compte pour écrire à la communauté.');
            send.mutate(input.trim());
          }}
          className="px-page-margin pt-gutter-md pb-[max(16px,env(safe-area-inset-bottom))] bg-surface-container-lowest border-t border-surface-container flex items-center gap-gutter-sm"
        >
          <label className="flex-1">
            <span className="sr-only">Ton message</span>
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              maxLength={500}
              placeholder="Écris un message…"
              className="w-full min-h-[48px] px-gutter-lg rounded-full bg-surface text-on-surface placeholder:text-on-surface-variant border border-outline-variant focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary-container font-body text-body-md"
            />
          </label>
          <button
            type="submit"
            aria-label="Envoyer"
            disabled={!input.trim() || send.isPending}
            className="w-12 h-12 rounded-full bg-primary text-on-primary inline-flex items-center justify-center shrink-0 disabled:opacity-50 active:scale-95 transition duration-120"
          >
            <Send size={19} aria-hidden />
          </button>
        </form>
      )}

      {selected && (
        <MessageSheet
          scope={SCOPE}
          message={selected}
          canDelete={selected.mine}
          ensureAccount={ensureAccount}
          onClose={() => setSelected(null)}
          onOpenRules={() => {
            setSelected(null);
            onOpenRules();
          }}
        />
      )}
    </div>
  );
}
