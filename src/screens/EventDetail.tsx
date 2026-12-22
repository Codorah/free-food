import { useMemo, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, BadgeCheck, CalendarDays, CircleCheck, ClipboardList, ExternalLink, Flag, MapPin, MessageCircle, PartyPopper, Send, Share2, Star, Trash2, Users, Utensils, UtensilsCrossed } from 'lucide-react';
import toast from 'react-hot-toast';
import { EventMiniMap } from '../components/AppMap';
import { MessageSheet, ReactionChips, ReportSheet, SuspendedNotice, type SheetMessage } from '../components/CommunitySheets';
import { Avatar, AvatarStack, CertaintyLabel, EmptyState, IconButton, PrimaryButton, Spinner, Tag, TopBar, cx } from '../components/ui';
import { useAddComment, useEvent, useToggleGoing } from '../lib/api';
import { cityOf } from '../lib/cities';
import { categoryOf, eventCoords, eventDistance, eventImage, formatKm, formatWhen, isPastDay, isWebLink, registrationOf, type EventDetail as Detail } from '../lib/events';
import { useLocation } from '../lib/location';
import { sqlDate, timeAgo } from '../lib/timeAgo';
import { NEED_ACCOUNT, friendlyError, request } from '../lib/api';
import { useAuth } from '../lib/auth';
import { MY_ID, displayName } from '../lib/me';
import { useReact } from '../lib/useCommunity';


const COORDINATION_PROMPTS = ['Qui part du même quartier que moi ?', 'On se retrouve où avant ?', 'Il en reste encore ?'];

function shareText(e: Detail) {
  const url = `${window.location.origin}/?event=${e.id}`;
  return {
    url,
    text: `🍲 ${e.name}\n${formatWhen(e)} · ${e.location}\nOn y va ensemble ? 👉 ${url}`,
  };
}

