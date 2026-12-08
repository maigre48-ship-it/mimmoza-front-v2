# CORRECTIFS-AUDIT2-1 — journal (nuit du 08/12/2026)

Branche `correctifs-audit2-1`, créée depuis `mpp-integration-16` (a56cb6fc). Rien n'est poussé, déployé ni appliqué en base.
Source : `C:\Users\maigr\Dev\_mimmoza-agents\audit-prod-2\AUDIT-PROD-2.md` (P2 « colonne evol_pop_5y inexistante » et
avertissement `anon_security_definer_function_executable` sur `mark_copilot_parcel_dossier_events_read`).

## 1. Colonne `evol_pop_5y` inexistante

### Vérifications (lecture seule, production `fwvrqngbafqdaekbdfnm`)
- `information_schema.columns` de `public.insee_socioeco_communes` : 18 colonnes. **`evolution_population_5y` existe
  (numeric)** ; `evol_pop_5y` et `variation_pop_5y` **n'existent pas** (les deux étaient demandées).
- **Attention, constat important** : `evolution_population_5y` est **vide sur les 34 930 lignes** (0 valeur non nulle).
  Le correctif supprime l'erreur 400, mais **l'évolution de la population restera vide dans les études tant que la
  colonne n'est pas alimentée** (import INSEE à prévoir, hors de cette mission).
- `insee_communes_stats` (lue juste avant, en `select *`) n'a que `code_commune, commune, population, pct_moins_25,
  pct_plus_65` : pas d'évolution non plus.
- Sources de la table : `FILOSOFI` 34 929 lignes, `TEST_ONLY` 1 ligne ; aucune source nulle.

### Fonctions fautives (`git grep` sur tout le dépôt)
| Fichier | Faute |
|---|---|
| `supabase/functions/market-study-investisseur-v1/index.ts` (fetchPopulationEvolution) | `select("evolution_population_5y, evol_pop_5y, variation_pop_5y")` |
| `supabase/functions/market-study-promoteur-v1/index.ts` (fetchPopulationEvolution) | même requête, même faute |

Aucune autre : `_shared` n'avait pas la faute, `copilot-chat` non plus (non touché), `smartscore-enriched-v3` et les
`fetchSocioEcoExtended` lisent en `select("*")`, le site (`MarchePage.tsx`) lit déjà `evolution_population_5y`.
Les listes `SOCIOECO_FIELD_CANDIDATES` (qui citent encore `evol_pop_5y` comme nom candidat) ne servent qu'à relire
des lignes obtenues en `select *` : sans danger, laissées telles quelles.

### Correctif
Nouveau module `supabase/functions/_shared/insee/evolutionPopulation.ts` (liste des colonnes connues relevée en
production, colonne réelle, fonction `lireEvolutionPopulationSocioeco`), utilisé par les deux fonctions.

AVANT (identique dans les deux fichiers, à la sortie près) :
```ts
    const { data: socioRow } = await supabase.from("insee_socioeco_communes").select("evolution_population_5y, evol_pop_5y, variation_pop_5y").eq("code_commune", codeInsee).limit(1).maybeSingle();
    if (socioRow) { const v = pickFirstNumeric(socioRow as Record<string, unknown>, ['evolution_population_5y', 'evol_pop_5y', 'variation_pop_5y']); if (v !== null) return { evolution_population_5y: v }; }
    return empty;
```
APRÈS :
```ts
    // CORRECTIFS-AUDIT2-1 : la requête demandait aussi evol_pop_5y et variation_pop_5y, colonnes inexistantes
    // (HTTP 400, évolution toujours vide). Lecture déléguée à _shared/insee/evolutionPopulation.ts.
    const v = await lireEvolutionPopulationSocioeco(supabase, codeInsee);
    if (v !== null) return { evolution_population_5y: v };
    return empty;
