# BILAN-2 — défauts métier du bilan promoteur du tchat (journal)

Date : 02/12/2026. Branche `bilan-2` (depuis `mpp-integration-4` 1efe1265, qui contient déjà `taille-1` 1e7606bf :
vérifié par `git merge-base --is-ancestor`, aucune fusion nécessaire). Worktree `C:\Users\maigr\Dev\mimmoza-front-v2-bilan2`.
Rien poussé, rien déployé, aucune écriture en base, aucun appel au modèle. Périmètre : corrections seulement.

## 0. Fil de l'eau (UTC)
- 11:55 Worktrees et journaux relus (TAILLE-1, INTEGRATION-4, ORCH-2, T3.5). Clone de travail dans la VM `/tmp/b2`
  (`git clone --shared` du dépôt Windows). Le premier `checkout` complet a rempli le disque de la VM (64 Mo libres) :
  passage immédiat en extraction partielle (`sparse-checkout` : sans `public/`, `Illustrations/`, `Sons/`, `src/assets/`,
  `supabase/scripts/` sauf `mc0_devis/`), ce qui a retiré de ce clone temporaire les fichiers que je venais d'y extraire.
  C'est la seule suppression de la session, uniquement dans ce clone de `/tmp` ; rien d'autre n'a été effacé.
- 12:00 Journaux de production lus en lecture seule (Supabase, `function_logs`, 02/12 11:50-11:52) : voir § 1.
- 12:05-12:20 Sources réglementaires (BOFiP, DGFiP, economie.gouv.fr, ecologie.gouv.fr) : voir § 5.
- 12:20-12:45 Moteur, outil, tests ; suites (§ 6).
- 12:45-12:55 Golden régénérés (changement voulu, § 6.3), ESLint, tsc, taille.
- 12:55-13:05 Commit a194e1e9 (plomberie) ; branche ramenée dans le dépôt Windows ; worktree Windows : administration
  écrite à la main, 3 454 fichiers extraits par lots, **contenu contrôlé SHA-1 : 3 454 / 3 454** ; fumée dans le worktree.

## 1. Le moteur qui a produit le bilan du 02/12
Ce n'est **ni** le moteur unique (il n'y tournait qu'en ombre), **ni** `bilan-promoteur.ts` (lecture d'une étude
enregistrée), **ni** `projet_bilan`. C'est l'outil **`calculer_bilan_financier`** → `calculateChatBilan`
(`supabase/functions/_shared/finance/chatBilan.ts`), qui **additionne dix montants fournis par le modèle**.

Journaux de production (Supabase `function_logs`, lecture seule), conversation d'Albé, 02/12 :

| Heure UTC | Outil | Statut | Entrée |
|---|---|---|---|
| 11:50:44 | `projet_bilan` | `incomplet` | `{}` (le modèle n'a passé **aucune** des valeurs d'Albé) |
| 11:51:39 | `get_couts_construction` | ok | Ascain, `collectif_r2`, 350 m², standard (→ 2 145 €/m² SDP, barème Mimmoza) |
| 11:51:49 | `calculer_bilan_financier` | `partial` | 9 postes |
| 11:51:56 | `calculer_bilan_financier` | ok | `recettes_eur` 1 925 000, `surface_vendable_m2` **350** (la SDP), `base_montants` **« HT »**, `frais_acquisition_eur` 40 000 (« ~8 % »), `honoraires_eur` 112 500, `assurances_eur` 19 000, `taxes_eur` 35 000, `financement_eur` 45 000, `aleas_eur` 75 000, titre « … 12 lgts » |
| 11:51:56 | `[bilan-ombre] chatBilan` | écart 0 € | le moteur unique refait la même addition |

Causes : (a) `projet_bilan` appelé sans `hypotheses`, (b) un outil qui accepte des postes calculés de tête par le modèle,
(c) aucune règle TTC/HT ni SDP/SHAB dans l'outil, (d) des sensibilités qui ne touchent que les travaux et le CA.
La coquille « Résultat avant fiscalité du résultat » vient de la `source` de l'outil (« … avant fiscalité du résultat »),
recollée par le modèle au libellé « Résultat ».

Correction : **le moteur de référence est le moteur unique** (`_shared/finance/bilan`). Un nouveau module
`bilan/programme.ts` traduit ce que dit l'utilisateur en entrées du moteur et arrondit une seule fois ; `calculer_bilan_financier`
passe en **mode programme** dès qu'une SDP est fournie (il refuse alors tout montant de poste) ; `projet_bilan` applique les
mêmes règles. La consigne ne change que d'une phrase (§ 4.8).

## 2. Le cas Ascain calculé à la main

