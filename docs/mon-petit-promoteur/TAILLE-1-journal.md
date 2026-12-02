# TAILLE-1 — copilot-chat sous la limite de déploiement Supabase (journal)

Branche `taille-1` (depuis `mpp-integration-4` 054be145), worktree `C:\Users\maigr\Dev\mimmoza-front-v2-taille`.
Rien poussé, rien déployé, aucune écriture en base ni dans le stockage.

## 0. Fil de l'eau (UTC, 02/12)
- 08:36-08:55 Lecture de la CLI (dépôt public `supabase/cli`, `apps/cli/src/shared/functions/deploy.ts`, révision 3f4dea4 du
  02/12) et de la documentation des limites ; script de mesure ; mesure AVANT = 4 805 664 octets, 191 fichiers (le chiffre d'Albé).
- 08:55-09:20 Graphe réel (TypeScript, sans les commentaires) = mêmes 191 fichiers : aucun fichier n'est tiré seulement par un
  commentaire ; tout est vraiment importé. Commentaires ≈ 1 Mo du total → copie compacte générée.
- 09:20-09:35 `preparer-deploiement.mjs`, `taille-deploiement.test.ts`, config.toml, .gitignore, ESLint ; commit e50f4a32 ;
  branche ramenée dans le dépôt Windows (`git fetch /tmp/site taille-1:taille-1`).
- 09:35-09:55 Suites (§ 4) sur les SOURCES (clone VM) puis sur une COPIE (les 191 fichiers compactés posés à la place des sources).
- 09:55-10:10 Worktree Windows (3 449 fichiers, contenu contrôlé SHA-1 : 3 449 / 3 449) ; une coupure de session pendant
  le contrôle : repris, `/tmp` intact. Ce journal.

## 1. Ce que Supabase compte vraiment
- Documentation (supabase.com/docs/guides/functions/limits) : taille d'une fonction « 20MB (bundled locally via the CLI) or
  5MB (bundled server-side, e.g. via the Management API or Dashboard) ». Sans Docker, la CLI 3.x déploie par l'API : c'est
  le serveur qui empaquette, donc la limite de **5 Mo** s'applique à la SOURCE envoyée.
- Code de la CLI (`deploy.ts`) : sans `--use-docker` / `--legacy-bundle` (ou Docker arrêté : « WARNING: Docker is not
  running » puis `deployWithApi`), `collectSourceDeployFiles` envoie en multipart `metadata` + un `File` BRUT par fichier
  (aucune compression ; la compression brotli « EZBR » n'existe que pour l'eszip fait avec Docker). Chaque fichier est
  annoncé « Uploading asset (copilot-chat): <chemin> » sur stderr : le log d'Albé en donne la liste exacte.
- Fichiers pris : `walkImportPaths` part de l'`entrypoint` et fouille CHAQUE fichier lu avec une expression régulière
  (`importPathPattern`), **sans analyse syntaxique** : un `import … from './x.ts'` écrit dans un commentaire est suivi ;
  `import('./x')` littéral aussi. Seuls les chemins `./`, `../` ou absolus dont le dernier segment porte un point sont pris
  (https:, npm:, jsr: : non). **Les `.json` et les fichiers de `src/**` sont inclus** (dès qu'ils sont importés, même hors
  de `supabase/`, tant qu'ils sont dans la racine git). Un chemin introuvable → « WARN: failed to read file: open … ».
- Pas de carte d'imports ni de `static_files` pour copilot-chat : rien d'autre n'est envoyé.
- `scripts/taille-fonction.mjs` reproduit ce parcours (expression copiée telle quelle) : **4 805 664 octets, 191 fichiers**
  sur 054be145 = la mesure d'Albé (4,81 Mo, 191 fichiers). 413 au-dessus de 5 242 880 octets.

## 2. Mesure AVANT / APRÈS
| | Fichiers | Octets | .json | src/** | copilot-chat/ | _shared/ |
|---|---|---|---|---|---|---|
| AVANT (054be145, sources) | 191 | **4 805 664** | 308,7 Ko | 1 658,8 Ko | 2 000,3 Ko | 1 125,7 Ko |
| APRÈS (copie déployée) | 191 | **3 479 304** (3,48 Mo ; marge 520 696 octets sous 4 000 000) | 200,1 Ko | 1 233,0 Ko | 1 430,6 Ko | 798,5 Ko |

Plus gros fichiers APRÈS : index.ts 743 284 → 527 175 ; agent/studio.ts 275 032 → 186 363 ; catalogueExterieur.ts
165 486 → 159 342 ; catalogueCommandesStudio.json 228 725 → 156 706 ; agent/mission.ts 136 682 → 97 632 ;
project-graph.v2.schema.json 79 976 → ≈ 43 000. Les sources, elles, passent à 4 805 711 octets (+47 : § 3.4).

## 3. Solution retenue et pourquoi
**(a) code mort** : le graphe réel (TypeScript `preProcessFile`, commentaires ignorés) est identique aux 191 fichiers de la
CLI : rien n'est tiré « par erreur ». Retirer du code vivant changerait le comportement ; le gain possible par du code mort
d'`index.ts` aurait demandé un remaniement d'`index.ts` (conflits avec MARCHE-1 / URBA-1) pour bien moins que nécessaire
(il fallait −806 Ko). Non fait.
**(b) catalogues** : JSON compactés (même contenu) **dans la copie générée** ; sources intactes. Pas de chargement réseau
(stockage, autre fonction) : inutile ici et plus fragile. Pas d'import dynamique : la CLI l'embarque de toute façon.
**(c) interrupteurs éteints** : un module séparé reste importé, donc téléversé ; aucun gain. Non fait.
**Copie compacte générée** (la piste « commentaires retirés uniquement dans une copie générée ») : ≈ 1 Mo de commentaires.

### 3.1 `scripts/preparer-deploiement.mjs` (nouveau)
- Prend les fichiers que la CLI téléverserait depuis `supabase/functions/copilot-chat/index.ts` et les écrit dans
  `supabase/.deploiement/copilot-chat/` en gardant l'arborescence du dépôt (donc les mêmes imports relatifs).
- `.ts` : commentaires retirés, chaque blanc entre deux jetons ramené à un saut de ligne (s'il y en avait un) ou une espace.
  Jetons (code, chaînes, gabarits, regex) jamais touchés. Gardés : `/// <reference …>`, `@deno-types`, `@ts-self-types`, `@jsx`.
- **Contrôle d'équivalence à chaque fichier** : réanalyse TypeScript de la copie ; même suite de jetons (nature + texte), mêmes
  sauts de ligne entre jetons (ASI), zéro erreur de syntaxe ; sinon arrêt (code 2) et RIEN n'est écrit.
- `.json` : `JSON.stringify(JSON.parse(…))`, égalité profonde contrôlée.
- Refuse si la copie importe un fichier absent ou dépasse 4 000 000 octets (code 1). `--verifier` : la copie sur disque est-elle
  à jour (0 écart) ? Écrit `MANIFESTE-DEPLOIEMENT.json` (empreintes sha256 des sources).
- Aucun chemin d'exécution ne dépend de l'emplacement des fichiers (vérifié : pas d'`import.meta.url`, `Deno.readTextFile`
  relatif ni `.stack` exploité dans les 191 fichiers ; `import.meta.env` seulement, côté front). Seuls changent les numéros
  de ligne des traces d'erreur (la copie se régénère à l'identique pour les relire).
### 3.2 `supabase/config.toml` : [functions.copilot-chat]
AVANT
```toml
[functions.copilot-chat]
verify_jwt = false
```
APRÈS
```toml
[functions.copilot-chat]
verify_jwt = false
# TAILLE-1 : on déploie la COPIE compacte (commentaires retirés, JSON compacté, code identique jeton à jeton),
# car la source brute dépasse la limite de 5 Mo du déploiement sans Docker. La régénérer JUSTE AVANT chaque
# déploiement : node scripts/preparer-deploiement.mjs copilot-chat   (voir docs/mon-petit-promoteur/TAILLE-1-journal.md)
entrypoint = "./.deploiement/copilot-chat/supabase/functions/copilot-chat/index.ts"
```
(La CLI résout `entrypoint` relatif depuis `supabase/` ; les noms téléversés deviennent `supabase/.deploiement/copilot-chat/…`.
Les autres fonctions ne changent pas.) Conséquence : **sans copie générée, le déploiement de copilot-chat échoue** (entrée
introuvable) au lieu de partir en 413 ; une copie ancienne partirait telle quelle → toujours régénérer juste avant (§ 5).
### 3.3 `.gitignore` et `eslint.config.js`
AVANT `globalIgnores(['dist'])` → APRÈS `globalIgnores(['dist', 'supabase/.deploiement'])` (la copie n'a plus ses
`eslint-disable` : sans cela `npm run lint` la signalerait). `.gitignore` : ajout de `supabase/.deploiement/`.
### 3.4 Avertissements de chemins doublés (ils venaient de NOS commentaires d'exemple)
`supabase/functions/_shared/finance/bilan/mod.ts`, ligne 2 — AVANT
```ts
// Edge : import { calculerBilanUnique } from '../_shared/finance/bilan/mod.ts'
```
APRÈS
```ts
// Edge (depuis supabase/functions/<fonction>/index.ts) : calculerBilanUnique, à importer de '../_shared/finance/bilan/mod.ts'
```
`supabase/functions/copilot-chat/agent/outil-rechercher-parcelles.ts`, ligne 8 — AVANT
```ts
//   import { TOOL_RECHERCHER_PARCELLES, executerRechercherParcelles } from './agent/outil-rechercher-parcelles.ts';
```
APRÈS
```ts
//   (importer TOOL_RECHERCHER_PARCELLES et executerRechercherParcelles de './agent/outil-rechercher-parcelles.ts')
```
La CLI lisait ces exemples comme de vrais imports, relatifs au fichier lui-même (d'où `_shared/finance/_shared/finance/…`
et `agent/agent/…`). Plus d'avertissement « failed to read file ». Reste un « Skipping import path outside source root:
/n/n_[Réponse interrompue… » (chaîne `AVIS_SANS_CONCLUSION` d'`agent/cloture-tour.ts` lue comme un chemin par l'expression
de la CLI) : inoffensif, rien n'est envoyé ; non touché (il faudrait remanier du code).
### 3.5 Fichiers nouveaux
`scripts/taille-fonction.mjs` (mesure), `scripts/preparer-deploiement.mjs` (copie), `supabase/functions/copilot-chat/taille-deploiement.test.ts` (5 tests).
**Aucun fichier déplacé. `index.ts` non modifié.** Aucun test existant modifié.

## 4. Tests exacts (VM Linux, Node 22.23.5 ; Deno absent → adaptateur ; aucune commande coupée n'est comptée)
`$S = ./supabase/functions/copilot-chat/__outils__/deno-node.mjs` ; `node --experimental-transform-types --no-warnings --import $S --test <f>`,
un processus par fichier (lanceur à budget ; un fichier coupé est relancé en entier). « Copie » = clone où les 191 fichiers
téléversés sont REMPLACÉS par leur version compactée : on teste le code qui partira.

| Suite | Sources (taille-1) | Copie compactée |
|---|---|---|
| Suite Deno complète (144 fichiers : copilot-chat, _shared, projet-core-v1, import-plans-v1, agent-proactif-v1) | **1 187 / 11** = INTEGRATION-4 (1 182 / 11) + 5 nouveaux ; les 11 = anciens d'environnement (PGlite : contrat-sql, extension-sql, studio-sql, studio, vis04/10/14/18b/19-temoins-sql, conception-c9 n° 18 ; unpdf : extractionPdf) | 143 fichiers (sans le test de taille) : 1 173 / 20 = les mêmes 11 + 9 tests qui lisent le TEXTE des sources ou des fichiers absents du clone de contrôle (registre-integration n° 1, vis71 n° 7, vis85 n° 1, integration4-debit n° 5, correctifs-prod-tarifs n° 4 : recherche de lignes dans `index.ts` ; extension-maison n° 13 : empreinte d'une copie verbatim ; catalogue-table n° 4, integration4-securite-anon n° 2, import-plans n° 3 : `migrations_rollback/`, `docs/copies-studio/` non copiés). Aucun test de comportement ne change |
| Golden `registre-golden` SANS régénération / `mission-carte-golden` | **17/17** / **11/11** | **17/17** / **11/11** |
| Harnais `copilot-chat/harnais/harnais.test.ts` | 198/198 | 198/198 |
| Sécurité `securite-p0-bilan` / `_shared/auth/appelant` | 7/7 / 7/7 | 7/7 / 7/7 |
| Registre `registre` / `registre-integration` / `couts` / `couts-m7` | 9/9 / 4/4 / 5/5 / 1/1 | 9/9 / 3/4 (texte) / 5/5 / 1/1 |
| BIM-17 `bim17-agent` / `bim17-interrupteur` | 12/12 / 2/2 | 12/12 / 2/2 |
| ORCH-2 `orch2-correctifs` / `fournisseurIA-orch2` / `orch-bim17-correctifs` ; evals `orch2-banc` | 7/7 / 4/4 / 7/7 ; 4/4 | idem |
| INTEGRATION-4 `integration4-snapshot` / `-finess` / `-dispositif` / `-debit` / `-securite-anon` ; `snapshot` | 4/4 / 2/2 / 3/3 / 5/5 / 3/3 ; 5/5 | 4/4 / 2/2 / 3/3 / 4/5 (texte) / 2/3 (fichier absent) ; 5/5 |
| MC-0 `_shared/billing/mission` / `agent/mission.test` | 21/21 / 48/48 | 21/21 / 48/48 |
| evals `criteres` / `bim17/notation` / `integration3-banc` | 37/37 / 6/6 / 2/2 | idem |
| **Nouveau** `copilot-chat/taille-deploiement.test.ts` | **5/5** (copie 3 479 304 < 4 000 000) | — |
| Banc à blanc `evals/copilot/bim17/banc-agent.ts --a-blanc` | 2/23 (factice), sortie **identique ligne à ligne** à INTEGRATION-4 | sortie identique aux sources |
| `npm test` (196 fichiers, `--import ./scripts/crochets-tests.mjs`, un par un ; 9 fichiers .tsx avec l'esbuild Linux `ESBUILD_MODULE`) | **1 440 / 0** (2 fichiers qui lisent `public/` lancés dans le clone 054be145 : `src/` et `public/` identiques) ; `reculVoie` coupé une fois, relancé en entier | — |
| tsc `index.ts` (`__outils__/tsc/tsconfig.index.json`) | **0** | **0** |
| ESLint (config du dépôt) : 5 fichiers touchés/nouveaux + eslint.config.js | **0** (AVANT : 0 sur les 2 modifiés) ; un `.ts` sous `supabase/.deploiement/` → « File ignored » | — |
| `taille-fonction.mjs copilot-chat --source --max 4000000` (worktree Windows) | code 1 « DÉPASSEMENT : 4805711 > 4000000 » (le garde-fou mord bien) | — |

Non lancés : `deno test` réel (Deno absent), `npm test` / `tsc -b` sous Windows, génération de la copie sous Windows (à faire
par la commande du § 5, qui s'arrête en cas d'échec).

## 5. Commandes PowerShell (Albé)
### 5.0 Une fois : jonction node_modules du worktree (aucun lien VM n'a été créé dans `-taille`, rien à renommer)
```powershell
New-Item -ItemType Junction -Path C:\Users\maigr\Dev\mimmoza-front-v2-taille\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
(Get-Item C:\Users\maigr\Dev\mimmoza-front-v2-taille\node_modules).LinkType      # attendu : Junction
```
### 5.1 Redéploiement de copilot-chat depuis `-taille` (recommandé, tout de suite)
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2-taille
node scripts/preparer-deploiement.mjs copilot-chat
if ($LASTEXITCODE -eq 0) { node scripts/taille-fonction.mjs copilot-chat --max 4000000 }
if ($LASTEXITCODE -eq 0) { npx supabase functions deploy copilot-chat --project-ref fwvrqngbafqdaekbdfnm }
```
Attendu : « copie 191 fichiers, 3479304 octets », puis la mesure 3,479 Mo, puis le déploiement (liste « Uploading asset
(copilot-chat): supabase/.deploiement/copilot-chat/… », sans « failed to read file »). `-taille` = `mpp-integration-4`
+ ce lot uniquement : le code déployé est celui de l'intégration 4.
### 5.2 Ou après fusion de `taille-1` dans `mpp-integration-4` (même commande depuis `-integ4`)
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2-integ4
git merge --no-ff taille-1
node scripts/preparer-deploiement.mjs copilot-chat
if ($LASTEXITCODE -eq 0) { npx supabase functions deploy copilot-chat --project-ref fwvrqngbafqdaekbdfnm }
```
**À chaque futur déploiement de copilot-chat** (MARCHE-1, URBA-1…) : `node scripts/preparer-deploiement.mjs copilot-chat`
JUSTE AVANT. Le test `taille-deploiement.test.ts` échoue si la copie dépasse 4 000 000 octets. Retour arrière : inchangé
(`-retour4`, sans entrypoint : la v344 est plus petite que 5 Mo).

## 6. Commits, restes
- e50f4a32 (code, config, test) ; puis le commit de ce journal. Identité `Albé`, lignes Co-Authored-By / Claude-Session.
- Worktree `mimmoza-front-v2-taille` : administration écrite à la main (`.git` et `gitdir` en chemins Windows, pas de
  fichier `locked`), index construit hors montage, `checkout-index` par 77 lots, **contenu contrôlé SHA-1 : 3 449 / 3 449** ;
  `.env.local` copié depuis `-integ4` (ignoré). `git worktree list` dans la VM l'affiche « prunable » (chemin C: invisible
  de la VM) : normal, ne PAS lancer `git worktree prune` depuis la VM.
- VM : `/tmp/taille` (worktree de travail, clone `/tmp/site`), `/tmp/tcopie` (clone « copie »), `/tmp/tr-*` (journaux de
  tests), `/tmp/ttco`, `/tmp/tt.idx`, `/tmp/tlint`, `$HOME/taille`. Rien effacé.

## 7. Récapitulatif pour Codex (autonome)
```
LOT TAILLE-1 — copilot-chat sous la limite de déploiement Supabase (site mimmoza-front-v2)
Branche taille-1 (depuis mpp-integration-4 054be145), worktree C:\Users\maigr\Dev\mimmoza-front-v2-taille. Rien poussé ni déployé.

PROBLÈME : `npx supabase functions deploy copilot-chat` (CLI 3.5.0 sans Docker) → 413 « Function source code exceeds the
maximum deployment size (5 MB) ». Sans Docker, la CLI envoie les SOURCES brutes au serveur (limite 5 Mo ; 20 Mo seulement
pour un empaquetage local avec Docker). Elle prend tout fichier importé (relatif, .ts, .json, y compris src/**), en lisant
les imports par expression régulière (même dans les commentaires). copilot-chat : 191 fichiers, 4 805 664 octets.

SOLUTION : copilot-chat est déployé depuis une COPIE COMPACTE générée, jamais commitée :
- scripts/preparer-deploiement.mjs <fonction> : copie dans supabase/.deploiement/<fonction>/ (arborescence du dépôt
  conservée) ; .ts sans commentaires, blancs réduits, jetons identiques (contrôle TypeScript jeton à jeton + sauts de ligne,
  arrêt sinon) ; .json compactés ; plafond 4 000 000 octets ; --verifier.
- supabase/config.toml [functions.copilot-chat] entrypoint = "./.deploiement/copilot-chat/supabase/functions/copilot-chat/index.ts".
- .gitignore : supabase/.deploiement/ ; eslint.config.js : globalIgnores(['dist', 'supabase/.deploiement']).
- scripts/taille-fonction.mjs <fonction> [--source] [--max N] [--liste] [--json] : mesure ce que la CLI enverra.
- supabase/functions/copilot-chat/taille-deploiement.test.ts : échoue si la copie ≥ 4 000 000 octets (5 tests).
- Deux commentaires d'exemple reformulés (_shared/finance/bilan/mod.ts l.2, copilot-chat/agent/outil-rechercher-parcelles.ts l.8) :
  la CLI les prenait pour des imports (avertissements « failed to read file » à chemins doublés).
RÉSULTAT : 4 805 664 → 3 479 304 octets (191 fichiers). index.ts NON modifié ; aucun fichier déplacé ; aucun test existant modifié.
TESTS : Deno 1 187/11 (11 anciens d'environnement) ; goldens 17/17 et 11/11 sur les sources ET sur la copie compactée ;
harnais 198/198 ; banc à blanc identique ; npm test 1 440/0 ; tsc index.ts 0 (sources et copie) ; ESLint 0.
DÉPLOIEMENT (PowerShell, depuis -taille ou -integ4 après fusion) :
  node scripts/preparer-deploiement.mjs copilot-chat
  if ($LASTEXITCODE -eq 0) { npx supabase functions deploy copilot-chat --project-ref fwvrqngbafqdaekbdfnm }
RÈGLE : régénérer la copie JUSTE AVANT chaque déploiement de copilot-chat (sinon : entrée introuvable, ou copie périmée).
```
