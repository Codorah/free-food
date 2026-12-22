import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, BadgeCheck, Briefcase, CalendarDays, Clock, ExternalLink, Eye, Hourglass, MapPin, MessageCircle, Palette, Pin, Plus, Sparkles, Star, Trash2, Users, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import toast from 'react-hot-toast';
import { IconButton, Menu, MenuRow, PrimaryButton, TopBar, cx } from '../components/ui';
import { friendlyError, request } from '../lib/api';
import { ORG_KINDS } from '../lib/organizer';
import { OFFER_KEYS, OFFER_PITCH, SHOW_MEMBERS_FROM, fcfa, offerPerks, plural, type Offer, type OfferKey } from '../lib/offers';
import { CITIES, cityOf } from '../lib/cities';
import { useLocation } from '../lib/location';
import { useSubPages } from '../lib/subPages';
import { useDialog } from '../lib/useDialog';
import PosterStudio from '../components/PosterStudio';
import { posterDate } from '../lib/posterTemplates';
import { categoryOf, eventImage, formatWhen } from '../lib/events';

interface OrgEvent {
  id: number;
  name: string;
  date: string;
  time: string | null;
  location: string;
  type: string | null;
  latitude: number | null;
  longitude: number | null;
  poster_url: string | null;
  view_count: number;
  featured_until: number | null;
  participant_count: number;
  comment_count: number;
}
interface BoostRow {
  id: number;
  event_id: number;
  event_name: string;
  offer: string;
  amount: number;
  days: number;
  city: string | null;
  status: 'pending' | 'approved' | 'refused';
}
interface OrganizerMe {
  role: 'user' | 'organizer';
  account_type: 'user' | 'organizer';
  request: { org_name: string; kind: string | null; status: 'pending' | 'approved' | 'refused'; created_at: string } | null;
  events: OrgEvent[];
  boosts: BoostRow[];
  offers: Record<OfferKey, Offer>;
  /** Every offer name, old ones included, for the history. */
  offer_labels: Record<string, string>;
  banner_design_price: number;
  payment_number: string | null;
  /** Accounts on the app: who can see a pinned event. */
  members: number;
}

const post = (body: unknown): RequestInit => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const card = 'bg-surface-container-lowest rounded-xl border border-surface-container shadow-card';
const inputCls =
  'w-full min-h-[48px] px-gutter-lg rounded-md bg-surface-container-lowest text-on-surface border border-outline-variant focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary-container font-body text-body-md';

function useOrganizer() {
  return useQuery({ queryKey: ['organizer'], queryFn: () => request<OrganizerMe>('/api/organizer/me') });
}

function RequestForm() {
  const qc = useQueryClient();
  const [org, setOrg] = useState('');
  const [kind, setKind] = useState(ORG_KINDS[0]);
  const [contact, setContact] = useState('');
  const [message, setMessage] = useState('');
  const send = useMutation({
    mutationFn: () => request('/api/organizer/request', post({ org_name: org, kind, contact, message })),
    onSuccess: () => {
      toast.success('Demande envoyée !');
      void qc.invalidateQueries({ queryKey: ['organizer'] });
    },
    onError: (e) => toast.error(e.message),
  });
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        send.mutate();
      }}
      className={cx(card, 'p-gutter-lg flex flex-col gap-gutter-md')}
    >
      <h2 className="font-headline text-headline-sm text-on-surface">Devenir organisateur vérifié</h2>
      <p className="font-body text-body-md text-on-surface-variant">Gratuit. L'équipe vérifie que ton organisation existe vraiment, en général sous 48 h.</p>
      <ul className="flex flex-col gap-gutter-xs font-body text-body-md text-on-surface">
        {['Le badge « Organisateur vérifié » : les gens savent que c’est sérieux', 'Tes chiffres : vues, « J’y vais », commentaires', 'Épingler tes événements en haut de l’accueil'].map((t) => (
          <li key={t} className="flex items-start gap-gutter-sm">
            <BadgeCheck size={16} className="text-success shrink-0 mt-1" aria-hidden />
            {t}
          </li>
        ))}
      </ul>
      <label className="flex flex-col gap-gutter-xs">
        <span className="font-label text-label-md">Nom de ton organisation</span>
        <input value={org} onChange={(e) => setOrg(e.target.value)} required maxLength={80} className={inputCls} placeholder="Ex. CUBE Lomé" />
      </label>
      <label className="flex flex-col gap-gutter-xs">
        <span className="font-label text-label-md">Tu organises surtout</span>
        <select value={kind} onChange={(e) => setKind(e.target.value)} className={inputCls}>
          {ORG_KINDS.map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-gutter-xs">
        <span className="font-label text-label-md">Où on peut voir ton organisation (facultatif)</span>
        <input value={contact} onChange={(e) => setContact(e.target.value)} maxLength={60} className={inputCls} placeholder="Page Facebook, Instagram, site, WhatsApp…" />
        <span className="font-body text-body-sm text-on-surface-variant">Ça aide l'équipe à valider plus vite.</span>
      </label>
      <label className="flex flex-col gap-gutter-xs">
        <span className="font-label text-label-md">Un mot pour l'équipe (facultatif)</span>
        <textarea value={message} onChange={(e) => setMessage(e.target.value)} maxLength={500} rows={3} className={cx(inputCls, 'py-gutter-md')} placeholder="Ce que tu organises, depuis quand, combien de personnes viennent…" />
      </label>
      <PrimaryButton type="submit" icon={Briefcase} loading={send.isPending} disabled={send.isPending}>
        Envoyer ma demande
      </PrimaryButton>
    </form>
  );
}