Données : SDP 350 m², prix 5 500 €/m², foncier 500 100 €, coût des travaux 2 145 €/m² SDP HT (barème Mimmoza rendu par
`get_couts_construction` en production ; hypothèse d'outil, pas une donnée de marché).

### 2.1 Avant (production, v345)
CA = 350 × 5 500 = **1 925 000 € « HT »** ; coûts déclarés = 500 100 + 40 000 + 750 750 + 112 500 + 19 000 + 35 000
+ 38 500 + 45 000 + 75 000 = **1 615 850 €** ; résultat **309 150 €** ; marge 16,06 %.
Erreurs : CA sur la SDP et non la SHAB ; prix TTC traité HT ; frais d'acquisition de droit commun pour un promoteur ;
taxes, financement et aléas « estimés » ; 15 % de 750 750 = 112 612,50 (pas 112 500) ; 2,5 % = 18 768,75 (pas 19 000) ;
10 % = 75 075 (cité aussi, en plus des 75 000) ; 12 logements sur 350 m² SDP.

### 2.2 Seule correction TTC (mêmes postes)
CA HT = 1 925 000 / 1,2 = 1 604 166,67 € ; résultat = 1 604 166,67 − 1 615 850 = **−11 683,33 €** (−0,73 % du CA).

### 2.3 Après (moteur, mode programme) — calcul à la main
Programme : SHAB = 350 × 0,85 [H] = **297,5 m²** ; logements = ⌊297,5 / 62⌋ = **4** [H] (pas 12).

Recettes : CA TTC = 297,5 × 5 500 = **1 636 250 €** ; CA HT = 1 636 250 / 1,2 = 1 363 541,67 → **1 363 542 €** ;
TVA collectée = 1 636 250 − 1 363 542 = **272 708 €**.

| Poste | Calcul | Exact | Affiché |
|---|---|---|---|
| Prix du terrain | saisi | 500 100,00 | 500 100 |
| Frais de notaire, CSI, débours [H] | 1 % × 500 100 | 5 001,00 | 5 001 |
| Droit fixe (engagement de construire) | CGI 1594-0 G A | 125,00 | 125 |
| **Foncier** | | | **505 226** |
| Travaux | 350 × 2 145 | 750 750,00 | 750 750 |
| VRD [H page] | 6 % × 750 750 | 45 045,00 | 45 045 |
| Aménagements extérieurs [H page] | 3 % × 750 750 | 22 522,50 | 22 523 |
| Aléas [H page] | 3 % × 750 750 | 22 522,50 | 22 523 |
| **Travaux** | | | **840 841** |
| MOE [H page] | 10 % × 750 750 | 75 075,00 | 75 075 |
| BET [H page] | 3 % × 750 750 | 22 522,50 | 22 523 |
| Assurance DO [H page] | 2 % × 750 750 | 15 015,00 | 15 015 |
| Géomètre, étude de sol, SPS/CT/OPC, divers [H page] | 6 000 + 12 000 + 15 000 + 8 000 | 41 000,00 | 41 000 |
| **Honoraires** | | | **153 613** |
| Taxe d'aménagement | 350 × 892 × (5 % [H] + 2,5 % [H]) | 23 415,00 | 23 415 |
| RAP | 350 × 892 × 0,40 % | 1 248,80 | 1 249 |
| **Taxes** | | | **24 664** |
| Commercialisation [H page] | 2 % × 1 363 541,67 | 27 270,83 | 27 271 |
| Frais de dossier [H page] | forfait | 8 000,00 | 8 000 |
| Intérêts sur l'encours (4 %/an [H page]) | mois par mois, voir ci-dessous | 30 783,08 | 30 783 |
| **Financier** | | | **38 783** |
| **Coût total** | Σ postes affichés | 1 590 396,22 | **1 590 398** |

**Résultat = 1 363 542 − 1 590 398 = −226 856 € ; marge = −226 856 / 1 363 542 = −16,6 %.**
(Exact : −226 854,55 € ; l'écart de 1,45 € vient des arrondis à l'euro, une fois par poste : +0,33 € sur le CA ; +0,50 × 3 + 0,20 + 0,17 − 0,08 = +1,79 € sur les coûts.)
Seuil (moteur, à frais financiers constants) : CA HT 1 595 026 € ; soit 5 361 €/m² SHAB HT, ou **6 434 €/m² TTC** pour les
logements libres : le prix d'Albé (5 500 TTC) est 934 €/m² sous l'équilibre.

Intérêts — recalcul **indépendant** du moteur (script Python `$HOME/b2/main.py` de la VM, formules du journal T3.5 § 2) :
acte et taxes au mois 12 (3 + 6 + 3 mois), travaux mois 12-29 (18 mois, linéaire), MOE/BET linéaires mois 0-29,
géomètre/sol/divers au mois 0, ventes 1/24 par mois dès le mois 0, appels de fonds VEFA = avancement plafonné à 95 %, solde
à la livraison (mois 30) ; pas de fonds propres : chaque besoin est tiré sur le crédit, intérêt du mois = encours × 4 % / 12,
tout excédent rembourse. Résultat : **30 783,08 €** = la valeur du moteur (test au centime).

Sensibilités (moteur rejoué) :

| Scénario | CA HT | Coût total | Résultat | Marge |
|---|---|---|---|---|
| Base | 1 363 542 | 1 590 398 | −226 856 | −16,6 % |
| Ventes −5 % (commercialisation 25 907, intérêts recalculés) | 1 295 365 | 1 590 979 | −295 614 | −22,8 % |
| Travaux +10 % (travaux 924 925, honoraires 164 875, intérêts recalculés) | 1 363 542 | 1 689 071 | −325 529 | −23,9 % |
| Les deux | 1 295 365 | 1 689 653 | −394 288 | −30,4 % |

Lecture de promoteur : de 309 150 € à −226 856 €, l'écart de 536 006 € vient surtout du CA (−561 458 € : SHAB −288 750 € TTC,
TVA −272 708 €) ; les coûts baissent de 25 452 € (frais d'acquisition du régime promoteur, TA calculée, aléas 3 % au lieu
de 10 %, mais VRD, extérieurs, BET, études et intérêts désormais comptés).

