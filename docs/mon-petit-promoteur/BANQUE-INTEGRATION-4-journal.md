# BANQUE-INTEGRATION-4 : fusion de banque-marche-raccord-1 et banque-moteur-front-1, corrections ESLint. Journal

Lot du 09/12/2026. Branche `banque-integration-4`, créée depuis `banque-integration-3` (b0d5fe4d). Travail fait dans une copie
`git clone --shared` avec extraction partielle (`/tmp/banque-integ-4`, supprimée à la fin), branche rapatriée dans le dépôt par `git fetch`.
Aucun checkout dans le dossier principal, aucun push, aucun déploiement, aucune migration, aucune dépense, **aucune assertion de test modifiée**.

## 1. Fusions (sans avance rapide)

| Ordre | Branche fusionnée | Tête | Commit de fusion | Conflits |
|---|---|---|---|---|
| 1 | `banque-marche-raccord-1` (contient `banque-ecln-1` 80a95099) | 53598217 | 7fcbded6 | aucun |
| 2 | `banque-moteur-front-1` | f4eb6f12 | b3f58e68 | aucun |

Pourquoi aucun conflit : les deux branches partent de b0d5fe4d et ne touchent **aucun fichier commun**.
- `banque-marche-raccord-1` : `adaptateurs/marche.ts`, `etudeMarcheDocument.ts`, `dossierBanque.ts`, `ficheComite.ts`, nouveau test
  `banqueMarcheRaccord1.test.ts`, `supabase/functions/_shared/marche/**` (ecln.ts, ecln.test.ts, prixNeuf.ts, données ECLN, outil de régénération), journaux.
- `banque-moteur-front-1` : `donneesProjet.ts`, `dossierBanqueFinancement.ts`, `bilanTresorerieExcel.ts`, nouveau test `banqueMoteurFront1.test.ts`,
  fixture `__fixtures__/banqueMoteur1-sorties.json`, journal.
`dossierBanque.ts` et `ficheComite.ts` (modifiés par le raccord ECLN) ne sont pas touchés par le moteur front ; `dossierBanqueFinancement.ts`
(modifié par le moteur front) n'est pas touché par le raccord ECLN. Les deux comportements sont présents tels quels. `OptionsDossierBanque`
reste `OptionsFinancement & { readonly repereEcln?: boolean }`.

**Repère ECLN dans le dossier banque : réglage inchangé** (option `repereEcln`, désactivée par défaut, `options.repereEcln === true` exigé).
Décision d'Albé attendue (voir `BANQUE-MARCHE-RACCORD-1-journal.md` § 4 : activer dans `exporterDossierProjet.ts`, ou par défaut en mettant
à jour 3 assertions existantes).

## 2. Corrections ESLint (commits séparés « ESLINT : … »)

ESLint lancé par Albé sous Windows sur `banque-integration-3` : 6 erreurs. Reproduites dans la VM sur les versions de b0d5fe4d, puis corrigées
(commit da21e104). Après la fusion, `banqueMoteurFront1.test.ts` (arrivé par `banque-moteur-front-1`) donnait 13 erreurs de plus (commit ddf0f243).

