import { Compass, MapPin, PartyPopper, Utensils } from 'lucide-react';
import { motion } from 'motion/react';
import { PrimaryButton } from '../components/ui';

export default function Onboarding({ onFind, onShare, onSkip }: { onFind: () => void; onShare: () => void; onSkip: () => void }) {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.24 }}
      className="absolute inset-0 z-50 bg-surface overflow-y-auto"
    >
      <div className="min-h-full flex flex-col justify-between gap-gutter-xl px-page-margin py-gutter-xl">
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-gutter-sm">
            <div className="w-10 h-10 rounded-md bg-primary flex items-center justify-center text-on-primary shadow-sm">
              <Utensils size={20} aria-hidden />
            </div>
            <span className="font-headline text-headline-md text-on-surface">Mivadounuu</span>
          </div>
          <button type="button" onClick={onSkip} className="min-h-[44px] px-gutter-md rounded-full text-on-surface-variant hover:bg-surface-container-low font-label text-label-lg">
            Passer
          </button>
        </header>

        <main className="flex flex-col gap-gutter-xl">
          <div className="relative rounded-2xl overflow-hidden bg-surface-container shadow-sm">
            <img
              src="/images/onboarding_hero.jpg"
              alt="Des amis partagent un repas : riz jollof, poisson grillé et alloco"
              className="w-full h-72 object-cover"
            />
            <div className="absolute bottom-gutter-md left-gutter-md inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-surface-container-lowest shadow-sm">
              <MapPin size={15} className="text-primary" aria-hidden />
              <span className="font-label text-label-md text-on-surface">Lomé · Kpalimé · Kara</span>
            </div>
          </div>

          <div className="flex flex-col gap-gutter-md">
            <span className="inline-flex items-center gap-gutter-xs self-start px-gutter-md py-gutter-xs rounded-full bg-secondary-container text-on-secondary-container font-label text-label-md">
              <PartyPopper size={15} aria-hidden />
              On mange ensemble, gratuitement
            </span>
            <h1 className="font-display text-display-lg-mobile text-on-surface text-balance">
              Mivadounuu : de quoi manger, et du monde, juste à côté.
            </h1>
            <p className="font-body text-body-lg text-on-surface-variant text-pretty">
              Repère les mariages, events tech, fêtes et repas de quartier où la nourriture est offerte. Préviens les autres et
              vas-y à plusieurs.
            </p>
          </div>
        </main>

        <footer className="flex flex-col gap-gutter-md">
          <PrimaryButton icon={Compass} onClick={onFind}>
            Trouver à manger près de moi
          </PrimaryButton>
          <PrimaryButton variant="soft" onClick={onShare} className="min-h-[48px]">
            Partager un événement
          </PrimaryButton>
        </footer>
      </div>
    </motion.div>
  );
}
