# PLANS-MOTEUR-1 — Plans (M08) et chiffrage (M12a / M12b) sans dépense : étude, choix, premier lot

_17/12/2026 — branche `plans-moteur-1` partie de `main` = a9c3ab91. Aucune ligne de `supabase/functions/copilot-chat` modifiée,
aucune migration, aucun déploiement, aucun interrupteur allumé._

## En deux phrases

Le site sait **déjà** redessiner, métrer et chiffrer par lot la maquette que M07 propose, entièrement en TypeScript pur
(aucun serveur, aucune carte graphique) : c'est ce que fait la « vue BIM » de `/maquette-3d`. Il suffit de faire tourner
**ce même code** côté serveur au moment de M08 / M12 pour livrer des plans de principe cotés et une DPGF **du même bâtiment que
celui que le client voit en 3D**, sans PC allumé et sans dépense ; le premier lot (le module de calcul et ses planches, avec tests)
est fait.

---

## 1. Cartographie de ce qui existe sur `main`

### 1.1 Grille en production (lecture seule, 17/12)

Grille active **2026-12-i** (publiée le 15/12 à 20 h 34) :

| Code | Module | Prix HT | Jetons | Statut | Dépend de (catalogue du code) |
|---|---|---|---|---|---|
| M07 | Maquette 3D et volumétrie | 49 € | 490 | **disponible** | M06, M03 |
| M08 | Plans d'architecte | 149 € | 1 490 | bientôt | **M07** |
| M09 | Maquette BIM (IFC) | 149 € | 1 490 | bientôt | M07 |
| M12a | Chiffrage par corps d'état | 79 € | 790 | bientôt | **M07** |
| M12b | DPGF | 149 € | 1 490 | bientôt | **M09 (obligatoire)**, M11 (conseillé) |
| M13 | Bilan promoteur | 39 € | 390 | disponible | M06 ; M12a en option (sinon ratio) |
| M13b | Trésorerie et TRI | 29 € | 290 | bientôt | — |
| M16 | Visite 360° (6 mois) | 1 490 € | 14 900 | bientôt | — |

