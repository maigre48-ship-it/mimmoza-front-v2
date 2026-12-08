# FILM-EDITEUR-1 — titre de la carte de film accordé EN DIRECT dans l'éditeur (site) — journal (08/12/2026, nuit)

Branche **site** `film-editeur-1`, partie de **`film-titre-1` = `51a63f78`**. Studio : non touché.
Travail dans un clone `--shared` de la VM (`/tmp/fe1-site`, sparse-checkout sans `public/`, `supabase/scripts/`, `Sons/`,
`Illustrations/` — disque de la VM presque plein), supprimé à la fin ; branche rapatriée par `git fetch`. Aucun push,
aucun déploiement, aucune migration, aucun paquet installé. Copies de travail Windows non touchées.
**Dossier `supabase/functions/copilot-chat` : non touché** (règle serveur `titreAccorde` telle quelle). Fichiers du
marchand (`marchandSnapshot.store.ts`, `dealUnlock.ts`, `useCopilotContext.ts`) : non touchés. **Aucun test existant modifié.**

Fichiers : `src/lib/studio/titreFilm.ts` (nouveau), `src/lib/studio/titreFilm.test.ts` (nouveau, 9 tests),
`src/spaces/copilot/studio3d/CarteScenarioFilm.tsx` (2 lignes), ce journal.

## 0. En bref
| Point | Avant | Après |
|---|---|---|
| Durée d'un plan changée au curseur (format réseaux 4 × 5 s → 4 × 7,5 s) | onglet « 3. Format réseaux 9:16 de 20 s · 30 s » jusqu'au renvoi au serveur | « 3. Format réseaux 9:16 de 30 s · 30 s » tout de suite (étapes : 22,5 s, 25 s, 27,5 s, 30 s) |
| Format changé dans la liste (9:16 → Paysage 16:9) | titre « …9:16 de 20 s » | « Format réseaux 16:9 de 20 s » tout de suite |
| Retour aux valeurs reçues | — | titre reçu exactement, la carte n'est plus « retouchée » |
| Titre sans durée ni format (« Arrivée par la rue au coucher du soleil », titre écrit à la main) | — | jamais modifié (même objet) |
| Règle | serveur seulement (FILM-TITRE-1) | site = COPIE À L'IDENTIQUE de `titreAccorde`, test de concordance (même texte de code + mêmes résultats sur 594 cas) |

## 1. Choix (Albé absent — décisions réversibles, prudentes)
1. **Recopie plutôt que partage.** Le partage propre serait de déplacer `titreAccorde` dans `src/lib/studio/` et de le
   faire importer par `studio-films.ts` (le serveur importe déjà `src/lib/studio/scenarioFilm.ts`). Cela exige de
   modifier `supabase/functions/copilot-chat` : interdit pour ce lot. La règle est donc **recopiée à l'identique** dans
   `src/lib/studio/titreFilm.ts`, et le test `titreFilm.test.ts` :
   - compare le **texte** du code (`secondes`, `RE_DUREE_TITRE`, `RE_FORMAT_TITRE`, `titreAccorde`) des deux fichiers :
     toute modification d'un seul côté fait échouer le test ;
   - compare les **résultats** (et le « même objet ») du site et du serveur — le test importe la vraie fonction serveur,
     comme `dureeRendu.test.ts` le fait déjà — sur 22 titres × 9 durées × 3 formats = 594 cas.
   À décider plus tard : faire importer `titreFilm.ts` par `studio-films.ts` (une ligne côté serveur) et supprimer la copie.
2. **Base du titre = titre REÇU du serveur** tant que le titre affiché est celui que la règle tire du titre reçu
   (`titreEnDirect`). Ainsi un aller-retour rend exactement le titre reçu (et « retouchée » disparaît), et « 1 min » → 55 s
   → retour à 60 s redonne « 1 min » (et non « 60 s »). Si le titre a été changé par ailleurs, on repart du titre affiché.
   Dans tous les cas, seule la règle serveur est appliquée, et le titre envoyé est déjà « accordé » : le serveur ne le
   change plus (vérifié par test).
3. **Toutes les retouches** passent par `changer` dans la carte (durée, format, plans ajoutés / retirés / déplacés,
   ambiance…) : c'est le seul endroit branché ; `scenarioFilmChat.ts` (`majPlan`…) et `filmsChat.ts` ne changent pas.