```
(promoteur : `return { evolution_population_5y: null };` à la dernière ligne, inchangé.)

Import ajouté en tête des deux fichiers, AVANT → APRÈS :
```ts
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
```
```ts
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { lireEvolutionPopulationSocioeco } from "../_shared/insee/evolutionPopulation.ts";
```

La requête du module : `select("evolution_population_5y")`, `eq("code_commune", …)`, valeur non nulle, sources de
test écartées (`TEST_ONLY`, `TEST`, `FIXTURE`, `DEMO`), tri `annee` décroissant, `limit(1).maybeSingle()`.

**Décisions prises seul (réversibles)** :
- tri par millésime + exclusion des sources de test, comme le Correctif B de `fetchSocioEcoExtended` (investisseur) :
  la table a plusieurs lignes par commune ; sans tri, la ligne lue était aléatoire. Appliqué aux deux fonctions ;
- filtre « valeur non nulle » : si un millésime récent est vide et un ancien rempli, on prend l'ancien ;
- l'erreur PostgREST est désormais **journalisée** (`console.warn('[PopEvol] …')`) au lieu d'être ignorée : c'est
  ce silence qui a caché le défaut ;
- rien d'autre n'est modifié dans ces fonctions (les listes de candidats, `fetchSocioEcoExtended` de promoteur sans tri :
  hors périmètre).

### Tests
Nouveau : `supabase/functions/_shared/insee/evolutionPopulation.test.ts` (5 tests, aucun test existant modifié) :
1. les colonnes demandées sont dans la liste connue (et `evol_pop_5y` / `variation_pop_5y` n'y sont pas) ;
2. avec un faux client : `select`, `eq`, `not`, `order` ne portent que sur des colonnes connues ;
3. la valeur est reprise (3,456 → 3,46 ; « -1,2 » → -1,2 ; 0 → 0) ; vide / absent / erreur → null, erreur journalisée ;
   aucun appel sans code INSEE ;
4. garde globale : parcourt **toutes** les fonctions Edge et refuse toute liste explicite
   `.from("insee_socioeco_communes").select("…")` contenant une colonne inconnue ;
5. sortie : les deux `index.ts` importent le module, `fetchPopulationEvolution` rend la valeur, et l'étude la reprend
   (`evolution_population_5y: popEvol.evolution_population_5y` / `popEvolApi ?? popEvol.evolution_population_5y`).

Résultats :
- nouveau test : **5/5** ; contre-épreuve sur le code d'AVANT : tests 4 et 5 **échouent** (`colonne inconnue « evol_pop_5y »`) ;
- `_shared/marche/marche2-gardes.test.ts` (lit les deux `index.ts`) : **2/2** ;
- `tsc --strict --noEmit` sur le module et son test : 0 erreur ; analyse syntaxique des deux `index.ts` : 0 diagnostic
  (pas de Deno sur la VM : pas de `deno check` complet).
- **copilot-chat** : non touché, et il **n'importe pas** `_shared/insee/` (seuls les deux `market-study-*` l'importent,
  vérifié par `git grep "_shared/insee"`). Goldens (17/11/11/4/10), banc 63/1 et copie compacte ne sont donc pas
  concernés : non relancés.

### Fonctions Edge à redéployer (graphe des imports)
| Fonction | Pourquoi | verify_jwt |
|---|---|---|
| `market-study-investisseur-v1` | `index.ts` modifié + importe `_shared/insee/evolutionPopulation.ts` | true |
| `market-study-promoteur-v1` | idem | true |

Aucune autre fonction n'importe le nouveau module. En production : versions 146 et 147, déployées le 02/12/2026 à 16:32
UTC, après le commit MARCHE-2 (5e252190, 02/12 10:51) : a priori, le redéploiement n'embarque rien d'autre que ce
correctif (dernier changement de ces dossiers = MARCHE-2). À confirmer d'un coup d'œil si doute.

## 2. `mark_copilot_parcel_dossier_events_read` exécutable par anon

### Vérifications (lecture seule, production)
- Signature : `public.mark_copilot_parcel_dossier_events_read(p_dossier_id uuid) returns void`, LANGUAGE sql,
  SECURITY DEFINER, `search_path=public`, propriétaire postgres. Corps : `update copilot_parcel_dossier_events set
  is_read = true where dossier_id = p_dossier_id and user_id = auth.uid() and is_read = false`.
- ACL AVANT : `{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}` ;
  `has_function_privilege` : anon **true**, authenticated true, service_role true, public false.
  La migration d'origine faisait `revoke all … from public` puis `grant … to authenticated`, mais le droit accordé
  nommément à anon par les privilèges par défaut de Supabase est resté.
- Appelants : **un seul**, le site — `src/spaces/copilot/dossier/dossierRepository.ts` (`loadDossierEvents`, `supabase.rpc`),
  appelé seulement s'il a lu des alertes non lues. La lecture de `copilot_parcel_dossier_events` est filtrée par la
  politique `auth.uid() = user_id` : un anonyme ne lit rien, donc n'appelle jamais la fonction. Aucune fonction Edge,
  aucune fonction SQL ni déclencheur (`pg_proc.prosrc`) ne l'appelle. **Aucun appel anonyme légitime.**

### Migration préparée (NON appliquée)
`supabase/migrations_a_decider/` :
- `20261208200000_audit2_mark_dossier_events_sans_anon.sql` : `revoke execute … from public` (sans effet aujourd'hui)
  et `from anon`, puis contrôle (anon sans droit, authenticated et service_role avec) ; sinon exception, rien n'est gardé ;
  rejouable ;
- `….verification.sql` : SELECT seul ; AVANT relevé ce soir (anon true / authenticated true / service_role true /
  public false) ; APRÈS attendu : anon **false**, les autres inchangés ;
- `….rollback.sql` : `grant execute … to anon`.
Non répétée sur un PostgreSQL jetable (pas de PostgreSQL sur la VM, aucune installation permise) ; elle tient en deux
REVOKE et un contrôle.

## 3. Commandes pour Albé

PowerShell (depuis `C:\Users\maigr\Dev\mimmoza-front-v2`) — revoir puis tester la branche :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline mpp-integration-16..correctifs-audit2-1
git diff --stat mpp-integration-16 correctifs-audit2-1
git worktree add ..\mimmoza-correctifs-audit2-1 correctifs-audit2-1
cd ..\mimmoza-correctifs-audit2-1
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/insee/evolutionPopulation.test.ts
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/marche/marche2-gardes.test.ts
```

