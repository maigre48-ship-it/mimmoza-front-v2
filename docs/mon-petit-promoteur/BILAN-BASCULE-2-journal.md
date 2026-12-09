# BILAN-BASCULE-2 — décisions d'Albé du 09/12 (21 h 55) appliquées aux pages Bilan promoteur et au rapport Excel

Agent BILAN-BASCULE-2, 09/12/2026. Branche `bilan-bascule-2`, partie de `bilan-bascule-1` (bdd25394). **Proposition** :
pas de push, pas de déploiement, pas de migration, aucune dépense. Le moteur unique `supabase/functions/_shared/finance/bilan`
est **lu sans modification** ; `copilot-chat/**` non touché (lu seulement pour relancer `rapportExport.test.ts`).

## 0. En bref
- Tout ce qui suit ne vaut qu'avec `VITE_BILAN_MOTEUR_UNIQUE=parallele` ou `unique`. **Interrupteur non posé : chiffres et écrans
  identiques à aujourd'hui** (les 15 tests de `bilanBascule.test.ts` passent sans modification, et 3 tests nouveaux vérifient
  le mode éteint des nouvelles fonctions).
- q. 3 : le prix de vente de la page Bilan promoteur est **saisi et lu TTC** (libellé « Prix de vente TTC /m² ») ; le HT est
  calculé par le code avec la TVA du moteur unique (20 %, `DEFAUTS.tvaRecettePct`) et affiché sous le champ.
  **Ascain : page = chat = 1 363 542 € de chiffre d'affaires HT** (CA TTC 1 636 250 € des deux côtés).
- q. 4 : nouveau champ « Fonds propres (€) », transmis au moteur unique (`fondsPropresEur` de `EntreesBilan.financement`) ;
  sans saisie, 30 % du coût total, marqué **[H]** et signalé en orange (champ et carte TRI).
- q. 5 : Excel du rapport en `unique` : onglet « Bilan » **en valeurs du moteur unique** (montant HT, mode de calcul en texte,
  provenance, [H]) ; l'onglet « Sensibilité » aussi (il était en formules liées à l'onglet « Bilan »). `parallele` : inchangé.
- Tests : 11 nouveaux verts ; 15 de bilan-bascule-1 et tous les existants relancés sans modification, verts.

## 1. Décisions appliquées

