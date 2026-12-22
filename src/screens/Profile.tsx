import { useMemo, useState } from 'react';
import { BadgeCheck, Briefcase, CalendarCheck, Clock, Check, ChevronRight, Languages, Lock, LogIn, LogOut, MapPin, MessagesSquare, Pencil, Phone, Plus, ScrollText, ShieldAlert, Sparkles, UserPlus, X, Bell } from 'lucide-react';
import toast from 'react-hot-toast';
import { SuspendedNotice } from '../components/CommunitySheets';
import { Avatar, Menu, MenuRow, PrimaryButton, cx } from '../components/ui';
import { useEvents } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useIdentity } from '../lib/useIdentity';
import { formatWhen, isPastDay } from '../lib/events';
import { placeName } from '../lib/cities';
import { useLocation } from '../lib/location';
import { MY_ID } from '../lib/me';

const inputCls =
  'w-full min-h-[44px] px-gutter-md rounded-md bg-surface-container-lowest border border-outline-variant focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary-container font-body text-body-md';

/** Pseudo + private first and last name (as on the ID card), edited together. */
function EditAccount({ pseudo, firstName, lastName, locked, onDone }: { pseudo: string; firstName: string; lastName: string; locked: boolean; onDone: () => void }) {
  const { updateProfile } = useAuth();
  const [p, setP] = useState(pseudo);
  const [first, setFirst] = useState(firstName);
  const [last, setLast] = useState(lastName);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await updateProfile({ pseudo: p, first_name: first, last_name: last });
      toast.success('Profil enregistré');
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ça n’a pas marché, réessaie.');
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save} className="flex flex-col gap-gutter-md">
      <label className="flex flex-col gap-gutter-xs">
        <span className="font-label text-label-md text-on-surface">Pseudo</span>
        <input autoFocus value={p} onChange={(e) => setP(e.target.value)} maxLength={30} required className={inputCls} />
      </label>
      <label className="flex flex-col gap-gutter-xs">
        <span className="font-label text-label-md text-on-surface">Prénom</span>
        <input value={first} onChange={(e) => setFirst(e.target.value)} maxLength={40} required readOnly={locked} autoComplete="given-name" className={cx(inputCls, locked && 'bg-surface-container-low text-on-surface-variant')} />
      </label>
      <label className="flex flex-col gap-gutter-xs">
        <span className="font-label text-label-md text-on-surface">Nom (comme sur ta CNI)</span>
        <input value={last} onChange={(e) => setLast(e.target.value)} maxLength={40} required readOnly={locked} autoComplete="family-name" className={cx(inputCls, locked && 'bg-surface-container-low text-on-surface-variant')} />
        <span className="font-body text-body-sm text-on-surface-variant">
          {locked ? 'Ton identité est vérifiée : ton prénom et ton nom ne peuvent plus être changés.' : 'Prénom et nom ne sont jamais visibles par les autres.'}
        </span>
      </label>
      {error && (
        <p role="alert" className="font-body text-body-md text-error">
          {error}
        </p>
      )}
      <div className="flex gap-gutter-sm">
        <PrimaryButton variant="outline" icon={X} onClick={onDone} disabled={busy}>
          Annuler
        </PrimaryButton>
        <PrimaryButton type="submit" icon={Check} loading={busy} disabled={busy}>
          Enregistrer
        </PrimaryButton>
      </div>
    </form>
  );
}

