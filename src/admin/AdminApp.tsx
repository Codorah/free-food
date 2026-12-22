import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  BadgeCheck,
  Ban,
  Bell,
  Briefcase,
  CalendarDays,
  Check,
  Eye,
  EyeOff,
  Flag,
  IdCard,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Search,
  Star,
  Trash2,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import toast, { Toaster } from 'react-hot-toast';
import BrandMark from '../components/BrandMark';
import { IconButton, Menu, MenuRow, PrimaryButton, TopBar, cx } from '../components/ui';
import { friendlyError, request } from '../lib/api';
import { useSubPages } from '../lib/subPages';
import { REFUSE_REASONS, docLabel } from '../lib/identity';
import { CITIES } from '../lib/cities';
import { ADMIN_POWERS } from '../lib/offers';

/* ---------- API ---------- */

const json = (body: unknown, method = 'POST'): RequestInit => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

interface Stats {
  users: number;
  new_users_7d: number;
  organizers: number;
  pending_organizers: number;
  events: number;
  upcoming_events: number;
  featured_events: number;
  participants: number;
  comments: number;
  chat_messages: number;
  reports: number;
  pending_boosts: number;
  revenue: number;
  pending_identity: number;
  revenue_30d: number;
  paid_boosts: number;
  pending_purchases: number;
  pro_organizers: number;
}
interface Announcement {
  id: number;
  title: string;
  body: string | null;
  city: string | null;
  event_id: number | null;
  created_at: number;
}
interface AdminUser {
  id: string;
  pseudo: string;
  phone: string;
  real_name: string | null;
  verified: number;
  account_type: string;
  role: string;
  created_at: string;
  events_count: number;
  going_count: number;
  suspended_until: number | null;
  pro_until: number | null;
  poster_credits: number;
}
interface AdminEvent {
  id: number;
  name: string;
  date: string;
  time: string | null;
  location: string;
  type: string | null;
  view_count: number;
  featured_until: number | null;
  host_name: string | null;
  participant_count: number;
  comment_count: number;
  report_count: number;
}
/** Everything reported about one event, comment or chat message (see server/community.ts). */
interface Report {
  target_type: 'event' | 'comment' | 'chat';
  target_id: number;
  count: number;
  reasons: string[];
  reporters: string[];
  last_at: string;
  content: string;
  event_id: number | null;
  author_id: string | null;
  author_name: string | null;
  author_suspended_until: number | null;
  hidden: boolean;
}
interface IdentityRequest {
  id: number;
  user_id: string;
  doc_type: string;
  created_at: string;
  pseudo: string;
  first_name: string | null;
  last_name: string | null;
  real_name: string | null;
  phone: string;
}
interface OrgRequest {
  id: number;
  org_name: string;
  kind: string | null;
  contact: string | null;
  message: string | null;
  status: string;
  created_at: string;
  pseudo: string;
  phone: string;
  real_name: string | null;
  verified: number;
}
interface Boost {
  id: number;
  event_id: number;
  offer: string;
  amount: number;
  days: number;
  status: string;
  city: string | null;
  posters: number;
  created_at: string;
  event_name: string;
  event_date: string;
  pseudo: string;
  phone: string;
}
interface Purchase {
  id: number;
  item: string;
  amount: number;
  status: string;
  created_at: string;
  pseudo: string;
  phone: string;
  pro_until: number | null;
  poster_credits: number;
}
const PURCHASE_LABEL: Record<string, string> = { pro: 'Organisateur Pro (30 jours)', poster: '1 affiche', poster_pack: 'Pack de 5 affiches' };

const OFFER_LABEL: Record<string, string> = { boost: 'Épinglé', boost_alert: 'Épinglé + Alerte', boost_banner: 'Boost + Bannière (ancienne offre)' };
const fcfa = (n: number) => `${n.toLocaleString('fr-FR')}\u00A0FCFA`;
const cityName = (id: string | null) => (id ? (CITIES.find((c) => c.id === id)?.name ?? id) : 'Tout le Togo');
const day = (s: string) => new Date(s.includes('T') || s.includes('Z') ? s : s.replace(' ', 'T') + 'Z').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });

function useAdmin<T>(path: string) {
  return useQuery({ queryKey: ['admin', path], queryFn: () => request<T>(`/api/admin/${path}`), retry: false });
}

/** Runs an admin action, then refreshes every admin list. */
function useAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ path, init }: { path: string; init: RequestInit; done?: string }) => request(`/api/admin/${path}`, init),
    onSuccess: (_d, v) => {
      void qc.invalidateQueries({ queryKey: ['admin'] });
      if (v.done) toast.success(v.done);
    },
    onError: (e) => toast.error(friendlyError(e, 'Action impossible, réessaie.')),
  });
}

/* ---------- Pieces ---------- */

const card = 'bg-surface-container-lowest rounded-xl border border-surface-container shadow-card';

function SmallButton({ children, onClick, tone = 'neutral', icon: Icon }: { children: React.ReactNode; onClick: () => void; tone?: 'neutral' | 'good' | 'bad' | 'primary'; icon?: LucideIcon }) {
  const tones = {
    neutral: 'border border-outline-variant text-on-surface hover:bg-surface-container-low',
    good: 'bg-success text-on-success',
    bad: 'border border-error/40 text-error hover:bg-error/5',
    primary: 'bg-primary text-on-primary',
  };
  return (
    <button type="button" onClick={onClick} className={cx('inline-flex items-center gap-1.5 min-h-[40px] px-gutter-md rounded-full font-label text-label-md', tones[tone])}>
      {Icon && <Icon size={16} aria-hidden />}
      {children}
    </button>
  );
}

