# CONFIG-M07-FRONT-1 — journal (09-10/12/2026)

Branche `config-m07-front-1`, créée depuis `mission-m07-1` (7b779372), puis `parcours-affichage-1` (290b360e) fusionnée
dedans. C'est une PROPOSITION : pas de push, aucun déploiement, aucune dépense, aucun appel à l'API Anthropic ni au chat
de production, aucun prix modifié. Dossier principal du site laissé sur `main`. **Aucun fichier `supabase/functions/**`
modifié par ce lot** (seulement par la fusion, qui reprend les fichiers de `mission-m07-1` tels quels).

| Commit | Contenu |
|---|---|
| `b03de0d5` | fusion de `parcours-affichage-1` dans `mission-m07-1` (aucun conflit) |
| `f1add700` | `ConfigurateurMission.tsx` câblé sur `grilleDuBloc(bloc)` + test de rendu `configM07Front1.test.ts` + 7 rendus figés du composant d'avant |
| `24d7909b` | aperçu visuel facultatif des rendus du test (variable `CONFIG_M07_APERCU`) |
| (ce commit) | ce journal |

Note : le travail a été interrompu par un redémarrage du serveur (copie de travail perdue) ; il a été refait à partir de
`b03de0d5`, déjà dans le dépôt. Rien d'autre n'avait été commité.

## 1. Fusion `parcours-affichage-1` → `mission-m07-1`

Base commune : `083e4b4f`. Fichiers touchés par les deux côtés : **aucun** (`mission-m07-1` : `supabase/functions/**` et
son journal ; `parcours-affichage-1` : `src/spaces/copilot/rendu/**` et son journal). Fusion automatique, **aucun
conflit**, rien à résoudre, rien de perdu.

Point de vigilance vérifié (dépendance sémantique, pas textuelle) : le test de `parcours-affichage-1` appelle
`blocsSecondBilan` (`dossierMoteur.ts`) et `retenirBilanDuMessage` (`mission-fond.ts`), deux fichiers modifiés par
`mission-m07-1`. Après la fusion : `parcoursAffichage1.test.ts` 7/7 et les tests de `mission-m07-1` passent tous (§ 3).

## 2. Changement — `src/spaces/copilot/rendu/composants/ConfigurateurMission.tsx`

Seul composant du front qui appelle les fonctions du configurateur (`@shared/mission-carte/configurateur`) ; les deux
autres appelants de `src/` sont des tests (`configurateur.test.ts`, `configurateurPrix.test.ts`), inchangés.

Principe : la grille est celle que DÉSIGNE LE BLOC (`grilleDuBloc` : version + empreinte envoyées par le serveur) —
2026-12-c si le bloc la désigne exactement, sinon la grille active. Le navigateur ne choisit rien ; le serveur revérifie à
la validation et refuse 2026-12-c si son interrupteur `COPILOT_MISSION_M07` est éteint. Pour un bloc de la grille active,
`grilleDuBloc` rend `grilleActive()` (mêmes modules, mêmes packs, même empreinte) : affichage identique (testé, § 3).

### 2.1 En-tête et imports

AVANT
```tsx
// liste verticale, total collé en bas du bloc.
// =============================================================================
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { BlocConfigurateurMission } from '@shared/conversation/blocs';
import { MENTION_PROFESSIONNEL, eurDepuisJetons, jetonsDepuisEur, moduleMission, sommeModulesPackHT, type CodeModule } from '@shared/billing/catalogue';
import {
  basculerModule, devisDeSelection, estCodeModule, etatOffre, grilleAJour, messageValidation, modulesParGroupe, packsDisponibles,
  phrasePrerequis, prixModuleJetons, prixSaisiNet, selectionDuPack,
} from '@shared/mission-carte/configurateur';
```
APRÈS
```tsx
// liste verticale, total collé en bas du bloc.
// CONFIG-M07-FRONT-1 : toutes les fonctions du configurateur reçoivent la GRILLE DU BLOC (`grilleDuBloc`, version +
// empreinte envoyées par le serveur) : 2026-12-c (M07 ouvert, interrupteur serveur COPILOT_MISSION_M07) si le bloc la
// désigne exactement, sinon la grille active — un bloc de la grille active s'affiche alors à l'identique.
// =============================================================================
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { BlocConfigurateurMission } from '@shared/conversation/blocs';
import { MENTION_PROFESSIONNEL, eurDepuisJetons, jetonsDepuisEur, sommeModulesPackHT, type CodeModule } from '@shared/billing/catalogue';
import {
  basculerModule, devisDeSelection, estCodeModule, etatOffre, grilleAJour, grilleDuBloc, messageValidation, modulesParGroupe,
  phrasePrerequis, prixModuleJetons as prixModuleJetonsDeGrille, prixSaisiNet, selectionDuPack,
} from '@shared/mission-carte/configurateur';
```

