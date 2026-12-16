# ALIGNE-MIGRATIONS-1 — le dépôt aligné sur les migrations appliquées dans la nuit du 15 au 16/12/2026

Branche `aligne-migrations-1`, partie de la production `d499e9aa`. 16/12/2026.
Projet Supabase `fwvrqngbafqdaekbdfnm`. **Aucune migration appliquée, rien poussé, rien déployé.** Base lue en lecture
seule (SELECT sur `pg_proc`, `has_function_privilege`, comptages).

## 1. Pourquoi
SECURITY-DEFINER-1 (`20261212200000_securite_definer_1.sql`, appliquée le 14/12/2026) a retiré EXECUTE à
`authenticated` (et `anon`, PUBLIC) sur des fonctions SECURITY DEFINER, désormais « service_role seul ». Deux
migrations écrites AVANT supposaient encore `authenticated` ; Albé les a modifiées au moment de les appliquer, cette
nuit. Le dépôt portait encore la version d'avant : il ne disait plus la vérité.

## 2. Constat en base (16/12/2026, lecture seule)

| Objet | Constat |
|---|---|
| `get_dvf_market_stats_commune(text,integer,text)` | SECURITY DEFINER, ACL `{postgres=X/postgres,service_role=X/postgres}` |
| `get_dvf_market_stats_commune(text,text,integer,text)` (surcharge M2) | SECURITY DEFINER, ACL `{postgres=X/postgres,service_role=X/postgres}` |
| `get_population_trend(character varying,integer)` | SECURITY DEFINER, version INSEE-POP-2, ACL `{postgres=X/postgres,service_role=X/postgres}` |
| `dvf_market_kpis_depcom_v1`, `dvf_market_trend_depcom_v1` | version DVF-SUITE-1 (M5 en place) |
| `dvf_prix_m2` | 1 536 323 lignes ; `dvf_prix_m2_ancienne` présente (M6 en place) |
| `get_dvf_stats(text,text)` | PAS la version DVF-SUITE-1 (M4 non appliquée) |
| `insee_pop_historique` | 628 254 lignes |
| `insee_socioeco_communes` | 34 930 lignes, 34 831 `evolution_population_5y` renseignées ; Ascain 64065 = 9,14 |
| `dvf_2025_s1_ancienne` | toujours présente (DVF-IMPORT-A2 M4 non appliquée) |

## 3. Modifications (AVANT / APRÈS)

Tous les fichiers sont en UTF-8, fins de ligne LF (inchangées).

### 3.1 `supabase/migrations_a_decider/20261212090100_dvf_s1_m2_stats_commune_departement.sql`

Droits de la nouvelle surcharge (section 3, fin) — texte de la version appliquée.

AVANT :
```sql
revoke all on function public.get_dvf_market_stats_commune(text, text, integer, text) from public;
revoke all on function public.get_dvf_market_stats_commune(text, text, integer, text) from anon;
grant execute on function public.get_dvf_market_stats_commune(text, text, integer, text) to authenticated, service_role;
```
APRÈS :
```sql
revoke all on function public.get_dvf_market_stats_commune(text, text, integer, text) from public;
revoke all on function public.get_dvf_market_stats_commune(text, text, integer, text) from anon;
revoke all on function public.get_dvf_market_stats_commune(text, text, integer, text) from authenticated;
grant execute on function public.get_dvf_market_stats_commune(text, text, integer, text) to service_role;
```
Le contrôle de la section 6 (« droits identiques entre ancienne et nouvelle signature ») reste juste : les deux
valent `{postgres=X/postgres,service_role=X/postgres}`.
NB : le commentaire d'en-tête (ligne « droits IDENTIQUES à l'existante (execute : postgres, authenticated,
service_role …) ») décrit l'état d'avant SECURITY-DEFINER-1 ; laissé tel quel (texte appliqué), la ligne de marquage
ci-dessous précise la vérité.

Marquage en tête (règle 2 du registre).

AVANT :
```sql
-- =============================================================================
-- DVF-SUITE-1 / M2 — get_dvf_market_stats_commune : département facultatif + code INSEE compris + fenêtre ancrée
```
APRÈS :
```sql
-- [APPLIQUÉE EN PRODUCTION] dans la nuit du 15 au 16/12/2026 (DVF-SUITE-1 M2, version MODIFIÉE : surcharge en service_role seul, cf. SECURITY-DEFINER-1, par l'éditeur SQL). NE PAS RÉAPPLIQUER.
-- Absente de supabase_migrations.schema_migrations ; laissée volontairement hors de supabase/migrations.
-- Registre : docs/mon-petit-promoteur/MIGRATIONS-APPLIQUEES.md (nuit du 15 au 16/12/2026). Jamais de db push.
-- =============================================================================
-- DVF-SUITE-1 / M2 — get_dvf_market_stats_commune : département facultatif + code INSEE compris + fenêtre ancrée
```

