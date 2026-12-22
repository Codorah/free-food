import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, BadgeCheck, Briefcase, CalendarDays, Clock, Crown, ExternalLink, Eye, Hourglass, ImagePlus, MapPin, MessageCircle, Palette, Pin, Plus, Sparkles, Star, Trash2, Users, X } from 'lucide-react';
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
import { type OrgEvent, type OrganizerMe, type PurchaseKey, canSavePoster, useOrganizer } from '../lib/useOrganizer';

const post = (body: unknown): RequestInit => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const card = 'bg-surface-container-lowest rounded-xl border border-surface-container shadow-card';
const inputCls =
  'w-full min-h-[48px] px-gutter-lg rounded-md bg-surface-container-lowest text-on-surface border border-outline-variant focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary-container font-body text-body-md';

const dayFr = (ms: number) => new Date(ms).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });
const affiches = (n: number) => plural(n, 'affiche');

/** A bottom sheet over the organizer space. */
function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const dialogRef = useDialog<HTMLDivElement>(onClose);
  return (
    <motion.div className="absolute inset-0 z-[70] flex flex-col justify-end" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <button type="button" tabIndex={-1} aria-hidden="true" className="absolute inset-0 bg-black/40" onClick={onClose} />
      <motion.div
        ref={dialogRef}
        data-layer
        role="dialog"
        aria-modal="true"
        aria-label={title}
        initial={{ y: 40 }}
        animate={{ y: 0 }}
        exit={{ y: 40 }}
        className="relative bg-surface rounded-t-xl p-page-margin pb-gutter-xl flex flex-col gap-gutter-md max-h-[90%] overflow-y-auto outline-none"
      >
        <div className="flex items-start justify-between gap-gutter-md">
          <h2 className="font-headline text-headline-sm text-on-surface">{title}</h2>
          <IconButton label="Fermer" icon={X} onClick={onClose} />
        </div>
        {children}
      </motion.div>
    </motion.div>
  );
}

/** Flooz / Mixx in three steps, with the reference the team looks for. */
function PayInstructions({ me, amount, reference, what, onClose }: { me: OrganizerMe; amount: number; reference: string; what: string; onClose: () => void }) {
  return (
    <div className="flex flex-col gap-gutter-md">
      <ol className="flex flex-col gap-gutter-sm font-body text-body-lg text-on-surface">
        <li>
          1. Envoie <strong className="tabular-nums">{fcfa(amount)}</strong> par Flooz ou Mixx
          {me.payment_number ? (
            <>
              {' '}
              au <strong className="tabular-nums">{me.payment_number}</strong>
            </>
          ) : null}
          .
        </li>
        <li>
          2. Mets la référence <strong className="tabular-nums">{reference}</strong> dans le message.
        </li>
        <li>3. {me.payment_number ? `L'équipe vérifie et active ${what}.` : `L'équipe t'appelle sur ton numéro pour le paiement, puis active ${what}.`}</li>
      </ol>
      <p className="font-body text-body-md text-on-surface-variant">Tu reçois une notification dans la cloche dès que c'est actif. Paiement non retrouvé : rien n'est activé.</p>
      <PrimaryButton onClick={onClose}>Compris</PrimaryButton>
    </div>
  );
}

const PURCHASE_WHAT: Record<PurchaseKey, string> = { pro: 'ton offre Pro pour 30 jours', poster: 'ton affiche', poster_pack: 'tes 5 affiches' };
const proPerks = (me: Pick<OrganizerMe, 'plan' | 'offers'>) => [
  `Événements à venir illimités (gratuit : ${me.plan.limits.organizer_upcoming} à la fois)`,
  'Affiches illimitées dans le studio',
  `1 « ${me.offers.boost_alert.label} » offert chaque mois (${fcfa(me.offers.boost_alert.amount)} de valeur)`,
];

