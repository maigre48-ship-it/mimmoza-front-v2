# TAILLE-CHAT-1 — regagner de la marge sous le plafond de 4 000 000 octets de copilot-chat (17/12/2026)

Branche `taille-chat-1`, partie de `m17-reserve-1` (2afcc555). Seul lot autorisé à toucher `supabase/functions/copilot-chat`
cette nuit ; **aucun fichier de `supabase/functions/` n'a été modifié** (un test ajouté), seuls deux scripts changent.

## 1. État des lieux (mesure)

`node scripts/preparer-deploiement.mjs copilot-chat` (base m17-reserve-1) :

    copilot-chat : sources 354 fichiers, 7759719 octets -> copie 329 fichiers, 3912787 octets (3.913 Mo ; plafond 4000000)

Marge : **87 213 octets**.

Ce que fait déjà la copie (lu dans `scripts/preparer-deploiement.mjs`) : fermeture des imports exactement comme la CLI
Supabase (regex `importPathPattern`), commentaires retirés, types effacés, espaces / sauts de ligne / ponctuation finale
retirés, annotations des `*.schema.json` retirées, JSON compactés, **élagage** des fonctions et constantes de premier
niveau que rien n'utilise (620 déclarations, 253 Ko). La copie est donc déjà « minifiée », sauf sur un point : **les noms**.

### Plus gros fichiers de la copie (octets, après compactage)

