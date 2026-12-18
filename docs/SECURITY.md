# Sécurité et confidentialité du tirage

Ce document explique **comment** l'application empêche l'organisatrice (et toute autre personne) de connaître les associations du Secret Santa, et **jusqu'où** va cette garantie.

## 1. Modèle de menace

| Acteur | Ce qu'il contrôle | Objectif à empêcher |
|---|---|---|
| Participant curieux | Son navigateur, son e-mail | Découvrir l'attribution d'un autre |
| Organisatrice (usage normal) | L'espace admin | Voir qui offre à qui |
| Organisatrice (usage technique) | La base de données, les variables d'environnement | Déchiffrer les attributions stockées |
| Attaquant externe | Internet | Accéder à l'admin, deviner un code, exploiter une faille |

## 2. Mécanismes

### 2.1 Chiffrement des attributions avec une clé qui n'est stockée nulle part

Pour chaque participant, au moment du tirage :

1. le serveur génère un **code de révélation** aléatoire de 100 bits (`crypto.randomInt`, alphabet de Crockford, ex. `8FPMW-M1PB1-1XX9J-DMDT4`) ;
2. une clé AES-256 est **dérivée de ce code** avec scrypt (N = 2¹⁵, r = 8, p = 1) et un sel aléatoire ;
3. le prénom du destinataire, **rembourré à 512 octets**, est chiffré en AES-256-GCM. Les données associées (AAD) lient le chiffré à l'identifiant du donneur : intervertir deux lignes en base rend le déchiffrement impossible ;
4. la table `assignments` reçoit : `giver_id`, sel, IV, chiffré, tag. **Il n'existe aucune colonne « destinataire ».**

Le code n'est **jamais** écrit en base, ni dans un journal, ni sous forme de hash. Il n'existe que dans l'e-mail du participant. Sans lui, même avec un accès complet à la base et à tous les secrets du serveur, le chiffré est inexploitable : il faudrait tester 2¹⁰⁰ codes, chacun coûtant un calcul scrypt.

### 2.2 File d'envoi temporaire, effacée après remise

Pour pouvoir relancer un e-mail en échec **sans refaire le tirage**, le couple (code, destinataire) est gardé dans `mail_outbox.sealed_payload`, chiffré en AES-256-GCM avec `MAIL_QUEUE_KEY`.

- Dès que l'e-mail est accepté par le fournisseur, la charge est **mise à NULL**. Une contrainte `CHECK` interdit l'état « envoyé » tant que la charge n'est pas vide.
- Un trigger interdit de **recréer** ou de **modifier** une charge.
- La charge a une taille fixe (1 024 octets) quel que soit le nom.

### 2.3 Aucune route d'administration ne lit les résultats

- Les routes `/api/admin/*` ne lisent jamais `assignments` ni `sealed_payload` (voir `backend/src/routes/admin.js`).
- `POST /api/admin/draw` ne renvoie que `{ drawnAt, participantCount }`.
- Il n'existe ni export, ni page, ni API exposant les associations. Les tests vérifient qu'aucune réponse admin ne contient de code, de chiffré ou de champ « receiver ».
- Le frontend ne reçoit jamais d'association, sauf celle du participant authentifié sur la page de révélation.

### 2.4 Révélation individuelle

`POST /api/reveal` exige :

- que l'heure **du serveur** soit postérieure à l'heure de révélation, fixée au 25/12/2026 et dont seule l'heure est réglable (sinon HTTP 423) ;
- l'adresse e-mail **et** le code. La réponse ne contient que le destinataire de cette personne.

Protections : 5 codes faux entraînent un verrouillage de 15 minutes, doublé à chaque nouvelle série de 5 échecs (24 h au maximum). S'y ajoute une limite de 20 requêtes par tranche de 15 minutes et par adresse IP. Une adresse inconnue déclenche le même calcul scrypt qu'une vraie tentative, et reçoit la même réponse : impossible de savoir si une adresse participe.

### 2.5 Tirage unique et figé

- Les permutations sont tirées par Fisher-Yates avec `crypto.randomInt`, et rejetées tant qu'il reste un point fixe. Le résultat est un **dérangement uniforme** parmi tous les dérangements possibles, vérifié par un test du khi².
- Le tirage s'exécute dans une transaction, avec `SELECT … FOR UPDATE` sur l'état du tirage et les participants.
- Des **triggers PostgreSQL** interdisent :
  - de modifier, supprimer ou vider (`TRUNCATE`) les attributions ;
  - de remettre `draw_state.drawn_at` à NULL ;
  - d'ajouter, modifier ou supprimer des participants après le tirage.

### 2.6 Intégrité des adresses e-mail

