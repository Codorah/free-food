import { useEffect, useRef, useState } from 'react';
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import { format } from 'date-fns';
import { ImagePlus, LocateFixed, Send, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { TILE_ATTRIBUTION, TILE_URL, pickPin } from '../components/mapPins';
import { Chip, PrimaryButton, cx } from '../components/ui';
import { useCreateEvent } from '../lib/api';
import { CATEGORIES, CERTAINTY, type CategoryId, type Certainty, type Coords } from '../lib/events';
import { useLocation } from '../lib/location';

const inputCls =
  'w-full min-h-[48px] px-gutter-lg py-gutter-md rounded-md bg-surface-container-lowest text-on-surface placeholder:text-on-surface-variant border border-outline-variant focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary-container font-body text-body-md';

function PinPicker({ value, onChange }: { value: Coords; onChange: (c: Coords) => void }) {
  const map = useMap();
  useMapEvents({ click: (e) => onChange({ lat: e.latlng.lat, lng: e.latlng.lng }) });
  useEffect(() => {
    map.panTo([value.lat, value.lng]);
  }, [map, value]);
  return <Marker position={[value.lat, value.lng]} icon={pickPin} draggable eventHandlers={{ dragend: (e) => onChange(e.target.getLatLng()) }} />;
}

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

export default function CreateEvent({ onCreated }: { onCreated: (id: number) => void }) {
  const loc = useLocation();
  const create = useCreateEvent();
  const fileRef = useRef<HTMLInputElement>(null);

  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [type, setType] = useState<CategoryId>('mariage');
  const [name, setName] = useState('');
  const [date, setDate] = useState(() => format(new Date(), 'yyyy-MM-dd'));
  const [time, setTime] = useState(nextHour);
  const [coords, setCoords] = useState<Coords>(loc.coords);
  const [address, setAddress] = useState('');
  const [description, setDescription] = useState('');
  const [certainty, setCertainty] = useState<Certainty>('confirmed');
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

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

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const next: Record<string, string> = {};
    if (name.trim().length < 3) next.name = 'Donne un titre à ton événement.';
    if (!address.trim()) next.address = 'Indique le lieu ou un repère connu.';
    if (!date) next.date = 'Choisis une date.';
    else if (date < format(new Date(), 'yyyy-MM-dd')) next.date = 'La date est déjà passée.';
    if (!time) next.time = 'Choisis une heure.';
    setErrors(next);
    if (Object.keys(next).length) return toast.error('Il manque quelques infos.');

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
        photo,
      },
      {
        onSuccess: ({ id }) => {
          toast.success('Événement publié ! Merci pour la communauté 🙌');
          onCreated(Number(id));
        },
        onError: () => toast.error("La publication a échoué. Vérifie ta connexion et réessaie."),
      },
    );
  };

  return (
    <div className="min-h-full flex flex-col">
      <header className="sticky top-0 z-30 bg-surface/95 backdrop-blur px-page-margin py-gutter-lg border-b border-surface-container flex items-center justify-between gap-gutter-sm">
        <h1 className="font-headline text-headline-lg-mobile text-on-surface">Partager un repas</h1>
        <span className="px-gutter-md py-gutter-xs rounded-full bg-secondary-container text-on-secondary-container font-label text-label-md whitespace-nowrap">Hôte du quartier</span>
      </header>

      <form onSubmit={submit} noValidate className="px-page-margin pt-gutter-lg pb-gutter-xl flex flex-col gap-gutter-lg">
        <Field label="Photo de l'événement">
          {preview ? (
            <div className="relative h-44 rounded-xl overflow-hidden">
              <img src={preview} alt="Aperçu de la photo" className="w-full h-full object-cover" />
              <button
                type="button"
                onClick={() => {
                  setPhoto(null);
                  setPreview(null);
                }}
                aria-label="Retirer la photo"
                className="absolute top-gutter-sm right-gutter-sm w-10 h-10 rounded-full bg-surface-container-lowest/90 text-on-surface flex items-center justify-center shadow-sm"
              >
                <X size={18} aria-hidden />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="w-full h-40 rounded-xl bg-surface-container-lowest border-2 border-dashed border-outline-variant hover:border-primary flex flex-col items-center justify-center gap-gutter-sm p-gutter-lg transition-colors duration-120"
            >
              <span className="w-12 h-12 rounded-full bg-secondary-container text-on-secondary-container flex items-center justify-center">
                <ImagePlus size={22} aria-hidden />
              </span>
              <span className="font-title text-title-md text-on-surface">Ajoute une photo du repas ou du lieu</span>
              <span className="font-body text-body-sm text-on-surface-variant">Facultatif · aide les autres à se décider</span>
            </button>
          )}
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={pickPhoto} />
        </Field>

        <Field label="Type d'événement">
          <div className="flex flex-wrap gap-gutter-sm" role="radiogroup" aria-label="Type d'événement">
            {CATEGORIES.map((c) => (
              <Chip key={c.id} role="radio" aria-checked={type === c.id} active={type === c.id} onClick={() => setType(c.id)}>
                {c.label}
              </Chip>
            ))}
          </div>
        </Field>

        <Field label="Titre" error={errors.name}>
          <input type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="Ex. Mariage de Koffi & Afi, buffet ouvert" className={cx(inputCls, errors.name && 'border-error')} />
        </Field>

        <div className="grid grid-cols-2 gap-gutter-md">
          <Field label="Date" error={errors.date}>
            <input type="date" value={date} min={format(new Date(), 'yyyy-MM-dd')} onChange={(e) => setDate(e.target.value)} className={cx(inputCls, 'px-gutter-md', errors.date && 'border-error')} />
          </Field>
          <Field label="Heure" error={errors.time}>
            <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className={cx(inputCls, 'px-gutter-md', errors.time && 'border-error')} />
          </Field>
        </div>

        <Field
          label="Lieu sur la carte"
          error={errors.address}
          hint={
            <button type="button" onClick={useMyPosition} className="inline-flex items-center gap-gutter-xs font-label text-label-md text-primary min-h-[32px]">
              <LocateFixed size={15} aria-hidden />
              Ma position
            </button>
          }
        >
          <div className="relative h-44 rounded-xl overflow-hidden border border-outline-variant">
            <MapContainer center={[coords.lat, coords.lng]} zoom={14} zoomControl={false} style={{ width: '100%', height: '100%' }}>
              <TileLayer url={TILE_URL} attribution={TILE_ATTRIBUTION} />
              <PinPicker value={coords} onChange={setCoords} />
            </MapContainer>
            <span className="pointer-events-none absolute top-gutter-sm left-1/2 -translate-x-1/2 z-[500] px-gutter-md py-gutter-xs rounded-full bg-surface-container-lowest/95 shadow-sm font-label text-label-sm text-on-surface whitespace-nowrap">
              Touche la carte pour placer l'épingle
            </span>
          </div>
          <input type="text" value={address} onChange={(e) => setAddress(e.target.value)} maxLength={120} placeholder="Ex. Tokoin Habitat, près du boulevard du 13 Janvier" aria-label="Adresse ou repère" className={cx(inputCls, errors.address && 'border-error')} />
        </Field>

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

        <PrimaryButton type="submit" icon={Send} loading={create.isPending} disabled={create.isPending}>
          Publier l'événement
        </PrimaryButton>
      </form>
    </div>
  );
}