export default function EventDetail({ eventId, onBack, onOpenRules }: { eventId: number; onBack: () => void; onOpenRules: () => void }) {
  const { data: event, isLoading, isError } = useEvent(eventId);
  const { user, askAccount } = useAuth();
  const qc = useQueryClient();
  const toggleGoing = useToggleGoing(eventId);
  const addComment = useAddComment(eventId);
  // The host can take down their own post (a member frees one of their 2 places this way).
  const remove = useMutation({
    mutationFn: () => request(`/api/organizer/events/${eventId}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast.success('Supprimé.');
      void qc.invalidateQueries({ queryKey: ['events'] });
      void qc.invalidateQueries({ queryKey: ['organizer'] });
      onBack();
    },
    onError: (err) => toast.error(friendlyError(err, "La suppression n'a pas marché, réessaie.")),
  });
  const loc = useLocation();
  const [comment, setComment] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const scope = useMemo(() => ({ kind: 'event' as const, eventId }), [eventId]);
  const react = useReact(scope);
  const [selected, setSelected] = useState<SheetMessage | null>(null);
  const [reporting, setReporting] = useState(false);
  const suspended = user?.suspended_until && user.suspended_until > Date.now() ? user.suspended_until : null;
  const ensureAccount = (why: string) => {
    if (user) return true;
    askAccount(why);
    return false;
  };
  const rulesFromSheet = () => {
    setSelected(null);
    setReporting(false);
    onOpenRules();
  };

  const comments = useMemo(() => [...(event?.comments ?? [])].sort((a, b) => sqlDate(a.created_at).getTime() - sqlDate(b.created_at).getTime()), [event?.comments]);

  if (isLoading) {
    return (
      <div className="min-h-full flex flex-col">
        <TopBar left={<IconButton label="Retour" icon={ArrowLeft} onClick={onBack} />} title="Détails" />
        <Spinner className="flex-1" />
      </div>
    );
  }

  if (isError || !event) {
    return (
      <div className="min-h-full flex flex-col">
        <TopBar left={<IconButton label="Retour" icon={ArrowLeft} onClick={onBack} />} title="Détails" />
        <div className="p-page-margin">
          <EmptyState
            icon={UtensilsCrossed}
            title="Événement introuvable"
            text="Il a peut-être été supprimé, ou le lien est incorrect."
            action={
              <PrimaryButton className="w-auto min-h-[44px]" onClick={onBack}>
                Retour aux événements
              </PrimaryButton>
            }
          />
        </div>
      </div>
    );
  }

  const cat = categoryOf(event.type);
  const ids = event.participants.map((p) => p.user_email);
  const names = Object.fromEntries(event.participants.map((p) => [p.user_email, p.user_name]));
  const isGoing = ids.includes(MY_ID);
  const count = ids.length;
  const others = ids.filter((id) => id !== MY_ID);
  const coords = eventCoords(event);
  const km = formatKm(eventDistance(event, loc.coords));
  const town = coords ? cityOf(coords) : null;
  const past = isPastDay(event);
  const isHost = event.reporter_email === MY_ID;
  const reg = registrationOf(event);
  // The server only stores web links; checked again here before it becomes a link.
  const regUrl = reg?.url && isWebLink(reg.url) ? reg.url : null;
  const mustRegister = reg != null && !reg.closed && !past;

  const onToggle = () => {
    if (!user) return askAccount('Crée ton compte pour dire que tu y vas.');
    toggleGoing.mutate(!isGoing, {
      onSuccess: () =>
        toast.success(isGoing ? 'Ok, tu ne viens plus.' : mustRegister ? 'Super, tu y vas ! N’oublie pas de t’inscrire 📝' : 'Super, tu y vas ! 🎉', { duration: mustRegister && !isGoing ? 5000 : undefined }),
      // A 401 already opens the login screen (see AuthProvider): no extra toast.
      onError: (err) => err.message !== NEED_ACCOUNT && toast.error(friendlyError(err, "Ça n'a pas marché, réessaie.")),
    });
  };

  const share = async () => {
    const { url, text } = shareText(event);
    if (navigator.share) {
      try {
        await navigator.share({ title: event.name, text, url });
      } catch {
        /* user cancelled */
      }
    } else shareWhatsApp();
  };
  const shareWhatsApp = () => window.open(`https://wa.me/?text=${encodeURIComponent(shareText(event).text)}`, '_blank', 'noopener');

  const send = (e: React.FormEvent) => {
    e.preventDefault();
    const content = comment.trim();
    if (!content) return;
    if (!user) return askAccount('Crée ton compte pour commenter.');
    addComment.mutate(content, {
      onSuccess: () => setComment(''),
      onError: (err) => err.message !== NEED_ACCOUNT && toast.error(friendlyError(err, "Le message n'est pas parti, réessaie.")),
    });
  };

  const whoText =
    count === 0
      ? 'Personne pour le moment. Lance le mouvement !'
      : isGoing
        ? others.length === 0
          ? 'Toi, pour le moment'
          : `Toi et ${others.length} ${others.length > 1 ? 'autres personnes' : 'autre personne'}`
        : `${count} ${count > 1 ? 'personnes y vont' : 'personne y va'}`;

  return (
    <div className="min-h-full flex flex-col">
      <TopBar left={<IconButton label="Retour" icon={ArrowLeft} onClick={onBack} />} title="Détails" right={<IconButton label="Partager" icon={Share2} onClick={share} />} />

      <div className="px-page-margin pt-gutter-lg pb-gutter-xl flex flex-col gap-gutter-xl">
        <div className="relative rounded-xl overflow-hidden bg-surface-container shadow-sm">
          <img src={eventImage(event)} alt="" className="w-full h-56 object-cover" />
          <div className="absolute top-gutter-md left-gutter-md flex flex-wrap items-center gap-gutter-sm">
            <Tag>
              <cat.icon size={14} aria-hidden />
              {cat.label}
            </Tag>
            <Tag tone="white">
              <Utensils size={14} aria-hidden />
              Nourriture gratuite
            </Tag>
            {Boolean(Number(event.featured)) && (
              <Tag className="bg-primary text-on-primary">
                <Star size={14} aria-hidden />À la une
              </Tag>
            )}
          </div>
        </div>

        <section className="flex flex-col gap-gutter-md">
          <div className="flex flex-col gap-gutter-sm">
            <CertaintyLabel value={event.food_certainty} />
            <h1 className="font-headline text-headline-lg-mobile text-on-surface text-balance">{event.name}</h1>
          </div>

          <div className="bg-surface-container-lowest rounded-xl p-gutter-lg border border-surface-container flex flex-col gap-gutter-md">
            <div className="flex items-center gap-gutter-md">
              <span className="w-10 h-10 rounded-md bg-surface-container-low text-primary flex items-center justify-center shrink-0">
                <CalendarDays size={20} aria-hidden />
              </span>
              <div className="flex flex-col min-w-0">
                <span className="font-title text-title-md text-on-surface">{formatWhen(event)}</span>
                <span className="font-body text-body-sm text-on-surface-variant">
                  {Number(event.host_organizer) ? 'Publié' : 'Repéré'} {event.host_name ? `par ${event.host_name} ` : ''}
                  {timeAgo(event.created_at)}
                </span>
                {Boolean(Number(event.host_organizer)) && (
                  <span className="inline-flex items-center gap-1 font-label text-label-md text-success">
                    <BadgeCheck size={15} aria-hidden /> Organisateur vérifié
                  </span>
                )}
              </div>
            </div>
            <div className="flex items-center gap-gutter-md">
              <span className="w-10 h-10 rounded-md bg-surface-container-low text-primary flex items-center justify-center shrink-0">
                <MapPin size={20} aria-hidden />
              </span>
              <div className="flex flex-col min-w-0">
                <span className="font-title text-title-md text-on-surface">{event.location}</span>
                {km && <span className="font-body text-body-sm text-on-surface-variant">{town && town.id !== loc.city.id ? `${town.name} · ` : ''}{loc.isReal ? `À ${km} de toi` : `À ${km} du centre de ${loc.city.name}`}</span>}
              </div>
            </div>
          </div>

          {reg && !past && (
            <div className="rounded-xl p-gutter-lg border border-secondary-container bg-secondary-container/40 flex flex-col gap-gutter-sm">
              <div className="flex items-start gap-gutter-md">
                <span className="w-10 h-10 rounded-md bg-secondary-container text-on-secondary-container flex items-center justify-center shrink-0">
                  <ClipboardList size={20} aria-hidden />
                </span>
                <div className="flex flex-col min-w-0">
                  <h2 className="font-title text-title-md text-on-surface">Inscription obligatoire (gratuite)</h2>
                  <p className={cx('font-body text-body-sm', reg.closed ? 'text-error' : 'text-on-surface-variant')}>
                    {reg.closed ? 'Inscriptions closes' : reg.deadline ? `Inscriptions ouvertes jusqu’au ${reg.deadline} inclus` : 'Inscris-toi avant de venir'}
                  </p>
                </div>
              </div>
              {reg.info && <p className="font-body text-body-md text-on-surface text-pretty whitespace-pre-line break-words">{reg.info}</p>}
              {regUrl && !reg.closed && (
                <a
                  href={regUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-gutter-sm min-h-[48px] rounded-full bg-secondary text-on-secondary font-label text-label-lg px-gutter-lg active:scale-[0.98] transition duration-120"
                >
                  S'inscrire
                  <ExternalLink size={16} aria-hidden />
                  <span className="sr-only"> (ouvre un nouvel onglet)</span>
                </a>
              )}
            </div>
          )}

          {past ? (
            <p className="text-center font-body text-body-md text-on-surface-variant bg-surface-container-low rounded-full py-gutter-md">Cet événement est terminé.</p>
          ) : (
            <PrimaryButton variant={isGoing ? 'success' : 'primary'} icon={isGoing ? CircleCheck : PartyPopper} loading={toggleGoing.isPending} disabled={toggleGoing.isPending} onClick={onToggle} aria-pressed={isGoing}>
              {isGoing ? 'Tu y vas !' : "J'y vais"}
            </PrimaryButton>
          )}
          <PrimaryButton variant="outline" icon={MessageCircle} onClick={shareWhatsApp} className="min-h-[48px]">
            Prévenir mes amis sur WhatsApp
          </PrimaryButton>
        </section>

        {event.description && (
          <section className="flex flex-col gap-gutter-sm">
            <h2 className="font-headline text-headline-sm text-on-surface">Au menu</h2>
            <p className="font-body text-body-md text-on-surface-variant text-pretty whitespace-pre-line">{event.description}</p>
          </section>
        )}

        {coords && (
          <section className="flex flex-col gap-gutter-sm">
            <div className="flex items-center justify-between">
              <h2 className="font-headline text-headline-sm text-on-surface">Le lieu</h2>
              <a
                href={`https://www.google.com/maps/dir/?api=1&destination=${coords.lat},${coords.lng}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-gutter-xs min-h-[44px] text-primary font-label text-label-md hover:underline underline-offset-2"
              >
                Itinéraire
                <ExternalLink size={15} aria-hidden />
              </a>
            </div>
            <div className="relative h-40 rounded-xl overflow-hidden border border-surface-container">
              <EventMiniMap coords={coords} />
            </div>
          </section>
        )}

        <section className="flex flex-col gap-gutter-md">
          <div className="flex items-center justify-between">
            <h2 className="font-headline text-headline-sm text-on-surface">Qui y va</h2>
            <span className="font-label text-label-md text-primary tabular-nums">{count > 0 ? `${count} ${count > 1 ? 'vont' : 'va'} y aller` : ''}</span>
          </div>
          <div className="bg-surface-container-lowest rounded-xl p-gutter-md border border-surface-container flex items-center gap-gutter-md">
            {count > 0 ? <AvatarStack ids={isGoing ? [MY_ID, ...others] : ids} names={names} size={40} max={4} /> : <Users size={24} className="text-primary mx-gutter-sm" aria-hidden />}
            <span className="font-body text-body-md text-on-surface min-w-0">{whoText}</span>
          </div>
          {!past && (
            <div className="bg-secondary-container/40 rounded-xl p-gutter-md flex flex-col gap-gutter-sm">
              <p className="font-title text-title-md text-on-secondary-container">On y va ensemble ?</p>
              <p className="font-body text-body-sm text-on-surface-variant">Propose un point de rendez-vous ou demande qui part de ton quartier.</p>
              <div className="flex flex-wrap gap-gutter-sm">
                {COORDINATION_PROMPTS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => {
                      setComment(p);
                      inputRef.current?.focus();
                    }}
                    className="min-h-[44px] px-gutter-md rounded-full bg-surface-container-lowest border border-outline-variant font-label text-label-md text-on-surface hover:bg-surface-container-low active:scale-95 transition duration-120"
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>

        <section className="flex flex-col gap-gutter-md">
          <h2 className="font-headline text-headline-sm text-on-surface">Discussion ({comments.length})</h2>
          {comments.length === 0 ? (
            <p className="font-body text-body-md text-on-surface-variant">Pas encore de message. Pose une question ou dis bonjour !</p>
          ) : (
            <ul className="flex flex-col gap-gutter-md">
              {comments.map((c) => {
                const mine = c.user_email === MY_ID;
                const host = c.user_email === event.reporter_email;
                return (
                  <li
                    key={c.id}
                    className={cx(
                      'rounded-xl p-gutter-md border flex items-start gap-gutter-md',
                      mine ? 'bg-surface-container-low border-surface-container-high' : 'bg-surface-container-lowest border-surface-container',
                    )}
                  >
                    <Avatar userId={c.user_email} name={c.user_name} size={36} />
                    <div className="flex flex-col gap-gutter-xs min-w-0">
                      <div className="flex flex-wrap items-baseline gap-x-gutter-sm">
                        <span className="font-title text-title-md text-on-surface">
                          {displayName(c.user_email, c.user_name)}
                          {host && <span className="text-primary"> · Organisateur</span>}
                        </span>
                        <span className="font-body text-body-sm text-on-surface-variant">{timeAgo(c.created_at)}</span>
                      </div>
                      <button
                        type="button"
                        aria-haspopup="dialog"
                        aria-label={`${mine ? 'Ton message' : `Message de ${displayName(c.user_email, c.user_name)}`} : ${c.content}. Réagir, signaler${mine || isHost ? ' ou supprimer' : ''}`}
                        onClick={() =>
                          setSelected({
                            id: c.id,
                            author: displayName(c.user_email, c.user_name),
                            content: c.content,
                            mine,
                            reactions: c.reactions ?? [],
                          })
                        }
                        className="-mx-1 px-1 rounded-md text-left font-body text-body-md text-on-surface-variant break-words whitespace-pre-wrap hover:bg-surface-container-low"
                      >
                        {c.content}
                      </button>
                      <ReactionChips reactions={c.reactions ?? []} onToggle={(emoji) => ensureAccount('Crée ton compte pour réagir aux messages.') && react.mutate({ id: c.id, emoji })} />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {comments.length > 0 && <p className="font-body text-body-sm text-on-surface-variant -mt-gutter-xs">Touche un message pour réagir ou le signaler.</p>}
          {suspended ? (
            <SuspendedNotice until={suspended} onOpenRules={onOpenRules} />
          ) : (
            <form onSubmit={send} className="flex items-center gap-gutter-sm">
              <label className="flex-1">
                <span className="sr-only">Ton message</span>
                <input
                  ref={inputRef}
                  type="text"
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  maxLength={500}
                  placeholder={isHost ? 'Donne des nouvelles aux invités…' : 'Pose une question ou dis bonjour…'}
                  className="w-full min-h-[48px] px-gutter-lg rounded-full bg-surface-container-lowest text-on-surface placeholder:text-on-surface-variant border border-outline-variant focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary-container font-body text-body-md"
                />
              </label>
              <button
                type="submit"
                aria-label="Envoyer"
                disabled={!comment.trim() || addComment.isPending}
                className="w-12 h-12 rounded-full bg-primary text-on-primary inline-flex items-center justify-center shrink-0 disabled:opacity-50 active:scale-95 transition duration-120"
              >
                <Send size={19} aria-hidden />
              </button>
            </form>
          )}
        </section>

        {isHost && user && (
          <button
            type="button"
            disabled={remove.isPending}
            onClick={() => confirm(`Supprimer « ${event.name} » ? Ses « J'y vais » et ses commentaires seront supprimés aussi.`) && remove.mutate()}
            className="self-center inline-flex items-center gap-gutter-sm min-h-[44px] px-gutter-md rounded-full font-label text-label-md text-error hover:bg-error/5 disabled:opacity-50"
          >
            <Trash2 size={16} aria-hidden /> {Number(event.host_organizer) ? "Annuler l'événement" : 'Supprimer ce repas'}
          </button>
        )}
        {!isHost && (
          <button
            type="button"
            onClick={() => ensureAccount('Crée ton compte pour signaler un événement.') && setReporting(true)}
            aria-haspopup="dialog"
            className="self-center inline-flex items-center gap-gutter-sm min-h-[44px] px-gutter-md rounded-full font-label text-label-md text-on-surface-variant hover:bg-surface-container-low"
          >
            <Flag size={16} aria-hidden /> Signaler cet événement
          </button>
        )}
      </div>

      {selected && <MessageSheet scope={scope} message={selected} canDelete={selected.mine || isHost} ensureAccount={ensureAccount} onClose={() => setSelected(null)} onOpenRules={rulesFromSheet} />}
      {reporting && <ReportSheet type="event" id={event.id} title="Signaler cet événement" onClose={() => setReporting(false)} onOpenRules={rulesFromSheet} />}
    </div>
  );
}
