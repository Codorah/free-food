import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ImagePlus, Trash2, X } from 'lucide-react';
import { motion } from 'motion/react';
import toast from 'react-hot-toast';
import { PALETTES, TEMPLATES, drawPoster, loadPosterFonts, paletteById, posterFile, templateById, type PosterInput } from '../lib/posterTemplates';
import { useDialog } from '../lib/useDialog';
import { IconButton, PrimaryButton, cx } from './ui';

const inputCls =
  'w-full min-h-[44px] px-gutter-md rounded-md bg-surface-container-lowest text-on-surface border border-outline-variant focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary-container font-body text-body-md';

const BADGES = ['Repas offert', 'Entrée libre', 'Gratuit sur inscription', 'Buffet offert', 'Boissons offertes'];

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image'));
    img.src = src;
  });
}

/**
 * « Créer l'affiche »: choose a template and colours, add a photo, adjust the words;
 * the poster is drawn live and handed back as a JPEG file.
 */
export default function PosterStudio({
  initial,
  photo: initialPhoto,
  onDone,
  onClose,
  watermark = false,
  footer,
  locked,
}: {
  initial: Omit<PosterInput, 'photo'>;
  /** A photo already chosen for the event (used as the poster's background). */
  photo?: File | string | null;
  /** May return a promise: if it fails, the studio stays open for another try. */
  onDone: (file: File) => void | Promise<unknown>;
  onClose: () => void;
  /** « APERÇU » across the preview (the exported poster is always clean). */
  watermark?: boolean;
  /** Shown above the button: price, credits left… */
  footer?: React.ReactNode;
  /** Replaces « Utiliser cette affiche » when the poster can't be saved yet (buy buttons…). */
  locked?: React.ReactNode;
}) {
  const dialogRef = useDialog<HTMLDivElement>(onClose);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [templateId, setTemplateId] = useState(TEMPLATES[0].id);
  const [paletteId, setPaletteId] = useState(PALETTES[0].id);
  const [title, setTitle] = useState(initial.title);
  const [when, setWhen] = useState(initial.when);
  const [place, setPlace] = useState(initial.place);
  const [badge, setBadge] = useState(initial.badge);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [fontsReady, setFontsReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const thumbs = useRef<Record<string, HTMLCanvasElement | null>>({});

  useEffect(() => {
    void loadPosterFonts().then(() => setFontsReady(true));
  }, []);

  // The event's photo, if there is one, starts as the background.
  useEffect(() => {
    if (!initialPhoto) return;
    const url = typeof initialPhoto === 'string' ? initialPhoto : URL.createObjectURL(initialPhoto);
    loadImage(url)
      .then(setImg)
      .catch(() => undefined);
    return () => {
      if (typeof initialPhoto !== 'string') URL.revokeObjectURL(url);
    };
  }, [initialPhoto]);

  const input: PosterInput = useMemo(() => ({ title: title.trim() || 'Ton événement', when, place, tag: initial.tag, badge, date: initial.date, photo: img }), [title, when, place, initial.tag, initial.date, badge, img]);
  const template = templateById(templateId);
  const palette = paletteById(paletteId);

  useEffect(() => {
    if (!fontsReady || !canvasRef.current) return;
    drawPoster(canvasRef.current, template, palette, input, 1, watermark);
    for (const t of TEMPLATES) {
      const c = thumbs.current[t.id];
      if (c) drawPoster(c, t, palette, input, 0.18);
    }
  }, [fontsReady, template, palette, input, watermark]);

  const pickPhoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    if (!f.type.startsWith('image/')) return toast.error('Choisis une image (JPG ou PNG).');
    const url = URL.createObjectURL(f);
    loadImage(url)
      .then((i) => setImg(i))
      .catch(() => toast.error("Cette photo n'a pas pu être ouverte."))
      .finally(() => URL.revokeObjectURL(url));
  };

  const finish = async () => {
    if (!canvasRef.current) return;
    setBusy(true);
    let file: File;
    try {
      drawPoster(canvasRef.current, template, palette, input);
      file = await posterFile(canvasRef.current);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "L'affiche n'a pas pu être créée.");
      return setBusy(false);
    }
    // Saving failed (network…): the caller says why; the button works again for a retry.
    await Promise.resolve(onDone(file)).catch(() => setBusy(false));
  };

  return (
    <motion.div
      ref={dialogRef}
      data-layer
      role="dialog"
      aria-modal="true"
      aria-labelledby="studio-title"
      initial={{ y: '100%' }}
      animate={{ y: 0 }}
      exit={{ y: '100%' }}
      transition={{ duration: 0.24, ease: [0.2, 0, 0, 1] }}
      className="absolute inset-0 z-[80] bg-surface flex flex-col outline-none"
    >
      <header className="px-page-margin py-gutter-md border-b border-surface-container flex items-center gap-gutter-md">
        <IconButton label="Fermer le studio" icon={X} onClick={onClose} />
        <h1 id="studio-title" className="font-headline text-headline-sm text-on-surface">
          Créer l'affiche
        </h1>
      </header>

      <div className="flex-1 overflow-y-auto px-page-margin py-gutter-lg flex flex-col gap-gutter-lg">
        <canvas ref={canvasRef} role="img" aria-label={`Aperçu de l'affiche « ${input.title} »`} className="w-full aspect-[16/9] rounded-xl shadow-card bg-surface-container" />

        <section aria-labelledby="tpl-title" className="flex flex-col gap-gutter-sm">
          <h2 id="tpl-title" className="font-label text-label-lg text-on-surface">
            Modèle
          </h2>
          <div role="radiogroup" aria-labelledby="tpl-title" className="flex gap-gutter-sm overflow-x-auto no-scrollbar -mx-page-margin px-page-margin pb-gutter-xs">
            {TEMPLATES.map((t) => (
              <button
                key={t.id}
                type="button"
                role="radio"
                aria-checked={templateId === t.id}
                onClick={() => setTemplateId(t.id)}
                className={cx('shrink-0 w-[132px] flex flex-col gap-1 p-1 rounded-lg border-2 text-left', templateId === t.id ? 'border-primary' : 'border-transparent')}
              >
                <canvas
                  ref={(el) => {
                    thumbs.current[t.id] = el;
                  }}
                  aria-hidden
                  className="w-full aspect-[16/9] rounded-md bg-surface-container"
                />
                <span className="px-1 font-label text-label-md text-on-surface">{t.name}</span>
              </button>
            ))}
          </div>
        </section>

        <section aria-labelledby="pal-title" className="flex flex-col gap-gutter-sm">
          <h2 id="pal-title" className="font-label text-label-lg text-on-surface">
            Couleurs
          </h2>
          <div role="radiogroup" aria-labelledby="pal-title" className="flex flex-wrap gap-gutter-sm">
            {PALETTES.map((p) => (
              <button
                key={p.id}
                type="button"
                role="radio"
                aria-checked={paletteId === p.id}
                aria-label={p.name}
                title={p.name}
                onClick={() => setPaletteId(p.id)}
                className={cx('w-12 h-12 rounded-full flex items-center justify-center border-4', paletteId === p.id ? 'border-on-surface' : 'border-surface-container-lowest shadow-sm')}
                style={{ background: `linear-gradient(135deg, ${p.main} 0 55%, ${p.soft} 55% 100%)` }}
              >
                {paletteId === p.id && <Check size={18} className="text-white drop-shadow" aria-hidden />}
              </button>
            ))}
          </div>
        </section>

        <section className="flex flex-col gap-gutter-sm">
          <h2 className="font-label text-label-lg text-on-surface">Photo</h2>
          <div className="flex gap-gutter-sm">
            <PrimaryButton variant="outline" icon={ImagePlus} onClick={() => fileRef.current?.click()} className="min-h-[44px]">
              {img ? 'Changer la photo' : 'Ajouter une photo'}
            </PrimaryButton>
            {img && <IconButton label="Retirer la photo" icon={Trash2} onClick={() => setImg(null)} />}
          </div>
          {template.wantsPhoto && !img && <p className="font-body text-body-sm text-on-surface-variant">Ce modèle est plus beau avec une photo (le lieu, les plats, l'équipe).</p>}
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={pickPhoto} />
        </section>

        <section className="flex flex-col gap-gutter-md">
          <h2 className="font-label text-label-lg text-on-surface">Textes</h2>
          <label className="flex flex-col gap-gutter-xs font-label text-label-md text-on-surface">
            Titre
            <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} className={inputCls} />
          </label>
          <label className="flex flex-col gap-gutter-xs font-label text-label-md text-on-surface">
            Quand
            <input value={when} onChange={(e) => setWhen(e.target.value)} maxLength={50} className={inputCls} />
          </label>
          <label className="flex flex-col gap-gutter-xs font-label text-label-md text-on-surface">
            Où
            <input value={place} onChange={(e) => setPlace(e.target.value)} maxLength={70} className={inputCls} />
          </label>
          <label className="flex flex-col gap-gutter-xs font-label text-label-md text-on-surface">
            Étiquette
            <select value={badge} onChange={(e) => setBadge(e.target.value)} className={inputCls}>
              {[...new Set([badge, ...BADGES])].map((b) => (
                <option key={b}>{b}</option>
              ))}
            </select>
          </label>
        </section>
      </div>

      <footer className="px-page-margin py-gutter-md border-t border-surface-container bg-surface flex flex-col gap-gutter-sm">
        {footer}
        {locked ?? (
          <PrimaryButton icon={Check} loading={busy} disabled={busy || !fontsReady} onClick={() => void finish()}>
            Utiliser cette affiche
          </PrimaryButton>
        )}
      </footer>
    </motion.div>
  );
}