function Status({ status }: { status: string }) {
  const map: Record<string, [string, string]> = {
    pending: ['En attente', 'bg-secondary-container text-on-secondary-container'],
    approved: ['Validé', 'bg-[#d9f2e0] text-[#0f6a30]'],
    refused: ['Refusé', 'bg-surface-container-high text-on-surface-variant'],
  };
  const [label, cls] = map[status] ?? [status, 'bg-surface-container-high'];
  return <span className={cx('inline-flex px-gutter-sm py-0.5 rounded-full font-label text-label-sm', cls)}>{label}</span>;
}

function Empty({ text }: { text: string }) {
  return <p className={cx(card, 'p-gutter-lg font-body text-body-md text-on-surface-variant')}>{text}</p>;
}

function Loading({ error }: { error?: unknown }) {
  return <p className="p-gutter-lg font-body text-body-md text-on-surface-variant">{error ? (error instanceof Error ? error.message : 'Erreur') : 'Chargement…'}</p>;
}

/* ---------- Tabs ---------- */

function Overview({ go }: { go: (t: TabId) => void }) {
  const { data, error } = useAdmin<Stats>('stats');
  if (!data) return <Loading error={error} />;
  const tiles: { label: string; value: string | number; hint?: string; tab?: TabId; alert?: boolean }[] = [
    { label: 'Comptes', value: data.users, hint: `+${data.new_users_7d} cette semaine`, tab: 'users' },
    { label: 'Organisateurs validés', value: data.organizers, hint: `dont ${data.pro_organizers} Pro`, tab: 'organizers' },
    { label: 'Demandes organisateur', value: data.pending_organizers, tab: 'organizers', alert: data.pending_organizers > 0 },
    { label: 'Paiements à valider', value: data.pending_boosts + data.pending_purchases, hint: `${data.pending_boosts} épinglage(s) · ${data.pending_purchases} achat(s)`, tab: 'boosts', alert: data.pending_boosts + data.pending_purchases > 0 },
    { label: 'Revenus validés', value: fcfa(data.revenue), hint: `${fcfa(data.revenue_30d)} ces 30 jours · ${data.paid_boosts} épinglage${data.paid_boosts > 1 ? 's' : ''}`, tab: 'boosts' },
    { label: 'Événements', value: data.events, hint: `${data.upcoming_events} à venir · ${data.featured_events} à la une`, tab: 'events' },
    { label: 'Signalements', value: data.reports, tab: 'reports', alert: data.reports > 0 },
    { label: 'Identités à vérifier', value: data.pending_identity, tab: 'identity', alert: data.pending_identity > 0 },
    { label: '« J\u2019y vais »', value: data.participants },
    { label: 'Commentaires', value: data.comments },
    { label: 'Messages communauté', value: data.chat_messages },
  ];
  return (
    <div className="grid grid-cols-2 gap-gutter-md">
      {tiles.map((t) => (
        <button
          key={t.label}
          type="button"
          disabled={!t.tab}
          onClick={() => t.tab && go(t.tab)}
          className={cx(card, 'p-gutter-lg text-left flex flex-col gap-gutter-xs enabled:hover:border-primary-container', t.alert && 'border-primary')}
        >
          <span className="font-body text-body-sm text-on-surface-variant">{t.label}</span>
          <span className={cx('font-headline text-headline-md tabular-nums', t.alert ? 'text-primary' : 'text-on-surface')}>{t.value}</span>
          {t.hint && <span className="font-body text-body-sm text-on-surface-variant">{t.hint}</span>}
        </button>
      ))}
    </div>
  );
}

