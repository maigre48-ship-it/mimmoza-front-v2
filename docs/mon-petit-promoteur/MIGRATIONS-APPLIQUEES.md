# Registre des migrations appliquées en production HORS `db push`

Créé par MENAGE-1 le 09/12/2026, mis à jour par MENAGE-1B le 10/12/2026 (MEP 16 et 17) puis par l'intégration 19 le 10/12/2026 (MEP-18 et MENAGE-1) et par l'intégration 23 le 12/12/2026 (DVF-IMPORT-A2, MEP-22), puis par ALIGNE-MIGRATIONS-1 le 16/12/2026 (DVF-SUITE-1 M2, M5, M6
et INSEE-POP-2, nuit du 15 au 16/12/2026), puis par MENAGE-3 le 17/12/2026 (marquage de SECURITE-DEFINER-1,
SECU-APPORTEUR-1 étapes 1 et 2, MENAGE-2 et du tableau de bord des missions), puis par PLANS-MOTEUR-2 le 17/12/2026
(MEP 50 : MISSION-SUITE-1 lot 1 et MENAGE-3), puis par SECU-ADMIN-1 le 17/12/2026 (MEP 51 : RLS-PERF-1), puis par ADMIN-UI-1 le 17/12/2026 (SECU-ADMIN-1,
FACTURES-ADMIN-1, RLS-PERF-2).
Projet Supabase `fwvrqngbafqdaekbdfnm`.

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

## Mise en production n° 18 et MENAGE-1 — 10/12/2026 (éditeur SQL)

| Étape | Fichier (`supabase/migrations_a_decider/`) | Empreinte SHA-256 avant marquage (12 car.) | Retour arrière | Preuve en base (10/12/2026, lecture seule) |
|---|---|---|---|---|
| MEP-18, 5 | `20261209120000_bd1_mission_module_attendre.sql` | `071e4c91a4ac` | `….rollback.sql` | fonction `public.mission_module_attendre(uuid, text)` présente ; EXECUTE : `service_role` oui, `anon` et `authenticated` non ; 0 module en `attente_utilisateur` au moment de l'application |
| MENAGE-1 | `20261209090000_menage1_packs_jetons_2026_12_b.sql` | `f6875071adbc` | `….rollback.sql` | 4 packs actifs en `2026-12-b`, jetons et prix inchangés (200/20,00 ; 1000/95,00 ; 2500/225,00 ; 5000/425,00) ; 6 anciens packs sans version, inchangés |
| MENAGE-1 | `20261209090100_menage1_devis_novembre_expires.sql` | `065dcba10636` | `….rollback.sql` | 0 devis de novembre ouvert ; 5 missions `annulee` avec le texte MENAGE-1, 0 jeton ; 5 événements `devis → annulee` ; contrôle financier inchangé (1 219 transactions, 15 705 jetons, 605 réservations) |

Empreintes : `git show 902f1478:supabase/migrations_a_decider/<fichier> | sha256sum` (bd1) et
`git show 34deb531:supabase/migrations_a_decider/<fichier> | sha256sum` (MENAGE-1), fichiers avant marquage.

