// New password for the app's Postgres role "mivadounuu_app".
// The password is written to .env (never printed); only its SCRAM-SHA-256 verifier
// is printed, inside the SQL to run on Supabase. Postgres stores that verifier
// as is, so the clear password never reaches the database or the logs.
// Usage: npm run db:password  → run the printed SQL in Supabase, then update DATABASE_URL.
import { createHash, createHmac, pbkdf2Sync, randomBytes } from 'node:crypto';
import fs from 'node:fs';

const password = randomBytes(32).toString('base64url');
const salt = randomBytes(16);
const iterations = 4096;
const salted = pbkdf2Sync(password, salt, iterations, 32, 'sha256');
const clientKey = createHmac('sha256', salted).update('Client Key').digest();
const storedKey = createHash('sha256').update(clientKey).digest();
const serverKey = createHmac('sha256', salted).update('Server Key').digest();
const verifier = `SCRAM-SHA-256$${iterations}:${salt.toString('base64')}$${storedKey.toString('base64')}:${serverKey.toString('base64')}`;

const env = fs.existsSync('.env') ? fs.readFileSync('.env', 'utf8') : '';
const line = `MIVADOUNUU_DB_PASSWORD=${password}`;
fs.writeFileSync('.env', /^MIVADOUNUU_DB_PASSWORD=.*$/m.test(env) ? env.replace(/^MIVADOUNUU_DB_PASSWORD=.*$/m, line) : `${env}${env && !env.endsWith('\n') ? '\n' : ''}${line}\n`);

const role = 'mivadounuu_app';
console.log(`-- Mot de passe enregistré dans .env (MIVADOUNUU_DB_PASSWORD). SQL à exécuter sur Supabase :
do $$ begin
  if exists (select from pg_roles where rolname = '${role}') then
    alter role ${role} with login password '${verifier}';
  else
    create role ${role} with login password '${verifier}';
  end if;
end $$;`);
