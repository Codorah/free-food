# Accueil et écrans de bienvenue (Mivadounuu)

Date : 2026-12-17 · Branche : `design/stitch-ui`

## Pourquoi

La maquette Stitch de bienvenue indique « étape 1 sur 3 » mais un seul écran existe : le concept de l'app (découvrir, prévenir, y aller ensemble) n'est expliqué qu'à moitié. Sur l'accueil, une seule liste triée par date ne met pas en avant ce qui se passe maintenant, alors que la nourriture gratuite est souvent une affaire d'heures.

## Objectifs

- Trois écrans de bienvenue qui présentent les trois gestes de l'app, puis demandent (facultativement) la position et un pseudo.
- Un accueil qui montre d'abord « En ce moment » (aujourd'hui), puis « Bientôt » regroupé par jour.

## Non-objectifs

- Pas de comptes, pas de notifications push, pas de changement serveur.
- Pas de modification des écrans carte / détail / création (en cours de modification par un autre agent pour Google Maps).

## Anti-objectifs

- Une bienvenue qu'on ne peut pas passer, ou qui exige la position ou un pseudo.
- Un accueil où un événement n'apparaît pas alors qu'il correspond aux filtres (le bandeau et la liste doivent couvrir exactement les mêmes événements, sans doublon).

## Approches envisagées

1. **Diaporama à 3 écrans par glissement (motion `drag`) + bouton Suivant** (retenue) : natif au toucher, pas de nouvelle dépendance, la bibliothèque `motion` est déjà là.
2. Bibliothèque de carrousel (Swiper/Embla) : plus de fonctionnalités, mais une dépendance de plus pour 3 écrans.
3. Défilement CSS `scroll-snap` : très léger, mais plus délicat pour synchroniser les points et le bouton Suivant.

Accueil : sections calculées côté client à partir de la liste déjà filtrée (aucune requête supplémentaire).

## Conception

### Bienvenue

- Écran 1 : l'écran actuel (photo, « Trouve à manger près de toi »).
- Écran 2 : « Préviens la communauté » : partager en 30 secondes, en disant si c'est confirmé ou probable.
- Écran 3 : « Vas-y à plusieurs » : J'y vais, qui vient, se donner rendez-vous.
- Écran final (4e étape, mêmes points) : « Dernière chose » : bouton « Activer ma position » (explication : voir ce qui est à moins de 5 km) et champ pseudo facultatif ; boutons « C'est parti » et « Partager un événement ».
- « Passer » toujours visible ; points de progression cliquables ; glisser gauche/droite ; flèche retour à partir de l'écran 2.
- Affiché une seule fois (`localStorage`), jamais sur un lien partagé.

### Accueil

- « En ce moment » : événements d'aujourd'hui (après filtres), en bandeau horizontal de cartes compactes ; badge « En cours » si l'heure est passée depuis moins de 3 h, « Dans X h » / « Dans X min » si c'est à venir, « Plus tôt aujourd'hui » au-delà.
- « Bientôt » : le reste, regroupé par jour (« Demain », « Samedi 19 décembre »), avec les cartes actuelles.
- Si les filtres de date retiennent seulement aujourd'hui, le bandeau suffit.
- États vides inchangés.

## Laissé au constructeur

Textes exacts, illustrations des écrans 2 et 3 (réutiliser les photos existantes), animation des points.
