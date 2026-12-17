// Adds the demo events to the Postgres database (SUPABASE_DATABASE_URL or DATABASE_URL), if it has none.
// Usage: npm run db:seed
import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pgDb } from '../server/db.js';
import { seedIfEmpty } from '../server/seed.js';

const url = process.env.SUPABASE_DATABASE_URL || process.env.DATABASE_URL;
if (!url) {
  console.error('SUPABASE_DATABASE_URL manquant (voir .env.example).');
  process.exit(1);
}
const db = pgDb(url);
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const n = await seedIfEmpty(db, root);
console.log(n ? `${n} événements de démonstration ajoutés.` : 'La base contient déjà des événements : rien ajouté.');
await db.close();
