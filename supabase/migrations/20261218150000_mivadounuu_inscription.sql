-- Événements « sur inscription » : gratuits, mais il faut s'inscrire avant (lien, explication, date limite).
-- Ne touche que le schéma mivadounuu ; la table events garde ses droits et sa sécurité.
alter table mivadounuu.events add column if not exists registration_required integer not null default 0;
alter table mivadounuu.events add column if not exists registration_url text;
alter table mivadounuu.events add column if not exists registration_info text;
alter table mivadounuu.events add column if not exists registration_deadline text;
