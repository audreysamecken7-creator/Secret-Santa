# 🎄 Secret Santa 2026

Application web de Secret Santa à **tirage confidentiel** : l'organisatrice gère les participants et lance le tirage, mais ne peut **jamais** consulter les associations. Chaque participant reçoit un e-mail individuel, puis découvre son destinataire sur la page de révélation à partir du 25 décembre 2026.

- **Frontend** : React 19 + Vite + Tailwind CSS v4 (`frontend/`)
- **Backend** : Node.js 22+ + Express 5 + PostgreSQL (`backend/`)
- **E-mails** : Brevo ou Resend (API HTTP), ou SMTP (Mailpit en local, OVH…)
- **Sécurité et limites** : voir [docs/SECURITY.md](docs/SECURITY.md)

---

## Architecture

```
Navigateur ──HTTPS──▶  Serveur Node/Express (même origine : /api + frontend compilé)
                        │
                        ├─ Espace admin  : participants, tirage, statuts d'envoi (jamais les résultats)
                        ├─ Service tirage : dérangement aléatoire → chiffrement par participant
                        ├─ Service e-mails : déchiffre UNE charge, envoie UN e-mail, efface la charge
                        └─ Révélation    : e-mail + code → déchiffre la seule attribution demandée
                        │
                        ▼
                   PostgreSQL : participants · assignments (chiffrées) · mail_outbox · settings · draw_state
```

**Le principe de confidentialité.** La clé qui déchiffre l'attribution d'un participant est dérivée d'un **code de révélation de 100 bits** qui n'est stocké nulle part : il n'existe que dans l'e-mail reçu par ce participant. La base ne contient que des chiffrés.

### Structure

```
backend/
  src/
    app.js, server.js, config.js
    db/            schema.sql (tables + triggers), migrate.js, index.js (pg / PGlite)
    lib/           crypto.js, derangement.js, mailer.js, emailTemplates.js, validation.js, time.js, logger.js
    middleware/    auth.js (session admin), security.js (CSRF, rate limits, logs)
    services/      participants.js, draw.js, outbox.js, reveal.js, settings.js
    routes/        public.js, admin.js, reveal.js
  scripts/         hash-password.js, generate-key.js
  test/            tests unitaires, d'intégration et de sécurité (Vitest + Supertest)
frontend/
  src/pages/       Home, Register, Reveal, admin/*
  src/components/  Snowfall, Garland, Countdown, GiftBox, Illustrations, Modal…
render.yaml        déploiement Render (blueprint)
frontend/vercel.json  option frontend sur Vercel
```

---

## Installation locale

