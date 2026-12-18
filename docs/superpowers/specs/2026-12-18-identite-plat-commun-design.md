# Identité « Le plat commun » : logo, Bienvenue et onboarding plein écran

Date : 2026-12-18 · Branche : `feat/identite-plat-commun`

## Intention

Mivadounuu avait une icône générique (fourchette-couteau). L'utilisatrice veut une vraie
identité visuelle, pas un monogramme, construite autour d'une idée : **le partage**.
Elle a choisi, parmi trois pistes dessinées, **« Le plat commun »** : un grand plat et deux
cuillères qui y plongent en même temps.

Elle veut en même temps l'écran Bienvenue définitif, et des images d'onboarding qui
**couvrent l'écran et s'adaptent automatiquement** à chaque téléphone.

## Ce qui a été décidé (par l'utilisatrice)

- Symbole : piste B, « Le plat commun » (`brand/icons/icon-work/concept-b.svg`).
- Fabrication en vectoriel (pas de kit de marque tout fait, pas de logo généré par IA).
- Photos : de **nouvelles photos en portrait générées avec Canva**, validées par elle avant intégration.

## Approches considérées

- Logo : (A) dessin vectoriel avec l'outil d'icônes, **choisi** ; (B) idées par IA puis redessin ;
  (C) kit de marque Canva / Adobe, écarté (générique).
- Photos : (1) nouvelles photos portrait par IA, **choisi** ; (2) recadrer les photos actuelles
  (800 px de large, paysage : floues et très recadrées en plein écran) ; (3) photos de l'utilisatrice.

## Identité

- Couleurs : Brique `#a73300` (action), Crème `#fdf5ee` (fond), Soleil `#ffc885` (fête),
  Bananier `#2e6b3a` (accent naturel). Les couleurs actuelles de l'app ne changent pas.
- Polices : **Fredoka** (600) pour le nom et les grands titres (tokens `display` et `headline`) ;
  Instrument Sans pour les libellés et boutons ; Alata pour le texte.
- Phrase : « Un plat, plein de cuillères. »

## Ce qui est construit

1. **Icônes** : le plat commun remplace l'ancienne icône partout : `favicon.svg`,
   `apple-touch-icon.png`, `pwa-192x192.png`, `pwa-512x512.png`, `mask-icon.svg`, plus une
   **icône « maskable » pleine page** (fond brique jusqu'aux bords, motif dans les 80 % centraux)
   pour Android, qui découpe les icônes en rond. L'écran de lancement de l'app installée vient de
   l'icône et de `background_color`.
2. **Logo dans l'app** : un composant `BrandMark` (le symbole en SVG) et le nom en Fredoka,
   utilisés sur Bienvenue et l'onboarding.
3. **Bienvenue** : photo plein écran, dégradé sombre vers le bas, symbole + « Mivadounuu »,
   la phrase, une ligne d'explication, « Commencer » et « J'ai déjà un compte ».
4. **Onboarding** (3 écrans : Découvre, Participe, Partage) : chaque photo couvre tout l'écran
   (`object-fit: cover`, hauteur de l'écran réelle `dvh`, point focal par image via
   `object-position`), titre, texte, points de progression et bouton posés en bas sur un dégradé ;
   « Retour » et « Passer » en haut, lisibles sur la photo. Glissement, clavier et lecteur d'écran
   inchangés.
5. **Photos** : 4 images portrait (Bienvenue + 3 écrans), optimisées en JPEG légers dans
   `public/images/onboarding/`, avec un texte alternatif. Le 2026-12-18, Canva a généré la photo
   Bienvenue puis s'est mis en pause (quota de crédits IA) : l'écran est construit avec les photos
   actuelles en attendant, chacune déclarée à un seul endroit pour être remplacée sans toucher au code.

## Contraintes

- Lisibilité : texte blanc sur le dégradé, contraste ≥ 4,5:1 à l'endroit du texte.
- Toutes tailles d'écran : du 320 px de large au grand iPhone ; sur ordinateur, l'app reste la
  colonne de 440 px, la photo la remplit.
- Mouvement réduit respecté ; poids des images raisonnable (cache PWA).

## Hors périmètre

- Pas de changement de nom, ni des autres écrans, à part la police des grands titres.
- Pas de photo de vraie personne identifiable : les photos générées sont illustratives.

## Laissé au constructeur

Points focaux exacts, intensité du dégradé, poids/format final des images, détails d'animation.