/** Buy Pro, one poster or a pack: the request, then how to pay. */
function PurchaseSheet({ item, me, onClose }: { item: PurchaseKey; me: OrganizerMe; onClose: () => void }) {
  const qc = useQueryClient();
  const price = me.prices[item];
  const [done, setDone] = useState<{ id: number; amount: number } | null>(null);
  const buy = useMutation({
    mutationFn: () => request<{ id: number; amount: number }>('/api/organizer/purchases', post({ item })),
    onSuccess: (r) => {
      setDone(r);
      void qc.invalidateQueries({ queryKey: ['organizer'] });
    },
    onError: (e) => toast.error(friendlyError(e, 'Ça n’a pas marché. Vérifie ta connexion et réessaie.')),
  });
  const perks =
    item === 'pro'
      ? proPerks(me)
      : [
          price.posters > 1 ? `${price.posters} affiches à créer quand tu veux, soit ${fcfa(price.amount / price.posters)} l'affiche` : 'Une affiche pour un de tes événements',
          '8 modèles et 6 jeux de couleurs, avec ta photo',
          'Refaire l’affiche du même événement ne coûte rien',
        ];
  return (
    <Sheet title={done ? 'Plus qu’à payer' : price.label} onClose={onClose}>
      {done ? (
        <PayInstructions me={me} amount={done.amount} reference={`ACHAT-${done.id}`} what={PURCHASE_WHAT[item]} onClose={onClose} />
      ) : (
        <>
          <ul className="flex flex-col gap-gutter-xs font-body text-body-md text-on-surface">
            {perks.map((t) => (
              <li key={t} className="flex items-start gap-gutter-sm">
                <BadgeCheck size={16} className="text-success shrink-0 mt-1" aria-hidden />
                {t}
              </li>
            ))}
          </ul>
          {item === 'pro' && me.plan.pro && me.plan.pro_until && (
            <p className="font-body text-body-md text-on-surface-variant">Tu es déjà Pro jusqu'au {dayFr(me.plan.pro_until)} : les 30 jours s'ajoutent à la suite.</p>
          )}
          <PrimaryButton icon={item === 'pro' ? Crown : ImagePlus} loading={buy.isPending} disabled={buy.isPending} onClick={() => buy.mutate()}>
            {item === 'pro' ? `Passer Pro · ${fcfa(price.amount)} / mois` : `Acheter · ${fcfa(price.amount)}`}
          </PrimaryButton>
        </>
      )}
    </Sheet>
  );
}

