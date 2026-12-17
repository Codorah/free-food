import { useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Compass, LocateFixed, MapPin, Plus, Utensils } from 'lucide-react';
import { AnimatePresence, motion, type PanInfo } from 'motion/react';
import { PrimaryButton, cx } from '../components/ui';
import { useLocation } from '../lib/location';
import { useMyName } from '../lib/me';

type Next = 'home' | 'create';

interface Slide {
  title: string;
  text: string;
  image: string;
  alt: string;
  pill?: string;
}

const SLIDES: Slide[] = [
  {
    title: 'Trouve à manger près de toi',
    text: 'Mariages, events tech, fêtes et repas de quartier où la nourriture est offerte, sur une carte et dans ton fil.',
    image: '/images/onboarding_hero.jpg',
    alt: 'Des amis partagent un repas : riz jollof, poisson grillé et alloco',
    pill: 'Lomé · Kpalimé · Kara',
  },
  {
    title: 'Préviens la communauté',
    text: "Tu vois un buffet ou des plats en trop\u00A0? Partage-le en 30 secondes et dis si c'est confirmé ou probable.",
    image: '/images/event_wedding.jpg',
    alt: 'Un buffet de mariage avec des plats togolais',
  },
  {
    title: 'Vas-y à plusieurs',
    text: 'Touche « J\'y vais », vois qui vient et donnez-vous rendez-vous dans la discussion.',
    image: '/images/event_tech.jpg',
    alt: 'Des participants discutent autour d’un buffet lors d’un event tech',
  },
];

const LAST = SLIDES.length; // index of the « Dernière chose » step
const TOTAL = SLIDES.length + 1;
const SWIPE = 60;
const FLICK = 500; // px/s: a quick flick counts even when shorter than SWIPE

