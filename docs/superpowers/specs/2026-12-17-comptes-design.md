# Comptes et parcours d'entrée — conception

## Pourquoi

Aujourd'hui, Mivadounuu n'a pas de comptes : chaque téléphone reçoit un identifiant anonyme (`midounu:id`), et ce qu'on publie, les « J'y vais » et les commentaires y sont liés. Changer de téléphone ou vider le navigateur fait tout perdre, et personne ne sait qui est qui. La personne qui porte le produit veut un vrai parcours d'entrée : Bienvenue → 3 écrans de présentation → Inscription / Connexion → Accueil, avec des comptes au numéro de téléphone.

## Objectifs

- Inscription : numéro de téléphone, mot de passe, pseudo et nom réel, tous obligatoires. Le nom réel est **privé** : seul le titulaire le voit (Profil) ; les autres ne voient que le pseudo. (Décision de la personne : « seuls ceux qui créent un compte avec vrai nom, même si pas visible pour les autres ».) Lien « Déjà un compte ? Se connecter ».
- Connexion : téléphone + mot de passe. Liens « Mot de passe oublié » et « Créer un compte ».
- Parcours d'entrée : écran Bienvenue (logo, « Découvre les événements où tu peux manger gratuitement », boutons « Commencer » et « J'ai déjà un compte ») → 3 écrans (Découvre, Participe, Partage) avec « Suivant » et « Passer », le dernier avec « Créer un compte ».
- L'historique anonyme du téléphone est rattaché au compte créé sur ce téléphone.
- Compte « Non vérifié » visible dans le Profil, avec « Vérifier plus tard ».

## Non-objectifs (pour l'instant)

- Pas de SMS : le numéro n'est pas vérifié, « Mot de passe oublié » affiche « Bientôt disponible ». (Décision de la personne : « on commence sans SMS ».)
- Pas de vérification d'identité (pièce + selfie) : données très sensibles (loi togolaise de 2019 sur les données personnelles) ; seulement le badge et un bouton « Bientôt ».
- Pas de nouveau logo dans ce lot : le pictogramme actuel reste ; le logo sera un travail séparé.

## Anti-objectifs

- Bloquer la découverte : on peut toujours regarder le fil, la carte et un événement partagé sans compte.
- Stocker un mot de passe en clair ou une session lisible par JavaScript.
- Perdre l'historique existant d'un téléphone lors de l'inscription.

## Approches envisagées

1. **Comptes maison dans le serveur Express + SQLite (choisie).** Table `users`, mots de passe hachés avec `scrypt` de Node (aucune dépendance), sessions en base, cookie `httpOnly`. Reste dans la pile actuelle, aucun service externe, aucun coût.
2. Service d'authentification hébergé (Firebase Auth, Supabase). Gère SMS et réinitialisation, mais ajoute un fournisseur, une migration des données et du coût dès qu'on active les SMS ; inutile tant qu'il n'y a pas de SMS.
3. Jeton JWT stocké côté client. Plus simple à servir sans état, mais révocation difficile et jeton exposé au JavaScript ; les sessions en base suffisent largement à cette échelle.

## Conception

**Identité.** Un compte a un `id` texte qui sert d'identifiant partout où l'app utilise déjà `user_email` / `reporter_email`. À l'inscription, si l'identifiant anonyme du téléphone n'appartient encore à aucun compte, le compte **reprend cet identifiant** : tout l'historique du téléphone lui revient sans migration. Sinon, un nouvel identifiant est créé.

**Serveur.**
- `users(id, phone UNIQUE, password_hash, pseudo, real_name, verified DEFAULT 0, created_at)` ; `sessions(token_hash PRIMARY KEY, user_id, expires_at)`.
- Téléphone normalisé : 8 chiffres → `+228XXXXXXXX` ; sinon `+` suivi de 8 à 15 chiffres. Mot de passe ≥ 8 caractères. Pseudo 2 à 30 caractères. Nom réel obligatoire, 2 à 60 caractères, jamais renvoyé à d'autres que son titulaire.
- `POST /api/auth/signup`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `PATCH /api/auth/me` (pseudo, nom réel).
- Cookie `mvd_session` : `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` en production, 30 jours. Seul le hachage SHA-256 du jeton est stocké.
- Connexion : message unique « Numéro ou mot de passe incorrect » ; 5 échecs par numéro en 15 minutes → 429 « Trop d'essais, réessaie dans quelques minutes ».
- Écritures (publier, « J'y vais », commenter, discussion) : exigent une session (401 sinon) et utilisent l'identifiant **de la session**, plus celui envoyé par le client. Lectures inchangées et ouvertes.
- Participants, commentaires et messages renvoient aussi `user_name` (pseudo du compte) pour l'affichage.

**Client.**
- Bienvenue (si jamais vu, et jamais sur un lien `/?event=ID`) → 3 écrans → Inscription. « Passer » mène à l'Inscription. Inscription et Connexion proposent « Plus tard, juste regarder » qui ouvre l'Accueil en visiteur.
- En visiteur, « Partager », « J'y vais », commenter et écrire dans la discussion ouvrent l'écran d'inscription (avec un mot d'explication) au lieu d'agir.
- Profil : pseudo du compte (modifiable), badge « Non vérifié » + « Vérifier mon identité » (Bientôt), « Se déconnecter ». En visiteur : carte « Crée ton compte » + « Se connecter ».
- Après connexion / déconnexion, l'app se recharge pour repartir d'un état propre.
- L'ancienne étape « Dernière chose » (position + pseudo) disparaît : le pseudo est demandé à l'inscription, la position depuis l'Accueil comme aujourd'hui.

## Laissé au développeur

Mise en page exacte des écrans en suivant le design system « Warm Modern » existant ; formulation des messages d'erreur dans l'esprit des textes actuels (tutoiement, espace insécable avant « ! »).