function RequestForm({ limits }: { limits: OrganizerMe['plan']['limits'] }) {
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
    onError: (e) => toast.error(friendlyError(e, 'Ça n’a pas marché. Vérifie ta connexion et réessaie.')),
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
        {[
          'Le badge « Organisateur vérifié » : tes événements sont officiels',
          `${limits.organizer_upcoming} événements à venir à la fois (un membre : ${limits.member_upcoming} repas repérés)`,
          'Les événements sur inscription, avec ton lien ou ton formulaire',
          'Le studio d’affiches : la première est offerte',
          'Tes chiffres, et épingler tes événements en haut de l’accueil',
        ].map((t) => (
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
  const [poster, setPoster] = useState(false);
  const [city, setCity] = useState(() => (event.latitude != null && event.longitude != null ? cityOf({ lat: event.latitude, lng: event.longitude }) : loc.city).id);
  const [done, setDone] = useState<{ id: number; amount: number; status: string } | null>(null);
  const chosen = me.offers[offer];
  // Pro: one « Épinglé + Alerte » a month is included, live at once.
  const included = offer === 'boost_alert' && me.plan.alert_credits > 0;
  // « + 1 affiche » only without Pro, for an event whose poster isn't paid yet.
  const offerPoster = !me.plan.pro && !included && Number(event.studio_poster) !== 1;
  const create = useMutation({
    mutationFn: () =>
      request<{ id: number; amount: number; status: string }>('/api/organizer/boosts', post({ event_id: event.id, offer, with_poster: offerPoster && poster, city: chosen.alert ? city : undefined })),
    onSuccess: (b) => {
      setDone(b);
      void qc.invalidateQueries({ queryKey: ['organizer'] });
      void qc.invalidateQueries({ queryKey: ['events'] });
    },
    onError: (e) => toast.error(friendlyError(e, 'Ça n’a pas marché. Vérifie ta connexion et réessaie.')),
  });
  const total = included ? 0 : chosen.amount + (offerPoster && poster ? me.poster_price : 0);
  const cityName = CITIES.find((c) => c.id === city)?.name ?? 'ta ville';

  return (
    <Sheet title={done ? (done.status === 'approved' ? 'C’est en ligne 📌' : 'Plus qu’à payer') : `Épingler « ${event.name} »`} onClose={onClose}>
      {done?.status === 'approved' ? (
        <div className="flex flex-col gap-gutter-md">
          <p className="font-body text-body-lg text-on-surface">
            Inclus dans ton offre Pro : ta carte est en vert en haut de l'accueil pendant {chosen.days} jours, et les membres de {cityName} ont reçu l'alerte.
          </p>
          <PrimaryButton onClick={onClose}>Super</PrimaryButton>
        </div>
      ) : done ? (
        <PayInstructions me={me} amount={done.amount} reference={`BOOST-${done.id}`} what="ta carte verte en haut de l'accueil" onClose={onClose} />
      ) : (
        <>
          <p className="font-body text-body-md text-on-surface-variant">
            {me.members >= SHOW_MEMBERS_FROM ? `${plural(me.members, 'membre')} voient l'accueil. ` : ''}Ta carte passe en vert, tout en haut de l'accueil.
          </p>
          <div role="radiogroup" aria-label="Offre" className="flex flex-col gap-gutter-sm">
            {OFFER_KEYS.map((k) => {
              const o = me.offers[k];
              const on = offer === k;
              const free = k === 'boost_alert' && me.plan.alert_credits > 0;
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
                    <span className="flex flex-col items-end shrink-0">
                      <span className={cx('font-headline tabular-nums', free ? 'text-title-md text-on-surface-variant line-through' : 'text-title-lg text-success')}>{fcfa(o.amount)}</span>
                      {free && <span className="font-label text-label-md text-success">Inclus · Pro</span>}
                    </span>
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
          {offerPoster && (
            <label className={cx('flex items-start gap-gutter-sm p-gutter-md rounded-lg border-2 font-body text-body-md text-on-surface', poster ? 'border-primary bg-primary-container/40' : 'border-outline-variant')}>
              <input type="checkbox" checked={poster} onChange={(e) => setPoster(e.target.checked)} className="mt-0.5 w-5 h-5 shrink-0 accent-[var(--color-primary)]" />
              <span className="flex flex-col">
                <span className="inline-flex items-center gap-gutter-xs font-title text-title-md">
                  <Palette size={16} className="text-primary" aria-hidden /> + 1 affiche · {fcfa(me.poster_price)}
                </span>
                <span className="font-body text-body-sm text-on-surface-variant">
                  {me.plan.poster_credits > 0 ? `Tu as encore ${affiches(me.plan.poster_credits)} : pas besoin pour celle-ci.` : 'Crée-la avec le studio : 8 modèles, tes couleurs, ta photo.'}
                </span>
              </span>
            </label>
          )}
          <PrimaryButton icon={Pin} loading={create.isPending} disabled={create.isPending} onClick={() => create.mutate()}>
            {included ? 'Épingler · inclus dans Pro' : `Épingler · ${fcfa(total)}`}
          </PrimaryButton>
          <button type="button" onClick={onOpenOffers} className="self-center min-h-[44px] font-label text-label-md text-primary underline underline-offset-2">
            Comparer les offres en détail
          </button>
        </>
      )}
    </Sheet>
  );
}

const STATUS: Record<string, string> = { pending: 'En attente du paiement', approved: 'Activée', refused: 'Non activée' };

type Page = { kind: 'events' } | { kind: 'event'; id: number } | { kind: 'promos' } | { kind: 'org' } | { kind: 'plan' };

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
/** Where I stand: Pro, or how many upcoming events the free plan still allows. */
function PlanLine({ me, go }: { me: OrganizerMe; go: (p: Page) => void }) {
  const { plan } = me;
  if (plan.pro)
    return (
      <button type="button" onClick={() => go({ kind: 'plan' })} className="self-start min-h-[44px] inline-flex items-center gap-gutter-xs font-label text-label-lg text-on-surface">
        <Crown size={18} className="text-primary" aria-hidden /> Organisateur Pro jusqu'au {plan.pro_until ? dayFr(plan.pro_until) : '—'}
      </button>
    );
  const limit = plan.upcoming_limit ?? 0;
  const full = plan.upcoming >= limit;
  const organizer = me.role === 'organizer';
  return (
    <div className="flex flex-col gap-gutter-xs">
      <div className="flex items-center justify-between gap-gutter-sm font-label text-label-md text-on-surface">
        <span>{organizer ? 'Offre gratuite' : 'Compte membre'}</span>
        <span className="tabular-nums">
          {plan.upcoming}/{limit} {organizer ? 'événements' : 'repas'} à venir
        </span>
      </div>
      <div className="h-2 rounded-full bg-surface-container-lowest/70 overflow-hidden" aria-hidden>
        <div className={cx('h-full rounded-full', full ? 'bg-error' : 'bg-primary')} style={{ width: `${Math.min(100, (plan.upcoming / Math.max(1, limit)) * 100)}%` }} />
      </div>
      {organizer && (
        <button type="button" onClick={() => go({ kind: 'plan' })} className="self-start min-h-[44px] inline-flex items-center gap-gutter-xs font-label text-label-md text-primary">
          <Crown size={16} aria-hidden /> {full ? 'Limite atteinte : passe Pro pour en publier plus' : 'Illimité avec Organisateur Pro'}
        </button>
      )}
    </div>
  );
}

function Home({ me, onCreate, go }: { me: OrganizerMe; onCreate: () => void; go: (p: Page) => void }) {
  const totals = me.events.reduce((t, e) => ({ views: t.views + e.view_count, going: t.going + e.participant_count, comments: t.comments + e.comment_count }), { views: 0, going: 0, comments: 0 });
  const upcoming = me.events.filter((e) => e.date >= todayIso()).length;
  const pendingPurchases = me.purchases.filter((p) => p.status === 'pending').length;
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
        <PlanLine me={me} go={go} />
        <PrimaryButton icon={Plus} onClick={onCreate}>
          {organizer ? 'Créer un événement' : 'Repérer un repas'}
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
        {organizer && (
          <MenuRow
            icon={Crown}
            label="Pro et affiches"
            hint={me.plan.pro ? 'Tout est illimité' : `${me.plan.poster_credits ? affiches(me.plan.poster_credits) : 'Plus d’affiche'} · Pro à ${fcfa(me.prices.pro.amount)} / mois`}
            badge={pendingPurchases || undefined}
            onClick={() => go({ kind: 'plan' })}
          />
        )}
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

function EventPage({
  me,
  id,
  onOpenEvent,
  onPromote,
  onGone,
  onBuy,
}: {
  me: OrganizerMe;
  id: number;
  onOpenEvent: (id: number) => void;
  onPromote: (e: OrgEvent) => void;
  onGone: () => void;
  onBuy: (item: PurchaseKey) => void;
}) {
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
    onError: (err) => toast.error(friendlyError(err, 'L’annulation n’a pas marché, réessaie.')),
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
        {!past && me.role === 'organizer' && (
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
            watermark={!canSavePoster(me.plan, e)}
            footer={
              <p className="font-body text-body-sm text-on-surface-variant text-center">
                {me.plan.pro
                  ? 'Affiches illimitées avec Pro.'
                  : Number(e.studio_poster) === 1
                    ? 'Refaire l’affiche de cet événement est gratuit.'
                    : me.plan.poster_credits > 1
                      ? `Utilise 1 de tes ${affiches(me.plan.poster_credits)}.`
                      : me.plan.poster_credits === 1
                        ? me.purchases.some((p) => p.status === 'approved') || me.boosts.some((b) => b.posters > 0 && b.status === 'approved')
                          ? 'Utilise ta dernière affiche.'
                          : 'Ta première affiche est offerte 🎁'
                      : 'Plus d’affiche disponible : essaie les modèles, puis prends-en une pour enregistrer.'}
              </p>
            }
            locked={
              canSavePoster(me.plan, e) ? undefined : (
                <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-gutter-sm">
                  <PrimaryButton variant="soft" onClick={() => onBuy('poster')}>
                    1 affiche · {fcfa(me.prices.poster.amount)}
                  </PrimaryButton>
                  <PrimaryButton onClick={() => onBuy('poster_pack')}>
                    {me.prices.poster_pack.posters} affiches · {fcfa(me.prices.poster_pack.amount)}
                  </PrimaryButton>
                </div>
              )
            }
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

const PURCHASE_STATUS: Record<string, string> = { pending: 'En attente du paiement', approved: 'Activé', refused: 'Non activé' };

/** Pro and posters: what I have, what I can buy. */
function PlanPage({ me, onBuy }: { me: OrganizerMe; onBuy: (item: PurchaseKey) => void }) {
  const { plan, prices } = me;
  const pending = (k: PurchaseKey) => me.purchases.some((p) => p.item === k && p.status === 'pending');
  return (
    <>
      <section className={cx('rounded-xl p-gutter-lg flex flex-col gap-gutter-md border-2', plan.pro ? 'border-primary bg-primary-container/40' : 'border-primary/40 bg-gradient-to-br from-primary-container/50 to-surface-container-lowest')}>
        <div className="flex items-start justify-between gap-gutter-md">
          <span className="flex flex-col">
            <span className="inline-flex items-center gap-gutter-xs font-headline text-headline-sm text-on-surface">
              <Crown size={22} className="text-primary" aria-hidden /> Organisateur Pro
            </span>
            <span className="font-body text-body-md text-on-surface-variant">Pour ceux qui organisent souvent.</span>
          </span>
          <span className="flex flex-col items-end shrink-0">
            <span className="font-headline text-title-lg text-primary tabular-nums">{fcfa(prices.pro.amount)}</span>
            <span className="font-body text-body-sm text-on-surface-variant">par mois</span>
          </span>
        </div>
        <ul className="flex flex-col gap-gutter-xs font-body text-body-md text-on-surface">
          {proPerks(me).map((t) => (
            <li key={t} className="flex items-start gap-gutter-sm">
              <BadgeCheck size={16} className="text-success shrink-0 mt-1" aria-hidden />
              {t}
            </li>
          ))}
        </ul>
        {plan.pro && (
          <p className="font-label text-label-md text-primary">
            Actif jusqu'au {plan.pro_until ? dayFr(plan.pro_until) : '—'}
            {plan.alert_credits > 0 ? ` · ${plural(plan.alert_credits, 'alerte offerte', 'alertes offertes')} à utiliser` : ''}
          </p>
        )}
        <PrimaryButton icon={Crown} disabled={pending('pro')} onClick={() => onBuy('pro')}>
          {pending('pro') ? 'Paiement en cours de vérification' : plan.pro ? 'Prolonger de 30 jours' : 'Passer Pro'}
        </PrimaryButton>
      </section>

      <section className={cx(card, 'p-gutter-lg flex flex-col gap-gutter-md')}>
        <div className="flex items-start justify-between gap-gutter-md">
          <span className="flex flex-col">
            <span className="inline-flex items-center gap-gutter-xs font-headline text-headline-sm text-on-surface">
              <Palette size={22} className="text-primary" aria-hidden /> Affiches
            </span>
            <span className="font-body text-body-md text-on-surface-variant">Le studio crée ton affiche avec ta photo et tes couleurs. La première est offerte.</span>
          </span>
          <span className="shrink-0 px-gutter-md py-gutter-xs rounded-full bg-secondary-container text-on-secondary-container font-label text-label-md tabular-nums">
            {plan.pro ? 'Illimité' : plan.poster_credits ? `${plan.poster_credits} restante${plan.poster_credits > 1 ? 's' : ''}` : 'Aucune restante'}
          </span>
        </div>
        {!plan.pro && (
          <div className="grid grid-cols-2 gap-gutter-sm pt-gutter-xs">
            {(['poster', 'poster_pack'] as const).map((k) => (
              <button
                key={k}
                type="button"
                disabled={pending(k)}
                onClick={() => onBuy(k)}
                className={cx(
                  'relative flex flex-col items-start gap-gutter-xs p-gutter-md rounded-lg border-2 text-left disabled:opacity-60',
                  k === 'poster_pack' ? 'border-primary bg-primary-container/30' : 'border-outline-variant bg-surface-container-lowest',
                )}
              >
                {k === 'poster_pack' && <span className="absolute -top-2.5 right-gutter-sm px-gutter-sm rounded-full bg-primary text-on-primary font-label text-label-sm">Le plus malin</span>}
                <span className="font-title text-title-md text-on-surface">{k === 'poster' ? '1 affiche' : `${prices[k].posters} affiches`}</span>
                <span className="font-headline text-title-lg text-primary tabular-nums">{fcfa(prices[k].amount)}</span>
                <span className="font-body text-body-sm text-on-surface-variant">{pending(k) ? 'Paiement en vérification' : `${fcfa(prices[k].amount / prices[k].posters)} l'affiche`}</span>
              </button>
            ))}
          </div>
        )}
        <p className="font-body text-body-sm text-on-surface-variant">Refaire l'affiche d'un même événement ne coûte rien. En épinglant, tu peux aussi ajouter « + 1 affiche » pour {fcfa(me.poster_price)}.</p>
      </section>

      {me.purchases.length > 0 && (
        <section className="flex flex-col gap-gutter-sm">
          <h2 className="font-headline text-headline-sm text-on-surface">Mes achats</h2>
          <ul className={cx(card, 'divide-y divide-surface-container')}>
            {me.purchases.map((p) => (
              <li key={p.id} className="p-gutter-md flex items-center justify-between gap-gutter-md">
                <span className="flex flex-col min-w-0">
                  <span className="font-title text-title-md text-on-surface truncate">{me.prices[p.item]?.label ?? p.item}</span>
                  <span className="font-body text-body-sm text-on-surface-variant tabular-nums">
                    {fcfa(p.amount)} · ACHAT-{p.id}
                  </span>
                </span>
                <span className={cx('shrink-0 font-label text-label-md', p.status === 'approved' ? 'text-success' : p.status === 'refused' ? 'text-on-surface-variant' : 'text-primary')}>{PURCHASE_STATUS[p.status]}</span>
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
            « {me.request.org_name} » : l'équipe vérifie ta demande. En attendant, tu peux partager {me.plan.limits.member_upcoming} repas à venir comme tout membre ; le badge, les inscriptions, les affiches et l'épinglage arrivent dès la validation.
          </span>
        </div>
      </div>
    );
  return (
    <>
      {me.request?.status === 'refused' && <p className="font-body text-body-md text-on-surface-variant">Ta dernière demande n'a pas été retenue. Tu peux en refaire une avec plus de détails.</p>}
      <RequestForm limits={me.plan.limits} />
    </>
  );
}

const TITLES: Record<Page['kind'], string> = { events: 'Mes événements', event: 'Événement', promos: 'Épingler', org: 'Mon organisation', plan: 'Pro et affiches' };

export default function OrganizerSpace({ onBack, onCreate, onOpenEvent, onOpenOffers }: { onBack: () => void; onCreate: () => void; onOpenEvent: (id: number) => void; onOpenOffers: () => void }) {
  const { data: me, error } = useOrganizer();
  const [promote, setPromote] = useState<OrgEvent | null>(null);
  const [buy, setBuy] = useState<PurchaseKey | null>(null);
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
            <EventPage me={me} id={page.id} onOpenEvent={onOpenEvent} onPromote={setPromote} onGone={back} onBuy={setBuy} />
          ) : page.kind === 'promos' ? (
            <PromosPage me={me} go={go} onOpenOffers={onOpenOffers} />
          ) : page.kind === 'plan' ? (
            <PlanPage me={me} onBuy={setBuy} />
          ) : (
            <OrgPage me={me} />
          )}
        </motion.div>
      </AnimatePresence>
      <AnimatePresence>{promote && me && <PromoteSheet key="promote" event={promote} me={me} onClose={() => setPromote(null)} onOpenOffers={onOpenOffers} />}</AnimatePresence>
      <AnimatePresence>{buy && me && <PurchaseSheet key="buy" item={buy} me={me} onClose={() => setBuy(null)} />}</AnimatePresence>
    </motion.div>
  );
}
