# AGENT.md — Hospital Ticket App

## Règles
- Le code fait foi : lire le code avant d'affirmer quoi que ce soit, signaler tout écart avec la documentation.
- Phase d'implémentation : une seule tâche à la fois via /implement-task ; ne modifier que les fichiers de la tâche en cours.
- Ne jamais exposer de secrets (backend/.env) ; jamais de token ni de mot de passe dans les logs ou les réponses API (y compris le mot de passe saisi par l'admin pour un compte staff).
- Aucune donnée médicale n'est stockée. Les médecins ne sont pas des utilisateurs du système : ils n'ont ni compte ni accès ; les notes médicales restent sur papier.
- Le backend vérifie toujours les rôles et le périmètre de spécialité : masquer un lien n'est pas de la sécurité.

## Rôles et périmètres
- Rôles : `admin`, `staff`, `patient` (il n'existe pas de rôle « secrétaire principale » ni « secrétaire de spécialité » : tout le personnel est `staff`).
- `admin` : propriétaire de la clinique (médecin ou directeur). Accès complet : spécialités, médecins, staff, patients, rendez-vous.
- `staff` : possède `specialtyIds[]`. Clinique multi-spécialités (`ClinicConfig.specialtyMode = "multi"`) : voit uniquement les rendez-vous/patients de ses spécialités. Clinique à une seule spécialité (`"single"`) : voit tous les rendez-vous.
- `patient` : s'inscrit, réserve, reçoit son code-barres par email, consulte ses rendez-vous.
- Création du staff : l'admin saisit nom, email et mot de passe depuis l'application ; le staff se connecte immédiatement avec email + mot de passe. Pas d'invitation, pas de changement de mot de passe forcé, pas de modification manuelle en base. L'admin peut réinitialiser le mot de passe d'un staff ; le staff peut le changer volontairement.

## Conventions
- Erreurs API : `{ status: "fail", data: { title, code } }` via `fail(res, status, title, code)` ; `code` en UPPER_SNAKE_CASE.
- Frontend : `getApiError` traduit `code` → clé i18n (`ERROR_CODE_KEYS`), repli `STATUS_ERROR_KEYS`. Toute nouvelle erreur = un code + traductions fr/en/ar.
- i18n : fr/en/ar avec les mêmes clés ; RTL pour l'arabe ; propriétés CSS logiques.
- Email : trim + minuscules. Téléphone : E.164 (libphonenumber-js, pays par défaut TN).
- Anti-doublon : contrôle applicatif + index unique + gestion de E11000.
- Frontend : pas d'appel Axios dans les pages (api/ → hooks/ → pages/).
- Toute nouvelle dépendance doit être justifiée dans le plan.
- Le code-barres (QR + Code 128) est envoyé par email au patient après chaque réservation, y compris les rendez-vous de suivi ; l'échec d'envoi ne bloque jamais la réservation, et le code-barres reste toujours visible dans l'application.

## Contexte
Application web pour cliniques et hôpitaux privés (Tunisie / pays arabes) qui organise le flux des patients : réservation en ligne, ticket avec code-barres envoyé par email, scan à l'accueil (le patient passe à « présent »), et rendez-vous de suivi planifié par le staff après la consultation. L'admin gère spécialités, médecins, staff et patients ; chaque staff dispose de son propre tableau de bord limité à sa spécialité.

## Phase en cours
Voir PLAN.md à la racine du dépôt, l'index TASKS.md, le dossier tasks/ (un fichier par tâche, règles communes dans tasks/_global.md) et PROGRESS.md (état d'avancement).