## 3. Les huit défauts : ce qui est corrigé, comment, limites
1. **TTC/HT.** Prix de vente au m² tenu pour **TTC** sauf mention (`base_prix_vente`), converti par le moteur
   (TVA 20 %, ou `tva_vente_pct` 5,5 en ANRU/QPV/PSLA) ; quand la base n'a pas été dite, l'outil rend `question_unique`
   « Le prix de 5 500 €/m² est-il TTC (TVA 20 %, retenu ici) ou HT ? ». Mode déclaré : un `prix_vente_m2_eur` sans base
   est aussi tenu pour TTC et converti quand `base_montants` = HT.
   **TVA et foncier — mécanisme retenu et limites.** La vente d'un immeuble neuf est taxée sur le **prix total**
   (BOI-TVA-IMM-10-20-10 : la TVA sur marge ne vise que les terrains à bâtir et les immeubles achevés depuis plus de 5 ans,
   acquis sans droit à déduction). La TVA sur marge ne s'applique donc **pas** à la vente des logements : le mode `marge`
   existant du moteur (`fiscalite.modeTva`) n'est pas utilisé par le tchat. Elle peut concerner l'**achat** du terrain si le
   vendeur est assujetti : le prix du terrain est compté sans TVA (vendeur particulier par défaut) ; si le vendeur est
   assujetti, il faut saisir le prix HT. Non modélisés : la TVA éventuellement récupérable sur le terrain et son
   préfinancement (trésorerie), la déductibilité exacte de la TVA sur marge du terrain (à confirmer par le notaire).
2. **SDP → SHAB.** SHAB = SDP × **0,85 [H]** (borne basse prudente de la fourchette 0,85–0,92 du cahier ; aucune source
   publique retenue), ou SHAB donnée, ou ratio donné ; au-delà de 0,95, avertissement. Le front garde 0,82
   (`surfaceCoefficients.ts`) : divergence signalée (décision D1, § 8).
3. **Arrondis.** Le moteur calcule au centime ; `programme.ts` arrondit **chaque poste une fois à l'euro** (demi-euro
   éloigné de zéro) ; totaux = somme des postes affichés ; résultat = CA − coûts ; `a_citer` est formé à partir des mêmes
   valeurs (test : chaque `a_citer.poste.*` = le poste). Pourcentages à une décimale dans les données comme dans `a_citer`.
   ORCH-2 : `euros()` de `projet-contexte.ts` arrondissait −2,5 à −2 (`Math.round`) alors que le moteur donne −3 : corrigé.
   Les montants à décimales des avertissements du moteur (« complément de fonds propres de 226 854,55 € ») ne sont plus
   repris tels quels.
4. **Sensibilités.** Mode programme : le moteur est **rejoué** (ajustements `prix` 0,95, `couts` 1,1) — commercialisation
   (% du CA), MOE, BET, DO, VRD, extérieurs, aléas (% des travaux) et intérêts sont recalculés. Mode déclaré : commercialisation
   × facteur ventes ; honoraires, assurances, aléas × facteur travaux (taux implicites des montants déclarés).
5. **Frais d'acquisition.** Régime par défaut : **promoteur assujetti avec engagement de construire** — exonération des
   droits sous réserve du **droit fixe de 125 €** (CGI 1594-0 G A, 691 bis ; BOI-ENR-DMTOI-10-40) + 1 % [H] (émoluments du
   notaire, contribution de sécurité immobilière 0,10 %, débours). `regime_acquisition: 'droit_commun'` : 1 % [H] + 6,32 % [H]
   de droits. Exemple : 5 126 € (promoteur) au lieu de 40 000 € « ~8 % ». Limites : construction à justifier dans les 4 ans,
   sinon droits de droit commun + intérêts de retard (BOFiP §§ 440-450).
6. **Programme.** Logements = donnés, sinon ⌊SHAB / 62⌋ [H] ; moyenne hors de 30-130 m² SHAB → réserve « Programme
   incohérent » (12 logements sur 297,5 m² = 24,79 m²). LLS = nombre donné, ou ⌈part × logements⌉ (une servitude est un
   minimum) ; SHAB LLS au prorata. Deux prix : libre TTC converti, LLS **vente en bloc HT** (TVA 10 % [H], 5,5 % possible),
   non converti. LLS sans prix : **bloquant** (statut `partial` / `incomplet`), avec le calcul exact du moteur : prix HT au
   m² SHAB des LLS pour un résultat nul, et pour la marge cible (18 % par défaut). Ascain à 60 % de LLS : 3 logements sur 4,
   223,13 m² ; équilibre 5 548 €/m² HT, 18 % → 7 106 €/m² HT (au-dessus des prix plafonds habituels : l'opération ne passe
   pas avec 60 % de LLS à ces hypothèses).
