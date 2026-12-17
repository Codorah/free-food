import { useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, MapPin, UserPlus, Utensils } from 'lucide-react';
import { AnimatePresence, motion, type PanInfo } from 'motion/react';
import { PrimaryButton, cx } from '../components/ui';
import { useDialog } from '../lib/useDialog';

interface Slide {
  title: string;
  text: string;
  image: string;
  alt: string;
  pill?: string;
}

const SLIDES: Slide[] = [
  {
    title: 'Découvre',
    text: "La carte et les repas gratuits autour de toi, en un coup d'œil.",
    image: '/images/onboarding_hero.jpg',
    alt: 'Des amis partagent un repas : riz jollof, poisson grillé et alloco',
    pill: 'Lomé · Kpalimé · Kara',
  },
  {
    title: 'Participe',
    text: 'Vois qui y va et coordonne-toi avec les autres dans la discussion.',
    image: '/images/event_tech.jpg',
    alt: 'Des participants discutent autour d’un buffet lors d’un event tech',
  },
  {
    title: 'Partage',
    text: 'Un buffet, des plats en trop\u00A0? Crée un événement en quelques secondes.',
    image: '/images/event_wedding.jpg',
    alt: 'Un buffet de mariage avec des plats togolais',
  },
];

const LAST = SLIDES.length - 1;
const SWIPE = 60;
const FLICK = 500; // px/s: a quick flick counts even when shorter than SWIPE

function Logo({ size = 40 }: { size?: number }) {
  return (
    <div className="rounded-xl bg-primary flex items-center justify-center text-on-primary shadow-sm" style={{ width: size, height: size }}>
      <Utensils size={Math.round(size / 2)} aria-hidden />
    </div>
  );
}

/** Welcome screen, then 3 slides; ends on account creation. */
export default function Onboarding({ onSignup, onLogin }: { onSignup: () => void; onLogin: () => void }) {
  // -1 = welcome screen, 0..LAST = slides
  const [[step, dir], setStep] = useState<[number, number]>([-1, 1]);
  const moved = useRef(false);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const go = (to: number) => {
    const clamped = Math.max(-1, Math.min(LAST, to));
    if (clamped === step) return;
    moved.current = true;
    setStep([clamped, clamped > step ? 1 : -1]);
  };

  const onDragEnd = (_: unknown, info: PanInfo) => {
    if (info.offset.x < -SWIPE || info.velocity.x < -FLICK) go(Math.min(LAST, step + 1));
    else if (info.offset.x > SWIPE || info.velocity.x > FLICK) go(Math.max(0, step - 1));
  };

  const dialogRef = useDialog<HTMLDivElement>();

  return (
    <motion.div
      ref={dialogRef}
      data-layer
      role="dialog"
      aria-modal="true"
      aria-label="Bienvenue sur Mivadounuu"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.24 }}
      className="absolute inset-0 z-50 bg-surface overflow-y-auto overflow-x-hidden outline-none"
    >
      {step < 0 ? (
        <div className="min-h-full flex flex-col justify-between gap-gutter-xl px-page-margin py-gutter-xl">
          <div className="flex-1 flex flex-col items-center justify-center gap-gutter-lg text-center">
            <Logo size={80} />
            <div className="flex flex-col gap-gutter-sm">
              <h1 className="font-display text-display-lg-mobile text-on-surface">Mivadounuu</h1>
              <p className="font-body text-body-lg text-on-surface-variant text-balance">Découvre les événements où tu peux manger gratuitement</p>
            </div>
            <div className="relative w-full rounded-2xl overflow-hidden shadow-sm">
              <img src="/images/onboarding_hero.jpg" alt="" className="w-full h-44 object-cover" />
              <div className="absolute bottom-gutter-sm left-gutter-sm inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-surface-container-lowest shadow-sm">
                <MapPin size={14} className="text-primary" aria-hidden />
                <span className="font-label text-label-md text-on-surface">Lomé · Kpalimé · Kara</span>
              </div>
            </div>
          </div>
          <div className="flex flex-col gap-gutter-md">
            <PrimaryButton icon={ArrowRight} onClick={() => go(0)}>
              Commencer
            </PrimaryButton>
            <PrimaryButton variant="outline" onClick={onLogin}>
              J'ai déjà un compte
            </PrimaryButton>
          </div>
        </div>
      ) : (
        <div className="min-h-full flex flex-col gap-gutter-lg px-page-margin py-gutter-lg">
          <header className="flex items-center justify-between min-h-[44px]">
            <div className="flex items-center gap-gutter-sm">
              <button
                type="button"
                onClick={() => go(step - 1)}
                aria-label="Retour"
                className="w-11 h-11 -ml-gutter-sm rounded-full flex items-center justify-center text-on-surface hover:bg-surface-container-low"
              >
                <ArrowLeft size={22} aria-hidden />
              </button>
              <span className="font-headline text-headline-md text-on-surface">Mivadounuu</span>
            </div>
            <button
              type="button"
              onClick={onSignup}
              className="min-h-[44px] px-gutter-md rounded-full text-on-surface-variant hover:bg-surface-container-low font-label text-label-lg"
            >
              Passer
            </button>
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
              drag="x"
              dragConstraints={{ left: 0, right: 0 }}
              dragElastic={0.25}
              onDragEnd={onDragEnd}
              onAnimationComplete={(def) => def === 'center' && moved.current && headingRef.current?.focus()}
              className="flex-1 flex flex-col gap-gutter-lg touch-pan-y select-none"
            >
              <div className="relative rounded-2xl overflow-hidden bg-surface-container shadow-sm">
                <img src={SLIDES[step].image} alt={SLIDES[step].alt} draggable={false} className="w-full h-64 object-cover pointer-events-none" />
                {SLIDES[step].pill && (
                  <div className="absolute bottom-gutter-md left-gutter-md inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-surface-container-lowest shadow-sm">
                    <MapPin size={15} className="text-primary" aria-hidden />
                    <span className="font-label text-label-md text-on-surface">{SLIDES[step].pill}</span>
                  </div>
                )}
              </div>
              <div className="flex flex-col gap-gutter-md">
                <h1 ref={headingRef} tabIndex={-1} className="font-display text-display-lg-mobile text-on-surface focus:outline-none">
                  <span className="sr-only">
                    Étape {step + 1} sur {SLIDES.length}&nbsp;:{' '}
                  </span>
                  {SLIDES[step].title}
                </h1>
                <p className="font-body text-body-lg text-on-surface-variant text-pretty">{SLIDES[step].text}</p>
              </div>
            </motion.section>
          </AnimatePresence>

          <footer className="flex flex-col gap-gutter-md">
            <div className="flex items-center justify-center" role="group" aria-label="Progression">
              {SLIDES.map((_, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => go(i)}
                  aria-label={`Étape ${i + 1} sur ${SLIDES.length}`}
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
              <PrimaryButton icon={UserPlus} onClick={onSignup}>
                Créer un compte
              </PrimaryButton>
            )}
          </footer>
        </div>
      )}
    </motion.div>
  );
}
