<div align="center">

<img src="public/pwa-192x192.png" width="88" alt="" />

# Mivadounuu

**Découvre les événements où tu peux manger gratuitement, partout au Togo : Lomé, Kpalimé, Atakpamé, Sokodé, Kara, Dapaong…**

Events tech, fêtes de quartier, campus, repas d’asso : la communauté signale les repas partagés,
tu vois ce qui se passe près de toi et tu y vas.

</div>

<p align="center">
  <img src="docs/screenshots/bienvenue.webp" width="200" alt="Écran de bienvenue" />
  <img src="docs/screenshots/accueil.webp" width="200" alt="Accueil : en ce moment et bientôt" />
  <img src="docs/screenshots/evenement.webp" width="200" alt="Page d'un événement" />
  <img src="docs/screenshots/carte.webp" width="200" alt="Carte des repas autour de toi" />
</p>

## Ce que fait l'app

- **Accueil** : les repas « En ce moment » (aujourd'hui, classés par urgence) et « Bientôt », jour par jour, avec filtres par type, distance et date.
- **Carte** : tous les événements autour de toi (OpenStreetMap, ou Google Maps si une clé est fournie).
- **Événement** : photo, lieu, heure, certitude du repas (confirmé, probable, à vérifier), bouton **J'y vais**, qui y va, commentaires et partage WhatsApp.
- **Partager un repas** : un assistant en 4 étapes (Quoi → Quand → Où → À manger).
- **Agenda** : les événements où tu vas et ceux que tu as partagés.
- **Discussion de la communauté** : un fil commun pour se coordonner.
- **Comptes** : numéro de téléphone + mot de passe. Le pseudo est public ; le nom réel est obligatoire mais **jamais visible par les autres**. On peut tout regarder sans compte ; il en faut un pour écrire (J'y vais, commenter, partager).
- **Installable** (PWA) : l'app propose de s'installer à l'ouverture (bouton sur Android, instructions sur iPhone) et s'ouvre en plein écran.
- **Emplacements publicitaires** réservés dans la liste « Bientôt », prêts à accueillir des annonces ou des événements boostés.

<p align="center">
  <img src="docs/screenshots/onboarding.webp" width="200" alt="Présentation en 3 écrans" />
  <img src="docs/screenshots/inscription.webp" width="200" alt="Inscription" />
  <img src="docs/screenshots/partager.webp" width="200" alt="Partager un repas, étape 1" />
  <img src="docs/screenshots/profil.webp" width="200" alt="Profil" />
</p>

## Démarrer en local

Prérequis : **Node.js 20+**.

```bash
npm install
npm run dev
```

L'app tourne sur <http://localhost:3000> (serveur Express + Vite dans le même processus).
Au premier lancement, la base est remplie avec quelques événements de démonstration (`src/data/initial_events.json`).

### Variables d'environnement (facultatives)

Copie `.env.example` en `.env` :

| Variable | Rôle |
| --- | --- |
| `VITE_GOOGLE_MAPS_API_KEY` | Active Google Maps. Sans elle, la carte utilise OpenStreetMap. |
| `PORT` | Port du serveur (3000 par défaut). |
| `DB_PATH` | Chemin du fichier SQLite (`freefood.db` par défaut). |

Ne commite jamais ton fichier `.env`.

## Scripts

| Commande | Effet |
| --- | --- |
| `npm run dev` | Lance l'app en développement. |
| `npm run build` | Construit le site dans `dist/` (avec le service worker de la PWA). |
| `npm test` | Lance les tests (`node:test`) du client et du serveur. |
| `npm run lint` | Vérifie les types TypeScript. |

## Technique

- **Front** : React 19, Vite 6, Tailwind CSS v4, TanStack Query, Motion, date-fns (français), Leaflet / Google Maps, vite-plugin-pwa.
- **Serveur** : Express 4 et SQLite (better-sqlite3).
- **Comptes** : mots de passe hachés avec scrypt, session dans un cookie `HttpOnly` (30 jours), 5 essais de connexion par numéro toutes les 15 minutes. Toutes les écritures prennent l'identité de la session, jamais celle envoyée par le client.

```text
server.ts            démarrage : base, données de départ, Vite (dev) ou dist (prod)
server/api.ts        routes /api (événements, participants, commentaires, discussion, photos)
server/auth.ts       inscription, connexion, sessions, profil
src/App.tsx          navigation entre les écrans
src/screens/         Accueil, Carte, Événement, Partager, Agenda, Profil, Bienvenue, Inscription…
src/components/      éléments d'interface partagés (cartes, boutons, bandeau d'installation, pub)
src/lib/             accès à l'API, session, filtres et règles testées
docs/superpowers/    conceptions et plans de chaque fonctionnalité
```

## Déploiement

Le dépôt est relié à **Vercel** : chaque push crée un déploiement de prévisualisation (`vercel.json` sert le site statique et envoie `/api` et `/uploads` au serveur).

> ⚠️ **Avant une vraie mise en production** : sur Vercel, la base SQLite et les photos sont stockées dans `/tmp`, qui est **effacé** régulièrement. Les comptes, les événements créés et les photos disparaissent donc. Il faut d'abord brancher une base hébergée (Postgres, par exemple Supabase) et un stockage de fichiers.

## Pas encore là

- Mot de passe oublié par SMS (le bouton annonce « Bientôt disponible »).
- Vérification d'identité (pièce + selfie) : le profil affiche « Non vérifié ».
- Organisateurs officiels et boosts payants (Flooz / Mixx).
- Mode hors ligne complet (brouillons synchronisés, carte en cache).