| Fichier | Octets | Contenu |
|---|---:|---|
| supabase/functions/copilot-chat/index.ts | 512 043 | dont 243 545 de chaînes (règles du prompt système, descriptions d'outils) |
| src/spaces/promoteur/shared/echangeStudio/catalogueCommandesStudio.json | 159 002 | catalogue des 176 commandes du Studio (tous les champs sont lus par agent-bim17 : recherche, schéma, prérequis, coût, exemples) |
| supabase/functions/copilot-chat/agent/studio.ts | 157 833 | dont 52 888 de chaînes |
| src/spaces/copilot/studio3d/catalogueExterieur.ts | 143 666 | dont 101 341 de chaînes (fichier GÉNÉRÉ ; 266 entrées) |
| supabase/functions/copilot-chat/agent/mission.ts | 82 411 | |
| supabase/functions/copilot-chat/agent/mission-carte-reels.ts | 79 740 | |
| supabase/functions/copilot-chat/agent/variantes-sources.ts | 52 180 | |
| src/lib/studio/modeleBatiment.ts | 50 019 | |
| supabase/functions/copilot-chat/agent/conception.ts | 49 443 | |
| supabase/functions/_shared/extension/parcours.ts | 47 770 | |
| supabase/functions/copilot-chat/agent/agent-bim17.ts | 47 362 | |
| supabase/functions/copilot-chat/agent/mission-carte.ts | 46 607 | |
| supabase/functions/_shared/conversation/blocs.ts | 43 176 | |

Par dossier : `copilot-chat/agent` 1 358 Ko, `copilot-chat` (index.ts) 522 Ko, `src/spaces/copilot/studio3d` 351 Ko,
`src/.../echangeStudio` 217 Ko, `src/lib/studio` 194 Ko, `_shared/extension` 176 Ko, `_shared/mission-carte` 114 Ko.

### Répartition des octets des scripts de la copie (3 686 561 octets de .ts)

| Nature | Octets |
|---|---:|
| Identifiants (noms de variables, fonctions, imports, propriétés) | 1 450 950 |
| Chaînes `'…'` / `"…"` | 1 036 841 |
| Gabarits `` `…` `` | 286 573 |
| Reste (mots-clés, ponctuation) | ~ 912 000 |
| JSON (hors scripts) | 294 763 |

## 2. Pistes examinées (ordre gain / risque)

| Piste | Mesure | Gain | Retenue ? |
|---|---|---:|---|
| Fichiers copiés jamais importés (tests, outils) | la copie suit la fermeture des imports ; 0 fichier de test ou d'outil dedans ; 2 fichiers atteints seulement par un `import './x.ts'` nu (70 octets en tout) | ~0 | sans objet |
| Code mort prouvé | l'élagage existant est déjà à point fixe ; essai d'un élagage plus fin (ne plus compter `o.nom` comme un usage de `nom`) : **181 octets** | 181 o | non (négligeable) |
| Doublons de modules | aucun fichier identique (empreintes md5) ; les homonymes (`moteur.ts`, `parcours.ts`…) sont des modules différents | 0 | sans objet |
| Chaînes répétées | chaînes ≥ 60 car. répétées : 21 Ko au total, surtout dans catalogueExterieur.ts | ~20 Ko | non (gain faible, réécriture du code de la copie) |
| `true`/`false` → `!0`/`!1` | 2 762 occurrences | ~5 Ko | non |
| Champs de catalogueExterieur.ts jamais lus par le serveur (`apercu`, `sources`, `description`, `refRegistre`, `studio`, `chat`, `id`) | le serveur ne lit que `nature, rendu, refStudio, nom, famille, application, noteRendu, choixBrief[].champ` | ~80 Ko | **non** : projection de données propre à un fichier, fragile (un futur lecteur de `e.description` côté serveur lirait `undefined` sans alerte) — à décider (voir §6) |
| Règles du prompt système vers Storage / table | 243 Ko de chaînes dans index.ts | ~240 Ko | **non** (demande la base ou le Storage, change le démarrage) — décrit seulement |
| **Noms courts dans la copie** (variables, paramètres, noms locaux d'import) | mesuré sur la copie réelle | **320 689 o** | **oui, derrière `--noms-courts` (éteint)** |
| Noms courts étendus aux fonctions | esbuild `minifyIdentifiers` (estimation) : 516 Ko au total | +~115 Ko | **non** : change `f.name` et les traces d'erreur des journaux |

Conclusion de la mesure : **aucune piste « sans renommage » ne rapporte plus de quelques Ko** ; tout ce qui pèse est du
contenu (prompts, catalogues) ou des noms. Le seul levier à 300 Ko+ sans toucher au contenu, ce sont les noms, dans la
copie seulement. La consigne excluant le « renommage massif », il est livré **éteint** : sans le drapeau, la copie est la
même octet pour octet qu'avant ce lot.

## 3. Ce qui a été fait

### Nouveau : `scripts/noms-courts-deploiement.mjs`
`raccourcirNoms(chemin, texte, cheminsSuivis)` et `empreinteRenommage(chemin, texte)`.

- **Renommés** (dans la copie seulement) : variables `const/let/var`, paramètres, variables de `catch`, noms pris par
  déstructuration, y compris au premier niveau du module ; **nom local d'un import** (`import { valeurInterrupteur }` →
  `import { valeurInterrupteur as a }` : le module importé et la fonction importée ne changent pas, `f.name` non plus).
- **Jamais renommés** : fonctions et classes déclarées ; toute variable qui reçoit une fonction ou une classe ANONYME
  (`const f = () => …`, `x = function () {}`, `(f = () => …)` : JavaScript en tire `f.name`, que l'on garde) ; tout ce
  qui est exporté (`export const`, `export { x }`, `export default x`) ; `import type` ; propriétés ; paramètres-propriétés ;
  étiquettes ; globales. Un fichier qui contient `eval` ou `with` n'est pas touché.
- Chaque variable reçoit un nom **neuf, unique dans le fichier, absent du fichier** (aucune capture possible) ; les plus
  utilisées d'abord ; un renommage qui ne gagne rien n'est pas fait. `{ x }` est écrit `{ x: a }` (la clé reste `x`).
- **Contrôles à chaque fichier** (échec → le fichier garde ses noms, noté au manifeste `noms_courts.replis`) :
  réanalyse sans erreur ; **empreinte « à renommage près »** identique (arbre syntaxique complet, chaque identifiant
  remplacé par sa variable de rattachement résolue par le vérificateur de TypeScript **dans chacun des deux textes** :
  une capture, une référence devenue globale ou un `export { x }` cassé changent l'empreinte — testé) ; mêmes chemins
  suivis par la CLI Supabase.

### `scripts/preparer-deploiement.mjs` — étape 7, sur demande

AVANT (appel) :
```js
    g = genererCopie(racine, nom, { elagage: !args.includes("--sans-elagage") });
```
APRÈS :
```js
    g = genererCopie(racine, nom, { elagage: !args.includes("--sans-elagage"), nomsCourts: args.includes("--noms-courts") });
```

AVANT (genererCopie, après l'élagage) :
```js
  const copie = mesurerCopie();
  const manquants = copie.avertissements.filter(…);
```
APRÈS :
```js
  // TAILLE-CHAT-1 : noms courts (variables et noms locaux d'import), SEULEMENT sur demande (options.nomsCourts === true).
  let nomsCourts = null;
  if (options.nomsCourts === true) {
    … raccourcirNoms sur chaque .ts/.mts/.js/.mjs de la copie ; repli fichier par fichier si contrôle en échec ;
    … contrôle bloquant : mêmes fichiers atteints depuis index.ts
  }
  const copie = mesurerCopie();
  const manquants = copie.avertissements.filter(…);
```
Manifeste : `allegement.noms_courts = { fichiers, renommes, octets, replis }` **seulement** avec le drapeau (sans lui, le
manifeste est inchangé, d'où `--verifier` à 0 écart sur une copie générée avant ce lot).

### Test ajouté : `supabase/functions/copilot-chat/taille-chat-1-noms-courts.test.ts` (6 tests)
Cas d'école (portées, masquage, `catch`, déstructuration, imports, globale homonyme, étiquettes, classes, `eval`, noms de
fonctions gardés, exports gardés) ; le contrôle voit une capture, une variable devenue globale, un `export { x }` cassé ;
**la copie réelle AVEC noms courts est CHARGÉE** (même outil `__outils__/charger-index.mjs` qu'ALLÈGEMENT-1) et comparée à
la source caractère pour caractère (outils, outils par mode, prompts système, registre, noms exportés) et aux goldens
(lus, jamais regénérés) — interrupteurs éteints, COPILOT_MISSION_CARTE allumé, COPILOT_SYNTHESE_URBANISME allumé.

## 4. Résultats

| | Avant (m17-reserve-1) | Après, par défaut | Après, `--noms-courts` |
|---|---|---|---|
| Ligne du script | `copie 329 fichiers, 3912787 octets` | `copie 329 fichiers, 3912787 octets` (identique) | `copie 329 fichiers, 3592098 octets` |
| Marge sous 4 000 000 | 87 213 | 87 213 | **407 902** |
| Gain | — | 0 | **320 689 octets** (17 138 noms dans 306 fichiers, 0 repli) |

### Tests (preuve d'absence de changement)

| Contrôle | Base m17-reserve-1 | taille-chat-1 |
|---|---|---|
| Tests des fonctions sous Node (468 fichiers) | 3316 / 3281 ok / **16 rouges** | 3322 / 3287 ok / **16 rouges, les mêmes** (+6 tests TAILLE-CHAT-1 verts, aucune autre différence test par test) |
| `npm test` | 2680 / 2664 / 0 | 2680 / 2664 / 0 |
| `npx tsc -b` | — | 0 erreur |
| tsc `copilot-chat/index.ts` (`__outils__/tsc/tsconfig.index.json`) | — | 0 erreur |
| Goldens copilot-chat | — | **inchangés, rien regénéré** ; ils passent tels quels, y compris contre la copie aux noms courts CHARGÉE |
| `preparer-deploiement.mjs copilot-chat --verifier` | — | 0 écart ; et copie par défaut **identique octet pour octet** (`diff -r`, manifeste compris) à celle de la base |
| `… --noms-courts --verifier` | — | 0 écart |
| `npx vite build` | — | non lancé (consigne ; le site ne change pas) |

**Preuve supplémentaire, comportementale** : la suite complète des tests des fonctions a été relancée deux fois sur une
copie du dépôt dont les sources atteintes par copilot-chat avaient été REMPLACÉES par la copie de déploiement (sans
élagage, pour garder tous les exports) — A sans noms courts, B avec. A et B : 3297 tests ; **les seuls écarts (6) sont des
tests qui lisent le TEXTE des sources** pour y chercher un nom (`bimPertinent([userText`, `habillageAvecDefauts(`,
`const GATE_OUTPUT_TOKENS`, `appeler('…'`, `codeCommuneDuDealPourBareme(`, lecteurs d'interrupteurs), plus le test
TAILLE-CHAT-1 lui-même rejoué sur des sources déjà raccourcies (il a révélé une borne trop basse de la boucle
d'attribution des noms — corrigée, sans effet sur la copie réelle). Tous les tests qui EXÉCUTENT le code (~3 170)
donnent le même résultat avec et sans noms courts.

## 5. Ce que verra Albé
Rien tant que le drapeau n'est pas passé : même copie, même déploiement. Avec `--noms-courts`, la fonction se comporte
de la même façon ; deux différences seulement, à connaître :
1. le texte d'un message d'erreur JavaScript produit **par un bogue** cite le nom court (« a.map is not a function » au lieu
   de « communes.map is not a function ») — les noms de fonctions des traces d'erreur, eux, ne changent pas ;
2. la copie est moins lisible à l'œil (elle l'était déjà peu : sans commentaires ni sauts de ligne).

## 6. Décisions pour Albé
1. **Activer les noms courts ?** (recommandé : +320 Ko de marge, 0 repli, équivalence prouvée fichier par fichier et sur la
   fonction chargée). Si oui, déployer avec :
   `node scripts/preparer-deploiement.mjs copilot-chat --noms-courts` puis
   `node scripts/preparer-deploiement.mjs copilot-chat --noms-courts --verifier`.
   Sinon rien ne change. (Option : en faire le défaut dans un lot suivant, une ligne.)
2. Plus tard, si la marge refond encore : projection de catalogueExterieur.ts côté serveur (~80 Ko, demande un garde-fou
   dédié) ; règles du prompt système vers une table ou le Storage (~240 Ko, change le démarrage, demande la base) ;
   plafond Mimmoza 4 000 000 contre limite Supabase 5 Mo (5 242 880) — choix de marge, pas technique.
