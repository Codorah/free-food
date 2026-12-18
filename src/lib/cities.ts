import type { EventSummary } from './events';
import { distanceKm, formatKm, type Coords } from './geo';

/** The big towns of Togo, south to north. The app works everywhere; these are the reference points. */
export interface City extends Coords {
  id: string;
  name: string;
}

export const CITIES: City[] = [
  { id: 'lome', name: 'Lomé', lat: 6.1375, lng: 1.2123 },
  { id: 'tsevie', name: 'Tsévié', lat: 6.4261, lng: 1.2133 },
  { id: 'aneho', name: 'Aného', lat: 6.228, lng: 1.592 },
  { id: 'kpalime', name: 'Kpalimé', lat: 6.9, lng: 0.6333 },
  { id: 'atakpame', name: 'Atakpamé', lat: 7.5333, lng: 1.1333 },
  { id: 'notse', name: 'Notsé', lat: 6.95, lng: 1.1667 },
  { id: 'sokode', name: 'Sokodé', lat: 8.9833, lng: 1.1333 },
  { id: 'tchamba', name: 'Tchamba', lat: 9.0333, lng: 1.4167 },
  { id: 'bassar', name: 'Bassar', lat: 9.25, lng: 0.7833 },
  { id: 'kara', name: 'Kara', lat: 9.5511, lng: 1.1861 },
  { id: 'niamtougou', name: 'Niamtougou', lat: 9.7667, lng: 1.1 },
  { id: 'mango', name: 'Mango', lat: 10.3667, lng: 0.4667 },
  { id: 'dapaong', name: 'Dapaong', lat: 10.8667, lng: 0.2 },
];

export const DEFAULT_CITY = CITIES[0];
/** Within this distance of a town's centre, you are « in » it. */
const TOWN_KM = 15;

export const cityById = (id: string | null | undefined): City | undefined => CITIES.find((c) => c.id === id);

/** The nearest big town. */
export function cityOf(c: Coords): City {
  let best = CITIES[0];
  let bestD = Infinity;
  for (const city of CITIES) {
    const d = distanceKm(c, city);
    if (d < bestD) {
      bestD = d;
      best = city;
    }
  }
  return best;
}

/** Well-known Lomé neighbourhoods, for a more precise label there. */
const QUARTIERS: (Coords & { name: string })[] = [
  { name: 'Tokoin', lat: 6.15, lng: 1.215 },
  { name: 'Bè', lat: 6.14, lng: 1.235 },
  { name: 'Kodjoviakopé', lat: 6.127, lng: 1.2 },
  { name: 'Nyékonakpoè', lat: 6.131, lng: 1.21 },
  { name: 'Lomé centre', lat: 6.131, lng: 1.222 },
  { name: 'Hédzranawoé', lat: 6.17, lng: 1.24 },
  { name: 'Campus UL', lat: 6.175, lng: 1.213 },
  { name: 'Adidogomé', lat: 6.165, lng: 1.16 },
  { name: 'Agoè', lat: 6.215, lng: 1.205 },
  { name: 'Kégué', lat: 6.183, lng: 1.25 },
  { name: 'Adakpamé', lat: 6.19, lng: 1.27 },
  { name: 'Baguida', lat: 6.157, lng: 1.327 },
];

/** « Tokoin, Lomé », « Kara », or « Près de Sokodé » when between towns. */
export function placeName(c: Coords): string {
  const q = QUARTIERS.reduce((a, b) => (distanceKm(c, a) <= distanceKm(c, b) ? a : b));
  if (distanceKm(c, q) < 6) return `${q.name}, Lomé`;
  const city = cityOf(c);
  return distanceKm(c, city) <= TOWN_KM ? city.name : `Près de ${city.name}`;
}

/** Distance to an event, with the town's name when it is not where I am: « Kara · 380 km ». */
export function whereLabel(e: Pick<EventSummary, 'latitude' | 'longitude'>, from: Coords): string | null {
  if (e.latitude == null || e.longitude == null) return null;
  const at = { lat: e.latitude, lng: e.longitude };
  const km = formatKm(distanceKm(from, at));
  const town = cityOf(at);
  return town.id === cityOf(from).id ? km : `${town.name} · ${km}`;
}
