# BILAN-BASCULE-1 — pages Bilan, Bilan promoteur et rapport Excel sur le moteur de bilan unique (derrière un interrupteur)

Agent BILAN-BASCULE-1, 09/12/2026. Branche `bilan-bascule-1`, partie de `mpp-integration-18` (4c572b59). **Proposition** :
pas de push, pas de déploiement, pas de migration, aucune dépense. Le moteur unique `supabase/functions/_shared/finance/bilan`
est **lu sans modification** ; `copilot-chat/**` et `_shared/mission-carte/**` non touchés.

## 0. En bref
- Interrupteur `VITE_BILAN_MOTEUR_UNIQUE`, **éteint par défaut** :
  - non posé (ou toute autre valeur) → pages et Excel **identiques à aujourd'hui** (tests 2 à 4) ;
  - `parallele` → les deux moteurs calculent ; la page Bilan promoteur garde ses montants et montre un encadré repliable
    « Écart avec le moteur unique » poste par poste ; la page Bilan (saisie) montre l'écart des intérêts ; l'Excel du rapport
    reçoit un onglet « Moteur unique — écarts » ;
  - `unique` → l'affichage passe au moteur unique (mêmes champs, mêmes libellés, mêmes sections) ; l'Excel reçoit en plus
    l'onglet « Bilan moteur unique ».
- Écarts mesurés (§ 4) : **règles différentes**, pas de bogue du moteur unique. Deux défauts de l'ancien calcul sont corrigés
  par la bascule (parking hors coût total ; stress test sans parking).
- Tests : 15 nouveaux verts ; tests existants des pages, du rapport et du moteur relancés **sans modification**, tous verts.

## 1. Inventaire des anciens moteurs encore appelés

| Ancien moteur | Fichier, fonction | Appelants (écran) | Ce qui est affiché |
|---|---|---|---|
| Pro forma de la page | `_shared/finance/proForma.ts` `computeProForma` (via `bilan-promoteur/metreStudio.ts` `calculerSyntheseBilan`) | `BilanPromoteurPage.tsx` (`computed`, l. ~533) | 33 lignes du « Bilan détaillé » (recettes, A foncier … F financement, coût total, marge), cartes CA / coût / marge / taux / coût de revient, par logement ; export Excel de la page (`handleExportExcel`, lit `computed.lines`) ; résumé Studio (`publierResumeBilan`), `patchBilan`, synthèse |
| Stress test | `computeProForma` × 1,05 travaux / × 0,95 prix | `BilanPromoteurPage.tsx` `sensitivity` | 2 scénarios, et la note de rentabilité (stress 20 pts) |
| Foncier maximal | `proForma.ts` `computeFoncierMaxAdmissible` (dichotomie) | `BilanPromoteurPage.tsx` `feasibility` (ÉV.1) | foncier max, prix conseillé, négociation, scores |
| TRI promoteur | formule en ligne `((FP + marge)/FP)^(1/années) − 1`, FP = 30 % du coût | `feasibility` (ÉV.5) | TRI, libellé, décision GO / NO GO, scores |
| Intérêts du bilan saisi | formule en ligne `crédit × taux × durée / 12` | `pages/Bilan.tsx` `computed.interets` | « Intérêts estimés » sous la durée |
| Bilan à rebours du rapport | `copilot/agent/rapport/bilanCalcul.ts` `calculerBilan`, `chargeFonciereSensibilite` | `bilanExcel.ts` (valeurs en cache des formules), `rapportExcel.ts`, `exporterRapport.ts` ; **aussi** `conception/conceptionLogique.ts` (Atelier conception, `BilanVivant`) | onglets Hypothèses / Bilan (formules) / Sensibilité / Sources |
| Bilan à rebours serveur | `copilot-chat/agent/rapport.ts` `calculerChargeFonciere` (mission) | chat / mission | **hors périmètre** (conversation chat) |

Le mode ombre T3.5 (`executerOmbre`) tournait déjà dans les trois fichiers du site : journal seulement.

## 2. Ce qui a été fait (AVANT → APRÈS)

