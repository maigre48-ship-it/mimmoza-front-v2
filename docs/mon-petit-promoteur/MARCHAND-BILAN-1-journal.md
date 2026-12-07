# MARCHAND-BILAN-1 — Bilan marchand de biens sur un moteur unique (journal)

Branche `marchand-bilan-1` (depuis `mpp-integration-13`, ebef6aaf). Rien de poussé, rien de déployé, aucune migration,
aucun appel réel (seulement WebSearch / WebFetch pour les sources). `supabase/functions/copilot-chat/` **non modifié**.

## 1. Audit — tableau des calculs de bilan / rentabilité marchand et investisseur (état ebef6aaf)

| # | Où | Côté | Formule (avant) | Divergence constatée (mêmes entrées → chiffres différents) | Sort |
|---|----|------|-----------------|------------------------------------------------------------|------|
| A1 | `investisseur/pages/deal-center/tabs/FinancialEngineTab.tsx` `computeLocalScenario` (route `/marchand-de-bien` → Deal Center) | site | coût = prix + prix × notaire % (défaut **8 %**) + divers + travaux + frais fin. (prêt × taux × durée + assurance + frais bancaires) ; marge = revente − coût ; marge % **coût** ; TRI = (1 + marge/apport)^(1/années) − 1 ; GO ≥ 15 % | référence de fait | **adaptateur** `scenarioRevente` |
| A2 | `…/tabs/InvestmentPackTab.tsx` `computeLocalScenario` | site | copie littérale de A1 (prix / revente du deal prioritaires) | aucune avec A1, mais 2 copies | **adaptateur** |
| A3 | `investisseur/components/analyse/RentabilitePanel.tsx` (route `/marchand-de-bien/analyse`) — valeur **persistée** `margeBrute`, `coutProjet` et pastille « Marge brute revente » | site | marge = revente − prix − travaux (ni notaire, ni frais financiers) | **oui** : prix 180 000, travaux 35 000, revente 280 000, prêt 150 000 à 4 % + 0,3 %, dossier 1 000, 24 mois → panneau **65 000 €**, Deal Center **36 700 €** (test « Panneau Rentabilité ») | **adaptateur** (même calcul que A1) |
| A4 | `investisseur/engine/strategyEngine.ts` `computeScenarioResults` (VAN / TRI equity annuels, prêt amortissable) | site | revente = (prix revente + **30 % des travaux**) × inflation^N ; coût = prix + frais saisis + travaux | « +30 % des travaux » ajouté à un prix de revente déjà estimé : hypothèse cachée ; modèle investisseur long terme (2 à 20 ans) | **non modifié** → décision D-MB3 |
| A5 | `marchand/pages/Sortie.tsx` (route `/marchand-de-bien/sortie`) | site | marge = revente − coût − portage (1 200 €/mois par défaut) ; TRI = (1 + marge/coût)^(12/durée) − 1 | **bogue** : lisait `computed.coutTotal / marge / dureeMois`, que A3 ne persiste pas (`coutProjet`, `margeBrute`, `inputs.dureeMois`) → coût 0, marge 0, durée 0 | **adaptateur** `referenceSortie` + `scenarioSortie` |
| A6 | `marchand/services/taxEngine.ts` (+ `MarchandRentabilite.tsx`, **non routée**) | site | TVA sur marge = (revente − achat − **travaux − autres**) × **20 %** ; TVA totale = revente × 20 % ; notaire 8 % **et** DMTO 5,8 % cumulables | **fiscalement faux** (§ 2) : exemple BOFiP 80 000 / 50 000 / travaux 10 000 → 4 000 € au lieu de **5 000 €** ; 120 000 TTC → 24 000 au lieu de **20 000** | **adaptateur** (TVA par le moteur) ; page non routée conservée |
| A7 | `marchand/pages/MarchandSortie.tsx` (**non routée**) | site | = A5 | — | conservée telle quelle |
| A8 | `investisseur/engine/rentabilite.engine.ts` (**aucun import**) | site | TRI « linéaire » = marge/coût × 12/durée | nommé TRI, n'en est pas un | conservé (code mort, D-MB5) |
| A9 | `sourcing/qualification/qualification.engine.ts` (QualificationPage) | site | coût = A1 sans frais financiers ; « TRI » linéaire (A8) ; GO si marge ≥ 15 %, ≥ 30 000 €, TRI ≥ 20 % | marge identique à A1 ; TRI linéaire ≠ TRI composé | **adaptateur** pour coût / marge ; TRI linéaire conservé (D-MB4) |
| A10 | `marchand/services/exportPdf.ts` l. 555 | site | notaire par défaut **7,5 %** | 7,5 % ici, 8 % partout ailleurs | non modifié (D-MB1) |
| A11 | `marchand/scoring/sourcingSmartScore.engine.ts` l. 214 | site | marge % sans frais financiers, notaire seulement s'il est saisi | proche de A3 | non modifié (score, pas un bilan) |
| A12 | `investisseur/services/travauxCalculator.service.ts` + `travauxPricing.config.ts` (simulateur du site) | site | lots × prix unitaire (éco / standard / premium) × coef. complexité (1,00 → 1,55) ; aléas 10–25 % ; MOE 7/9/12 % en option ; montants **HT** (« Total HT » à l'écran) | — | **déplacés** dans `_shared/finance/marchand/travaux/` (inchangés), anciens chemins = réexports |
| A13 | `supabase/functions/couts-renovation-v1` (outil `get_couts_renovation` du tchat) | serveur | autre catalogue (forfaits, fourchettes bas/haut), aléas 12 %, MO 8–12 % | **oui** : 60 m², complexité 1, cuisine + SDB + élec + plomberie complètes : simulateur « standard / lourde » **81 112 € HT (1 352 €/m²)** ; fonction serveur « lourde » **94 080 – 141 120 €** (1 568 – 2 352 €/m²) | non modifié (décision D-MB6) |
| A14 | `supabase/functions/couts-construction-v1` | serveur | barème × coef. zone × BT01(dernier)/BT01(calibration), lus dans la table `indices_construction` | aucune valeur BT01 codée en dur dans ce dépôt ; table non lue (pas d'appel réel) | § 3 |
| A15 | `copilot-chat` `calculer_bilan_financier` (`_shared/finance/chatBilan.ts`, mode déclaré « achat-travaux-revente ») | serveur | moteur promoteur : marge **sur CA**, pas de TVA sur marge, pas de TRI, frais d'acquisition saisis | convention promoteur appliquée à une opération marchand | branchement d'un outil dédié décrit § 7 |
| A16 | `copilot-chat/index.ts` l. 10208 « Budget total **TTC** » (`travaux_budget`) | serveur | libellé | le simulateur produit du **HT** | signalé (copilot-chat interdit ici) |
| A17 | `investisseur/engine/conventionsFinancieres.ts` `triAnnualisePct` | site | (F/A)^(1/n) − 1 | — | reproduit exactement par le moteur (mode « forfait ») |

Conventions de marge : marchand = marge / **coût de revient** ; promoteur = marge / **CA HT**. Le moteur donne les deux
(`margePctCout`, `margePctCa`), jamais confondues (`conventionsFinancieres.ts` reste valable).

## 2. Règles fiscales et sources (consultées le 07/12/2026 par WebFetch ; copies servies datées du 27/10/2026)

| Règle | Valeur retenue | Source officielle |
|-------|----------------|-------------------|
| Achat par un assujetti TVA avec **engagement de revendre** (CGI art. 1115) : exonération des droits de mutation, mais **taxe de publicité foncière 0,715 %** (art. 1020) | 0,715 % du prix | BOI-ENR-DMTOI-10-50, version du 29/04/2014 « à aujourd'hui » — https://bofip.impots.gouv.fr/bofip/3290-PGP.html/identifiant=BOI-ENR-DMTOI-10-50-20140429 |
| Délai de revente | 5 ans ; **2 ans** pour une vente par lots ouvrant un droit de préemption | idem |
| Déchéance | droits de droit commun au tarif du jour de l'achat + intérêt de retard (CGI 1840 G ter, 1727) ; aucune majoration de 1 % lue sur la page | idem § 70 et 110 |
| TVA, immeuble achevé ≤ 5 ans | TVA sur le **prix total** ; marge exclue | BOI-TVA-IMM-10-20-10 (13/05/2020) § 100, § 220 — https://bofip.impots.gouv.fr/bofip/2487-PGP.html/identifiant=BOI-TVA-IMM-10-20-10-20200513 |
| TVA, immeuble > 5 ans | **exonéré** sans option ; option : prix total si l'achat a ouvert droit à déduction, sinon **marge** | idem § 30, § 100, § 220 |
| TVA, terrain à bâtir | marge si l'achat n'a pas ouvert droit à déduction | idem § 220 (CGI art. 268) |
| Base de la TVA sur marge | (prix de vente − prix d'achat **y compris droits de mutation**) / (1 + t) ; travaux **non** déduits ; marge réputée TTC | idem § 240, § 250, § 270 ; exemple § 450 : (80 000 − 50 000)/1,2 → 5 000 € de TVA (testé) |
| TVA d'amont (travaux, honoraires) | déductible si elle sert à une opération imposable ; revente exonérée → coût TTC | BOI-TVA-DED-10-10 (12/09/2012) — https://bofip.impots.gouv.fr/bofip/1521-PGP.html |
| TVA revente | 20 % (CGI art. 278) | BOI-TVA-IMM-10-20-10 |

**Hypothèses affichées « [H] », jamais présentées comme certaines** : émoluments + CSI + débours 1 % et droits de droit
commun 6,32 % (repris de `programme.ts`, mêmes valeurs que le bilan promoteur) ; TVA travaux 20 % (10 % / 5,5 % possibles,
CGI 279-0 bis / 278-0 bis A, à confirmer sur devis) ; répartition du prix d'achat entre lots au prorata des prix de vente ;
marge visée par défaut 15 % du coût (seuil GO du Deal Center) ; calendrier (achat mois 0, travaux étalés, ventes au mois
T + C) ; crédit in fine tiré à la quotité. Non modélisés (signalés) : impôt sur le résultat (IS/IR), TVA payée à l'achat
récupérable, ventilation fine des droits quand un décompte notarial global est saisi (alors seul le prix d'achat est
déduit de la marge, prudent).

## 3. BT01

- Vérifié **sur insee.fr** : Informations rapides n° 169 (10/07/2026), BT01 mai 2026 = **137,9** (avril 137,5 ; mars 135,9),
  base 100 en 2010 — https://insee.fr/fr/statistiques/9022817 . Identique à la table du Studio.
- Dernier indice publié : **septembre 2026 = 139,1** (août 139,4), publié le **13/11/2026** — lu sur une source
  **secondaire** (https://www.economiematin.fr/?p=241515), qui renvoie à https://www.insee.fr/fr/statistiques/9134660 ;
  cette page Insee **n'a pas pu être lue** d'ici (erreur serveur, deux essais). Valeur **à confirmer sur insee.fr**.
- Ce dépôt (front) ne code **aucune** valeur BT01 : `couts-construction-v1` lit la table `indices_construction` (non lue :
  aucun appel réel). La table codée en dur est dans le **Studio** : `mimmozia-studio/src/core/bim/prix/actualisation.ts`,
  `DERNIER_MOIS_BT01 = '2026-08'` → **périmée d'un mois** (septembre publié le 13/11/2026). Proposition (non appliquée,
  dépôt d'un autre périmètre) : ajouter `'2026-09': 139.1` et `DERNIER_MOIS_BT01 = '2026-09'` **après lecture de
  l'IR Insee** ; octobre 2026 attendu mi-décembre. Même contrôle à faire sur la dernière ligne de `indices_construction`.
- Le barème rénovation (simulateur du site et `couts-renovation-v1`) n'a **ni date de valeur ni indexation BT01** :
  décision D-MB6.

## 4. Le module unique — `supabase/functions/_shared/finance/marchand/`

| Fichier | Rôle |
|---------|------|
| `travaux/types.ts`, `travaux/bareme.ts`, `travaux/simulateur.ts` | simulateur de travaux **du site**, déplacé tel quel (git mv) ; `src/…/travauxSimulation.types.ts`, `travauxPricing.config.ts`, `travauxCalculator.service.ts` deviennent des réexports |
| `regles.ts` | `REGLES_MARCHAND` (valeur, source, URL, drapeau [H]), `tvaSurMarge`, `tvaIncluse`, `regimeTvaRevente` |
| `bilan.ts` | `calculerBilanMarchand` (postes avec formule et provenance, hypothèses, règles, avertissements, `manques`, indicateurs, flux mensuels, TRI projet et fonds propres), `prixAchatCible` (dichotomie au centime sur le même moteur), `lignesExportMarchand` (export tableur / Studio) |
| `chat.ts` | `CHAT_BILAN_MARCHAND_SCHEMA`, `executerBilanMarchandTchat` (statuts `ok` / `incomplet` / `cible_seule`, `a_citer`) — prêt à brancher |
| `mod.ts` | point d'entrée (`bilan/mod.ts` **laissé intact** : copilot-chat l'importe, il ne doit pas embarquer ce module) |

Postes : prix, TPF 0,715 % (ou droits de droit commun [H]), émoluments [H], agence, travaux (barème + devis + montant ;
HT si revente taxée, TTC sinon), MOE %, honoraires, frais de division, portage mensuel, autres, intérêts (encours × taux / 12,
mois par mois) et frais de dossier ; revente par lot (prix ou surface × prix/m²), TVA (exonérée / marge lot par lot /
prix total), frais de vente. Une donnée absente → `manques`, jamais 0.

## 5. Cas de référence chiffrés à la main (vérifiés par `bilan.test.ts`)

**R1** — T3 ancien, régime marchand, revente exonérée, crédit 80 % à 4,8 %/an, 4 + 4 mois.
- Achat 200 000 ; TPF 200 000 × 0,715 % = **1 430** ; émoluments 1 % = **2 000** → coût d'acquisition **203 430**.
- Travaux devis 40 000 HT, TVA non récupérable 8 000 → **48 000** ; honoraires 2 000 × 1,2 = **2 400** ; portage 300 × 8 = **2 400**.
- Tirages : mois 0 = 0,8 × 203 430 = 162 744 ; mois 1–4 = 0,8 × 12 000 = 9 600. Intérêts (0,4 %/mois sur l'encours de début
  de mois) : 650,976 + 689,376 + 727,776 + 766,176 + 4 × 804,576 = **6 052,608** ; + dossier 1 000 → frais financiers **7 052,61**.
- Coût de revient 203 430 + 48 000 + 2 400 + 2 400 + 7 052,608 = **263 282,61** ; marge 300 000 − 263 282,61 = **36 717,39** ;
  marge / coût **13,95 %** ; marge / CA **12,24 %** ; fonds propres maxi (cumul au mois 7) **61 034,03** ;
  TRI projet 28,69 %/an, TRI fonds propres 119,22 %/an (égaux à une méthode de Newton indépendante à 0,01 près).
- Prix d'achat cible pour 15 % du coût ([H]) : **197 686,85 €** (re-calcul : 15,00 %).

**R2** — division en 2 lots (220 000 + 180 000), immeuble > 5 ans avec option TVA, achat à un particulier → **TVA sur marge**.
- TPF 300 000 × 0,715 % = 2 145 ; TVA = (400 000 − 302 145) / 6 = **16 309,17** (travaux non déduits) ; travaux 50 000 **HT**
  (TVA récupérable) ; frais de division 5 000 ; coût de revient **360 145** ; marge **23 545,83** (6,54 % du coût).
  L'ancien `taxEngine` aurait compté (400 000 − 300 000 − 50 000 − 5 000) × 20 % = 9 000 € de TVA.

Cas limites testés : travaux nuls (0 € signalé), revente < achat (TVA sur marge 0, marge négative signalée), immeuble neuf
(240 000 TTC → 40 000 de TVA), données manquantes (jamais 0), droit commun [H] 6,32 %, décompte notarial saisi, délai de
5 ans dépassé, vente par lots > 2 ans, barème du simulateur en mode expert (18 620 × 1,10 = **20 482 € HT**, × 1,2 = 24 578,40
si revente exonérée).

## 6. Blocs AVANT → APRÈS (extraits)

`FinancialEngineTab.tsx` (même changement dans `InvestmentPackTab.tsx`)
```ts
// AVANT
  const coutTotalScenario = f.prixAchat + f.fraisNotaire + f.fraisDivers + travauxScenario + f.fraisFinanciers;
  const prixReventeScenario = f.reventeBase * reventeFactor;
  const margeBrute = prixReventeScenario - coutTotalScenario;
  const margePct = coutTotalScenario > 0 ? (margeBrute / coutTotalScenario) * 100 : 0;
  const roiPct = f.apport > 0 ? (margeBrute / f.apport) * 100 : 0;
  const triPct = triAnnualisePct(f.apport, margeBrute, f.dureeAnnees);
// APRÈS
  const sc = scenarioRevente(f, reventeFactor, travauxFactor);
  const coutTotalScenario = sc.coutTotal;
  const margeBrute = sc.margeBrute;
  const margePct = sc.margePct;
  const roiPct = sc.roiPct;
  const triPct = sc.triPct;
```
`RentabilitePanel.tsx`
```ts
// AVANT
  const margeBrute = prixReventePersiste - coutTotal;            // coutTotal = prix + travaux
  const margeBruteRevente = … ? prixReventeEstime - deal.prixAchat - travauxEffective : null;
// APRÈS
  const scenarioPersiste = scenarioRevente(saisieDepuisInputs(inputs));   // mêmes inputs que relit le Deal Center
  const margeBrute = scenarioPersiste.margeBrute;
  const margeBruteRevente = … ? scenarioRevente(saisieDepuisInputs({ prixAchat, travauxUtilises, prixReventeCible, dureeMois, prêt… })).margeBrute : null;
```
`Sortie.tsx`
```ts
// AVANT
  const coutTotalProjet = typeof rc?.coutTotal === "number" ? rc.coutTotal : FALLBACK_COUT_TOTAL;   // toujours 0
// APRÈS
  const reference = referenceSortie(rc, (rent as any)?.inputs);       // coutTotal ?? coutProjet, marge ?? margeBrute, durée
  const coutTotalProjet = reference.coutTotal ?? FALLBACK_COUT_TOTAL;
  …scenarioSortie({ coutTotalProjet, dureeReferenceMois, holdingMensuel, prixRevente, delaiMois })
```
`taxEngine.ts`
```ts
// AVANT
    vatDue = prixRevente * vatRate;                                                      // total
    vatDue = Math.max(0, prixRevente - prixAchat - travaux - autres) * vatRate;          // marge
// APRÈS
    vatDue = tvaIncluse(prixRevente, vatRatePct);                                        // prix TTC × t/(100+t)
    vatDue = tvaSurMarge(prixRevente, prixAchat + dmto, vatRatePct);                     // CGI 268, BOFiP § 240-270
```

## 7. Branchement du tchat (à faire par l'agent qui détient `copilot-chat`, NON fait ici)

1. `copilot-chat/index.ts`, imports : `import { CHAT_BILAN_MARCHAND_SCHEMA, executerBilanMarchandTchat } from '../_shared/finance/marchand/mod.ts';`
2. Liste des outils, juste après `calculer_bilan_financier` (l. ≈ 4357) : `{ name: 'calculer_bilan_marchand', description:
   "CALCULE le bilan d'une opération de MARCHAND DE BIENS (achat, frais réduits si engagement de revendre, travaux au barème
   du simulateur Mimmoza et/ou devis, division, revente, TVA sur marge, marge sur coût de revient ET sur CA, TRI, prix d'achat
   cible). Ne calcule rien toi-même : cite a_citer ; signale les hypothèses [H] ; demande les données manquantes.",
   input_schema: CHAT_BILAN_MARCHAND_SCHEMA, available_in_modes: ['quick', 'advanced', 'report'] }`.
3. Aiguillage (l. ≈ 5187) : `case 'calculer_bilan_marchand': { const r = executerBilanMarchandTchat(input); return { status: r.status === 'ok' ? 'ok' : 'partial', source: 'moteur bilan marchand Mimmoza', data: { ...r.data, a_citer: r.a_citer }, message: r.message }; }`
4. Règle 4sexvicies (l. ≈ 10725) : « pour un marchand de biens (achat-revente d'un bien existant), appelle
   calculer_bilan_marchand plutôt que calculer_bilan_financier ».
5. Registre et routage : entrée dans `_shared/registre/registre.json`, `_shared/copilot-routing/selector.ts` ; goldens
   `copilot-chat/__golden__/**/outils-*.json` à régénérer (`MAJ_GOLDEN`) ; libellé « Calcul du bilan marchand » dans
   `agent/reponse-blocs.ts`. Corriger aussi « Budget total TTC » → « HT » (A16).
6. Redéployer alors `copilot-chat` (taille : le module, barème compris, ajoute environ 94 ko de source commentée, tests exclus — à mesurer sur la copie compacte).

## 8. Tests

| Suite | Résultat |
|-------|----------|
| Nouveau serveur `_shared/finance/marchand/bilan.test.ts` | **15 / 15** |
| Nouveau site `src/spaces/investisseur/engine/bilanMarchandAdaptateurs.test.ts` (avant/après) | **6 / 6** |
| Échec sur l'ancien code (`taxEngine` d'ebef6aaf, mêmes assertions) | **2 / 2 échouent** (4 000 au lieu de 5 000 ; 24 000 au lieu de 20 000) ; test d'identité du simulateur partagé : impossible sur l'ancien code (module absent) |
| Serveur complet : 236 fichiers `supabase/functions/**/*.test.ts` (4 lots `node --test`) | **1 702 réussis, 16 échecs** = les 16 d'environnement connus : PGlite ×10 (contrat-sql, extension-sql, studio-sql, studio, vis04/10/14/18b/19-temoins-sql, conception-c9), unpdf (extractionPdf), agent-action-envoyer-v1, interior-architect-v1 ×4. 1 687 + 15 nouveaux = 1 702 |
| Front complet : 236 fichiers (lots ; 2 fichiers lents relancés seuls) | **1 666 réussis, 0 échec, 6 ignorés** (skip existants) |
| tsc front ciblé (config temporaire, non commitée) : 22 fichiers modifiés ou important le simulateur + `marchand/mod.ts`, `chat.ts` | **0 erreur** |
| Après le retour de `bilan/mod.ts` à l'identique (commit 9422bd93) : `bilan/moteur`, `programme`, `tri`, `chatBilan`, `marchand/bilan` + test des adaptateurs | **79 / 79** et **6 / 6** |
| Aucun test existant modifié | oui |

Comparaison avant / après des écrans : Deal Center, Pack, Qualification → **identiques** (4 cas × 3 scénarios, ± 0,01 €) ;
Panneau Rentabilité → 65 000 → 36 700 € (alignement sur le Deal Center) ; Sortie → coût de référence 0 → valeur persistée ;
`taxEngine` → TVA conforme au BOFiP. Effet de bord : la marge en % est arrondie au centième avant les seuils de décision
(14,996 % devient 15,00 %).

## 9. À redéployer

- **Aucune Edge Function** : aucune fonction n'importe le nouveau module (`bilan/mod.ts` inchangé).
- **Site** (Vercel) après fusion : écrans Deal Center, Pack investissement, Rentabilité, Sortie, Qualification, simulateur.

## 10. Commandes PowerShell (Albé)

```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline mpp-integration-13..marchand-bilan-1
git worktree add ..\mimmoza-front-v2-marchand marchand-bilan-1
cd ..\mimmoza-front-v2-marchand
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/finance/marchand/bilan.test.ts
node --import ./scripts/crochets-tests.mjs --test src/spaces/investisseur/engine/bilanMarchandAdaptateurs.test.ts
```
(Le worktree n'a pas de `node_modules` : lancer `npm ci` dedans, ou tester depuis le dépôt principal après `git switch marchand-bilan-1`.)

## 11. Décisions pour Albé

- **D-MB1** — Frais de notaire par défaut dans l'espace Marchand : 8 % (Deal Center, Rentabilité), 7,5 % (export PDF), alors
  que le régime marchand sourcé donne 0,715 % + ≈ 1 % [H] ≈ **1,7 %**. Passer le défaut Marchand au régime « engagement de revendre » ?
- **D-MB2** — Travaux des écrans pris comme coût définitif (sans TVA). Le simulateur produit du **HT** ; si la revente est
  exonérée, la TVA n'est pas récupérable (+20 %). Le moteur sait le faire ; les adaptateurs l'ont neutralisé (`tvaPct: 0`).
- **D-MB3** — `strategyEngine` (revente) ajoute 30 % des travaux au prix de revente estimé : supprimer ou rendre visible ?
- **D-MB4** — Qualification Sourcing : « TRI » linéaire (seuil 20 %) ; passer au TRI composé du moteur (seuils à revoir) ?
- **D-MB5** — `MarchandRentabilite.tsx`, `MarchandSortie.tsx` (non routées), `rentabilite.engine.ts` (non importé) : supprimer ?
- **D-MB6** — Deux barèmes rénovation (simulateur du site / `couts-renovation-v1`) aux résultats différents, aucun indexé BT01 :
  faire appeler le simulateur par `couts-renovation-v1` et dater le barème ?
- **D-MB7** — BT01 septembre 2026 (139,1, source secondaire) à confirmer sur insee.fr avant mise à jour du Studio et de la table.

## Récapitulatif pour Codex

```
MISSION MARCHAND-BILAN-1 (Mimmoza, dépôt mimmoza-front-v2, branche marchand-bilan-1 depuis mpp-integration-13 ebef6aaf ; non poussée, non déployée).
Objectif : un moteur de bilan marchand de biens unique, déterministe, partagé site / serveur / tchat.
Fait :
- Nouveau module supabase/functions/_shared/finance/marchand/ : regles.ts (règles fiscales sourcées BOFiP : TPF 0,715 % si engagement de revendre CGI 1115 ;
  TVA revente exonérée / sur marge / prix total selon BOI-TVA-IMM-10-20-10 ; marge = (prix de vente − prix d'achat y compris droits) × t/(100+t), travaux non déduits ;
  hypothèses marquées [H]), bilan.ts (calculerBilanMarchand, prixAchatCible, lignesExportMarchand ; TRI mensuel via bilan/tri.ts), chat.ts (schéma + exécuteur d'un
  outil calculer_bilan_marchand, NON branché), travaux/ (simulateur de travaux du site déplacé sans changement ; anciens fichiers src = réexports).
- Écrans branchés via src/spaces/investisseur/engine/bilanMarchandAdaptateurs.ts : Deal Center et Pack (chiffres identiques), panneau Rentabilité (marge alignée
  sur le Deal Center), page Sortie (bogue de lecture coutProjet/margeBrute corrigé), taxEngine (TVA conforme), qualification Sourcing (identique).
- bilan/mod.ts et copilot-chat NON modifiés ; aucune Edge Function à redéployer.
Tests : marchand/bilan.test.ts 15/15 ; bilanMarchandAdaptateurs.test.ts 6/6 ; serveur 236 fichiers 1 702 OK + 16 échecs d'environnement connus ; front 236 fichiers
1 666 OK, 0 échec ; tsc ciblé 0.
Reste : brancher calculer_bilan_marchand dans copilot-chat (journal § 7) ; décisions D-MB1 à D-MB7 (notaire par défaut, TVA travaux, +30 % travaux de strategyEngine,
TRI linéaire de la qualification, pages mortes, deux barèmes rénovation, BT01 09/2026 = 139,1 à confirmer sur insee.fr puis mettre à jour le Studio).
Journal : docs/mon-petit-promoteur/MARCHAND-BILAN-1-journal.md.
```