**Raccourci Windows :** une fois `backend/.env` créé, `.\demarrer-local.ps1` lance Mailpit (boîte mail de test, http://localhost:8025), l'API et le site (http://localhost:5173).

**Tester la révélation avant le 25/12 :** dans `backend/.env`, décommenter `DEV_SIMULATED_NOW=2026-12-25T10:00:00+01:00`, puis redémarrer le backend. L'horloge du serveur est alors décalée. Ce réglage est refusé en production.

Prérequis : **Node.js 22.9 ou plus**. PostgreSQL est facultatif en local : sans `DATABASE_URL`, le backend utilise **PGlite**, un vrai moteur PostgreSQL embarqué (données dans `backend/.data/pglite`).

```bash
# 1. Backend
cd backend
npm install
cp .env.example .env
npm run hash-password     # → copier la ligne ADMIN_PASSWORD_HASH=… dans .env
npm run generate-key      # → copier la ligne MAIL_QUEUE_KEY=… dans .env
# Compléter dans .env : ADMIN_EMAIL, EMAIL_PROVIDER, EMAIL_FROM, RESEND_API_KEY (ou SMTP_*)
npm run dev               # API sur http://localhost:3000 (le schéma est appliqué au démarrage)

# 2. Frontend (autre terminal)
cd frontend
npm install
npm run dev               # http://localhost:5173 (proxy /api → :3000)
```

**E-mails en local.** Il faut un fournisseur réel. Deux options :
- **Mailpit** (boîte de test locale) : `docker run -p 8025:8025 -p 1025:1025 axllent/mailpit`, puis `EMAIL_PROVIDER=smtp`, `SMTP_HOST=localhost`, `SMTP_PORT=1025`. Les e-mails sont consultables sur http://localhost:8025.
- **Resend** : créer une clé API et vérifier un domaine d'envoi.

**Base PostgreSQL locale (optionnel).** `DATABASE_URL=postgres://user:pass@localhost:5432/secret_santa`, puis `npm run db:migrate`. Le script [backend/src/db/schema.sql](backend/src/db/schema.sql) est idempotent : on peut aussi l'exécuter directement avec `psql -f`.

---

## Utilisation

1. **Organisatrice** : `/admin`, connexion avec `ADMIN_EMAIL` et le mot de passe.
2. **Ajout des participants** : un par un, par import CSV (`prénom;nom;email`), ou par inscription publique sur `/participer`. Un **code d'invitation** peut être exigé.
3. Il n'y a **pas d'étape de confirmation** : un participant ajouté est inscrit définitivement. Le domaine de chaque adresse est contrôlé (DNS MX) à l'ajout ; le bouton « Vérifier les adresses e-mail » refait ce contrôle. Bien relire les adresses : une faute de frappe empêcherait la personne de recevoir son code.
4. **Lancement du tirage** : il faut au moins 3 participants, puis saisir `TIRAGE` pour valider. Les e-mails partent automatiquement. Les échecs se relancent depuis le tableau de bord, **sans nouveau tirage**.
5. **Le 25 décembre** à l'heure choisie par l'organisatrice : chacun ouvre `/revelation`, saisit son e-mail et son code (prérempli via le lien de l'e-mail), et découvre son destinataire.

---

## Tests

```bash
cd backend
npm test
```

60 tests couvrent :

- **le tirage** : dérangement valide pour n = 2 à 60, test d'uniformité du khi², homonymes ;
- **la cryptographie** : déchiffrement uniquement avec le bon code, liaison au donneur, taille constante, hachage scrypt ;
- **le scénario complet** : inscription immédiate (sans confirmation), tirage, un e-mail par personne, permutation sans point fixe, révélation ;
- **la confidentialité** : aucune réponse admin ni aucun journal ne contient de code ou de destinataire, base sans clair, file purgée ;
- **l'irréversibilité** : second tirage refusé ; participants figés ; triggers SQL refusant UPDATE, DELETE et TRUNCATE ;
- **la date** : verrou côté serveur jusqu'à 23:59:59 le 24/12 (heure de Paris), ouverture à 00:00 ;
- **la sécurité** : 401 sans session, CSRF, cookie HttpOnly et SameSite, expiration et déconnexion, limitation des connexions et des révélations, verrouillage après 5 codes faux, injections SQL et HTML rejetées, non-énumération des e-mails ;
- **les e-mails** : échec signalé, relance qui conserve exactement la même attribution, refus de renvoyer un e-mail déjà remis.

Les tests tournent sur PGlite (vrai PostgreSQL) en mémoire, avec un faux transport d'e-mails.

---

## Déploiement

### Option A (recommandée) : un seul service Render

Le backend sert aussi le frontend compilé. Tout est sur la même origine : cookies `SameSite=Strict` et aucun CORS.

1. Pousser le projet sur GitHub ou GitLab.
2. Render → **New → Blueprint** → choisir le dépôt. `render.yaml` crée le service web et la base PostgreSQL (privée).
3. Renseigner les secrets demandés : `PUBLIC_BASE_URL` (ex. `https://secret-santa-2026.onrender.com` ou votre domaine), `ADMIN_EMAIL`, `ADMIN_PASSWORD_HASH`, `MAIL_QUEUE_KEY`, `EMAIL_FROM` (adresse d'un expéditeur validé chez Brevo), `BREVO_API_KEY`. Le plan gratuit de Render bloque le SMTP sortant : passer par l'API HTTP (`EMAIL_PROVIDER=brevo` ou `resend`).
4. Déployer. Le schéma s'applique au démarrage. Vérifier `https://…/api/health`.
5. Chez Brevo : valider l'expéditeur (Expéditeurs, domaines et IP dédiées) ; idéalement authentifier le domaine (SPF/DKIM) pour éviter les indésirables. Chez Resend : vérifier le domaine d'envoi. Dans les deux cas, **laisser désactivé le suivi des clics**, qui réécrirait les liens.

Railway fonctionne de la même façon : un service Node avec la même commande de build et de démarrage, et un plugin PostgreSQL. Avec une connexion externe, ajouter `DATABASE_SSL=true`.

### Option B : frontend sur Vercel + backend sur Render

1. Déployer le backend sur Render comme ci-dessus, avec `SERVE_FRONTEND=false` et `TRUST_PROXY=2`.
2. Dans [frontend/vercel.json](frontend/vercel.json), remplacer `REMPLACER-PAR-VOTRE-BACKEND.onrender.com` par l'URL du backend. Vercel relaie alors `/api/*` vers le backend, ce qui garde la même origine côté navigateur.
3. Vercel → importer le dépôt, **Root Directory** = `frontend` (framework Vite détecté).
4. Côté backend, `PUBLIC_BASE_URL` = l'URL Vercel.

### Avant le tirage : liste de contrôle

- [ ] Le déploiement et le compte du fournisseur d'e-mails sont gérés par une personne neutre (voir [docs/SECURITY.md §3](docs/SECURITY.md)).
- [ ] Les adresses ont été relues (pas de faute de frappe) et l'envoi d'e-mails fonctionne : faire un essai en modifiant sa propre adresse dans l'admin (l'ancienne adresse reçoit un avis).
- [ ] L'heure de révélation est réglée dans l'admin.
- [ ] Le nombre de participants affiché sur la page d'accueil correspond au groupe réel.

---

## API

| Méthode | Route | Accès | Rôle |
|---|---|---|---|
| GET | `/api/status` | public | Heure serveur, dates, état des inscriptions |
| POST | `/api/register` | public | Inscription (réponse identique si l'adresse existe déjà) |
| GET | `/api/reveal/status` | public | Verrou de révélation (horloge serveur) |
| POST | `/api/reveal` | e-mail + code | Destinataire du seul participant authentifié |
| POST | `/api/admin/login` / `logout` | — | Session organisatrice |
| GET | `/api/admin/overview`, `/participants` | admin | Compteurs, participants, statuts d'envoi |
| POST/PATCH/DELETE | `/api/admin/participants[/:id]` | admin | Gestion avant tirage |
| POST | `/api/admin/participants/import` | admin | Import CSV |
| POST | `/api/admin/participants/verify` | admin | Nouveau contrôle DNS des adresses |
| PUT | `/api/admin/settings` | admin | Heure de révélation, inscriptions, code d'invitation |
| POST | `/api/admin/draw` | admin | Tirage unique (`{ "confirm": "TIRAGE" }`) |
| POST | `/api/admin/emails/:id/retry`, `/emails/retry-failed` | admin | Relance des envois en échec |

Aucune route ne renvoie les associations à l'administration.