/** Bottom sheet: choose an offer (and the town for the alert), then see how to pay. */
function PromoteSheet({ event, me, onClose, onOpenOffers }: { event: OrgEvent; me: OrganizerMe; onClose: () => void; onOpenOffers: () => void }) {
  const qc = useQueryClient();
  const loc = useLocation();
  const [offer, setOffer] = useState<OfferKey>('boost_alert');
  const [design, setDesign] = useState(false);
  const [city, setCity] = useState(() => (event.latitude != null && event.longitude != null ? cityOf({ lat: event.latitude, lng: event.longitude }) : loc.city).id);
  const [done, setDone] = useState<{ id: number; amount: number } | null>(null);
  const chosen = me.offers[offer];
  const create = useMutation({
    mutationFn: () => request<{ id: number; amount: number }>('/api/organizer/boosts', post({ event_id: event.id, offer, with_design: design, city: chosen.alert ? city : undefined })),
    onSuccess: (b) => {
      setDone(b);
      void qc.invalidateQueries({ queryKey: ['organizer'] });
    },
    onError: (e) => toast.error(e.message),
  });
  const dialogRef = useDialog<HTMLDivElement>(onClose);
  const total = chosen.amount + (design ? me.banner_design_price : 0);
  const cityName = CITIES.find((c) => c.id === city)?.name ?? 'ta ville';

  return (
    <motion.div className="absolute inset-0 z-[70] flex flex-col justify-end" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <button type="button" tabIndex={-1} aria-hidden="true" className="absolute inset-0 bg-black/40" onClick={onClose} />
      <motion.div
        ref={dialogRef}
        data-layer
        role="dialog"
        aria-modal="true"
        aria-labelledby="promote-title"
        initial={{ y: 40 }}
        animate={{ y: 0 }}
        exit={{ y: 40 }}
        className="relative bg-surface rounded-t-xl p-page-margin pb-gutter-xl flex flex-col gap-gutter-md max-h-[90%] overflow-y-auto outline-none"
      >
        <div className="flex items-start justify-between gap-gutter-md">
          <h2 id="promote-title" className="font-headline text-headline-sm text-on-surface">
            {done ? 'Plus qu’à payer' : `Épingler « ${event.name} »`}
          </h2>
          <IconButton label="Fermer" icon={X} onClick={onClose} />
        </div>
        {done ? (
          <div className="flex flex-col gap-gutter-md">
            <ol className="flex flex-col gap-gutter-sm font-body text-body-lg text-on-surface">
              <li>
                1. Envoie <strong className="tabular-nums">{fcfa(done.amount)}</strong> par Flooz ou Mixx
                {me.payment_number ? (
                  <>
                    {' '}
                    au <strong className="tabular-nums">{me.payment_number}</strong>
                  </>
                ) : null}
                .
              </li>
              <li>
                2. Mets la référence <strong className="tabular-nums">BOOST-{done.id}</strong> dans le message.
              </li>
              <li>3. {me.payment_number ? "L'équipe vérifie et active : ta carte passe en vert en haut de l'accueil." : "L'équipe t'appelle sur ton numéro pour le paiement, puis active ta carte verte."}</li>
            </ol>
            <p className="font-body text-body-md text-on-surface-variant">Tu reçois une notification dans la cloche dès que c'est actif. Paiement non retrouvé : rien n'est activé.</p>
            <PrimaryButton onClick={onClose}>Compris</PrimaryButton>
          </div>
        ) : (
          <>
            <p className="font-body text-body-md text-on-surface-variant">
              {me.members >= SHOW_MEMBERS_FROM ? `${plural(me.members, 'membre')} voient l'accueil. ` : ''}Ta carte passe en vert, tout en haut de l'accueil.
            </p>
            <div role="radiogroup" aria-label="Offre" className="flex flex-col gap-gutter-sm">
              {OFFER_KEYS.map((k) => {
                const o = me.offers[k];
                const on = offer === k;
                return (
                  <button
                    key={k}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => setOffer(k)}
                    className={cx('flex flex-col gap-gutter-xs p-gutter-md rounded-lg border-2 text-left', on ? 'border-success bg-[#effaf2]' : 'border-outline-variant bg-surface-container-lowest')}
                  >
                    <span className="flex items-center justify-between gap-gutter-md">
                      <span className="flex flex-col">
                        <span className="font-title text-title-md text-on-surface">{o.label}</span>
                        <span className="font-body text-body-sm text-on-surface-variant">{OFFER_PITCH[k]}</span>
                      </span>
                      <span className="font-headline text-title-lg text-success tabular-nums shrink-0">{fcfa(o.amount)}</span>
                    </span>
                    {on && (
                      <ul className="flex flex-col gap-0.5 pt-gutter-xs font-body text-body-sm text-on-surface">
                        {offerPerks(o).map((t) => (
                          <li key={t}>✓ {t}</li>
                        ))}
                      </ul>
                    )}
                  </button>
                );
              })}
            </div>
            {chosen.alert && (
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-on-surface">Ville qui reçoit l'alerte</span>
                <select value={city} onChange={(e) => setCity(e.target.value)} className={inputCls}>
                  {CITIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <span className="font-body text-body-sm text-on-surface-variant">Tous les membres de {cityName} verront ton événement dans leur cloche.</span>
              </label>
            )}
            <label className="flex items-start gap-gutter-sm min-h-[44px] font-body text-body-md text-on-surface">
              <input type="checkbox" checked={design} onChange={(e) => setDesign(e.target.checked)} className="mt-0.5 w-5 h-5 shrink-0 accent-[var(--color-primary)]" />
              <span>
                L'équipe fait mon affiche (+ {fcfa(me.banner_design_price)})
                {!event.poster_url && <span className="block font-body text-body-sm text-on-surface-variant">Ou crée-la toi-même, gratuitement, avec « Créer l'affiche ».</span>}
              </span>
            </label>
            <PrimaryButton icon={Pin} loading={create.isPending} disabled={create.isPending} onClick={() => create.mutate()}>
              Épingler · {fcfa(total)}
            </PrimaryButton>
            <button type="button" onClick={onOpenOffers} className="self-center min-h-[44px] font-label text-label-md text-primary underline underline-offset-2">
              Comparer les offres en détail
            </button>
          </>
        )}
      </motion.div>
    </motion.div>
  );
}

const STATUS: Record<string, string> = { pending: 'En attente du paiement', approved: 'Activée', refused: 'Non activée' };

type Page = { kind: 'events' } | { kind: 'event'; id: number } | { kind: 'promos' } | { kind: 'org' };

const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const when = (e: OrgEvent) =>
  new Date(`${e.date}T00:00`).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' }) + (e.time ? ` · ${e.time.replace(':', 'h')}` : '');

function StatTiles({ views, going, comments }: { views: number; going: number; comments: number }) {
  return (
    <section aria-label="Statistiques" className="grid grid-cols-3 gap-gutter-sm">
      {[
        { icon: Eye, label: 'Vues', value: views },
        { icon: Users, label: "J'y vais", value: going },
        { icon: MessageCircle, label: 'Commentaires', value: comments },
      ].map((s) => (
        <div key={s.label} className={cx(card, 'p-gutter-md flex flex-col items-center gap-gutter-xs')}>
          <s.icon size={20} className="text-primary" aria-hidden />
          <span className="font-headline text-headline-md text-on-surface tabular-nums">{s.value}</span>
          <span className="font-body text-body-sm text-on-surface-variant">{s.label}</span>
        </div>
      ))}
    </section>
  );
}

function Status({ me }: { me: OrganizerMe }) {
  if (me.role === 'organizer')
    return (
      <span className="self-start inline-flex items-center gap-1 px-gutter-sm py-0.5 rounded-full bg-[#d9f2e0] text-success font-label text-label-sm">
        <BadgeCheck size={14} aria-hidden /> Organisateur vérifié
      </span>
    );
  if (me.request?.status === 'pending')
    return (
      <span className="self-start inline-flex items-center gap-1 px-gutter-sm py-0.5 rounded-full bg-secondary-container text-on-secondary-container font-label text-label-sm">
        <Hourglass size={14} aria-hidden /> Validation en cours
      </span>
    );
  return <span className="self-start px-gutter-sm py-0.5 rounded-full bg-surface-container-high text-on-surface-variant font-label text-label-sm">Compte personnel</span>;
}

/** Start page: who I am, the big « Créer » button, my numbers, then one menu. */
function Home({ me, onCreate, go }: { me: OrganizerMe; onCreate: () => void; go: (p: Page) => void }) {
  const totals = me.events.reduce((t, e) => ({ views: t.views + e.view_count, going: t.going + e.participant_count, comments: t.comments + e.comment_count }), { views: 0, going: 0, comments: 0 });
  const upcoming = me.events.filter((e) => e.date >= todayIso()).length;
  const pendingBoosts = me.boosts.filter((b) => b.status === 'pending').length;
  const organizer = me.role === 'organizer';
  const pending = me.request?.status === 'pending';
  return (
    <>
      <section className="rounded-xl p-gutter-lg flex flex-col gap-gutter-md bg-gradient-to-br from-primary-container to-secondary-container">
        <div className="flex items-center gap-gutter-md">
          <span className="w-12 h-12 shrink-0 rounded-full bg-surface-container-lowest text-primary flex items-center justify-center">
            <Briefcase size={24} aria-hidden />
          </span>
          <div className="min-w-0 flex flex-col gap-gutter-xs">
            <h1 className="font-headline text-headline-sm text-on-surface truncate">{me.request?.org_name ?? 'Mon espace organisateur'}</h1>
            <Status me={me} />
          </div>
        </div>
        <PrimaryButton icon={Plus} onClick={onCreate}>
          Créer un événement
        </PrimaryButton>
      </section>

      <StatTiles {...totals} />

      <Menu label="Fonctions organisateur">
        <MenuRow icon={CalendarDays} label="Mes événements" hint={`${me.events.length} publié${me.events.length > 1 ? 's' : ''} · ${upcoming} à venir`} onClick={() => go({ kind: 'events' })} />
        <MenuRow
          icon={Pin}
          label="Épingler un événement"
          hint={organizer ? `En vert, en haut de l’accueil, dès ${fcfa(me.offers.boost.amount)}` : 'Après la validation de ton organisation'}
          badge={pendingBoosts || undefined}
          onClick={() => go({ kind: 'promos' })}
        />
        <MenuRow
          icon={BadgeCheck}
          label="Mon organisation"
          hint={organizer ? 'Badge vérifié actif' : pending ? "L'équipe vérifie ta demande" : 'Devenir organisateur officiel'}
          onClick={() => go({ kind: 'org' })}
        />
      </Menu>
    </>
  );
}

function EventsPage({ me, go }: { me: OrganizerMe; go: (p: Page) => void }) {
  const today = todayIso();
  const groups = [
    { title: 'À venir', items: me.events.filter((e) => e.date >= today).reverse() },
    { title: 'Passés', items: me.events.filter((e) => e.date < today) },
  ].filter((g) => g.items.length);
  if (!me.events.length) return <p className="font-body text-body-md text-on-surface-variant">Tu n'as encore rien publié. Touche « Créer un événement » sur la page précédente.</p>;
  return (
    <>
      {groups.map((g) => (
        <section key={g.title} className="flex flex-col gap-gutter-sm">
          <h2 className="font-label text-label-lg text-on-surface-variant uppercase tracking-wide">{g.title}</h2>
          <Menu>
            {g.items.map((e) => (
              <MenuRow
                key={e.id}
                icon={e.featured_until ? Star : CalendarDays}
                label={e.name}
                hint={`${when(e)} · ${e.participant_count} J'y vais`}
                onClick={() => go({ kind: 'event', id: e.id })}
              />
            ))}
          </Menu>
        </section>
      ))}
    </>
  );
}

function EventPage({ me, id, onOpenEvent, onPromote, onGone }: { me: OrganizerMe; id: number; onOpenEvent: (id: number) => void; onPromote: (e: OrgEvent) => void; onGone: () => void }) {
  const qc = useQueryClient();
  const e = me.events.find((x) => x.id === id);
  const cancel = useMutation({
    mutationFn: () => request(`/api/organizer/events/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast.success('Événement annulé');
      void qc.invalidateQueries({ queryKey: ['organizer'] });
      void qc.invalidateQueries({ queryKey: ['events'] });
      onGone();
    },
    onError: (err) => toast.error(err.message),
  });
  const [studio, setStudio] = useState(false);
  const savePoster = useMutation({
    mutationFn: async (file: File) => {
      const form = new FormData();
      form.append('image', file);
      const { url } = await request<{ url: string }>('/api/upload', { method: 'POST', body: form });
      return request(`/api/organizer/events/${id}/poster`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ poster_url: url }) });
    },
    onSuccess: () => {
      setStudio(false);
      toast.success('Affiche enregistrée 🎨');
      void qc.invalidateQueries({ queryKey: ['organizer'] });
      void qc.invalidateQueries({ queryKey: ['events'] });
      void qc.invalidateQueries({ queryKey: ['event', id] });
    },
    onError: (err) => toast.error(friendlyError(err, "L'affiche n'a pas pu être enregistrée, réessaie.")),
  });
  if (!e) return <p className="font-body text-body-md text-on-surface-variant">Cet événement n'existe plus.</p>;
  const pendingBoost = me.boosts.some((b) => b.event_id === e.id && b.status === 'pending');
  const past = e.date < todayIso();
  return (
    <>
      <div className="relative rounded-xl overflow-hidden bg-surface-container">
        <img src={eventImage(e)} alt="" className="w-full aspect-[16/9] object-cover" />
        {!past && (
          <button
            type="button"
            onClick={() => setStudio(true)}
            className="absolute bottom-gutter-sm right-gutter-sm inline-flex items-center gap-gutter-xs min-h-[44px] px-gutter-md rounded-full bg-surface-container-lowest/95 text-on-surface font-label text-label-md shadow-sm"
          >
            <Palette size={16} className="text-primary" aria-hidden />
            {e.poster_url ? "Changer l'affiche" : "Créer l'affiche"}
          </button>
        )}
      </div>
      <section className="flex flex-col gap-gutter-xs">
        <h1 className="font-headline text-headline-md text-on-surface text-balance">{e.name}</h1>
        <p className="flex items-center gap-gutter-xs font-body text-body-md text-on-surface-variant">
          <Clock size={16} aria-hidden /> {when(e)}
        </p>
        <p className="flex items-center gap-gutter-xs font-body text-body-md text-on-surface-variant">
          <MapPin size={16} aria-hidden /> {e.location}
        </p>
        {e.featured_until ? (
          <span className="self-start mt-gutter-xs inline-flex items-center gap-1 px-gutter-sm py-0.5 rounded-full bg-success text-on-success font-label text-label-sm">
            <Pin size={12} aria-hidden /> Épinglé jusqu'au {new Date(e.featured_until).toLocaleDateString('fr-FR')}
          </span>
        ) : pendingBoost ? (
          <span className="self-start mt-gutter-xs font-label text-label-md text-primary">Épinglage en attente du paiement</span>
        ) : null}
      </section>

      <StatTiles views={e.view_count} going={e.participant_count} comments={e.comment_count} />

      <div className="flex flex-col gap-gutter-sm">
        <PrimaryButton variant="outline" icon={ExternalLink} onClick={() => onOpenEvent(e.id)}>
          Voir la page publique
        </PrimaryButton>
        {me.role === 'organizer' && !past && !e.featured_until && !pendingBoost && (
          <PrimaryButton icon={Pin} onClick={() => onPromote(e)} className="bg-success hover:bg-success">
            Épingler en haut de l'accueil
          </PrimaryButton>
        )}
        {me.role !== 'organizer' && !past && (
          <p className="font-body text-body-sm text-on-surface-variant text-center">Une fois ton organisation validée, tu pourras épingler cet événement en haut de l'accueil.</p>
        )}
        <button
          type="button"
          disabled={cancel.isPending}
          onClick={() => confirm(`Annuler « ${e.name} » ? L'événement, ses « J'y vais » et ses commentaires seront supprimés.`) && cancel.mutate()}
          className="inline-flex items-center justify-center gap-gutter-sm min-h-[52px] rounded-full font-label text-label-lg text-error hover:bg-error/5 disabled:opacity-50"
        >
          <Trash2 size={18} aria-hidden /> Annuler l'événement
        </button>
      </div>
      <AnimatePresence>
        {studio && (
          <PosterStudio
            key="studio"
            initial={{ title: e.name, when: formatWhen(e), place: e.location, tag: categoryOf(e.type).label, badge: 'Repas offert', date: posterDate(e.date, e.time) }}
            onClose={() => setStudio(false)}
            onDone={(file) => savePoster.mutateAsync(file)}
          />
        )}
      </AnimatePresence>
    </>
  );
}

function PromosPage({ me, go, onOpenOffers }: { me: OrganizerMe; go: (p: Page) => void; onOpenOffers: () => void }) {
  const organizer = me.role === 'organizer';
  const upcoming = me.events.filter((e) => e.date >= todayIso() && !e.featured_until).length;
  return (
    <>
      <section className="flex flex-col gap-gutter-sm">
        <h2 className="font-headline text-headline-sm text-on-surface">Faire venir plus de monde</h2>
        <p className="font-body text-body-md text-on-surface-variant">Ta carte passe en vert, tout en haut de l'accueil{me.members >= SHOW_MEMBERS_FROM ? `, devant ${plural(me.members, 'membre')}` : ''}. Publier reste gratuit.</p>
        {OFFER_KEYS.map((k) => (
          <div key={k} className={cx('rounded-xl p-gutter-lg flex items-center justify-between gap-gutter-md border-2', me.offers[k].alert ? 'border-success bg-[#effaf2]' : 'border-outline-variant bg-surface-container-lowest')}>
            <span className="flex flex-col">
              <span className="font-title text-title-md text-on-surface">{me.offers[k].label}</span>
              <span className="font-body text-body-sm text-on-surface-variant">
                {me.offers[k].days} jours en haut{me.offers[k].alert ? ' + alerte à toute la ville' : ''}
              </span>
            </span>
            <span className="font-headline text-title-lg text-success tabular-nums shrink-0">{fcfa(me.offers[k].amount)}</span>
          </div>
        ))}
        <button type="button" onClick={onOpenOffers} className="self-start inline-flex items-center gap-gutter-xs min-h-[44px] font-label text-label-md text-primary">
          <Sparkles size={16} aria-hidden /> Tout savoir sur les offres
        </button>
        {organizer ? (
          <PrimaryButton icon={CalendarDays} onClick={() => go({ kind: 'events' })} disabled={!me.events.length}>
            {upcoming ? `Choisir un événement (${upcoming} à venir)` : 'Choisir un événement'}
          </PrimaryButton>
        ) : (
          <>
            <p className="font-body text-body-md text-on-surface-variant">L'épinglage est réservé aux organisations validées par l'équipe (gratuit, sous 48 h en général).</p>
            <PrimaryButton variant="soft" icon={BadgeCheck} onClick={() => go({ kind: 'org' })}>
              Faire valider mon organisation
            </PrimaryButton>
          </>
        )}
      </section>

      {me.boosts.length > 0 && (
        <section className="flex flex-col gap-gutter-sm">
          <h2 className="font-headline text-headline-sm text-on-surface">Mes épinglages</h2>
          <ul className={cx(card, 'divide-y divide-surface-container')}>
            {me.boosts.map((b) => (
              <li key={b.id} className="p-gutter-md flex items-center justify-between gap-gutter-md">
                <span className="flex flex-col min-w-0">
                  <span className="font-title text-title-md text-on-surface truncate">{b.event_name}</span>
                  <span className="font-body text-body-sm text-on-surface-variant">
                    {me.offer_labels[b.offer] ?? b.offer} · {fcfa(b.amount)} · BOOST-{b.id}
                    {b.city ? ` · alerte ${CITIES.find((c) => c.id === b.city)?.name ?? b.city}` : ''}
                  </span>
                </span>
                <span className={cx('shrink-0 font-label text-label-md', b.status === 'approved' ? 'text-success' : b.status === 'refused' ? 'text-on-surface-variant' : 'text-primary')}>{STATUS[b.status]}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function OrgPage({ me }: { me: OrganizerMe }) {
  if (me.role === 'organizer')
    return (
      <div className={cx(card, 'p-gutter-lg flex items-center gap-gutter-md')}>
        <BadgeCheck size={28} className="text-success shrink-0" aria-hidden />
        <div className="flex flex-col">
          <span className="font-title text-title-lg text-on-surface">{me.request?.org_name ?? 'Organisateur'}</span>
          {me.request?.kind && <span className="font-body text-body-md text-on-surface-variant">{me.request.kind}</span>}
          <span className="font-label text-label-md text-success">Organisateur vérifié : le badge apparaît sur tes événements.</span>
        </div>
      </div>
    );
  if (me.request?.status === 'pending')
    return (
      <div className={cx(card, 'p-gutter-lg flex items-start gap-gutter-md')}>
        <Hourglass size={24} className="text-primary shrink-0 mt-0.5" aria-hidden />
        <div className="flex flex-col gap-gutter-xs">
          <span className="font-title text-title-lg text-on-surface">Demande en cours de validation</span>
          <span className="font-body text-body-md text-on-surface-variant">
            « {me.request.org_name} » : l'équipe vérifie ta demande. Tu peux déjà publier tes événements ; le badge et les promotions arrivent dès la validation.
          </span>
        </div>
      </div>
    );
  return (
    <>
      {me.request?.status === 'refused' && <p className="font-body text-body-md text-on-surface-variant">Ta dernière demande n'a pas été retenue. Tu peux en refaire une avec plus de détails.</p>}
      <RequestForm />
    </>
  );
}

const TITLES: Record<Page['kind'], string> = { events: 'Mes événements', event: 'Événement', promos: 'Épingler', org: 'Mon organisation' };

export default function OrganizerSpace({ onBack, onCreate, onOpenEvent, onOpenOffers }: { onBack: () => void; onCreate: () => void; onOpenEvent: (id: number) => void; onOpenOffers: () => void }) {
  const { data: me, error } = useOrganizer();
  const [promote, setPromote] = useState<OrgEvent | null>(null);
  const { page, go, back } = useSubPages<Page>('organizerPage');
  const up = page ? back : onBack;
  const dialogRef = useDialog<HTMLDivElement>(up);

  return (
    <motion.div ref={dialogRef} data-layer role="dialog" aria-modal="true" aria-label="Espace organisateur" initial={{ x: 24, opacity: 0 }} animate={{ x: 0, opacity: 1 }} className="absolute inset-0 z-50 bg-surface overflow-y-auto outline-none">
      <TopBar left={<IconButton label={page ? 'Retour' : 'Fermer l’espace organisateur'} icon={ArrowLeft} onClick={up} />} title={page ? TITLES[page.kind] : 'Espace organisateur'} />
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={page ? JSON.stringify(page) : 'home'}
          initial={{ x: 16, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="px-page-margin pt-gutter-md pb-gutter-xl flex flex-col gap-gutter-lg"
        >
          {!me ? (
            <p className="font-body text-body-md text-on-surface-variant">{error ? error.message : 'Chargement…'}</p>
          ) : !page ? (
            <Home me={me} onCreate={onCreate} go={go} />
          ) : page.kind === 'events' ? (
            <EventsPage me={me} go={go} />
          ) : page.kind === 'event' ? (
            <EventPage me={me} id={page.id} onOpenEvent={onOpenEvent} onPromote={setPromote} onGone={back} />
          ) : page.kind === 'promos' ? (
            <PromosPage me={me} go={go} onOpenOffers={onOpenOffers} />
          ) : (
            <OrgPage me={me} />
          )}
        </motion.div>
      </AnimatePresence>
      <AnimatePresence>{promote && me && <PromoteSheet key="promote" event={promote} me={me} onClose={() => setPromote(null)} onOpenOffers={onOpenOffers} />}</AnimatePresence>
    </motion.div>
  );
}