### 3.2 `supabase/migrations_a_decider/20261212090100_dvf_s1_m2_stats_commune_departement.verification.sql`

AVANT :
```sql
--   droits identiques sur les deux : {postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}
```
APRÈS :
```sql
--   droits identiques sur les deux : {postgres=X/postgres,service_role=X/postgres} — service_role seul, ni authenticated
--   ni anon (SECURITY-DEFINER-1 du 14/12/2026 ; vérifié en production le 16/12/2026, SECURITY DEFINER sur les deux)
```

### 3.3 `supabase/migrations_a_decider/20261212210000_insee_pop2_evolution_population.sql`

Section 7, commentaire.

AVANT :
```sql
-- 7. get_population_trend corrigée (même signature : CREATE OR REPLACE garde les droits — authenticated et
--    service_role, pas anon, cf. 20261022_durcissement_fonctions.sql).
```
APRÈS :
```sql
-- 7. get_population_trend corrigée (même signature : CREATE OR REPLACE garde les droits — service_role seul depuis
--    SECURITY-DEFINER-1 du 14/12/2026).
```

Section 8, contrôle final.

AVANT :
```sql
  if not has_function_privilege('authenticated', v_oid, 'execute')
     or not has_function_privilege('service_role', v_oid, 'execute')
     or has_function_privilege('anon', v_oid, 'execute') then
    raise exception 'INSEE-POP-2 : droits de get_population_trend modifiés (attendu : authenticated et service_role, pas anon) — tout est annulé';
```
APRÈS :
```sql
  -- Droits attendus depuis SECURITY-DEFINER-1 (14/12/2026) : service_role seul (ni authenticated, ni anon).
  if has_function_privilege('authenticated', v_oid, 'execute')
     or not has_function_privilege('service_role', v_oid, 'execute')
     or has_function_privilege('anon', v_oid, 'execute') then
    raise exception 'INSEE-POP-2 : droits de get_population_trend modifiés (attendu : service_role seul, ni authenticated ni anon) — tout est annulé';
```

Marquage en tête.

AVANT :
```sql
-- =============================================================================
-- INSEE-POP-2 — Alimentation de public.insee_socioeco_communes.evolution_population_5y
```
APRÈS :
```sql
-- [APPLIQUÉE EN PRODUCTION] dans la nuit du 15 au 16/12/2026 (INSEE-POP-2, après import de 628 254 lignes, version MODIFIÉE : contrôle des droits service_role seul, par l'éditeur SQL). NE PAS RÉAPPLIQUER.
-- Absente de supabase_migrations.schema_migrations ; laissée volontairement hors de supabase/migrations.
-- Registre : docs/mon-petit-promoteur/MIGRATIONS-APPLIQUEES.md (nuit du 15 au 16/12/2026). Jamais de db push.
-- =============================================================================
-- INSEE-POP-2 — Alimentation de public.insee_socioeco_communes.evolution_population_5y
```

### 3.4 `supabase/migrations_a_decider/20261212210000_insee_pop2_evolution_population.verification.sql`

Bloc 6 (lecture seule) : attendu écrit, colonne `service_role_execute` ajoutée.

AVANT :
```sql
-- 6. get_population_trend : version en place et droits
select position('INSEE-POP-2' in p.prosrc) > 0                         as version_insee_pop2,
       md5(replace(p.prosrc, chr(13), '')) = '92456a0dc9e9218b87214f8a9d0babb4' as version_origine,
       has_function_privilege('authenticated', p.oid, 'execute')         as authenticated_execute,
       has_function_privilege('anon', p.oid, 'execute')                  as anon_execute
```
APRÈS :
```sql
-- 6. get_population_trend : version en place et droits
--    Droits attendus depuis SECURITY-DEFINER-1 (14/12/2026) : service_role seul —
--    authenticated_execute = false, service_role_execute = true, anon_execute = false.
select position('INSEE-POP-2' in p.prosrc) > 0                         as version_insee_pop2,
       md5(replace(p.prosrc, chr(13), '')) = '92456a0dc9e9218b87214f8a9d0babb4' as version_origine,
       has_function_privilege('authenticated', p.oid, 'execute')         as authenticated_execute,
       has_function_privilege('service_role', p.oid, 'execute')          as service_role_execute,
       has_function_privilege('anon', p.oid, 'execute')                  as anon_execute
```

### 3.5 Marquage de M5 et M6 (aucune autre modification)