### a) `src/spaces/copilot/components/DocumentsProjet.tsx` l. 88, 94, 103 : `react-hooks/set-state-in-effect`
Motif React « réinitialiser l'état quand une clé change » : l'état garde la clé lue ; si la clé (la conversation) change, le stockage est relu
pendant le rendu. Écriture inchangée (`modifier`, `modifierPieces`, `choisirIllustrationDossier` appellent toujours `setSaisie` /
`setPieces` / `setIllustration` puis écrivent dans le stockage avec la même clé). Seule différence : plus de rendu intermédiaire avec
l'ancienne valeur avant la relecture.
AVANT :
```tsx
import { useEffect, useMemo, useState } from 'react';
  const [saisie, setSaisie] = useState<SaisieBrochure>(() => lireSaisie(cle));
  useEffect(() => { setSaisie(lireSaisie(cle)); }, [cle]);
  const [pieces, setPieces] = useState<PiecesDeclarees>(() => lirePiecesStockees(stockageNavigateur(), clePieces));
  useEffect(() => { setPieces(lirePiecesStockees(stockageNavigateur(), clePieces)); }, [clePieces]);
  const [illustration, setIllustration] = useState<ChoixIllustrationCouverture>(() => lireIllustration(cleIllu));
  useEffect(() => { setIllustration(lireIllustration(cleIllu)); }, [cleIllu]);
```
APRÈS :
```tsx
import { useMemo, useState } from 'react';
  // ESLINT : l'état garde la clé lue ; quand la conversation change, le stockage est relu pendant le rendu (pas d'effet).
  const [saisieLue, setSaisieLue] = useState<{ readonly cle: string; readonly valeur: SaisieBrochure }>(() => ({ cle, valeur: lireSaisie(cle) }));
  if (saisieLue.cle !== cle) setSaisieLue({ cle, valeur: lireSaisie(cle) });
  const saisie = saisieLue.valeur;
  const setSaisie = (valeur: SaisieBrochure) => setSaisieLue({ cle, valeur });
  const [piecesLues, setPiecesLues] = useState<{ readonly cle: string; readonly valeur: PiecesDeclarees }>(() => ({ cle: clePieces, valeur: lirePiecesStockees(stockageNavigateur(), clePieces) }));
  if (piecesLues.cle !== clePieces) setPiecesLues({ cle: clePieces, valeur: lirePiecesStockees(stockageNavigateur(), clePieces) });
  const pieces = piecesLues.valeur;
  const setPieces = (valeur: PiecesDeclarees) => setPiecesLues({ cle: clePieces, valeur });
  const [illustrationLue, setIllustrationLue] = useState<{ readonly cle: string; readonly valeur: ChoixIllustrationCouverture }>(() => ({ cle: cleIllu, valeur: lireIllustration(cleIllu) }));
  if (illustrationLue.cle !== cleIllu) setIllustrationLue({ cle: cleIllu, valeur: lireIllustration(cleIllu) });
  const illustration = illustrationLue.valeur;
  const setIllustration = (valeur: ChoixIllustrationCouverture) => setIllustrationLue({ cle: cleIllu, valeur });
```
Les relectures conditionnelles sont placées avant le `return null` (`if (!exploitable)`), comme les hooks.

### b) `src/spaces/copilot/rendu/export/brochurePdf.ts` l. 21 : `no-control-regex`
AVANT :
```ts
/** Texte pour la police standard : textePdf, en GARDANT les espaces insécables (U+00A0, jeu WinAnsi). */
export const textePdfBrochure = (s: string): string => textePdf(s.replace(/[\u00a0\u202f]/g, '\u0007')).replace(/\u0007/g, '\u00a0');
```
APRÈS :
```ts
/** Texte pour la police standard : textePdf, en GARDANT les espaces insécables (U+00A0, jeu WinAnsi). */
// eslint-disable-next-line no-control-regex -- sentinelle U+0007 volontaire, remplacée juste après
export const textePdfBrochure = (s: string): string => textePdf(s.replace(/[\u00a0\u202f]/g, '\u0007')).replace(/\u0007/g, '\u00a0');
```

### c) `src/spaces/copilot/rendu/export/piecesDeclarees.ts` l. 179 : `no-irregular-whitespace`
Même ensemble de caractères (espace insécable U+00A0 et espace fine insécable U+202F, écrits littéralement avant).
AVANT : `` const s = brut.replace(/[\s<U+00A0><U+202F>€%]/g, '').replace(',', '.'); `` (caractères littéraux)
APRÈS : `` const s = brut.replace(/[\s\u00a0\u202f€%]/g, '').replace(',', '.'); ``

### d) `src/spaces/copilot/rendu/export/piecesDeclarees.ts` l. 449 : `'_version' is assigned a value but never used`
AVANT :
```ts
  const { version: _version, ...contenu } = brut as Record<string, unknown>;
  return lirePieces(contenu);
```
APRÈS :
```ts
  const contenu: Record<string, unknown> = { ...(brut as Record<string, unknown>) };
  delete contenu.version;
  return lirePieces(contenu);
```
Même objet transmis à `lirePieces` (copie superficielle sans la clé `version`).

