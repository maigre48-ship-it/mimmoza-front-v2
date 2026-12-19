# TAILLE-CHAT-2 — copie de déploiement de copilot-chat : vérification des noms courts, nouvelle fusion, garde à 3 900 000 (19/12/2026)

Branche `taille-chat-2`, partie de `mep-59` (61cd179f). Périmètre : `scripts/preparer-deploiement.mjs` et ses tests.
**Aucun fichier de code de `supabase/functions/` n'a été modifié** (un test ajouté). Rien déployé, rien poussé.

## 1. Mesures sur mep-59

| Commande | Ligne du script | Gain | Marge sous 4 000 000 |
|---|---|---:|---:|
| `node scripts/preparer-deploiement.mjs copilot-chat` (aujourd'hui) | `copie 334 fichiers, 3964829 octets` | — | 35 171 |
| `… --noms-courts` (TAILLE-CHAT-1) | `copie 334 fichiers, 3640005 octets` | 324 824 (17 382 noms, 311 fichiers, 0 repli) | 359 995 |
| `… --fusion-declarations` (NOUVEAU, ce lot) | `copie 334 fichiers, 3925167 octets` | 39 662 (6 692 fusions, 277 fichiers, 0 repli) | 74 833 |
| **`… --noms-courts --fusion-declarations --max 3900000`** (recommandée) | **`copie 334 fichiers, 3600343 octets`** | **364 486** | **399 657** (299 657 sous la garde) |

Sans aucun drapeau, la copie (manifeste compris) est **identique octet pour octet** à celle d'avant ce lot (`diff -r` : 0 écart).

## 2. Vérification de `--noms-courts` sur mep-59 (point 1 de la mission)

| Contrôle | Résultat |
|---|---|
| Contrôles internes du script (empreinte « à renommage près » fichier par fichier, mêmes chemins suivis par la CLI, mêmes fichiers atteints) | 0 repli, 0 échec |
| Imports résolus : esbuild (déjà dans node_modules, 0.28.2) **regroupe** la copie depuis index.ts, dépendances `npm:` / `jsr:` / `https:` / `node:` à part | 334 fichiers atteints (= ceux de la CLI), **0 fichier introuvable, 0 export manquant, 0 avertissement** — avec et sans le drapeau |
| Noms de fichiers utilisés dynamiquement dans la copie : `import(…)`, `Deno.readTextFile*`, `Deno.readFile*`, `Deno.open`, `new URL(…, import.meta.url)`, `import.meta.resolve`, `eval`, `new Function`, `arguments` | **aucun** ; seule occurrence de `import.meta` : `src/lib/studio/chaineRendus/optionsChaine.ts` (`(import.meta).env` sous `try`, lecture Vite qui rend `undefined` sous Deno, même texte dans les deux copies). Deno n'est utilisé que par `Deno.env.get` (157) et `Deno.serve` (1). |
| Chargement réel de la COPIE sous le shim Deno/Node (`__outils__/deno-node.mjs`, `__outils__/charger-index.mjs`) | outils, outils par mode, prompts système, registre, exports **identiques à la source**, interrupteurs éteints et COPILOT_MISSION_CARTE allumé |
| **Bout en bout sur la COPIE** : gestionnaire HTTP réel (celui passé à `Deno.serve`), nouvelle sonde `scripts/sonde-handler-deploiement.mjs`, 6 requêtes | réponses (statut, en-têtes, corps), journal console et appels réseau tentés **identiques** à la source : OPTIONS 204 ; GET 404 ; POST sans jeton 401 ; POST jeton utilisateur 500 (client Supabase factice) ; POST clé de service `mission_tick` 500 (base factice) ; POST clé de service tranche de fond 200 `{"ok":true,"eteint":true}` |
| Suite des tests de copilot-chat (238 fichiers moins les 5 de taille) relancée sur une copie du dépôt dont les sources atteintes ont été **remplacées par la copie de déploiement** (avec élagage, comme en production) — A : copie par défaut, B : copie `--noms-courts --fusion-declarations` | A et B : 1 115 tests chacun (les fichiers qui importent un export élagué ne se chargent pas, dans les deux) ; **1 111 résultats identiques, 4 écarts**, tous des tests qui lisent le **texte** des sources avec une expression régulière (`appeler('…'` dans mission-fond.test.ts, `REGLE_AUTRE_LIEU,` dans chat-fiabilite-2.test.ts, `codeCommuneDuDealPourBareme(` dans bilan-indices-5-code-deal.test.ts, `bimPertinent(` dans bim16-chat.test.ts) : sans objet pour le comportement. Même constat que TAILLE-CHAT-1. |

Conclusion : la copie aux noms courts est fonctionnellement identique. Seule différence observable connue (déjà notée par
TAILLE-CHAT-1) : le texte d'un message d'erreur JavaScript produit **par un bogue** peut citer un nom court de variable
(« a.map is not a function ») ; les noms de fonctions des traces ne changent pas (vérifié ici : la réponse 500
« TypeError: getUserClient(...).auth.getUser is not a function » est la même dans la copie).

## 3. Autres gains examinés (point 2)

| Piste | Mesure | Gain | Retenue ? |
|---|---|---:|---|
| Commentaires et JSDoc retirés par un minifieur | déjà fait par le script depuis TAILLE-1 (la copie ne contient plus un seul commentaire hors directives) ; esbuild `minifyWhitespace` sur la copie actuelle : **+3 968 octets** (pire) | 0 | sans objet |
| esbuild `minifySyntax` (réécritures : `!0`, `void 0`, if → ternaires, constantes repliées…) | −83 092 octets mesurés | 83 Ko | **non** : réécrit le code (pas de contrôle d'équivalence jeton à jeton possible) |
| Fichiers de test, fixtures, goldens embarqués par erreur | la copie suit la fermeture des imports : 0 fichier `test` / `fixture` / `golden` / `mock` / `__outils__` | 0 | sans objet |
| Sauts de ligne restants | 7 740 dans toute la copie | < 8 Ko | non (gardés exprès : imports, return…) |
| Échappements `\uXXXX` / `\xXX`, nombres `1_000`, `0.5` | 84 échappements, 238 séparateurs, 450 `0.` | < 2 Ko | non (négligeable) |
| Gros tableaux de données dupliqués | catalogueCommandesStudio.json 159 Ko (tous les champs lus), ecln-prix 32 Ko, schéma projet 35 Ko (annotations déjà retirées) ; aucun doublon (TAILLE-CHAT-1) | 0 | sans objet |
| **Fusion des déclarations voisines** `const a=1;const b=2` → `const a=1,b=2` | 6 692 paires dans 277 fichiers | **39 662** | **oui, derrière `--fusion-declarations` (éteint)** |

### Pourquoi la fusion ne change rien à l'exécution
JavaScript évalue les déclarateurs d'une liste `const a=…,b=…` un par un, dans l'ordre, exactement comme deux instructions
successives : mêmes liaisons, même zone morte temporelle, même nom déduit d'une fonction anonyme (`const f=()=>…` garde
`f.name === 'f'`). Jamais touchés : `export const`, `declare`, `using` / `await using`, natures différentes
(`const` puis `let`), instructions sans `;` explicite, un commentaire entre les deux. Un saut de ligne entre les deux est
**gardé** (`,\n`) : mêmes numéros de ligne dans les traces, même découpage en lignes pour l'expression de la CLI.

Contrôles à chaque fichier (échec → le fichier reste tel quel, noté au manifeste `fusion_declarations.replis`) :
réanalyse sans erreur ; jetons de la sortie = jetons de l'entrée où chaque `;` fusionné devient `,` et le mot-clé suivant
disparaît ; mêmes déclarateurs, regroupés exactement comme prévu (bijection entre groupes attendus et groupes obtenus) ;
mêmes chemins suivis par la CLI ; puis, sur la copie entière, mêmes fichiers atteints depuis index.ts.

## 4. Ce qui a été fait

### `scripts/preparer-deploiement.mjs`

AVANT (en-tête, usage) :
```js
//     node scripts/preparer-deploiement.mjs copilot-chat --noms-courts   + noms courts (7, TAILLE-CHAT-1 : décision d'Albé ;
//                                                                         à passer AUSSI avec --verifier)
```
APRÈS :
```js
//     node scripts/preparer-deploiement.mjs copilot-chat --noms-courts   + noms courts (7, TAILLE-CHAT-1 : décision d'Albé ;
//                                                                         à passer AUSSI avec --verifier)
//     node scripts/preparer-deploiement.mjs copilot-chat --fusion-declarations   + fusion des déclarations (8, TAILLE-CHAT-2)
//   Commande de déploiement recommandée (TAILLE-CHAT-2 ; garde à 3 900 000 octets, marge sous le plafond de 4 000 000) :
//     node scripts/preparer-deploiement.mjs copilot-chat --noms-courts --fusion-declarations --max 3900000
```
(et, plus haut dans l'en-tête, le paragraphe « TAILLE-CHAT-2 (19/12) … 8. FUSION DES DÉCLARATIONS VOISINES » ajouté avant
« les sources ne sont JAMAIS modifiées ».)

AVANT (juste avant `const sha256 = …`) : rien.
APRÈS : `natureDeclaration(st)`, `groupesDeclarateurs(sf)` et **`export function fusionnerDeclarations(chemin, texte)`**
→ `{ texte, fusions, octets }` (règles et contrôles du §3).

AVANT (genererCopie, après les noms courts) :
```js
  const copie = mesurerCopie();
  const manquants = copie.avertissements.filter(…);
```
APRÈS :
```js
  // TAILLE-CHAT-2 : fusion des déclarations voisines, SEULEMENT sur demande (options.fusionDeclarations === true).
  let fusion = null;
  if (options.fusionDeclarations === true) {
    … fusionnerDeclarations sur chaque .ts/.mts/.js/.mjs de la copie (pas .d.ts) ; repli fichier par fichier ;
    … contrôle bloquant : mêmes fichiers atteints depuis index.ts
  }
  const copie = mesurerCopie();
  const manquants = copie.avertissements.filter(…);
```
AVANT (manifeste) :
```js
      ...(nomsCourts ? { noms_courts: nomsCourts } : {}),
```
APRÈS :
```js
      ...(nomsCourts ? { noms_courts: nomsCourts } : {}),
      ...(fusion ? { fusion_declarations: fusion } : {}),
```
AVANT (principal) :
```js
    g = genererCopie(racine, nom, { elagage: !args.includes("--sans-elagage"), nomsCourts: args.includes("--noms-courts") });
…
      console.error(`Régénérer : node scripts/preparer-deploiement.mjs ${nom}`);
```
APRÈS :
```js
    g = genererCopie(racine, nom, { elagage: !args.includes("--sans-elagage"), nomsCourts: args.includes("--noms-courts"), fusionDeclarations: args.includes("--fusion-declarations") });
…
      console.error(`Régénérer : node scripts/preparer-deploiement.mjs ${args.filter((a) => a !== "--verifier").join(" ") || nom}`);
```
(le conseil « Régénérer » redonne désormais les drapeaux utilisés ; la garde `--max N` existait déjà : code 1,
« ÉCHEC : la copie dépasse le plafond (X > N octets) », **rien n'est écrit**.)

### Nouveau : `scripts/sonde-handler-deploiement.mjs`
Charge un index.ts (source ou copie) sous le shim, capture le gestionnaire de `Deno.serve`, envoie 6 requêtes fixes,
écrit statut / en-têtes / corps / journal / appels réseau tentés dans un JSON. Variables d'environnement fixées par la
sonde (valeurs factices, interrupteurs éteints), `fetch` remplacé (noté puis refusé) : aucun réseau, résultat indépendant du poste.

### Nouveau test : `supabase/functions/copilot-chat/taille-chat-2-deploiement.test.ts` (5 tests)
Cas d'école de la fusion (blocs, `case`, `catch`, chaînes de trois, fonctions anonymes, déclarations imbriquées, saut de
ligne gardé) ; cas refusés (export, declare, using, natures différentes, sans `;`, commentaire, syntaxe invalide) ; chemins
suivis par la CLI ; **copie réelle `--noms-courts --fusion-declarations`** : 0 repli, ≤ 3 900 000, esbuild atteint les
334 mêmes fichiers sans erreur, chargée = source (2 jeux d'interrupteurs), **sonde HTTP copie = source** ; garde `--max 1000` → code 1, rien d'écrit.

## 5. Tests

| Contrôle | Résultat |
|---|---|
| `taille-chat-2-deploiement.test.ts` | 5 / 5 (2 min 40) |
| Tests de taille existants (taille-deploiement, taille-chat-1-noms-courts, allegement-deploiement, allegement-1-deploiement, allegement-schema-deploiement) + le nouveau | **27 / 27** (6 min) |
| Suite copilot-chat sur les sources (233 fichiers) | 1 848 tests, 1 824 ok, 10 rouges (rouges connus Deno/PGlite de la base ; le lot ne touche aucune source) |
| Suite copilot-chat sur la copie (A défaut / B recommandée) | 1 111 / 1 115 identiques ; 4 écarts = tests qui lisent le texte (§2) |
| `preparer-deploiement … --noms-courts --fusion-declarations --max 3900000 --verifier` | 0 écart |
| Copie par défaut avant / après le lot | identique octet pour octet (manifeste compris) |
| `npx tsc -b` | 0 erreur |
| `npm test` | 2770 / 2754 / 0 (16 sautés), = base |
| `npx vite build` | non lancé (src/ non touché) |

## 6. Ce que verra Albé
Rien tant que la commande de déploiement ne change pas. Avec la commande recommandée : même fonction, 364 Ko de moins
à téléverser, et un échec net (code 1, rien d'écrit) si un jour la copie dépasse 3 900 000 octets.

## 7. Décisions pour Albé
1. **Adopter la commande de déploiement** `node scripts/preparer-deploiement.mjs copilot-chat --noms-courts --fusion-declarations --max 3900000`
   (recommandé). Sinon rien ne change (copie par défaut identique).
2. Plus tard (non fait, changent le contenu ou le démarrage) : projection de catalogueExterieur.ts côté serveur (~80 Ko) ;
   règles du prompt système vers une table / le Storage (~240 Ko) ; esbuild `minifySyntax` (~83 Ko, réécrit le code).
3. Attention : si la garde échoue, l'ANCIENNE copie reste sur le disque (le script n'écrit rien) — ne déployer que si
   `$LASTEXITCODE -eq 0` (c'est ce que fait la procédure ci-dessous).

## 8. Procédure de vérification et de déploiement (PowerShell, sur le PC d'Albé)

```powershell
$ErrorActionPreference = 'Stop'
Set-Location C:\Users\maigr\Dev\mimmoza-front-v2
node --version   # 22.18 ou plus
$SHIM = './supabase/functions/copilot-chat/__outils__/deno-node.mjs'
$CMD  = @('scripts/preparer-deploiement.mjs', 'copilot-chat', '--noms-courts', '--fusion-declarations', '--max', '3900000')

# 1) Copie de référence (sans drapeau) : attendu « copie 334 fichiers, 3964829 octets » sur mep-59
node scripts/preparer-deploiement.mjs copilot-chat

# 2) Copie recommandée + garde : attendu « copie 334 fichiers, 3600343 octets » sur mep-59, code 0
node @CMD
if ($LASTEXITCODE -ne 0) { throw "copie refusée (code $LASTEXITCODE)" }
node @CMD --verifier
if ($LASTEXITCODE -ne 0) { throw "copie non à jour" }
node scripts/taille-fonction.mjs copilot-chat --max 3900000
if ($LASTEXITCODE -ne 0) { throw "mesure CLI au-dessus de 3 900 000" }

# 3) Bout en bout : le gestionnaire HTTP de la COPIE répond comme celui de la SOURCE
node --experimental-transform-types --no-warnings --import $SHIM scripts/sonde-handler-deploiement.mjs supabase/functions/copilot-chat/index.ts $env:TEMP\sonde-source.json
node --experimental-transform-types --no-warnings --import $SHIM scripts/sonde-handler-deploiement.mjs supabase/.deploiement/copilot-chat/supabase/functions/copilot-chat/index.ts $env:TEMP\sonde-copie.json
if ((Get-FileHash $env:TEMP\sonde-source.json).Hash -ne (Get-FileHash $env:TEMP\sonde-copie.json).Hash) { throw "la copie ne répond pas comme la source" } else { "Sonde HTTP : copie = source" }

# 4) Tests de taille (environ 10 min)
node --experimental-transform-types --no-warnings --import $SHIM --import ./scripts/crochets-tests.mjs --test supabase/functions/copilot-chat/taille-chat-2-deploiement.test.ts supabase/functions/copilot-chat/taille-chat-1-noms-courts.test.ts supabase/functions/copilot-chat/taille-deploiement.test.ts
if ($LASTEXITCODE -ne 0) { throw "tests de taille en échec" }

# 5) Déploiement (seulement quand Albé le décide) : regénérer JUSTE AVANT, avec la garde
node @CMD
if ($LASTEXITCODE -eq 0) { npx supabase functions deploy copilot-chat --project-ref fwvrqngbafqdaekbdfnm }
```

## 9. Récapitulatif pour Codex (autonome)
```
LOT TAILLE-CHAT-2 — copie de déploiement de copilot-chat (site mimmoza-front-v2), branche taille-chat-2 depuis mep-59 (61cd179f).
Rien déployé, rien poussé. Aucun fichier de code de supabase/functions modifié.

CONTEXTE : copilot-chat se déploie depuis une COPIE compacte générée (supabase/config.toml entrypoint
./.deploiement/copilot-chat/supabase/functions/copilot-chat/index.ts) par scripts/preparer-deploiement.mjs. Plafond Mimmoza
4 000 000 octets (Supabase : 5 Mo). Sur mep-59 la copie par défaut pèse 3 964 829 octets (marge 35 Ko).

VÉRIFIÉ : le drapeau --noms-courts (TAILLE-CHAT-1) donne une copie fonctionnellement identique : 0 repli ; esbuild regroupe
la copie (334 fichiers, 0 import ni export manquant) ; aucun nom de fichier utilisé dynamiquement (ni import(), ni
Deno.readTextFile, ni new URL(…, import.meta.url)) ; la copie CHARGÉE sous le shim expose les mêmes outils/prompts/registre ;
son gestionnaire HTTP (Deno.serve) répond exactement comme la source à 6 requêtes ; suite copilot-chat relancée sur la copie :
seuls 4 tests qui lisent le TEXTE des sources diffèrent.

AJOUTÉ :
- scripts/preparer-deploiement.mjs : étape 8 « --fusion-declarations » (éteinte par défaut) : const a=1;const b=2 →
  const a=1,b=2 (let, var idem ; jamais export/declare/using ; saut de ligne gardé). Contrôles par fichier (jetons, groupes
  de déclarateurs, chemins CLI) + fichiers atteints. Manifeste : allegement.fusion_declarations. Conseil « Régénérer » avec
  les drapeaux utilisés. Export : fusionnerDeclarations(chemin, texte).
- scripts/sonde-handler-deploiement.mjs : sonde HTTP de bout en bout (source ou copie), sans réseau.
- supabase/functions/copilot-chat/taille-chat-2-deploiement.test.ts : 5 tests.
TAILLES (ligne « copie ») : défaut 3 964 829 ; --noms-courts 3 640 005 ; --fusion-declarations 3 925 167 ;
les deux 3 600 343 (−364 486). Copie par défaut inchangée octet pour octet.
COMMANDE DE DÉPLOIEMENT RECOMMANDÉE (garde 3 900 000, code 1 et rien d'écrit au-dessus) :
  node scripts/preparer-deploiement.mjs copilot-chat --noms-courts --fusion-declarations --max 3900000
  if ($LASTEXITCODE -eq 0) { npx supabase functions deploy copilot-chat --project-ref fwvrqngbafqdaekbdfnm }
NON RETENU : esbuild minifyWhitespace (+4 Ko), minifySyntax (−83 Ko mais réécrit le code), projection de catalogues, prompts en base.
```
