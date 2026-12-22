/** Offers and « who can do what », shared by the offers page, the organizer space and the admin. Prices come from the server. */

export type OfferKey = 'boost' | 'boost_alert';

export interface Offer {
  label: string;
  amount: number;
  days: number;
  alert: boolean;
}

export interface Limits {
  member_upcoming: number;
  organizer_upcoming: number;
  free_posters: number;
}
export interface Price {
  label: string;
  amount: number;
  days: number;
  posters: number;
}

export interface CommunityStats {
  members: number;
  organizers: number;
  upcoming_events: number;
  offers: Record<OfferKey, Offer>;
  limits: Limits;
  purchases: Record<'pro' | 'poster' | 'poster_pack', Price>;
  poster_price: number;
}

export const OFFER_KEYS: OfferKey[] = ['boost', 'boost_alert'];

/** « 2 000 F », never cut between the number and the F. */
export const fcfa = (n: number) => `${n.toLocaleString('fr-FR')}\u00A0F`;

/** « 1 membre », « 12 membres ». */
export const plural = (n: number, word: string, many = `${word}s`) => `${n.toLocaleString('fr-FR')} ${n > 1 ? many : word}`;

/** Below this, « N membres » does not convince anyone: the sentence is left out. */
export const SHOW_MEMBERS_FROM = 50;

/** What each offer gives, in words people use. */
export function offerPerks(o: Offer): string[] {
  const perks = [`En haut de l'accueil pendant ${o.days} jours, avant tous les autres`, 'Carte verte « Épinglé » : on la voit tout de suite', 'Aussi dans les emplacements « À la une » de la liste'];
  if (o.alert) perks.push("Une alerte dans la cloche de tous les membres de ta ville, le jour où c'est activé");
  return perks;
}

export const OFFER_PITCH: Record<OfferKey, string> = {
  boost: 'Pour un événement qui arrive vite.',
  boost_alert: 'Pour remplir la salle : toute la ville est prévenue.',
};

/** « Qui fait quoi » : what a member, an organizer, a Pro organizer and the team can do. Numbers come from the server. */
export function rolesFor(s: Pick<CommunityStats, 'limits' | 'purchases' | 'offers'>): { id: 'member' | 'organizer' | 'pro' | 'team'; title: string; price: string; items: string[] }[] {
  const { limits, purchases, offers } = s;
  return [
    {
      id: 'member',
      title: 'Membre',
      price: 'Gratuit, pour toujours',
      items: [
        'Voir les repas gratuits près de toi, en liste ou sur la carte, dans tout le Togo',
        '« J’y vais » et ton agenda de sorties',
        `Repérer un repas gratuit que tu as vu : ${limits.member_upcoming} à venir à la fois`,
        'Discuter sous chaque événement et avec la communauté',
        'Recevoir les alertes de ta ville dans la cloche',
        'Vérifier ton identité pour le badge « Vérifié »',
        'Signaler un faux événement ou un message déplacé',
      ],
    },
    {
      id: 'organizer',
      title: 'Organisateur vérifié',
      price: 'Gratuit après validation',
      items: [
        'Badge « Organisateur vérifié » : tes événements sont officiels',
        `${limits.organizer_upcoming} événements à venir à la fois`,
        'Événements sur inscription (lien, date limite) : réservé aux organisateurs',
        'Tes chiffres par événement : vues, « J’y vais », commentaires',
        `Studio d’affiches : la première offerte, puis ${fcfa(purchases.poster.amount)} ou ${purchases.poster_pack.posters} pour ${fcfa(purchases.poster_pack.amount)}`,
        `Épingler : ${offers.boost.label} ${fcfa(offers.boost.amount)}, ${offers.boost_alert.label} ${fcfa(offers.boost_alert.amount)}`,
      ],
    },
    {
      id: 'pro',
      title: 'Organisateur Pro',
      price: `${fcfa(purchases.pro.amount)} par mois`,
      items: [
        'Tout ce que fait un organisateur vérifié',
        'Événements à venir illimités',
        'Affiches illimitées dans le studio',
        `1 « ${offers.boost_alert.label} » offert chaque mois`,
      ],
    },
    {
      id: 'team',
      title: 'L’équipe Mivadounuu',
      price: 'Ce que fait l’équipe pour toi',
      items: [
        'Valide les organisateurs et les identités, à la main',
        'Active les épinglages, Pro et affiches dès que le paiement est reçu',
        'Retire les faux événements et suspend ceux qui ne respectent pas les règles',
        'Envoie les annonces importantes à une ville ou à tout le Togo',
        'Ne te demande jamais d’argent en message privé',
      ],
    },
  ];
}

/** The admin console's own list (« Ce que tu peux faire ici »). */
export const ADMIN_POWERS = [
  'Valider ou refuser les organisateurs et les identités (pièce + selfie)',
  'Activer une promotion quand le paiement Flooz / Mixx est reçu (référence BOOST-…)',
  'Activer Organisateur Pro ou des affiches quand le paiement est reçu (référence ACHAT-…)',
  'Mettre un événement à la une gratuitement, ou l’en retirer',
  'Envoyer une annonce dans la cloche : une ville ou tout le Togo',
  'Modérer : ignorer un signalement, supprimer, suspendre 7 jours',
  'Suivre les chiffres : comptes, événements, revenus du mois',
];
