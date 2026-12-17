import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

/* ---------- Validation ---------- */

/**
 * Normalises a phone number typed by hand. Eight digits are a Togolese number
 * (+228); "00" stands for "+"; otherwise "+" and 8 to 15 digits.
 */
export function normalizePhone(raw: string): string | null {
  const compact = String(raw ?? '').replace(/[\s.\-()]/g, '');
  if (/^\d{8}$/.test(compact)) return `+228${compact}`;
  const intl = compact.startsWith('00') ? `+${compact.slice(2)}` : compact;
  return /^\+\d{8,15}$/.test(intl) ? intl : null;
}

export interface SignupInput {
  phone: string;
  password: string;
  pseudo: string;
  realName: string | null;
  deviceId: string | null;
}

const DEVICE_ID_RE = /^u_[a-z0-9]{6,24}$/;

export function validateSignup(body: unknown): { ok: true; value: SignupInput } | { ok: false; error: string } {
  if (!body || typeof body !== 'object') return { ok: false, error: 'Requête invalide.' };
  const b = body as Record<string, unknown>;
  const phone = normalizePhone(typeof b.phone === 'string' ? b.phone : '');
  if (!phone) return { ok: false, error: 'Numéro de téléphone invalide.' };
  const password = typeof b.password === 'string' ? b.password : '';
  if (password.length < 8) return { ok: false, error: 'Le mot de passe doit faire au moins 8 caractères.' };
  if (password.length > 200) return { ok: false, error: 'Mot de passe trop long.' };
  const pseudo = typeof b.pseudo === 'string' ? b.pseudo.trim() : '';
  if (pseudo.length < 2 || pseudo.length > 30) return { ok: false, error: 'Ton pseudo doit faire entre 2 et 30 caractères.' };
  const rawName = typeof b.real_name === 'string' ? b.real_name.trim() : '';
  if (rawName.length > 60) return { ok: false, error: 'Le nom réel doit faire 60 caractères maximum.' };
  const deviceId = typeof b.device_id === 'string' && DEVICE_ID_RE.test(b.device_id) ? b.device_id : null;
  return { ok: true, value: { phone, password, pseudo, realName: rawName || null, deviceId } };
}

/* ---------- Passwords ---------- */

const KEY_LEN = 64;

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, KEY_LEN);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [scheme, saltHex, hashHex] = String(stored).split('$');
  if (scheme !== 'scrypt' || !saltHex || !hashHex || !/^[0-9a-f]+$/.test(saltHex + hashHex)) return false;
  const expected = Buffer.from(hashHex, 'hex');
  if (expected.length !== KEY_LEN) return false;
  const actual = scryptSync(password, Buffer.from(saltHex, 'hex'), KEY_LEN);
  return timingSafeEqual(actual, expected);
}