4. Aucun nouvel affichage : le titre est visible dans les onglets (« 1. … · 30 s », quand la carte a plusieurs
   scénarios), dans le libellé de l'aperçu et dans le scénario envoyé (« Valider et lancer », « Enregistrer mes
   retouches »). Une carte à un seul scénario n'affiche pas de titre : non changé (hors mission).

## 2. AVANT / APRÈS

a) `src/spaces/copilot/studio3d/CarteScenarioFilm.tsx` — import. AVANT :
```tsx
import { messageScenario } from '@/lib/studio/filmsChat';
import { ajouterPlan, deplacerPlan, estRetouche, etatScenario, majPlan, marques, supprimerPlan, type CarteScenarios } from './scenarioFilmChat';
```
APRÈS :
```tsx
import { messageScenario } from '@/lib/studio/filmsChat';
import { titreEnDirect } from '@/lib/studio/titreFilm';
import { ajouterPlan, deplacerPlan, estRetouche, etatScenario, majPlan, marques, supprimerPlan, type CarteScenarios } from './scenarioFilmChat';
```

b) `CarteScenarioFilm.tsx` — `changer`. AVANT :
```tsx
  const changer = (n: ScenarioFilm) => setLocaux((l) => l.map((x, i) => (i === choix ? n : x)));
```
APRÈS :
```tsx
  // FILM-EDITEUR-1 : titre accordé EN DIRECT (durée totale, format) — même règle que le serveur (titreAccorde, FILM-TITRE-1).
  const changer = (n: ScenarioFilm) => setLocaux((l) => l.map((x, i) => (i === choix ? titreEnDirect(carte.propositions[i], x, n) : x)));
```

c) `src/lib/studio/titreFilm.ts` — NOUVEAU (AVANT : n'existait pas). Contenu : `secondes`, `RE_DUREE_TITRE`,
`RE_FORMAT_TITRE` et `titreAccorde` recopiés **caractère pour caractère** de `studio-films.ts` (FILM-TITRE-1), puis :
```ts
export function titreEnDirect(recu: ScenarioFilm | undefined, avant: ScenarioFilm, apres: ScenarioFilm): ScenarioFilm {
  const derive = recu !== undefined && avant.titre === titreAccorde({ ...avant, titre: recu.titre }).titre;
  const base = derive && apres.titre === avant.titre ? recu.titre : apres.titre;
  const r = titreAccorde(base === apres.titre ? apres : { ...apres, titre: base });
  return r.titre === apres.titre ? apres : { ...apres, titre: r.titre };
}
```

d) `src/lib/studio/titreFilm.test.ts` — NOUVEAU, 9 tests :
1. concordance — même texte de code que le serveur ;
2. concordance — mêmes résultats (et même objet) sur 594 cas ;
3. durée changée : 20 s → 22,5 s → 30 s en direct ; retour à 20 s = titre reçu, carte non retouchée ; résultat déjà accordé pour le serveur ;
4. format changé : 9:16 → 16:9 → 1:1 → 9:16 ;
5. titre sans durée ni format (à la main ou proposé, scénarios 1 et 2) : jamais modifié, même objet ;
6. minutes : « 1 min » → 55 s → « 55 s » ; retour à 60 s → « 1 min » ;
7. titre changé par ailleurs : on repart du titre affiché ; titre retouché dans la même modification (« Mon film ») : gardé ;
8. sans scénario reçu : règle serveur appliquée telle quelle ;
9. branchement : la carte passe chaque retouche par `titreEnDirect` (lecture du source).

## 3. Tests (VM Linux, Node 22.23 ; `TMPDIR=/tmp/fe1-tmp` ; `ESBUILD_MODULE` = esbuild Linux de la VM)
| Suite | Résultat |
|---|---|
| Nouveau `src/lib/studio/titreFilm.test.ts` | **9/9** |
| Films existants (inchangés) : `vis46CarteScenarioFilm`, `vis46ScenarioFilm`, `film1`, `vis57HabillageProjet` (lit le source de la carte) | **verts** (43 avec titreFilm sur 4 fichiers ; 23 sur vis57 + vis46 carte + titreFilm) |
| `npm test` équivalent (253 fichiers `src/**/*.test.ts` + `middleware.test.ts`, en 8 lots de `node --import ./scripts/crochets-tests.mjs --test`, le lanceur complet dépassant 180 s) | **1 719 réussis** ; **5 échecs d'environnement** = fichiers de `public/` absents du clone partiel (manifeste.test « visite de démonstration (public/visite-demo) » ; couverture.test ×3 « illustration générique… fichier existant », « dossier banque… couverture » ; catalogueExterieur.test « …une vignette est un vrai fichier ») ; 1 échec de minutage en lot (dossierClient.test « VIS-60 — PDF ») **vert seul (21/21)** ; 3 ignorés ; **3 fichiers non conclus** (bloqués > 55 s sur la VM : `chiffrageBilanChat.test`, `rapportExport.test`, `responseExport.test` — exceljs / docx / PDF, sans lien avec la carte de film) |
| tsc (`tsconfig.app.json`, limité à `titreFilm.ts` + `CarteScenarioFilm.tsx`) | **0 erreur** ; le test lui-même : 0 erreur propre (seules erreurs « Deno » des fichiers serveur importés, attendues hors Deno) |
| Non exécutés | `tsc -b` complet, navigateur, tests serveur (serveur non touché) |