Déploiement des deux fonctions (après fusion dans la branche d'intégration, depuis son dossier) :
```powershell
foreach ($f in "market-study-investisseur-v1","market-study-promoteur-v1") { node scripts/taille-fonction.mjs $f --max 4000000; if ($LASTEXITCODE -ne 0) { Write-Host "ARRÊT taille $f"; break }; npx supabase functions deploy $f --project-ref fwvrqngbafqdaekbdfnm --yes; if ($LASTEXITCODE -ne 0) { Write-Host "ARRÊT sur $f (TransportError : relancer ce déploiement seul)"; break } }
```
Contrôle après déploiement : lancer une étude de marché (investisseur puis promoteur) et vérifier dans les journaux
de l'API (Supabase → Logs → API) qu'il n'y a plus de `GET /rest/v1/insee_socioeco_communes?select=…evol_pop_5y…` en 400.
L'évolution restera « vide » tant que la colonne n'est pas alimentée (voir § 1).

Éditeur SQL de Supabase (dans cet ordre, une seule fois) :
1. coller `supabase/migrations_a_decider/20261208200000_audit2_mark_dossier_events_sans_anon.verification.sql` → attendu AVANT : anon = true ;
2. coller `…_audit2_mark_dossier_events_sans_anon.sql` → avis « OK : anon sans EXECUTE … » ;
3. recoller la vérification → anon = false, authenticated = true, service_role = true, public = false ;
4. en cas de souci uniquement : `…_audit2_mark_dossier_events_sans_anon.rollback.sql`.
Puis Advisors → Security : l'avertissement `anon_security_definer_function_executable` doit passer de 9 à 8.

## 4. Récapitulatif pour Codex (autonome)

```
Projet Mimmoza (dépôt mimmoza-front-v2, Supabase fwvrqngbafqdaekbdfnm). Branche correctifs-audit2-1 (depuis mpp-integration-16 = a56cb6fc), non poussée.

1) Bug : market-study-investisseur-v1 et market-study-promoteur-v1 (supabase/functions/<nom>/index.ts, fetchPopulationEvolution)
   demandaient insee_socioeco_communes.select("evolution_population_5y, evol_pop_5y, variation_pop_5y").
   evol_pop_5y et variation_pop_5y n'existent pas -> PostgREST 400 (42703), erreur ignorée, évolution de population toujours null.
   Correctif : nouveau module supabase/functions/_shared/insee/evolutionPopulation.ts
   (COLONNES_INSEE_SOCIOECO_COMMUNES = schéma prod relevé le 08/12/2026 ; lireEvolutionPopulationSocioeco(supabase, codeInsee) :
   select("evolution_population_5y"), eq code_commune, valeur non nulle, sources TEST_ONLY/TEST/FIXTURE/DEMO exclues,
   tri annee desc, limit 1, erreur journalisée '[PopEvol]'). Les deux index.ts l'importent ("../_shared/insee/evolutionPopulation.ts").
   Test : supabase/functions/_shared/insee/evolutionPopulation.test.ts (5 tests, dont une garde qui parcourt toutes les fonctions Edge
   et refuse toute colonne inconnue dans un .from("insee_socioeco_communes").select("...") explicite). 5/5 ; échoue sur l'ancien code.
   Lancer : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/insee/evolutionPopulation.test.ts
   ATTENTION : en prod, evolution_population_5y est NULL sur les 34 930 lignes : l'évolution restera vide tant que la colonne n'est pas alimentée.
   copilot-chat n'importe pas ce module (goldens et banc non concernés).
   À redéployer : market-study-investisseur-v1, market-study-promoteur-v1 (verify_jwt = true).

2) Sécurité : public.mark_copilot_parcel_dossier_events_read(p_dossier_id uuid), SECURITY DEFINER, exécutable par anon
   (ACL {postgres,anon,authenticated,service_role}=X). Sans effet en anonyme (filtre auth.uid()). Seul appelant : le site
   (src/spaces/copilot/dossier/dossierRepository.ts, loadDossierEvents, utilisateur connecté). Aucun appel anonyme légitime.
   Migration À DÉCIDER (non appliquée) : supabase/migrations_a_decider/20261208200000_audit2_mark_dossier_events_sans_anon.sql
   (+ .verification.sql, + .rollback.sql) : revoke execute from public, anon ; contrôle has_function_privilege.
   Après : anon=false, authenticated=true, service_role=true. À passer par l'éditeur SQL, jamais db push.
```