### e) `src/spaces/copilot/rendu/export/banqueMoteurFront1.test.ts` : 13 erreurs (8 `no-explicit-any`, 5 `no-unused-vars` sur `_a`, `_b`, `_c`, `_d`, `_p`)
Fichier de test arrivé par la fusion (absent de banque-integration-3, donc hors des 6 erreurs d'Albé). Pour ne toucher à aucune ligne de test,
une seule ligne de commentaire ajoutée sous l'en-tête :
AVANT :
```ts
// Sous Windows : node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/banqueMoteurFront1.test.ts
import test from 'node:test';
```
APRÈS :
```ts
// Sous Windows : node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/banqueMoteurFront1.test.ts
/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unused-vars -- test : sorties JSON réelles du moteur lues sans type figé ; clés retirées par déstructuration (_a…_d, _p) */
import test from 'node:test';
```
Alternative (non faite) : typer les sorties de la fixture et remplacer les déstructurations par des copies avec `delete`. À décider si Albé
préfère aucune désactivation de règle dans les tests.

### ESLint après correction
`eslint src/spaces/copilot/rendu/export src/spaces/copilot/components/DocumentsProjet.tsx src/spaces/copilot/components/PiecesBanque.tsx
src/spaces/copilot/components/PiecesJointesBanque.tsx` (configuration du dépôt `eslint.config.js`) → **0 erreur, 0 avertissement**.

## 3. Tests (09/12/2026, VM Linux, Node 22.23.5, tête ddf0f243 hors journal)

Commande : `node --import ./scripts/crochets-tests.mjs --test <fichier>` (rendu.test.ts : `src/spaces/copilot/rendu/`, les autres :
`src/spaces/copilot/rendu/export/`). Tous lancés APRÈS les corrections ESLint.

| Fichier de test | Résultat |
|---|---|
| banqueMoteurFront1 | 10 / 10 |
| banqueMarcheRaccord1 | 8 / 8 |
| banqueIntegration3 | 8 / 8 |
| banqueIntegration2 | 12 / 12 |
| banqueIntegration1 | 5 / 5 |
| banqueTresorerie1 | 8 / 8 |
| banqueTableur1 | 5 / 5 |
| banqueFiche1 | 7 / 7 |
| banqueLots1 | 7 / 7 |
| banquePieces1 | 12 / 12 |
| banquePj1 | 9 / 9 |
| banqueForme1 | 8 / 8 |
| dossierBanque | 8 / 8 |
| integration11Couverture | 6 / 6 |
| missionCarte3 | 4 / 4 |
| brochure | 10 / 10 |
| couverture | 9 / 9 |
| etudeMarche | 7 / 7 |
| etudeMarcheNeuf | 6 / 6 |
| rendu | 19 / 19 |
| `_shared/marche/*.test.ts` | 47 / 47 |
| **Total** | **215 / 215** |

`_shared/marche` : `node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/marche/*.test.ts`
(le test `marche2-gardes.test.ts` lit aussi `supabase/functions/market-study-*/index.ts` : ces dossiers doivent être présents).

tsc 5.9.3 (tsconfig.app.json + types `node`, fichiers listés) → **0 erreur** sur : `adaptateurs/marche.ts`, `etudeMarcheDocument.ts`, `dossierBanque.ts`,
`ficheComite.ts`, `dossierBanqueFinancement.ts`, `donneesProjet.ts`, `bilanTresorerieExcel.ts`, `brochurePdf.ts`, `piecesDeclarees.ts`,
`exporterDossierProjet.ts`, `exporterBilanTresorerie.ts`, `components/DocumentsProjet.tsx`, et les tests banqueMarcheRaccord1, banqueMoteurFront1,
banqueIntegration3, banqueIntegration2, banqueTresorerie1, banqueTableur1, banquePieces1.

Environnement VM (copie /tmp seulement) : `ESBUILD_MODULE=/opt/cowork-node-tools/node_modules/esbuild/lib/main.js` ; `exceljs` copié en local
avec `main` pointé sur `dist/exceljs.min.js` ; paquets d'ESLint (eslint, typescript-eslint, @typescript-eslint/*, plugins, ~45 Mo) copiés en local
(lecture trop lente depuis le disque monté). Sous Windows : rien à faire.

## 4. Limites

- `DocumentsProjet.tsx` : aucun test automatique ne monte ce composant (pas d'environnement DOM dans les tests) ; la correction est vérifiée
  par tsc et ESLint, et par lecture. À vérifier à l'écran : changer de conversation recharge bien la saisie de la brochure, les pièces
  déclarées et l'illustration de couverture de la nouvelle conversation.
- Repère ECLN du dossier banque toujours désactivé par défaut (décision d'Albé attendue).
- Limites des deux lots fusionnés inchangées : `BANQUE-MARCHE-RACCORD-1-journal.md` § 6, `BANQUE-MOTEUR-FRONT-1-journal.md` § 6
  (dont `ENTREES_NON_REJOUEES` à revoir le jour où le moteur banque-moteur-1 sera fusionné).

## 5. Commandes PowerShell pour Albé

```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -6 banque-integration-4
git worktree add ..\_wt-banque-integ-4 banque-integration-4
cd ..\_wt-banque-integ-4
cmd /c mklink /J node_modules ..\mimmoza-front-v2\node_modules
npx eslint src/spaces/copilot/rendu/export src/spaces/copilot/components/DocumentsProjet.tsx src/spaces/copilot/components/PiecesBanque.tsx src/spaces/copilot/components/PiecesJointesBanque.tsx
$T = "node --import ./scripts/crochets-tests.mjs --test"
foreach ($f in "banqueMoteurFront1","banqueMarcheRaccord1","banqueIntegration3","banqueIntegration2","banqueIntegration1","banqueTresorerie1","banqueTableur1","banqueFiche1","banqueLots1","banquePieces1","banquePj1","banqueForme1","dossierBanque","integration11Couverture","missionCarte3","brochure","couverture","etudeMarche","etudeMarcheNeuf") { Invoke-Expression "$T src/spaces/copilot/rendu/export/$f.test.ts" }
Invoke-Expression "$T src/spaces/copilot/rendu/rendu.test.ts"
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/marche/
```

## 6. Récapitulatif pour Codex

> Lot BANQUE-INTEGRATION-4 (dépôt `mimmoza-front-v2`, branche `banque-integration-4`, base `banque-integration-3` b0d5fe4d). Fusions sans avance
> rapide, sans conflit (aucun fichier commun) : `banque-marche-raccord-1` 53598217 (repère départemental du neuf ECLN, SDES 2026-T3, dans le chat,
> l'étude de marché et le dossier banque ; contient `banque-ecln-1` 80a95099) → commit 7fcbded6 ; `banque-moteur-front-1` f4eb6f12 (le front lit
> `data.tresorerie`, `affichage.tresorerie_mensuelle`, `data.postes_a_chiffrer`, `data.appels_fonds_vefa` du bilan ; rejeu du moteur = contrôle)
> → commit b3f58e68. Le repère ECLN du dossier banque reste désactivé par défaut (`OptionsDossierBanque.repereEcln`, décision d'Albé attendue).
> Commits ESLINT : da21e104 — `src/spaces/copilot/components/DocumentsProjet.tsx` (3 `useEffect(() => setX(lire(cle)), [cle])` remplacés par un état
> `{ cle, valeur }` relu pendant le rendu quand la clé change ; écriture inchangée), `src/spaces/copilot/rendu/export/brochurePdf.ts` (commentaire
> `eslint-disable-next-line no-control-regex` sur la sentinelle U+0007), `src/spaces/copilot/rendu/export/piecesDeclarees.ts` (espaces insécables
> écrits `\u00a0\u202f` dans `nombreSaisi` ; `monterVersionPieces` : copie puis `delete contenu.version`) ; ddf0f243 —
> `banqueMoteurFront1.test.ts` : une ligne `/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unused-vars -- … */`.
> ESLint sur `src/spaces/copilot/rendu/export` + DocumentsProjet/PiecesBanque/PiecesJointesBanque : 0 erreur. Tests : 20 fichiers
> `node --import ./scripts/crochets-tests.mjs --test …` (banqueMoteurFront1, banqueMarcheRaccord1, banqueIntegration3/2/1, banqueTresorerie1,
> banqueTableur1, banqueFiche1, banqueLots1, banquePieces1, banquePj1, banqueForme1, dossierBanque, integration11Couverture, missionCarte3, brochure,
> couverture, etudeMarche, etudeMarcheNeuf, rendu) 168/168 + `_shared/marche` 47/47 ; tsc 0 erreur ; aucune assertion modifiée. À vérifier à
> l'écran : changement de conversation dans « Documents du projet » (saisie brochure, pièces, illustration relues). Aucun push, aucun déploiement,
> aucune migration.
