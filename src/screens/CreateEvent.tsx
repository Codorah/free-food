import { useEffect, useRef, useState } from 'react';
import { addDays, format } from 'date-fns';
import { ArrowLeft, ArrowRight, CalendarDays, ClipboardList, Crown, DoorOpen, ImagePlus, LocateFixed, MapPin, Send, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import toast from 'react-hot-toast';
import { LocationPickerMap } from '../components/AppMap';
import { Chip, PrimaryButton, cx } from '../components/ui';
import { NEED_ACCOUNT, friendlyError, useCreateEvent } from '../lib/api';
import { CATEGORIES, CERTAINTY, formatWhen, isWebLink, toLink, type CategoryId, type Certainty, type Coords } from '../lib/events';
import { CITIES, cityOf } from '../lib/cities';
import { useLocation } from '../lib/location';
import { useAuth } from '../lib/auth';
import { isFull, useOrganizer } from '../lib/useOrganizer';

const inputCls =
  'w-full min-h-[48px] px-gutter-lg py-gutter-md rounded-md bg-surface-container-lowest text-on-surface placeholder:text-on-surface-variant border border-outline-variant focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary-container font-body text-body-md';

function Field({ label, error, children, hint }: { label: string; error?: string; hint?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-gutter-xs">
      <div className="flex items-baseline justify-between gap-gutter-sm">
        <span className="font-label text-label-md text-on-surface">{label}</span>
        {hint}
      </div>
      {children}
      {error && (
        <span role="alert" className="font-body text-body-sm text-error">
          {error}
        </span>
      )}
    </div>
  );
}

const nextHour = () => {
  const d = new Date();
  d.setHours(d.getHours() + 1, 0, 0, 0);
  return format(d, 'HH:mm');
};
const ymd = (d: Date) => format(d, 'yyyy-MM-dd');
const minutesOf = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

const STEPS = [
  { title: "C'est quoi\u00A0?", text: 'Le type de repas et un titre clair.' },
  { title: "C'est quand\u00A0?", text: 'Le jour et l’heure où on peut venir manger.' },
  { title: "C'est où\u00A0?", text: "Place l'épingle et ajoute un repère que tout le monde connaît." },
  { title: 'Et à manger\u00A0?', text: 'Dis ce qu’il y a, si tu en es sûr et s’il faut s’inscrire.' },
];
const LAST = STEPS.length - 1;

type Errors = Partial<Record<'name' | 'date' | 'time' | 'address' | 'registration' | 'regUrl' | 'regDeadline', string>>;

/** The free limit is reached: say why, and what to do (wait, delete one, or step up). */
function LimitReached({ organizer, upcoming, onOpenOrganizer, onOpenMine }: { organizer: boolean; upcoming: number; onOpenOrganizer?: () => void; onOpenMine?: () => void }) {
  const repas = `${upcoming} repas à venir`;
  return (
    <div className="min-h-full flex flex-col justify-center px-page-margin py-gutter-xl gap-gutter-lg">
      <span className="w-14 h-14 rounded-full bg-secondary-container text-on-secondary-container flex items-center justify-center self-center">
        {organizer ? <Crown size={26} aria-hidden /> : <CalendarDays size={26} aria-hidden />}
      </span>
      <div className="flex flex-col gap-gutter-sm text-center">
        <h1 className="font-headline text-headline-md text-on-surface text-balance">
          {organizer ? `Tu as déjà ${upcoming} événements à venir` : `Tu as déjà ${upcoming} repas repérés à venir`}
        </h1>
        <p className="font-body text-body-md text-on-surface-variant text-pretty">
          {organizer
            ? "C'est le maximum de l'offre gratuite. Avec Organisateur Pro, tu publies autant d'événements que tu veux, avec des affiches illimitées."
            : `Pour que les repas restent fiables, chaque membre partage ${repas} à la fois. Dès qu’un de tes repas est passé (ou si tu en supprimes un), tu peux en partager un autre.`}
        </p>
      </div>
      {organizer && onOpenOrganizer && (
        <PrimaryButton icon={Crown} onClick={onOpenOrganizer}>
          Voir Organisateur Pro
        </PrimaryButton>
      )}
      {onOpenMine && (
        <PrimaryButton variant={organizer ? 'outline' : 'primary'} icon={CalendarDays} onClick={onOpenMine}>
          {organizer ? 'Voir mes événements' : 'Voir mes repas'}
        </PrimaryButton>
      )}
      {!organizer && <p className="font-body text-body-sm text-on-surface-variant text-center text-pretty">Tu organises toi-même des événements ? Deviens organisateur vérifié depuis ton profil : gratuit, avec badge et inscriptions.</p>}
    </div>
  );
}

export default function CreateEvent({ onCreated, onOpenOrganizer, onOpenMine }: { onCreated: (id: number) => void; onOpenOrganizer?: () => void; onOpenMine?: () => void }) {
  const { user } = useAuth();
  const { data: org } = useOrganizer(Boolean(user));
  // Validated organizers publish official events; members « repèrent » a meal they saw.
  // The organizer data is fresher than the session (validated by the admin a minute ago).
  const official = org ? org.role === 'organizer' : Boolean(user?.organizer);
  const loc = useLocation();
  const create = useCreateEvent();
  const fileRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);

  const [[step, dir], setStep] = useState<[number, number]>([0, 1]);
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [type, setType] = useState<CategoryId>('fete');
  const [name, setName] = useState('');
  const [date, setDate] = useState(() => ymd(new Date()));
  const [time, setTime] = useState(nextHour);
  const [coords, setCoords] = useState<Coords>(loc.coords);
  const [address, setAddress] = useState('');
  const [description, setDescription] = useState('');
  const [certainty, setCertainty] = useState<Certainty>('confirmed');
  const [registration, setRegistration] = useState(false);
  const [regUrl, setRegUrl] = useState('');
  const [regInfo, setRegInfo] = useState('');
  const [regDeadline, setRegDeadline] = useState('');
  const [errors, setErrors] = useState<Errors>({});

  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);
  useEffect(() => {
    rootRef.current?.closest('main')?.scrollTo(0, 0);
  }, [step]);

  /** Errors for one step only, so « Suivant » never complains about later fields. */
  const validate = (s: number): Errors => {
    const e: Errors = {};
    if (s === 0 && name.trim().length < 3) e.name = 'Donne un titre à ton événement (3 caractères minimum).';
    if (s === 1) {
      if (!date) e.date = 'Choisis une date.';
      else if (date < ymd(new Date())) e.date = 'La date est déjà passée.';
      if (!time) e.time = 'Choisis une heure.';
      // Today, an hour long gone is a typo (a meal that started less than 3 h ago is still « en cours »).
      else if (date === ymd(new Date()) && minutesOf(time) < minutesOf(format(new Date(), 'HH:mm')) - 180) e.time = 'Cette heure est déjà passée. Vérifie l’heure ou choisis un autre jour.';
    }
    if (s === 2 && !address.trim()) e.address = 'Indique le lieu ou un repère connu.';
    if (s === 3 && official && registration) {
      const url = toLink(regUrl);
      if (url && !isWebLink(url)) e.regUrl = 'Colle un lien complet, par exemple https://forms.gle/…';
      else if (!url && !regInfo.trim()) e.registration = 'Ajoute le lien ou explique comment s’inscrire.';
      if (regDeadline && regDeadline > date) e.regDeadline = 'La date limite doit être avant l’événement.';
      else if (regDeadline && regDeadline < ymd(new Date())) e.regDeadline = 'Cette date limite est déjà passée.';
    }
    return e;
  };

  const goTo = (to: number) => {
    if (to === step) return;
    moved.current = true;
    setStep([to, to > step ? 1 : -1]);
  };

  const pickPhoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    if (!f.type.startsWith('image/')) return toast.error('Choisis une image (JPG ou PNG).');
    if (f.size > 8 * 1024 * 1024) return toast.error('Image trop lourde (8 Mo maximum).');
    setPhoto(f);
    setPreview(URL.createObjectURL(f));
  };

  const useMyPosition = async () => {
    const c = await loc.locate();
    if (c) setCoords(c);
    else toast.error("Impossible d'accéder à ta position.");
  };

  const publish = () => {
    // Re-check every step: a step could have been skipped with the back button.
    for (let s = 0; s <= LAST; s++) {
      const e = validate(s);
      if (Object.keys(e).length) {
        setErrors(e);
        goTo(s);
        return toast.error('Il manque quelques infos.', { id: 'missing-info' });
      }
    }
    const reg = official && registration;
    create.mutate(
      {
        name: name.trim(),
        type: CATEGORIES.find((c) => c.id === type)!.label,
        date,
        time,
        location: address.trim(),
        latitude: coords.lat,
        longitude: coords.lng,
        description: description.trim() || null,
        food_certainty: certainty,
        registration_required: reg,
        registration_url: reg ? toLink(regUrl) || null : null,
        registration_info: reg ? regInfo.trim() || null : null,
        registration_deadline: reg ? regDeadline || null : null,
        photo,
      },
      {
        onSuccess: ({ id }) => {
          toast.success(official ? 'Événement publié\u00A0!' : 'Repas partagé\u00A0! Merci pour la communauté 🙌');
          onCreated(Number(id));
        },
        // No account / expired session: the login screen is already open, the draft stays here.
        onError: (err) => err.message !== NEED_ACCOUNT && toast.error(friendlyError(err, 'La publication a échoué. Vérifie ta connexion et réessaie.')),
      },
    );
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (step === LAST) return publish();
    const errs = validate(step);
    setErrors(errs);
    if (Object.keys(errs).length === 0) goTo(step + 1);
  };

  const today = ymd(new Date());
  const tomorrow = ymd(addDays(new Date(), 1));
  const cat = CATEGORIES.find((c) => c.id === type)!;
  const plan = org?.plan;

  if (isFull(plan)) return <LimitReached organizer={org!.role === 'organizer'} upcoming={plan!.upcoming} onOpenOrganizer={onOpenOrganizer} onOpenMine={onOpenMine} />;

  return (
    <div ref={rootRef} className="min-h-full flex flex-col">
      <header className="sticky top-0 z-30 bg-surface/95 backdrop-blur px-page-margin pt-gutter-lg pb-gutter-md border-b border-surface-container flex flex-col gap-gutter-md">
        <div className="flex items-center justify-between gap-gutter-sm">
          <h1 className="font-headline text-headline-lg-mobile text-on-surface">{official ? 'Publier un événement' : 'Repérer un repas'}</h1>
          <span className="px-gutter-md py-gutter-xs rounded-full bg-secondary-container text-on-secondary-container font-label text-label-md whitespace-nowrap tabular-nums">
            Étape {step + 1} sur {STEPS.length}
          </span>
        </div>
        <div className="grid grid-cols-4 gap-gutter-xs" aria-hidden>
          {STEPS.map((_, i) => (
            <span key={i} className={cx('h-1.5 rounded-full transition-colors duration-120 ease-state', i <= step ? 'bg-primary' : 'bg-surface-container-high')} />
          ))}
        </div>
      </header>

      <form onSubmit={submit} noValidate className="flex-1 flex flex-col">
        <AnimatePresence mode="wait" initial={false} custom={dir}>
          <motion.div
            key={step}
            custom={dir}
            variants={{
              enter: (d: number) => ({ opacity: 0, x: d * 32 }),
              center: { opacity: 1, x: 0 },
              exit: (d: number) => ({ opacity: 0, x: d * -32 }),
            }}
            initial="enter"
            animate="center"
            exit="exit"
            transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
            // Focus the new step's title so keyboard / screen-reader users follow along.
            onAnimationComplete={(def) => def === 'center' && moved.current && headingRef.current?.focus()}
            className="flex-1 px-page-margin pt-gutter-lg pb-gutter-xl flex flex-col gap-gutter-lg"
          >
            <div className="flex flex-col gap-gutter-xs">
              <h2 ref={headingRef} tabIndex={-1} className="font-headline text-headline-md text-on-surface focus:outline-none">
                <span className="sr-only">
                  Étape {step + 1} sur {STEPS.length}&nbsp;:{' '}
                </span>
                {STEPS[step].title}
              </h2>
              <p className="font-body text-body-md text-on-surface-variant">{step === LAST && !official ? 'Dis ce qu’il y a et si tu en es sûr.' : STEPS[step].text}</p>
              {step === 0 && !official && (
                <p className="font-body text-body-sm text-on-surface-variant">
                  Tu as vu un repas gratuit ? Partage-le avec la communauté{plan?.upcoming_limit ? ` (${plan.upcoming}/${plan.upcoming_limit} repas à venir)` : ''}.
                </p>
              )}
            </div>

            {step === 0 && (
              <>
                <div className="grid grid-cols-2 gap-gutter-sm" role="radiogroup" aria-label="Type d'événement">
                  {CATEGORIES.map((c) => {
                    const on = type === c.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        onClick={() => setType(c.id)}
                        className={cx(
                          'flex items-center gap-gutter-sm min-h-[56px] px-gutter-md rounded-md border text-left font-label text-label-lg transition duration-120 ease-state active:scale-[0.98]',
                          on ? 'bg-primary border-primary text-on-primary shadow-sm' : 'bg-surface-container-lowest border-outline-variant text-on-surface hover:bg-surface-container-low',
                        )}
                      >
                        <c.icon size={20} className={on ? '' : 'text-primary'} aria-hidden />
                        {c.label}
                      </button>
                    );
                  })}
                </div>
                <Field label="Titre" error={errors.name}>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    maxLength={80}
                    placeholder="Ex. DevFest Lomé, buffet après les talks"
                    className={cx(inputCls, errors.name && 'border-error')}
                  />
                </Field>
              </>
            )}

            {step === 1 && (
              <>
                <div className="flex flex-wrap gap-gutter-sm">
                  <Chip icon={CalendarDays} active={date === today} onClick={() => setDate(today)}>
                    Aujourd'hui
                  </Chip>
                  <Chip icon={CalendarDays} active={date === tomorrow} onClick={() => setDate(tomorrow)}>
                    Demain
                  </Chip>
                </div>
                <div className="grid grid-cols-2 gap-gutter-md">
                  <Field label="Date" error={errors.date}>
                    <input type="date" value={date} min={today} onChange={(e) => setDate(e.target.value)} className={cx(inputCls, 'px-gutter-md', errors.date && 'border-error')} />
                  </Field>
                  <Field label="Heure" error={errors.time}>
                    <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className={cx(inputCls, 'px-gutter-md', errors.time && 'border-error')} />
                  </Field>
                </div>
                {date && time && (
                  <p className="font-title text-title-md text-primary">{formatWhen({ date, time })}</p>
                )}
              </>
            )}

            {step === 2 && (
              <Field
                label="Lieu sur la carte"
                error={errors.address}
                hint={
                  <button type="button" onClick={useMyPosition} className="inline-flex items-center gap-gutter-xs font-label text-label-md text-primary min-h-[44px]">
                    <LocateFixed size={15} aria-hidden />
                    Ma position
                  </button>
                }
              >
                <label className="flex items-center gap-gutter-sm">
                  <span className="font-label text-label-lg text-on-surface shrink-0">Ville</span>
                  <select
                    value={cityOf(coords).id}
                    onChange={(e) => {
                      const city = CITIES.find((c) => c.id === e.target.value);
                      if (city) setCoords({ lat: city.lat, lng: city.lng });
                    }}
                    className={cx(inputCls, 'px-gutter-md')}
                  >
                    {CITIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="relative isolate h-56 rounded-xl overflow-hidden border border-outline-variant">
                  <LocationPickerMap value={coords} onChange={setCoords} />
                  <span className="pointer-events-none absolute top-gutter-sm left-1/2 -translate-x-1/2 z-[500] px-gutter-md py-gutter-xs rounded-full bg-surface-container-lowest/95 shadow-sm font-label text-label-sm text-on-surface whitespace-nowrap">
                    Touche la carte pour placer l'épingle
                  </span>
                </div>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  maxLength={120}
                  placeholder="Ex. Tokoin Habitat, près du grand marché de Kara…"
                  aria-label="Adresse ou repère"
                  className={cx(inputCls, errors.address && 'border-error')}
                />
              </Field>
            )}

            {step === 3 && (
              <>
                <Field label="Il y a vraiment à manger ?">
                  <div className="grid grid-cols-3 gap-gutter-sm" role="radiogroup" aria-label="Certitude de la nourriture">
                    {(Object.keys(CERTAINTY) as Certainty[]).map((k) => {
                      const c = CERTAINTY[k];
                      const on = certainty === k;
                      return (
                        <button
                          key={k}
                          type="button"
                          role="radio"
                          aria-checked={on}
                          onClick={() => setCertainty(k)}
                          className={cx(
                            'flex flex-col items-start gap-1 p-gutter-md rounded-md border text-left transition duration-120 active:scale-[0.98]',
                            on ? 'bg-secondary-container border-secondary-container text-on-secondary-container' : 'bg-surface-container-lowest border-outline-variant text-on-surface',
                          )}
                        >
                          <span className="flex items-center gap-1.5 font-label text-label-md">
                            <span className={cx('w-2 h-2 rounded-full', c.dot)} aria-hidden />
                            {c.label}
                          </span>
                          <span className="font-body text-body-sm text-on-surface-variant leading-tight">{c.hint}</span>
                        </button>
                      );
                    })}
                  </div>
                </Field>

                {!official && (
                  <p className="flex items-start gap-gutter-sm p-gutter-md rounded-md bg-surface-container-low font-body text-body-sm text-on-surface-variant">
                    <DoorOpen size={16} className="text-primary shrink-0 mt-0.5" aria-hidden />
                    Les événements sur inscription (formulaire, lien) sont publiés par les organisateurs vérifiés. Ici, on partage les repas où l'on peut venir.
                  </p>
                )}
                {official && (
                  <Field label="Pour venir" error={errors.registration}>
                    <div className="grid grid-cols-2 gap-gutter-sm" role="radiogroup" aria-label="Faut-il s'inscrire ?">
                      {[
                        { on: false, icon: DoorOpen, label: 'Entrée libre', hint: 'On vient, c’est tout' },
                        { on: true, icon: ClipboardList, label: 'Sur inscription', hint: 'Gratuit, mais il faut s’inscrire' },
                      ].map((o) => {
                        const on = registration === o.on;
                        return (
                          <button
                            key={o.label}
                            type="button"
                            role="radio"
                            aria-checked={on}
                            onClick={() => {
                              setRegistration(o.on);
                              setErrors((e) => ({ ...e, registration: undefined, regUrl: undefined, regDeadline: undefined }));
                            }}
                            className={cx(
                              'flex flex-col items-start gap-1 p-gutter-md rounded-md border text-left transition duration-120 active:scale-[0.98]',
                              on ? 'bg-secondary-container border-secondary-container text-on-secondary-container' : 'bg-surface-container-lowest border-outline-variant text-on-surface',
                            )}
                          >
                            <span className="flex items-center gap-1.5 font-label text-label-md">
                              <o.icon size={16} aria-hidden />
                              {o.label}
                            </span>
                            <span className="font-body text-body-sm text-on-surface-variant leading-tight">{o.hint}</span>
                          </button>
                        );
                      })}
                    </div>
                  </Field>
                )}

                {official && registration && (
                  <div className="flex flex-col gap-gutter-md p-gutter-md rounded-xl bg-surface-container-low border border-surface-container">
                    <Field label="Lien pour s'inscrire" error={errors.regUrl}>
                      <input
                        type="url"
                        inputMode="url"
                        autoCapitalize="off"
                        autoCorrect="off"
                        value={regUrl}
                        onChange={(e) => {
                          setRegUrl(e.target.value);
                          setErrors((er) => ({ ...er, regUrl: undefined, registration: undefined }));
                        }}
                        maxLength={300}
                        placeholder="Formulaire, site, lien WhatsApp…"
                        className={cx(inputCls, errors.regUrl && 'border-error')}
                      />
                    </Field>
                    <Field label="Ou explique comment (facultatif si tu as mis un lien)">
                      <textarea
                        rows={2}
                        value={regInfo}
                        onChange={(e) => {
                          setRegInfo(e.target.value);
                          setErrors((er) => ({ ...er, registration: undefined }));
                        }}
                        maxLength={300}
                        placeholder="Ex. Envoie ton nom par SMS au 90 00 00 00"
                        className={cx(inputCls, 'resize-none')}
                      />
                    </Field>
                    <Field label="Date limite (facultatif)" error={errors.regDeadline}>
                      <input
                        type="date"
                        value={regDeadline}
                        min={today}
                        max={date || undefined}
                        onChange={(e) => {
                          setRegDeadline(e.target.value);
                          setErrors((er) => ({ ...er, regDeadline: undefined }));
                        }}
                        className={cx(inputCls, 'px-gutter-md', errors.regDeadline && 'border-error')}
                      />
                    </Field>
                  </div>
                )}

                <Field label="Qu'est-ce qu'il y a à manger ?">
                  <textarea
                    rows={3}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    maxLength={600}
                    placeholder="Les plats, s'il faut une invitation, à qui demander, par quelle entrée passer…"
                    className={cx(inputCls, 'resize-none')}
                  />
                </Field>

                <Field label="Photo (facultatif)">
                  {preview ? (
                    <div className="relative h-40 rounded-xl overflow-hidden">
                      <img src={preview} alt="Aperçu de la photo" className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={() => {
                          setPhoto(null);
                          setPreview(null);
                        }}
                        aria-label="Retirer la photo"
                        className="absolute top-gutter-sm right-gutter-sm w-11 h-11 rounded-full bg-surface-container-lowest/90 text-on-surface flex items-center justify-center shadow-sm"
                      >
                        <X size={18} aria-hidden />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => fileRef.current?.click()}
                      className="w-full min-h-[72px] rounded-xl bg-surface-container-lowest border-2 border-dashed border-outline-variant hover:border-primary flex items-center gap-gutter-md p-gutter-md text-left transition-colors duration-120"
                    >
                      <span className="w-11 h-11 shrink-0 rounded-full bg-secondary-container text-on-secondary-container flex items-center justify-center">
                        <ImagePlus size={20} aria-hidden />
                      </span>
                      <span className="flex flex-col">
                        <span className="font-title text-title-md text-on-surface">Ajoute une photo du repas ou du lieu</span>
                        <span className="font-body text-body-sm text-on-surface-variant">Aide les autres à se décider</span>
                      </span>
                    </button>
                  )}
                  <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={pickPhoto} />
                </Field>

                <section aria-label="Récapitulatif" className="flex flex-col gap-gutter-sm p-gutter-md rounded-xl bg-surface-container-low border border-surface-container">
                  <span className="inline-flex items-center gap-gutter-xs self-start font-label text-label-md text-primary">
                    <cat.icon size={15} aria-hidden />
                    {cat.label}
                  </span>
                  <p className="font-title text-title-lg text-on-surface">{name.trim() || 'Sans titre'}</p>
                  <p className="flex items-center gap-gutter-xs font-body text-body-sm text-on-surface-variant">
                    <CalendarDays size={15} className="text-primary shrink-0" aria-hidden />
                    {formatWhen({ date, time })}
                  </p>
                  <p className="flex items-center gap-gutter-xs font-body text-body-sm text-on-surface-variant">
                    <MapPin size={15} className="text-primary shrink-0" aria-hidden />
                    <span className="truncate">{address.trim() || '—'}</span>
                  </p>
                  {official && registration && (
                    <p className="flex items-center gap-gutter-xs font-body text-body-sm text-on-surface-variant">
                      <ClipboardList size={15} className="text-primary shrink-0" aria-hidden />
                      Gratuit, sur inscription
                    </p>
                  )}
                </section>
              </>
            )}
          </motion.div>
        </AnimatePresence>

        <footer className="sticky bottom-0 z-20 bg-surface/95 backdrop-blur border-t border-surface-container px-page-margin py-gutter-md flex gap-gutter-sm">
          {step > 0 && (
            <PrimaryButton type="button" variant="outline" icon={ArrowLeft} onClick={() => goTo(step - 1)} className="w-auto! shrink-0 px-gutter-lg">
              Retour
            </PrimaryButton>
          )}
          {step < LAST ? (
            <PrimaryButton type="submit" icon={ArrowRight} className="flex-1">
              Suivant
            </PrimaryButton>
          ) : (
            <PrimaryButton type="submit" icon={Send} loading={create.isPending} disabled={create.isPending} className="flex-1">
              Publier
            </PrimaryButton>
          )}
        </footer>
      </form>
    </div>
  );
}
