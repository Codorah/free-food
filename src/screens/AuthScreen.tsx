import { useState } from 'react';
import { ArrowLeft, Briefcase, Eye, EyeOff, Info, Lock, LogIn, Utensils, UserPlus, type LucideIcon } from 'lucide-react';
import { motion } from 'motion/react';
import toast from 'react-hot-toast';
import PhoneField, { fieldCls } from '../components/PhoneField';
import { PrimaryButton, cx } from '../components/ui';
import { useAuth } from '../lib/auth';
import { DEFAULT_COUNTRY, toE164 } from '../lib/phone';
import { useDialog } from '../lib/useDialog';

type Mode = 'signup' | 'login';

const inputCls = fieldCls;

/** A group of fields with a small title, like a card. */
function Group({ title, icon: Icon, note, children }: { title: string; icon?: LucideIcon; note?: string; children: React.ReactNode }) {
  return (
    <fieldset className="flex flex-col gap-gutter-md p-gutter-lg rounded-xl bg-surface-container-low">
      <legend className="sr-only">{title}</legend>
      <div aria-hidden className="flex items-center gap-gutter-sm">
        {Icon && <Icon size={16} className="text-primary" />}
        <span className="font-label text-label-md text-on-surface-variant uppercase tracking-wide">{title}</span>
      </div>
      {children}
      {note && <p className="font-body text-body-sm text-on-surface-variant">{note}</p>}
    </fieldset>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-gutter-xs">
      <span className="font-label text-label-md text-on-surface">{label}</span>
      {children}
      {hint && <span className="font-body text-body-sm text-on-surface-variant">{hint}</span>}
    </label>
  );
}

function PasswordInput({ value, onChange, autoComplete }: { value: string; onChange: (v: string) => void; autoComplete: string }) {
  const [shown, setShown] = useState(false);
  return (
    <span className="relative flex items-center">
      <input type={shown ? 'text' : 'password'} value={value} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} required className={cx(inputCls, 'pr-14')} />
      <button
        type="button"
        onClick={() => setShown((s) => !s)}
        aria-label={shown ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
        aria-pressed={shown}
        className="absolute right-1 w-11 h-11 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container-low"
      >
        {shown ? <EyeOff size={20} aria-hidden /> : <Eye size={20} aria-hidden />}
      </button>
    </span>
  );
}

const ORG_KINDS = ['Mariage', 'Event tech', 'Fête', 'Campus', 'Association', 'Entreprise', 'Église / communauté', 'Autre'];

function Choice({ icon: Icon, title, text, selected, onSelect }: { icon: LucideIcon; title: string; text: string; selected: boolean; onSelect: () => void }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className={cx(
        'flex-1 min-w-0 flex flex-col items-start gap-gutter-xs p-gutter-md rounded-lg border text-left transition duration-120 ease-state',
        selected ? 'border-primary bg-primary/5 ring-2 ring-primary-container' : 'border-outline-variant bg-surface-container-lowest',
      )}
    >
      <Icon size={22} className="text-primary" aria-hidden />
      <span className="font-title text-title-md text-on-surface">{title}</span>
      <span className="font-body text-body-sm text-on-surface-variant">{text}</span>
    </button>
  );
}

