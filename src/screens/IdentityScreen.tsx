import { useEffect, useId, useState, type ReactNode } from 'react';
import { ArrowLeft, BadgeCheck, Camera, Check, Clock, IdCard, Lock, RotateCcw, ShieldAlert, UserRound, WifiOff, type LucideIcon } from 'lucide-react';
import { EmptyState, IconButton, PrimaryButton, Spinner, TopBar, cx } from '../components/ui';
import { useAuth } from '../lib/auth';
import { DOC_TYPES, docLabel, shrinkPhoto, type DocType } from '../lib/identity';
import { useIdentity, useSubmitIdentity } from '../lib/useIdentity';
import { useDialog } from '../lib/useDialog';

interface Picked {
  blob: Blob;
  url: string;
}

/** One photo: taken with the camera on a phone (or chosen from the gallery), shrunk, then previewed. */
function PhotoPicker({ label, hint, capture, icon: Icon, tips, value, onChange }: { label: string; hint: string; capture: 'environment' | 'user'; icon: LucideIcon; tips: string[]; value: Picked | null; onChange: (p: Picked | null) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const tipsId = useId();

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setBusy(true);
    try {
      const blob = await shrinkPhoto(file);
      onChange({ blob, url: URL.createObjectURL(blob) });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Cette photo n'a pas pu être lue.");
    } finally {
      setBusy(false);
    }
  };

  const input = (
    <input
      type="file"
      accept="image/jpeg,image/png,image/webp"
      capture={capture}
      aria-describedby={tipsId}
      className="sr-only"
      onChange={(e) => {
        void pick(e.target.files?.[0]);
        e.target.value = '';
      }}
    />
  );

  return (
    <div className="flex flex-col gap-gutter-sm">
      {value ? (
        <div className="flex items-center gap-gutter-md p-gutter-md rounded-xl bg-surface-container-lowest border border-success/40">
          <img src={value.url} alt={`Aperçu : ${label}`} className="w-24 h-24 rounded-lg object-cover bg-surface-container shrink-0" />
          <div className="flex flex-col gap-gutter-xs min-w-0">
            <span className="inline-flex items-center gap-1 font-label text-label-md text-success">
              <Check size={16} aria-hidden /> Photo prête
            </span>
            <label className="inline-flex items-center gap-1.5 min-h-[44px] px-gutter-md -ml-gutter-md rounded-full font-label text-label-md text-primary cursor-pointer focus-within:ring-2 focus-within:ring-primary">
              <RotateCcw size={16} aria-hidden /> Reprendre
              {input}
            </label>
          </div>
        </div>
      ) : (
        <label className="flex flex-col items-center justify-center gap-gutter-sm min-h-[132px] p-gutter-lg rounded-xl border-2 border-dashed border-primary/50 bg-primary/5 text-center cursor-pointer active:scale-[0.99] transition duration-120 focus-within:ring-2 focus-within:ring-primary">
          {busy ? <Spinner /> : <Icon size={32} className="text-primary" aria-hidden />}
          <span className="font-title text-title-md text-on-surface">{busy ? 'Préparation de la photo…' : label}</span>
          <span className="font-body text-body-sm text-on-surface-variant">{hint}</span>
          {input}
        </label>
      )}
      <ul id={tipsId} className="flex flex-col gap-1 pl-1">
        {tips.map((t) => (
          <li key={t} className="flex items-start gap-gutter-sm font-body text-body-sm text-on-surface-variant">
            <Check size={14} className="text-primary shrink-0 mt-1" aria-hidden />
            {t}
          </li>
        ))}
      </ul>
      {error && (
        <p role="alert" className="font-body text-body-md text-error">
          {error}
        </p>
      )}
    </div>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-gutter-md">
      <h2 className="flex items-center gap-gutter-sm font-headline text-headline-sm text-on-surface">
        <span aria-hidden className="w-8 h-8 rounded-full bg-primary text-on-primary font-label text-label-md flex items-center justify-center shrink-0">
          {n}
        </span>
        <span>
          <span className="sr-only">Étape {n} : </span>
          {title}
        </span>
      </h2>
      {children}
    </section>
  );
}

function StatusCard({ tone, icon: Icon, title, children }: { tone: 'good' | 'wait' | 'bad'; icon: LucideIcon; title: string; children: ReactNode }) {
  const tones = { good: 'bg-[#d9f2e0] text-[#0f6a30]', wait: 'bg-secondary-container text-on-secondary-container', bad: 'bg-error/10 text-error' };
  return (
    <div role="status" className="flex items-start gap-gutter-md p-gutter-lg rounded-xl bg-surface-container-lowest border border-surface-container">
      <span aria-hidden className={cx('w-12 h-12 rounded-full flex items-center justify-center shrink-0', tones[tone])}>
        <Icon size={24} />
      </span>
      <div className="flex flex-col gap-gutter-xs min-w-0">
        <p className="font-title text-title-lg text-on-surface">{title}</p>
        <div className="font-body text-body-md text-on-surface-variant">{children}</div>
      </div>
    </div>
  );
}