Nouveaux fichiers :
- `src/spaces/promoteur/bilan-promoteur/interrupteurBilanUnique.ts` — `lireModeBilanMoteurUnique`, `modeBilanMoteurUnique()` (hors Vite : éteint).
- `src/spaces/promoteur/bilan-promoteur/bilanMoteurUnique.ts` — adaptateur PUR : `calculerBilanPageUnique(EntreePage)` (mêmes entrées
  que le mode ombre, `entreesDepuisPage` règles D-5 : intérêts sur l'encours, parking compté), `lignesAvecMoteurUnique`
  (mêmes libellés ; `[H]` ajouté à l'indication quand la valeur est un défaut du moteur), `computedAvecMoteurUnique`,
  `ecartsPostes`, `ecartsIndicateurs`, `interetsBilanSaisiUnique` ; `calculerBilanPageUniqueSur` ne lève jamais (null → ancien calcul).
- `src/spaces/promoteur/bilan-promoteur/EncadreEcartMoteurUnique.tsx` — encadré `<details>` discret.
- `src/spaces/copilot/agent/rapport/bilanExcelMoteurUnique.ts` — `bilanReboursUnique`, `ajouterOngletsMoteurUnique` (éteint : ne fait rien).
- `src/spaces/promoteur/bilan-promoteur/bilanBascule.test.ts` — 15 tests.

`BilanPromoteurPage.tsx` (extraits) :

AVANT
```tsx
  const computed = useMemo(() => {
    // Moteur unique (computeProForma) via la synthèse pure partagée avec le canal temps réel.
```
APRÈS
```tsx
  const computedAncien = useMemo(() => {
    // Moteur unique (computeProForma) via la synthèse pure partagée avec le canal temps réel.
  …
  const modeBilan = useMemo(() => modeBilanMoteurUnique(), []);
  const bilanUnique = useMemo(() => (modeBilan === "eteint" ? null : calculerBilanPageUniqueSur({ …mêmes entrées que l'ombre… })), […]);
  const computed = useMemo(() => (modeBilan === "unique" && bilanUnique
    ? computedAvecMoteurUnique(computedAncien, bilanUnique, { sdpM2: sdpEstimatedM2, surfaceVendableM2, nbLogements: nbLogementsEffectif })
    : computedAncien), […]);
```
AVANT
```tsx
    const foncierMaxExact = computeFoncierMaxAdmissible({
```
APRÈS
```tsx
    const foncierMaxExact = modeBilan === "unique" && bilanUnique ? Math.max(0, Math.round(bilanUnique.foncierMax ?? 0)) : computeFoncierMaxAdmissible({
```
AVANT
```tsx
    let triPromoteurPct: number;
    if (fondsPropres > 0) {
```
APRÈS
```tsx
    let triPromoteurPct: number;
    if (modeBilan === "unique" && bilanUnique && bilanUnique.triFondsPropresPct !== null) triPromoteurPct = bilanUnique.triFondsPropresPct;
    else if (fondsPropres > 0) {
```
Stress test : en mode `unique`, scénarios recalculés par le moteur unique (+5 % sur travaux, ascenseurs, sous-sol ; −5 % prix).
Journal d'ombre : lit `computedAncien` (identique à `computed` quand c'est éteint) et ne tourne plus en mode `unique`.
Encadré inséré juste après « Bilan détaillé », avant « Notes », seulement en `parallele`.

`pages/Bilan.tsx` :

AVANT
```tsx
              {computed.interets != null && (
                <span style={styles.hint}>Intérêts estimés : {fmtEur(Math.round(computed.interets))}</span>
              )}
```
APRÈS
```tsx
              {computed.interets != null && interetsAffiches != null && (
                <span style={styles.hint}>Intérêts estimés : {fmtEur(Math.round(interetsAffiches))}{modeBilan === "unique" && interetsUnique != null ? " (moteur unique, sur l'encours tiré)" : ""}</span>
              )}
              {modeBilan === "parallele" && computed.interets != null && interetsUnique != null && ( …écart… )}
```
avec `interetsAffiches = modeBilan === "unique" && interetsUnique != null ? interetsUnique : computed.interets`.

`rapport/bilanExcel.ts` :

AVANT
```ts
export function ajouterOngletsBilan(wb: ExcelJS.Workbook, m: ModeleRapport): void {
…
export function construireClasseurBilan(m: ModeleRapport): ExcelJS.Workbook {
```
APRÈS
```ts
export function ajouterOngletsBilan(wb: ExcelJS.Workbook, m: ModeleRapport, modeUnique: ModeBilanMoteurUnique = modeBilanMoteurUnique()): void {
  … (fin) ajouterOngletsMoteurUnique(wb, m, modeUnique);   // éteint : rien
export function construireClasseurBilan(m: ModeleRapport, modeUnique: ModeBilanMoteurUnique = modeBilanMoteurUnique()): ExcelJS.Workbook {
```
L'export Excel de la page Bilan promoteur lit `computed.lines` : il suit l'interrupteur sans autre changement.

## 3. Correspondance des champs (sortie du moteur unique → page)
CA → `indicateurs.caHT` ; Prix foncier / Frais notaire / Droits → `foncier.prix|frais|droits` ; Total foncier → `totalFoncier` ;
Géomètre, Géotechnique, MOE, BET, SPS/CT/OPC, Assurance DO, Divers → `honoraires.*` ; Total études → `totalHonoraires` ;
VRD, Terrassement, Parking, Ascenseurs, Sous-sol, Extérieurs, Aléas → `travaux.*` ; Total travaux → `totalTravaux` ;
Taxe d'aménagement → `taxes.amenagement` ; Commercialisation % / forfait → `commercial.pct` / `fixe + communication` ;
Intérêts intercalaires → `financier.interets` (indication : « 4,0 % / an sur l'encours mensuel (moteur unique) ») ;
Frais dossier → dossier + commission + garantie + bancaires ; COÛT TOTAL = CA HT − marge nette (prix de revient + structure) ;
MARGE BRUTE (libellé conservé) → `margeNette`. Détail des travaux (métré Massing, réhabilitation, lots du modèle) : inchangé,
le moteur le reçoit en « montant ». Foncier max → `chargeFonciereMaximale` ; TRI → TRI des flux de fonds propres, FP = 30 % du
coût total **du moteur unique**.

## 4. Tableau des écarts ancien / unique (valeurs d'essai, non représentatives)
Reproduire : `BILAN_BASCULE_TABLEAU=1` sur `bilanBascule.test.ts`. Cas A/B/C : `__fixtures__/casEssai.ts` (cas de bilanReference) ;
foncier = charge foncière à rebours arrondie (862 333 / 965 778 / 1 462 222 €).

| Cas | Indicateur | Ancien | Unique | Écart | Cause |
|---|---|---:|---:|---:|---|
| P-A (page, défauts) | Frais financiers | 95 884 | 47 703 | −48 180 | **règle** q. 1 : taux × (foncier AEM + ½ travaux) sans durée → intérêts sur l'encours |
| P-A | Coût total / Marge | 4 127 959 / 521 441 | 4 079 779 / 569 621 | ∓48 180 | suit les intérêts |
| P-A | Marge % | 11,22 | 12,25 | +1,03 pt | idem |
| P-A | Foncier max | 580 176 | 622 852 | +42 676 | même recherche, intérêts sur l'encours |
| P-A | TRI (FP 30 %) | 15,09 | 28,66 | +13,57 pts | **règle** : formule annualisée → TRI des flux mensuels |
| P-B (page, défauts) | Frais fin. / Marge | 105 439 / 560 054 | 52 156 / 613 336 | ∓53 283 | règle q. 1 |
| P-B | Foncier max / TRI | 642 906 / 14,72 | 690 114 / 28,11 | +47 208 / +13,39 | règle |
| P-C (taux égaux, LLS) | Frais fin. / Marge | 141 876 / 3 252 924 | 40 794 / 3 354 007 | ∓101 082 | règle q. 1 |
| P-C | CA | 12 300 000 | 12 300 000 | 0 | la page n'a pas de LLS : prix libre sur toute la SHAB (à rebours : 10 824 000) |
| SYNTH-1 (A + parking 60 000) | Coût total | 4 127 959 | 4 140 681 | **+12 721** | **défaut de l'ancien** : parking affiché dans « Total travaux » mais hors « Coût total » (+60 000 + intérêts) − règle q. 1 (−47 279) |
| SYNTH-1 | Foncier max | 526 509 | 568 379 | +41 870 | l'ancien déduisait déjà le parking du foncier max |
| SYNTH-2 (travaux 36 m, commerc. 48 m) | Frais fin. | 95 884 | 125 670 | **+29 787** | règle q. 1 : l'ancien ignore la durée ; l'encours la compte |
| SYNTH-2 | Foncier max / TRI | 580 176 / 9,18 | 572 188 / 13,75 | −7 988 / +4,57 | idem |
| ASCAIN (défauts page, SDP 350, 5 500 €/m², 500 100 €, 2 145 €/m²) | Frais fin. | 46 321 | 36 337 | −9 984 | règle q. 1 |
| ASCAIN | Marge / Marge % | −51 944 / −3,17 | −41 960 / −2,56 | +9 984 | idem ; **CA 1 636 250 dans les deux** : la page lit 5 500 comme HT, alors que le chat (BILAN-2) le traite en TTC (CA HT 1 363 542) |
| ASCAIN | Foncier max / TRI | 190 200 / −4,24 | 201 942 / −2,11 | +11 742 | règle |
| Rapport/Excel A | Charge foncière | 862 333,33 | 744 903,74 | −117 429,59 | q. 3 postes de la page (−205 962,96) puis q. 1 encours (+88 533,37) |
| Rapport/Excel B | Charge foncière | 965 777,78 | 841 057,35 | −124 720,43 | q. 3 (−222 851,85) puis q. 1 (+98 131,42) |
| Rapport/Excel C | Charge foncière | 1 462 222,22 | 1 212 933,57 | −249 288,65 | q. 3 (−482 407,41) puis q. 1 (+233 118,76) |
| Bilan saisi SYNTH-4 | Intérêts | 160 000 | 129 197,17 | −30 802,83 | règle : crédit tiré en totalité dès le début → encours réellement tiré |

À règle égale (étape « règle reproduite »), l'écart est nul partout (≤ 0,01 €) : **aucun défaut du moteur unique trouvé**.
Cas marchand : les pages Bilan / Bilan promoteur ne le couvrent pas (le marchand a son propre moteur unique `_shared/finance/marchand`, déjà branché) — non traité.
Aucun bilan réel de production n'a été lu (pas d'accès base dans cette mission) : seuls Ascain (message réel) et les cas d'essai.

## 5. Tests exacts (VM Linux, Node 22, `node --import ./scripts/crochets-tests.mjs --test …`)
Nouveaux : `src/spaces/promoteur/bilan-promoteur/bilanBascule.test.ts` **15/15**.
Existants, non modifiés : `syntheseBilan.caracterisation` 5/5, `chiffrageBilan` 5/5, `metreStudio` 7/7,
`rapport/chiffrageBilanChat` 3/3, `rapport/rapportExport` 10/10, `_shared/finance/bilan/ombre` 14/14, `moteur` 30/30,
`bilanReference.caracterisation` 25/25, `services/massing/massingEconomics.caracterisation` 6/6.
tsc ciblé (tsconfig.app.json) : `bilanMoteurUnique.ts`, `interrupteurBilanUnique.ts`, `EncadreEcartMoteurUnique.tsx`,
`bilanExcelMoteurUnique.ts`, `bilanExcel.ts` : **0 erreur** ; avec `BilanPromoteurPage.tsx` et `pages/Bilan.tsx` : 4 erreurs, toutes
d'environnement (types `@supabase/supabase-js`, `@turf/turf`, `jspdf` non chargés dans la copie Linux), aucune dans le code modifié.
Note VM : `node_modules` du dépôt monté trop lent ; copie locale de `exceljs` (bundle dist), `jszip`, `docx`, `jspdf`, `fflate`.

## 6. Limites
- L'onglet « Bilan » de l'Excel du rapport garde ses **formules** (ancienne règle) même en `unique` : l'échéancier mensuel ne
  s'écrit pas en formules simples ; le moteur unique y est posé en **valeurs** dans deux onglets ajoutés.
- En `unique`, le TRI prend FP = 30 % du coût total du moteur unique, mais les coûts affichés sont calculés **sans** apport
  (la page n'a pas de champ fonds propres) — même convention que le mode ombre.
- La page Bilan promoteur n'a ni LLS ni notion TTC/HT : le moteur unique reçoit ce que la page saisit (prix lu HT).
- Atelier conception (`conceptionLogique.ts` / `BilanVivant`) et `calculerChargeFonciere` (mission, serveur) restent sur l'ancien
  calcul à rebours : hors périmètre.
- En `unique`, les montants enregistrés (`patchBilan`, résumé Studio, synthèse) deviennent ceux du moteur unique.
- Aucun rendu navigateur effectué (pas d'essai visuel de l'encadré).

## 7. Décisions pour Albé
1. Accepter les écarts de règle (D-5 q. 1 encours, q. 3 postes de la page) — même question que D-B de l'audit.
2. Ordre conseillé : poser `VITE_BILAN_MOTEUR_UNIQUE=parallele` sur un environnement d'essai, regarder l'encadré sur 2-3 études, puis `unique`.
3. Excel du rapport : garder des formules à l'ancienne règle + onglets du moteur unique en valeurs, ou passer l'onglet « Bilan » en valeurs ?
4. TRI : garder la convention FP = 30 % du coût, ou ajouter un champ « fonds propres » à la page (lot B-4 trésorerie) ?
5. Prix de vente de la page : HT ou TTC (alignement sur le chat BILAN-2) ?
6. Basculer aussi l'Atelier conception et la mission (autre conversation) ?

## 8. Commandes PowerShell
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -3 bilan-bascule-1
git diff --stat mpp-integration-18 bilan-bascule-1
# Essai local (sans toucher main) dans un dossier à part :
git worktree add ..\_wt-bilan-bascule-1 bilan-bascule-1
cd ..\_wt-bilan-bascule-1
npm install
node --import ./scripts/crochets-tests.mjs --test src/spaces/promoteur/bilan-promoteur/bilanBascule.test.ts
$env:BILAN_BASCULE_TABLEAU="1"; node --import ./scripts/crochets-tests.mjs --test src/spaces/promoteur/bilan-promoteur/bilanBascule.test.ts
$env:VITE_BILAN_MOTEUR_UNIQUE="parallele"; npm run dev
```

## Récapitulatif pour Codex
```
MISSION BILAN-BASCULE-1 (09/12/2026) — dépôt mimmoza-front-v2, branche bilan-bascule-1 (depuis mpp-integration-18 4c572b59), non poussée, non déployée.
OBJET : brancher les pages « Bilan » (src/spaces/promoteur/pages/Bilan.tsx), « Bilan promoteur »
(src/spaces/promoteur/bilan-promoteur/BilanPromoteurPage.tsx) et le rapport Excel (src/spaces/copilot/agent/rapport/bilanExcel.ts)
sur le moteur de bilan unique supabase/functions/_shared/finance/bilan (NON modifié), derrière VITE_BILAN_MOTEUR_UNIQUE :
non posé = identique à avant ; parallele = anciens chiffres + encadré d'écart poste par poste (+ onglet Excel « Moteur unique — écarts ») ;
unique = affichage du moteur unique (mêmes champs/libellés ; Excel : + onglet « Bilan moteur unique » en valeurs).
FICHIERS NOUVEAUX : bilan-promoteur/interrupteurBilanUnique.ts, bilan-promoteur/bilanMoteurUnique.ts (adaptateur pur, réutilise
entreesDepuisPage/ombreBilanSaisi/chargeFonciereMaximale), bilan-promoteur/EncadreEcartMoteurUnique.tsx,
rapport/bilanExcelMoteurUnique.ts, bilan-promoteur/bilanBascule.test.ts (15 tests).
FICHIERS MODIFIÉS : BilanPromoteurPage.tsx (computed → computedAncien + computed selon le mode ; foncier max, TRI, stress test ; encadré),
pages/Bilan.tsx (intérêts), bilanExcel.ts (paramètre modeUnique par défaut = interrupteur, onglets ajoutés en fin).
ÉCARTS (règles, pas de bogue du moteur unique) : intérêts sur l'encours (cas A marge 521 441 → 569 621 €), parking compté dans le coût
total (défaut corrigé), TRI sur flux (15,09 → 28,66 %), charge foncière à rebours A 862 333 → 744 904 € (postes de la page + encours),
intérêts bilan saisi 160 000 → 129 197 €.
TESTS : nouveaux 15/15 ; existants inchangés verts (syntheseBilan 5, chiffrageBilan 5, metreStudio 7, chiffrageBilanChat 3, rapportExport 10,
ombre 14, moteur 30, bilanReference 25, massingEconomics 6) ; tsc ciblé 0 erreur dans le code modifié.
LIMITES : onglet « Bilan » Excel reste en formules ancienne règle ; FP 30 % pour le TRI ; page sans LLS ni TTC ; Atelier conception et mission
non basculés. DÉCISIONS ALBÉ : accepter règles D-5 q.1/q.3, essai en parallele puis unique, Excel formules ou valeurs, champ fonds propres, HT/TTC.
Journal : docs/mon-petit-promoteur/BILAN-BASCULE-1-journal.md
```
