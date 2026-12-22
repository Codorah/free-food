import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, BadgeCheck, Briefcase, CalendarDays, Clock, ExternalLink, Eye, Hourglass, MapPin, Megaphone, MessageCircle, Plus, Star, Trash2, Users, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import toast from 'react-hot-toast';
import { IconButton, Menu, MenuRow, PrimaryButton, TopBar, cx } from '../components/ui';
import { request } from '../lib/api';
import { ORG_KINDS } from '../lib/organizer';
import { useSubPages } from '../lib/subPages';
import { useDialog } from '../lib/useDialog';

interface Offer {
  label: string;
  amount: number;
  days: number;
}
interface OrgEvent {
  id: number;
  name: string;
  date: string;
  time: string | null;
  location: string;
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
  status: 'pending' | 'approved' | 'refused';
}
interface OrganizerMe {
  role: 'user' | 'organizer';
  account_type: 'user' | 'organizer';
  request: { org_name: string; kind: string | null; status: 'pending' | 'approved' | 'refused'; created_at: string } | null;
  events: OrgEvent[];
  boosts: BoostRow[];
  offers: Record<'boost' | 'boost_banner', Offer>;
  banner_design_price: number;
  payment_number: string | null;
}

const post = (body: unknown): RequestInit => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const fcfa = (n: number) => `${n.toLocaleString('fr-FR')} FCFA`;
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
      <h2 className="font-headline text-headline-sm text-on-surface">Devenir organisateur officiel</h2>
      <ul className="flex flex-col gap-gutter-xs font-body text-body-md text-on-surface-variant">
        <li>✓ Badge « Organisateur vérifié » sur tes événements</li>
        <li>✓ Statistiques : vues, « J'y vais », commentaires</li>
        <li>✓ Promotion de tes événements à la une</li>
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
        <span className="font-label text-label-md">Contact (facultatif)</span>
        <input value={contact} onChange={(e) => setContact(e.target.value)} maxLength={60} className={inputCls} placeholder="Page Facebook, WhatsApp…" />
      </label>
      <label className="flex flex-col gap-gutter-xs">
        <span className="font-label text-label-md">Un mot pour l'équipe (facultatif)</span>
        <textarea value={message} onChange={(e) => setMessage(e.target.value)} maxLength={500} rows={3} className={cx(inputCls, 'py-gutter-md')} />
      </label>
      <PrimaryButton type="submit" icon={Briefcase} loading={send.isPending} disabled={send.isPending}>
        Envoyer ma demande
      </PrimaryButton>
    </form>
  );
}

/** Bottom sheet: choose an offer, then see how to pay. */
function PromoteSheet({ event, me, onClose }: { event: OrgEvent; me: OrganizerMe; onClose: () => void }) {
  const qc = useQueryClient();
  const [offer, setOffer] = useState<'boost' | 'boost_banner'>('boost');
  const [design, setDesign] = useState(false);
  const [done, setDone] = useState<{ id: number; amount: number } | null>(null);
  const create = useMutation({
    mutationFn: () => request<{ id: number; amount: number }>('/api/organizer/boosts', post({ event_id: event.id, offer, with_design: offer === 'boost_banner' && design })),
    onSuccess: (b) => {
      setDone(b);
      void qc.invalidateQueries({ queryKey: ['organizer'] });
    },
    onError: (e) => toast.error(e.message),
  });
  const dialogRef = useDialog<HTMLDivElement>(onClose);
  const total = me.offers[offer].amount + (offer === 'boost_banner' && design ? me.banner_design_price : 0);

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
            Promouvoir « {event.name} »
          </h2>
          <IconButton label="Fermer" icon={X} onClick={onClose} />
        </div>
        {done ? (
          <div className="flex flex-col gap-gutter-md">
            <p className="font-body text-body-lg text-on-surface">
              Envoie <strong>{fcfa(done.amount)}</strong> par Flooz ou Mixx
              {me.payment_number ? (
                <>
                  {' '}
                  au <strong className="tabular-nums">{me.payment_number}</strong>
                </>
              ) : null}{' '}
              avec la référence <strong>BOOST-{done.id}</strong>.
            </p>
            <p className="font-body text-body-md text-on-surface-variant">
              {me.payment_number ? 'Ton événement passe à la une dès que le paiement est validé.' : "L'équipe te contacte sur ton numéro pour le paiement. Ton événement passe à la une dès validation."}
            </p>
            <PrimaryButton onClick={onClose}>Compris</PrimaryButton>
          </div>
        ) : (
          <>
            <div role="radiogroup" aria-label="Offre" className="flex flex-col gap-gutter-sm">
              {(['boost', 'boost_banner'] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={offer === k}
                  onClick={() => setOffer(k)}
                  className={cx('flex items-center justify-between gap-gutter-md p-gutter-md rounded-lg border text-left', offer === k ? 'border-primary ring-2 ring-primary-container bg-primary/5' : 'border-outline-variant bg-surface-container-lowest')}
                >
                  <span className="flex flex-col">
                    <span className="font-title text-title-md text-on-surface">{me.offers[k].label}</span>
                    <span className="font-body text-body-sm text-on-surface-variant">
                      À la une pendant {me.offers[k].days} jours{k === 'boost_banner' ? ' + ta bannière' : ''}
                    </span>
                  </span>
                  <span className="font-headline text-title-lg text-primary tabular-nums shrink-0">{fcfa(me.offers[k].amount)}</span>
                </button>
              ))}
            </div>
            {offer === 'boost_banner' && (
              <label className="flex items-center gap-gutter-sm min-h-[44px] font-body text-body-md text-on-surface">
                <input type="checkbox" checked={design} onChange={(e) => setDesign(e.target.checked)} className="w-5 h-5 accent-[var(--color-primary)]" />
                L'équipe crée ma bannière (+ {fcfa(me.banner_design_price)})
              </label>
            )}
            <PrimaryButton icon={Megaphone} loading={create.isPending} disabled={create.isPending} onClick={() => create.mutate()}>
              Demander la promotion · {fcfa(total)}
            </PrimaryButton>
            <p className="font-body text-body-sm text-on-surface-variant text-center">Paiement par Flooz ou Mixx. La publication reste gratuite, la promotion est optionnelle.</p>
          </>
        )}
      </motion.div>
    </motion.div>
  );
}

