import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, MapPin, UserPlus } from 'lucide-react';
import { AnimatePresence, motion, type PanInfo } from 'motion/react';
import BrandMark from '../components/BrandMark';
import { PrimaryButton, cx } from '../components/ui';
import { BRAND, SLIDES, WELCOME_PHOTO, type Photo } from '../lib/brand';
import { useDialog } from '../lib/useDialog';

const LAST = SLIDES.length - 1;
const SWIPE = 60;
const FLICK = 500; // px/s: a quick flick counts even when shorter than SWIPE

/** A photo that covers the whole screen whatever its shape, keeping its focus point in view. */
function FullPhoto({ photo, decorative }: { photo: Photo; decorative?: boolean }) {
  return (
    <img
      src={photo.src}
      alt={decorative ? '' : photo.alt}
      draggable={false}
      className="absolute inset-0 w-full h-full object-cover pointer-events-none select-none"
      style={{ objectPosition: photo.focus }}
    />
  );
}

/** Welcome screen, then 3 slides; ends on account creation. */
export default function Onboarding({ onSignup, onLogin }: { onSignup: () => void; onLogin: () => void }) {
  // -1 = welcome screen, 0..LAST = slides
  const [[step, dir], setStep] = useState<[number, number]>([-1, 1]);
  const moved = useRef(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const dialogRef = useDialog<HTMLDivElement>();

  // Load the slide photos while the welcome screen is read, so each one is ready when shown.
  useEffect(() => {
    SLIDES.forEach((s) => {
      new Image().src = s.photo.src;
    });
  }, []);

  const go = (to: number) => {
    const clamped = Math.max(-1, Math.min(LAST, to));
    if (clamped === step) return;
    moved.current = true;
    setStep([clamped, clamped > step ? 1 : -1]);
  };

  const onPanEnd = (_: unknown, info: PanInfo) => {
    if (Math.abs(info.offset.x) < Math.abs(info.offset.y)) return; // vertical scroll, not a swipe
    if (info.offset.x < -SWIPE || info.velocity.x < -FLICK) go(Math.min(LAST, step + 1));
    else if (info.offset.x > SWIPE || info.velocity.x > FLICK) go(Math.max(0, step - 1));
  };

  const slide = step >= 0 ? SLIDES[step] : null;

  return (
    <motion.div
      ref={dialogRef}
      data-layer
      role="dialog"
      aria-modal="true"
      aria-label={`Bienvenue sur ${BRAND.name}`}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.24 }}
      className="absolute inset-0 z-50 bg-[#2a1a12] overflow-y-auto overflow-x-hidden outline-none"
    >
      {!slide ? (
        <div className="relative min-h-full flex flex-col justify-end">
          <FullPhoto photo={WELCOME_PHOTO} />
          <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/45 to-black/10" aria-hidden />
          <div
            className="relative flex flex-col gap-gutter-xl px-page-margin pt-32"
            style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 24px)' }}
          >
            <div className="flex flex-col gap-gutter-md text-white">
              <div className="flex items-center gap-gutter-md">
                <BrandMark size={52} />
                <h1 className="font-display text-display-lg-mobile">{BRAND.name}</h1>
              </div>
              <p className="font-display text-headline-md text-[#ffc885]">{BRAND.tagline}</p>
              <p className="font-body text-body-lg text-white/90 text-pretty">Les repas gratuits et partagés autour de toi, partout au Togo.</p>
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
        </div>
      ) : (
        <motion.div onPanEnd={onPanEnd} className="relative min-h-full flex flex-col touch-pan-y">
          <AnimatePresence initial={false}>
            <motion.div
              key={step}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.3 }}
              className="absolute inset-0"
            >
              <FullPhoto photo={slide.photo} />
            </motion.div>
          </AnimatePresence>
          <div className="absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-black/45 to-transparent" aria-hidden />

          <header
            className="relative flex items-center justify-between px-page-margin"
            style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 12px)' }}
          >
            <button
              type="button"
              onClick={() => go(step - 1)}
              aria-label="Retour"
              className="w-11 h-11 rounded-full flex items-center justify-center text-white bg-black/35 backdrop-blur-sm hover:bg-black/50"
            >
              <ArrowLeft size={22} aria-hidden />
            </button>
            <button
              type="button"
              onClick={onSignup}
              className="min-h-[44px] px-gutter-lg rounded-full text-white bg-black/35 backdrop-blur-sm hover:bg-black/50 font-label text-label-lg"
            >
              Passer
            </button>
          </header>

          <div className="relative flex-1 min-h-40" aria-hidden />

          <section
            className="relative bg-surface rounded-t-[28px] shadow-float px-page-margin pt-gutter-xl flex flex-col gap-gutter-lg"
            style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 20px)' }}
          >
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
                transition={{ duration: 0.22, ease: [0.2, 0, 0, 1] }}
                onAnimationComplete={(def) => def === 'center' && moved.current && headingRef.current?.focus()}
                className="flex flex-col gap-gutter-sm"
              >
                {slide.pill && (
                  <span className="self-start inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-secondary-container text-on-secondary-container font-label text-label-md">
                    <MapPin size={14} aria-hidden />
                    {slide.pill}
                  </span>
                )}
                <h1 ref={headingRef} tabIndex={-1} className="font-display text-display-lg-mobile text-on-surface focus:outline-none">
                  <span className="sr-only">
                    Étape {step + 1} sur {SLIDES.length}&nbsp;:{' '}
                  </span>
                  {slide.title}
                </h1>
                <p className="font-body text-body-lg text-on-surface-variant text-pretty">{slide.text}</p>
              </motion.div>
            </AnimatePresence>

            <div className="flex flex-col gap-gutter-sm">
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
            </div>
          </section>
        </motion.div>
      )}
    </motion.div>
  );
}