Activité réelle : `moteur_jobs` = **0 ligne** (le service moteur n'a jamais pris un travail) ; `studio_machines` = une machine,
`pc-Mimmoza`, état « prêt », version 0.8.0, **vue pour la dernière fois le 14/12 à 12 h 56** ; `maquettes_3d` = 3 maquettes
(dont 1 proposition Mimmoza, dernière le 15/12).

### 1.2 Exécutants de mission (copilot-chat, lus seulement)

| Fichier | Ce qu'il fait | Interrupteur |
|---|---|---|
| `copilot-chat/agent/mission-m08.ts` | M08 : **ne calcule rien**, livre les planches PDF / DXF déposées par le travail `dossier-projet` du service moteur (seau `bim-livrables`) ; panne → remboursé | `COPILOT_MISSION_M08` (éteint) |
| `copilot-chat/agent/mission-m09.ts` | M09 : livre l'IFC du moteur | `COPILOT_MISSION_M09` (éteint) |
| `copilot-chat/agent/mission-m12.ts` | M12a : tableau des montants par lot ; M12b : même tableau + classeur XLSX du moteur ; + effet sur le bilan M13 (CHIFFRAGE-1) | `COPILOT_MISSION_M12` (éteint) ; `COPILOT_MISSION_M13_CHIFFRAGE` (éteint) |
| `copilot-chat/agent/mission-m13-chiffrage.ts` | `coutDepuisChiffrage` : lit `donnees.chiffrage` de M12a (sinon `donnees.dpgf` de M12b) — `total_ht`, `corps_etat[{lot, libelle, montant_ht}]` — et recalcule un **second** bilan | idem |
| `copilot-chat/agent/chiffrage-controle-m13.ts` | CHIFFRAGE-CONTROLE-1 : contrôle du coût des travaux de M13 face à la fourchette ; **ne rejoue rien quand le coût vient de M12a / M12b** (« il fait foi ») | `COPILOT_CHIFFRAGE_CONTROLE` (éteint) |
| `copilot-chat/agent/mission-m07-maquette.ts` | M07 = **maquette proposée** : assemble l'entrée `m07-maquette/1` (parcelle(s) + contours cadastre, règles M03, programme M06) ; le **site** dessine | `COPILOT_M07_MAQUETTE` + `COPILOT_MAQUETTE_3D` |
| `copilot-chat/agent/mission-carte-reels.ts` | `executeursLivrablesMoteur` (l. ~1248) branche M08/M09/M12 ; `modulesImpossiblesServeur` les met « impossibles ici » | — |
| `_shared/mission-file/livrablesMoteur.ts` | Forme `LivrablesMoteur` (plans, ifc, chiffrage, dpgf) ; `raisonLivrableImpossible` : **dès que M07 est la maquette proposée, M08/M09/M12 sont « impossibles ici »** (l. 180) | — |
| `_shared/mission-file/dossierMoteur.ts` | Exécutant LONG `dossier-projet` (file `moteur_jobs`, PC d'Albé, 24 h sans prise en charge → remboursé) | `COPILOT_MISSION_MOTEUR_DOSSIER` (éteint) |
| `_shared/moteur/fileMoteur*.ts` | File du service moteur (`moteur_job_demander`), utilisée aussi par `import-plans-v1` | — |

Aucun `Dockerfile` ni service moteur dans ce dépôt : le service moteur est dans le dépôt du **Studio** (`services/moteur`), il
tourne sur le PC d'Albé (`pc-Mimmoza`, RTX 5070 Ti) ; `commande-image-v1` / `commande-image-depot-v1` sont la voie des rendus
(images) par ce même PC.

### 1.3 Ce que la maquette 3D du site sait déjà faire **sans serveur**

Chaîne **100 % pure** (aucun `three.js`, aucun DOM, aucune dépendance externe ; vérifié : 23 fichiers, zéro import de paquet) :

1. `src/lib/maquette3d/planPropose.ts` — `proposerPlan` : niveaux, plots de 12 m, logements traversants par typologie,
   escaliers, surfaces (SHAB, communs, SDP approchée), pose sur la parcelle avec reculs, emprise, LLS. **Déterministe.**
2. `src/lib/maquette3d-bim/quantitatifMaquette.ts` — `quantifierMaquette` : un poste par ouvrage de DPGF et par niveau,
   quantité **mesurée** (m², ml, U), règle dite, fondations / terrassements / branchements / installation de chantier
   compris ; ce qui ne se voit pas est listé (`nonQuantifie`).
3. `src/lib/maquette3d-bim/chiffrageMaquetteBim.ts` — `chiffrerMaquette` : grille de référence du Studio
   (`grilleReferenceStudio.ts`, valeur 2026-09) × coefficient régional du département ; `dpgfDeLaMaquette` → DPGF au
   contrat `mimmoza-dpgf` ; `src/lib/bim/dpgfCsv.ts` → CSV Excel français.
4. Affichage : `src/spaces/visite/bim/useVueBim.ts` (« Voir la DPGF complète » dans `/maquette-3d`).

Ce qui **manquait** : des **plans 2D** (planches) — aucun générateur de plan coté n'existait côté site. C'est l'objet du lot 1.

Mesures (Node, cette machine, maquette d'Ascain et variantes) : 12 logements R+1 ≈ 0,4 s ; 40 logements R+4 ≈ 0,7 s ;
72 logements R+8 ≈ 2,2 s (dont 1,9 s pour `proposerPlan`). Les meubles posés automatiquement **ne changent aucun montant**
(écart mesuré : 0 €) mais coûtent 0,6 à 0,9 s : on ne les pose pas pour le chiffrage.

---

## 2. Trois architectures comparées

| | **A — Navigateur** | **B — Worker du PC d'Albé** | **C — Calcul partagé côté serveur** (recommandée) |
|---|---|---|---|
| Principe | Le client ouvre la maquette ; le site calcule plans / DPGF et les télécharge | Travail `dossier-projet` du service moteur (Studio) sur `pc-Mimmoza`, comme prévu par MISSION-EXECUTANTS-1 | Au moment de M08 / M12, copilot-chat relit la proposition livrée par M07 et fait tourner **le même code pur que le site** (redessin → métré → chiffrage → planches) |
| Ce que reçoit le client | Ce qu'il voit déjà dans la vue BIM, plus des plans ; rien dans le rapport de mission | Planches PDF / DXF du Studio, IFC, DPGF XLSX (les plus complets) | M08 : plan de masse 1/500 + un plan coté 1/100 par niveau (SVG, PDF au lot 3) ; M12a : tableau par lot ; M12b : tableau + DPGF CSV (XLSX au lot 3) ; second bilan M13 (CHIFFRAGE-1) |
| Cohérence avec M07 | Totale (même maquette) | **Faible** : le Studio recalcule son propre gabarit → le bâtiment des plans n'est pas celui de la maquette 3D montrée | **Totale** : même fonction, même entrée → même bâtiment, mêmes montants que la vue BIM (testé au centime) |
| Cohérence CHIFFRAGE-1 / CONTROLE | Aucune (les chiffres restent dans le navigateur, le bilan ne les voit pas) | Totale (forme prévue) | **Totale** : sortie au format exact `LivrablesMoteur['chiffrage']` lu par `coutDepuisChiffrage` |
| Fiabilité de la vente | Mauvaise : la mission ne peut pas vérifier la livraison (payé avant d'avoir ouvert la page) | Moyenne : 0 travail jamais exécuté, PC vu la dernière fois le 14/12 ; remboursement si 24 h sans PC | Bonne : calcul en < 1 s jusqu'à 40 logements ; panne **avant affichage** → remboursé (règle R3) |
| Dépend du PC allumé | Non | **Oui** | Non |
| Dépense | 0 | 0 (électricité) | 0 (Edge Functions déjà payées) |
| Effort (lots d'agent) | 2 | 3 à 4 (Studio + site + essais réels) | **3** (1 fait) |
| Risques | Pas facturable proprement ; pas d'effet sur le bilan | PC éteint, version du service, gabarit divergent, file jamais testée en prod | Limite de calcul d'une fonction Edge (≈ 2 s de CPU par requête, [doc Supabase](https://supabase.com/docs/guides/functions/limits)) : garde à 40 logements / 7 niveaux ; imports à rendre compatibles Deno (lot 2a) ; plans « de principe », pas d'architecte |
| Points gagnés estimés | Plans +5, Chiffrage +5 | Plans +15, Chiffrage +15 (audit) — **si** le PC tourne | **Plans +15 à +20, Chiffrage +15 à +20** |

M09 (IFC) n'est dans aucune voie sans serveur à court terme : il reste « bientôt » (voie B plus tard, ou un écrivain IFC pur
dans un lot ultérieur). **M12b dépend aujourd'hui obligatoirement de M09** dans le catalogue : voir décision D3.

---

## 3. Recommandation : **C**, avec la voie B gardée pour plus tard

- Le bâtiment des plans et de la DPGF est **celui de la maquette 3D** que le client a sous les yeux : c'est la seule voie
  cohérente avec la décision du 15/12 (M07 = maquette proposée, Studio = moteur caché).
- Rien ne dépend du PC ; aucun abonnement, aucune machine louée, aucun paquet payant.
- CHIFFRAGE-1 (second bilan avec le coût par lot) et CHIFFRAGE-CONTROLE-1 fonctionnent **sans une ligne changée** : la
  sortie a la forme qu'ils lisent déjà.
- La voie B (planches du Studio, IFC) reste codée derrière ses interrupteurs ; elle pourra **compléter** (M09, planches
  d'architecte « niveau Studio ») quand le PC sera un vrai serveur.

### Ce qu'on vend honnêtement

- **M08** = « plans de principe cotés » de la maquette proposée : plan de masse 1/500 (terrain, emprise, recul mesuré),
  un plan par niveau 1/100 (pièces nommées avec surface, logement et typologie, murs à leur épaisseur, fenêtres, portes,
  escaliers, cotes de chaque bâtiment, nord, cartouche). **Pas** des plans d'architecte : le libellé actuel « Plans
  d'architecte » à 149 € serait trompeur → décision D1.
- **M12a / M12b** = estimation au barème Mimmoza × coefficient régional, niveau esquisse, précision ±20 %, aléas à part.

---

## 4. Lot 1 — fait (site, pur, derrière un interrupteur éteint)

Fichiers ajoutés (aucun fichier existant modifié) :

| Fichier | Rôle |
|---|---|
| `src/lib/maquette3d-bim/plancheSvg.ts` | `plancheNiveauSvg(maquette, niveau)` (1/100), `planMasseSvg(maquette)` (1/500), `reculMinimalMesure`, `formatPapier` ; SVG en millimètres réels (imprimer à 100 %) ; textes échappés |
| `src/lib/maquette3d-bim/dossierProposition.ts` | `dossierDepuisProposition(propositionM07, { emisLe })` → `{ chiffrage (forme serveur), dpgf, dpgfCsv, planches, bilan, empreinte, constats }` ; garde de taille (`LOGEMENTS_MAX_DOSSIER = 40`, `NIVEAUX_MAX_DOSSIER = 7`) ; plusieurs parcelles refusées sans fonction de réunion fournie ; `INTERRUPTEUR_PLANS_MAQUETTE = "COPILOT_MISSION_PLANS_MAQUETTE"` |
| `src/lib/maquette3d-bim/dossierProposition.test.ts` | 12 tests : Σ lots = total au centime ; **mêmes montants que la vue BIM** ; déterministe ; planches ; CSV ; constats ; proposition WGS84 ; multi-parcelles ; garde ; départements (Corse, DOM) |
| `src/lib/maquette3d-bim/plancheSvg.test.ts` | 7 tests : pièces / surfaces / cotes / nord / cartouche ; **chaque cote = un côté réel d'un bâtiment** ; logements comptés par niveau (12 au total) ; plan de masse (recul ≥ 3 m) ; erreurs motivées ; échappement |

Exemple (Ascain, 12 logements R+1, département 64) : 1 093 813 € HT hors aléas sur 15 lots (≈ 1 280 € HT / m² SHAB),
3 planches (plan de masse A4, RDC et R+1 en A2), DPGF CSV de 39 ko.

Tests : `npm test` **2634 / 2618 / 0** (base 2615 / 2599 / 0, + 19 nouveaux) ; `npx tsc -b` 0 erreur. Goldens non touchés.

---

## 5. Lots suivants

### Lot 2a — imports compatibles Deno (site, mécanique, sans effet sur le site)

Les fonctions Edge importent déjà du code du site (`copilot-chat/index.ts` → `src/lib/studio/*.ts`) **à condition** que les
imports portent l'extension `.ts`. La chaîne du lot 1 compte 13 fichiers aux imports sans extension, à corriger
(`"./modele"` → `"./modele.ts"`, autorisé par `allowImportingTsExtensions`) :
`src/lib/maquette3d/{convergence,planPropose,depuisPlan,modele,escaliersPlan,parcelle,placementParcelle,exterieur,rolesExport}.ts`,
`src/lib/maquette3d-bim/{quantitatifMaquette,grilleReferenceStudio,chiffrageMaquetteBim,lotsCouleurs}.ts`.
À faire par un agent qui ne travaille pas en même temps sur `src/lib/maquette3d` (risque de conflit). Vérification :
`deno check supabase/functions/copilot-chat/index.ts` après le lot 2b.

### Lot 2b — branchement copilot-chat (À FAIRE, non appliqué)

Nouveau fichier `supabase/functions/copilot-chat/agent/mission-plans-maquette.ts` :

- `plansMaquetteActive(lire)` = `valeurInterrupteur(lire, 'COPILOT_MISSION_PLANS_MAQUETTE') === 'actif' && m07MaquetteActive(lire)` ;
- `executeurM08Maquette`, `executeurM12aMaquette`, `executeurM12bMaquette` : lisent `c.livres.get('M07').donnees.maquette_3d.proposition`
  avec `lirePropositionMission` (site), appellent `dossierDepuisProposition(p, { emisLe })`, panne **avant affichage** si
  `!ok` (raison dite → remboursé) ; déposent les fichiers (SVG, CSV) dans `bim-livrables/<user_id>/missions/<mission>/<empreinte>/…`
  avec le client de service déjà disponible dans la mission ; blocs `texte` + `liste_documents` (format `CSV` déjà permis ;
  `SVG` à ajouter à `FORMATS_DOCUMENT` de `_shared/conversation/blocs.ts` **ou** attendre le PDF du lot 3) ;
- `donnees` : `{ chiffrage: dossier.chiffrage + travail_id: 'maquette:' + empreinte }` pour M12a, `{ dpgf: … }` pour M12b →
  `coutDepuisChiffrage` les lit tels quels ; le texte de la source dans `mission-m13-chiffrage.ts` (« DPGF du service
  moteur ») est à adapter quand `travail_id` commence par `maquette:`.

**AVANT** (`_shared/mission-file/livrablesMoteur.ts`, `raisonLivrableImpossible`) :

```ts
export function raisonLivrableImpossible(code: CodeLivrableMoteur, lire: Lire = ENV): string | null {
  if (!livrableMoteurActif(code, lire)) return 'livrable du service moteur non ouvert sur ce serveur';
  // TOUT-EN-LIGNE-1 : M07 livre la maquette 3D PROPOSÉE (COPILOT_M07_MAQUETTE avec COPILOT_MAQUETTE_3D), pas le dossier du moteur.
  if (valeurInterrupteur(lire, 'COPILOT_M07_MAQUETTE') === 'actif' && valeurInterrupteur(lire, 'COPILOT_MAQUETTE_3D') === 'actif') {
    return 'plans, IFC et DPGF demandent la maquette du service moteur : M07 livre ici la maquette 3D proposée par Mimmoza';
  }
```

**APRÈS** :

```ts
export function raisonLivrableImpossible(code: CodeLivrableMoteur, lire: Lire = ENV): string | null {
  if (!livrableMoteurActif(code, lire)) return 'livrable du service moteur non ouvert sur ce serveur';
  // TOUT-EN-LIGNE-1 : M07 livre la maquette 3D PROPOSÉE (COPILOT_M07_MAQUETTE avec COPILOT_MAQUETTE_3D), pas le dossier du moteur.
  if (valeurInterrupteur(lire, 'COPILOT_M07_MAQUETTE') === 'actif' && valeurInterrupteur(lire, 'COPILOT_MAQUETTE_3D') === 'actif') {
    // PLANS-MOTEUR-1 : M08 / M12a / M12b tirés de la maquette PROPOSÉE (calcul pur, aucun PC) ; M09 (IFC) reste au moteur.
    if (code !== 'M09' && valeurInterrupteur(lire, 'COPILOT_MISSION_PLANS_MAQUETTE') === 'actif') return null;
    return 'plans, IFC et DPGF demandent la maquette du service moteur : M07 livre ici la maquette 3D proposée par Mimmoza';
  }
```

**AVANT** (`copilot-chat/agent/mission-carte-reels.ts`, `executeursLivrablesMoteur`) :

```ts
export function executeursLivrablesMoteur(lire?: (k: string) => string | undefined): Executeurs {
  return {
    ...(livrableMoteurActif('M08', lire) ? { M08: executeurM08 } : {}),
    ...(livrableMoteurActif('M09', lire) ? { M09: executeurM09 } : {}),
    // CHIFFRAGE-1 : interrupteur COPILOT_MISSION_M13_CHIFFRAGE éteint → les MÊMES exécutants qu'avant.
    ...(livrableMoteurActif('M12a', lire) ? (m13ChiffrageActif(lire) ? executeursM12AvecBilan() : { M12a: executeurM12a, M12b: executeurM12b }) : {}),
  };
}
```

**APRÈS** :

```ts
export function executeursLivrablesMoteur(lire?: (k: string) => string | undefined): Executeurs {
  // PLANS-MOTEUR-1 (COPILOT_MISSION_PLANS_MAQUETTE, éteint : même objet qu'avant) : M08 / M12 tirés de la maquette proposée.
  const maquette = plansMaquetteActive(lire);
  const m12 = maquette ? executeursM12Maquette(m13ChiffrageActif(lire)) : (m13ChiffrageActif(lire) ? executeursM12AvecBilan() : { M12a: executeurM12a, M12b: executeurM12b });
  return {
    ...(livrableMoteurActif('M08', lire) ? { M08: maquette ? executeurM08Maquette : executeurM08 } : {}),
    ...(livrableMoteurActif('M09', lire) ? { M09: executeurM09 } : {}),
    // CHIFFRAGE-1 : interrupteur COPILOT_MISSION_M13_CHIFFRAGE éteint → les MÊMES exécutants qu'avant.
    ...(livrableMoteurActif('M12a', lire) ? m12 : {}),
  };
}
```

(`executeursM12Maquette(avecBilan)` réutilise `avecEffetBilan` de `mission-m12.ts`, à exporter.) Tests Deno à ajouter :
interrupteur éteint → objet identique (instantané) ; allumé → M08 / M12 livrés sur la proposition d'Ascain ; > 40 logements
→ panne avant affichage ; M09 toujours « impossible ici ».

Interrupteurs à allumer, dans l'ordre, **après** le lot 2b et la décision de grille : `COPILOT_MISSION_PLANS_MAQUETTE`,
`COPILOT_MISSION_M12` (puis `COPILOT_MISSION_M13_CHIFFRAGE`), `COPILOT_MISSION_M08`.

### Lot 3 — fichiers « bureau » (sans dépense)

PDF vectoriel des planches (petit écrivain PDF pur à partir des mêmes tracés, ou `jspdf` déjà présent dans `package.json`
côté site) et DPGF XLSX (`exceljs` déjà présent, côté site au téléchargement). Pas d'installation.

### Lot 4 (perf, facultatif) — relever la garde de 40 logements

`proposerPlan` prend 1,9 s pour 72 logements : profiler et optimiser (sans changer le dessin : tests d'Ascain et de
convergence comme témoins), ou calculer M08 / M12 dans une tranche asynchrone dédiée (MISSION-ASYNC).

---

## 6. Décisions pour Albé

- **D1 — Libellé et prix de M08.** Proposé : « Plans de principe cotés (maquette proposée) », **49 €** (au lieu de « Plans
  d'architecte », 149 €) tant que ce sont des plans de principe ; garder 149 € pour les planches du Studio (voie B) le jour où
  elles tournent.
- **D2 — Prix de M12a / M12b.** La vue BIM de `/maquette-3d` montre déjà gratuitement le chiffrage par lot. Proposé : M12a
  inclus dans M13 ou à 29 € ; M12b (DPGF CSV puis XLSX, détail par ouvrage) à 49-79 €.
- **D3 — Dépendance de M12b.** Le catalogue impose M09 (IFC) à M12b : à remplacer par M07 dans une nouvelle grille
  (2026-12-j), sinon M12b ne peut pas s'ouvrir sans IFC.
- **D4 — Un chiffrage au barème « fait foi » dans le bilan ?** CHIFFRAGE-CONTROLE-1 ne rejoue rien quand le coût vient de
  M12a / M12b. Avec C, ce coût est une estimation au barème ±20 % : proposé de **garder le contrôle** de fourchette aussi dans
  ce cas (petit changement dans `chiffrage-controle-m13.ts`, lot 2b).
- **D5 — Garde de taille** : 40 logements / 7 niveaux par défaut (au-delà : module remboursé, raison dite). OK ?
- **D6 — Plusieurs parcelles** : au lot 2b, refusées (raison dite) tant que la réunion des parcelles (turf) n'est pas
  disponible côté serveur ; ou l'ajouter (`npm:@turf/turf`, gratuit) — à choisir.

## 7. Vérifier sur le poste d'Albé (PowerShell, tout en un)

```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git fetch origin
git bundle verify $env:USERPROFILE\Downloads\plans-moteur-1.bundle
git fetch $env:USERPROFILE\Downloads\plans-moteur-1.bundle plans-moteur-1:plans-moteur-1
git worktree add ..\mimmoza-plans-moteur-1 plans-moteur-1
cd ..\mimmoza-plans-moteur-1
cmd /c mklink /J node_modules ..\mimmoza-front-v2\node_modules
node --import ./scripts/crochets-tests.mjs --test src/lib/maquette3d-bim/dossierProposition.test.ts src/lib/maquette3d-bim/plancheSvg.test.ts
npm test
npx tsc -b
```
