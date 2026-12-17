/** A country in the phone picker. `digits`: national number lengths; `trunk0`: a leading 0 dialed at home that drops abroad. */
export interface Country {
  iso: string;
  name: string;
  dial: string;
  flag: string;
  digits: number[];
  trunk0?: boolean;
}

const flagOf = (iso: string) => String.fromCodePoint(...[...iso].map((ch) => 0x1f1e6 + ch.charCodeAt(0) - 65));
const C = (iso: string, name: string, dial: string, digits: number[], trunk0 = false): Country => ({ iso, name, dial, flag: flagOf(iso), digits, trunk0 });

/** Togo first (the app is for Lomé), then neighbours and the diaspora. */
export const COUNTRIES: Country[] = [
  C('TG', 'Togo', '228', [8]),
  C('BJ', 'Bénin', '229', [10, 8]),
  C('GH', 'Ghana', '233', [9], true),
  C('BF', 'Burkina Faso', '226', [8]),
  C('CI', "Côte d'Ivoire", '225', [10]),
  C('NE', 'Niger', '227', [8]),
  C('NG', 'Nigeria', '234', [10], true),
  C('SN', 'Sénégal', '221', [9]),
  C('ML', 'Mali', '223', [8]),
  C('CM', 'Cameroun', '237', [9]),
  C('GA', 'Gabon', '241', [8, 7]),
  C('CD', 'RD Congo', '243', [9], true),
  C('FR', 'France', '33', [9], true),
  C('BE', 'Belgique', '32', [8, 9], true),
  C('CH', 'Suisse', '41', [9], true),
  C('DE', 'Allemagne', '49', [10, 11], true),
  C('GB', 'Royaume-Uni', '44', [10], true),
  C('US', 'États-Unis / Canada', '1', [10]),
];

export const DEFAULT_COUNTRY = COUNTRIES[0];

/** « 90 12 34 56 » + Togo → « +22890123456 ». A number already written with +code / 00code is kept. Wrong length → null. */
export function toE164(country: Country, raw: string): string | null {
  const compact = raw.replace(/[\s.\-()]/g, '');
  if (/^(\+|00)\d+$/.test(compact)) {
    const intl = `+${compact.replace(/^(\+|00)/, '')}`;
    return /^\+\d{8,15}$/.test(intl) ? intl : null;
  }
  if (!/^\d+$/.test(compact)) return null;
  const national = country.trunk0 && compact.startsWith('0') ? compact.slice(1) : compact;
  return country.digits.includes(national.length) ? `+${country.dial}${national}` : null;
}

/** The country of a full number (longest matching dial code). */
export function countryOf(e164: string): Country | undefined {
  return [...COUNTRIES].sort((a, b) => b.dial.length - a.dial.length).find((c) => e164.startsWith(`+${c.dial}`));
}