export default function Onboarding({ onDone }: { onDone: (next: Next) => void }) {
  const [[step, dir], setStep] = useState<[number, number]>([0, 1]);
  const go = (to: number) => {
    const clamped = Math.max(0, Math.min(LAST, to));
    if (clamped === step) return;
    moved.current = true;
    setStep([clamped, clamped > step ? 1 : -1]);
  };

  const loc = useLocation();
  const [, setMyName] = useMyName();
  const [pseudo, setPseudo] = useState('');
  const [denied, setDenied] = useState(false);
  // Derived, so a position found elsewhere (silent refresh) also shows as activated.
  const geo: 'idle' | 'ok' | 'denied' = loc.isReal ? 'ok' : denied ? 'denied' : 'idle';
  const locating = loc.status === 'locating';

  const askLocation = async () => {
    if (locating) return;
    const c = await loc.locate();
    setDenied(!c);
  };

  // Move focus to the new step's title after a step change (not on first render),
  // so keyboard and screen-reader users are not left on a button that disappeared.
  const moved = useRef(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const onStepShown = () => {
    if (moved.current) headingRef.current?.focus();
  };

  const finish = (next: Next) => {
    if (pseudo.trim()) setMyName(pseudo);
    onDone(next);
  };

  const onDragEnd = (_: unknown, info: PanInfo) => {
    if (info.offset.x < -SWIPE || info.velocity.x < -FLICK) go(step + 1);
    else if (info.offset.x > SWIPE || info.velocity.x > FLICK) go(step - 1);
  };

  const slide = SLIDES[step];

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.24 }}
      className="absolute inset-0 z-50 bg-surface overflow-y-auto overflow-x-hidden"
    >
      <div className="min-h-full flex flex-col gap-gutter-lg px-page-margin py-gutter-lg">
        <header className="flex items-center justify-between min-h-[44px]">
          <div className="flex items-center gap-gutter-sm">
            {step > 0 ? (
              <button
                type="button"
                onClick={() => go(step - 1)}
                aria-label="Étape précédente"
                className="w-11 h-11 -ml-gutter-sm rounded-full flex items-center justify-center text-on-surface hover:bg-surface-container-low"
              >
                <ArrowLeft size={22} aria-hidden />
              </button>
            ) : (
              <div className="w-10 h-10 rounded-md bg-primary flex items-center justify-center text-on-primary shadow-sm">
                <Utensils size={20} aria-hidden />
              </div>
            )}
            <span className="font-headline text-headline-md text-on-surface">Mivadounuu</span>
          </div>
          {step < LAST && (
            <button
              type="button"
              onClick={() => onDone('home')}
              className="min-h-[44px] px-gutter-md rounded-full text-on-surface-variant hover:bg-surface-container-low font-label text-label-lg"
            >
              Passer
            </button>
          )}
        </header>

        <AnimatePresence mode="wait" initial={false} custom={dir}>
          <motion.section
            key={step}
            custom={dir}
            variants={{
              enter: (d: number) => ({ opacity: 0, x: d * 40 }),
              center: { opacity: 1, x: 0 },
              exit: (d: number) => ({ opacity: 0, x: d * -40 }),
            }}
            initial="enter"
            animate="center"
            exit="exit"
            transition={{ duration: 0.22, ease: [0.2, 0, 0, 1] }}
            // No drag on the form step: it would fight with typing in the pseudo field.
            drag={step < LAST ? 'x' : false}
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={0.25}
            onDragEnd={onDragEnd}
            onAnimationComplete={(def) => def === 'center' && onStepShown()}
            className={cx('flex-1 flex flex-col gap-gutter-lg', step < LAST && 'touch-pan-y select-none')}
          >
            {slide ? (
              <>
                <div className="relative rounded-2xl overflow-hidden bg-surface-container shadow-sm">
                  <img src={slide.image} alt={slide.alt} draggable={false} className="w-full h-64 sm:h-72 object-cover pointer-events-none" />
                  {slide.pill && (
                    <div className="absolute bottom-gutter-md left-gutter-md inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-surface-container-lowest shadow-sm">
                      <MapPin size={15} className="text-primary" aria-hidden />
                      <span className="font-label text-label-md text-on-surface">{slide.pill}</span>
                    </div>
                  )}
                </div>
                <div className="flex flex-col gap-gutter-md">
                  <h1 ref={headingRef} tabIndex={-1} className="font-display text-display-lg-mobile text-on-surface text-balance focus:outline-none">
                    <span className="sr-only">
                      Étape {step + 1} sur {TOTAL}&nbsp;:{' '}
                    </span>
                    {slide.title}
                  </h1>
                  <p className="font-body text-body-lg text-on-surface-variant text-pretty">{slide.text}</p>
                </div>
              </>
            ) : (
              <div className="flex flex-col gap-gutter-lg">
                <div className="flex flex-col gap-gutter-sm">
                  <h1 ref={headingRef} tabIndex={-1} className="font-display text-display-lg-mobile text-on-surface focus:outline-none">
                    <span className="sr-only">
                      Étape {TOTAL} sur {TOTAL}&nbsp;:{' '}
                    </span>
                    Dernière chose
                  </h1>
                  <p className="font-body text-body-lg text-on-surface-variant">Les deux sont facultatifs, tu pourras les changer plus tard.</p>
                </div>

                <div className="flex flex-col gap-gutter-sm bg-surface-container-lowest rounded-xl p-gutter-lg border border-surface-container shadow-card">
                  {geo === 'ok' ? (
                    <p className="flex items-center gap-gutter-sm min-h-[48px] font-title text-title-md text-success">
                      <Check size={22} aria-hidden />
                      Position activée ✓
                    </p>
                  ) : (
                    <PrimaryButton
                      variant="outline"
                      icon={LocateFixed}
                      loading={locating}
                      disabled={locating}
                      onClick={askLocation}
                    >
                      Activer ma position
                    </PrimaryButton>
                  )}
                  <p className="font-body text-body-sm text-on-surface-variant" role="status">
                    {geo === 'denied'
                      ? "Pas de souci\u00A0: on te montre Lomé en attendant. Tu pourras l'activer depuis l'accueil."
                      : 'Pour te montrer ce qui se passe à moins de 5 km.'}
                  </p>
                </div>

                <label className="flex flex-col gap-gutter-sm">
                  <span className="font-label text-label-lg text-on-surface">Ton pseudo (facultatif)</span>
                  <input
                    type="text"
                    value={pseudo}
                    maxLength={30}
                    autoComplete="nickname"
                    onChange={(e) => setPseudo(e.target.value)}
                    placeholder="Ex. Kossi"
                    className="w-full min-h-[48px] px-gutter-lg rounded-full bg-surface-container-lowest text-on-surface placeholder:text-on-surface-variant border border-outline-variant focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary-container font-body text-body-md"
                  />
                </label>
              </div>
            )}
          </motion.section>
        </AnimatePresence>

        <footer className="flex flex-col gap-gutter-md">
          <div className="flex items-center justify-center" role="group" aria-label="Progression">
            {Array.from({ length: TOTAL }, (_, i) => (
              <button
                key={i}
                type="button"
                onClick={() => go(i)}
                aria-label={`Étape ${i + 1} sur ${TOTAL}`}
                aria-current={i === step ? 'step' : undefined}
                className="w-11 h-11 flex items-center justify-center"
              >
                <span className={cx('h-2 rounded-full transition-all duration-120 ease-state', i === step ? 'w-6 bg-primary' : 'w-2 bg-outline-variant')} />
              </button>
            ))}
          </div>
          {step < LAST ? (
            <PrimaryButton icon={ArrowRight} onClick={() => go(step + 1)}>
              Suivant
            </PrimaryButton>
          ) : (
            <>
              <PrimaryButton icon={Compass} onClick={() => finish('home')}>
                C'est parti
              </PrimaryButton>
              <PrimaryButton variant="soft" icon={Plus} onClick={() => finish('create')} className="min-h-[48px]">
                Partager un événement
              </PrimaryButton>
            </>
          )}
        </footer>
      </div>
    </motion.div>
  );
}
