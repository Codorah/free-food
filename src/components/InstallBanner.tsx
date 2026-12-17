import { useEffect, useState } from 'react';
import { Download, Share, SquarePlus, Utensils, X } from 'lucide-react';
import { motion } from 'motion/react';
import { DISMISSED_KEY, installOffer, isIos, type InstallOffer } from '../lib/install';
import { PrimaryButton } from './ui';

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

// Chrome fires this once, possibly before React mounts: keep it from the start.
let deferred: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((fn) => fn());
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // we show our own banner instead of the browser's mini-bar
    deferred = e as InstallPromptEvent;
    notify();
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    localStorage.setItem(DISMISSED_KEY, String(Date.now()));
    notify();
  });
}

function currentOffer(): InstallOffer {
  const standalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
  const dismissed = Number(localStorage.getItem(DISMISSED_KEY));
  return installOffer({
    standalone,
    ios: isIos(navigator.userAgent, navigator.maxTouchPoints ?? 0),
    canPrompt: deferred != null,
    dismissedAt: dismissed > 0 ? dismissed : null,
    now: Date.now(),
  });
}

/** Offers to install the app on the home screen, shortly after it opens. */
export default function InstallBanner({ enabled }: { enabled: boolean }) {
  const [offer, setOffer] = useState<InstallOffer>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const update = () => setOffer(currentOffer());
    update();
    listeners.add(update);
    const t = window.setTimeout(() => setReady(true), 1500); // let the home screen appear first
    return () => {
      listeners.delete(update);
      window.clearTimeout(t);
    };
  }, []);

  const dismiss = () => {
    localStorage.setItem(DISMISSED_KEY, String(Date.now()));
    setOffer(null);
  };

  const install = async () => {
    const ev = deferred;
    if (!ev) return dismiss();
    deferred = null;
    await ev.prompt();
    const { outcome } = await ev.userChoice;
    if (outcome === 'dismissed') localStorage.setItem(DISMISSED_KEY, String(Date.now()));
    setOffer(null);
  };

  if (!enabled || !ready || !offer) return null;

  return (
    <motion.aside
      role="dialog"
      aria-labelledby="install-title"
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, ease: [0.2, 0, 0, 1] }}
      className="absolute inset-x-page-margin z-[45] bg-surface-container-lowest rounded-xl shadow-float border border-surface-container p-gutter-lg flex flex-col gap-gutter-md"
      style={{ bottom: 'calc(72px + env(safe-area-inset-bottom, 0px) + 12px)' }}
    >
      <div className="flex items-start gap-gutter-md">
        <div className="w-12 h-12 rounded-md bg-primary text-on-primary flex items-center justify-center shrink-0">
          <Utensils size={24} aria-hidden />
        </div>
        <div className="flex-1 min-w-0 flex flex-col gap-gutter-xs">
          <h2 id="install-title" className="font-title text-title-lg text-on-surface">
            Installe Mivadounuu
          </h2>
          {offer === 'prompt' ? (
            <p className="font-body text-body-md text-on-surface-variant text-pretty">Ouvre l'app en un geste depuis ton écran d'accueil, même avec peu de réseau.</p>
          ) : (
            <p className="font-body text-body-md text-on-surface-variant text-pretty">
              Touche <Share size={16} className="inline -mt-1 text-primary" aria-label="Partager" /> en bas de Safari, puis{' '}
              <span className="whitespace-nowrap font-label text-on-surface">
                <SquarePlus size={16} className="inline -mt-1" aria-hidden /> Sur l'écran d'accueil
              </span>
              .
            </p>
          )}
        </div>
        <button type="button" onClick={dismiss} aria-label="Fermer" className="w-11 h-11 -mr-gutter-sm -mt-gutter-sm rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container-low shrink-0">
          <X size={20} aria-hidden />
        </button>
      </div>
      {offer === 'prompt' ? (
        <div className="flex gap-gutter-sm">
          <PrimaryButton variant="outline" onClick={dismiss}>
            Plus tard
          </PrimaryButton>
          <PrimaryButton icon={Download} onClick={() => void install()}>
            Installer
          </PrimaryButton>
        </div>
      ) : (
        <PrimaryButton variant="soft" onClick={dismiss}>
          Compris
        </PrimaryButton>
      )}
    </motion.aside>
  );
}
