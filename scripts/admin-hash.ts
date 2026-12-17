/**
 * Prints the value to put in ADMIN_PASSWORD_HASH (Vercel settings or a local .env).
 * Usage: npm run admin:hash -- "ton mot de passe"
 * Only the hash is stored on the server; the password itself is never saved anywhere.
 */
import { hashPassword } from '../server/auth.ts';

const password = process.argv[2];
if (!password || password.length < 8) {
  console.error('Usage : npm run admin:hash -- "mot de passe (8 caractères minimum)"');
  process.exit(1);
}
console.log(await hashPassword(password));
