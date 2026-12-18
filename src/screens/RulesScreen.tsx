import { ArrowLeft, Ban, EyeOff, Flag, HandHeart, House, Megaphone, ShieldCheck, ShieldAlert, Utensils, Wallet, type LucideIcon } from 'lucide-react';
import { IconButton, TopBar } from '../components/ui';
import { useDialog } from '../lib/useDialog';

const RULES: { icon: LucideIcon; title: string; text: string }[] = [
  {
    icon: HandHeart,
    title: 'Respecte tout le monde',
    text: "Pas d'insulte, de moquerie, de menace ni de propos haineux (origine, religion, ethnie, genre…). On parle aux autres comme on aimerait qu'on nous parle.",
  },
  {
    icon: Utensils,
    title: 'Partage de vrais repas',
    text: "Publie seulement des événements qui existent, avec la bonne date et le bon lieu. Si tu n'es pas sûr·e, dis-le (« probable », « à vérifier »).",
  },
  {
    icon: Wallet,
    title: "Jamais d'argent",
    text: "Mivadounuu, c'est gratuit. Ne demande jamais d'argent, de transfert Mobile Money, de code ou de « frais de réservation ». Si quelqu'un le fait, signale-le.",
  },
  { icon: ShieldCheck, title: 'Reste prudent·e', text: 'Retrouve les gens dans des lieux publics. Ne publie pas ton adresse privée ni ton numéro, ni ceux des autres.' },
  { icon: House, title: 'Respecte les hôtes', text: "Suis les consignes de la personne qui reçoit, n'emporte pas plus que ta part et ne viens pas si l'événement est réservé à des invités." },
  {
    icon: Megaphone,
    title: 'Pas de pub ni de spam',
    text: 'Pas de messages répétés, de liens douteux ni de publicité. Les organisateurs mettent leurs événements en avant avec les promotions prévues pour ça.',
  },
  { icon: Ban, title: 'Pas de contenu choquant', text: 'Rien de sexuel, de violent ou d’illégal, en texte comme en photo.' },
];

const STEPS: { icon: LucideIcon; text: string }[] = [
  { icon: Flag, text: 'Tu touches un message ou un événement, puis « Signaler », et tu choisis la raison. C’est anonyme.' },
  { icon: EyeOff, text: 'Après 3 signalements de personnes différentes, le message est caché en attendant la vérification.' },
  { icon: ShieldAlert, text: "L'équipe vérifie : elle supprime le contenu, suspend le compte 7 jours, puis l'exclut si ça recommence." },
];

/** The community rules: from the profile, the sign-up form, and any « Signaler » sheet. */
export default function RulesScreen({ onBack }: { onBack: () => void }) {
  const ref = useDialog<HTMLDivElement>(onBack);
  return (
    <div ref={ref} data-layer role="dialog" aria-modal="true" aria-labelledby="rules-title" className="absolute inset-0 z-[70] bg-surface flex flex-col outline-none">
      <TopBar left={<IconButton label="Retour" icon={ArrowLeft} onClick={onBack} />} title={<span id="rules-title">Règles de la communauté</span>} />
      <div className="flex-1 overflow-y-auto px-page-margin pt-gutter-md pb-section-gap flex flex-col gap-gutter-lg">
        <p className="font-body text-body-lg text-on-surface-variant">
          Mivadounuu marche parce qu'on se fait confiance. Ces règles protègent tout le monde : celles et ceux qui viennent manger comme celles et ceux qui reçoivent.
        </p>

        <ol className="flex flex-col gap-gutter-sm">
          {RULES.map(({ icon: Icon, title, text }, i) => (
            <li key={title} className="flex gap-gutter-md p-gutter-lg rounded-xl bg-surface-container-lowest border border-surface-container">
              <span aria-hidden className="w-10 h-10 shrink-0 rounded-full bg-primary-container text-on-primary-container flex items-center justify-center">
                <Icon size={20} />
              </span>
              <div className="flex flex-col gap-1 min-w-0">
                <h2 className="font-title text-title-md text-on-surface">
                  <span className="sr-only">Règle {i + 1} : </span>
                  {title}
                </h2>
                <p className="font-body text-body-md text-on-surface-variant">{text}</p>
              </div>
            </li>
          ))}
        </ol>

        <section aria-labelledby="rules-steps" className="flex flex-col gap-gutter-sm">
          <h2 id="rules-steps" className="font-headline text-headline-sm text-on-surface">
            Si quelque chose ne va pas
          </h2>
          <ol className="flex flex-col gap-gutter-sm">
            {STEPS.map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-start gap-gutter-md">
                <Icon size={20} className="text-primary shrink-0 mt-0.5" aria-hidden />
                <p className="font-body text-body-md text-on-surface">{text}</p>
              </li>
            ))}
          </ol>
        </section>

        <p className="font-body text-body-sm text-on-surface-variant">En cas de danger immédiat, appelle la police (117) ou les pompiers (118). Mivadounuu ne remplace pas les secours.</p>
      </div>
    </div>
  );
}