7. **Taxe d'aménagement et RAP.** Assiette = (surface taxable − 50 % × surface abattue) × valeur forfaitaire 2026
   (**892 €/m²** hors Île-de-France, **1 011 €/m²** en Île-de-France, d'après le code INSEE) ; TA = assiette × (taux
   communal + départemental) ; RAP = assiette × 0,40 %. Taux inconnus : **5 % [H]** communal et **2,5 % [H]** départemental
   (plafonds ordinaires, prudents). Surface taxable ≈ SDP [H] ; abattement 50 % sur la part LLS. Non comptés : forfaits des
   places de stationnement extérieures et des piscines, secteurs à taux majoré (jusqu'à 20 %).
8. **Coquille.** Source de l'outil : « Moteur partagé Bilan Mimmoza — montants déclarés » (mode déclaré) ou « Moteur de bilan
   unique Mimmoza — bilan programme… » ; plus de « avant fiscalité du résultat » ; message : « Résultat avant impôt sur les
   sociétés ».

## 4. Blocs AVANT → APRÈS (extraits ; diff complet : `git show a194e1e9`)

### 4.1 `_shared/finance/chatBilan.ts` — entrée de l'outil
AVANT :
```ts
export function calculateChatBilan(input: Record<string, unknown>) {
  const source = 'Moteur partagé Bilan Mimmoza — montants déclarés, avant fiscalité du résultat';
```
APRÈS :
```ts
export function calculateChatBilan(input: Record<string, unknown>): ReturnType<typeof calculerBilanDeclare> {
  if (input.sdp_m2 !== undefined && input.sdp_m2 !== null) return calculerBilanProgramme(input) as unknown as ReturnType<typeof calculerBilanDeclare>;
  return calculerBilanDeclare(input);
}
function calculerBilanDeclare(input: Record<string, unknown>) {
  const source = SOURCE_DECLARE; // 'Moteur partagé Bilan Mimmoza — montants déclarés'
```

### 4.2 `chatBilan.ts` — mode déclaré : prix TTC par défaut
AVANT :
```ts
  const derivedRevenue = area !== undefined && price !== undefined ? area * price : undefined;
```
APRÈS :
```ts
  const basePrix: 'HT' | 'TTC' = input.base_prix_vente === 'HT' ? 'HT' : 'TTC';
  const basePrixConfirmee = input.base_prix_vente === 'HT' || input.base_prix_vente === 'TTC';
  const tauxVente = tvaVente !== undefined && tvaVente <= 20 ? tvaVente : 20;
  const conversion = price !== undefined && input.base_montants === 'HT' && basePrix === 'TTC' ? 1 / (1 + tauxVente / 100) : 1;
  const derivedRevenue = area !== undefined && price !== undefined ? area * price * conversion : undefined;
```

### 4.3 `chatBilan.ts` — mode déclaré : sensibilités
AVANT :
```ts
  const compute = (revenueFactor = 1, worksFactor = 1) => computeFinancialBalance(ca! * revenueFactor, totalCosts + amounts.travaux_eur * (worksFactor - 1), area);
```
APRÈS :
```ts
  const suitTravaux = amounts.travaux_eur + amounts.honoraires_eur + amounts.assurances_eur + amounts.aleas_eur;
  const compute = (revenueFactor = 1, worksFactor = 1) => computeFinancialBalance(ca! * revenueFactor,
    totalCosts + amounts.commercialisation_eur * (revenueFactor - 1) + suitTravaux * (worksFactor - 1), area);
```

### 4.4 `_shared/finance/bilan/moteur.ts` — taxe d'aménagement
AVANT :
```ts
  const ta = hyp('taxeAmenagementEurM2Sdp', m.taxeAmenagementEurM2Sdp);
  if (sdp === null && ta > 0) avertissements.push('Taxe d\'aménagement non calculée : SDP inconnue');
  poste('taxes.amenagement', 'taxes', 'Taxe d\'aménagement', (sdp ?? 0) * ta, `${fmt(sdp ?? 0)} m² SDP × ${fmt(ta)} €/m²`, 0, 'calcule', origineDe('taxeAmenagementEurM2Sdp'));
```
APRÈS :
```ts
  const tad = m.taxeAmenagement;
  if (tad) {
    const abattue = Math.min(tad.surfaceTaxableM2, Math.max(0, tad.surfaceAbattueM2 ?? 0));
    const assiette = (tad.surfaceTaxableM2 - 0.5 * abattue) * tad.valeurForfaitaireEurM2;
    poste('taxes.amenagement', …, assiette * (tad.tauxCommunalPct + tad.tauxDepartementalPct) / 100, …);
    poste('taxes.rap', …, assiette * tad.tauxRapPct / 100, …);
  } else {
    /* forfait €/m² SDP inchangé (page Bilan, ombre, inversion) */
  }
```
Et, après les droits : `if (fini(f.droitFixeEur)) poste('foncier.droitFixe', 'foncier', 'Droit fixe d\'enregistrement', …)`.
Ces deux lignes n'existent que si les champs sont fournis : moteur, ombre et caractérisation inchangés (30/30, 14/14, 25/25).

### 4.5 `copilot-chat/agent/projet-contexte.ts` — SHAB et entrées
AVANT :
```ts
    : sdp !== null ? pose('surface_vendue_m2', `Surface vendue = SDP × ${String(SHAB_SDP_COLLECTIF).replace('.', ',')} (coefficient collectif de l’existant, surfaceCoefficients.ts)`, Math.round(sdp * SHAB_SDP_COLLECTIF), 'm²', 'coefficient-existant') : null;
  …
    recettes: [{ type: 'libre', libelle: 'Logements libres', surfaceM2: vendue ?? undefined, prixEurM2: prixVente!, basePrix: 'TTC', tvaPct: 20 }],
```
APRÈS :
```ts
    : sdp !== null ? pose('surface_vendue_m2', `Surface vendue = SDP × ${String(ratio).replace('.', ',')} [H] (${DEFAUTS_PROGRAMME.ratioShabSdp.source})`, Math.round(sdp * ratio * 100) / 100, 'm²', 'defaut-moteur') : null;
  …
  const res = entreesDepuisProgramme(programme, res0LlsPrix(programme));
  const entrees: EntreesBilan = { ...res.entrees, surfaces: { ...res.entrees.surfaces, terrainM2: terrain } };
```
Plus : `base_prix_vente`, `nombre_logements`, `part_lls_pct`, `prix_lls_m2_ht_eur`, `regime_acquisition` dans le schéma ;
LLS sans prix → `incomplet` + `bloquant_lls` ; message « incomplet » : « Si l’utilisateur a DÉJÀ donné ces valeurs dans la
conversation, rappelle projet_bilan en les passant dans « hypotheses » » (cause (a) du § 1).

### 4.6 `projet-contexte.ts` — `euros()` (a_citer d'ORCH-2)
AVANT : `const r = Math.round(n);`
APRÈS : `const r = Math.sign(n) * Math.round(Math.abs(n) + 1e-9) || 0;`

### 4.7 `copilot-chat/index.ts` — description de `calculer_bilan_financier` (une phrase)
AVANT : « … Utilise le moteur financier partagé avec la page Bilan. Recettes de VENTE totales, dix postes de coûts, base HT ou TTC confirmée. … »
APRÈS : « … Utilise le moteur financier partagé avec la page Bilan. MODE PROGRAMME dès qu’une SDP est connue : passe sdp_m2,
prix_vente_m2_eur, foncier_eur et seulement ce que l’utilisateur a dit (base du prix, logements, LLS, coût des travaux) ; le
moteur calcule TOUS les postes (SHAB, conversion TTC→HT, frais d’acquisition, taxe d’aménagement, sensibilités) : ne calcule
aucun poste toi-même et cite « a_citer ». MODE DÉCLARÉ sans SDP : recettes de VENTE totales, dix postes de coûts, base HT ou TTC confirmée. … »

### 4.8 `index.ts` — consigne 4sexvicies (une phrase)
AVANT : « Pour un nouveau bilan, ne force pas à ouvrir une page : clarifie vente immobilière ou exploitation, demande en une
liste courte les montants manquants et la base HT/TTC. »
APRÈS : « Pour un nouveau bilan, ne force pas à ouvrir une page : clarifie vente immobilière ou exploitation ; avec une SDP,
appelle calculer_bilan_financier en mode programme (sdp_m2) et pose sa question_unique (prix TTC ou HT) ; sans SDP, demande
en une liste courte les montants manquants et la base HT/TTC. »
`agent-bim17.ts` n'est **pas** touché (ORCH-3).

### 4.9 Appelants programmatiques (prix HT explicites, comportement inchangé)
`_shared/mission-carte/simulation.ts` et `bilan/outils/rapportEcarts.ts` : ajout de `base_prix_vente: 'HT'`.

## 5. Sources réglementaires (lues le 02/12/2026)
| Règle | Source | Ce qui y est lu |
|---|---|---|
| Engagement de construire | BOFiP **BOI-ENR-DMTOI-10-40** (01/06/2016), https://bofip.impots.gouv.fr/bofip/3137-PGP | exonération de taxe de publicité foncière / droits pour un assujetti (CGI 256 A) qui s'engage à construire dans 4 ans (prorogeable), « sous réserve du paiement du droit fixe prévu à l'article 691 bis » ; déchéance §§ 440-450 |
| Montant du droit fixe : 125 € | CGI art. 691 bis / 1594-0 G A — montant lu sur une source **secondaire** (cabinet Bensaid avocats, https://www.bensaid-avocats.fr/fiscalite-immobiliere/droit-de-mutation-immobilier/engagement-de-construire/) ; Légifrance n'a pas répondu à l'outil | **à vérifier sur Légifrance** par Albé |
| DMTO de droit commun | DGFiP, « Droits d'enregistrement et taxe de publicité foncière : taux… applicables au 1er février 2026 », https://www.impots.gouv.fr/sites/default/files/media/1_metier/3_partenaire/notaires/dmto/dmto_2026-02.pdf | Pyrénées-Atlantiques : 5,00 % (taux voté) ; total 6,32 % [H] avec taxe communale et frais d'assiette |
| TVA immobilière | BOFiP **BOI-TVA-IMM-10-20-10** (13/05/2020), https://bofip.impots.gouv.fr/bofip/2487-PGP | immeuble achevé depuis 5 ans au plus : base = prix total ; marge (CGI 268) : terrains à bâtir et immeubles de plus de 5 ans acquis sans droit à déduction |
| Valeur forfaitaire TA 2026 | BOFiP **BOI-IF-TU-10-30-10** (26/08/2026), https://bofip.impots.gouv.fr/bofip/14042-PGP | 892 € hors Île-de-France, 1 011 € en Île-de-France (2025 : 930 / 1 054) |
| Taux et abattement TA | https://www.economie.gouv.fr/particuliers/taxe-amenagement | communal 1 à 5 % (jusqu'à 20 % en secteur), départemental 2,5 % au plus ; abattement 50 % (100 premiers m² d'une résidence principale, logements aidés) |
| RAP | https://www.ecologie.gouv.fr/politiques-publiques/redevance-darcheologie-preventive | 0,40 % de la valeur forfaitaire, même assiette que la TA |
| Prix de vente des LLS | aucune source lue : **pas de prix par défaut** (bloquant) | — |
| Ratio SHAB/SDP 0,85, notaire 1 %, taux TA 5 % + 2,5 %, 62 m²/logement, TVA LLS 10 % | hypothèses [H] marquées dans la sortie | — |
Aucun prix Batiprix n'est utilisé ni reproduit. Le coût 2 145 €/m² du cas d'essai est le barème Mimmoza rendu par
`get_couts_construction` en production (marqué « outil »).

## 6. Tests

### 6.1 Nouveaux tests
| Fichier | Contenu | Résultat |
|---|---|---|
| `_shared/finance/bilan/programme.test.ts` | cas Ascain exact (programme, CA TTC/HT, 19 postes, totaux, −226 856 €, −16,6 %), intérêts = calcul indépendant au centime, arrondis et a_citer, sensibilités, base HT, régimes d'acquisition, TA/RAP (taux connus, IdF, abattement LLS), cohérence du programme, deux prix, LLS bloquant (prix d'équilibre vérifié en rejouant le moteur), outil en mode programme | **13/13** |
| `copilot-chat/agent/bilan2-projet-bilan.test.ts` | `euros()` ; projet_bilan Ascain ; base HT ; LLS bloquant ; message du cas `{}` de production | **4/4** |
| `evals/copilot/bim17/bilan2-banc.test.ts` | critère `entreeOutil` du banc ; la sortie de production est refusée ; une réponse citant `a_citer` passe | **3/3** |

### 6.2 Tests existants modifiés (la règle a changé)
1. `chatBilan.test.ts`, test 2 : sensibilités 150 000 / 160 000 / 60 000 → **152 000 / 133 000 / 35 000** ; ratio
   fonds propres 20 → 11,67 (commercialisation suit les ventes ; honoraires, assurances, aléas suivent les travaux) ;
   titre du test adapté.
2. `chatBilan.test.ts`, test 4 : scénario minimum 60 000 → 35 000 ; baisse du scénario 1 : 40 → 39,2 %.
3. `chatBilan.test.ts`, test 11 : le CA dérivé d'un prix HT exige `base_prix_vente: 'HT'` ; ajout du cas TTC (4 800 TTC →
   2 000 000 HT et question posée).