const STATUS: Record<string, string> = { pending: 'En attente de paiement', approved: 'Active', refused: 'Refusée' };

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
          icon={Megaphone}
          label="Promotions"
          hint={organizer ? 'Mettre un événement à la une' : 'Après la validation de ton organisation'}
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
  if (!e) return <p className="font-body text-body-md text-on-surface-variant">Cet événement n'existe plus.</p>;
  const pendingBoost = me.boosts.some((b) => b.event_id === e.id && b.status === 'pending');
  const past = e.date < todayIso();
  return (
    <>
      <section className="flex flex-col gap-gutter-xs">
        <h1 className="font-headline text-headline-md text-on-surface text-balance">{e.name}</h1>
        <p className="flex items-center gap-gutter-xs font-body text-body-md text-on-surface-variant">
          <Clock size={16} aria-hidden /> {when(e)}
        </p>
        <p className="flex items-center gap-gutter-xs font-body text-body-md text-on-surface-variant">
          <MapPin size={16} aria-hidden /> {e.location}
        </p>
        {e.featured_until ? (
          <span className="self-start mt-gutter-xs inline-flex items-center gap-1 px-gutter-sm py-0.5 rounded-full bg-primary text-on-primary font-label text-label-sm">
            <Star size={12} aria-hidden /> À la une jusqu'au {new Date(e.featured_until).toLocaleDateString('fr-FR')}
          </span>
        ) : pendingBoost ? (
          <span className="self-start mt-gutter-xs font-label text-label-md text-primary">Promotion en attente de paiement</span>
        ) : null}
      </section>

      <StatTiles views={e.view_count} going={e.participant_count} comments={e.comment_count} />

      <div className="flex flex-col gap-gutter-sm">
        <PrimaryButton variant="outline" icon={ExternalLink} onClick={() => onOpenEvent(e.id)}>
          Voir la page publique
        </PrimaryButton>
        {me.role === 'organizer' && !past && !e.featured_until && !pendingBoost && (
          <PrimaryButton icon={Megaphone} onClick={() => onPromote(e)}>
            Mettre à la une
          </PrimaryButton>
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
    </>
  );
}

function PromosPage({ me, go }: { me: OrganizerMe; go: (p: Page) => void }) {
  const organizer = me.role === 'organizer';
  return (
    <>
      <section className="flex flex-col gap-gutter-sm">
        <h2 className="font-headline text-headline-sm text-on-surface">Les offres</h2>
        {(['boost', 'boost_banner'] as const).map((k) => (
          <div key={k} className={cx(card, 'p-gutter-lg flex items-center justify-between gap-gutter-md')}>
            <span className="flex flex-col">
              <span className="font-title text-title-md text-on-surface">{me.offers[k].label}</span>
              <span className="font-body text-body-sm text-on-surface-variant">
                À la une {me.offers[k].days} jours{k === 'boost_banner' ? ' + ta bannière' : ''}
              </span>
            </span>
            <span className="font-headline text-title-lg text-primary tabular-nums shrink-0">{fcfa(me.offers[k].amount)}</span>
          </div>
        ))}
        <p className="font-body text-body-md text-on-surface-variant">
          {organizer ? 'Pour promouvoir, ouvre un de tes événements et touche « Mettre à la une ».' : 'La promotion est réservée aux organisations validées par l’équipe.'}
        </p>
        <PrimaryButton variant="soft" icon={organizer ? CalendarDays : BadgeCheck} onClick={() => go(organizer ? { kind: 'events' } : { kind: 'org' })}>
          {organizer ? 'Choisir un événement' : 'Faire valider mon organisation'}
        </PrimaryButton>
      </section>

      {me.boosts.length > 0 && (
        <section className="flex flex-col gap-gutter-sm">
          <h2 className="font-headline text-headline-sm text-on-surface">Mes promotions</h2>
          <ul className={cx(card, 'divide-y divide-surface-container')}>
            {me.boosts.map((b) => (
              <li key={b.id} className="p-gutter-md flex items-center justify-between gap-gutter-md">
                <span className="flex flex-col min-w-0">
                  <span className="font-title text-title-md text-on-surface truncate">{b.event_name}</span>
                  <span className="font-body text-body-sm text-on-surface-variant">
                    {me.offers[b.offer as 'boost']?.label ?? b.offer} · {fcfa(b.amount)} · BOOST-{b.id}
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

const TITLES: Record<Page['kind'], string> = { events: 'Mes événements', event: 'Événement', promos: 'Promotions', org: 'Mon organisation' };

export default function OrganizerSpace({ onBack, onCreate, onOpenEvent }: { onBack: () => void; onCreate: () => void; onOpenEvent: (id: number) => void }) {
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
            <PromosPage me={me} go={go} />
          ) : (
            <OrgPage me={me} />
          )}
        </motion.div>
      </AnimatePresence>
      <AnimatePresence>{promote && me && <PromoteSheet key="promote" event={promote} me={me} onClose={() => setPromote(null)} />}</AnimatePresence>
    </motion.div>
  );
}
