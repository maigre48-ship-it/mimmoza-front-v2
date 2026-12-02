# Intégration 4 « Mimmoza — Mon petit promoteur » — journal de l'intégrateur n° 4

Lot INTEGRATION-4 : réunir les quatre lots de la nuit (CORRECTIFS-PROD, QUALITE-1, CONFIG-1 côté site ;
LECTURE-PLANS-3 côté Studio), corriger les bugs validés par Albé (B1 à B5), écrire la migration de sécurité (NON
appliquée), faire suivre le débit en jetons au modèle réel (décision d'Albé du 02/12, 07:19 heure de Paris), et produire
`PLAN-MISE-EN-PRODUCTION-4.md`. Périmètre gelé : intégration et corrections seulement.
Rien n'est poussé, déployé ni appliqué en base. Tous les interrupteurs restent éteints.

## 0. Fil de l'eau (UTC)

- 06:17-06:32 PC injoignable (« device not connected ») ; pendant l'attente, base `fwvrqngbafqdaekbdfnm` en LECTURE
  SEULE : `list_migrations`, `list_tables` (§ 7).
- 06:33 VM : 227 Mo libres sur `/sessions` (98 %), 2,1 Go sur `/` (`/tmp`). Travail dans le clone `/tmp/site` (objets
  partagés avec `mimmoza-front-v2\.git`) et son worktree de brouillon `/tmp/essai`.
- 06:36 Empreintes vérifiées dans le dépôt Windows : mpp-integration-3 98000b4b, correctifs-prod 5c66cd6e,
  qualite-1 7e737347, configurateur-mission ffea4ac4. `mpp-integration-4` n'existait pas.
- 06:37 Fusions `--no-ff` sur 98000b4b : correctifs-prod → ee3addee, qualite-1 → b7e90a34, configurateur-mission →
  995f0d48. **Aucun conflit** (fusion automatique de `copilot-chat/index.ts`, seul fichier commun aux trois lots).
- 06:38-06:49 Lecture des journaux (QUALITE-1 § 4 et § 6.4, CORRECTIFS-PROD, CONFIG-1) ; corrections B1-B5 ; débit
  par modèle réel (message de la coordination reçu pendant l'attente du PC) ; migration de sécurité ; tests nouveaux.
- 06:44 B4 : le test `snapshot` n° 5 ne mesurait PAS la borne de taille (voir § 2.4) ; jeu d'essai corrigé, listé § 6.
- 06:47 Migration de sécurité jouée sur une base PostgreSQL 16 JETABLE (bac à sable, rôles anon / authenticated /
  service_role simulés ; aucune base Supabase touchée) : application ×2 (idempotente), vérification, retour arrière ×2.