### 2.2 Grille du bloc, sélection initiale

AVANT
```tsx
  const impossibles = useMemo(() => bloc.impossibles ?? [], [bloc.impossibles]);
  const [selection, setSelection] = useState<CodeModule[]>(() =>
    bloc.selection.filter((c): c is CodeModule => estCodeModule(c) && etatOffre(c, impossibles).etat === 'disponible'));
```
APRÈS
```tsx
  const impossibles = useMemo(() => bloc.impossibles ?? [], [bloc.impossibles]);
  // CONFIG-M07-FRONT-1 : grille désignée par le bloc (jamais choisie par le navigateur ; le serveur revérifie).
  const grille = useMemo(() => grilleDuBloc(bloc), [bloc]);
  const prixModuleJetons = (code: CodeModule) => prixModuleJetonsDeGrille(code, grille);
  const libelleModule = (code: string) => grille.modules.find((m) => m.code === code)?.libelle ?? code;
  const [selection, setSelection] = useState<CodeModule[]>(() =>
    bloc.selection.filter((c): c is CodeModule => estCodeModule(c) && etatOffre(c, impossibles, grille).etat === 'disponible'));
```
Pourquoi `prixModuleJetons` local : l'assertion existante de `configurateur.test.ts` (`/prixModuleJetons\(m\.code\)/`,
« prix calculé par le code ») reste vraie sans être modifiée ; l'appel de la ligne de module est inchangé, la fonction
locale passe la grille du bloc à la fonction partagée.

### 2.3 Devis et « grille à jour »

AVANT
```tsx
  const devis = useMemo(() => devisDeSelection(selection, { maintenant, impossibles }), [selection, maintenant, impossibles]);
  const aJour = grilleAJour(bloc);
```
APRÈS
```tsx
  const devis = useMemo(() => devisDeSelection(selection, { maintenant, impossibles, grille }), [selection, maintenant, impossibles, grille]);
  const aJour = grilleAJour(bloc, grille);
```
Effet : bloc 2026-12-c → plus de « La grille de prix a changé » ; le devis (et donc la validation envoyée) porte la
version et l'empreinte 2026-12-c, celles que le serveur attend.

### 2.4 Cases à cocher

AVANT
```tsx
    const r = basculerModule(selection, code, coche, impossibles);
```
APRÈS
```tsx
    const r = basculerModule(selection, code, coche, impossibles, grille);
```

### 2.5 Packs

AVANT
```tsx
        {packsDisponibles().map((p) => (
```
APRÈS
```tsx
        {grille.packs.filter((p) => p.statutOffre === 'disponible').map((p) => (
```
(`packsDisponibles()` n'a pas de paramètre de grille et `supabase/functions/**` n'est pas modifiable ici ; même filtre.
Packs 2026-12-c = packs de la grille active, testé.)

### 2.6 Groupes et lignes de module

AVANT
```tsx
      {modulesParGroupe().map((g) => (
...
              const e = etatOffre(m.code, impossibles);
              const coche = selection.includes(m.code);
              const pre = phrasePrerequis(m.code);
```
APRÈS
```tsx
      {modulesParGroupe(grille).map((g) => (
...
              const e = etatOffre(m.code, impossibles, grille);
              const coche = selection.includes(m.code);
              const pre = phrasePrerequis(m.code, grille);
```
Effet : M07 « disponible » (et non « Bientôt »), libellé « Conception 3D, plans, IFC et DPGF par le moteur », mention
« · À valider par un professionnel. » (`mentionProfessionnel` de la grille 2026-12-c).

### 2.7 Récapitulatif de la confirmation

AVANT
```tsx
            {devis.lignes.map((l) => <li key={l.code}>{moduleMission(l.code)?.libelle ?? l.code} — {l.prix_jetons === 0 ? 'inclus' : jetons(l.prix_jetons)}</li>)}
```
APRÈS
```tsx
            {devis.lignes.map((l) => <li key={l.code}>{libelleModule(l.code)} — {l.prix_jetons === 0 ? 'inclus' : jetons(l.prix_jetons)}</li>)}
```

