# Accueil et écrans de bienvenue — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bienvenue en 3 écrans + étape finale (position, pseudo), et accueil en deux sections « En ce moment » / « Bientôt ».

**Architecture:** Deux fonctions pures dans `src/lib/events.ts` (badge horaire, découpage du fil) testées avec le lanceur de tests intégré de Node via `tsx` (aucune dépendance ajoutée). `HomeFeed` consomme ces fonctions ; `Onboarding` devient un diaporama `motion` (glisser + boutons).

**Tech Stack:** React 19, TypeScript, Tailwind v4 (tokens dans `src/index.css`), motion 12, date-fns 4 (locale `fr`), lucide-react, node:test + tsx.

**Spec:** `docs/superpowers/specs/2026-12-17-accueil-onboarding-design.md`

## Global Constraints

- Textes en français, tutoiement, espace insécable (U+00A0) avant « ! ».
- Ne modifier que : `src/lib/events.ts`, `src/lib/events.test.ts` (nouveau), `src/screens/HomeFeed.tsx`, `src/screens/Onboarding.tsx`, `src/App.tsx`. Ne pas toucher `package.json`, ni aux fichiers carte (`MapScreen`, `EventDetail`, `CreateEvent`, `mapPins`, `AppMap`, `main.tsx`, `index.css`) : un autre agent y travaille.
- Commits par chemin explicite uniquement (`git commit -- <fichiers>`), jamais `git add -A`.
- Bienvenue : jamais bloquante ; position et pseudo facultatifs ; jamais affichée sur un lien `/?event=ID`.
- Seuil « En cours » : 3 h après l'heure de début.

## Review Focus

1. Événement sans heure (`time: null`) : traité comme 12h00 partout (badge et tri), comme `eventDate` le fait déjà. → test Task 1.
2. Refus de la position à l'étape finale : l'utilisateur continue sans blocage, un message l'explique. → vérification Task 3.
3. Petit écran (hauteur 640 px) : la bienvenue défile et les boutons restent atteignables. → capture Task 3.
4. Glisser au-delà du premier ou du dernier écran : reste borné. → vérification Task 3.
5. Un événement d'aujourd'hui ne doit apparaître qu'une fois (bandeau OU liste). → test Task 1.

---

### Task 1: Badge horaire et découpage du fil

**Files:**
- Modify: `src/lib/events.ts`
- Create: `src/lib/events.test.ts`

**Interfaces:**
- Produces:
  - `export function nowBadge(e: Pick<EventSummary, 'date' | 'time'>, now?: Date): { label: string; live: boolean }`
  - `export interface FeedDay<T> { key: string; label: string; items: T[] }`
  - `export function splitFeed<T extends Pick<EventSummary, 'date' | 'time'>>(events: T[], now?: Date): { today: T[]; later: FeedDay<T>[] }` (l'entrée est déjà filtrée et triée ; l'ordre est conservé ; `key` = `e.date`)

- [ ] **Step 1: Write the failing tests** (`node:test` + `node:assert/strict`, `now = new Date(2026, 11, 17, 18, 0)`)
  - `nowBadge` : 18h00 → `{label:'En cours', live:true}` ; 16h30 → `'En cours'` ; 14h59 → `{label:"Plus tôt aujourd'hui", live:false}` ; 18h45 → `'Dans 45 min'` ; 20h10 → `'Dans 2 h'` ; `time:null` (12h00) → `"Plus tôt aujourd'hui"`.
  - `splitFeed` : événements le 17 (2), le 18 (1), le 19 (2) → `today.length === 2`, `later.map(d => d.label)` deep-equals `['Demain', 'Samedi 19 décembre']`, `later[1].items.length === 2`, total `today + later items === 5` (aucun doublon).