- Par choix de l'organisatrice, **il n'y a pas d'étape de confirmation** : un participant ajouté (par l'admin ou par l'inscription publique) est inscrit définitivement. Seul le domaine de l'adresse est contrôlé (DNS MX).
- **Limite assumée :** une faute de frappe dans une adresse n'est détectée que si l'envoi du tirage échoue ; sinon la personne ne reçoit pas son code. Les adresses doivent donc être relues avant le tirage. De même, rien n'empêche techniquement l'organisatrice de saisir sa propre adresse à la place de celle d'un participant ; le participant s'en apercevrait en ne recevant aucun e-mail.
- Si l'organisatrice modifie une adresse, **l'ancienne adresse est prévenue**. Rediriger discrètement l'e-mail d'un participant vers sa propre boîte serait donc remarqué.
- Après le tirage, aucune adresse ne peut être modifiée. Une relance part toujours vers l'adresse enregistrée.

### 2.7 Sécurité applicative

| Risque | Mesure |
|---|---|
| Injection SQL | Requêtes 100 % paramétrées (`$1, $2…`). Validation stricte des noms et e-mails |
| XSS | React échappe le contenu. Les e-mails HTML passent par `escapeHtml`. CSP stricte (`script-src 'self'`) via Helmet |
| CSRF | Cookie `SameSite=Strict` + en-tête obligatoire `X-Requested-With` sur toute requête modifiante. Aucun CORS |
| Session admin | Jeton opaque de 256 bits, stocké haché, cookie `HttpOnly` (`Secure` en production), expiration après 8 h, invalidé à la déconnexion |
| Force brute sur l'admin | 5 essais par tranche de 15 minutes et par IP, plus un verrou global au-delà de 30 échecs en 15 minutes. Mot de passe haché avec scrypt (N = 2¹⁶) |
| Mise en cache | `Cache-Control: no-store` sur toute l'API |
| Fuites dans les journaux | Journal JSON limité à méthode, chemin, statut et durée. Ni corps de requête, ni query string, ni noms, ni codes. Testé automatiquement |
| Fuite par le Referer | `Referrer-Policy: no-referrer`. Le code est retiré de la barre d'adresse dès la lecture |

## 3. Limites, en toute transparence

Aucune solution purement logicielle ne protège contre la personne qui **contrôle le serveur et son code**. Concrètement :

1. **Code modifié avant le tirage.** Une personne qui déploie une version modifiée (par exemple, qui journalise les attributions) contourne tout. *Mesure :* faire déployer l'application par une personne neutre, depuis un dépôt dont le commit est connu des participants, et sans donner d'accès au serveur à l'organisatrice.
2. **Compte du fournisseur d'e-mails.** Resend, Brevo et la plupart des services conservent le **contenu des e-mails envoyés**, consultable dans leur tableau de bord. Un compte SMTP Gmail garde une copie dans « Envoyés ». *Mesure :* le compte du fournisseur doit appartenir à une personne neutre, ou être un compte dédié dont l'organisatrice n'a pas les identifiants.
3. **E-mails en attente ou en échec.** Tant qu'un e-mail n'a pas été remis, sa charge chiffrée existe en base. Une personne disposant **à la fois** de la base et de `MAIL_QUEUE_KEY` pourrait la déchiffrer. La fenêtre dure quelques secondes en temps normal. Elle se prolonge en cas d'échec, jusqu'à la relance réussie.
4. **Faux participants.** Une organisatrice malveillante pourrait inscrire une adresse qu'elle contrôle. Elle découvrirait alors l'attribution de ce faux participant, et un vrai participant offrirait à une personne fictive. *Mesure :* le nombre de participants est affiché publiquement sur la page d'accueil, à comparer avec le groupe réel.
5. **Déductions.** Dans un très petit groupe (3 personnes), connaître son propre destinataire renseigne sur les autres. L'organisatrice, si elle participe, connaît évidemment sa propre attribution.
6. **Boîte mail compromise ou transférée.** Le code est l'unique clé. Quiconque lit l'e-mail du participant peut lire son attribution.
7. **Code perdu.** Si un participant supprime son e-mail, **personne ne peut le lui renvoyer** : c'est la contrepartie directe de la garantie de confidentialité.
8. **Mémoire du processus.** Pendant le tirage, les associations existent quelques instants en mémoire vive dans Node.js, qui ne permet pas d'effacer une chaîne de caractères de façon garantie.
9. **Superutilisateur de la base.** Un superutilisateur PostgreSQL peut désactiver les triggers. Cela ne lui permet pas de *lire* les attributions (point 2.1), seulement d'altérer des données, ce qui casserait leur déchiffrement.

## 4. Gestion des secrets

| Secret | Rôle | Bonnes pratiques |
|---|---|---|
| `ADMIN_PASSWORD_HASH` | Connexion admin | Généré par `npm run hash-password`. Seul le hash est stocké |
| `MAIL_QUEUE_KEY` | File d'envoi temporaire | `npm run generate-key`. Ne pas la changer pendant les envois. Peut être remplacée une fois tous les e-mails « Envoyé » |
| `BREVO_API_KEY` / `RESEND_API_KEY` / `SMTP_PASS` | Envoi d'e-mails | Compte détenu par une personne neutre (voir 3.2) |
| `DATABASE_URL` | Base | Base privée (`ipAllowList: []` sur Render) |

Les secrets sont lus depuis les variables d'environnement, ne sont jamais versionnés (`.gitignore`) et ne sont jamais renvoyés par l'API.
