-- Prénom et nom séparés (comme sur la CNI), privés. Ne touche que le schéma mivadounuu.
ALTER TABLE mivadounuu.users ADD COLUMN IF NOT EXISTS first_name text;
ALTER TABLE mivadounuu.users ADD COLUMN IF NOT EXISTS last_name text;