function Organizers() {
  const { data, error } = useAdmin<OrgRequest[]>('organizer-requests');
  const act = useAction();
  if (!data) return <Loading error={error} />;
  if (!data.length) return <Empty text="Aucune demande d'organisateur pour le moment." />;
  return (
    <ul className="flex flex-col gap-gutter-md">
      {data.map((r) => (
        <li key={r.id} className={cx(card, 'p-gutter-lg flex flex-col gap-gutter-sm')}>
          <div className="flex flex-wrap items-center gap-gutter-sm justify-between">
            <h2 className="font-title text-title-lg text-on-surface">{r.org_name}</h2>
            <Status status={r.status} />
          </div>
          <p className="font-body text-body-md text-on-surface-variant">
            {r.kind || 'Type non précisé'} · demandé le {day(r.created_at)}
          </p>
          <p className="font-body text-body-md text-on-surface">
            {r.pseudo} — {r.real_name ?? '—'} · <a className="text-primary underline" href={`tel:${r.phone}`}>{r.phone}</a>
            {r.verified ? ' · identité vérifiée' : ''}
            {r.contact ? ` · contact : ${r.contact}` : ''}
          </p>
          {r.message && <p className="font-body text-body-md text-on-surface-variant italic">« {r.message} »</p>}
          {r.status === 'pending' && (
            <div className="flex flex-wrap gap-gutter-sm pt-gutter-xs">
              <SmallButton tone="good" icon={Check} onClick={() => act.mutate({ path: `organizer-requests/${r.id}`, init: json({ status: 'approved' }), done: 'Organisateur validé' })}>
                Valider
              </SmallButton>
              <SmallButton tone="bad" icon={X} onClick={() => act.mutate({ path: `organizer-requests/${r.id}`, init: json({ status: 'refused' }), done: 'Demande refusée' })}>
                Refuser
              </SmallButton>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

/** ID photo + selfie side by side; the photos are erased as soon as one decides. */
function Identities() {
  const { data, error } = useAdmin<IdentityRequest[]>('identity');
  const act = useAction();
  const [reasons, setReasons] = useState<Record<number, string>>({});
  if (!data) return <Loading error={error} />;
  if (!data.length) return <Empty text="Aucune pièce à vérifier pour le moment." />;
  return (
    <div className="flex flex-col gap-gutter-md">
      <p className="font-body text-body-sm text-on-surface-variant">
        Vérifie que le nom sur la pièce correspond au compte, que la pièce est lisible et que le selfie est la même personne. Les photos sont effacées dès ta décision.
      </p>
      <ul className="flex flex-col gap-gutter-md">
        {data.map((r) => {
          const name = [r.first_name, r.last_name].filter(Boolean).join(' ') || r.real_name || '—';
          const reason = reasons[r.id] ?? REFUSE_REASONS[0];
          return (
            <li key={r.id} className={cx(card, 'p-gutter-lg flex flex-col gap-gutter-md')}>
              <div className="flex flex-col gap-gutter-xs">
                <h2 className="font-title text-title-lg text-on-surface">{name}</h2>
                <p className="font-body text-body-md text-on-surface-variant">
                  {r.pseudo} · <a className="text-primary underline" href={`tel:${r.phone}`}>{r.phone}</a> · {docLabel(r.doc_type)} · envoyé le {day(r.created_at)}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-gutter-sm">
                {(['document', 'selfie'] as const).map((w) => (
                  <a key={w} href={`/api/admin/identity/${r.id}/${w}`} target="_blank" rel="noreferrer" className="flex flex-col gap-1">
                    <img src={`/api/admin/identity/${r.id}/${w}`} alt={w === 'document' ? `Pièce de ${name}` : `Selfie de ${name}`} className="w-full aspect-[4/3] object-contain rounded-lg bg-surface-container border border-surface-container" />
                    <span className="font-label text-label-sm text-on-surface-variant text-center">{w === 'document' ? 'Pièce (ouvrir en grand)' : 'Selfie (ouvrir en grand)'}</span>
                  </a>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-gutter-sm">
                <SmallButton tone="good" icon={BadgeCheck} onClick={() => act.mutate({ path: `identity/${r.id}/approve`, init: json({}), done: `${name} est vérifié·e` })}>
                  Valider l'identité
                </SmallButton>
              </div>
              <div className="flex flex-col gap-gutter-xs">
                <label className="flex flex-col gap-1 font-label text-label-md text-on-surface">
                  Motif si tu refuses
                  <select
                    value={reason}
                    onChange={(e) => setReasons((m) => ({ ...m, [r.id]: e.target.value }))}
                    className="min-h-[44px] px-gutter-md rounded-lg bg-surface-container-lowest border border-outline-variant font-body text-body-md"
                  >
                    {REFUSE_REASONS.map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </label>
                <div>
                  <SmallButton tone="bad" icon={X} onClick={() => act.mutate({ path: `identity/${r.id}/refuse`, init: json({ reason }), done: 'Demande refusée' })}>
                    Refuser
                  </SmallButton>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Pro and posters: same check as pins, reference ACHAT-…. */
function Purchases() {
  const { data, error } = useAdmin<Purchase[]>('purchases');
  const act = useAction();
  if (!data) return <Loading error={error} />;
  if (!data.length) return <Empty text="Aucun achat Pro ou affiches pour le moment." />;
  return (
    <ul className="flex flex-col gap-gutter-md">
      {data.map((p) => (
        <li key={p.id} className={cx(card, 'p-gutter-lg flex flex-col gap-gutter-sm')}>
          <div className="flex flex-wrap items-center gap-gutter-sm justify-between">
            <h3 className="font-title text-title-lg text-on-surface">
              {PURCHASE_LABEL[p.item] ?? p.item} · {fcfa(p.amount)}
            </h3>
            <Status status={p.status} />
          </div>
          <p className="font-body text-body-md text-on-surface">
            Référence <strong>ACHAT-{p.id}</strong>
            {p.pro_until && p.pro_until > Date.now() ? ` · déjà Pro jusqu'au ${new Date(p.pro_until).toLocaleDateString('fr-FR')}` : ''} · {p.poster_credits} affiche{p.poster_credits > 1 ? 's' : ''} en stock
          </p>
          <p className="font-body text-body-md text-on-surface-variant">
            {p.pseudo} · <a className="text-primary underline" href={`tel:${p.phone}`}>{p.phone}</a> · {day(p.created_at)}
          </p>
          {p.status === 'pending' && (
            <div className="flex flex-wrap gap-gutter-sm pt-gutter-xs">
              <SmallButton tone="good" icon={Check} onClick={() => act.mutate({ path: `purchases/${p.id}`, init: json({ status: 'approved' }), done: 'Paiement validé : activé' })}>
                Paiement reçu : activer
              </SmallButton>
              <SmallButton tone="bad" icon={X} onClick={() => act.mutate({ path: `purchases/${p.id}`, init: json({ status: 'refused' }), done: 'Non activé, l’organisateur est prévenu' })}>
                Paiement introuvable
              </SmallButton>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

function Boosts() {
  return (
    <div className="flex flex-col gap-gutter-lg">
      <section className="flex flex-col gap-gutter-sm">
        <h2 className="font-headline text-headline-sm text-on-surface">Épinglages</h2>
        <BoostList />
      </section>
      <section className="flex flex-col gap-gutter-sm">
        <h2 className="font-headline text-headline-sm text-on-surface">Pro et affiches</h2>
        <Purchases />
      </section>
    </div>
  );
}

function BoostList() {
  const { data, error } = useAdmin<Boost[]>('boosts');
  const act = useAction();
  if (!data) return <Loading error={error} />;
  if (!data.length) return <Empty text="Aucune promotion demandée pour le moment." />;
  return (
    <ul className="flex flex-col gap-gutter-md">
      {data.map((b) => (
        <li key={b.id} className={cx(card, 'p-gutter-lg flex flex-col gap-gutter-sm')}>
          <div className="flex flex-wrap items-center gap-gutter-sm justify-between">
            <h3 className="font-title text-title-lg text-on-surface">
              {OFFER_LABEL[b.offer] ?? b.offer} · {b.amount ? fcfa(b.amount) : 'inclus dans Pro'}
            </h3>
            <Status status={b.status} />
          </div>
          <p className="font-body text-body-md text-on-surface">
            « {b.event_name} » ({eventDay(b.event_date, null)}) · {b.days} jours · référence <strong>BOOST-{b.id}</strong>
          </p>
          {b.city && <p className="font-body text-body-md text-success">Alerte envoyée à {cityName(b.city)} à l'activation</p>}
          {b.posters > 0 && <p className="font-body text-body-md text-on-surface">+ {b.posters} affiche ajoutée à son compte à l'activation</p>}
          <p className="font-body text-body-md text-on-surface-variant">
            {b.pseudo} · <a className="text-primary underline" href={`tel:${b.phone}`}>{b.phone}</a> · {day(b.created_at)}
          </p>
          {b.status === 'pending' && (
            <div className="flex flex-wrap gap-gutter-sm pt-gutter-xs">
              <SmallButton tone="good" icon={Check} onClick={() => act.mutate({ path: `boosts/${b.id}`, init: json({ status: 'approved' }), done: 'Paiement validé : événement épinglé' })}>
                Paiement reçu : activer
              </SmallButton>
              <SmallButton tone="bad" icon={X} onClick={() => act.mutate({ path: `boosts/${b.id}`, init: json({ status: 'refused' }), done: 'Non activée, l’organisateur est prévenu' })}>
                Paiement introuvable
              </SmallButton>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

const TARGET_LABEL: Record<Report['target_type'], string> = { event: 'Événement', comment: 'Commentaire', chat: 'Message (discussion)' };
const DELETE_PATH: Record<Report['target_type'], string> = { event: 'events', comment: 'comments', chat: 'chat' };
/** « sam. 27 déc. · 18h00 » */
const eventDay = (date: string, time: string | null) =>
  new Date(`${date}T00:00`).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' }) + (time ? ` · ${time.slice(0, 5).replace(':', 'h')}` : '');
const until = (ms: number) => new Date(ms).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
const isSuspended = (ms: number | null) => ms != null && ms > Date.now();

function SuspendButton({ userId, name, suspendedUntil }: { userId: string; name: string; suspendedUntil: number | null }) {
  const act = useAction();
  return isSuspended(suspendedUntil) ? (
    <SmallButton icon={Check} onClick={() => act.mutate({ path: `users/${userId}`, init: json({ suspended_days: 0 }, 'PATCH'), done: `${name} peut de nouveau écrire` })}>
      Lever la suspension
    </SmallButton>
  ) : (
    <SmallButton
      tone="bad"
      icon={Ban}
      onClick={() => confirm(`Suspendre ${name} pendant 7 jours ? Il ou elle pourra lire mais plus écrire ni publier.`) && act.mutate({ path: `users/${userId}`, init: json({ suspended_days: 7 }, 'PATCH'), done: `${name} suspendu·e 7 jours` })}
    >
      Suspendre 7 j
    </SmallButton>
  );
}

function Reports() {
  const { data, error } = useAdmin<Report[]>('reports');
  const act = useAction();
  if (!data) return <Loading error={error} />;
  if (!data.length) return <Empty text="Aucun signalement. Tout va bien 🎉" />;
  return (
    <ul className="flex flex-col gap-gutter-md">
      {data.map((r) => {
        const what = TARGET_LABEL[r.target_type];
        const link = r.event_id ?? (r.target_type === 'event' ? r.target_id : null);
        return (
          <li key={`${r.target_type}-${r.target_id}`} className={cx(card, 'p-gutter-lg flex flex-col gap-gutter-sm')}>
            <div className="flex flex-wrap items-center gap-gutter-sm">
              <span className="px-gutter-sm py-0.5 rounded-full bg-surface-container-high text-on-surface font-label text-label-sm">{what}</span>
              <span className="px-gutter-sm py-0.5 rounded-full bg-error/10 text-error font-label text-label-sm tabular-nums">
                {r.count} signalement{r.count > 1 ? 's' : ''}
              </span>
              {r.hidden && (
                <span className="inline-flex items-center gap-1 px-gutter-sm py-0.5 rounded-full bg-secondary-container text-on-secondary-container font-label text-label-sm">
                  <EyeOff size={12} aria-hidden /> Caché automatiquement
                </span>
              )}
            </div>
            <blockquote className="px-gutter-md py-gutter-sm rounded-lg bg-surface-container-low border-l-4 border-error/50 font-body text-body-md text-on-surface break-words whitespace-pre-wrap">
              {r.content || '(contenu introuvable)'}
            </blockquote>
            <p className="font-body text-body-md text-on-surface">
              <span className="font-label text-label-md">Motifs :</span> {r.reasons.join(' · ') || 'Sans motif'}
            </p>
            <p className="font-body text-body-sm text-on-surface-variant">
              {r.target_type === 'event' ? 'Publié' : 'Écrit'} par {r.author_name ?? 'un compte supprimé'}
              {isSuspended(r.author_suspended_until) && <span className="text-error"> (suspendu·e jusqu'au {until(r.author_suspended_until!)})</span>} · signalé par {r.reporters.join(', ') || 'des visiteurs'} · dernier le {day(r.last_at)}
            </p>
            <div className="flex flex-wrap gap-gutter-sm pt-gutter-xs">
              {link && (
                <a href={`/?event=${link}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 min-h-[40px] px-gutter-md rounded-full font-label text-label-md border border-outline-variant">
                  <Eye size={16} aria-hidden /> Voir
                </a>
              )}
              <SmallButton icon={Check} onClick={() => act.mutate({ path: 'reports/dismiss', init: json({ target_type: r.target_type, target_id: r.target_id }), done: r.hidden ? 'Signalements ignorés, contenu de nouveau visible' : 'Signalements ignorés' })}>
                Ignorer{r.hidden ? ' et réafficher' : ''}
              </SmallButton>
              <SmallButton
                tone="bad"
                icon={Trash2}
                onClick={() =>
                  confirm(r.target_type === 'event' ? `Supprimer cet événement et tout ce qui y est attaché ?` : `Supprimer ce ${what.toLowerCase()} ?`) &&
                  act.mutate({ path: `${DELETE_PATH[r.target_type]}/${r.target_id}`, init: { method: 'DELETE' }, done: `${what} supprimé` })
                }
              >
                Supprimer
              </SmallButton>
              {r.author_id && <SuspendButton userId={r.author_id} name={r.author_name ?? 'ce compte'} suspendedUntil={r.author_suspended_until} />}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function Events() {
  const { data, error } = useAdmin<AdminEvent[]>('events');
  const act = useAction();
  const [q, setQ] = useState('');
  if (!data) return <Loading error={error} />;
  const list = data.filter((e) => `${e.name} ${e.location} ${e.host_name ?? ''}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="flex flex-col gap-gutter-md">
      <SearchBox value={q} onChange={setQ} placeholder="Chercher un événement, un lieu, un organisateur…" />
      {list.length === 0 && <Empty text="Aucun événement." />}
      <ul className="flex flex-col gap-gutter-md">
        {list.map((e) => (
          <li key={e.id} className={cx(card, 'p-gutter-lg flex flex-col gap-gutter-sm')}>
            <div className="flex flex-wrap items-center gap-gutter-sm justify-between">
              <h2 className="font-title text-title-lg text-on-surface">{e.name}</h2>
              {e.featured_until && <span className="inline-flex items-center gap-1 px-gutter-sm py-0.5 rounded-full bg-primary text-on-primary font-label text-label-sm"><Star size={12} aria-hidden /> À la une jusqu'au {new Date(e.featured_until).toLocaleDateString('fr-FR')}</span>}
            </div>
            <p className="font-body text-body-md text-on-surface-variant">
              {eventDay(e.date, e.time)} · {e.location} · par {e.host_name ?? 'compte supprimé / démo'}
            </p>
            <p className="font-body text-body-sm text-on-surface tabular-nums">
              {e.view_count} vues · {e.participant_count} J'y vais · {e.comment_count} commentaires
              {e.report_count > 0 && <span className="text-error"> · {e.report_count} signalement(s)</span>}
            </p>
            <div className="flex flex-wrap gap-gutter-sm pt-gutter-xs">
              <a href={`/?event=${e.id}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 min-h-[40px] px-gutter-md rounded-full font-label text-label-md border border-outline-variant">
                <Eye size={16} aria-hidden /> Voir
              </a>
              {e.featured_until ? (
                <SmallButton icon={Star} onClick={() => act.mutate({ path: `events/${e.id}/feature`, init: { method: 'DELETE' }, done: 'Retiré de la une' })}>
                  Retirer de la une
                </SmallButton>
              ) : (
                <SmallButton tone="primary" icon={Star} onClick={() => act.mutate({ path: `events/${e.id}/feature`, init: json({ days: 3 }), done: 'À la une pour 3 jours' })}>
                  Mettre à la une (3 j)
                </SmallButton>
              )}
              <SmallButton
                tone="bad"
                icon={Trash2}
                onClick={() => confirm(`Supprimer « ${e.name} » ?`) && act.mutate({ path: `events/${e.id}`, init: { method: 'DELETE' }, done: 'Événement supprimé' })}
              >
                Supprimer
              </SmallButton>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function UsersTab() {
  const { data, error } = useAdmin<AdminUser[]>('users');
  const act = useAction();
  const [q, setQ] = useState('');
  if (!data) return <Loading error={error} />;
  const list = data.filter((u) => `${u.pseudo} ${u.real_name ?? ''} ${u.phone}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="flex flex-col gap-gutter-md">
      <SearchBox value={q} onChange={setQ} placeholder="Chercher un pseudo, un nom, un numéro…" />
      {list.length === 0 && <Empty text="Aucun compte." />}
      <ul className="flex flex-col gap-gutter-md">
        {list.map((u) => (
          <li key={u.id} className={cx(card, 'p-gutter-lg flex flex-col gap-gutter-sm')}>
            <div className="flex flex-wrap items-center gap-gutter-sm">
              <h2 className="font-title text-title-lg text-on-surface">{u.pseudo}</h2>
              {u.verified ? <span className="inline-flex items-center gap-1 px-gutter-sm py-0.5 rounded-full bg-[#d9f2e0] text-[#0f6a30] font-label text-label-sm"><BadgeCheck size={12} aria-hidden /> Vérifié</span> : null}
              {u.role === 'organizer' && <span className="px-gutter-sm py-0.5 rounded-full bg-secondary-container text-on-secondary-container font-label text-label-sm">Organisateur</span>}
              {u.role === 'organizer' && Number(u.pro_until) > Date.now() && (
                <span className="px-gutter-sm py-0.5 rounded-full bg-primary text-on-primary font-label text-label-sm">Pro jusqu'au {new Date(u.pro_until!).toLocaleDateString('fr-FR')}</span>
              )}
              {u.role !== 'organizer' && u.account_type === 'organizer' && <span className="px-gutter-sm py-0.5 rounded-full bg-surface-container-high text-on-surface-variant font-label text-label-sm">Organisateur (en attente)</span>}
              {isSuspended(u.suspended_until) && <span className="px-gutter-sm py-0.5 rounded-full bg-error/10 text-error font-label text-label-sm">Suspendu·e jusqu'au {until(u.suspended_until!)}</span>}
            </div>
            <p className="font-body text-body-md text-on-surface">
              {u.real_name ?? '—'} · <a className="text-primary underline" href={`tel:${u.phone}`}>{u.phone}</a>
            </p>
            <p className="font-body text-body-sm text-on-surface-variant tabular-nums">
              Inscrit le {day(u.created_at)} · {u.events_count} partagé(s) · {u.going_count} J'y vais
            </p>
            <div className="flex flex-wrap gap-gutter-sm pt-gutter-xs">
              <SmallButton
                tone={u.verified ? 'neutral' : 'good'}
                icon={u.verified ? Ban : BadgeCheck}
                onClick={() => act.mutate({ path: `users/${u.id}`, init: json({ verified: !u.verified }, 'PATCH'), done: u.verified ? 'Vérification retirée' : 'Compte vérifié' })}
              >
                {u.verified ? 'Retirer la vérification' : 'Marquer vérifié'}
              </SmallButton>
              <SmallButton
                icon={Briefcase}
                onClick={() => act.mutate({ path: `users/${u.id}`, init: json({ organizer: u.role !== 'organizer' }, 'PATCH'), done: u.role === 'organizer' ? 'Plus organisateur' : 'Organisateur activé' })}
              >
                {u.role === 'organizer' ? 'Retirer organisateur' : 'Rendre organisateur'}
              </SmallButton>
              <SuspendButton userId={u.id} name={u.pseudo} suspendedUntil={u.suspended_until} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <label className="relative flex items-center">
      <Search size={18} className="absolute left-gutter-md text-on-surface-variant" aria-hidden />
      <span className="sr-only">Rechercher</span>
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="w-full min-h-[48px] pl-11 pr-gutter-md rounded-full bg-surface-container-lowest border border-outline-variant focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary-container font-body text-body-md" />
    </label>
  );
}

/** Send a notification to one town or to all of Togo; see what was sent. */
function Announcements() {
  const { data, error } = useAdmin<Announcement[]>('notifications');
  const act = useAction();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [city, setCity] = useState('');
  const [eventId, setEventId] = useState('');
  const field = 'w-full min-h-[48px] px-gutter-md rounded-md bg-surface-container-lowest border border-outline-variant focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary-container font-body text-body-md';
  const send = (e: React.FormEvent) => {
    e.preventDefault();
    const where = cityName(city || null);
    if (!confirm(`Envoyer « ${title.trim()} » à ${where === 'Tout le Togo' ? 'tout le Togo' : where} ?`)) return;
    act.mutate(
      { path: 'notifications', init: json({ title, body, city: city || null, event_id: eventId ? Number(eventId) : null }), done: `Annonce envoyée (${where})` },
      {
        onSuccess: () => {
          setTitle('');
          setBody('');
          setEventId('');
        },
      },
    );
  };
  return (
    <div className="flex flex-col gap-gutter-lg">
      <form onSubmit={send} className={cx(card, 'p-gutter-lg flex flex-col gap-gutter-md')}>
        <p className="font-body text-body-sm text-on-surface-variant">L'annonce apparaît dans la cloche des membres. À garder pour l'important : un grand repas, une nouveauté, une alerte arnaque.</p>
        <label className="flex flex-col gap-gutter-xs font-label text-label-md text-on-surface">
          Titre
          <input value={title} onChange={(e) => setTitle(e.target.value)} required minLength={3} maxLength={120} placeholder="Ex. Grand repas de Noël à Bè ce samedi" className={field} />
        </label>
        <label className="flex flex-col gap-gutter-xs font-label text-label-md text-on-surface">
          Message (facultatif)
          <textarea value={body} onChange={(e) => setBody(e.target.value)} maxLength={300} rows={3} className={cx(field, 'py-gutter-sm')} />
        </label>
        <div className="grid grid-cols-2 gap-gutter-md">
          <label className="flex flex-col gap-gutter-xs font-label text-label-md text-on-surface">
            Pour
            <select value={city} onChange={(e) => setCity(e.target.value)} className={field}>
              <option value="">Tout le Togo</option>
              {CITIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-gutter-xs font-label text-label-md text-on-surface">
            N° d'événement (facultatif)
            <input value={eventId} onChange={(e) => setEventId(e.target.value.replace(/\D/g, ''))} inputMode="numeric" placeholder="Ex. 12" className={field} />
          </label>
        </div>
        <PrimaryButton type="submit" icon={Megaphone} loading={act.isPending} disabled={act.isPending || title.trim().length < 3}>
          Envoyer l'annonce
        </PrimaryButton>
      </form>
      <section className="flex flex-col gap-gutter-sm">
        <h2 className="font-label text-label-lg text-on-surface-variant uppercase tracking-wide">Déjà envoyées</h2>
        {!data ? (
          <Loading error={error} />
        ) : !data.length ? (
          <Empty text="Aucune annonce pour le moment." />
        ) : (
          <ul className="flex flex-col gap-gutter-sm">
            {data.map((n) => (
              <li key={n.id} className={cx(card, 'p-gutter-md flex flex-col gap-0.5')}>
                <span className="font-title text-title-md text-on-surface">{n.title}</span>
                {n.body && <span className="font-body text-body-sm text-on-surface-variant">{n.body}</span>}
                <span className="font-body text-body-sm text-on-surface-variant">
                  {cityName(n.city)} · {new Date(Number(n.created_at)).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                  {n.event_id ? ` · événement n° ${n.event_id}` : ''}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

/* ---------- Shell ---------- */

type TabId = 'overview' | 'identity' | 'organizers' | 'boosts' | 'reports' | 'events' | 'users' | 'announcements';

const SECTIONS: Record<TabId, { label: string; icon: LucideIcon }> = {
  overview: { label: 'Statistiques', icon: LayoutDashboard },
  identity: { label: 'Identités', icon: IdCard },
  organizers: { label: 'Organisateurs', icon: Briefcase },
  boosts: { label: 'Épinglages et paiements', icon: Megaphone },
  reports: { label: 'Signalements', icon: Flag },
  events: { label: 'Événements', icon: CalendarDays },
  users: { label: 'Utilisateurs', icon: Users },
  announcements: { label: 'Annonces', icon: Bell },
};

/** Start page: one vertical menu. Touch a line to go into that part; back comes out. */
function Dashboard({ email }: { email: string }) {
  const { page, go, back } = useSubPages<TabId>('adminPage');
  const { data: stats } = useAdmin<Stats>('stats');
  const qc = useQueryClient();
  const logout = async () => {
    await request('/api/admin/logout', json({})).catch(() => {});
    qc.clear();
    window.location.reload();
  };

  if (page) {
    const current = SECTIONS[page];
    return (
      <div className="min-h-[100dvh] bg-surface">
        <div className="max-w-2xl mx-auto">
          <TopBar left={<IconButton label="Retour au menu" icon={ArrowLeft} onClick={back} />} title={current.label} />
          <main className="px-page-margin pt-gutter-md pb-gutter-xl flex flex-col gap-gutter-lg">
            <h1 className="sr-only">{current.label}</h1>
            {page === 'overview' && <Overview go={go} />}
            {page === 'identity' && <Identities />}
            {page === 'organizers' && <Organizers />}
            {page === 'boosts' && <Boosts />}
            {page === 'reports' && <Reports />}
            {page === 'events' && <Events />}
            {page === 'users' && <UsersTab />}
            {page === 'announcements' && <Announcements />}
          </main>
        </div>
      </div>
    );
  }

  const row = (id: TabId, hint: string, extra: { badge?: number; value?: string } = {}) => (
    <MenuRow icon={SECTIONS[id].icon} label={SECTIONS[id].label} hint={hint} onClick={() => go(id)} {...extra} />
  );
  return (
    <div className="min-h-[100dvh] bg-surface">
      <div className="max-w-2xl mx-auto">
        <header className="px-page-margin h-16 flex items-center gap-gutter-md">
          <BrandMark size={36} />
          <span className="font-headline text-headline-sm text-on-surface">
            Mivadounuu <span className="text-primary">Admin</span>
          </span>
          <button type="button" onClick={() => void logout()} className="ml-auto inline-flex items-center gap-1.5 min-h-[44px] px-gutter-md rounded-full border border-outline-variant font-label text-label-md">
            <LogOut size={16} aria-hidden /> Déconnexion
          </button>
        </header>
        <main className="px-page-margin pt-gutter-sm pb-gutter-xl flex flex-col gap-gutter-lg">
          <div className="flex flex-col gap-gutter-xs">
            <h1 className="font-headline text-headline-lg-mobile text-on-surface">Tableau de bord</h1>
            <p className="font-body text-body-sm text-on-surface-variant break-all">{email}</p>
          </div>

          <section aria-labelledby="todo" className="flex flex-col gap-gutter-sm">
            <h2 id="todo" className="font-label text-label-lg text-on-surface-variant uppercase tracking-wide">À traiter</h2>
            <Menu>
              {row('identity', 'Pièces et selfies à vérifier', { badge: stats?.pending_identity })}
              {row('organizers', 'Demandes à valider ou refuser', { badge: stats?.pending_organizers })}
              {row('boosts', 'Confirmer les paiements reçus', { badge: (stats?.pending_boosts ?? 0) + (stats?.pending_purchases ?? 0) || undefined })}
              {row('reports', 'Événements et messages signalés', { badge: stats?.reports })}
            </Menu>
          </section>

          <section aria-labelledby="manage" className="flex flex-col gap-gutter-sm">
            <h2 id="manage" className="font-label text-label-lg text-on-surface-variant uppercase tracking-wide">Gérer</h2>
            <Menu>
              {row('overview', stats ? `${stats.users} comptes · ${fcfa(stats.revenue)} encaissés` : 'Chiffres de l’app')}
              {row('events', stats ? `${stats.upcoming_events} à venir · ${stats.featured_events} à la une` : 'Mettre à la une, supprimer', { value: stats ? String(stats.events) : undefined })}
              {row('users', stats ? `+${stats.new_users_7d} cette semaine` : 'Vérifier, rendre organisateur', { value: stats ? String(stats.users) : undefined })}
              {row('announcements', 'Prévenir une ville ou tout le Togo')}
            </Menu>
          </section>

          <details className={cx(card, 'p-gutter-lg group')}>
            <summary className="cursor-pointer font-title text-title-md text-on-surface min-h-[44px] flex items-center">Ce que tu peux faire ici</summary>
            <ul className="mt-gutter-sm flex flex-col gap-gutter-xs font-body text-body-md text-on-surface-variant">
              {ADMIN_POWERS.map((p) => (
                <li key={p} className="flex items-start gap-gutter-sm">
                  <Check size={16} className="text-primary shrink-0 mt-1" aria-hidden />
                  {p}
                </li>
              ))}
            </ul>
          </details>
        </main>
      </div>
    </div>
  );
}

function Login({ onDone }: { onDone: () => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [shown, setShown] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await request('/api/admin/login', json({ email, password }));
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Connexion impossible');
      setBusy(false);
    }
  };
  const input = 'w-full min-h-[48px] px-gutter-lg rounded-md bg-surface-container-lowest border border-outline-variant focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary-container font-body text-body-md';
  return (
    <main className="min-h-[100dvh] bg-surface flex items-center justify-center px-page-margin">
      <form onSubmit={submit} className={cx(card, 'w-full max-w-sm p-gutter-xl flex flex-col gap-gutter-lg')}>
        <div className="flex items-center gap-gutter-sm">
          <BrandMark size={40} />
          <h1 className="font-headline text-headline-sm text-on-surface">
            Mivadounuu <span className="text-primary">Admin</span>
          </h1>
        </div>
        <label className="flex flex-col gap-gutter-xs">
          <span className="font-label text-label-md">Email</span>
          <input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} className={input} />
        </label>
        <label className="flex flex-col gap-gutter-xs">
          <span className="font-label text-label-md">Mot de passe</span>
          <span className="relative flex items-center">
            <input type={shown ? 'text' : 'password'} autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} className={cx(input, 'pr-14')} />
            <button type="button" onClick={() => setShown((s) => !s)} aria-label={shown ? 'Masquer le mot de passe' : 'Afficher le mot de passe'} className="absolute right-1 w-11 h-11 rounded-full flex items-center justify-center text-on-surface-variant">
              {shown ? <EyeOff size={20} aria-hidden /> : <Eye size={20} aria-hidden />}
            </button>
          </span>
        </label>
        {error && (
          <p role="alert" className="font-body text-body-md text-error">
            {error}
          </p>
        )}
        <PrimaryButton type="submit" loading={busy} disabled={busy}>
          Se connecter
        </PrimaryButton>
        <a href="/" className="text-center font-label text-label-md text-on-surface-variant underline">
          Retour à l'app
        </a>
      </form>
    </main>
  );
}

export default function AdminApp() {
  const qc = useQueryClient();
  const me = useQuery({ queryKey: ['admin', 'me'], queryFn: () => request<{ email: string }>('/api/admin/me'), retry: false });
  return (
    <>
      {me.isPending ? (
        <Loading />
      ) : me.data ? (
        <Dashboard email={me.data.email} />
      ) : me.error?.message.includes('configurée') ? (
        <div className="min-h-[100dvh] flex items-center justify-center p-page-margin">
          <Empty text="L'administration n'est pas encore configurée sur ce serveur (ADMIN_EMAIL et ADMIN_PASSWORD_HASH manquants)." />
        </div>
      ) : (
        <Login onDone={() => void qc.invalidateQueries({ queryKey: ['admin'] })} />
      )}
      <Toaster position="top-center" />
    </>
  );
}
