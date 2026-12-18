# Identité « Le plat commun » Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the « plat commun » identity: new icons everywhere, an in-app brand mark, Fredoka headings, and a full-screen Bienvenue + onboarding whose photos cover any screen.

**Architecture:** Brand data (colours, slides, photos, focal points) lives in one pure module `src/lib/brand.ts` so photos can be swapped later without touching screens. A `BrandMark` component renders the symbol as inline SVG. Static icon files come from the icon tool's export in `brand/icons/mivadounuu/`, plus one hand-made full-bleed maskable icon.

**Tech Stack:** React 19, Tailwind v4 tokens (`src/index.css`), motion 12, vite-plugin-pwa, node:test, puppeteer-core for the browser check.

**Spec:** `docs/superpowers/specs/2026-12-18-identite-plat-commun-design.md`

## Global Constraints

- Couleurs : Brique `#a73300`, Crème `#fdf5ee`, Soleil `#ffc885`, Bananier `#2e6b3a`; existing app tokens unchanged.
- Fredoka 600 for name + `display`/`headline` tokens; Instrument Sans labels/buttons; Alata body.
- Phrase : « Un plat, plein de cuillères. »
- Text over photos: white on a dark gradient, contrast ≥ 4.5:1 where the text sits.
- Works from 320 px wide to large iPhones; on desktop the app stays the 440 px column.
- Reduced motion respected; slides keep swipe, keyboard and screen-reader behaviour.

## Review Focus

1. A very short screen (320×568) — the bottom panel (title, text, dots, button) must fit without being cut; the photo still covers.
2. A tall screen (430×932) or desktop column — no letterboxing, no stretched image.
3. A photo that fails to load — the screen must still be readable (dark fallback background under the gradient).
4. Android install — the maskable icon must not show a cropped motif or transparent corners.
5. Keyboard user on the slides — Retour / Passer / Suivant reachable and visible on top of the photo.

---

### Task 1: Brand data module

**Files:**
- Create: `src/lib/brand.ts`, `src/lib/brand.test.ts`

**Interfaces:**
- Produces: `BRAND = { name: 'Mivadounuu', tagline: 'Un plat, plein de cuillères.', colors: { brique, creme, soleil, bananier } }`; `interface Photo { src: string; alt: string; focus: string /* CSS object-position */ }`; `WELCOME_PHOTO: Photo`; `SLIDES: { title: string; text: string; photo: Photo; pill?: string }[]` (Découvre, Participe, Partage — copy unchanged from `Onboarding.tsx`).

- [ ] Step 1: tests — every `SLIDES[i].photo.src` and `WELCOME_PHOTO.src` exists under `public/`; every `alt` is non-empty; `focus` matches `/^\d{1,3}% \d{1,3}%$/`; no photo uses `event_wedding.jpg`; 3 slides titled Découvre, Participe, Partage.
- [ ] Step 2: run `node --import tsx --test src/lib/brand.test.ts` → FAIL (module missing).
- [ ] Step 3: implement; photos for now: welcome `event_party.jpg`, slides `onboarding_hero.jpg`, `event_tech.jpg`, `event_campus.jpg`.
- [ ] Step 4: run → PASS.

### Task 2: Icons and brand mark

**Files:**
- Create: `src/components/BrandMark.tsx`, `public/pwa-maskable-512x512.png`, `brand/icons/icon-work/maskable.svg`, `src/lib/icons.test.ts`
- Modify: `public/favicon.svg`, `public/mask-icon.svg`, `public/apple-touch-icon.png`, `public/pwa-192x192.png`, `public/pwa-512x512.png` (+ their `.svg` twins), `vite.config.ts`, `index.html`, `src/components/InstallBanner.tsx`, `src/lib/auth.tsx`, `src/admin/AdminApp.tsx`

**Interfaces:**
- Produces: `BrandMark({ size = 40, className }: { size?: number; className?: string })` — inline SVG of `concept-b.svg`, `aria-hidden`, unique gradient id via `useId()`.

- [ ] Step 1: test `icons.test.ts` — `vite.config.ts` manifest lists `pwa-maskable-512x512.png` with `purpose: 'maskable'` and no other icon has that purpose; `public/favicon.svg` contains the brand bowl path; `index.html` loads Fredoka.
- [ ] Step 2: run → FAIL.
- [ ] Step 3: copy the exported set (`brand/icons/mivadounuu/web/*`, `icon.svg`); draw `maskable.svg` (brique square to the edges, no rounded corners, motif scaled to fit the central 80 %), render it at 512 with the icon tool; update manifest + `index.html` (Fredoka 500;600 in the Google Fonts link); replace the `Utensils` logo tiles in InstallBanner, the auth loading screen and the admin header with `BrandMark`. Map pins keep `Utensils`.
- [ ] Step 4: run → PASS; open `pwa-maskable-512x512.png` and check corners are opaque brique.

### Task 3: Fredoka headings

**Files:** Modify `src/index.css`

- [ ] Step 1: `--font-display` and `--font-headline` → `"Fredoka", "Instrument Sans", system-ui, sans-serif`; keep `--font-title`/`--font-label` on Instrument Sans. Adjust display/headline weights to 600 if 700 is set (Fredoka is loaded 500;600).
- [ ] Step 2: `npx tsc --noEmit -p .` and `npm run build` pass.

### Task 4: Full-screen Bienvenue and onboarding

**Files:** Modify `src/screens/Onboarding.tsx`

**Interfaces:** Consumes `BRAND`, `WELCOME_PHOTO`, `SLIDES`, `Photo` (Task 1), `BrandMark` (Task 2).

- [ ] Step 1: a `FullPhoto({ photo, priority }: { photo: Photo; priority?: boolean })` inside the file: `absolute inset-0 w-full h-full object-cover`, `style={{ objectPosition: photo.focus }}`, `bg-[#2a1a12]` fallback behind it, gradient `from-transparent via-black/55 to-black/90` from ~35 % down.
- [ ] Step 2: Bienvenue = `FullPhoto(WELCOME_PHOTO)` + bottom stack: `BrandMark` 52 + « Mivadounuu » (Fredoka 600, white), tagline (Fredoka, white), « Les repas gratuits et partagés autour de toi, à Lomé. » (crème), « Commencer » (primary), « J'ai déjà un compte » (outline white). Root `h-full min-h-[100dvh]` inside the dialog.
- [ ] Step 3: slides = `FullPhoto` per slide (animated with the existing motion variants), top bar Retour/Passer as white text on a `bg-black/35 backdrop-blur` pill, bottom panel: pill, h1, text, dots (white / white-40), Suivant / Créer un compte. Bottom panel uses `pb-[max(1.5rem,env(safe-area-inset-bottom))]`. Drag stays on the slide container.
- [ ] Step 4: browser check script (scratchpad `shots/onb.mjs`) at 320×568, 390×844, 430×932 and 1280×800: for Bienvenue and each slide, `img` box equals the shell box (±1 px), the primary button is fully inside the viewport, no horizontal overflow, axe-free basics (buttons have names); screenshots read by eye.
- [ ] Step 5: `npm test`, `npx tsc --noEmit -p .`, `npm run build` pass; commit; push branch.

### Task 5: Ship

- [ ] Step 1: deploy to production (asks the user's permission), check `/` returns the new favicon and manifest with the maskable icon.
- [ ] Step 2: report; photos remain the old ones until Canva's quota returns — swap is a one-line change per photo in `src/lib/brand.ts`.