Non changé, volontairement : `sommeModulesPackHT(p)` (« au lieu de … » des packs) et `selectionDuPack` lisent le
catalogue actif ; la grille 2026-12-c ne change aucun prix, aucun pack (garanti par `grille-m07.test.ts`). Si une future
grille changeait des prix de modules d'un pack, il faudrait une version « avec grille » de ces deux fonctions (lot serveur).

## 3. Tests

Copie de travail `/tmp/cfm` (clone `--shared`, clairsemé), Node 22.23.5.
Front : `ESBUILD_MODULE=/opt/cowork-node-tools/node_modules/esbuild/lib/main.js node --import ./scripts/crochets-tests.mjs --test <fichier>`.
Serveur : `node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <fichier>`.

### 3.1 Nouveau — `src/spaces/copilot/rendu/configM07Front1.test.ts` : 6/6 (+ 1 aperçu facultatif, sauté par défaut)

1. **Bloc sans M07 : HTML identique au caractère près** au composant d'avant, pour 7 blocs : démonstration, démonstration
   validée, grille périmée (alerte affichée comme avant), bloc « 2026-12-c » à l'empreinte fausse (grille active, comme
   avant), et 3 sorties RÉELLES de l'outil `mission_carte` (`proposer` et `devis M01 M03 M06 M13` interrupteur allumé ;
   `devis M07` interrupteur éteint → « Bientôt »). Les 7 HTML de référence ont été produits par le composant d'avant
   (`b03de0d5`, inchangé depuis `083e4b4f`) : `src/spaces/copilot/rendu/__fixtures__/config-m07-front-1/*.html`.
2. **Bloc 2026-12-c réel, M07 seul** (outil `mission_carte`, mêmes dépendances que `agent/mission-m07.test.ts`) : pas
   d'alerte de grille, M07 `disponible`, coché, « 490 jetons », « Exige : Programme et faisabilité, Urbanisme et PLU »,
   « · À valider par un professionnel. » ; M01 / M03 / M06 ajoutés d'office au devis (« Ajouté car … en a besoin. »,
   90 / 190 / 490 jetons) ; **« Total : 1 260 jetons (126 € HT) »** ; « Valider la mission » actif ; devis du navigateur =
   devis du serveur (version, empreinte 2026-12-c) ; mention du devis présente (texte de la confirmation :
   « Document indicatif, à valider par un professionnel. »).
3. **Pack Faisabilité + M07** : **« Total : 1 680 jetons »**, « Pack Faisabilité : … jetons d'économie », M07 coché.
4. **Serveur pas prêt** (moteur absent) : M07 « Impossible ici » avec la raison « service moteur », jamais « Bientôt ».
5. **Seul M07 change** : entre le même bloc lu en grille active et en 2026-12-c, seules diffèrent la ligne M07,
   l'explication « ajouté » de ses prérequis, et le libellé de M07 cité dans « Exige : … » des modules « Bientôt » qui
   l'exigent (M08, M09…) — vérifié ligne à ligne ; packs identiques.
6. **Chaîne réelle d'Ascain** (reprise de `missionM07.test.ts` : mêmes fixtures figées PARCOURS-COMPLET-1 /
   PARCOURS-INTEGRATION-2, moteur SIMULÉ avec la sortie figée de PARCOURS-MOTEUR-1), rendue par le **registre réel**
   (`RenduBloc`) : (a) tranche « tâche de fond » : « En attente du moteur (M07) : le travail est déposé dans la file du
   service moteur… », M07 « En attente », pas encore de bouton ; (b) émission M07 (`synthese_financiere`, `texte`,
   `action`, `contraintes_reglementaires`) affichée ENSEMBLE : avertissement « Gabarit du moteur : 3 dépassement(s) à
   vérifier par un professionnel », DPGF 18 lots, « Aucun remplacement automatique », bouton **« Retenir ce bilan »**
   (non retenu, phrase « Le bilan de M13 reste celui de la mission… »), contrôle du gabarit **« Dépassement à vérifier
   par un professionnel (3) »** avec 7,44 m, jamais « conforme », aucun bloc de repli, ordre synthèse → texte → bouton →
   contrôle ; le message du bouton est relu par le VRAI `retenirBilanDuMessage` → `mc-ascain-m07` ; (c) récapitulatif de
   fin de mission rendu sans repli.

Contre-épreuve : le même test lancé avec l'ANCIEN composant → tests 2, 3, 4, 5 en échec (alerte de grille, M07
« Bientôt »), 1 et 6 passent. Le test mesure donc bien le défaut corrigé.

