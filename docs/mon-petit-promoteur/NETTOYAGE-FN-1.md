# NETTOYAGE-FN-1 — fonctions Edge des lots A/B/C : vérification et script de suppression (19/12/2026)

Branche `nettoyage-fn-1` depuis `mep-59` (61cd179f). Production Supabase `fwvrqngbafqdaekbdfnm` : **lecture seule**
(`cron.job`, `pg_proc`, `pg_trigger`, `list_edge_functions`, journaux). **Rien n'a été supprimé ni déployé en production.**

## 1. Origine de la liste (34 fonctions)
- Décision d'Albé du 07/12 (AUDIT-PROD-1 § lots A/B/C) ; script `docs/mon-petit-promoteur/suppression-fonctions-lots-ABC.ps1`
  écrit par SECURITE-NETTOYAGE-1 (07/12), **jamais lancé** (constat SECU-AUDIT-2, 18/12 : les 34 sont toujours ACTIVE).
- Lot A (4) : auth-bridge, apiKeyAuth, copilot-errors, copilot-supabaseAdmin.
- Lot B (26) : banque-market-v1, banque-operation-enrich-v1, banque-smartscore-v1, bpe-score-v1, dossier-terrain-v1,
  market-study-v2, market-trends-v1, parcelle-from-id, plu-extract-article-v1, plu-faisabilite-summary-v1,
  plu-get-rules-for-zone, plu-rules-by-zone-v1, plu-rules-engine-v1, promoteur-from-parcelle, promoteur-from-parcelle-v3,
  promoteur-v1, smartscore-agent-v2, smartscore-manual-v1, smartscore-report-v1, smartscore-report-v2,
  smartscore-terrain-v1, smartscore-ultra-v1, smartscore-unified-v1, smartscore-v2, stream-estate-test, transport-score-v1.
- Lot C (4) : plu-upload, plu-ingest-from-storage, plu-ingest-rulesets, smartscore-enriched-v2.

## 2. Vérifications (19/12)
- **Dépôt** (mep-59) : `git grep` à bornes de mot des 34 noms dans `src/`, `supabase/` (hors dossier propre, `_archive`,
  migrations), `scripts/`, `vercel.json`, `*.json/*.ts/*.tsx/*.mjs/*.js`. Appels construits (`functions/v1/${…}`,
  `invoke(variable)`, préfixes `smartscore-${…}` etc.) relus un par un : aucun ne produit l'un des 34 noms.
- **Production** : 10 tâches `cron.job` → aucune ne cite ces noms ; fonctions SQL contenant `functions/v1/` : 0 ;
  fonctions SQL citant un des 34 : 0 ; webhooks `supabase_functions` : 0.
- **Journaux** (`function_edge_logs` + `edge_logs`, 7 tranches de 24 h du 12/12 12 h au 19/12 12 h UTC, comptage par nom
  extrait de `/functions/v1/<nom>`) : **0 appel pour chacune des 34**. (Fonctions vues sur la période : copilot-chat
  ~1 450/j, alertes-accueil-v1, gpu-parcelle-v1, risk-study-v1, dvf-comparables-v1, plu-reglement-v1, etc.)
- `list_edge_functions` : 153 fonctions ; les 34 sont ACTIVE. **5 ont été redéployées le 18/12** (v116-v119 / v191 / v196) :
  banque-market-v1, banque-operation-enrich-v1, banque-smartscore-v1 (correctif BANQUE-SERVEUR-SECU-1),
  smartscore-report-v1, smartscore-enriched-v2 (correctif SECU-AUDIT-2). Les autres datent du 07/08/2026 au plus tard
  (auth-bridge : 01/12, réponse 410 pour tous).

## 3. Classement

