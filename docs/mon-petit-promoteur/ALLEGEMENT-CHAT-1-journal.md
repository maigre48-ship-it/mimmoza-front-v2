# ALLÈGEMENT-CHAT-1 — journal (08/12/2026)

Branche site `allegement-chat-1`, partie de `mpp-integration-14` = 43563849 (prochaine mise en production).
Objectif : regagner au moins 400 Ko sous le plafond de 4 000 000 octets de la copie compacte de `copilot-chat`, SANS
changement de comportement. **Résultat : 3 967 831 → 3 177 812 octets (−790 019 o, −19,9 %) ; marge 32 169 → 822 188 o.**

Aucune source de la fonction n'est modifiée : seule l'étape de préparation (`scripts/preparer-deploiement.mjs`) produit
une copie plus maigre. Un test NOUVEAU (`copilot-chat/allegement-deploiement.test.ts`) ; aucun test existant touché,
aucun golden régénéré, aucune migration, aucun paquet installé, aucun déploiement.

## 1. Mesure (copie TAILLE-1 sur 43563849)

Les commentaires et l'indentation étaient DÉJÀ retirés (TAILLE-1). Ce qui restait :
- **annotations de type** (interfaces, types, `: T`, `as T`, génériques) : envoyées telles quelles alors que Deno les jette ;
- **fichiers atteints seulement par `import type`** : la CLI suit tout `import … from '…'` par expression régulière, donc
  16 fichiers (≈ 178 Ko, dont `_shared/urbanisme/regles.ts`, `enveloppe.ts`, `synthese.ts`, `ouvrirStudio3D.ts`…)
  partaient sans jamais être exécutés par `copilot-chat` ;
- **espaces entre jetons** (`a = b`, `f(a, b)`) : ≈ 418 000 espaces dans la copie, dont une bonne part inutile ;
- de grosses chaînes (consignes et descriptions d'outils : ≈ 451 Ko des 527 Ko d'`index.ts`) et deux catalogues
  (`catalogueCommandesStudio.json` 159 Ko, `catalogueExterieur.ts` 149 Ko) : données, non touchées (voir § 6).
- Pas de doublon de fichier, aucun fichier de test ni fixture dans la copie.

## 2. Tailles avant / après, par grand poste (octets téléversés)

| Poste | Avant (TAILLE-1) | Après (ALLÈGEMENT-CHAT-1) | Gain |
|---|---:|---:|---:|
| `supabase/functions/copilot-chat/**` (.ts) | 1 600 144 | 1 407 460 | −192 684 |
| `supabase/functions/_shared/**` + autres fonctions (.ts) | 1 084 290 | 725 462 | −358 828 |
| `src/**` (.ts) | 1 081 015 | 842 508 | −238 507 |
| `.json` (catalogue Studio, schéma projet, …) | 202 382 | 202 382 | 0 |
| **Total** | **3 967 831** (228 fichiers) | **3 177 812** (212 fichiers) | **−790 019** |
| Marge sous 4 000 000 | 32 169 | **822 188** | |