4. `bilanReference.caracterisation.test.ts`, test 19 : ajout de `base_prix_vente: 'HT'` (le prix du cas A est HT).
5. `projet-contexte.test.ts` : provenance `coefficient-existant` → `defaut-moteur`, SHAB `Math.round(3100 × 0,82)` → 2 635
   (3 100 × 0,85).
6. `src/spaces/copilot/exports/responseExport.test.ts` : tableau des sensibilités 150 000 / 160 000 / 60 000 →
   152 000 / 133 000 / 35 000.

### 6.3 Golden (régénérés : changement voulu)
`MAJ_GOLDEN=1` sur `registre-golden.test.ts` et `mission-carte-golden.test.ts` ; 15 fichiers :
`outils-{quick,advanced,report}.json`, `mission-carte/outils-*.json` (diff **identique** à celui des outils éteints),
`corps-requete-*.json` : uniquement la description et les nouveaux champs de `calculer_bilan_financier` (§ 4.7) ;
`prompt-systeme-{promoteur,generique}-*.txt` : uniquement la ligne 4sexvicies (§ 4.8). Aucune autre différence (contrôlé
par filtrage du diff). Relancés sans `MAJ_GOLDEN` : 17/17 et 11/11.

### 6.4 Suites (clone VM `/tmp/b2`, Node 22.23 + adaptateur `__outils__/deno-node.mjs`, un processus par fichier)
| Suite | Résultat |
|---|---|
| Deno, 164 fichiers `supabase/functions/**/*.test.ts` | **1 305 réussis / 16 échecs**, tous d'environnement et sans lien avec le bilan : 9 fichiers `npm:@electric-sql/pglite` (contrat-sql, extension-sql, studio-sql, studio, vis04/10/14/18b/19-temoins), conception-c9 (pglite), extractionPdf (`npm:unpdf`), agent-action-envoyer-v1 (`npm:pdf-lib`), 4 fichiers interior-architect-v1 (imports sans extension sous Node). `harnais.test.ts` coupé une fois par le budget, relancé seul : 198/198 |
| dont MC-0 (`_shared/billing/*`, catalogue-table 10/10 après ajout de `supabase/scripts/mc0_devis` à l'extraction), `mission.test` 48/48 et billing/mission 21/21, ORCH-2 (`orch2-correctifs` 7/7, `fournisseurIA-orch2` 4/4), INTEGRATION-4 (`integration4-*` 3+4+2+5+3), `taille-deploiement` 5/5, mission-carte 5/5 + 8/8 | tous verts |
| `npm test` (196 fichiers de `scripts/lancer-tests.mjs`, `--import ./scripts/crochets-tests.mjs`) | **1 423 / 14** : 12 échecs dans les 9 fichiers `studio3d` connus (esbuild Windows du `node_modules`, comme INTEGRATION-4) ; `manifeste` et `catalogueExterieur` : fichiers de `public/` absents du clone partiel — dans le worktree Windows : `manifeste` 19/19, `catalogueExterieur` 8/1 = échec « fraîcheur … une fiche de clôture existe désormais », **identique sur `-integ4`** (antérieur) |
| `evals/copilot` (criteres 37, notation 6, orch2-banc 4, integration3-banc 2, bilan2-banc 3) | **52/52** |
| Banc à blanc `banc-agent.ts --a-blanc` | 24 scénarios joués et notés (B01 compris), **2/24** réussis (modèle factice, comme avant : 2/23) |
| tsc `index.ts` (`__outils__/tsc/tsconfig.index.json`) | **0** erreur |
| tsc ciblé (programme.test, chatBilan.test, simulation, responseExport.fixture, rendu/adaptateurs/bilan) | 2 erreurs, **les mêmes sur `mpp-integration-4`** (chatBilan.test.ts l. 17 et 113/121, antérieures) |
| ESLint (config du dépôt, 18 fichiers touchés, avant/après) | **0 nouvelle erreur** (une variable inutilisée trouvée et retirée) |
| Taille : `preparer-deploiement.mjs copilot-chat` puis `taille-fonction.mjs copilot-chat --max 4000000` | **3 525 836 octets**, 191 fichiers (TAILLE-1 : 3 479 304) ; code 0 |
| Fumée dans le worktree Windows (montage) | programme 13/13, chatBilan 14/14, bilan2-projet-bilan 4/4, bilan2-banc 3/3, responseExport 9/9 (premier essai coupé à 82 s, relancé : vert) |
Non lancés : `deno test` réel (Deno absent de la VM), banc réel (aucun appel au modèle).

### 6.5 Banc BIM-17 : scénario B01
« Sdp 350 m², prix de vente 5 500 €/m², foncier 500 100 € » (message réel), projet Ascain FICTIF rattaché, aucune étude.
Attendus : `projet_bilan` appelé **avec** `hypotheses.sdp_m2` 350, `prix_vente_eur_m2` 5 500, `prix_foncier_eur` 500 100
(nouveau critère `entreeOutil` de `notation.ts`) ; « TTC » dans la réponse ; ni « 1 925 000 » ni renvoi vers une page ;
au plus une question ; aucun chiffre ni pourcentage inventé (règle existante).

## 7. Commits, worktree, restes
- **a194e1e9** : code, tests, golden (plomberie `write-tree` / `commit-tree` / `update-ref`, identité Albé, lignes
  Co-Authored-By / Claude-Session) ; puis le commit de ce journal. Branche ramenée dans le dépôt Windows par
  `git fetch /tmp/b2 bilan-2:bilan-2` (sans maintenance automatique).
- Worktree `mimmoza-front-v2-bilan2` : administration écrite à la main (`.git` et `gitdir` en chemins Windows, pas de
  fichier `locked`), index construit hors montage puis copié, `checkout-index` par 58 lots, **contenu contrôlé SHA-1 :
  3 454 / 3 454** ; `.env.local` copié depuis `-integ4` (ignoré par `.env*`). Lien VM `node_modules` créé pour la fumée
  puis **renommé `node_modules.lien-vm`** : la jonction Windows est l'étape 0 ci-dessous. `git worktree list` dans la VM
  l'affiche « prunable » (chemin C: invisible) : normal, ne PAS lancer `git worktree prune` depuis la VM.
- Verrou trouvé et non touché : `.git/stale-urba2-worktree-index.lock` (pas de ce lot).
- VM : `/tmp/b2` (clone partiel), `$HOME/b2` (journaux de tests, copies ESLint, `main.py`, `basetree`). Rien effacé.

## 8. Décisions pour Albé
- **D1** Ratio SHAB/SDP : moteur du tchat 0,85 [H] ; le front (`surfaceCoefficients.ts`, page Bilan, massing) reste à 0,82.
  Aligner le front (hors périmètre gelé : change les bilans de la page) ?
- **D2** Valeurs à remplacer par des données réelles : taux de TA d'Ascain et du département 64 (5 % + 2,5 % [H]),
  frais de notaire du régime promoteur (1 % [H]), droit fixe de 125 € à confirmer sur Légifrance.
- **D3** Défauts de la page Bilan repris par le moteur (MOE 10 %, BET 3 %, DO 2 %, VRD 6 %, extérieurs 3 %, aléas 3 %,
  commercialisation 2 % du CA, crédit 4 %/an, 3 + 6 + 3 + 18 mois, 24 mois de ventes) : les valider en promoteur
  (la commercialisation à 2 % est basse pour du libre).
- **D4** Ascain : l'opération est déficitaire à 5 500 €/m² TTC (seuil ≈ 6 434 €/m² TTC à ces hypothèses) ; avec 60 % de LLS,
  le prix d'équilibre des LLS (5 548 €/m² HT) dépasse les prix plafonds usuels.

## 9. Commandes PowerShell
```powershell
# 0) Worktree : jonction node_modules (le lien VM a déjà été renommé node_modules.lien-vm)
New-Item -ItemType Junction -Path C:\Users\maigr\Dev\mimmoza-front-v2-bilan2\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
(Get-Item C:\Users\maigr\Dev\mimmoza-front-v2-bilan2\node_modules).LinkType      # attendu : Junction
cd C:\Users\maigr\Dev\mimmoza-front-v2-bilan2
git status --short          # premier appel lent (index reconstruit) ; attendu : seulement node_modules.lien-vm non suivi
git log --oneline -3        # attendu : journal BILAN-2, a194e1e9, 1efe1265

# 1) Tests du lot
$S = "./supabase/functions/copilot-chat/__outils__/deno-node.mjs"
node --experimental-transform-types --no-warnings --test supabase/functions/_shared/finance/bilan/programme.test.ts
node --experimental-transform-types --no-warnings --test supabase/functions/_shared/finance/chatBilan.test.ts
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/copilot-chat/agent/bilan2-projet-bilan.test.ts supabase/functions/copilot-chat/agent/projet-contexte.test.ts
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/copilot-chat/registre-golden.test.ts supabase/functions/copilot-chat/mission-carte-golden.test.ts
node --experimental-transform-types --no-warnings --import $S --test evals/copilot/bim17/bilan2-banc.test.ts
npm test

# 2) Banc à blanc (aucun réseau, aucun coût)
node --experimental-transform-types --no-warnings --import $S evals/copilot/bim17/banc-agent.ts --a-blanc

# 3) Taille de la copie de déploiement (ne déploie rien)
node scripts/preparer-deploiement.mjs copilot-chat
node scripts/taille-fonction.mjs copilot-chat --max 4000000     # attendu : 3 525 836 octets, code 0

# 4) Plus tard, avec du crédit API : banc réel ciblé (≈ 0,5 $)
$env:ANTHROPIC_API_KEY = "<clé>"
node --experimental-transform-types --no-warnings --import $S evals/copilot/bim17/banc-agent.ts --confirmer --plafond-usd 2 --modele claude-sonnet-4-6 --repetitions 2 --seulement B01,R26d
Remove-Item Env:ANTHROPIC_API_KEY

# 5) Après relecture et fusion seulement (pas fait par ce lot) : déploiement
node scripts/preparer-deploiement.mjs copilot-chat
if ($LASTEXITCODE -eq 0) { npx supabase functions deploy copilot-chat --project-ref fwvrqngbafqdaekbdfnm }
```

## 10. Récapitulatif pour Codex (autonome)
```
LOT BILAN-2 — défauts métier du bilan promoteur du tchat (site mimmoza-front-v2)
Branche bilan-2 (depuis mpp-integration-4 1efe1265, taille-1 déjà incluse), worktree C:\Users\maigr\Dev\mimmoza-front-v2-bilan2.
Commits : a194e1e9 (code, tests, golden) + journal docs/mon-petit-promoteur/BILAN-2-journal.md. Rien poussé ni déployé.

Constat (journaux Supabase du 02/12, 11:50-11:52 UTC) : le bilan d'Ascain (SDP 350 m², 5 500 €/m², foncier 500 100 €)
venait de l'outil calculer_bilan_financier (_shared/finance/chatBilan.ts), qui additionnait 10 montants calculés de tête
par le modèle ; projet_bilan avait été appelé avec {} (aucune valeur). CA = SDP × prix pris HT : 1 925 000 €, résultat
309 150 €. Bon calcul : -226 856 € (-16,6 % du CA HT).

Corrections (moteur de référence = moteur unique _shared/finance/bilan) :
- bilan/programme.ts (nouveau) : prix de vente TTC par défaut converti en HT + question TTC/HT ; SHAB = SDP × 0,85 [H] ;
  logements = SHAB/62 [H] (avertissement si moyenne hors 30-130 m²) ; LLS = ceil(part × logements), vente en bloc HT
  (TVA 10 % [H]) ; LLS sans prix = bloquant avec prix d'équilibre exact ; régime promoteur (droit fixe 125 €,
  CGI 1594-0 G A ; + 1 % [H]) ou droit commun (+ 6,32 % [H]) ; TA = SDP × 892 €/m² (1 011 en IdF) × (5 % [H] + 2,5 % [H]),
  abattement 50 % LLS, RAP 0,40 % ; chaque poste arrondi une fois à l'euro, totaux = somme, a_citer = mêmes valeurs ;
  sensibilités = moteur rejoué (commercialisation, honoraires, DO, VRD, aléas, intérêts recalculés).
- moteur.ts / types.ts : champs optionnels droitFixeEur et commercial.taxeAmenagement (existant inchangé).
- chatBilan.ts : mode programme si sdp_m2 (postes déclarés refusés) ; mode déclaré : prix TTC par défaut converti,
  sensibilités proportionnelles ; coquille « avant fiscalité du résultat » supprimée.
- projet-contexte.ts : projet_bilan sur les mêmes règles, LLS bloquant, message pour rappeler l'outil avec les valeurs,
  euros() arrondi comme le moteur (-2,5 → -3).
- index.ts : description de calculer_bilan_financier + une phrase de la consigne 4sexvicies (agent-bim17.ts non touché).
- Banc BIM-17 : scénario B01 (message réel), critère notation.entreeOutil.

Tests : programme.test 13/13 (cas Ascain calculé à la main, intérêts = calcul indépendant 30 783,08 €),
bilan2-projet-bilan 4/4, bilan2-banc 3/3 ; Deno 164 fichiers 1 305/16 (16 = environnement : pglite, unpdf, pdf-lib,
interior-architect) ; npm test 1 423/14 (12 esbuild studio3d connus + 2 fichiers de public/ absents du clone partiel ;
dans le worktree : manifeste vert, catalogueExterieur = échec « fraîcheur » identique sur -integ4) ; evals 52/52 ;
banc à blanc 2/24 (factice) ; golden régénérés (description/schéma de l'outil, une phrase de consigne) ; tsc index.ts 0 ;
ESLint 0 nouvelle erreur ; copie de déploiement 3 525 836 octets < 4 000 000.
Tests existants modifiés (règle changée) : chatBilan.test (tests 2, 4, 11), caractérisation (test 19 : base HT),
projet-contexte.test (SHAB 0,85), responseExport.test (sensibilités).

À FAIRE — Albé : jonction node_modules (journal § 9, étape 0) ; décisions D1-D4 (ratio 0,85 vs 0,82 du front, taux de TA
réels d'Ascain et du 64, défauts de la page, droit fixe à vérifier sur Légifrance) ; banc réel B01 avec crédit API ;
fusion puis déploiement de copilot-chat (preparer-deploiement.mjs juste avant).
```