/** « Vérifier mon identité »: kind of document, photo of it, a selfie. Checked by hand by the team. */
export default function IdentityScreen({ onBack }: { onBack: () => void }) {
  const ref = useDialog<HTMLDivElement>(onBack);
  const { user } = useAuth();
  const { data: status, isLoading, isError, refetch, isFetching } = useIdentity(Boolean(user));
  const submit = useSubmitIdentity();
  const [docType, setDocType] = useState<DocType>('cni');
  const [docPhoto, setDocPhoto] = useState<Picked | null>(null);
  const [selfie, setSelfie] = useState<Picked | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Free the previews' memory when they change or the screen closes.
  useEffect(() => () => void (docPhoto && URL.revokeObjectURL(docPhoto.url)), [docPhoto]);
  useEffect(() => () => void (selfie && URL.revokeObjectURL(selfie.url)), [selfie]);

  const fullName = [user?.first_name, user?.last_name].filter(Boolean).join(' ') || user?.real_name || '';
  const verified = user?.verified || status?.status === 'approved';
  const showForm = !verified && (status?.status === 'none' || status?.status === 'refused');

  const send = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!docPhoto || !selfie) return setError('Il faut la photo de la pièce et un selfie.');
    submit.mutate({ docType, document: docPhoto.blob, selfie: selfie.blob }, { onError: (err) => setError(err.message) });
  };

  return (
    <div ref={ref} data-layer role="dialog" aria-modal="true" aria-labelledby="identity-title" className="absolute inset-0 z-40 bg-surface flex flex-col outline-none">
      <TopBar left={<IconButton label="Retour" icon={ArrowLeft} onClick={onBack} />} title={<span id="identity-title">Vérifier mon identité</span>} />
      <div className="flex-1 overflow-y-auto px-page-margin pt-gutter-lg pb-section-gap flex flex-col gap-gutter-xl">
        {isLoading ? (
          <Spinner />
        ) : verified ? (
          <StatusCard tone="good" icon={BadgeCheck} title="Ton identité est vérifiée">
            Le badge « Vérifié » apparaît sur ton profil. Merci de rendre la communauté plus sûre&nbsp;!
          </StatusCard>
        ) : status?.status === 'pending' ? (
          <StatusCard tone="wait" icon={Clock} title="Vérification en cours">
            L'équipe regarde ta {docLabel(status.doc_type).toLowerCase()} et ton selfie, en général sous 48&nbsp;h. Tu verras le badge « Vérifié » sur ton profil dès que c'est bon.
          </StatusCard>
        ) : isError && !status ? (
          <EmptyState
            icon={WifiOff}
            title="Connexion impossible"
            text="On n'arrive pas à savoir où en est ta vérification. Vérifie ta connexion et réessaie."
            action={
              <PrimaryButton className="w-auto min-h-[44px]" loading={isFetching} disabled={isFetching} onClick={() => void refetch()}>
                Réessayer
              </PrimaryButton>
            }
          />
        ) : null}

        {showForm && (
          <>
            {status?.status === 'refused' && (
              <StatusCard tone="bad" icon={ShieldAlert} title="Ta demande n'a pas été acceptée">
                {status.reason ? `Raison : ${status.reason.replace(/[.\s]+$/, '')}.` : ''} Tu peux renvoyer de nouvelles photos ci-dessous.
              </StatusCard>
            )}

            <div className="flex flex-col gap-gutter-sm">
              <p className="font-body text-body-lg text-on-surface">Le badge « Vérifié » montre aux hôtes et à la communauté que tu es une vraie personne. Ça prend 2 minutes.</p>
              <p className="flex items-start gap-gutter-sm p-gutter-md rounded-lg bg-surface-container-low font-body text-body-sm text-on-surface-variant">
                <Lock size={16} className="text-primary shrink-0 mt-0.5" aria-hidden />
                Tes photos ne sont vues que par l'équipe Mivadounuu et sont effacées dès la vérification. Ton nom et ta pièce ne sont jamais montrés aux autres.
              </p>
            </div>

            <form onSubmit={send} className="flex flex-col gap-gutter-xl" noValidate>
              <Step n={1} title="Ta pièce">
                <div role="radiogroup" aria-label="Type de pièce" className="grid grid-cols-2 gap-gutter-sm">
                  {DOC_TYPES.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      role="radio"
                      aria-checked={docType === d.id}
                      onClick={() => setDocType(d.id)}
                      className={cx(
                        'min-h-[64px] px-gutter-md py-gutter-sm rounded-xl border text-left font-label text-label-md leading-snug',
                        docType === d.id ? 'border-primary bg-primary/5 ring-2 ring-primary-container text-on-surface' : 'border-outline-variant bg-surface-container-lowest text-on-surface',
                      )}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
                {fullName && (
                  <p className="font-body text-body-sm text-on-surface-variant">
                    Le nom sur la pièce doit être celui de ton compte&nbsp;: <strong className="text-on-surface">{fullName}</strong>. Sinon, corrige-le d'abord dans ton profil.
                  </p>
                )}
              </Step>

              <Step n={2} title="Photo de la pièce">
                <PhotoPicker
                  label="Prendre la photo de la pièce"
                  hint="Le côté avec ta photo et ton nom"
                  capture="environment"
                  icon={IdCard}
                  tips={['Posée à plat, à la lumière du jour', 'Les 4 coins visibles, sans reflet', 'Nom et photo bien lisibles']}
                  value={docPhoto}
                  onChange={setDocPhoto}
                />
              </Step>

              <Step n={3} title="Un selfie">
                <PhotoPicker
                  label="Prendre un selfie"
                  hint="Ton visage, de face"
                  capture="user"
                  icon={UserRound}
                  tips={['Visage entier, bien éclairé', 'Sans lunettes de soleil ni casquette']}
                  value={selfie}
                  onChange={setSelfie}
                />
              </Step>

              {error && (
                <p role="alert" className="font-body text-body-md text-error">
                  {error}
                </p>
              )}
              <PrimaryButton type="submit" icon={Camera} loading={submit.isPending} disabled={submit.isPending || !docPhoto || !selfie}>
                Envoyer pour vérification
              </PrimaryButton>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
