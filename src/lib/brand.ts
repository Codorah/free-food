/**
 * The « plat commun » identity in one place: name, phrase, colours and the
 * full-screen photos of Bienvenue and the onboarding. To change a photo, change
 * its line here (file under public/, text for screen readers, point to keep in view).
 */

export const BRAND = {
  name: 'Mivadounuu',
  tagline: 'Un plat, plein de cuillères.',
  colors: { brique: '#a73300', creme: '#fdf5ee', soleil: '#ffc885', bananier: '#2e6b3a' },
} as const;

export interface Photo {
  src: string;
  alt: string;
  /** CSS object-position: the part of the photo that stays in view on any screen. */
  focus: string;
}

export interface Slide {
  title: string;
  text: string;
  photo: Photo;
  pill?: string;
}

export const WELCOME_PHOTO: Photo = {
  src: '/images/onboarding_hero.jpg',
  alt: 'Des amis servent du riz jollof dans le même grand plat',
  focus: '52% 50%',
};

export const SLIDES: Slide[] = [
  {
    title: 'Découvre',
    text: "La carte et les repas gratuits autour de toi, en un coup d'œil.",
    photo: { src: '/images/event_party.jpg', alt: 'Une grande tablée dans une rue de quartier illuminée', focus: '50% 50%' },
    pill: 'Lomé · Kara · Dapaong · tout le Togo',
  },
  {
    title: 'Participe',
    text: 'Vois qui y va et coordonne-toi avec les autres dans la discussion.',
    photo: { src: '/images/event_tech.jpg', alt: 'Des participants discutent autour d’un buffet lors d’un event tech', focus: '58% 45%' },
  },
  {
    title: 'Partage',
    text: 'Un buffet, des plats en trop\u00A0? Crée un événement en quelques secondes.',
    photo: { src: '/images/event_campus.jpg', alt: 'Des étudiants partagent un repas sous un arbre, sur le campus', focus: '56% 55%' },
  },
];