Plus gros fichiers : `index.ts` 554 675 → 527 313 ; `agent/studio.ts` 187 074 → 156 710 ; `catalogueExterieur.ts`
159 342 → 149 184 ; `modeleBatiment.ts` 85 912 → 66 860 ; `mimmozaProjetV2.ts` 67 975 → 49 356.
Bilan du manifeste : types effacés dans 223 fichiers, gardés dans 3 (`index.ts`, `agent/mission.ts`,
`agent/budget-trace.ts` : paramètres-propriétés refusés par l'effaceur), resserrement sur 225, **0 repli**,
16 sources plus envoyées.

## 3. Changements (AVANT / APRÈS) — `scripts/preparer-deploiement.mjs` seul

### 3.1 Trois étapes de plus dans `compacterFichier`
AVANT
```js
export function compacterFichier(chemin, contenu) {
  if (/\.(ts|tsx|mts|js|mjs|jsx)$/.test(chemin)) return Buffer.from(compacterScript(chemin, new TextDecoder().decode(contenu)), "utf8");
  if (chemin.endsWith(".json")) return Buffer.from(compacterJson(chemin, new TextDecoder().decode(contenu)), "utf8");
  return Buffer.from(contenu);
}
```
APRÈS
```js
export function compacterFichier(chemin, contenu, bilan = nouveauBilan()) {
  if (/\.(ts|tsx|mts|js|mjs|jsx)$/.test(chemin)) {
    const source = new TextDecoder().decode(contenu);
    const prudent = compacterScript(chemin, source); // TAILLE-1 seul : c'est aussi le repli
    let texte = source;
    let efface = false;
    if (EFFACEMENT_DISPONIBLE && /\.(ts|mts)$/.test(chemin) && !chemin.endsWith(".d.ts")) {
      try {
        texte = effacerTypes(source);   // module.stripTypeScriptTypes(texte, { mode: "strip" }) de Node
        efface = true;
      } catch {
        bilan.types_gardes.push(chemin); // enum, paramètre-propriété, namespace : types gardés
      }
    }
    let sortie = efface ? compacterScript(chemin, texte) : prudent;
    let resserre = false;
    if (!/\.(tsx|jsx)$/.test(chemin)) {
      const r = resserrerScript(chemin, sortie);
      if (cheminsSuivis(r) === cheminsSuivis(sortie)) { sortie = r; resserre = true; }
    }
    if (sortie !== prudent && empreinteJs(chemin, source) !== empreinteJs(chemin, sortie)) {
      bilan.replis.push(chemin);
      return Buffer.from(prudent, "utf8");
    }
    if (efface) bilan.types_effaces++;
    if (resserre) bilan.resserres++;
    return Buffer.from(sortie, "utf8");
  }
  if (chemin.endsWith(".json")) return Buffer.from(compacterJson(chemin, new TextDecoder().decode(contenu)), "utf8");
  return Buffer.from(contenu);
}
```
1. **Effacement des types** — `module.stripTypeScriptTypes` de Node, mode « strip » : chaque annotation devient des
   blancs, RIEN n'est réécrit ni déplacé (c'est la même famille de transformation que celle qui fait tourner tous nos
   tests sous Node). Les `import type` / `export type` / spécificateurs `type X` disparaissent : les fichiers qui ne
   servaient qu'aux types ne sont plus atteints par la CLI, donc plus envoyés. Refus (enum, paramètre-propriété,
   namespace, `<T>x`) → le fichier garde ses types, rien d'autre ne change.
