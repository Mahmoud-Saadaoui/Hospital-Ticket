# AGENT.md — Hospital Ticket App

## Règles
- Le code fait foi : lire le code avant d'affirmer quoi que ce soit, signaler tout écart avec la documentation.
- Phase de planification : ne modifier aucun fichier d'application avant l'approbation de PLAN.md.
- Ne jamais exposer de secrets (backend/.env) ; jamais de token ni de mot de passe dans les logs.
- Aucune donnée médicale n'est stockée. Les médecins ne sont pas des utilisateurs du système.
- Le backend vérifie toujours les rôles : masquer un lien n'est pas de la sécurité.

## Conventions
- Erreurs API : `{ status: "fail", data: { title, code } }` via `fail(res, status, title, code)` ; `code` en UPPER_SNAKE_CASE.
- Frontend : `getApiError` traduit `code` → clé i18n (`ERROR_CODE_KEYS`), repli `STATUS_ERROR_KEYS`. Toute nouvelle erreur = un code + traductions fr/en/ar.
- i18n : fr/en/ar avec les mêmes clés ; RTL pour l'arabe ; propriétés CSS logiques.
- Email : trim + minuscules. Téléphone : E.164 (libphonenumber-js, pays par défaut TN).
- Anti-doublon : contrôle applicatif + index unique + gestion de E11000.
- Frontend : pas d'appel Axios dans les pages (api/ → hooks/ → pages/).
- Toute nouvelle dépendance doit être justifiée dans le plan.

## Contexte
Application web pour cliniques et hôpitaux privés (Tunisie / pays arabes) qui organise le flux des patients : réservation en ligne, ticket avec code-barres, travail de l'accueil et des secrétaires.

## Phase en cours
Voir PLAN.md et TASKS.md à la racine du dépôt.