- [ ] **Step 2: Run** `node --import tsx --test src/lib/events.test.ts` → FAIL (`nowBadge` n'existe pas).
- [ ] **Step 3: Implement** dans `events.ts` : `minutes = differenceInMinutes(eventDate(e), now)` ; `≤ 0 et > -180` → En cours ; `≤ -180` → Plus tôt aujourd'hui ; `< 60` → `Dans ${m} min` ; sinon `Dans ${Math.floor(m/60)} h`. `splitFeed` : aujourd'hui via `differenceInCalendarDays === 0`, label `Demain` pour +1, sinon `formatDayHeading`.
- [ ] **Step 4: Run** la même commande → PASS (tous les tests), puis `npx tsc --noEmit` → aucune sortie.
- [ ] **Step 5: Commit** `git add -- src/lib/events.ts src/lib/events.test.ts && git commit -m "feat(accueil): badge horaire et découpage du fil" -- src/lib/events.ts src/lib/events.test.ts`

### Task 2: Accueil « En ce moment » / « Bientôt »

**Files:**
- Modify: `src/screens/HomeFeed.tsx`

**Interfaces:**
- Consumes: `nowBadge`, `splitFeed`, `FeedDay` (Task 1) ; `EventCard` existant ; `eventImage`, `formatTime`, `categoryOf`, `formatKm`, `eventDistance`.

- [ ] **Step 1: Implement** : remplacer la grille par
  - si `today.length` : titre `En ce moment` + compteur ; bandeau `overflow-x-auto snap-x` de cartes compactes (largeur 260 px, image 120 px de haut, badge `nowBadge` en haut à gauche — fond `bg-success text-on-success` si `live`, sinon `bg-secondary-container` —, titre 2 lignes, `formatTime · lieu`, distance) ; clic → `onOpenEvent(id)`.
  - si `later.length` : titre `Bientôt`, puis pour chaque jour un sous-titre `label` (style `font-label text-label-md text-on-surface-variant`) et les `EventCard` existantes.
  - Le titre principal reste `À manger près de toi` ; états vides inchangés.
- [ ] **Step 2: Verify** : `npx tsc --noEmit` → aucune sortie ; lancer le serveur de test (`PORT=3100 HMR_PORT=24700 DB_PATH=<scratch>/test.db npx tsx server.ts`) et capturer l'accueil en 390×844 avec le script puppeteer du scratchpad → bandeau visible avec 2 événements du jour (seed `day_offset: 0`), sections `Demain` et suivantes en dessous, aucune erreur console.
- [ ] **Step 3: Commit** `git commit -m "feat(accueil): sections En ce moment et Bientôt" -- src/screens/HomeFeed.tsx`

### Task 3: Bienvenue en plusieurs écrans

**Files:**
- Modify: `src/screens/Onboarding.tsx`, `src/App.tsx`

**Interfaces:**
- Produces: `export default function Onboarding({ onDone }: { onDone: (next: 'home' | 'create') => void })`
- Consumes: `useLocation().locate()` (`src/lib/location.tsx`), `useMyName()` (`src/lib/me.ts`), `PrimaryButton` (`src/components/ui.tsx`).

- [ ] **Step 1: Implement `Onboarding`** : 4 étapes (3 écrans + « Dernière chose »), copie :
  1. `Trouve à manger près de toi` — image `/images/onboarding_hero.jpg`, pastille `Lomé · Kpalimé · Kara`.
  2. `Préviens la communauté` — `Tu vois un buffet ou des plats en trop ? Partage-le en 30 secondes et dis si c'est confirmé ou probable.` — image `/images/event_wedding.jpg`.
  3. `Vas-y à plusieurs` — `Touche « J'y vais », vois qui vient et donnez-vous rendez-vous dans la discussion.` — image `/images/event_tech.jpg`.
  4. `Dernière chose` — bouton `Activer ma position` (sous-texte : `Pour te montrer ce qui se passe à moins de 5 km.`), état `Position activée ✓` en cas de succès, message si refus ; champ `Ton pseudo (facultatif)` ; boutons `C'est parti` (`onDone('home')`, enregistre le pseudo s'il n'est pas vide) et `Partager un événement` (`onDone('create')`).
  - En-tête : logo + nom, flèche retour dès l'étape 2, `Passer` (→ `onDone('home')`) sur les étapes 1 à 3.
  - Points de progression cliquables (`aria-label="Étape N sur 4"`), bouton `Suivant` sur les étapes 1 à 3.
  - Glisser : `motion.div drag="x"`, `dragConstraints={{left:0,right:0}}`, `onDragEnd` : `offset.x < -60` → suivant, `> 60` → précédent, borné à [0, 3]. Animation d'entrée selon la direction.
  - Conteneur `overflow-y-auto` pour les petits écrans.
- [ ] **Step 2: Update `App.tsx`** : `finishOnboarding(next)` sans demande de position (c'est l'étape 4 qui la demande) ; `<Onboarding onDone={finishOnboarding} />`.
- [ ] **Step 3: Verify** : `npx tsc --noEmit` → aucune sortie. Script puppeteer : captures des 4 étapes en 390×844 et de l'étape 1 en 360×640 ; glisser vers la gauche sur l'étape 1 → étape 2 ; glisser vers la droite sur l'étape 1 → reste sur l'étape 1 ; à l'étape 4 avec la géolocalisation refusée (`overridePermissions` sans `geolocation`) → message de refus, `C'est parti` fonctionne ; pseudo saisi → visible dans Profil ; recharger → la bienvenue ne revient pas ; `/?event=1` sur un navigateur neuf → pas de bienvenue. Aucune erreur console.
- [ ] **Step 4: Commit** `git commit -m "feat(bienvenue): 3 écrans + étape position et pseudo" -- src/screens/Onboarding.tsx src/App.tsx`
