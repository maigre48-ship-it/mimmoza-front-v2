# Registre des migrations appliquées en production HORS `db push`

Créé par MENAGE-1 le 09/12/2026, mis à jour par MENAGE-1B le 10/12/2026 (MEP 16 et 17). Projet Supabase `fwvrqngbafqdaekbdfnm`.

## Pourquoi ce registre
Les migrations de Mimmoza sont appliquées **à la main, par l'éditeur SQL de Supabase**, une à une, avec leur
vérification AVANT / APRÈS. On n'utilise **jamais** `supabase db push`.

La table `supabase_migrations.schema_migrations` ne sert donc pas de registre fiable :
- elle ne contient que les migrations passées par l'outil MCP `apply_migration` (89 lignes au 09/12/2026, la
  dernière étant `20261204070459 c2_options_chaine_rendus`), et sous l'**horodatage du jour d'application**, pas
  sous celui du nom de fichier du dépôt ;
- sur les 83 fichiers `.sql` de `supabase/migrations/`, **82 ont un horodatage absent** de
  `schema_migrations` (constat MENAGE-1, lecture seule). Un `db push` essaierait donc de les rejouer presque tous ;
- les migrations passées par l'éditeur SQL n'y figurent pas du tout.

Ce document est donc **le registre** des migrations appliquées par l'éditeur SQL. Chaque fichier listé ici porte en
tête la mention `-- [APPLIQUÉE EN PRODUCTION] … NE PAS RÉAPPLIQUER.`

## Règles
1. Une migration appliquée par l'éditeur SQL **reste** dans `supabase/migrations_a_decider/` : on ne la déplace pas
   vers `supabase/migrations/` (voir « Option écartée » ci-dessous).
2. Après application, on ajoute une ligne au tableau ci-dessous (date, MEP, étape, fichier, preuve en base) et les
   3 lignes de marquage en tête du fichier (même fin de ligne que le fichier : LF ou CRLF).
3. Ne jamais lancer `supabase db push` ni `supabase migration up` sur la production.

## Mise en production n° 14 — 08/12/2026 (éditeur SQL, `PLAN-MISE-EN-PRODUCTION-14.md`, étape 5)

| Étape | Fichier (`supabase/migrations_a_decider/`) | Empreinte SHA-256 avant marquage (12 car.) | Retour arrière | Preuve en base (09/12/2026, lecture seule) |
|---|---|---|---|---|
| 5.1 | `20261207120000_mc3_grille_2026_12_b.sql` | `7271189099eb` | `20261207120000_mc3_grille_2026_12_b_rollback.sql` | `billing_catalogue_versions` : `2026-12-a 0a393c07 false` ; `2026-12-b 99a1fa79 true` |
| 5.2 | `20261207160000_securite1_copilot_parcel_dossiers.sql` (CRLF) | `73d47f648298` | `….rollback.sql` | tables `copilot_parcel_dossiers` et `copilot_parcel_dossier_events` présentes |
| 5.3 | `20261207150000_audit1_balayage_reservations_copilot.sql` | `5c573ae9d7b0` | `….rollback.sql` | tâche cron `copilot-reservations-orphelines` `*/15 * * * *` |
| 5.4 | `20261207150100_audit1_index_doublons.sql` | `00ab8fb6a444` | `….rollback.sql` | index témoins `admin_users_email_idx`, `agent_missions_projet_idx`, `idx_api_cache_expires` absents |
| 5.5 | `20261207150200_audit1_bucket_visites_limite.sql` | `051a9ed3fafe` | `….rollback.sql` | bucket `visites` : `file_size_limit = 20971520` |
| 5.6 | `20261207150300_audit1_maires_rne_sans_anon.sql` | `a25057a77212` | `….rollback.sql` | `maires_rne` : aucun droit pour anon |
| 5.7 | `20261207170000_integ14_revoquer_truncate.sql` | `3d5988347a2c` | `….rollback.sql` | `sauvegardes_securite.integ14_truncate_avant` présente |

Vérifications associées : `VERIFICATIONS-audit1.sql`, `…securite1_copilot_parcel_dossiers.verification.sql`,
`…integ14_revoquer_truncate.verification.sql`.
L'empreinte est celle du fichier **avant** l'ajout des 3 lignes de marquage (commit ab40fb50) ; pour la recalculer :
`git show ab40fb50:supabase/migrations_a_decider/<fichier> | sha256sum`.

Note : la demande de MENAGE-1 parlait de « 8 fichiers » ; le plan n° 14 n'en applique que **7** (5.1 à 5.7). Les
autres fichiers du 07/12 sont des retours arrière ou des vérifications, jamais appliqués comme migrations.