| # | Fonction | Lot | Statut | Preuve |
|---|---|---|---|---|
| 1 | auth-bridge | A | **sûre** (prod) ; dossier gardé | 0 appel 7 j ; répond 410 ; dossier lu par `_shared/auth/appelant.test.ts` → dossier conservé |
| 2 | apiKeyAuth | A | **sûre** | 0 appel ; `api-gateway` importe le module `_shared/apiKeyAuth.ts`, pas la fonction |
| 3 | copilot-errors | A | **sûre** | 0 appel ; seule réf. `config.toml` |
| 4 | copilot-supabaseAdmin | A | **sûre** | idem |
| 5 | banque-market-v1 | B | **doute** | redéployée 18/12 (BANQUE-SERVEUR-SECU-1) ; test `banque-serveur-secu-1.test.ts` importe son `gestionnaire.ts` |
| 6 | banque-operation-enrich-v1 | B | **doute (référencée, éteinte)** | `src/spaces/banque/services/banqueEnrichOperation.service.ts:640` `invoke(...)`, coupé par `ENRICHISSEMENT_SERVEUR_BANQUE = false` ; redéployée 18/12 ; test importe son gestionnaire |
| 7 | banque-smartscore-v1 | B | **doute** | comme 5 |
| 8 | bpe-score-v1 | B | **sûre** | 0 appel ; réf. `config.toml` + `_archive` |
| 9 | dossier-terrain-v1 | B | **sûre** | idem |
| 10 | market-study-v2 | B | **sûre** | 0 appel ; `config.toml` |
| 11 | market-trends-v1 | B | **sûre** | idem |
| 12 | parcelle-from-id | B | **sûre** | 0 appel ; `config.toml` + `_archive` |
| 13 | plu-extract-article-v1 | B | **sûre** | idem |
| 14 | plu-faisabilite-summary-v1 | B | **sûre** | idem |
| 15 | plu-get-rules-for-zone | B | **sûre** | idem |
| 16 | plu-rules-by-zone-v1 | B | **sûre** | idem |
| 17 | plu-rules-engine-v1 | B | **sûre** | idem |
| 18 | promoteur-from-parcelle | B | **sûre** | idem |
| 19 | promoteur-from-parcelle-v3 | B | **sûre** | idem |
| 20 | promoteur-v1 | B | **sûre** | idem (« promoteur-v1 » ailleurs = sous-chaîne de market-study-promoteur-v1) |
| 21 | smartscore-agent-v2 | B | **sûre** | idem |
| 22 | smartscore-manual-v1 | B | **sûre** | idem |
| 23 | smartscore-report-v1 | B | **doute** | redéployée 18/12 (correctif SECU-AUDIT-2, verify_jwt false) ; test `secu-audit-2.test.ts` |
| 24 | smartscore-report-v2 | B | **sûre** | 0 appel ; `config.toml` + `_archive` |
| 25 | smartscore-terrain-v1 | B | **sûre** | 0 appel ; `config.toml` |
| 26 | smartscore-ultra-v1 | B | **sûre** | `config.toml` + `_archive` |
| 27 | smartscore-unified-v1 | B | **sûre** | idem |
| 28 | smartscore-v2 | B | **sûre** | idem |
| 29 | stream-estate-test | B | **sûre** | idem |
| 30 | transport-score-v1 | B | **sûre** | 0 appel ; `config.toml` |
| 31 | plu-upload | C | **sûre** | 0 appel ; seul appelant `src/spaces/promoteur/components/PluUploaderPanel.tsx`, importé seulement par `pages/PluFaisabilite.tsx` (+ .bak), page **non routée** (seul `App.tsx.bak.20260112` la route) |
| 32 | plu-ingest-from-storage | C | **sûre** | idem |
| 33 | plu-ingest-rulesets | C | **sûre** | 0 appel ; seul appelant `plu-ingest-from-storage` (supprimée aussi) |
| 34 | smartscore-enriched-v2 | C | **doute** | comme 23 (appelée par smartscore-report-v1) |

Bilan : **29 sûres**, **0 appelée en production**, **5 en doute** (une référencée par le site derrière un interrupteur éteint).

## 4. Script `scripts/supprimer-fonctions-lots-abc.ps1` (nouveau, PowerShell 7, UTF-8 BOM, CRLF)
- Liste figée des 29 (contrôle du compte), simulation par défaut (affiche seulement), `-Executer` pour agir.
- `-Executer` : sauvegarde du code déployé de chacune (`npx supabase functions download … --use-api`) hors du dépôt,
  vérifiée (au moins un .ts/.js, empreintes SHA-256) → confirmation « SUPPRIMER 29 » → `npx supabase functions delete
  <nom> --project-ref fwvrqngbafqdaekbdfnm --yes` une par une, **arrêt à la première erreur**, journal horodaté
  `C:\Users\maigr\Dev\_mimmoza-agents\sauvegarde-fonctions\<horodatage>\journal.txt` ; reprise `-APartirDe <nom>`.
- Retour arrière : `-Restaurer <nom>` = worktree détaché sur `ba209ba431a0ca3ff160ed07b7d1725a13854ce8` (origin/main,
  MEP 57, contient les 29 dossiers) puis `npx supabase functions deploy <nom> --project-ref fwvrqngbafqdaekbdfnm`
  (`--no-verify-jwt` pour auth-bridge seulement).
- ⚠ Pas d'interpréteur PowerShell dans la VM : syntaxe non exécutée. Lancer d'abord la simulation.
- L'ancien script `docs/mon-petit-promoteur/suppression-fonctions-lots-ABC.ps1` n'est pas modifié ; ne plus l'utiliser
  pour le lot B / C (il supprimerait les 5 fonctions redéployées le 18/12).

## 5. Dépôt : retrait des dossiers (commit séparé)
28 dossiers `supabase/functions/<nom>` retirés (les 29 sûres sauf `auth-bridge`, lu par `appelant.test.ts`) et leurs
28 sections `[functions.<nom>]` de `supabase/config.toml`. Aucun ne contenait de test ; aucun n'était importé.
Les copies `supabase/_archive/functions/*` restent. `PluUploaderPanel.tsx` (code mort) garde son `fetch` vers
`plu-upload` : non modifié (hors périmètre ; à supprimer avec `PluFaisabilite.tsx` lors d'un ménage du site).

AVANT (`supabase/config.toml`, exemple) :
```toml
[functions.apiKeyAuth]
verify_jwt = true

[functions.appels-offres-v1]
```
APRÈS :
```toml
[functions.appels-offres-v1]
```

## 6. Décisions pour Albé
1. Lancer la suppression des 29 sûres (simulation puis `-Executer`).
2. Les 5 en doute : les **garder** (corrigées le 18/12, l'espace Banque peut être rallumé) ou les **supprimer** plus tard
   avec leur code et leurs tests (nouveau lot).