## 4. Commandes PowerShell (Albé)
```powershell
node --version
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -2 film-editeur-1
git -c core.autocrlf=false worktree add ..\mimmoza-front-v2-fe1 film-editeur-1
New-Item -ItemType Junction -Path ..\mimmoza-front-v2-fe1\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
cd C:\Users\maigr\Dev\mimmoza-front-v2-fe1
node --import ./scripts/crochets-tests.mjs --test src/lib/studio/titreFilm.test.ts
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/studio3d/vis46CarteScenarioFilm.test.ts src/lib/studio/vis46ScenarioFilm.test.ts src/lib/studio/film/film1.test.ts src/lib/studio/vis57HabillageProjet.test.ts
npm test
git status --short
```
Attendu : **9/9** ; films **verts** ; `npm test` : sous Windows, avec `public/` présent, les 5 échecs d'environnement
ci-dessus ne doivent pas apparaître ; `git status` vide.

Essai à l'écran (facultatif) : `npm run dev`, demander un film dans le chat, onglet « 3. Format réseaux 9:16 de 20 s »,
pousser les curseurs de durée à 7,5 s → l'onglet devient « …de 30 s · 30 s » ; choisir « Paysage 16:9 » → « Format
réseaux 16:9 de 30 s ».

Retrait du worktree :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
cmd /c rmdir ..\mimmoza-front-v2-fe1\node_modules
git worktree remove ..\mimmoza-front-v2-fe1
```

## 5. Décisions à prendre par Albé
- Intégrer `film-editeur-1` (contient `film-titre-1`) dans la prochaine intégration.
- Plus tard (facultatif) : supprimer la copie en faisant importer `src/lib/studio/titreFilm.ts` par `studio-films.ts`
  (touche `supabase/functions/copilot-chat`, donc hors de ce lot) ; le test de concordance resterait valable.

## 6. Récapitulatif pour Codex
Lot FILM-EDITEUR-1 (08/12/2026, nuit). Site mimmoza-front-v2, branche film-editeur-1 depuis film-titre-1 (51a63f78).
Rien poussé, déployé ni migré ; aucun paquet installé ; aucun test existant modifié ; supabase/functions/copilot-chat,
Studio et fichiers du marchand non touchés.
Problème : dans l'éditeur de la carte « Scénario du film » (src/spaces/copilot/studio3d/CarteScenarioFilm.tsx), une
durée de plan ou un format changés à la main laissaient l'ancien titre (« Format réseaux 9:16 de 20 s » à 30 s ou en
16:9) jusqu'au renvoi de la carte au serveur, qui l'accorde (titreAccorde, FILM-TITRE-1, studio-films.ts).
Correctif : nouveau module pur src/lib/studio/titreFilm.ts = copie à l'identique de titreAccorde (seuls la durée et le
format écrits dans le titre sont remplacés ; titre sans durée ni format jamais modifié ; > 80 caractères = titre
d'origine) + titreEnDirect(recu, avant, apres) qui repart du titre reçu tant que le titre affiché en est dérivé
(aller-retour = titre reçu exact). Dans CarteScenarioFilm.tsx, changer() passe chaque retouche par titreEnDirect.
Tests : nouveau src/lib/studio/titreFilm.test.ts 9/9, dont concordance avec le serveur (même texte de code ET mêmes
résultats sur 594 cas, fonction serveur importée). Films existants verts ; npm test équivalent 1 719 réussis, 5 échecs
d'environnement (public/ absent du clone partiel), 3 fichiers lents non conclus sans lien ; tsc 0 erreur sur les fichiers
touchés. Suite possible : faire importer titreFilm.ts par studio-films.ts (une ligne côté serveur) et supprimer la copie.