/** Sign up / log in, full screen. `reason` explains why it opened (« Crée ton compte pour… »). */
export default function AuthScreen({
  mode,
  reason,
  onModeChange,
  onClose,
  onOpenRules,
}: {
  mode: Mode;
  reason?: string | null;
  onModeChange: (m: Mode) => void;
  onClose: () => void;
  onOpenRules: () => void;
}) {
  const { signup, login } = useAuth();
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [pseudo, setPseudo] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [country, setCountry] = useState(DEFAULT_COUNTRY);
  const [accountType, setAccountType] = useState<'user' | 'organizer'>('user');
  const [orgName, setOrgName] = useState('');
  const [orgKind, setOrgKind] = useState(ORG_KINDS[0]);
  const [acceptRules, setAcceptRules] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const isSignup = mode === 'signup';

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const fullPhone = toE164(country, phone);
    if (!fullPhone) return setError(`Numéro invalide pour ${country.name} : ${country.digits.join(' ou ')} chiffres après +${country.dial}.`);
    if (isSignup && password.length < 8) return setError('Le mot de passe doit faire au moins 8 caractères.');
    if (isSignup && !acceptRules) return setError('Coche « J’accepte les règles de la communauté » pour créer ton compte.');
    setBusy(true);
    try {
      if (isSignup)
        await signup({
          phone: fullPhone,
          password,
          pseudo,
          firstName,
          lastName,
          accountType,
          acceptRules,
          orgName: accountType === 'organizer' ? orgName : undefined,
          orgKind: accountType === 'organizer' ? orgKind : undefined,
        });
      else await login(fullPhone, password);
      // Usually the page reloads (see AuthProvider). Re-login after an expired session doesn't: just close.
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ça n’a pas marché, réessaie.');
      setBusy(false);
    }
  };

  const dialogRef = useDialog<HTMLDivElement>(onClose);

  const switchTo = (m: Mode) => {
    setError(null);
    onModeChange(m);
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 16 }}
      transition={{ duration: 0.22, ease: [0.2, 0, 0, 1] }}
      ref={dialogRef}
      data-layer
      className="absolute inset-0 z-[60] bg-surface overflow-y-auto outline-none"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-title"
    >
      <div className="min-h-full flex flex-col gap-gutter-lg px-page-margin py-gutter-lg">
        <header className="flex items-center gap-gutter-sm min-h-[44px]">
          <button type="button" onClick={onClose} aria-label="Fermer" className="w-11 h-11 -ml-gutter-sm rounded-full flex items-center justify-center text-on-surface hover:bg-surface-container-low">
            <ArrowLeft size={22} aria-hidden />
          </button>
          <div className="w-8 h-8 rounded-md bg-primary flex items-center justify-center text-on-primary">
            <Utensils size={16} aria-hidden />
          </div>
          <span className="font-headline text-headline-md text-on-surface">Mivadounuu</span>
        </header>

        <div className="flex flex-col gap-gutter-sm">
          <h1 id="auth-title" className="font-display text-display-lg-mobile text-on-surface">
            {isSignup ? 'Crée ton compte' : 'Content de te revoir'}
          </h1>
          <p className="font-body text-body-lg text-on-surface-variant">
            {isSignup ? 'Pour partager des repas, dire que tu y vas et discuter avec la communauté.' : 'Connecte-toi avec ton numéro de téléphone.'}
          </p>
        </div>

        {reason && (
          <p className="flex items-start gap-gutter-sm p-gutter-md rounded-md bg-secondary-container text-on-secondary-container font-body text-body-md">
            <Info size={18} className="shrink-0 mt-0.5" aria-hidden />
            {reason}
          </p>
        )}

        <form onSubmit={submit} className="flex flex-col gap-gutter-lg">
          {isSignup && (
            <fieldset className="flex flex-col gap-gutter-sm">
              <legend className="font-label text-label-md text-on-surface mb-gutter-sm">Tu viens pour…</legend>
              <div role="radiogroup" aria-label="Type de compte" className="flex gap-gutter-sm">
                <Choice icon={Utensils} title="Trouver des repas" text="Voir où manger gratuitement et y aller." selected={accountType === 'user'} onSelect={() => setAccountType('user')} />
                <Choice icon={Briefcase} title="Organiser des événements" text="Mariages, events, associations…" selected={accountType === 'organizer'} onSelect={() => setAccountType('organizer')} />
              </div>
            </fieldset>
          )}

          {isSignup ? (
            <>
              <Group title="Ton identité" icon={Lock} note="Jamais visible par les autres. Elle sert à vérifier ton identité et à protéger la communauté.">
                <Field label="Prénom">
                  <input value={firstName} onChange={(e) => setFirstName(e.target.value)} autoComplete="given-name" maxLength={40} required placeholder="Ex. Kossi" className={inputCls} />
                </Field>
                <Field label="Nom (comme sur ta CNI)">
                  <input value={lastName} onChange={(e) => setLastName(e.target.value)} autoComplete="family-name" maxLength={40} required placeholder="Ex. MENSAH" className={inputCls} />
                </Field>
                <PhoneField country={country} onCountry={setCountry} value={phone} onChange={setPhone} />
              </Group>

              <Group title="Ton profil public">
                <Field label="Pseudo" hint="C'est le nom que les autres verront.">
                  <input value={pseudo} onChange={(e) => setPseudo(e.target.value)} autoComplete="nickname" maxLength={30} required placeholder="Ex. Kossi_Lomé" className={inputCls} />
                </Field>
              </Group>

              {accountType === 'organizer' && (
                <Group title="Ton organisation" icon={Briefcase} note="Ton compte organisateur sera validé par l'équipe. En attendant, tu peux déjà publier.">
                  <Field label="Nom de ton organisation">
                    <input
                      value={orgName}
                      onChange={(e) => setOrgName(e.target.value)}
                      maxLength={80}
                      required
                      autoComplete="organization"
                      placeholder="Ex. CUBE Lomé, Mariages Afi & Koffi"
                      className={inputCls}
                    />
                  </Field>
                  <Field label="Tu organises surtout">
                    <select value={orgKind} onChange={(e) => setOrgKind(e.target.value)} className={inputCls}>
                      {ORG_KINDS.map((k) => (
                        <option key={k}>{k}</option>
                      ))}
                    </select>
                  </Field>
                </Group>
              )}

              <Field label="Mot de passe" hint="8 caractères minimum">
                <PasswordInput value={password} onChange={setPassword} autoComplete="new-password" />
              </Field>

              <div className="flex flex-col gap-gutter-xs p-gutter-lg rounded-xl bg-surface-container-lowest border border-surface-container">
                <label className="flex items-start gap-gutter-md min-h-[44px] cursor-pointer">
                  <input
                    type="checkbox"
                    required
                    checked={acceptRules}
                    onChange={(e) => setAcceptRules(e.target.checked)}
                    className="mt-0.5 w-6 h-6 shrink-0 accent-[var(--color-primary)] cursor-pointer"
                  />
                  <span className="font-body text-body-md text-on-surface">J'accepte les règles de la communauté : respect, vrais repas, jamais de demande d'argent.</span>
                </label>
                <button type="button" onClick={onOpenRules} className="self-start ml-9 min-h-[44px] font-label text-label-md text-primary underline underline-offset-2">
                  Lire les règles
                </button>
              </div>
            </>
          ) : (
            <>
              <PhoneField country={country} onCountry={setCountry} value={phone} onChange={setPhone} />
              <Field label="Mot de passe">
                <PasswordInput value={password} onChange={setPassword} autoComplete="current-password" />
              </Field>
            </>
          )}

          {error && (
            <p role="alert" className="font-body text-body-md text-error">
              {error}
            </p>
          )}

          <PrimaryButton type="submit" icon={isSignup ? UserPlus : LogIn} loading={busy} disabled={busy}>
            {isSignup ? "S'inscrire" : 'Se connecter'}
          </PrimaryButton>
        </form>

        <div className="flex flex-col items-center gap-gutter-sm">
          {isSignup ? (
            <button type="button" onClick={() => switchTo('login')} className="min-h-[44px] px-gutter-md font-label text-label-lg text-on-surface">
              Déjà un compte ? <span className="text-primary">Se connecter</span>
            </button>
          ) : (
            <>
              <button type="button" onClick={() => toast('Bientôt disponible : la réinitialisation par SMS arrive.')} className="min-h-[44px] px-gutter-md font-label text-label-lg text-primary">
                Mot de passe oublié ?
              </button>
              <button type="button" onClick={() => switchTo('signup')} className="min-h-[44px] px-gutter-md font-label text-label-lg text-on-surface">
                Pas encore de compte ? <span className="text-primary">Créer un compte</span>
              </button>
            </>
          )}
          <button type="button" onClick={onClose} className="min-h-[44px] px-gutter-md font-label text-label-lg text-on-surface-variant underline underline-offset-4">
            Plus tard, juste regarder
          </button>
        </div>
      </div>
    </motion.div>
  );
}