`20261212090400_dvf_s1_m5_depcom_v1.sql` — AVANT : la 1re ligne était `-- ====…`. APRÈS :
```sql
-- [APPLIQUÉE EN PRODUCTION] dans la nuit du 15 au 16/12/2026 (DVF-SUITE-1 M5, par l'éditeur SQL). NE PAS RÉAPPLIQUER.
-- Absente de supabase_migrations.schema_migrations ; laissée volontairement hors de supabase/migrations.
-- Registre : docs/mon-petit-promoteur/MIGRATIONS-APPLIQUEES.md (nuit du 15 au 16/12/2026). Jamais de db push.
```
`20261212090500_dvf_s1_m6_prix_m2_reconstruction.sql` — même chose, 1re ligne :
```sql
-- [APPLIQUÉE EN PRODUCTION] dans la nuit du 15 au 16/12/2026 (DVF-SUITE-1 M6, en 8 blocs, par l'éditeur SQL). NE PAS RÉAPPLIQUER.
```

### 3.6 `docs/mon-petit-promoteur/MIGRATIONS-APPLIQUEES.md`
- En-tête : mention de la mise à jour ALIGNE-MIGRATIONS-1 du 16/12/2026.
- Nouvelle section « DVF-SUITE-1 et INSEE-POP-2 — nuit du 15 au 16/12/2026 » : M2 (modifiée), M5, M6 (en 8 blocs),
  INSEE-POP-2 (import 628 254 lignes puis migration ; 34 831 / 34 930 communes ; Ascain +9,14 %), avec la preuve en
  base ; **M4 NON appliquée par décision**.
- Liste « à décider » : M2, M5, M6 et INSEE-POP-2 retirées ; M4 reste (« non appliquée par décision ») ;
  INSEE-POP-1 notée « à ne plus appliquer telle quelle » (colonne déjà alimentée par INSEE-POP-2).

## 4. Migrations NON appliquées à revoir avant application

Recherche : noms des 26 fonctions de `20261212200000_securite_definer_1.sql` (22 restreintes à service_role,
`_revue_est_proprietaire`, et les 3 gardées) croisés avec `authenticated` / `grant` / `has_function_privilege` dans
`supabase/migrations_a_decider/` (sous-dossier `essai/` compris).

| Fichier | Problème | Gravité |
|---|---|---|
| `20261212210000_insee_pop2_evolution_population_rollback.sql` (retour arrière, non appliqué) | contrôle final : `if not has_function_privilege('authenticated', v_oid, 'execute') or … then raise exception …` → **le retour arrière échouerait** (et annulerait tout) puisque `authenticated` n'a plus EXECUTE. À corriger avant tout usage (attendre service_role seul) | **à revoir avant application** |
| `20261212090100_dvf_s1_m2_stats_commune_departement.rollback.sql` (non appliqué) | rejoue les 2 définitions sauvegardées (CREATE OR REPLACE, ACL conservée), vérifie leur md5 APRÈS restauration, supprime la surcharge ; aucun `grant`, aucun contrôle sur `authenticated` : ne rouvre rien au navigateur | non bloquant (relu) |

Autres fichiers non appliqués qui citent `authenticated` sur des fonctions SECURITY DEFINER, mais **hors** de la liste
SECURITY-DEFINER-1 (donc non concernés) : `20261215180000_menage2_admin_adjust_copilot_credits.sql`
(`admin_adjust_copilot_credits` → authenticated, voulu : écran d'administration), `20261215180100_menage2_admin_copilot_soldes_reels.sql`
(`admin_copilot_users`, `admin_copilot_stats` → authenticated, voulu). En base, ces trois fonctions ont déjà
l'ACL `{postgres, authenticated, service_role}`. `20261211200000_stripe_service_dedup_familles.sql` appelle
`apply_token_ledger_entry` (gardée, pas restreinte) et met sa propre fonction en service_role seul : non concerné.
DVF-SUITE-1 M4 (`get_dvf_stats*`) ne touche aucune fonction de la liste.

## 5. Constats hors périmètre (non modifiés)
- `20261212200000_securite_definer_1.sql` porte encore `-- [À DÉCIDER — NON APPLIQUÉE]` en 1re ligne et
  `20261212220100_secu_apporteur_1_etape2.sql` « À DÉCIDER. NON APPLIQUÉE », alors que le registre les donne
  appliquées le 14/12/2026 (MEP 30). Marquage à faire dans un prochain lot.
- `npx vitest run` ne lance pas les tests du dépôt : vitest n'est pas installé (npx en télécharge un, qui échoue sur
  840 fichiers écrits pour `node --test`). La suite officielle est `npm test` (`scripts/lancer-tests.mjs`).

## 6. Tests
`npm test` (node --test, `node_modules` lié depuis `/home/claude/m34`, lien retiré avant commit) :
**tests 2545, pass 2529, fail 0, skipped 16** — identique à la ligne de base. Aucun test modifié, aucun golden régénéré.
