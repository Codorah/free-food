import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, BadgeCheck, Bell, Check, ClipboardCheck, Gift, Palette, Pin, Smartphone, Sparkles, Users, Wallet } from 'lucide-react';
import { motion } from 'motion/react';
import { IconButton, PrimaryButton, TopBar, cx } from '../components/ui';
import { request } from '../lib/api';
import { useAuth } from '../lib/auth';
import { OFFER_KEYS, OFFER_PITCH, ROLES, fcfa, offerPerks, type CommunityStats } from '../lib/offers';
import { useDialog } from '../lib/useDialog';

const card = 'bg-surface-container-lowest rounded-xl border border-surface-container shadow-card';

/**
 * « Offres et fonctionnalités »: why pin an event, what it costs, how to pay, and
 * who can do what (member, organizer, the team). Numbers are real counts from the server.
 */
export default function OffersScreen({
  onBack,
  onOrganizer,
  onSignup,
  initialTab = 'offers',
}: {
  onBack: () => void;
  /** Organizer space: choose an event (validated organizer) or ask for validation. */
  onOrganizer: () => void;
  onSignup: () => void;
  initialTab?: 'offers' | 'roles';
}) {
  const { user } = useAuth();
  const [tab, setTab] = useState(initialTab);
  const { data } = useQuery({ queryKey: ['community-stats'], queryFn: () => request<CommunityStats>('/api/community-stats'), staleTime: 300_000 });
  const dialogRef = useDialog<HTMLDivElement>(onBack);
  const organizer = Boolean(user?.organizer);

  const cta = !user ? (
    <PrimaryButton icon={Sparkles} onClick={onSignup}>
      Créer mon compte organisateur
    </PrimaryButton>
  ) : organizer ? (
    <PrimaryButton icon={Pin} onClick={onOrganizer}>
      Épingler un de mes événements
    </PrimaryButton>
  ) : (
    <PrimaryButton icon={BadgeCheck} onClick={onOrganizer}>
      Devenir organisateur (gratuit)
    </PrimaryButton>
  );

  return (
    <motion.div
      ref={dialogRef}
      data-layer
      role="dialog"
      aria-modal="true"
      aria-labelledby="offers-title"
      initial={{ x: 24, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      className="absolute inset-0 z-50 bg-surface overflow-y-auto outline-none"
    >
      <TopBar left={<IconButton label="Retour" icon={ArrowLeft} onClick={onBack} />} title="Offres et fonctionnalités" />

      <div className="px-page-margin pt-gutter-md pb-gutter-xl flex flex-col gap-gutter-lg">
        <div role="tablist" aria-label="Partie" className="grid grid-cols-2 gap-gutter-xs p-1 rounded-full bg-surface-container-low">
          {(
            [
              ['offers', 'Faire venir du monde'],
              ['roles', 'Qui fait quoi'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={cx('min-h-[44px] rounded-full font-label text-label-md', tab === id ? 'bg-surface-container-lowest text-on-surface shadow-sm' : 'text-on-surface-variant')}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === 'offers' ? (
          <>
            <section className="rounded-xl p-gutter-lg flex flex-col gap-gutter-md bg-gradient-to-br from-[#d9f2e0] to-secondary-container">
              <h1 id="offers-title" className="font-headline text-headline-md text-on-surface text-balance">
                Ton événement en haut de l'accueil, en vert, devant tout le monde
              </h1>
              <p className="font-body text-body-md text-on-surface-variant text-pretty">
                Publier reste gratuit. Quand tu veux plus de monde, épingle ton événement : c'est la première chose que les gens voient en ouvrant l'app.
              </p>
              {data && (
                <dl className="grid grid-cols-3 gap-gutter-sm text-center">
                  {[
                    { label: data.members > 1 ? 'membres' : 'membre', value: data.members, icon: Users },
                    { label: data.organizers > 1 ? 'organisateurs' : 'organisateur', value: data.organizers, icon: BadgeCheck },
                    { label: 'repas à venir', value: data.upcoming_events, icon: Gift },
                  ].map((s) => (
                    <div key={s.label} className="rounded-lg bg-surface-container-lowest/80 py-gutter-sm flex flex-col items-center">
                      <dt className="sr-only">{s.label}</dt>
                      <dd className="font-headline text-headline-sm text-on-surface tabular-nums">{s.value}</dd>
                      <dd aria-hidden className="font-body text-body-sm text-on-surface-variant">
                        {s.label}
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
            </section>

            <section aria-labelledby="free-title" className={cx(card, 'p-gutter-lg flex flex-col gap-gutter-sm')}>
              <div className="flex items-baseline justify-between gap-gutter-md">
                <h2 id="free-title" className="font-title text-title-lg text-on-surface">
                  Gratuit
                </h2>
                <span className="font-headline text-title-lg text-on-surface tabular-nums">0 F</span>
              </div>
              <ul className="flex flex-col gap-gutter-xs font-body text-body-md text-on-surface-variant">
                {['Publier autant d’événements que tu veux', 'Tes chiffres : vues, « J’y vais », commentaires', 'Le studio d’affiches avec ses modèles', 'Badge « Organisateur vérifié » après validation'].map((t) => (
                  <li key={t} className="flex items-start gap-gutter-sm">
                    <Check size={16} className="text-success shrink-0 mt-1" aria-hidden />
                    {t}
                  </li>
                ))}
              </ul>
            </section>

            {data &&
              OFFER_KEYS.map((k) => {
                const o = data.offers[k];
                const best = o.alert;
                return (
                  <section key={k} aria-labelledby={`offer-${k}`} className={cx('relative rounded-xl p-gutter-lg flex flex-col gap-gutter-md border-2', best ? 'border-success bg-[#effaf2]' : 'border-outline-variant bg-surface-container-lowest')}>
                    {best && <span className="absolute -top-3 right-gutter-lg px-gutter-sm py-0.5 rounded-full bg-success text-on-success font-label text-label-sm">Le plus efficace</span>}
                    <div className="flex items-start justify-between gap-gutter-md">
                      <div className="flex flex-col gap-0.5">
                        <h2 id={`offer-${k}`} className="flex items-center gap-gutter-xs font-title text-title-lg text-on-surface">
                          {best ? <Bell size={18} className="text-success" aria-hidden /> : <Pin size={18} className="text-success" aria-hidden />}
                          {o.label}
                        </h2>
                        <p className="font-body text-body-sm text-on-surface-variant">{OFFER_PITCH[k]}</p>
                      </div>
                      <span className="flex flex-col items-end shrink-0">
                        <span className="font-headline text-headline-sm text-success tabular-nums">{fcfa(o.amount)}</span>
                        <span className="font-body text-body-sm text-on-surface-variant">{o.days} jours</span>
                      </span>
                    </div>
                    <ul className="flex flex-col gap-gutter-xs font-body text-body-md text-on-surface">
                      {offerPerks(o).map((t) => (
                        <li key={t} className="flex items-start gap-gutter-sm">
                          <Check size={16} className="text-success shrink-0 mt-1" aria-hidden />
                          {t}
                        </li>
                      ))}
                    </ul>
                  </section>
                );
              })}

            {data && (
              <section className={cx(card, 'p-gutter-lg flex items-start gap-gutter-md')}>
                <span className="w-10 h-10 shrink-0 rounded-full bg-secondary-container text-on-secondary-container flex items-center justify-center">
                  <Palette size={20} aria-hidden />
                </span>
                <div className="flex flex-col gap-0.5">
                  <h2 className="font-title text-title-md text-on-surface">Pas le temps de faire l'affiche ?</h2>
                  <p className="font-body text-body-md text-on-surface-variant">
                    Le studio d'affiches est gratuit. Ou l'équipe la fait pour toi : <strong className="text-on-surface">+ {fcfa(data.banner_design_price)}</strong>, à cocher au moment d'épingler.
                  </p>
                </div>
              </section>
            )}

            <section aria-labelledby="how-title" className="flex flex-col gap-gutter-md">
              <h2 id="how-title" className="font-headline text-headline-sm text-on-surface">
                Comment ça marche
              </h2>
              <ol className="flex flex-col gap-gutter-sm">
                {[
                  { icon: Pin, text: 'Dans ton espace organisateur, ouvre ton événement et touche « Épingler ».' },
                  { icon: Smartphone, text: 'Envoie le montant par Flooz ou Mixx avec la référence affichée (BOOST-…).' },
                  { icon: ClipboardCheck, text: "L'équipe vérifie le paiement et active : ta carte passe en vert, en haut de l'accueil." },
                  { icon: Wallet, text: "Paiement non retrouvé ? Rien n'est activé et l'équipe te recontacte." },
                ].map((s, i) => (
                  <li key={s.text} className="flex items-start gap-gutter-md">
                    <span className="w-8 h-8 shrink-0 rounded-full bg-primary text-on-primary font-label text-label-md flex items-center justify-center tabular-nums" aria-hidden>
                      {i + 1}
                    </span>
                    <span className="font-body text-body-md text-on-surface pt-1">{s.text}</span>
                  </li>
                ))}
              </ol>
            </section>

            {cta}
            <p className="font-body text-body-sm text-on-surface-variant text-center text-pretty">
              Mivadounuu ne vend jamais d'entrée et ne demande jamais d'argent aux invités : seuls les organisateurs paient, et seulement s'ils le veulent.
            </p>
          </>
        ) : (
          <>
            <h1 id="offers-title" className="sr-only">
              Qui fait quoi
            </h1>
            {ROLES.map((r) => (
              <section key={r.id} aria-labelledby={`role-${r.id}`} className={cx(card, 'p-gutter-lg flex flex-col gap-gutter-sm')}>
                <div className="flex flex-col">
                  <h2 id={`role-${r.id}`} className="font-title text-title-lg text-on-surface">
                    {r.title}
                  </h2>
                  <span className={cx('font-label text-label-md', r.id === 'team' ? 'text-on-surface-variant' : 'text-success')}>{r.price}</span>
                </div>
                <ul className="flex flex-col gap-gutter-xs font-body text-body-md text-on-surface-variant">
                  {r.items.map((t) => (
                    <li key={t} className="flex items-start gap-gutter-sm">
                      <Check size={16} className="text-primary shrink-0 mt-1" aria-hidden />
                      {t}
                    </li>
                  ))}
                </ul>
              </section>
            ))}
            {cta}
          </>
        )}
      </div>
    </motion.div>
  );
}