Pour ce fichier seul (sans toucher `scripts/crochets-tests*.mjs`) : résolution de l'alias `@shared/…`, feuilles `.css`
remplacées par un module vide, `./composants/ApercuBim` (three.js) remplacé par un composant vide (aucun bloc
`apercu_bim` rendu, vérifié), adaptateur `deno-node.mjs` chargé (la chaîne de mission est écrite pour Deno).

### 3.2 Existants, SANS modification — tous passés

`src/spaces/copilot/rendu` : configurateur 6, configurateurPrix 3, parcoursAffichage1 7, rendu 19, integration2 6,
livrablesMission 2, reponseMission 3, cartePlanMasse 3, relecturePlan 6, relecturePlan2 7, composants/RelecturePlan 2,
composants/RelecturePlan2 3, export/brochure 10, export/couverture 9, export/dossierBanque 8, export/etudeMarche 7,
export/integration11Couverture 6, export/missionCarte3 4.
(`couverture` et `cartePlanMasse` échouaient d'abord faute de fichiers dans la copie clairsemée — `public/illustrations`,
`supabase/functions/import-plans-v1` — puis passent une fois ces dossiers ajoutés à la copie.)

`mission-m07-1`, sans modification : `_shared/billing/grille-m07.test.ts` 3, `copilot-chat/agent/mission-m07.test.ts` 5,
`_shared/mission-file/missionM07.test.ts` 6, `copilot-chat/mission-carte-golden.test.ts` 11,
`copilot-chat/registre-golden.test.ts` 17, `_shared/conversation/blocs.test.ts` 12. Aucun golden régénéré.

### 3.3 tsc et ESLint

- tsc ciblé (`tsconfig.app.json` : strict, alias `@shared`, + types `node`) sur `ConfigurateurMission.tsx` et
  `configM07Front1.test.ts` : **0 erreur dans ces deux fichiers**. Restent 24 erreurs d'environnement hors de ces fichiers :
  `Cannot find name 'Deno'` (fichiers serveur tirés par le test, préexistant) et paquets absents de la copie partielle de
  `node_modules` (lucide-react, docx, jspdf, three) — la copie était nécessaire, le `node_modules` monté étant trop lent.
- ESLint (config du dépôt, mêmes versions : eslint 9.39.5, typescript-eslint 8.66.0, react-hooks 7.1.1) sur les deux
  fichiers : **0 problème** (`--max-warnings 0`).

## 4. Essai visuel pour Albé

**A. Aperçu des rendus du test (aucun serveur, aucun jeton).** Le test écrit, à la demande, 5 pages HTML autonomes
(styles `rendu.css` + `configurateur.css` ; les jetons de couleur du site n'y sont pas, d'où des couleurs de repli) :
`1-configurateur-m07-seul-1260`, `2-configurateur-faisabilite-m07-1680`, `3-configurateur-m07-impossible-ici`,
`4-mission-en-attente-du-moteur`, `5-second-bilan-gabarit-retenir`.
À regarder : M07 coché « disponible » à 490 jetons avec « À valider par un professionnel » ; totaux 1 260 et 1 680 ;
aucune bannière « La grille de prix a changé » ; page 5 : synthèse, texte, bouton « Retenir ce bilan », puis le contrôle
« Dépassement à vérifier par un professionnel (3) ».

**B. Non-régression dans le site (local).** `npm run dev`, se connecter, demander à Mimmo « Je voudrais une mission
complète pour <une adresse> » : le configurateur doit être exactement celui d'aujourd'hui (le serveur de production a
l'interrupteur éteint : grille active, M07 « Bientôt »).

**C. M07 dans le vrai chat** : seulement après le déploiement de `copilot-chat` depuis une branche contenant
`mission-m07-1` ET l'interrupteur `COPILOT_MISSION_M07=actif` (décision d'Albé, hors de ce lot). Demander alors « un
devis avec la conception 3D par le moteur » : M07 disponible, 1 260 jetons.

### Commande PowerShell exacte (worktree, copie de `.env.local`)