2. **Resserrement** (`resserrerScript`) — une espace entre deux jetons n'est retirée que si elle ne sert à rien
   (`a = b` → `a=b`) ; jamais un saut de ligne (insertion automatique des points-virgules), jamais après `import` /
   `export` (l'expression de la CLI exige un blanc), jamais entre deux caractères de mot, entre deux opérateurs
   (`a - -b`, `a ? .5`), autour d'un `/`, ni entre un nombre et un point (`1 .toString()`). Contrôlé par le même
   contrôle jeton à jeton que TAILLE-1 (nature, texte, sauts de ligne) ET par l'égalité des chemins que suivrait la CLI.
   Jamais sur .tsx / .jsx.
3. **Contrôle de bout en bout** (`empreinteJs`) — TypeScript (`transpileModule`, ESNext) compile la SOURCE d'origine
   et la COPIE en JavaScript ; on compare les deux arbres syntaxiques (nature de chaque nœud, opérateurs, `let/const`,
   chaînage optionnel, identifiants, littéraux) en ignorant seulement les parenthèses (l'arbre porte déjà la priorité),
   les virgules finales et un `export {}` vide. Différence → **repli** sur la copie TAILLE-1 du fichier, noté au
   manifeste. Sur 43563849 : 0 repli. Le test nouveau vérifie que ce contrôle voit `b - c` / `b + c`, `(a?.b).c` /
   `a?.b.c`, `let` / `const`, un littéral ou un chemin d'import changés.

### 3.2 Fin de fichier toujours comptée comme jeton (`jetons`)
AVANT
```js
    if (estJSDoc(n)) return; // un commentaire JSDoc est rangé dans l'arbre : c'est du blanc pour nous
    const enfants = n.getChildren(sf);
```
APRÈS
```js
    if (estJSDoc(n)) return; // un commentaire JSDoc est rangé dans l'arbre : c'est du blanc pour nous
    if (n.kind === ts.SyntaxKind.EndOfFileToken) {
      // ALLÈGEMENT-CHAT-1 : la fin de fichier est TOUJOURS un jeton, même quand un JSDoc s'y rattache
      // (fichier de types dont il ne reste que des commentaires une fois les types effacés).
      sortie.push({ kind: n.kind, debut: n.getStart(sf), fin: n.end });
      return;
    }
    const enfants = n.getChildren(sf);
```
(Sans cela, un fichier de types vidé faisait échouer le contrôle « 0 jeton / 1 jeton ».) Le contrôle jeton à jeton de
`compacterScript` est extrait tel quel en `verifierMemesJetons` pour servir aussi au resserrement.

### 3.3 Seuls les fichiers atteints sont écrits ; manifeste enrichi (`genererCopie`)
AVANT
```js
  const manquants = copie.avertissements.filter((a) => a.startsWith("failed to read file") && a.includes(`${prefixe}/`));
  const manifeste = {
    fonction: nomFonction,
    genere_par: "scripts/preparer-deploiement.mjs (TAILLE-1)",
    …
    copie_fichiers: copie.nombre,
    sources: empreintes,
  };
```
APRÈS
```js
  const manquants = copie.avertissements.filter((a) => a.startsWith("failed to read file") && a.includes(`${prefixe}/`));
  const atteints = new Set(copie.fichiers.map((f) => f.chemin));
  for (const k of [...fichiers.keys()]) if (!atteints.has(k)) fichiers.delete(k);
  const manifeste = {
    fonction: nomFonction,
    genere_par: "scripts/preparer-deploiement.mjs (TAILLE-1 + ALLÈGEMENT-CHAT-1)",
    node: process.versions.node,
    typescript: ts.version,
    …
    copie_fichiers: copie.nombre,
    allegement: { ...bilan, sources_non_envoyees: source.nombre - copie.nombre },
    sources: empreintes,
  };
```

### 3.4 Node 22.18+ exigé pour générer (`principal`)
APRÈS (ajout en tête de `principal`)
```js
  if (!EFFACEMENT_DISPONIBLE) {
    console.error(`ÉCHEC : Node ${process.versions.node} ne sait pas effacer les types (module.stripTypeScriptTypes). Node 22.18+ requis.`);
    process.exit(2);
  }
```
`genererCopie` appelée sous Deno (test TAILLE-1 lancé par `deno test`) se contente du compactage TAILLE-1 pour les .ts.
L'en-tête du script décrit les trois étapes. Temps de génération : ≈ 6 s → ≈ 30 s (deux compilations par fichier).

## 4. Tests (VM Linux, Node 22.23.5, adaptateur `deno-node.mjs`, `MAJ_GOLDEN` non défini, aucune commande coupée comptée)

| Suite | Résultat |
|---|---|
| Goldens (sans régénération) | registre-golden **17/17**, urbanisme **11/11**, mission-carte **11/11**, registre-integration **4/4**, faisabilité allumée **10/10** |
| Banc de fiabilité | **67 cas — 63 vert(s), 1 rouge(s)** (FIA-A06 seul), 3 n/t ; « 0 régression(s), 0 amélioration(s) » |
| Serveur : 245 fichiers `supabase/functions/**/*.test.ts`, un processus par fichier (script modifié en place) | **1 757 réussis, 16 échecs** = les 16 d'environnement connus (PGlite ×10 dont conception-c9, extractionPdf/unpdf, agent-action-envoyer-v1/pdf-lib, interior-architect-v1 ×4) |
| Nouveau `allegement-deploiement.test.ts` | **4/4** |
| `taille-deploiement.test.ts` (TAILLE-1, inchangé) | **5/5** |
| tsc `copilot-chat/__outils__/tsc/tsconfig.index.json` | **0 erreur** (code 0) |
| `preparer-deploiement.mjs copilot-chat` puis `--verifier` | 212 fichiers, 3 177 812 o ; **0 écart** (code 0) |
| `taille-fonction.mjs copilot-chat --max 4000000` (et `--max 3600000`) | code 0 / code 0 |

**Essai supplémentaire « la copie à la place des sources »** : les 212 fichiers de la copie recopiés sur leurs sources
dans le clone de travail (puis `git checkout` pour revenir), et les suites relancées sur ce code allégé, c'est-à-dire
sur le code qui partira :
- goldens registre 17/17, urbanisme 11/11, mission-carte 11/11, faisabilité allumée 10/10 ; banc **63 verts, seul rouge
  FIA-A06, 0 régression** ;
- suite serveur : 1 773 cas (le même total), 1 718 réussis, 55 échecs = les 16 d'environnement + 39 dans des tests qui
  LISENT le texte source d'`index.ts` ou d'un module (`readTextFileSync` + expression régulière, p. ex.
  `registre-integration` T1.4 cherche `case ([^:]+):`, qui devient `case'x':` une fois resserré). Aucun échec hors de
  ces deux familles. Ce n'est pas un changement de comportement : ces tests inspectent la mise en forme des sources,
  qui ne changent pas.

Non exécutés : Deno réel, déploiement réel, `npm test` du front (aucun fichier front touché), ESLint.

## 5. Commandes PowerShell (Windows, Albé)

Node **22.18 ou plus** est requis pour générer la copie (`node --version`).
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -1 allegement-chat-1
git -c core.autocrlf=false worktree add ..\mimmoza-front-v2-allegement1 allegement-chat-1
New-Item -ItemType Junction -Path ..\mimmoza-front-v2-allegement1\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
cd ..\mimmoza-front-v2-allegement1
node --version
if ($env:MAJ_GOLDEN) { Remove-Item Env:MAJ_GOLDEN }
node scripts/preparer-deploiement.mjs copilot-chat
node scripts/preparer-deploiement.mjs copilot-chat --verifier
node scripts/taille-fonction.mjs copilot-chat --max 3600000
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/allegement-deploiement.test.ts supabase/functions/copilot-chat/taille-deploiement.test.ts
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/registre-golden.test.ts supabase/functions/copilot-chat/urbanisme-golden.test.ts supabase/functions/copilot-chat/mission-carte-golden.test.ts supabase/functions/copilot-chat/registre-integration.test.ts supabase/functions/copilot-chat/faisabilite-variantes-allume.test.ts
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./evals/copilot/fiabilite/__outils__/capture-serve.mjs --import ./scripts/crochets-tests.mjs evals/copilot/fiabilite/banc-fiabilite.ts
node node_modules/typescript/bin/tsc -p supabase/functions/copilot-chat/__outils__/tsc/tsconfig.index.json
```
Attendu : copie 212 fichiers, ≈ 3 177 812 o (quelques octets d'écart possibles avec une autre version de Node :
l'effaceur vient de Node ; c'est sans effet, la copie est régénérée sur le poste qui déploie) ; `--verifier` « 0 écart » ;
tests 9/9 ; goldens 17/11/11/4/10 ; banc « 67 cas — 63 vert(s), 1 rouge(s) » ; tsc sans sortie.
Intégration : fusionner `allegement-chat-1` dans la branche de mise en production (ne touche que
`scripts/preparer-deploiement.mjs`, un test nouveau et ce journal). Le déploiement reste celui du plan :
`node scripts/preparer-deploiement.mjs copilot-chat` JUSTE AVANT `npx supabase functions deploy copilot-chat …`.
Retour arrière : `cmd /c rmdir ..\mimmoza-front-v2-allegement1\node_modules` (la jonction seulement) puis
`git worktree remove ..\mimmoza-front-v2-allegement1`. Revenir à l'ancienne copie : redéployer depuis une branche sans ce
commit (la copie n'est qu'un produit du script).

## 6. Options plus lourdes NON faites (décision d'Albé)

| Option | Gain estimé | Pourquoi pas ici |
|---|---:|---|
| Consignes système et descriptions d'outils d'`index.ts` (≈ 451 Ko de chaînes sur 527 Ko) chargées depuis Supabase Storage ou une table, avec cache au démarrage | jusqu'à ≈ 400 Ko | changement d'architecture (lecture réseau au démarrage, version, goldens à refaire), migration ou dépôt Storage |
| `catalogueCommandesStudio.json` (159 Ko) dans une table ou Storage | ≈ 159 Ko | migration + chargement asynchrone dans `studio-commandes` |
| `catalogueExterieur.ts` (149 Ko, ≈ 104 Ko de chaînes) en données chargées | ≈ 100–149 Ko | idem ; partagé avec le front |
| Minification avec renommage des identifiants locaux (esbuild / terser) dans la préparation | non mesuré (esbuild du dépôt est le binaire Windows) ; typiquement 10–20 % du code hors chaînes, ≈ 150–300 Ko | le contrôle « mêmes jetons » ne s'applique plus ; demande un paquet ou une vérification d'un autre type ; traces d'erreur moins lisibles |
| Code Studio / BIM (`src/spaces/copilot/studio3d/**` ≈ 0,4 Mo, `agent/studio*.ts`) déplacé dans une fonction dédiée appelée par `copilot-chat` | ≈ 0,5–0,8 Mo | découpage d'architecture, nouveau déploiement, latence |
| `project-graph.v2.schema.json` (43 Ko) chargé à la demande | ≈ 43 Ko | faible gain |

## 7. Ménage
Clone `/tmp/ac1-site`, essais `/tmp/ac1-exp`, résultats `/tmp/ac1-res` et rapports du banc créés par cette mission
supprimés à la fin. Le renvoi `git fetch` vers le dépôt Windows peut laisser un `.git/objects/pack/pack-…keep`
(suppression refusée dans le montage) : sans effet, supprimable à la main.

## 8. Récapitulatif pour Codex (autonome)

```
ALLÈGEMENT-CHAT-1 — dépôt mimmoza-front-v2, branche allegement-chat-1 (depuis mpp-integration-14 = 43563849).
Problème : la copie compacte de la Edge Function copilot-chat (scripts/preparer-deploiement.mjs, plafond 4 000 000 o
mesuré par scripts/taille-fonction.mjs, entrypoint de supabase/config.toml = supabase/.deploiement/copilot-chat/…)
pesait 3 967 831 o (marge 32 Ko).
Fait (script de préparation SEUL ; aucune source de fonction modifiée) :
 1. effacement des types dans la copie : module.stripTypeScriptTypes(texte, {mode:"strip"}) de Node (22.18+ requis ;
    refus = types gardés : index.ts, agent/mission.ts, agent/budget-trace.ts) ; les fichiers atteints seulement par
    « import type » ne sont plus envoyés (16 fichiers) ;
 2. resserrement des espaces entre jetons (jamais un saut de ligne, jamais après import/export ; contrôle jeton à
    jeton + mêmes chemins suivis par la CLI) ;
 3. contrôle par compilation : TypeScript transpile source et copie ; arbres JS identiques sinon repli TAILLE-1 du
    fichier (0 repli) ; jetons(): EndOfFileToken toujours compté ; seuls les fichiers atteints sont écrits ;
    manifeste : champs node, typescript, allegement {types_effaces, types_gardes, resserres, replis, sources_non_envoyees}.
Résultat : 3 177 812 o, 212 fichiers ; marge 822 188 o.
Tests (Node 22.23.5, MAJ_GOLDEN vide) : goldens 17/11/11/4/10 sans régénération ; banc 67 cas, 63 verts, seul rouge
FIA-A06, 0 régression ; serveur 245 fichiers : 1 757 réussis + 16 échecs d'environnement connus ; nouveau test
supabase/functions/copilot-chat/allegement-deploiement.test.ts 4/4 ; taille-deploiement 5/5 ; tsc copilot-chat 0 ;
--verifier 0 écart. Essai « copie à la place des sources » : goldens et banc identiques ; les seuls échecs en plus
viennent de tests qui lisent le TEXTE des sources par expression régulière.
À savoir : régénérer la copie juste avant chaque déploiement (Node 22.18+) ; génération ≈ 30 s.
Options non faites (Albé) : consignes d'index.ts en Storage (≈ 400 Ko), catalogues Studio en table (≈ 160 + 150 Ko),
minification avec renommage (≈ 150–300 Ko), fonction Studio séparée (≈ 0,5–0,8 Mo).
Interdits respectés : ni push, ni déploiement, ni migration, ni paquet, ni golden régénéré, ni test existant modifié.
```