export default function Profile({
  onOpenHosting,
  onOpenGoing,
  onOpenChat,
  onSignup,
  onLogin,
  onOpenOrganizer,
  onOpenEvent,
  onCreate,
  onOpenRules,
  onOpenIdentity,
  onOpenOffers,
  onOpenNotifications,
}: {
  onOpenHosting: () => void;
  onOpenGoing: () => void;
  onOpenChat: () => void;
  onSignup: () => void;
  onLogin: () => void;
  onOpenOrganizer: () => void;
  onOpenEvent: (id: number) => void;
  onCreate: () => void;
  onOpenRules: () => void;
  onOpenIdentity: () => void;
  onOpenOffers: (tab?: 'offers' | 'roles') => void;
  onOpenNotifications: () => void;
}) {
  const { data: events } = useEvents();
  const { user, logout } = useAuth();
  const loc = useLocation();
  const [editing, setEditing] = useState(false);
  const { data: identity } = useIdentity(Boolean(user && !user.verified));
  const identityHint =
    identity?.status === 'pending' ? 'En cours de vérification' : identity?.status === 'refused' ? `Refusée${identity.reason ? ` : ${identity.reason}` : ''}. Renvoie tes photos` : "Pièce d'identité + selfie";

  const stats = useMemo(() => {
    const list = events ?? [];
    const hosted = list.filter((e) => e.reporter_email === MY_ID);
    return {
      going: list.filter((e) => Boolean(Number(e.is_going))).length,
      shared: hosted.length,
      fed: hosted.reduce((n, e) => n + (Number(e.participant_count) || 0), 0),
      // Next outings: events I'm going to that haven't passed, soonest first.
      next: list.filter((e) => Boolean(Number(e.is_going)) && !isPastDay(e)).slice(0, 3),
    };
  }, [events]);

  const soon = () => toast('Bientôt disponible 🔜');
  const isOrganizer = Boolean(user && (user.organizer || user.account_type === 'organizer'));
  const place = loc.isReal ? placeName(loc.coords) : `${loc.city.name}, Togo`;

  return (
    <div className="min-h-full flex flex-col">
      <header className="px-page-margin pt-gutter-lg pb-gutter-md">
        <h1 className="font-headline text-headline-lg-mobile text-on-surface">Profil</h1>
      </header>

      <div className="px-page-margin pb-gutter-xl flex flex-col gap-gutter-xl">
        {user ? (
          <section className="bg-surface-container-lowest rounded-xl p-gutter-lg border border-surface-container shadow-card flex flex-col gap-gutter-md">
            {editing ? (
              <EditAccount pseudo={user.pseudo} firstName={user.first_name ?? user.real_name ?? ''} lastName={user.last_name ?? ''} locked={user.verified} onDone={() => setEditing(false)} />
            ) : (
              <div className="flex items-center gap-gutter-md">
                <Avatar userId={MY_ID} label={user.pseudo} size={64} className="border-primary-container" />
                <div className="flex-1 min-w-0 flex flex-col gap-gutter-xs">
                  <button type="button" onClick={() => setEditing(true)} className="flex items-center gap-gutter-sm text-left min-h-[44px]">
                    <span className="font-headline text-headline-sm text-on-surface truncate">{user.pseudo}</span>
                    <Pencil size={16} className="text-primary shrink-0" aria-hidden />
                    <span className="sr-only">Modifier mon profil</span>
                  </button>
                  {user.verified ? (
                    <span className="self-start inline-flex items-center gap-1 px-gutter-sm py-0.5 rounded-full bg-[#d9f2e0] text-[#0f6a30] font-label text-label-sm">
                      <BadgeCheck size={14} aria-hidden /> Vérifié
                    </span>
                  ) : (
                    <span className="self-start inline-flex items-center gap-1 px-gutter-sm py-0.5 rounded-full bg-surface-container-high text-on-surface-variant font-label text-label-sm">
                      <ShieldAlert size={14} aria-hidden /> Non vérifié
                    </span>
                  )}
                  <span className="flex items-center gap-gutter-xs text-on-surface-variant font-body text-body-sm">
                    <MapPin size={15} className="text-primary" aria-hidden />
                    {place}
                  </span>
                </div>
              </div>
            )}

            <dl className="flex flex-col gap-gutter-xs pt-gutter-md border-t border-surface-container font-body text-body-sm">
              <div className="flex items-center gap-gutter-sm text-on-surface-variant">
                <Lock size={15} aria-hidden />
                <dt className="sr-only">Nom réel</dt>
                <dd>
                  <span className="text-on-surface">{user.real_name || '—'}</span> · visible seulement par toi
                </dd>
              </div>
              <div className="flex items-center gap-gutter-sm text-on-surface-variant">
                <Phone size={15} aria-hidden />
                <dt className="sr-only">Téléphone</dt>
                <dd className="text-on-surface tabular-nums">{user.phone}</dd>
              </div>
            </dl>

            <div className="grid grid-cols-3 gap-gutter-sm pt-gutter-md border-t border-surface-container text-center">
              <button type="button" onClick={onOpenGoing} className="flex flex-col gap-gutter-xs rounded-md py-gutter-xs hover:bg-surface-container-low">
                <span className="font-headline text-headline-md text-primary tabular-nums">{stats.going}</span>
                <span className="font-body text-body-sm text-on-surface-variant">J'y vais</span>
              </button>
              <button type="button" onClick={onOpenHosting} className="flex flex-col gap-gutter-xs rounded-md py-gutter-xs hover:bg-surface-container-low">
                <span className="font-headline text-headline-md text-primary tabular-nums">{stats.shared}</span>
                <span className="font-body text-body-sm text-on-surface-variant">Partagés</span>
              </button>
              <div className="flex flex-col gap-gutter-xs py-gutter-xs">
                <span className="font-headline text-headline-md text-primary tabular-nums">{stats.fed}</span>
                <span className="font-body text-body-sm text-on-surface-variant">Invités attirés</span>
              </div>
            </div>
          </section>
        ) : (
          <section className="bg-surface-container-lowest rounded-xl p-gutter-lg border border-surface-container shadow-card flex flex-col gap-gutter-md">
            <h2 className="font-headline text-headline-sm text-on-surface">Crée ton compte</h2>
            <p className="font-body text-body-md text-on-surface-variant text-pretty">
              Pour dire que tu y vas, partager un repas et discuter avec la communauté. Juste ton numéro et un mot de passe.
            </p>
            <PrimaryButton icon={UserPlus} onClick={onSignup}>
              Créer un compte
            </PrimaryButton>
            <PrimaryButton variant="outline" icon={LogIn} onClick={onLogin}>
              Se connecter
            </PrimaryButton>
          </section>
        )}

        {isOrganizer && (
          <section aria-labelledby="org-card" className="rounded-xl p-gutter-lg flex flex-col gap-gutter-md bg-gradient-to-br from-primary-container to-secondary-container">
            <div className="flex items-center gap-gutter-md">
              <span className="w-11 h-11 shrink-0 rounded-full bg-surface-container-lowest text-primary flex items-center justify-center">
                <Briefcase size={22} aria-hidden />
              </span>
              <div className="flex flex-col min-w-0">
                <h2 id="org-card" className="font-headline text-headline-sm text-on-surface">Espace organisateur</h2>
                <span className="font-body text-body-sm text-on-surface-variant">{user.organizer ? 'Organisateur vérifié' : 'Validation en cours par l’équipe'}</span>
              </div>
            </div>
            <div className="flex flex-col gap-gutter-sm">
              <PrimaryButton icon={Plus} onClick={onCreate}>
                Créer un événement
              </PrimaryButton>
              <PrimaryButton variant="outline" icon={Briefcase} onClick={onOpenOrganizer}>
                Ouvrir mon espace
              </PrimaryButton>
            </div>
          </section>
        )}

        {user && (
          <section className="flex flex-col gap-gutter-md">
            <h2 className="font-headline text-headline-sm text-on-surface">Mes prochaines sorties</h2>
            {stats.next.length === 0 ? (
              <p className="font-body text-body-md text-on-surface-variant">Rien de prévu. Trouve un repas sur l'accueil et touche « J'y vais ».</p>
            ) : (
              <ul className="bg-surface-container-lowest rounded-xl border border-surface-container shadow-card divide-y divide-surface-container overflow-hidden">
                {stats.next.map((e) => (
                  <li key={e.id}>
                    <button type="button" onClick={() => onOpenEvent(e.id)} className="w-full flex items-center gap-gutter-md min-h-[56px] px-gutter-lg py-gutter-md text-left hover:bg-surface-container-low">
                      <Clock size={19} className="text-primary shrink-0" aria-hidden />
                      <span className="flex flex-col min-w-0">
                        <span className="font-title text-title-md text-on-surface truncate">{e.name}</span>
                        <span className="font-body text-body-sm text-on-surface-variant">{formatWhen(e)}</span>
                      </span>
                      <ChevronRight size={20} className="ml-auto text-on-surface-variant shrink-0" aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {user?.suspended_until && user.suspended_until > Date.now() && <SuspendedNotice until={user.suspended_until} onOpenRules={onOpenRules} />}

        <Menu>
          {user && !isOrganizer && <MenuRow icon={Briefcase} label="Devenir organisateur" hint="Badge vérifié, inscriptions, affiche offerte" onClick={onOpenOrganizer} />}
          {user && !user.verified && <MenuRow icon={BadgeCheck} label="Vérifier mon identité" hint={identityHint} onClick={onOpenIdentity} />}
          {user && <MenuRow icon={CalendarCheck} label="Mes événements partagés" value={String(stats.shared)} onClick={onOpenHosting} />}
          <MenuRow icon={MessagesSquare} label="Discussion de la communauté" onClick={onOpenChat} />
          <MenuRow icon={ScrollText} label="Règles de la communauté" hint="Respect, vrais repas, jamais d'argent" onClick={onOpenRules} />
          <MenuRow icon={Bell} label="Notifications" hint={`Alertes de ${loc.city.name}, messages de l'équipe`} onClick={onOpenNotifications} />
          <MenuRow icon={Sparkles} label="Offres et fonctionnalités" hint="Ce que tu peux faire, épingler un événement" onClick={() => onOpenOffers(isOrganizer ? 'offers' : 'roles')} />
          <MenuRow icon={Languages} label="Langue" value="Français" onClick={soon} />
          {user && <MenuRow icon={LogOut} label="Se déconnecter" tone="danger" onClick={() => void logout().catch(() => toast.error('Déconnexion impossible, réessaie.'))} />}
        </Menu>
      </div>
    </div>
  );
}