**Incident d'encodage (MENAGE-1, devis)** : le fichier avait été copié par `git show … | Set-Clipboard`, qui fait passer
le texte par l'encodage de la console Windows. Le texte de clôture a donc été écrit mal encodé (« expir├® »). Corrigé
le 10/12/2026 par un `update` de `agent_missions.erreur` (5 lignes) ; les 5 lignes de `job_evenements` gardent le texte
mal encodé (l'historique est protégé par `_job_evenements_figer`, sans conséquence fonctionnelle).
**Règle** : copier un fichier SQL vers le presse-papiers TOUJOURS par
`Get-Content -Raw -Encoding UTF8 <fichier> | Set-Clipboard`, jamais par `git show … | Set-Clipboard`.

## Maquette 3D — 11/12/2026 (éditeur SQL, hors plan de mise en production)

| Étape | Fichier (`supabase/migrations_a_decider/`) | Empreinte SHA-256 avant marquage (12 car.) | Retour arrière | Preuve en base (11/12/2026, lecture seule) |
|---|---|---|---|---|
| MAQUETTE-EXPORT | `20261211120000_maquettes_bucket.sql` | `3854bc1fe21c` | `….rollback.sql` | bucket `maquettes` privé, 104 857 600 octets, `model/gltf-binary` et `application/json` ; 3 politiques `maquettes_delete/insert/select_proprietaire` sur `storage.objects` ; bucket `visites` inchangé (public, 20 Mo, json/jpeg/png/webp) |
| MAQUETTE-SAUVEGARDE | `20261211140000_maquettes_3d_amenagement.sql` | `dd95756c81d6` | `….rollback.sql` | table `public.maquettes_3d` présente, RLS active, 4 politiques propriétaire, `anon` sans droit, contrainte unique `(user_id, cle)` |

Empreintes : `sha256sum` des fichiers du 11/12/2026 avant l'ajout des 3 lignes de marquage. Le bucket a été appliqué par
l'outil SQL de Supabase (MCP `execute_sql`, même contenu que le fichier), la table par Albé dans l'éditeur SQL.

## Tarifs modifiables depuis l'administration — 11/12/2026 (éditeur SQL, Albé)

| Étape | Fichier (`supabase/migrations_a_decider/`) | Empreinte SHA-256 avant marquage (12 car.) | Retour arrière | Preuve en base (11/12/2026, lecture seule) |
|---|---|---|---|---|
| TARIFS-ADMIN | `20261211145000_tarifs_admin.sql` | `721bba5926bd` | `….rollback.sql` | table `billing_grille_journal`, fonction `billing_publier_grille(text, text, jsonb, text, uuid, jsonb)` présentes ; contrainte `billing_catalogue_genre_check` avec `abonnement` et `parametre` |
| GRILLE-2026-12-c | `20261211150000_grille_2026_12_c_film_149.sql` | `d40b844ea072` | `….rollback.sql` | version `2026-12-c` ACTIVE, empreinte `a52c885a` (= code), 63 lignes dont 12 abonnements / paramètres, créée le 11/12/2026 à 13 h 14 ; 2026-12-a et 2026-12-b inactives |

Fonctions déployées le 11/12/2026 (13 h 14 – 14 h 15) : admin-tarifs-v1, copilot-chat, commande-image-v1, facade-ai-render,
studio-ai, export-report-v1, rendu-travaux-v1, stream-estate-ingest-v1. `stripe-webhook` NON déployée (jamais déployée en
production ; Stripe pas branché) — son `deno.json` vide a été remplacé par `{}`. Désormais, une grille publiée depuis
Administration › Tarifs n'a PAS de fichier de migration : elle est tracée dans `billing_grille_journal`.

## DVF-IMPORT-A2 — 10 au 12/12/2026 (éditeur SQL, Albé, hors plan de mise en production)

| Étape | Fichier (`supabase/migrations_a_decider/`, branche `dvf-import-a` 93e9c0c2) | Empreinte SHA-256 avant marquage (12 car.) | Retour arrière | Preuve en base (12/12/2026, lecture seule) |
|---|---|---|---|---|
| M1 (10/12/2026) | `20261211100000_dvf_a2_m1_droits_et_table_2025_s1b.sql` | `ced7aa6d82e0` | `….rollback.sql` | droits (lecture authentifiée de `dvf_2025_s2`, plus d'écriture anon / authenticated sur `dvf_2025_s1` et `dvf_2025_s2`) + table neuve `dvf_2025_s1b`, importée depuis le fichier DGFiP (contrôle : `….controle-import.sql`) ; elle est devenue `dvf_2025_s1` à M3 |
| M2 (11/12/2026) | `20261211100100_dvf_a2_m2_table_2026_s1.sql` | `9963cbff3ac9` | `….rollback.sql` | table `dvf_2026_s1` et vue `dvf_2026_s1_typed` présentes, importées (dernière vente de la vue `dvf` : 30/06/2026) |
| M3 (avant le 12/12/2026 09:00) | `20261211100200_dvf_a2_m3_bascule_s1_et_vues.sql` | `9dbccb8d1891` | `….rollback.sql` | bascule `dvf_2025_s1` → `dvf_2025_s1_ancienne`, `dvf_2025_s1b` → `dvf_2025_s1`, vues `dvf` / `dvf_all` sur 3 semestres ; vérifiée le 12/12/2026 : `dvf_2025_s1` = 1 720 824 lignes ; `dvf_2025_s1_ancienne` conservée (2 376 905 lignes, 403 Mo) ; vue `dvf` = 3 semestres, dernière vente 30/06/2026 ; Paris 16e, S1 2025 = 3 821 |

Empreintes : `git show 93e9c0c2:supabase/migrations_a_decider/<fichier> | sha256sum` (fichiers LF, sans marquage).
Fichiers entrés dans le dépôt à la MEP 34 (fusion de `dvf-suite-1`, qui contient `dvf-import-a`, INTEG-34, 15/12/2026) ;
les 3 lignes de marquage `-- [APPLIQUÉE EN PRODUCTION] … NE PAS RÉAPPLIQUER.` ont été ajoutées en tête de M1, M2 et M3
à ce moment (règle 2) ; les empreintes ci-dessus restent celles d'AVANT marquage.
**M4 `20261211100300_dvf_a2_m4_suppression_s1_ancienne.sql` : NON appliquée — à décider, irréversible** (suppression
de `dvf_2025_s1_ancienne`, 403 Mo) ; voir ci-dessous.

## Mise en production n° 22 — 12/12/2026
Aucune migration (site `1333ad25`). bpe-proxy v135 (branche `bpe-proxy-1`, 8d98ec5d) : aucune migration non plus
(lecture de la table existante `bpe_equipements`).

## Sécurité et DVF-SUITE-1 — 12/12/2026 après-midi (éditeur SQL, Albé, conversation « Intégration 5 »)

| Migration | Fichier (`supabase/migrations_a_decider/`) | Empreinte SHA-256 (12 car.) | Retour arrière | Preuve en base (12/12/2026, lecture seule) |
|---|---|---|---|---|
| SECU-APPORTEUR-1 étape 1 | `20261212220000_secu_apporteur_1.sql` (branche `secu-apporteur-1` 5279a956, fusionnée en MEP 30) | `2dc538138443` | `20261212220000_secu_apporteur_1_rollback.sql` (section étape 1) | politiques `apporteur_deals_select` / `_update` = `((auth.uid() = user_id) OR (auth.uid() = transmis_a))`, plus de clause `depose` ; `own_unlocks_insert` supprimée ; vue `v_apporteur_deals_pool` en `security_invoker=false,security_barrier=true` (définition inchangée, md5 e5c5b04a…), anon retiré, authenticated = r ; fonctions `rattacher_etude_apporteur_deal(uuid,text,boolean)` et `refuser_apporteur_deal(uuid)` présentes (SECURITY DEFINER, search_path vide) |
| DVF-SUITE-1 M1 (13 h 19) | `20261212090000_dvf_s1_m1_fraicheur_et_aides.sql` (branche `dvf-suite-1` 6f5f4a88, NON fusionnée) | — | `….rollback.sql` | table `dvf_fraicheur` (date_max 2026-06-30), fonctions `dvf_date_max()` et `dvf_code_insee_vers_dvf()` (64065 → (64,65) ; 2A004 → (2A,4) ; 97411 → (974,11)), table `dvf_suite_1_sauvegarde_fonctions` |
| DVF-SUITE-1 M3 (13 h 20) | `20261212090200_dvf_s1_m3_comparables_estimation.sql` (même branche) | — | `….rollback.sql` (définitions d'origine sauvegardées dans `dvf_suite_1_sauvegarde_fonctions`) | `get_dvf_estimate_v3` et `get_dvf_comps_v1` sur la vue `dvf` (3 semestres), fenêtre ancrée sur la dernière vente ; 12 mois appartement : Paris 16e 2 722 ventes, Ascain 41, Saint-Denis 974 1 020, Aix 2 051 |

Fichiers DVF-SUITE-1 entrés dans le dépôt à la MEP 34 (INTEG-34, 15/12/2026) : marquage ajouté en tête de M1 et M3
(règle 2). SECU-APPORTEUR-1 étape 1 : marquage ajouté par MENAGE-3 le 17/12/2026 (le fichier portait encore
« À DÉCIDER. NON APPLIQUÉE. ») ; preuve revérifiée le 17/12/2026 (politiques, vue `security_invoker=false,security_barrier=true`,
ACL `{postgres, service_role, authenticated=r}`, `own_unlocks_insert` absente). M2, M4, M5 et M6 restent **à décider, non appliquées** (voir ci-dessous).
SECU-APPORTEUR-1 étape 2 et SECURITE-DEFINER-1 : appliquées le 14/12/2026 (voir « Mise en production n° 30 »).

## Mises en production n° 23 à 29 — 12 au 14/12/2026
Aucune migration (sites jusqu'à `1d7ffa5e`).

## Mise en production n° 30 — 14/12/2026 (éditeur SQL, Albé, `PLAN-MEP-30.md` étapes 4 et 5)

| Migration | Fichier (`supabase/migrations_a_decider/`) | Retour arrière | Preuve en base (14/12/2026, lecture seule) |
|---|---|---|---|
| SECURITE-DEFINER-1 (≈ 16 h 10) | `20261212200000_securite_definer_1.sql` | `20261212200000_securite_definer_1_rollback.sql` | sur les 24 surcharges des 21 fonctions visées, seules restent exécutables par le navigateur `_revue_est_proprietaire(uuid)` (authenticated, voulu : liens de revue) et `plu_get_for_parcelle_any(text,text)` (surcharge non visée, non DEFINER) ; service_role garde l'accès partout |
| SECU-APPORTEUR-1 étape 2 (≈ 16 h 11) | `20261212220100_secu_apporteur_1_etape2.sql` | section « ÉTAPE 2 » de `20261212220000_secu_apporteur_1_rollback.sql` | `apporteur_deals_update` = `(auth.uid() = user_id)` en USING et en WITH CHECK |

Marquage (règle 2) ajouté par MENAGE-3 le 17/12/2026 : les deux fichiers portaient encore « À DÉCIDER — NON APPLIQUÉE ».
Empreintes SHA-256 avant marquage (12 car.) : `securite_definer_1.sql` `34ea7bdc2490`, `secu_apporteur_1_etape2.sql`
`60457de34322` (`git show a9c3ab91:supabase/migrations_a_decider/<fichier> | sha256sum`). Preuve revérifiée le 17/12/2026
(lecture seule) : les 22 surcharges retirées au navigateur (§ 1 du fichier) sont toutes en `{postgres=X, service_role=X}`
(ni anon ni authenticated) ; `_revue_est_proprietaire(uuid)` = authenticated sans anon (voulu) ;
corps de `spend_credits`, `apply_token_ledger_entry`, `moteur_job_avancer` = md5 du fichier (fin de ligne CRLF) :
`1aacb5b5…`, `62859999…`, `e4bddaa9…` ; `apporteur_deals_update` = `(auth.uid() = user_id)` / `(auth.uid() = user_id)`.

## DVF-SUITE-1 et INSEE-POP-2 — nuit du 15 au 16/12/2026 (éditeur SQL, Albé ; inscrit par ALIGNE-MIGRATIONS-1)

| Migration | Fichier (`supabase/migrations_a_decider/`) | Retour arrière | Preuve en base (16/12/2026, lecture seule) |
|---|---|---|---|
| DVF-SUITE-1 M2 (**version modifiée**) | `20261212090100_dvf_s1_m2_stats_commune_departement.sql` | `….rollback.sql` | les deux signatures de `get_dvf_market_stats_commune` présentes, SECURITY DEFINER, ACL `{postgres=X/postgres,service_role=X/postgres}` (ni authenticated ni anon). Modification à l'application : la nouvelle surcharge `(text, text, integer, text)` reçoit `revoke … from authenticated` + `grant execute … to service_role` au lieu de `grant execute … to authenticated, service_role` (sinon elle aurait rouvert au navigateur ce que SECURITY-DEFINER-1 a fermé le 14/12/2026). Le dépôt porte désormais la version appliquée |
| DVF-SUITE-1 M5 | `20261212090400_dvf_s1_m5_depcom_v1.sql` | `….rollback.sql` | `dvf_market_kpis_depcom_v1` et `dvf_market_trend_depcom_v1` : version DVF-SUITE-1 en place |
| DVF-SUITE-1 M6 (en 8 blocs) | `20261212090500_dvf_s1_m6_prix_m2_reconstruction.sql` | `….rollback.sql` | `dvf_prix_m2` reconstruite = 1 536 323 lignes ; `dvf_prix_m2_ancienne` conservée |
| INSEE-POP-2 (**version modifiée**) | `20261212210000_insee_pop2_evolution_population.sql` (après import par `scripts/insee/importer-populations.mjs`) | `….rollback.sql` | `insee_pop_historique` = 628 254 lignes ; `insee_socioeco_communes` : 34 831 communes renseignées sur 34 930 ; Ascain (64065) `evolution_population_5y` = +9,14 % ; `get_population_trend` = version INSEE-POP-2, ACL `{postgres=X/postgres,service_role=X/postgres}`. Modification à l'application : le contrôle final (section 8) attend « service_role seul, ni authenticated ni anon » au lieu de « authenticated et service_role » |

**DVF-SUITE-1 M4 `20261212090300_dvf_s1_m4_stats_code_postal.sql` : NON appliquée, par décision** (`get_dvf_stats` sans
la version DVF-SUITE-1 au 16/12/2026). Elle reste dans la liste ci-dessous.
Les 3 lignes de marquage ont été ajoutées en tête de M2, M5, M6 et INSEE-POP-2 (règle 2). Pas d'empreinte relevée :
pour retrouver le texte d'avant marquage, `git show d499e9aa:supabase/migrations_a_decider/<fichier>` (M2 et
INSEE-POP-2 : version d'AVANT la modification des droits).

## Constats MENAGE-3 du 17/12/2026 — appliquées sans trace (éditeur SQL, date exacte inconnue)

Relevé en lecture seule le 17/12/2026 : le corps de la fonction en base (`md5(pg_proc.prosrc)`) est **identique** à celui
du fichier (fin de ligne CRLF, donc copié depuis le poste Windows), et l'ACL est celle du fichier. Aucune trace d'application
dans les journaux du dépôt : ALIGNE-MIGRATIONS-1 (16/12/2026) donnait MENAGE-2 « non appliquée », TOUT-EN-LIGNE-1 (15/12/2026)
donnait le tableau de bord « non appliqué ». Marquage (règle 2) ajouté par MENAGE-3.

| Migration | Fichier (`supabase/migrations_a_decider/`) | Empreinte SHA-256 avant marquage (12 car.) | Retour arrière | Preuve en base (17/12/2026, lecture seule) |
|---|---|---|---|---|
| MENAGE-2 lot 1 (entre le 16 et le 17/12/2026) | `20261215180000_menage2_admin_adjust_copilot_credits.sql` | `f3ab4fd7f95d` | `…_rollback.sql` | `admin_adjust_copilot_credits(uuid,integer,text)` : md5 `6ff06d28…` = fichier ; écrit dans `credit_accounts` ; ACL `{postgres, authenticated, service_role}` (voulu : écran d'administration, garde admin dans la fonction) |
| MENAGE-2 lot 1 (idem) | `20261215180100_menage2_admin_copilot_soldes_reels.sql` | `e6bfe96f38ed` | `…_rollback.sql` | `admin_copilot_users()` md5 `6ea12888…`, `admin_copilot_stats()` md5 `0c4e76e1…` = fichier ; lisent `credit_accounts` ; ACL `{postgres, authenticated, service_role}` |
| MISSION-CHAT-1 (entre le 15 et le 17/12/2026) | `20261212120000_admin_missions_carte_tableau_bord.sql` | `e854256cfe99` | `…_rollback.sql` | `admin_missions_carte_tableau_bord(timestamptz)` présente, md5 `2b6c270a…` = fichier, `search_path=public, pg_temp`, ACL `{postgres, authenticated, service_role}` (garde `is_current_user_admin()`) |

Vérifiées **non appliquées** le 17/12/2026 (objet absent) : PA-1 (`mission-carte-avancer` absente de `cron.job`),
BILAN-BASE-1 (`promoteur_bilan_etudes` absente), FILM-MISSION-1 (`studio_jobs_cle_mission_uidx` absent), IMAGES-MISSION-1
(`mission_module_terminer_vues` absente), STRIPE-TARIFS-1 / STRIPE-SERVICE-1 (`billing_stripe_synchro`,
`billing_stripe_mouvements`, `billing_abonnements_famille` absentes), GRILLE-UNIQUE-1 (`2026-12-h` absente).
**Attention `20261210120000_offre_grille_2026_12_d.sql`** : une version `2026-12-d` EXISTE en base (empreinte `9437faad`,
15/12/2026 16 h 50), mais elle a été publiée depuis Administration › Tarifs (`billing_grille_journal` n° 1 : M07 ouvert),
PAS par ce fichier. Le fichier n'est donc pas marqué, mais il ne peut plus être appliqué tel quel (le nom `2026-12-d` est
pris). Grille active au 17/12/2026 : `2026-12-i` (`ffabbe20`, publiée depuis l'administration le 15/12/2026 à 20 h 34).

## Mise en production n° 50 — 17/12/2026 (éditeur SQL, Albé ; inscrit par PLANS-MOTEUR-2)

Appliquées une à une par l'éditeur SQL (fichiers extraits de `mep-50` par `git show`), dans l'ordre ci-dessous ; preuve
relevée par l'orchestrateur puis revérifiée en lecture seule par PLANS-MOTEUR-2 le 17/12/2026. Les 3 lignes de marquage
ont été ajoutées en tête des trois fichiers (règle 2, fin de ligne LF).

| Ordre | Migration | Fichier (`supabase/migrations_a_decider/`) | Empreinte SHA-256 avant marquage (12 car.) | Retour arrière | Preuve en base (17/12/2026, lecture seule) |
|---|---|---|---|---|---|
| 1 | MISSION-SUITE-1 lot 1 (« M13 sans M06 ») | `20261217120000_mission_suite1_demarrer_sans_amont.sql` | `149664b348a3` | `20261217120000_mission_suite1_demarrer_sans_amont.rollback.sql` (copilot-chat retombe alors sur « M13 retiré et remboursé ») | `mission_module_demarrer_sans_amont(p_module_id uuid, p_amont text, p_job_type text, p_job_id uuid)` présente, ACL `{postgres=X/postgres,service_role=X/postgres}` (service_role seul, ni authenticated ni anon) |
| 2 | MENAGE-3 purge de l'historique cron | `20261217100000_menage3_purge_cron_historique.sql` | `68f2c0195c9a` | `20261217100000_menage3_purge_cron_historique_rollback.sql` | `cron.job` : `menage3-purge-historique-cron`, jobid **11**, `23 4 * * *` |
| 3 | MENAGE-3 index de clés étrangères | `20261217100100_menage3_index_cles_etrangeres.sql` | `9e2b8e128b2b` | `20261217100100_menage3_index_cles_etrangeres_rollback.sql` | `mobility_stops_dataset_id_idx`, `copilot_tool_calls_message_id_idx`, `copilot_tool_calls_user_id_idx` présents, `indisvalid = true` |

L'interrupteur `COPILOT_MISSION_M13_SANS_M06` (MISSION-SUITE-1) reste à allumer séparément : la fonction seule ne change rien.

## Mise en production n° 51 — 17/12/2026 (éditeur SQL, Albé ; inscrit par SECU-ADMIN-1)

| Migration | Fichier (`supabase/migrations_a_decider/`) | Empreinte SHA-256 avant marquage (12 car.) | Retour arrière | Preuve en base (17/12/2026, lecture seule) |
|---|---|---|---|---|
| RLS-PERF-1 (auth.uid() calculé une fois par requête, 125 politiques) — appliquée vers 15 h 03 | `20261217140000_rls_perf_1_initplan.sql` | `e9a96d3dea20` | `20261217140000_rls_perf_1_initplan_rollback.sql` (**réécrit le 17/12/2026 en UN bloc DO**, sans table temporaire, même effet, mêmes gardes) | vérification « réécrite \| 125 », 325 politiques dans `public` ; relu par SECU-ADMIN-1 vers 15 h 15 : les politiques de `admin_users`, `invoices`, `credit_accounts`… sont au format `( SELECT auth.uid() AS uid)` |

**Incident à retenir** : l'éditeur SQL a renvoyé `relation "rls_perf_1_attendu" does not exist` : la table temporaire
« on commit drop » créée par une instruction n'était plus visible dans l'instruction suivante. L'état final est
pourtant bien « réécrite | 125 ». **Règle depuis** : chaque migration et chaque retour arrière = UN SEUL bloc
`do $$ … $$;` (données en VALUES dans le bloc, gardes, changements et contrôle final dans le même bloc), et chaque
`.verification.sql` = UNE seule requête (l'éditeur n'affiche que le dernier résultat).

## SECU-ADMIN-1, FACTURES-ADMIN-1, RLS-PERF-2 — 17/12/2026 vers 15 h 30 (éditeur SQL, Albé ; inscrit par ADMIN-UI-1)

Appliquées par l'éditeur SQL (fichiers de la branche `secu-admin-1`, commit `d371e2f4`), chacune en UN bloc DO avec son
contrôle final ; « Success » confirmé par Albé. Preuve relevée en base par l'orchestrateur le 17/12/2026 à 15 h 33
(lecture seule). Les 3 lignes de marquage ont été ajoutées en tête des trois fichiers (règle 2, fin de ligne LF).

| Ordre | Migration | Fichier (`supabase/migrations_a_decider/`) | Empreinte SHA-256 avant marquage (12 car.) | Retour arrière | Preuve en base (17/12/2026, 15 h 33, lecture seule) |
|---|---|---|---|---|---|
| 1 | SECU-ADMIN-1 (`admin_users` en lecture seule pour le site) | `20261217150000_secu_admin_1_admin_users.sql` | `d56fda697746` | `20261217150000_secu_admin_1_admin_users_rollback.sql` | `admin_users` : **1 politique** (`admin_users_select_self_or_admin`) ; `authenticated` **sans UPDATE** (ni INSERT ni DELETE) sur `admin_users` |
| 2 | FACTURES-ADMIN-1 (règle administrateur stricte) | `20261217150100_factures_admin_1_regle_stricte.sql` | `2252b1133d45` | `20261217150100_factures_admin_1_regle_stricte_rollback.sql` | **0 politique « admin full … »** ; **8 politiques** sur `invoices`, `invoice_lines`, `quotes`, `quote_lines` |
| 3 | RLS-PERF-2 (doublons exacts) | `20261217150200_rls_perf_2_doublons.sql` | `3c0d3505e42e` | `20261217150200_rls_perf_2_doublons_rollback.sql` | **0 doublon** restant |

Totaux après les trois : **303 politiques** dans `public` (325 − 12 − 4 − 6) ; conseiller Supabase
`multiple_permissive_policies` **24** alertes (72 avant), `auth_rls_initplan` **0**.

Côté site (ADMIN-UI-1, même jour) : bouton « Bloquer / Débloquer » retiré de l'écran Utilisateurs et code mort
d'`adminStorage.ts` qui écrivait dans `admin_users` supprimé ; un test vérifie qu'aucun fichier de `src/` n'écrit plus
dans `admin_users`. Pour bloquer un administrateur : `update public.admin_users set is_active = false where email = '…';`
dans l'éditeur SQL (service_role).

## Migrations à décider, pas encore appliquées (pour mémoire, ne pas marquer)
- `20261208230000_insee_pop1_evolution_population.*` (INSEE-POP-1, MEP-17 étape 7 facultative) : non appliquée ;
  **à ne plus appliquer telle quelle** — la colonne `evolution_population_5y` a été alimentée par INSEE-POP-2 dans la
  nuit du 15 au 16/12/2026 (ci-dessus).
- `20261211100300_dvf_a2_m4_suppression_s1_ancienne.*` (DVF-IMPORT-A2, branche `dvf-import-a`) : suppression de
  l'ancienne table `dvf_2025_s1_ancienne` (2 376 905 lignes, 403 Mo) ; **à décider, irréversible**.
- `20261212090300_dvf_s1_m4_…` (DVF-SUITE-1, entré à la MEP 34) : **non appliquée par décision** (nuit du 15 au
  16/12/2026). M2, M5 et M6 sont appliquées (voir ci-dessus).
- (MENAGE-3 `20261217100000_…` et `20261217100100_…`, MISSION-SUITE-1 `20261217120000_…` : appliquées le 17/12/2026,
  voir « Mise en production n° 50 » ci-dessus.)
- (SECU-ADMIN-1 `20261217150000_…`, FACTURES-ADMIN-1 `20261217150100_…`, RLS-PERF-2 `20261217150200_…` : appliquées
  le 17/12/2026 vers 15 h 30, voir la section ci-dessus.)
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