## Mise en production n° 16 — 09/12/2026 (éditeur SQL, `PLAN-MISE-EN-PRODUCTION-16.md`, étape 5)

| Étape | Fichier (`supabase/migrations_a_decider/`) | Empreinte SHA-256 avant marquage (12 car.) | Retour arrière | Preuve en base (10/12/2026, lecture seule) |
|---|---|---|---|---|
| 5 | `20261208190000_deals1_defauts_anon_tables.sql` | `5f1975dc81b6` | `….rollback.sql` | `sauvegardes_securite.deals1_defauts_anon_avant` présente ; privilèges par défaut du rôle `postgres` sur les tables de `public` : plus aucun pour `anon` (`authenticated`, `service_role` inchangés) ; ceux de `supabase_admin` inchangés (hors de portée, comme prévu) |

## Mise en production n° 17 — 10/12/2026 matin (éditeur SQL, `PLAN-MISE-EN-PRODUCTION-17.md`, étapes 5 et 6)

| Étape | Fichier (`supabase/migrations_a_decider/`) | Empreinte SHA-256 avant marquage (12 car.) | Retour arrière | Preuve en base (10/12/2026, lecture seule) |
|---|---|---|---|---|
| 5 | `20261208200000_audit2_mark_dossier_events_sans_anon.sql` | `69dd145b1001` | `….rollback.sql` | `has_function_privilege('anon', 'public.mark_copilot_parcel_dossier_events_read(uuid)', 'EXECUTE') = false` |
| 6.1 | `20261208180000_deals1_marchand_deals.sql` | `cb1186b0b054` | `….rollback.sql` | table `public.marchand_deals` présente (vide au 10/12/2026) ; `VITE_DEALS_EN_BASE` reste éteint (décision d'Albé, n° 17 étape 6.5) |

Pour ces trois fichiers, l'empreinte est celle du fichier **avant** l'ajout des 3 lignes de marquage (MENAGE-1B ; fichiers
identiques à ceux de `902f1478`, MEP-18) : `git show 902f1478:supabase/migrations_a_decider/<fichier> | sha256sum`.

## En cours de décision (10/12/2026) — ne pas marquer tant qu'Albé n'a pas confirmé
- `20261209120000_bd1_mission_module_attendre.sql` (MEP-18, étape 5, FACULTATIVE) : décision en cours le 10/12/2026.
  **Constat MENAGE-1B (10/12/2026, lecture seule)** : la fonction `public.mission_module_attendre(uuid, text)` est
  **déjà présente** en base (`fonction présente = 1` ; EXECUTE : `service_role` oui, `anon` et `authenticated` non ;
  aucun module en `attente_utilisateur`). Si Albé confirme l'avoir appliquée, l'inscrire ici (MEP-18, étape 5) et la
  marquer ; sinon, chercher qui l'a créée avant toute autre action.

## Migrations à décider, pas encore appliquées (pour mémoire, ne pas marquer)
- `20261208230000_insee_pop1_evolution_population.*` (INSEE-POP-1, MEP-17 étape 7 facultative) : alimentation de
  `insee_socioeco_communes.evolution_population_5y` ; pas encore faite au 10/12/2026 (34 930 lignes, 0 renseignée).
- `20261209090000_menage1_packs_jetons_2026_12_b.sql`, `20261209090100_menage1_devis_novembre_expires.sql` (MENAGE-1).
- À inscrire ici, avec leur preuve, le jour où elles sont appliquées.

## Option écartée : déplacer les fichiers vers `supabase/migrations/`
- **Risque principal** : un fichier rangé dans `supabase/migrations/` sans ligne dans `schema_migrations` est
  considéré comme « à appliquer » par `db push` ou par une branche Supabase : il serait **rejoué**. Rejouer
  `mc3` échouerait au mieux (gel des grilles), rejouer `audit1_index_doublons` serait sans effet, mais rejouer
  `integ14_revoquer_truncate` ou `securite1` dans un autre ordre que celui du plan peut laisser un état différent.
- Pour le rendre sûr, il faudrait aussi insérer une ligne par fichier dans `supabase_migrations.schema_migrations`
  (écriture en base, sur une table de l'outillage) : décision à part, et elle ne règlerait pas les 82 autres écarts.
- Le déplacement casserait aussi des tests existants : `grille-2026-12-b.test.ts` exige qu'**aucun** fichier `mc3` ne
  soit dans `supabase/migrations/`, `catalogue-table.test.ts` exige qu'aucun fichier de `supabase/migrations/` ne
  cite la grille active (`'2026-12-b'`), et ces deux tests lisent `mc3` à son chemin actuel ; trois autres tests
  (`securiteP0`, `siteChaine2`, `modificationSolde`) refusent tout fichier `rollback` dans `supabase/migrations/`.