| # | Décision d'Albé | Ce qui est fait |
|---|---|---|
| 1 | Règle des intérêts du moteur unique (sur l'encours réellement tiré, mois par mois) acceptée | **Rien à coder** : c'est déjà la règle du moteur unique en `parallele` / `unique` (règle D-5 q. 1 de BILAN-BASCULE-1). Noté ici. |
| 2 | Ordre d'essai : `parallele` sur un environnement d'essai, puis `unique` | Procédure exacte au § 5 (local, ou Preview Vercel). |
| 3 | Prix de vente de la page saisi et lu TTC, HT calculé et affiché, libellé « Prix de vente TTC /m² » ; vérifier Ascain | § 2.1 ; Ascain vérifié par test (§ 3). |
| 4 | Champ « Fonds propres (€) » transmis au moteur unique ; sans saisie 30 % [H] signalé | § 2.2. |
| 5 | Excel : en `unique`, onglet « Bilan » en valeurs du moteur unique ; en `parallele`, inchangé + onglets d'écart | § 2.3. |

## 2. Ce qui a été fait (AVANT → APRÈS)

Nouveaux fichiers :
- `src/spaces/promoteur/bilan-promoteur/saisiesPageBilanUnique.ts` — fonctions pures de la page : `saisiesTtcActives(mode)`,
  `hypothesesPrixHt(ass, mode)` (éteint : **le même objet**), `fondsPropresPourTri(mode, saisis, coutTotal)` (éteint :
  `0.3 × coût`, libellé d'origine), `cleFondsPropres(studyId)`, `lireFondsPropresStockes`, `indicationPrixHt`, `indicationCaLogements`.
- `src/spaces/promoteur/bilan-promoteur/bilanBascule2.test.ts` — 11 tests.

### 2.1 Prix de vente TTC (q. 3)

`bilanMoteurUnique.ts` — l'adaptateur accepte des options ; **sans options, calcul identique à BILAN-BASCULE-1** (test dédié) :

AVANT
```ts
export function calculerBilanPageUnique(x: EntreePage): BilanPageUnique {
  const d5 = { encours: true, parkingDansCout: true } as const;
  const r = calculerBilanUnique(entreesDepuisPage(x, d5));
```
APRÈS
```ts
export function calculerBilanPageUnique(x: EntreePage, o: OptionsPageUnique = {}): BilanPageUnique {
  // Sans options : exactement le calcul de BILAN-BASCULE-1 (prix lu HT, fonds propres 30 % pour le TRI seulement).
  const fpSaisi = fondsPropresValides(o.fondsPropresSaisisEur);
  const base = fpSaisi !== null ? { fondsPropresEur: fpSaisi } : {};
  const r = calculerBilanUnique(entreesPage(x, o, base));
```
avec `entreesPage` = `entreesDepuisPage(x, { encours: true, parkingDansCout: true, … })` puis, si `prixVenteTtc`, chaque lot de recettes
reçoit `basePrix: 'TTC'` et `tvaPct: TVA_VENTE_PCT_MOTEUR` (20) : c'est le moteur unique qui fait `TTC ÷ (1 + 20 %)`
(formule visible : « 297,5 m² × 5 500 €/m² TTC ÷ (1 + 20 %) »). Nouveaux champs de sortie : `prixVenteBase`, `tvaVentePct`, `caTTC`,
`fondsPropresSource`.

`BilanPromoteurPage.tsx` :

AVANT
```tsx
  const assMoteur = useMemo(() => (coutModele ? assumptionsAvecChiffrage(ass, coutModele) : ass), [ass, coutModele]);
```
APRÈS
```tsx
  // BILAN-BASCULE-2 — « parallele » / « unique » : prix saisi TTC → HT calculé (TVA du moteur unique) ; éteint : `ass` tel quel.
  const assCalcul = useMemo(() => hypothesesPrixHt(ass, modeBilan), [ass, modeBilan]);
  const assMoteur = useMemo(() => (coutModele ? assumptionsAvecChiffrage(assCalcul, coutModele) : assCalcul), [assCalcul, coutModele]);
```
(`modeBilan` est désormais lu en tête du composant, avant les hypothèses.) Ainsi l'ancien calcul affiché en `parallele` part
du **même CA HT** que le moteur unique : l'encadré d'écart ne montre plus que des écarts de règle.

AVANT
```tsx
  const bilanUnique = useMemo(() => (modeBilan === "eteint" ? null : calculerBilanPageUniqueSur({
    ass: assMoteur, sdpM2: sdpEstimatedM2, …
  })), [modeBilan, assMoteur, sdpEstimatedM2, surfaceVendableM2, computedAncien]);
```
APRÈS
```tsx
  const bilanUnique = useMemo(() => (modeBilan === "eteint" ? null : calculerBilanPageUniqueSur({
    ass: { ...assMoteur, salePriceEurM2Hab: ass.salePriceEurM2Hab }, sdpM2: sdpEstimatedM2, …
  }, { prixVenteTtc: true, fondsPropresSaisisEur: fondsPropresSaisis })), [modeBilan, ass.salePriceEurM2Hab, assMoteur, …, fondsPropresSaisis]);
```
AVANT
```tsx
<div><div style={labelStyle}>Prix vente (€/m² vend.)</div><input … value={ass.salePriceEurM2Hab} … /></div>
```
APRÈS
```tsx
{saisiesTtcActives(modeBilan)
  ? <div><div style={labelStyle}>Prix de vente TTC /m²</div><input … /><div …>{indicationPrixHt(ass.salePriceEurM2Hab)}</div></div>
  : <div><div style={labelStyle}>Prix vente (€/m² vend.)</div><input … /></div>}
```
(« soit 4 583 €/m² HT (TVA 20 %, calculée) »). Ligne « CA logements » : indication « 297,5 m² × 4 583 €/m² HT (5 500 €/m² TTC saisis, TVA 20 %) »
en `parallele` / `unique`, inchangée sinon. Stress test « −5 % prix » : `assMoteur.salePriceEurM2Hab × 0,95` (au lieu de `ass.…` ;
même valeur en mode éteint, puisque `assMoteur.salePriceEurM2Hab === ass.salePriceEurM2Hab`).

### 2.2 Fonds propres (q. 4)

`BilanPromoteurPage.tsx` : état `fondsPropresSaisis` (null = non saisi), lu et enregistré par étude sous
`mimmoza.bilan.fonds_propres_eur.<étude>` (userStorage), **seulement** en `parallele` / `unique`.

AVANT
```tsx
    const fondsPropres = 0.3 * computed.coutTotal;
```
APRÈS
```tsx
    const fpTri = fondsPropresPourTri(modeBilan, fondsPropresSaisis, computed.coutTotal);
    const fondsPropres = fpTri.montant;
```
AVANT
```tsx
<div style={kpiSub}>Fonds propres estimés {eur(feasibility.fondsPropres)} (30 % du coût) · … an(s)</div>
```
APRÈS
```tsx
{saisiesTtcActives(modeBilan)
  ? <div style={{ ...kpiSub, …orange si [H]… }}>{feasibility.fondsPropresLibelle} · … an(s)</div>
  : <div style={kpiSub}>Fonds propres estimés {eur(feasibility.fondsPropres)} (30 % du coût) · … an(s)</div>}
```
Nouveau champ (après le prix) : « Fonds propres (€) », vide par défaut (« vide = 30 % du coût [H] »), avec sous le champ
« [H] hypothèse : 30 % du coût total, à remplacer par l'apport réel » tant qu'il est vide.
Moteur unique : avec saisie, **le bilan entier** est calculé avec cet apport (l'encours du crédit, donc les intérêts, baisse) et le
TRI est celui des flux de fonds propres de ce même calcul ; sans saisie, comme BILAN-BASCULE-1 (coûts sans apport, TRI avec 30 %).
L'ancien TRI affiché en `parallele` prend aussi les fonds propres saisis. `patchBilan.fonds_propres` reçoit le montant saisi.
Encadré d'écart : le libellé devient « TRI (fonds propres saisis : 150 000 €) » quand il y a une saisie.

### 2.3 Excel du rapport (q. 5)

`rapport/bilanExcel.ts` :

AVANT
```ts
  // ── Bilan ──
  const b = wb.addWorksheet(FEUILLE_BILAN, …);
  … (formules)
  // ── Sensibilité ──
  const s = wb.addWorksheet(FEUILLE_SENSI, …);
```
APRÈS
```ts
  // ── Bilan ──
  if (modeUnique === 'unique') ajouterFeuilleBilanValeursUnique(wb, m, FEUILLE_BILAN, mise, pied);
  else {
  const b = wb.addWorksheet(FEUILLE_BILAN, …);   // bloc d'origine, non réindenté
  … } // fin du bloc d'origine de l'onglet « Bilan »
  // ── Sensibilité ──
  if (modeUnique === 'unique') ajouterFeuilleSensibiliteValeursUnique(wb, m, FEUILLE_SENSI, VARIATIONS_SENSIBILITE, mise, pied);
  else { … bloc d'origine … }
```
+ en `unique` seulement : phrase ajoutée au sous-titre de l'onglet « Hypothèses » et bloc « Moteur de bilan unique » dans
« Sources & limites » (« valeurs calculées à l'export ; modifier l'onglet Hypothèses ne les recalcule pas, réexporter »).

`rapport/bilanExcelMoteurUnique.ts` (ajouts) :
- `bilanReboursUnique` rend aussi `inversion` (charge foncière au m², formule), `bilanNegocie` (si un prix négocié est fourni)
  et `manques` (bilan incomplet) — champs ajoutés, champs existants inchangés ;
- `chargeFonciereSensibiliteUnique(e, dPrix, dCoût)` : même variation que l'onglet d'origine (prix de vente libre, coût des travaux
  au m²), charge foncière du moteur unique ; null si une hypothèse indispensable manque ;
- `ajouterFeuilleBilanValeursUnique` : par terrain, Poste | Montant HT | Mode de calcul (texte du moteur) | Provenance
  (« saisi », « calculé », « [H] défaut du moteur ») — recettes, CA HT, CA TTC, coûts non nuls, prix de revient, marge nette et %,
  charge foncière admissible (formule d'inversion, marge cible), au m² de terrain et de SDP, référence du rapport, marge réelle au prix
  négocié s'il y en a un, avertissements du moteur. Bilan incomplet : « Bilan incomplet » + manques, **aucune charge foncière** ;
- `ajouterFeuilleSensibiliteValeursUnique` : même grille 5 × 5, valeurs ; case centrale = charge foncière de l'onglet « Bilan ».
Les onglets « Moteur unique — écarts » et « Bilan moteur unique » restent en `unique` (le second est attendu par un test existant ;
il fait désormais doublon avec « Bilan » et pourra être retiré plus tard).

## 3. Chiffres (Ascain, défauts de la page, SDP 350 m², SHAB 297,5 m², 5 500 €/m², foncier 500 100 €, 2 145 €/m² SDP)

| Indicateur | Éteint (aujourd'hui, 5 500 lu HT) | `unique` BILAN-BASCULE-1 (5 500 lu HT) | `unique` BILAN-BASCULE-2 (5 500 lu TTC) | Chat BILAN-2 |
|---|---:|---:|---:|---:|
| CA HT | 1 636 250 | 1 636 250 | **1 363 541,67** | **1 363 542** |
| CA TTC | — | 1 963 500 | 1 636 250 | 1 636 250 |
| Marge (page) | −51 944 | −41 960 (−2,56 %) | −308 292 (−22,61 %) | (autres postes : hors objet) |
| Ancien calcul affiché en `parallele` (CA / marge) | — | 1 636 250 / −51 944 | 1 363 541,67 / −311 017 | — |
| Foncier max | 190 200 | 201 942 | 11 518 | — |
| Intérêts sur l'encours | — | 28 337 | 35 597 | — |
| avec fonds propres saisis 150 000 € : intérêts / marge | — | — | 23 510 / −296 205 | — |

Lecture : la baisse de marge vient **uniquement** de la base du prix (5 500 TTC = 4 583 HT) ; c'est l'alignement sur le chat demandé.
Avec 150 000 € d'apport, l'opération déficitaire n'a pas de TRI sur fonds propres (le moteur rend null) : la page retombe alors sur
la formule annualisée avec les fonds propres saisis (comportement existant quand le moteur ne donne pas de TRI).

## 4. Tests exacts (VM Linux, Node 22, `node --import ./scripts/crochets-tests.mjs --test …`)
Nouveaux : `src/spaces/promoteur/bilan-promoteur/bilanBascule2.test.ts` **11/11** (éteint × 3, q. 3 × 3 dont Ascain page = chat,
q. 4 × 2, q. 5 × 3 dont écriture du classeur `.xlsx` et bilan incomplet).
Existants, **non modifiés** : `bilanBascule` 15/15, `syntheseBilan.caracterisation` 5/5, `chiffrageBilan` 5/5, `metreStudio` 7/7,
`rapport/chiffrageBilanChat` 3/3, `rapport/rapportExport` 10/10, `_shared/finance/bilan/ombre` 14/14, `moteur` 30/30,
`programme` 14/14, `bilanReference.caracterisation` 25/25, `services/massing/massingEconomics.caracterisation` 6/6.
tsc ciblé (options de tsconfig.app.json, TypeScript 7.0.2 de la VM — le projet est en 5.9.3) : `bilanMoteurUnique.ts`,
`saisiesPageBilanUnique.ts`, `bilanExcelMoteurUnique.ts`, `bilanExcel.ts` : **0 erreur** ; `BilanPromoteurPage.tsx` : erreurs
seulement d'environnement ou antérieures (`@turf/turf` absent, magasins zustand non typés, 5 « expression toujours nulle » de TS 7
sur des lignes non modifiées 726 et 1011) ; aucune dans les lignes modifiées.
Note VM : copie locale minimale de `exceljs`, `jspdf`, `jspdf-autotable` (.mjs), `fast-png`, `iobuffer`, `fflate`, types React.

## 5. Procédure d'essai (décision q. 2) : `parallele` d'abord, puis `unique`

Vite lit `VITE_BILAN_MOTEUR_UNIQUE` **au démarrage / à la construction** : changer la valeur demande de relancer `npm run dev`
ou de reconstruire la Preview.

**A. En local (recommandé, gratuit)** — dans un dossier à part, `main` n'est pas touché :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git worktree add ..\_wt-bilan-bascule-2 bilan-bascule-2
cd ..\_wt-bilan-bascule-2
npm install
$env:VITE_BILAN_MOTEUR_UNIQUE = "parallele"; npm run dev
```
Ouvrir http://localhost:5173 → Promoteur → Bilan promoteur, sur 2-3 études (dont Ascain) : vérifier le libellé « Prix de vente
TTC /m² » et le HT affiché dessous, saisir puis vider « Fonds propres (€) » (orange [H] quand vide), ouvrir l'encadré « Écart avec le
moteur unique » ; exporter le rapport Excel (onglet « Moteur unique — écarts »). Puis Ctrl+C et :
```powershell
$env:VITE_BILAN_MOTEUR_UNIQUE = "unique"; npm run dev
```
Mêmes études : chiffres du moteur unique à l'écran ; Excel : onglets « Bilan » et « Sensibilité » en valeurs. Fin de l'essai :
```powershell
Remove-Item Env:VITE_BILAN_MOTEUR_UNIQUE
cd C:\Users\maigr\Dev\mimmoza-front-v2
git worktree remove ..\_wt-bilan-bascule-2
```

**B. Preview Vercel (si Albé veut un lien en ligne ; à décider par lui, aucune action de cette mission)** — depuis le dossier
`_wt-bilan-bascule-2` ci-dessus, sans pousser la branche ni toucher la production :
```powershell
npx vercel deploy --build-env VITE_BILAN_MOTEUR_UNIQUE=parallele
# après vérification :
npx vercel deploy --build-env VITE_BILAN_MOTEUR_UNIQUE=unique
```
`vercel deploy` sans `--prod` crée un déploiement **Preview** (URL à part) ; la variable n'est posée que pour ce build. Ne pas ajouter
la variable à l'environnement « Production » de Vercel tant que l'essai `unique` n'est pas validé. Base Supabase : la Preview parle à la
même base que la production (aucune migration ici ; la page n'écrit que ses champs habituels de `bilan`, avec les montants du mode choisi).

## 6. Limites
- Changement de sens du champ prix en `parallele` / `unique` : une étude enregistrée avec un prix pensé HT sera relue TTC (la valeur
  stockée n'est pas convertie, aucune donnée n'est réécrite). À vérifier sur les études existantes pendant l'essai.
- TVA : 20 % (taux normal du moteur unique). La page n'a pas de champ de TVA (TVA réduite ANRU/QPV, PSLA, LLS non gérées sur la page).
- `evaluation.prixVenteM2` de la synthèse et la comparaison au prix du marché gardent le prix saisi (TTC, comme les prix du marché DVF/neuf).
- Excel `unique` : les valeurs sont figées à l'export ; modifier les hypothèses dans Excel ne recalcule ni « Bilan » ni « Sensibilité »
  (dit dans le classeur). Le prix négocié n'y est repris que s'il est fourni au rapport (aujourd'hui : jamais, comme avant).
  Le prix de vente libre du rapport reste lu HT (la décision q. 3 vise la page).
- Onglet « Bilan moteur unique » gardé en `unique` (doublon) pour ne modifier aucune assertion existante.
- Fonds propres saisis : stockés dans le navigateur (userStorage, par étude), pas en base (pas de migration).
- Aucun rendu navigateur effectué dans cette mission (pas d'essai visuel) : c'est l'objet de la procédure § 5.
- Atelier conception, mission serveur et page « Bilan » (saisie) : inchangés (hors décisions).

## 7. Commandes PowerShell
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
$env:GIT_PAGER = "cat"
git log --oneline -3 bilan-bascule-2
git diff --stat bilan-bascule-1 bilan-bascule-2
# Tests (dans le dossier d'essai du § 5) :
node --import ./scripts/crochets-tests.mjs --test src/spaces/promoteur/bilan-promoteur/bilanBascule2.test.ts
node --import ./scripts/crochets-tests.mjs --test src/spaces/promoteur/bilan-promoteur/bilanBascule.test.ts
```

## Récapitulatif pour Codex
```
MISSION BILAN-BASCULE-2 (09/12/2026) — dépôt mimmoza-front-v2, branche bilan-bascule-2 (depuis bilan-bascule-1 bdd25394), non poussée, non déployée.
OBJET : appliquer les décisions d'Albé du 09/12 aux pages de bilan derrière VITE_BILAN_MOTEUR_UNIQUE, en modes « parallele » et « unique »
UNIQUEMENT (non posé = identique à avant ; prouvé par bilanBascule.test.ts relancé sans modification, 15/15).
1) Intérêts sur l'encours tiré mois par mois : acceptés, déjà la règle du moteur unique (rien codé).
2) Ordre d'essai parallele puis unique : procédure locale (worktree _wt-bilan-bascule-2 + $env:VITE_BILAN_MOTEUR_UNIQUE + npm run dev)
   ou Preview Vercel (npx vercel deploy --build-env VITE_BILAN_MOTEUR_UNIQUE=…), dans le journal § 5.
3) Page Bilan promoteur : prix de vente saisi et lu TTC (libellé « Prix de vente TTC /m² ») ; HT = TTC / 1,2 (TVA du moteur unique,
   DEFAUTS.tvaRecettePct) affiché sous le champ ; le moteur unique reçoit basePrix 'TTC' ; l'ancien computeProForma reçoit le prix HT
   (hypothesesPrixHt). Ascain : CA HT page = chat = 1 363 542 € (TTC 1 636 250 €).
4) Champ « Fonds propres (€) » (userStorage mimmoza.bilan.fonds_propres_eur.<étude>), transmis au moteur unique (fondsPropresEur) :
   bilan, intérêts et TRI avec cet apport ; vide = 30 % du coût total marqué [H] et signalé (orange).
5) Excel du rapport (bilanExcel.ts) : en « unique », onglets « Bilan » et « Sensibilité » en VALEURS du moteur unique (montant HT,
   mode de calcul en texte, provenance, [H]) ; « parallele » inchangé + onglet d'écarts.
FICHIERS : nouveaux bilan-promoteur/saisiesPageBilanUnique.ts, bilan-promoteur/bilanBascule2.test.ts (11 tests) ; modifiés
bilan-promoteur/bilanMoteurUnique.ts (options prixVenteTtc / fondsPropresSaisisEur ; sans options = calcul BILAN-BASCULE-1),
bilan-promoteur/BilanPromoteurPage.tsx, rapport/bilanExcel.ts, rapport/bilanExcelMoteurUnique.ts.
TESTS : nouveaux 11/11 ; existants inchangés verts (bilanBascule 15, syntheseBilan 5, chiffrageBilan 5, metreStudio 7, chiffrageBilanChat 3,
rapportExport 10, ombre 14, moteur 30, programme 14, bilanReference 25, massingEconomics 6) ; tsc ciblé 0 erreur dans le code modifié.
LIMITES : prix stockés relus TTC sans conversion ; TVA 20 % seulement sur la page ; Excel unique figé à l'export ; onglet « Bilan moteur
unique » en doublon ; fonds propres non stockés en base ; aucun essai visuel.
Journal : docs/mon-petit-promoteur/BILAN-BASCULE-2-journal.md
```
