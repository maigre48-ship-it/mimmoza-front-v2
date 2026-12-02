# MARCHE-2 « Mimmoza — Mon petit promoteur » — étude de marché corrigée sur DVF réelles : journal

Suite de MARCHE-1 (même worktree `C:\Users\maigr\Dev\mimmoza-front-v2-marche`, branche `marche-1`, commits à la suite de
340da3de). Point de départ : le premier essai réel d'Albé (`essai-reel.ts`, Ascain, 1 km, 02/12/2026). Rien n'est poussé,
déployé ni écrit en base. Aucun appel au modèle. Aucune table créée (la table `dvf_mutations` est le lot DVF-IMPORT-1).

**Données réelles utilisées** : DVF géolocalisées (DGFiP, mise en forme Etalab « geo-dvf »),
`https://files.data.gouv.fr/geo-dvf/latest/csv/<année>/communes/<dép>/<insee>.csv`, **Licence Ouverte 2.0**, millésimes
2021 à 2025, téléchargés par Albé le 02/12/2026 dans `C:\Users\maigr\Dev\_dvf-reel\` : Ascain (64065, 1 201 lignes),
Lyon 3e (69383, 24 151 lignes), Bayonne (64102, 15 740 lignes). Aucun guillemet dans les 15 fichiers (vérifié) : le
découpage par virgule de l'outil est exact. Points d'essai : Ascain 43.3434, -1.6203 (celui d'Albé) ; Lyon 3e 45.7580,
4.8550 et Bayonne 43.4929, -1.4748 (choisis par moi, centre de l'arrondissement / centre-ville). Rayon 1 km, 24 mois.

## 0. Fil de l'eau (UTC, horloge de la VM)
- 09:14 Reprise : `/tmp/mk` (clone de MARCHE-1, 340da3de) intact ; worktree Windows identique au commit (25 fichiers
  comparés octet par octet). `node_modules` du worktree : **jonction créée par Albé** (illisible depuis la VM Linux :
  lien Windows, « Input/output error » — normal) ; l'ancien lien de la VM reste en `node_modules.lien-vm`.
- 09:15-09:30 Mesures AVANT (§ 1), analyse des VEFA et des aberrants sur les CSV réels.
- 09:30-10:05 Moteur, contrat, relais, fonction DVF, market-study, front.
- Interruption (redémarrage du serveur) : rien de perdu (`/tmp` conservé), la modification du front non appliquée a été
  refaite et contrôlée.
- 10:05-10:45 Extraits réels, tests, suites complètes, ESLint, tsc, graphe ; commit **5e252190** ; ce journal.

## 1. Mesures AVANT (moteur MARCHE-1, 340da3de, `aujourdhui` = 02/12/2026)

| Commune | Périmètre affiché | Ventes | Ancien tous types (médiane, Q1–Q3) | Appart. (filtre) | Maisons (filtre) | Neuf | Évolution | Exclusions (commune, 5 ans) |
|---|---|---|---|---|---|---|---|---|
| Ascain | 1 km, 24 mois, depuis le 02/12/2024 | 22 | 4 565 (4 018–5 213) | 11 ventes, 4 531 — **sur 2 km** | 15, 4 502 | 0 (« 13 VEFA sans surface ») | −10,2 % (15→22) | groupée 26, aberrant **18**, hors bornes 3, sans logement 122, nature 12, doublons 75 |
| Lyon 3e | 1 km, 24 mois, depuis le 02/12/2024 | 661 | 4 608 (4 000–5 230) | 658, 4 608 | 11, 4 903 (2 km) | 2 (min–max 6 070–6 844) | −0,5 % | groupée 339, aberrant **265**, hors bornes 35, sans surface 2 |
| Bayonne | 1 km, 24 mois, depuis le 02/12/2024 | 319 | 4 059 (3 450–4 707) | 310, 4 050 | 48, 4 676 (2 km) | 0 (« 922 VEFA sans surface ») | −5,1 % | groupée 228, aberrant **199**, hors bornes 21 |

Diagnostic sur les CSV :
1. **Fenêtre** : `dansEtape` comparait la date de vente à `aujourdhui − 24 mois` (02/12/2024) alors que les fichiers
   s'arrêtent au **22/12/2025** (Ascain), **31/12/2025** (Lyon 3e), **30/12/2025** (Bayonne) : 12 mois de données réels
   sur 24 annoncés. (Le « 10/12/2025 » de l'essai était la dernière vente RETENUE, pas la fin des données.)
2. **Neuf** : VEFA par mutation — Ascain 14 dont 13 sans aucun `type_local` ni surface ni Carrez (le neuf d'Ascain est
   réellement inexploitable dans DVF) ; Bayonne 933 dont 911 sans local, dont **232 avec une surface Carrez** (229 d'un
   seul lot Carrez) ; Lyon 3e 428 dont 213 avec appartement et surface bâtie, 172 sans local (13 avec Carrez). Les
   VEFA sans local ont `nombre_lots` = 1 par ligne et un lot Carrez (le logement) + des lots sans Carrez (parking, cave).
3. **Types mêlés** dans la médiane principale (Ascain : 9 appartements + 13 maisons dans les 22).
4. **Aberrants** : `sansAberrants` tournait sur TOUTES les ventes de la commune et des 5 ans (avant période et rayon),
   par segment × type, avec 1,5 écart interquartile sur le log. Sur Ascain, les 18 écartées sont toutes basses
   (825 à 2 718 €/m²), dont 11 entre 2 000 et 2 718 €/m² (appartements de 49 à 72 m², maisons de 66 à 298 m²) : des
   ventes plausibles (travaux, petits appartements). Et les compteurs d'exclusion couvraient la commune sur 5 ans, pas
   le périmètre : « 18 exclues pour 22 gardées » comparait deux périmètres différents (6 des 18 seulement tombaient
   dans 1 km / 24 mois).
5. **Évolution** sur 15 contre 22 ventes, tous types mêlés, publiée en pourcentage brut.

## 2. Mesures APRÈS (commit 5e252190, mêmes fichiers, mêmes points)

| Commune | Périmètre | Ventes (tous) | Ancien appart. | Ancien maisons | Neuf appart. (VEFA) | Évolution appart. / maisons | Exclusions dans le périmètre |
|---|---|---|---|---|---|---|---|
| Ascain | 1 km, 24 mois, **du 23/12/2023 au 22/12/2025** | 43 | **17, 4 458** (3 774–4 707) | 26, 4 760 (4 018–6 133) | 0 (2 VEFA sans surface ni Carrez dans le périmètre) | +0,9 % **indicatif** (8→9) / −24,8 % **indicatif** (10→17) | groupée 3, sans surface 2, aberrant **1**, sans logement 5, nature 1 ; 7 lignes fusionnées |
| Lyon 3e | 1 km, 24 mois, du 01/01/2024 au 31/12/2025 | 1 140 | 1 128, 4 602 (3 947–5 267) | 3 (pas de médiane) → proposé 2 km : 21, 5 575 | **9, 6 844** (6 372–7 170), dont 2 Carrez → proposé 2 km : 27, 6 727 | −1,0 % (495→640) / non calculée | groupée 42, sans surface 54, hors bornes 4, aberrant **7** |
| Bayonne | 1 km, 24 mois, du 31/12/2023 au 30/12/2025 | 577 | 557, 4 112 (3 491–4 778) | 19, 5 345 (4 734–6 508) | 1 (Carrez) → proposé 2 km : **84, 4 851** (4 369–5 312) | −5,6 % (256→308) / −0,8 % indicatif (11→8) | groupée 45, sans surface 14, hors bornes 3, aberrant **7** |

Avec `--type-projet=collectif`, la référence est l'appartement : Ascain « Ancien — appartements : médiane 4 458 €/m² sur 17
ventes (1 km, 24 mois, ventes du 23/12/2023 au 22/12/2025). Neuf : aucune vente en VEFA exploitable dans DVF, référence
absente (non estimée). Évolution de l'ancien (appartements) sur un an : +0,9 % (indicatif : 8 puis 9 ventes, moins de 20
dans une période). Données DVF jusqu'au 22/12/2025 (publication décalée d'environ 12 mois). »
Sans type de projet, les deux types sont donnés, le plus vendu en tête (Ascain : maisons puis appartements).

Aberrants APRÈS (tous justifiés dans `detailExclusions`) : Ascain 2025-832893 (maison 157 m², 138 000 €, 879 €/m² < 1 180) ;
Lyon 3e 7 appartements entre 732 et 1 613 €/m² (borne basse 1 645, 1 135 ventes) ; Bayonne 7 appartements entre 667 et
1 329 €/m² (borne basse 1 336, 564 ventes). Aucun n'est au-dessus de la borne haute.

Neuf lu par Carrez sur les fichiers complets : Bayonne 229 ventes sur 240 retenues dans le neuf (5 ans, commune) ;
Lyon 3e 8 sur 215 ; Ascain 0 (aucune surface déclarée).

## 3. Vérifications à la main dans les CSV (Ascain, fichiers d'Albé)

Retenues (valeur foncière / surface bâtie) :
| id_mutation | Date | Ligne(s) CSV | Calcul | Moteur |
|---|---|---|---|---|
| 2025-834130 | 12/08/2025 | 129 RUE ERNEST FOURNEAU, Appartement 46 m², 3 p. + 1 dépendance, 214 750 € | 214 750 / 46 = 4 668,5 | 4 668 €/m², ancien × appartement, 271 m |
| 2024-785625 | 06/06/2024 | 245 RTE DES CARRIERES, Appartement 62 m², 1 p. + 3 dépendances, 315 000 € | 315 000 / 62 = 5 080,6 | 5 081 €/m², 272 m (dépendances ni doublons ni logements) |
| 2025-834909 | 25/09/2025 | 30 RUE ZERBITZARI, Appartement 49 m², 2 p., 100 000 € | 100 000 / 49 = 2 040,8 | 2 041 €/m² — **écartée comme aberrante par MARCHE-1, gardée maintenant** |

Écartées :
| id_mutation | Ligne(s) CSV | Motif (moteur) |
|---|---|---|
| 2025-832893 | RTE DES CARRIERES, Maison 157 m², 5 p., 138 000 € → 879 €/m² | aberrant : « 879 €/m² hors de [1180 ; 20390] (3 écarts interquartiles, ancien × Maison, 27 ventes) » |
| 2025-834429 | IMP HERASOKO XOLAK, Maison 79 m² + Maison 189 m² + dépendance, 1 277 670 € pour la mutation | vente groupée : « 2 logements pour une seule valeur foncière » |
| 2024-784606 | CHE ETXEZAHARRETA, VEFA, lots 13, 29, 30, aucun type_local, aucune surface ni Carrez, 569 000 € | « VEFA sans local, sans surface bâtie ni surface Carrez déclarées » |

Neuf lu par Carrez (Lyon 3e, Bayonne) : 2021-1146922 (Lyon, lot 56 Carrez 78,61 m² + lots 38 et 23 sans Carrez, 418 000 €
→ 5 317 €/m²) ; 2024-783365 (Bayonne, lot 9 Carrez 41,05 m² + lots 61, 62, 312 900 € → 7 622 €/m²) ; 2024-784590
(Bayonne, lots 1 et 2 Carrez 46,75 + 102,10 m², 414 000 € → **vente groupée**, non ventilable). Contre-exemple trouvé en
cours de route : Lyon 2024-828431 / 835556 / 838975 sont des **dépendances déclarées** avec une surface Carrez (23,84 m²
pour 18 000 € …) : la première version les lisait comme logements ; la règle finale ne lit le Carrez que si AUCUN local
n'est déclaré (test dédié).

## 4. Ce qui change (AVANT → APRÈS)

### 4.1 Période ancrée sur la fin des données (`etudeMarche.ts`)
```ts
// AVANT
function dansEtape(v: VenteSituee, e: Etape, aujourdhui: string): boolean {
  if (v.date < moisAvant(aujourdhui, e.mois)) return false;
  …
const libelle = `${libelleEtape(retenue)}, ventes depuis le ${dateFr(moisAvant(p.aujourdhui, retenue.mois))}`;
// APRÈS
const fin = (p.finDonnees && RE_DATE.test(p.finDonnees) ? p.finDonnees : null) ?? lu.finDonnees ?? p.aujourdhui;
const dansPeriode = (date: string | null, e: Etape) => !!date && date > moisAvant(fin, e.mois) && date <= fin;
…
const libelle = `${libelleEtape(retenue)}, ventes du ${dateFr(depuis)} au ${dateFr(fin)}`;
avertissements.push(`Décalage de publication : les DVF s’arrêtent au ${dateFr(fin)} (environ ${decalage.mois} mois avant le ${dateFr(p.aujourdhui)}). …`);
```
`finDonnees` = mutation la plus récente de TOUTES les lignes lues (toutes natures) ; `p.finDonnees` permet à une source qui
connaît sa date de publication (future table) de l'imposer. Nouveaux champs : `perimetre.jusquau`, `decalage`.
`dvf-comparables-v1` lit 12 mois de plus (`dateLimit.setMonth(... - Math.max(moisMin, 1) - 12)`) et passe
`moisDisponibles: 12 * lu.anneesLues.length`.

### 4.2 Neuf par la surface Carrez (`ventesDepuisLignes`)
```ts
// AVANT
if (habitables.length === 0) {
  if (segment === 'neuf') vefaSansSurface++;
  exclusions.sans_logement++; continue;
}
// APRÈS
const carrez = lotsCarrez(g);                                   // lots (parcelle × numéro) lot1…lot5 avec Carrez > 0
const aucunLocal = g.every((l) => !chaine(l.type_local));      // une dépendance déclarée reste une dépendance
if (habitables.length === 0) {
  if (segment === 'neuf' && aucunLocal && carrez.size === 1) { type = 'Appartement'; typeDeclare = false; surface = Carrez; sourceSurface = 'carrez'; }
  else if (segment === 'neuf' && aucunLocal && carrez.size > 1) ecarter('vente_groupee', `VEFA de ${n} lots avec surface Carrez pour une seule valeur foncière`);
  else if (segment === 'neuf' && aucunLocal) ecarter('sans_surface_ou_prix', 'VEFA sans local, sans surface bâtie ni surface Carrez déclarées');
  else ecarter('sans_logement', …);
}
// + logement déclaré sans surface bâtie et un seul lot Carrez → surface Carrez (0 cas dans les 3 communes)
// + garde-fous Carrez : < 9 m² ou < 1 500 €/m² → hors_bornes « lot vraisemblablement non habitable » (0 cas réel après la règle « aucun local »)
```
Documenté dans l'étude : `Vente.sourceSurface`, `Vente.typeDeclare`, `StatsType.surfaceCarrez`, `surfacesNeuf`
(`ventes`, `surfaceBatie`, `carrez`, `partCarrezPct`, `vefaSansSurface`, `vefaGroupees` dans le périmètre), un
avertissement « n vente(s) en VEFA sur m lues par la surface Carrez du lot … réputées appartements (lot unique de
copropriété) ». Ventes groupées VEFA : **toujours exclues** (une seule valeur foncière, aucun prix par lot dans DVF : non
ventilables ; ce sont souvent des ventes en bloc à un bailleur, non représentatives d'un prix de détail).

### 4.3 Types séparés, référence, élargissement proposé
```ts
// AVANT
readonly segments: { readonly ancien: StatsSegment; readonly neuf: StatsSegment };   // tous types mêlés = prix principal
// APRÈS
readonly segments: …;                       // tous types : effectifs seulement
readonly parType: { ancien: Record<TypeBien, StatsType>; neuf: Record<TypeBien, StatsType> };
readonly reference: { type: TypeBien; choix: 'type_projet' | 'filtre' | 'majoritaire'; ancien: StatsType; neuf: StatsType };
// ParametresEtude.typeProjet?: 'collectif' | 'individuel' (collectif → appartements)
```
L'élargissement automatique vise le type imposé (filtre ou projet) s'il est connu, sinon tous types. Un type sous
10 ventes reçoit `elargi` (première étape suivante qui atteint 10 ventes de ce type) et un avertissement « Élargissement
proposé — sur 2 km, 24 mois : 27 ventes, médiane 6 727 €/m² (périmètre élargi, à citer comme tel) ».

### 4.4 Aberrants
```ts
// AVANT : construireEtudeMarche → sansAberrants(lues.ventes)  (commune entière, 5 ans) ; 1,5 IQR ; dès 8 ventes
// APRÈS : pour chaque étape, sansAberrants(ventes de la période et du rayon) ; par segment × type ;
//         SEUILS.aberrants = 10 ventes ; SEUILS.ecartsInterquartiles = 3 (sur le log du prix au m²) ;
//         Aberrante { vente, bas, haut, groupe, effectif } → detailExclusions[] (borné à 60)
```
Les exclusions publiées sont désormais celles du **périmètre retenu** (`exclusions`) ; celles de la commune sur toutes
les lignes restent dans `exclusionsCommune`. Les « doublons » sont libellés « lignes en double fusionnées (pas des
ventes écartées) ».

### 4.5 Évolution
```ts
// AVANT : 12 derniers mois vs 12 précédents, ancien TOUS TYPES, ancrés sur la dernière vente du périmètre, % brut dès 5 ventes
// APRÈS : evolutionDe(ventes d’un type, fin des données) ; evolutionParType ; evolution = celle du type de référence
//   < 5 ventes dans une période → non calculée (motif) ; 5 à 19 → indicatif: true, « +0,9 % (indicatif : 8 puis 9 ventes …) »
//   ≥ 20 dans chacune → publiée telle quelle (SEUILS.evolutionFiable = 20)
```
Bloc : `evolution.periode` = « ancien, appartements, 12 mois au 22/12/2025 vs 12 mois précédents — indicatif (8 puis 9
ventes) » (longueur max du contrat 60 → 160). `dvf-comparables-v1` : `stats.evolution_pct` = null quand l'évolution
n'est qu'indicative (jamais un pourcentage brut sans son avertissement dans le contrat historique).

### 4.6 Contrat et bloc (`blocs.ts`, `blocEtudeMarche.ts`, version `marche-2/v1`)
```ts
// AVANT
segments = liste(o.segments, …, 0, 2) ; cles(x, c, ['segment', 'transactions', 'mediane', 'moyenne', 'fourchette', 'motif'])
prixM2 = segments.ancien.mediane  (ref « …#segments.ancien.mediane »)
// APRÈS
segments = liste(o.segments, …, 0, 6) ; + 'typeBien' facultatif ('Appartement' | 'Maison'), unicité segment × typeBien
BlocEtudeMarche.typeReference?: TypeBienMarche
prixM2 = parType.ancien[typeReference].mediane  (ref « …#parType.ancien.Appartement.mediane »)
```
Relais au modèle (`etudePourChat`) : + `decalage`, `reference`, `parType` (sans listes), `surfacesNeuf`, `evolutionParType`,
10 premières exclusions justifiées ; consigne : médiane du type de référence, jamais une médiane tous types comme prix d'un
projet, neuf Carrez à dire, évolution indicative à dire, élargissement proposé à citer.

### 4.7 Front (`EtudeMarche.tsx`, `etudeMarcheDocument.ts`)
KPI « Prix médian — ancien, appartements », « Prix médian — ancien, maisons » (l'autre type, s'il a une médiane),
« Prix médian — neuf (VEFA), appartements » ; tableau « Neuf et ancien » : lignes « tous types » puis une par type. Même
chose dans le PDF / Word. Un bloc MARCHE-1 (sans `typeBien`) s'affiche comme avant.

### 4.8 § 9 du journal MARCHE-1
- **× 1,2** : `market-study-investisseur-v1/index.ts` (l. 2399) ET `market-study-promoteur-v1/index.ts` (l. 1471, même
  défaut, trouvé en cherchant les lecteurs) :
  ```ts
  // AVANT
  prix_m2_neuf: dvf?.prix_m2_median ? Math.round(dvf.prix_m2_median * 1.2) : null,
  // APRÈS
  prix_m2_neuf: null, prix_m2_neuf_statut: 'absent_non_estime' /* MARCHE-2 : … */,
  ```
  Lecteurs de `specific.marche_immobilier.prix_m2_neuf` : **un seul**, `src/spaces/investisseur/services/predictive/sitadelPredictive.service.ts`
  l. 186-203 (score synthétique : ratio neuf / ancien ; il valait toujours 1,2 → +6 points ; désormais `prixNeuf = 0`,
  branche sautée → **le score synthétique perd ces 6 points**, ce qui est juste : ils ne mesuraient rien).
  `AnalysePredictivePanel.tsx` ne lit que `evolution_prix_pct`. Les autres `prix_m2_neuf` du dépôt (`BilanPromoteurPage`,
  `PromoteurSynthesePage`, `projet-contexte.ts`, `promoteurStudy.types.ts`) lisent l'objet `marche` de l'étude promoteur,
  pas ce champ. Le vrai neuf DVF n'est pas branché ici : la table `dvf` de ces fonctions n'a pas de schéma dans le dépôt
  (pas de garantie sur `nature_mutation`) → à faire avec `dvf_mutations` (DVF-IMPORT-1).
- **`get_etude_marche`** : même raison (table `dvf` sans nature garantie) → pas de séparation calculée ici ; le relais
  `marche_dvf` porte `segments: 'neuf_et_ancien_melanges'` et l'avertissement « Ce bloc MÉLANGE neuf (VEFA) et ancien,
  maisons et appartements : ce n'est ni un prix du neuf ni un prix par type ; pour ceux-là, get_dvf_comparables. »
  (ni description d'outil ni prompt modifiés : golden intact).

### 4.9 Indépendance de la source (demande de la coordination)
`etudeDepuisVentes(lu: LectureVentes, p)` : `LectureVentes = { ventes, ecartees, finDonnees }`. `ventesDepuisLignes` n'est
que l'adaptateur geo-dvf ; `construireEtudeMarche(lignes, p)` = adaptateur + étude (inchangé pour les appelants). Une
lecture de `dvf_mutations` pourra produire des lignes au format geo-dvf (mêmes colonnes) ou directement des `Vente`.

## 5. Taille du graphe d'imports de `copilot-chat/index.ts` (script `/tmp/mk-graphe.mjs`, fichiers locaux)
340da3de : **4 823 663 octets / 193 fichiers** → 5e252190 : **4 827 144 octets / 193 fichiers**, soit **+3 481 octets**
(`blocEtudeMarche.ts` 9 022 → 11 399, `version.ts` 284 → 360, `blocs.ts` + validation `typeBien` / `typeReference`,
`index.ts` + 2 lignes). Le moteur, les extraits réels (CSV) et les tests restent HORS du graphe (garde de
`marche1-chat.test.ts` toujours verte).

## 6. Tests exacts (VM Linux, Node 22.23.5, Deno absent → adaptateur ; aucune commande coupée n'est comptée)
`$S = ./supabase/functions/copilot-chat/__outils__/deno-node.mjs`.

| Suite | Résultat |
|---|---|
| NOUVEAU — `_shared/marche/etudeMarche-reel.test.ts` (extraits réels Ascain / Lyon 3e / Bayonne) | **9/9** |
| NOUVEAU — `_shared/marche/marche2-gardes.test.ts` (× 1,2 absent, `get_etude_marche` déclaré mélangé) | **2/2** |
| `dvf-comparables-v1/handler.test.ts` (+1 test : 12 mois de plus lus, période = fin des données) | **4/4** |
| `_shared/marche/etudeMarche.test.ts` | **14/14** |
| `copilot-chat/agent/marche1-chat.test.ts` (dont garde du graphe) | **6/6** |
| `src/spaces/copilot/rendu/export/etudeMarche.test.ts` ; `rendu/rendu.test.ts` | **7/7 ; 19/19** |
| Golden `registre-golden` sans régénération (`MAJ_GOLDEN` jamais posé) ; `mission-carte-golden` | **17/17 ; 11/11** |
| Suite Deno (148 fichiers = les 146 de MARCHE-1 + 2 nouveaux ; `$HOME/q1/lancer.sh`, un processus par fichier, 3 appels ; `harnais.test.ts` coupé au 2e appel par le budget puis relancé entier au 3e) | **1 217 réussis / 11 échecs** = les 11 anciens d'environnement (PGlite : `contrat-sql`, `extension-sql`, `studio-sql`, `studio`, `vis04/10/14/18b/19-temoins-sql`, `conception-c9` n° 18 ; unpdf : `extractionPdf`). MARCHE-1 : 1 204 / 11 |
| `npm test` : 197 fichiers, `node --import ./scripts/crochets-tests.mjs --test` un par un (`lancer-node.sh`, esbuild Linux du Studio), 3 appels | **1 445 / 2** : `manifeste` (1), `catalogueExterieur` (1) = `public/` absent du clone sparse ; fichiers inchangés depuis 054be145 ; relancés dans `/tmp/essai` (`public/` présent) : **27/27** → **1 447 / 0** |
| Bancs : `notation`, `orch2-banc`, `integration3-banc`, `marche1-banc` | **15/15** |
| Banc à blanc `banc-agent.ts --a-blanc` | 26 scénarios joués, **5 réussis** = anciens 2/23 (inchangé, modèle factice) + M01, M02, M03 |
| tsc `copilot-chat/index.ts` (`__outils__/tsc/tsconfig.index.json`) | **rc 0, 0 erreur** |
| tsc `index.ts` + `marche1-chat.test.ts` | **rc 0** |
| tsc serveur strict `noUnused*` (moteur, bloc, version, extraits réels, tests, outil d'essai, handler, blocs, reponse-blocs, notation) | **rc 0** |
| tsc front (`EtudeMarche.tsx`, `CarteVentes.tsx`, `export/*`, adaptateur, test) | **rc 0** |
| ESLint (config du dépôt) sur les 18 fichiers .ts/.tsx touchés ou créés, AVANT (340da3de) / APRÈS | **9 / 9 erreurs, toutes anciennes** : 2 `no-explicit-any` de `dvf-comparables-v1/handler.ts` (cache) ; 2 dans `market-study-investisseur-v1/index.ts` et 5 dans `market-study-promoteur-v1/index.ts` (`no-unused-vars`, `no-explicit-any`, lignes non touchées). **0 erreur nouvelle** |

Non lancés : `deno test` / `deno check` réels (Deno absent), navigateur (composant et export), banc réel avec le modèle.

## 7. Tests existants modifiés (règle changée), un par un
- `_shared/marche/etudeMarche.test.ts` :
  1. « grande ville » : regex de la synthèse `Ancien : médiane …` → `Ancien — appartements : médiane …` et
     `Neuf (VEFA) : médiane` → `Neuf (VEFA) — appartements : médiane` (médianes par type) ;
  2. « ville moyenne » : libellé `aucune vente en VEFA dans DVF` → `aucune vente en VEFA exploitable dans DVF` ;
  3. « village » : 5 → **6** ventes (60 mois comptés depuis la fin des données 08/10/2025, la vente du 14/09/2021 entre),
     médiane 1 409 → **1 408** (calcul à la main : 1 195, 1 347, 1 406, 1 409, 1 467, 1 571 → (1 406 + 1 409) / 2),
     avertissement « Échantillon faible : 6 vente(s) », manque « Évolution des prix (ancien, maisons) : … » ;
  4. « bloc » : `prixM2 = e.reference.ancien.mediane` (au lieu de `segments.ancien`), + `typeReference`, liste des
     segments `['ancien', 'neuf', 'ancien:Appartement', 'ancien:Maison', 'neuf:Appartement']`.
- `dvf-comparables-v1/handler.test.ts` : `stats` comparées à `etude.reference.ancien` (au lieu de `segments.ancien`) ;
  `evolution_pct` = null si l'évolution est indicative.
- `copilot-chat/agent/marche1-chat.test.ts` : référence du prix `#parType.ancien.Appartement.mediane` ; segments totaux
  filtrés (`!typeBien`).
- `src/spaces/copilot/rendu/export/etudeMarche.test.ts` : référence du prix `#parType.ancien.Appartement.mediane`.
Aucun autre test touché ; le golden n'est pas régénéré.

## 8. Branche, worktree, restes
- Commits sur `marche-1` : **5e252190** (code et tests), puis le commit de ce journal. Rien de poussé.
- Worktree Windows mis à jour fichier par fichier (copie puis contrôle SHA-1 contre le commit), index du worktree mis à
  jour hors montage puis recopié. `locked` inchangé.
- Restes VM (suppression interdite) : `/tmp/mk`, `$HOME/marche2/` (mesures avant / après, scripts, résultats de suites,
  copies ESLint).

## 9. Commandes PowerShell (Windows, depuis le worktree)
```powershell
Set-Location C:\Users\maigr\Dev\mimmoza-front-v2-marche
$env:GIT_PAGER = "cat"; git status --short; git log --oneline -3

# 1) Essai réel (Licence Ouverte 2.0) — Ascain, projet collectif (référence = appartements), puis sans type de projet
node --experimental-transform-types --no-warnings supabase/functions/_shared/marche/__outils__/essai-reel.ts 43.3434 -1.6203 1000 --type-projet=collectif (Get-ChildItem C:\Users\maigr\Dev\_dvf-reel\64065-*.csv).FullName
node --experimental-transform-types --no-warnings supabase/functions/_shared/marche/__outils__/essai-reel.ts 43.3434 -1.6203 1000 (Get-ChildItem C:\Users\maigr\Dev\_dvf-reel\64065-*.csv).FullName
#    Lyon 3e et Bayonne
node --experimental-transform-types --no-warnings supabase/functions/_shared/marche/__outils__/essai-reel.ts 45.7580 4.8550 1000 --type-projet=collectif (Get-ChildItem C:\Users\maigr\Dev\_dvf-reel\69383-*.csv).FullName
node --experimental-transform-types --no-warnings supabase/functions/_shared/marche/__outils__/essai-reel.ts 43.4929 -1.4748 1000 --type-projet=collectif (Get-ChildItem C:\Users\maigr\Dev\_dvf-reel\64102-*.csv).FullName

# 2) Tests MARCHE-2 et MARCHE-1
$S = "./supabase/functions/copilot-chat/__outils__/deno-node.mjs"
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/_shared/marche/etudeMarche-reel.test.ts supabase/functions/_shared/marche/marche2-gardes.test.ts supabase/functions/_shared/marche/etudeMarche.test.ts supabase/functions/dvf-comparables-v1/handler.test.ts supabase/functions/copilot-chat/agent/marche1-chat.test.ts evals/copilot/bim17/marche1-banc.test.ts
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/copilot-chat/registre-golden.test.ts
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/etudeMarche.test.ts src/spaces/copilot/rendu/rendu.test.ts
npm test
node --experimental-transform-types --no-warnings --import $S evals/copilot/bim17/banc-agent.ts --a-blanc
node node_modules/typescript/bin/tsc -p supabase/functions/copilot-chat/__outils__/tsc/tsconfig.index.json

# 3) Déploiement (À FAIRE PAR ALBÉ, rien n'a été déployé) — dvf-comparables-v1 2.2.0 ; copilot-chat APRÈS TAILLE-1
npx supabase functions deploy dvf-comparables-v1 --project-ref fwvrqngbafqdaekbdfnm
#    market-study-investisseur-v1 / market-study-promoteur-v1 : prix_m2_neuf passe à null (score Sitadel synthétique −6 points)
npx supabase functions deploy market-study-investisseur-v1 --project-ref fwvrqngbafqdaekbdfnm
npx supabase functions deploy market-study-promoteur-v1 --project-ref fwvrqngbafqdaekbdfnm
```

## 10. Limites connues, reste à faire
1. **VEFA « réputées appartements »** : le type n'est pas déclaré par DVF avant achèvement ; un lot unique Carrez est lu
   comme un appartement (une maison en copropriété horizontale serait mal rangée). Dit dans l'étude.
2. **Prix du neuf DVF = prix signés en VEFA, toutes clientèles** : accession sociale (BRS, PSLA) et ventes à prix
   maîtrisé sont dedans, indiscernables (Bayonne : quelques VEFA Carrez entre 2 640 et 3 000 €/m² ; Lyon 3e : une à
   2 558 €/m²). Médiane robuste, mais à dire au promoteur.
3. Surface **Carrez ≠ surface habitable** (écart faible, le plus souvent de 0 à 3 %) : prix au m² Carrez légèrement plus
   élevé. Source de la surface indiquée vente par vente.
4. Rayon limité à la commune (communes voisines non lues) jusqu'au branchement sur `dvf_mutations` (DVF-IMPORT-1, RPC par
   rayon) ; le moteur est prêt (`etudeDepuisVentes`).
5. `get_etude_marche` : séparation neuf / ancien et par type à brancher sur `dvf_mutations`.
6. Banc réel M01-M03 avec le modèle ; essai dans le navigateur (composant, export) ; déploiements.

## 11. Récapitulatif pour Codex (autonome)

```
CONTEXTE — Mimmoza (SaaS immobilier, React/Vite + Edge Functions Supabase Deno). Lot MARCHE-2 du 02/12/2026 : corrections
de l'étude de marché DVF (lot MARCHE-1) après un premier essai sur DVF RÉELLES (geo-dvf Etalab, Licence Ouverte 2.0 :
Ascain 64065, Lyon 3e 69383, Bayonne 64102, 2021-2025). Branche marche-1, worktree C:\Users\maigr\Dev\mimmoza-front-v2-marche,
commit 5e252190 (+ journal). Rien de poussé, déployé, ni écrit en base. Aucune table créée.

MOTEUR supabase/functions/_shared/marche/etudeMarche.ts (pur ; version marche-2/v1)
- Période ancrée sur la DERNIÈRE DATE DES DONNÉES (max date_mutation lue, ou p.finDonnees), plus sur la date du jour ;
  libellé « 1 km, 24 mois, ventes du 23/12/2023 au 22/12/2025 » ; champ decalage + avertissement « les DVF s'arrêtent au … ».
- Neuf : VEFA sans AUCUN local déclaré et un seul lot Carrez (lot1..lot5_surface_carrez) → vente neuf, surface Carrez,
  typeDeclare=false (réputée appartement) ; plusieurs lots Carrez → vente groupée (exclue, non ventilable) ; aucun → sans
  surface. Garde-fous Carrez : < 9 m² ou < 1 500 €/m² écartée. surfacesNeuf documente la part Carrez.
- Types séparés : parType.{ancien,neuf}.{Appartement,Maison} ; reference.type = typeBien (filtre) ou typeProjet
  (collectif → Appartement, individuel → Maison) ou type majoritaire de l'ancien. Élargissement proposé par type (< 10).
- Aberrants : dans le périmètre retenu, par segment × type, dès 10 ventes, 3 écarts interquartiles sur log(prix/m²) ;
  detailExclusions justifie chaque écart ; exclusions = périmètre retenu (exclusionsCommune = toutes lignes).
- Évolution par type (evolutionParType), 12 vs 12 mois de données ; < 5 ventes → non calculée ; < 20 → indicatif.
- Entrée indépendante de la source : etudeDepuisVentes({ ventes, ecartees, finDonnees }, p).
CONTRAT / RELAIS : blocs.ts SegmentEtude.typeBien?, BlocEtudeMarche.typeReference?, evolution.periode ≤ 160 ;
blocEtudeMarche.ts prixM2 = parType.ancien[typeReference] ; etudePourChat relaie decalage, reference, parType,
surfacesNeuf, evolutionParType, 10 exclusions. Graphe copilot-chat : +3 481 octets (moteur hors graphe).
dvf-comparables-v1 2.2.0 (handler.ts) : 12 mois de plus lus ; stats = ancien du type de référence ; evolution_pct null si
indicative ; cache dvfc3.
market-study-investisseur-v1 / market-study-promoteur-v1 : prix_m2_neuf = null + prix_m2_neuf_statut 'absent_non_estime'
(était médiane × 1,2) ; seul lecteur : sitadelPredictive.service.ts (score synthétique −6 points).
copilot-chat/index.ts summarizeMarketStudy : marche_dvf.segments = 'neuf_et_ancien_melanges' + avertissement.
FRONT : EtudeMarche.tsx et etudeMarcheDocument.ts affichent les médianes par type (référence, autre type, neuf du type).
OUTIL : supabase/functions/_shared/marche/__outils__/essai-reel.ts <lat> <lon> <rayon_m> [--type-projet=collectif]
  [--type=Appartement] [--aujourdhui=AAAA-MM-JJ] <csv...>.
TESTS AJOUTÉS : _shared/marche/etudeMarche-reel.test.ts (9, extraits réels __fixtures__/reel/*.csv, provenance dans
__fixtures__/dvf-reel.ts), _shared/marche/marche2-gardes.test.ts (2), handler.test.ts (+1). Tests modifiés (règle
changée) : etudeMarche.test.ts, handler.test.ts, marche1-chat.test.ts, rendu/export/etudeMarche.test.ts (journal § 7).
RÉSULTATS (VM) : Deno 148 fichiers 1 217 / 11 (anciens PGlite/unpdf) ; golden 17/17 sans régénération ; npm test
1 447 / 0 ; bancs 15/15 ; banc à blanc 26 joués (anciens 2/23 + M01-M03) ; tsc index.ts 0, serveur 0, front 0 ;
ESLint 0 nouvelle erreur.
MESURES RÉELLES (1 km) : Ascain appart. 17 ventes 4 458 €/m², maisons 26 / 4 760, neuf absent, aberrants 18 → 1 ;
Lyon 3e appart. 1 128 / 4 602, neuf 9 / 6 844 (dont 2 Carrez) ; Bayonne appart. 557 / 4 112, neuf 1 → proposé 2 km 84 / 4 851.
À FAIRE : déployer dvf-comparables-v1 et les deux market-study ; copilot-chat après TAILLE-1 ; brancher dvf_mutations
(DVF-IMPORT-1 : rayon multi-communes, get_etude_marche neuf / ancien) ; banc réel M01-M03 ; essai navigateur.
```