```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -1 config-m07-front-1
git -c core.autocrlf=false worktree add ..\mimmoza-front-v2-configm07 config-m07-front-1
New-Item -ItemType Junction -Path ..\mimmoza-front-v2-configm07\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
Copy-Item .\.env.local ..\mimmoza-front-v2-configm07\.env.local
cd ..\mimmoza-front-v2-configm07
node --version
# A. Tests + aperçu visuel (ouvre le dossier des 5 pages)
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/configM07Front1.test.ts
$env:CONFIG_M07_APERCU = "$env:TEMP\apercu-config-m07"; node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/configM07Front1.test.ts; Remove-Item Env:CONFIG_M07_APERCU
Invoke-Item "$env:TEMP\apercu-config-m07"
# B. Site en local (Ctrl+C pour arrêter), puis http://localhost:5173
npm run dev
```
Attendu : `# pass 6`, `# skipped 1` puis `# pass 7` ; 5 fichiers `.html` dans le dossier ouvert.
Retour arrière : `cd C:\Users\maigr\Dev\mimmoza-front-v2`, `cmd /c rmdir ..\mimmoza-front-v2-configm07\node_modules` (la
jonction seulement), puis `git worktree remove --force ..\mimmoza-front-v2-configm07` (`--force` à cause de `.env.local`,
non suivi).

Ménage : un fichier verrou vide, laissé par un `git fetch` (suppression interdite dans le dossier monté), a été déplacé
en `.git\stale-config-m07-front-1-ref-lock` ; il peut être supprimé.

## 5. Limites

- État « retenu » du bouton : local au message affiché (repris de PARCOURS-AFFICHAGE-1, inchangé).
- La confirmation (récapitulatif, mention « Document indicatif, à valider par un professionnel. ») n'est pas atteignable
  en rendu statique : vérifiée par le devis qu'elle affiche (`dv.mentions`), et visible en essai B / C.
- Captures d'écran : non produites (pas de navigateur dans la VM) ; l'aperçu A les remplace.
- « Au lieu de … » des packs et `selectionDuPack` : catalogue actif (identique en 2026-12-c ; § 2.7).

## Récapitulatif pour Codex

```
Dépôt mimmoza-front-v2, branche PROPOSÉE `config-m07-front-1` (pas de push, aucun déploiement, aucun prix changé).
= mission-m07-1 (7b779372, ouverture de M07 côté serveur derrière COPILOT_MISSION_M07, grille candidate 2026-12-c)
+ fusion de parcours-affichage-1 (290b360e : alertes de gabarit, chiffres d'urbanisme, bouton « Retenir ce bilan »),
  sans conflit (fichiers disjoints)
+ front : src/spaces/copilot/rendu/composants/ConfigurateurMission.tsx passe `grilleDuBloc(bloc)`
  (_shared/mission-carte/configurateur.ts) à etatOffre, devisDeSelection, grilleAJour, basculerModule,
  modulesParGroupe, phrasePrerequis, prixModuleJetons (fonction locale qui lie la grille), packs (grille.packs
  disponibles) et libellés du récapitulatif. Aucun fichier supabase/functions/** modifié par ce lot.

Effet : bloc de la grille active → HTML identique au caractère près (7 rendus figés du composant d'avant) ; bloc
2026-12-c (envoyé par le serveur interrupteur allumé) → M07 « disponible », 490 jetons, « À valider par un
professionnel », total 1 260 jetons (M07 + M01/M03/M06 ajoutés d'office) ou 1 680 jetons (pack Faisabilité + M07),
plus de « La grille de prix a changé » ; validation envoyée avec version/empreinte 2026-12-c.

Tests : src/spaces/copilot/rendu/configM07Front1.test.ts 6/6 (+1 aperçu facultatif CONFIG_M07_APERCU=<dossier>) :
rendu identique sans M07, blocs 2026-12-c réels de l'outil mission_carte, chaîne réelle d'Ascain (tâche de fond
« En attente du moteur », puis second bilan + contrôle du gabarit + « Retenir ce bilan » rendus ensemble par
RenduBloc, message relu par retenirBilanDuMessage). Contre-épreuve : 4 tests échouent avec l'ancien composant.
Existants inchangés et passés : 18 fichiers de src/spaces/copilot/rendu ; grille-m07 3, mission-m07 5, missionM07 6,
mission-carte-golden 11, registre-golden 17, blocs 12. tsc ciblé : 0 erreur dans les fichiers touchés ; ESLint : 0.
Lancer (Windows) : node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/configM07Front1.test.ts

Reste (hors lot) : déployer copilot-chat avec mission-m07-1 et COPILOT_MISSION_M07=actif (décision d'Albé) pour voir M07
dans le vrai chat ; sommeModulesPackHT/selectionDuPack lisent le catalogue actif (identique tant que 2026-12-c ne
change aucun prix).
Journal : docs/mon-petit-promoteur/CONFIG-M07-FRONT-1-journal.md
```
