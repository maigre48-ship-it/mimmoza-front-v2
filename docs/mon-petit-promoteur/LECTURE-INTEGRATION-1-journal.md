# LECTURE-INTEGRATION-1 — intégration des lots de lecture des plans (12, 13, 14, 17A, 18, 19, corpus) — journal

Date : 09/12/2026. Studio : branche `lecture-integration-1` depuis `mpp-integration-16` (**a7af9e4**). Site : branche
`lecture-integration-site-1` depuis `lecture-plans-22b` (**36410d14**). Proposition de contrat : branche Studio séparée
`lecture-contrat-1` (journal `LECTURE-CONTRAT-1-journal.md`, NON fusionnée ici). Clones de la VM `/tmp/li1` et `/tmp/lis1`
(`--shared --no-checkout`, sparse-checkout), branches renvoyées par `git fetch` ; clones supprimés à la fin. Copies de
travail Windows (Studio sur `mpp-projectgraph`, site sur `main`) non touchées ; aucune branche existante modifiée.
Rien poussé, déployé ni migré ; aucun appel payant ; aucun paquet installé. `echange/modeleBatiment.ts` non modifié sur
`lecture-integration-1`. Plans de tiers F1 / F2 / F3 (`C:\Users\maigr\Dev\plans-test`, usage interne) : lus en mémoire,
chiffres seulement.

## 1. Fusions (sans avance rapide, dans l'ordre demandé)

| Ordre | Branche (commit) | Commit de fusion | Fichiers apportés | Conflits |
|---|---|---|---|---|
| 1 | `lecture-corpus-1` (87c328f) | 92dceec | scripts/corpusPlans/*, tests/corpusPlans/* (vérités, dégradés, planchers, banc), journal | **aucun** |
| 2 | `lecture-plans-12` (e21dcca) | 814e7fb | typeFeuille.ts (nouveau), analyser.ts, types.ts, lecturePlans12.test.ts, journal | **aucun** |
| 3 | `lecture-plans-18` (d268fd2) | 08db58c | lecturePlan/hachuresPdf.ts (nouveau), lecturePlan/pdf.ts, lecturePlans18.test.ts, journal | **aucun** |
| 4 | `lecture-plans-17a` (8c3c328) | 212bab4 | lecturePlan/reconnaissance.ts, lecturePlans17a.test.ts, journal | **aucun** |
| 5 | `lecture-plans-14` (6d2e900) | 396b5f8 | contourMaquette.ts (nouveau), versModeleBatiment.ts, versProjectGraph.ts, lecturePlans14.test.ts, journal | **aucun** |
| 6 | `lecture-plans-13` (05b4645) | db3ccb0 | altitudes.ts (nouveau), lecturePlans13.test.ts, journal | **aucun** |
| 7 | `lecture-plans-19` (c33d18f) | f21de3a | masseDxf.ts (nouveau), versModeleMasse.ts (1 ligne), lecturePlans19.test.ts, journal | **aucun** |

Les sept branches partent toutes de a7af9e4 et touchent des fichiers disjoints : aucune ligne en conflit, aucune
résolution manuelle. Les journaux des lots ont été lus (§ « À raccorder » de LP-12, 13, 14, 17A, 18, 19 et défauts du
corpus) ; les raccordements sont au § 2.

Commits suivants sur `lecture-integration-1` :
- **d94d8d7** — raccordements + tests nouveaux + planchers du corpus ;
- **0862a9c** — paquet `paquets/importPlans/importPlans.mjs` régénéré (commit séparé) ;
- puis ce journal.

## 2. Raccordements (AVANT → APRÈS)

### 2.1 LP-19 — plan de masse DXF dans le chat (`src/core/importPlans/analyser.ts`)

`analyserPlan`, cas `'dxf'` — AVANT :
```ts
    case 'dxf': {
      const preps = liste.map((f) => { const d = decoderDxf(f.octets); return preparerDxf(d.texte, f.nom, d); });
      const lignes = [...desaccords, ...preps.flatMap((p) => (p.recensement ? lignesRecensement(p.recensement, p.nomFichier) : []))];
      return planDepuisPages(preps, { ...meta('dxf', f0.libelle), diagnostic: lignes }, o);
    }
```
APRÈS (résumé) :
```ts
    case 'dxf': {
      const decodes = liste.map((f) => ({ f, d: decoderDxf(f.octets) }));
      const masses = decodes.map(({ f, d }) => lirePlanDeMasseDxf(d.texte, f.nom, { reponses, adresse, octets, sha256, description }));
      if (liste.length === 1 && masses[0]) return avecDesaccords(masses[0]);              // un DXF de plan de masse
      if (tous des plans de masse) return avecDesaccords(masses[0]!, [ligne « seul le premier est repris »]);
      // plusieurs fichiers (masse + niveaux, façades…) : lecture ordinaire de TOUS (LP-12 met la masse à part),
      // puis la masse lue par masseDxf.ts est reprise si la lecture ordinaire n'en a pas lu.
      const plan = planDepuisPages(preps, …);
      return pm && !plan.masse && pm.masse ? { ...plan, masse: pm.masse } : plan;
    }
```
Le cas « plusieurs fichiers » garde les plans de masse dans la lecture ordinaire (et non « sortis des preps » comme le
suggérait LP-19 § 7.1) : c'est ce qui garde vert le test LP-12 « 11 DXF du dossier : … 'plan-de-masse' parmi les
feuilles mises à part ».

`analyserDxfTexte` — AVANT : `const p = preparerDxf(texte, nom); return planDepuisPages([p], …)`. APRÈS : `const pm =
lirePlanDeMasseDxf(texte, nom, …); if (pm) return pm;` puis la lecture ordinaire inchangée.

`index.ts` — APRÈS : exports `lirePlanDeMasseDxf, indicesPlanDeMasseDxf, planDepuisBrut, lireBrutMasseDxf` et leurs
types (masseDxf), `classerFeuille, LIBELLE_TYPE_FEUILLE, FeuilleClassee` (typeFeuille), `lireAltitudesVue,
rapprocherNiveaux, AltitudesVue, RapprochementNiveaux` (altitudes).

`dxfTexte.ts` `roleDuCalque` — AVANT : `/LIMITE|PARCELL|PROPRIETE|BOUNDARY|PROPERTY.?LINE/` → limite ;
`/…|ESPACES? VERTS?|…/` → végétation ; BATI → « inconnu ». APRÈS : `PERIMETRE` ajouté à la règle « limite » ;
`ESPACES?[ _-]?VERTS?` ; `/(?:^|[^A-Z])BATI(?:[^A-Z]|$)/` → `dalle` (« BATIMENT » non concerné).

Décisions d'Albé suivies : DXF sans unités → question bloquante (gardée, masseDxf inchangé) ; plan de masse dessinant
des portes → refus (gardé).

### 2.2 LP-13 — altitudes des façades et coupes (`analyser.ts`, `types.ts`, `versModeleBatiment.ts`)

`planDepuisPages`, bloc D15 — AVANT : `lireAltitudesElevations` sur TOUS les textes hors des vues en plan ; hauteur
d'étage du dernier niveau complétée par l'étage du dessous (`dessus || dessous`) ; HSP de la planche reprise.

APRÈS :
```ts
  const feuillesElev = feuilles.filter((f) => pagesAPart.has(f.rang) && (f.classee.type === 'facade' || f.classee.type === 'coupe'));
  const elev15 = lireAltitudesElevations(…);                           // ancien lecteur, gardé comme repli / complément
  if (feuillesElev.length) {
    const vuesElev = feuillesElev.map((f) => lireAltitudesVue({ type, nomVue: titre ?? libellé, metresParUnite: échelle de la page, textes (+ HSP des étiquettes), traits }));
    rap = rapprocherNiveaux(niveaux → { id, libelle, index, natureIndex }, vuesElev);
    // par niveau : altitude (si non « lu »), hauteur d'étage (si non « lue »), HSP seulement si ÉCRITE et la HSP du plan supposée ;
    // complément D15 : altitude / HSP ÉCRITES ailleurs sur la planche (jamais ses hauteurs d'étage).
    elevations = { niveaux (réunis par index), hsp (une seule écrite, sinon null), source } ;  // sortie de forme LP-3 inchangée
  } else { /* repli : bloc D15 d'avant, à l'identique */ }
```
Puis, après les questions :
```ts
  // hauteur du DERNIER niveau non cotée (ni toiture ni plancher haut) → question NON bloquante
  questions.push({ id: 'q-hauteur-dernier-niveau', cle: 'hauteur-sous-plafond', priorite: 'utile', … });
```
et dans le `PlanReconnu` : `...(rap?.hauteursNiveaux ? { hauteursNiveauxLues: { valeurs, source } } : {})`.

`types.ts` — APRÈS (facultatif) : `PlanReconnu.hauteursNiveauxLues?: { valeurs: readonly number[]; source: string } | null`.

`versModeleBatiment.ts` — AVANT : `const he = ref.hauteurEtage;`. APRÈS : si la hauteur d'étage du niveau de référence
est SUPPOSÉE et que toutes les hauteurs lues sont égales, la maquette prend cette hauteur (nature « déduit », note
« Hauteur d'étage x m lue sur les façades / coupes (au lieu de y m supposée) ») — recommandation LP-13 § 6
(`hauteurEtageCommune`) tant que `hauteursNiveaux` n'est pas au contrat.

Choix et écarts à la recommandation (mesurés) :
- **`volume.hauteursNiveaux` NON posé** : le champ n'existe pas dans a7af9e4 (il est sur `c2-hauteurs-niveaux-1`,
  411bc08). `hauteursNiveauxLues` est au format de ce champ ; à brancher dans `versModeleBatiment` après la fusion de
  HAUTEURS-NIVEAUX-1 (`volume.hauteursNiveaux = plan.hauteursNiveauxLues?.valeurs`).
- **Nombre de niveaux lu sur les coupes NON repris** : essayé (`rap.nombreNiveaux` « exact » avant l'hypothèse), il fait
  lire **4** niveaux au dossier R+2 généré : la dalle de toiture-terrasse cotée « +8,40 » y est prise pour un 4ᵉ
  plancher (limite de LP-13 sur les toits-terrasses). Retiré ; le nombre de niveaux vient des plans comme avant.
- **Repli D15** gardé pour les planches sans feuille classée façade / coupe (F2 seul, planche LP-3 à trois cadres) ;
  **complément D15** (altitude / HSP écrites hors feuille façade-coupe) nécessaire au test LP-3 « HSP 2,70 écrite dans
  un autre cadre » ; il ne reprend jamais les hauteurs d'étage du lecteur D15.
- Clé de question : `hauteur-sous-plafond` (aucune clé « hauteur d'étage » dans `CleQuestion`, et le site contrôle
  cette liste) ; la réponse n'a pas encore de clé dans `ReponsesUtilisateur` : la question informe et demande.

### 2.3 LP-18 + LP-12 — coupes hachurées du générateur

Aucun code nouveau : les deux lots fusionnés suffisent. Mesuré : dossier R+2 complet en PDF (12 pages) → **3 niveaux**
(RDC, R+1, R+2 lus sur les titres), 56/56 pièces (18 / 19 / 19), emprises 288 / 288 / 288 m², 20 incertitudes,
9 questions (AVANT a7af9e4 : 8 niveaux dont 5 supposés, 31/56, 73,5 / 169,6 / 77,9 m², 101 incertitudes, 85 questions).
Les pages de coupe (poché reconstruit par LP-18) sont classées `coupe` par LP-12. Test : `lecturePlans12` (PDF du
dossier : 3 niveaux, types des 11 feuilles) vert.

### 2.4 LP-14 — tolérance 1 m, un seul volume

Décision d'Albé (« 1 m, un volume ») = comportement par défaut de LP-14 (`strategie: 'auto'` : simplification jusqu'à
1 m avant tout découpage). Aucun changement. F2 : 1 volume, 64 sommets.

### 2.5 Défauts du corpus sans lot — annotations techniques et étiquettes abrégées

Fichier où les étiquettes sont lues : `src/core/importPlans/analyser.ts` (`etiquettes()` → `estNom`, et `piece()` qui
nomme la pièce) ; les deux tables nommées sont dans `src/core/lecturePlan/textes.ts` (à côté de `estLibelle`).

`estNom` — AVANT : `estLibelle(t) && !lireLibelleNiveau(t) && !TITRE_VUE.test(t) && !estCodeLocal(t)`.
APRÈS : `… && !annotationTechnique(t.contenu)`.

`ANNOTATIONS_TECHNIQUES` (liste nommée, fermée) : repère de menuiserie `^(F|FE|PF|PE|PG|PI|P|B|CF)\s?\d{1,3}[a-z]?$` ;
gaine `GT|GTL|GAINE` ; ventilation `C?VMC( GT)?` ; réseaux et équipements `EF|ECS|EU|EV|EP|AEP|PAC|TGBT|CPT|R.EU|R.EP`
(Ø facultatif) ; étiquette de logement `^LOGT` ; sigle de surface sans valeur `SHAB|SDP|SU|SHON|SHOB`. Le suffixe de
statut du dessin « (s) » / « (e) » est retiré avant comparaison.

`piece()` — AVANT : nom = texte lu tel quel (« WC. », « Rang. »). APRÈS : `nomAbrege` (table `ABREVIATIONS_PIECES`,
forme « 1 à 4 lettres + point » ou « SdB / SdE ») : un seul nom possible → nom complet, nature **déduit**, source
« étiquette abrégée « Rang. » lue … ; nom complet par la table des abréviations » ; plusieurs (« Sall. » : salle de bain
ou salle d'eau ; « Séjo. » : séjour ou séjour / cuisine) → l'abréviation reste, et la source le dit. Un nom D7a qui
n'est qu'une annotation technique n'est plus retenu.

## 3. Mesures AVANT (a7af9e4) / APRÈS (lecture-integration-1)

### 3.1 Banc LECTURE-CORPUS-1 (23 cas)

AVANT = planchers du 09/12 (mesurés sur a7af9e4 par LECTURE-CORPUS-1) ; APRÈS = banc (`scripts/corpusPlans/banc.ts`,
`mesurer`) rejoué sur cette branche, fichiers générés une fois (cache /tmp) puis relus.

| Cas | Statut | Pièces trouvées | Fermées | Étiq. justes | Ouv. façade lues / vraies | Niveaux | Emprise RDC lue / vraie |
|---|---|---|---|---|---|---|---|
| C01 | partiel | 12 / 12 | 7 | 12 | 9 / 9 | justes | 104,57 → **105,34** / 147,29 |
| C02 | partiel | 2 → **12** / 12 | 2 → **7** | 2 → **12** | 7 → **6** / 9 | FAUX [0] → **justes** | 42 → **105,35** / 147,29 |
| C03 | partiel → **exploitable** | 2 → **9** / 12 | 0 → **8** | 2 → **9** | 8 → **11** / 10 | FAUX [0] → **justes** | 9,52 → **96,58** / 147,43 |
| C04 | partiel | 56 / 56 | 33 | 56 | 36 → **22** / 22 | justes | 288 / 288 |
| C05 | partiel | 56 / 56 | 33 | 56 | 36 → **22** / 22 | justes | 288 / 288 |
| C06 | partiel | 24 → **56** / 56 | 12 → **38** | 22 → **56** | 37 → **20** / 22 | justes | 73,24 → **288** / 288 |
| C07 | partiel | 32 → **56** / 56 | 20 → **38** | 30 → **56** | 44 → **16** / 22 | justes | 71,39 → **288** / 288 |
| C08 | partiel | 194 / 194 | 130 | 183 → **184** | 87 → **102** / 102 | FAUX [0, 4, 4, 4, 4] → **justes** | 592,65 → **595** / 595 |
| C09 | partiel | 78 → **194** / 194 | 70 → **130** | 62 → **184** | 129 → **99** / 102 | justes | 204,67 → **595** / 595 |
| C10 | partiel | 12 / 16 | 11 → **12** | 11 | 16 / 20 | FAUX [1, 1] → **justes** | 37,71 / 108 |
| C11 | partiel | 13 → **16** / 16 | 12 → **15** | 13 | 20 / 20 | justes | 108 / 108 |
| C12 | partiel | 12 / 12 | 8 | 12 | 8 / n.c. | FAUX [4, 4] → **FAUX [0, 1]** | 66,77 / — |
| C13 | partiel → **exploitable** | 7 → **10** / 16 | 6 → **10** | 7 | 20 / 20 | justes | 108 / 108 |
| C14 | partiel | 166 → **195** / 205 | 123 → **152** | 157 → **165** | 116 → **112** / 112 | justes | 420 / 420 |
| C15 | partiel | 166 → **195** / 205 | 123 → **152** | 157 → **155** | 112 / 112 | FAUX [0, 4, 4, 4, 4] → **justes** | 420 / 420 |
| C16 | partiel | 6 / 6 | 5 | 6 | 10 / 10 | justes | 140 / 140 |
| C17 | partiel | 5 / 12 | 3 | 0 | 3 / n.c. | FAUX [4] | 58,32 → **58,33** / — |
| D01 | non-exploitable | 0 / 56 | 0 | 0 | 0 / 22 | FAUX [] | — / 288 |
| D02 | non-exploitable | 0 / 56 | 0 | 0 | 0 / 22 | FAUX [] | — / 288 |
| D03 | partiel | 24 → **56** / 56 | 12 → **38** | 22 → **56** | 37 → **20** / 22 | justes | 73,24 → **288** / 288 |
| D04 | partiel | 31 → **56** / 56 | 19 → **38** | 29 → **56** | 33 → **20** / 22 | justes | 73,53 → **288** / 288 |
| D05 | non-exploitable | 0 / 12 | 0 | 0 | 0 / 9 | FAUX [] | — / 147,29 |
| D06 | non-exploitable | 0 / 11 | 0 | 0 | 0 / 8 | FAUX [] | — / 147,29 |

Totaux (23 cas) : pièces trouvées **898 → 1 208** / 1 383 ; fermées **629 → 857** ; étiquettes justes **839 → 1 106** ;
niveaux justes **12 → 17** cas. Raster (D01, D02, D05, D06) : inchangé (non lu, attendu). Seuls reculs : C02 ouvertures
de façade 7 → 6 (vraies 9) et C15 étiquettes justes 157 → 155 (voir § 5 et § 7).

### 3.2 Plans de tiers (outil `lecture-audit-2/outils/mesurer.mjs`, copie /tmp, chemin du paquet en variable)

AVANT = paquet versionné de a7af9e4 (reconstruit à l'identique, sha256 53c7c5bc…) ; APRÈS = paquet de cette branche.

| Planche | AVANT (a7af9e4) | APRÈS |
|---|---|---|
| **F1** plan de masse A1 | exploitable, `a4f53e00` ; 1/500 ; emprises 3 199 / 2 254 / 239 / 125 / 103 / 51 ; 47 espaces (40 contours), 81 locaux (79) ; 3 incertitudes, 7 questions ; 6 volumes | **mêmes comptes** ; `4a2e2a34` (seuls changent des avertissements de reconnaissance de LP-17A et la couverture 0,73 → 0,81) |
| **F2** panneau A0-4 (R+2) | partiel, `4d33add5` ; 522 murs, 133 ouvertures (26 / 14 / 93), 92 en façade ; 124 pièces, 114 contours, 95 nommées ; 78/78 surfaces écrites à ± 10 % ; HSP 2,50 supposée ; **maquette refusée** (445 sommets) | partiel, `7398f14e` ; 534 murs, 134 ouvertures (26 / 14 / 94), 92 en façade ; 123 pièces, 113 contours, 95 nommées ; **78/78** ; HSP 2,50 supposée (rien d'écrit sur F2) ; **maquette : 1 volume** (64 sommets, LP-14) |
| **F3** panneau A0-5 (façades, coupes) | « exploitable » par erreur : faux plan de masse de 11 emprises ; `elevations` = **0** | non exploitable (feuille « coupe », avec façade et perspective) + question « joindre les plans de niveau » ; `elevations` = **3** (RDC ±0,00, R+1 +4,40, R+2 +8,80) ; `hauteursNiveauxLues` [4,40 ; 4,40] |
| **F2 + F3** déposés ensemble | — (F2 : R+2, étage 2,70 supposé, maquette refusée) | R+2 **altitude +8,80 lue** (rapprochée par le nom) ; hauteurs lues [4,40 ; 4,40] ; HSP **non inventée** (2,50 supposée, question q-hsp gardée) ; hauteur du R+2 non cotée → **question utile** `q-hauteur-dernier-niveau` ; maquette 1 volume à **4,40 m** d'étage (déduit) |

Temps (VM chargée) : F2 14,3 s → 15,1 à 17,7 s CPU ; F3 11,8 → 12,6 à 13,2 s.

### 3.3 Autres fichiers du dépôt (mesurer.mjs)

| Fichier | AVANT | APRÈS |
|---|---|---|
| `quartier-exemple.dxf` (vérité : 11 bâtiments, 3 520 m²) | non exploitable, 0 emprise | **exploitable**, 11 emprises (600 … 144 = 3 520 m²), maquette 11 volumes |
| Masse DXF du dossier VIS-44 | non exploitable | **exploitable**, 1 emprise 288 m² (test) |
| Dossier R+2 généré, 11 DXF ensemble | 10 niveaux (7 supposés) | **3 niveaux** ; hauteurs lues [2,80 ; 2,80 ; 2,80] ; masse du DXF de masse reprise |
| Dossier R+2 généré, PDF 12 pages | 8 niveaux, 31/56, 101 inc., 85 q. | **3 niveaux, 56/56, emprises 288 × 3, 20 inc., 9 q.** |
| `maison-hexagonale.pdf` (PCMI, 13 planches) | 2 niveaux « supposés » (garage), 2 pièces, 43 inc., 45 q. | 2 niveaux lus **RDC + RDC** (plan et plan PMR du RDC : doublon connu de LP-12), 20 pièces, 10 inc., 10 q. |
| `maison-hexagonale-pmr-plan-rdc.dxf` | maquette refusée (80 sommets) | maquette construite (LP-14) |
| `maison-hexagonale-coupe-aa.dxf` | « RDC supposé », 8 pièces, maquette fausse | 0 niveau, non exploitable, pas de maquette |
| `mimmoza-vis59-r4-plan.dxf` | 15 pièces, emprise 592,65 | 15 pièces, emprise 595 (LP-17A), 13 questions (12) |

## 4. Barème de AUDIT-LECTURE-2 recalculé (même grille, mêmes critères ; un critère vaut ses points s'il est tenu sur
tout le corpus disponible qui le concerne — corpus LECTURE-CORPUS-1 compris)

| Critère | AVANT | APRÈS | Preuve |
|---|---|---|---|
| A1 PDF vectoriel lu (3) / A2 DXF lu (3) | 3 / 3 | 3 / 3 | § 3 |
| A3 DWG (3) / A4 scan (1) | 0 / 0 | 0 / 0 | inchangé |
| B1 plan de niveau (2) / B2 masse PDF (2) | 2 / 2 | 2 / 2 | |
| **B3 plan de masse DXF reconnu (2)** | 0 | **2** | quartier 11/11, masse VIS-44 288 m², par `analyserPlan` |
| **B4 façades, coupes, toitures, perspectives classées (3)** | 0 | **3** | F3 classée coupe (plus de faux plan de masse) ; dossier R+2 3 niveaux (PDF et DXF) ; coupe de la maison : 0 niveau |
| B5 vues d'une planche réelle séparées (1) | 0 | 0 | inchangé |
| C1 (4) / C2 (2) | 4 / 2 | 4 / 2 | |
| D1 niveau du plan (3) | 3 | 3 | |
| **D2 altitudes et HSP des coupes / façades lues et rattachées (3)** | 0 | **3** | F3 ±0,00 / +4,40 / +8,80 ; F2 + F3 : R+2 à +8,80 par le nom ; coupes Studio 0 / 2,80 / 5,60 ; HSP lue quand elle est écrite (test), jamais déduite |
| D3 niveaux par bâtiment (2) | 2 | 2 | |
| D4 aucun niveau inventé, dossier complet (2) | 0 | **0** | dossier R+2 : tenu (3) ; **maison PCMI : RDC lu deux fois** (plan + plan PMR) |
| E1 (3) | 3 | 3 | |
| **E2 emprise juste sur PDF (3)** | 0 | **3** | dossier PDF 288 / 288 / 288 (C06, C07, D03, D04) |
| E3 cloisons alignées (2) / E4 (2) | 0 / 2 | 0 / 2 | règle LP-17A écrite mais désactivée |
| F1 (3) / F2 (2) / F3 (3) | 3 / 2 / 3 | 3 / 2 / 3 | F2 78/78, F1 inchangé, DXF 56/56 |
| F4 PDF Studio ≥ 95 % (3) | 0 | **0** | 56/56 sur le dossier de l'audit, mais C03 9/12, C13 10/16, C17 5/12 |
| F5 maison ≥ 95 % (1) | 0 | 0 | C01, C02 12/12 ; C03 9/12 ; R+1 PMR non exploitable |
| G1 (3) / G2 (3) / G3 (2) | 3 / 0 / 0 | 3 / 0 / 0 | |
| H1 (3) | 3 | 3 | |
| H2 fenêtres / portes-fenêtres typées (2) | 0 | **0** | VIS-44 DXF 16/16 et 6/6 (LP-17A), mais fenêtres d'étage en PDF 1/200 (C09) et maison PDF (C02) |
| H3 / H4 | 0 / 0 | 0 / 0 | C08 : 328 ouvertures lues pour 265 |
| I1 (3) / I2 (2) / I3–I5 | 3 / 2 / 0 | 3 / 2 / 0 | inchangé |
| J1 (2) | 2 | 2 | |
| **J2 maquette d'un plan de niveau réel (3)** | 0 | **3** | F2 : 1 volume ; maison PMR RDC : maquette |
| J3 (2) / J4 (3) | 0 / 0 | 0 / 0 | intérieur transmis au ProjectGraph, aucun consommateur ; contrat : `lecture-contrat-1` |
| K1–K4 (6) | 0 | 0 | rien déployé |
| **Total** | **47** | **61** | |

**Nouveau chiffre : 61 / 100** (47 → 61 : B3 + 2, B4 + 3, D2 + 3, E2 + 3, J2 + 3). Sans D2 (si l'on exige la HSP lue sur
un plan de tiers, F3 n'en écrivant pas) : 58. Prochains points à portée : K1 (déployer ce paquet, + 2), D4 (doublon de
RDC de la maison, + 2), F4 / H2 (PDF au 1/200 et maison en PDF).

## 5. Tests exacts (VM, vitest 2.1.9, configuration minimale hors dépôt, cacheDir /tmp)

Studio `lecture-integration-1` :

| Fichier | Résultat |
|---|---|
| NOUVEAU `tests/importPlans/lectureIntegration1.test.ts` | **12/12** |
| lecturePlans2 / 3 / 4 / 5 / 6 / 7 / 8 | 14/14, 7/7, 7/7, 9/9, 5/5, 10/10, 8/8 |
| lecturePlans9 / 10 / 11 | 10/10, 8/8, 8/8 |
| lecturePlans12 | 9/9 + 1 sauté (F3 sans `PLANS_TEST_DOSSIER`) |
| lecturePlans13 / 14 / 18 | 12/12, 14/14, 5/5 |
| lecturePlans17a | 7/7 + 1 sauté (F2 sans `LP17A_F2`) |
| **lecturePlans19** | **12/14 : 1 échec + 1 sauté (F1)** — l'échec est le test « AVANT (inchangé, à raccorder) : la lecture ordinaire du même fichier reste non exploitable », qui décrit l'état d'AVANT le raccordement décidé ; NON modifié (§ 7, décision 1) |
| relecturePlans2, importPlansAllerRetour, importPlansLecteur, importPlansReconnaissance | 8/8, 8/8, 10/10, 5/5 |
| tests/importPlans.test.ts | 58/58 |
| tests/lecturePlan/lecturePlanD7a, lecturePlanOcr | 29/29, 1 sauté (comme avant) |
| **tests/corpusPlans/lectureCorpus.test.ts** (planchers relevés) | **21/23** : échecs **C02** (ouvertures de façade : 6, plancher 7, vraies 9) et **C15** (étiquettes justes : 155, plancher 157) — planchers NON abaissés (§ 7, décisions 2 et 3). Passé avec `CORPUS_PLANS_DOSSIER` (fichiers générés une fois par le générateur inchangé de a7af9e4) |
| tests/modeleBatiment, tests/mppProjectGraphV2Adaptateurs | 10/10, 8/8 |
| tests/moteur/moteurAnalysePlan (`--testTimeout=60000`) | 8/8 |

`tsc` ciblé (configuration hors dépôt = `tsconfig.app.json`, `include` vidé) : `src/core/importPlans/index.ts` +
`src/core/lecturePlan/index.ts` (et tout ce qu'ils importent) : **0 erreur**. Les fichiers de test (`tests/importPlans`,
`tests/corpusPlans`) : le contrôle dépasse 170 s dans la VM (lecture du node_modules monté) — à lancer sous Windows (§ 9).

Assertions modifiées (autorisées le 09/12) : `tests/corpusPlans/lectureCorpus.test.ts`, table de rang —
AVANT `['exception', 'non-exploitable', 'partiel', 'complet']` → APRÈS `['exception', 'non-exploitable', 'partiel',
'exploitable', 'complet']`. `tests/corpusPlans/planchers.json`, planchers RELEVÉS aux valeurs mesurées APRÈS (champs
contrôlés ; les champs d'information — pièces lues, noms, contours — suivent la mesure) :

| Cas | AVANT → APRÈS |
|---|---|
| C01 | empriseLueM2 104,57 → 105,34 |
| C02 | piecesTrouvees 2 → 12 ; piecesFermees 2 → 7 ; etiquettesJustes 2 → 12 ; niveauxJustes faux → vrai ; empriseLueM2 42 → 105,35 (ouverturesLuesFacade **gardé à 7**) |
| C03 | statut partiel → exploitable ; 2 → 9 ; 0 → 8 ; 2 → 9 ; niveauxJustes faux → vrai ; ouverturesLuesFacade 8 → 11 (vraies 10) ; empriseLueM2 9,52 → 96,58 |
| C04, C05 | ouverturesLuesFacade 36 → 22 (vraies 22) |
| C06 | 24 → 56 ; 12 → 38 ; 22 → 56 ; ecartSurfaceMax 2,25 → 0 ; ouverturesLuesFacade 37 → 20 ; empriseLueM2 73,24 → 288 |
| C07 | 32 → 56 ; 20 → 38 ; 30 → 56 ; ecartSurfaceMax 12,6 → 0 ; ouverturesLuesFacade 44 → 16 ; empriseLueM2 71,39 → 288 |
| C08 | etiquettesJustes 183 → 184 ; niveauxJustes faux → vrai ; ouverturesLuesFacade 87 → 102 ; empriseLueM2 592,65 → 595 |
| C09 | 78 → 194 ; 70 → 130 ; 62 → 184 ; ecartSurfaceMax 29,68 → 33,51 (autre nombre de pièces) ; **ouverturesLuesFacade 129 → 99, fixé à la valeur APRÈS** (129 comptées sur un contour faux) — **à améliorer : fenêtres d'étage en PDF au 1/200** ; empriseLueM2 204,67 → 595 |
| C10 | piecesFermees 11 → 12 ; niveauxJustes faux → vrai |
| C11 | 13 → 16 ; 12 → 15 ; ecartSurfaceMax 0 → 1,75 (autre nombre de pièces) |
| C13 | statut partiel → exploitable ; 7 → 10 ; 6 → 10 ; ecartSurfaceMax 0 → 1,75 (autre nombre de pièces) |
| C14 | 166 → 195 ; 123 → 152 ; 157 → 165 ; ecartSurfaceMax 1,68 → 1,45 ; ouverturesLuesFacade 116 → 112 (vraies 112) |
| C15 | 166 → 195 ; 123 → 152 ; ecartSurfaceMax 2,27 → 1,68 ; niveauxJustes faux → vrai (etiquettesJustes **gardé à 157**) |
| D03 | 24 → 56 ; 12 → 38 ; 22 → 56 ; ecartSurfaceMax 2,25 → 0 ; ouverturesLuesFacade 37 → 20 ; empriseLueM2 73,24 → 288 |
| D04 | 31 → 56 ; 19 → 38 ; 29 → 56 ; ecartSurfaceMax 12,6 → 0 ; ouverturesLuesFacade 33 → 20 ; empriseLueM2 73,53 → 288 |

(Les écarts de surface ne sont contrôlés par le test que si le nombre de pièces trouvées est égal au plancher.) Une clé
`"//LECTURE-INTEGRATION-1"` dit ces règles dans le fichier.

Site `lecture-integration-site-1` (VM ; Edge : `node --experimental-transform-types --import
./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test` ; front : `ESBUILD_MODULE=<esbuild Linux> node
--import ./scripts/crochets-tests.mjs --test`) — aucune assertion modifiée :

| Fichier | Résultat |
|---|---|
| NOUVEAU import-plans-v1/tests/lecture-integration-1.test.ts | **2/2** |
| import-plans-v1 : import-plans, import-plans-corrections, import-plans-moteur | 3/3, 3/3, 4/4 |
| import-plans-v1 : integration7-corrections-navigateur, lecture-navigateur, lecture-plans-22, lecture-plans-22b | 2/2, 7/7, 8/8, 4/4 |
| relire-plan-v1 : relire-plan, relire-plan-v2, relire-plan-memoire, corrections-planche-lourde | 7/7, 4/4, 3/3, 2/2 |
| _shared/plans : relecture, relecture-v2 | 12/12, 10/10 |
| front : lecturePlanNavigateur, lecturePlans22, piecesJointesLogique | 6/6, 3/3, 8/8 |
| front : rendu/relecturePlan, relecturePlan2, relecturePlan16 | 6/6, 7/7, 4/4 |
| front : composants/RelecturePlan, RelecturePlan2, RelecturePlan16 | 2/2, 3/3, 2/2 |
| src/lib/copiesStudio/copiesStudio.test.ts (empreintes) | 3/3 |

`tsc` site (options de `copilot-chat/__outils__/tsc/tsconfig.index.json`, fichiers : `deno-globals.d.ts`,
`import-plans-v1/index.ts`, `import-plans-v1/handler.ts`, `relire-plan-v1/index.ts`, `_shared/plansNavigateur/contrat.ts`,
le test nouveau) : **0 erreur** ; AVANT (déclaration d'origine) : `import-plans-v1/index.ts(80,39): error TS2339:
Property 'getPage' does not exist on type '{ numPages: number; }'`. Taille téléversée de import-plans-v1 :
3 422 959 o (marge 4 000 000) ; relire-plan-v1 : 175 909 o.

## 6. Paquet et site

- Paquet `paquets/importPlans/importPlans.mjs` : **3 158 807 o, sha256 `2983729b1bea3c7ed367f19975966d819631c68436551d7c5a70ea4a1138a92f`**, 464 modules
  (AVANT 3 012 543 o, `53c7c5bc…`, 457) ; `LICENCES-TIERS.txt` inchangé. Produit par `construirePaquet()` de
  `scripts/paquet-import-plans.mjs` (esbuild 0.21.5 du dépôt, binaire Linux), chemins `node_modules` des commentaires
  ramenés à la forme `../mimmozia-studio/node_modules/` du paquet versionné : refait sur a7af9e4, la même méthode redonne
  À L'OCTET le paquet versionné `53c7c5bc…`. `--verifier` se lance donc depuis un dossier voisin de `mimmozia-studio`
  dont `node_modules` est une jonction (comme LP-11).
- Site : `node scripts/synchroniser-copies-site.mjs <site>` du Studio → 1 fichier mis à jour (le paquet), 0 écart,
  `docs/copies-studio/EMPREINTES.json` réécrit (`commitStudio` 0862a9c). `_shared/plansNavigateur/contrat.ts`
  (`erreursPlanReconnu`) : la planche d'un plan de masse est contrôlée (type, page, **`denominateur` nul ou nombre**,
  indices) et `hauteursNiveauxLues` aussi (valeurs 0–20 m) ; `deno-globals.d.ts` complète `npm:unpdf@1.4.0`
  (`getDocumentProxy → getPage → getTextContent`). Site : commit **8a458a15**.
- À redéployer (par Albé, rien n'est fait ici) : Edge **import-plans-v1** (paquet + contrat) ; le **front** (contrat de
  lecture navigateur partagé, Worker qui embarque le paquet).

## 7. Limites et décisions restantes (pour Albé)

1. **Test LP-19 « AVANT (inchangé, à raccorder) »** (`tests/importPlans/lecturePlans19.test.ts`, l. 140-144) : il affirme
   que la lecture ordinaire de `quartier-exemple.dxf` reste « non exploitable » — c'est l'état d'avant le raccordement
   que vous avez décidé. Je ne l'ai pas modifié (non autorisé). Proposition AVANT → APRÈS :
   `expect(p.statut).toBe('non-exploitable'); expect(p.masse ?? null).toBeNull();` →
   `expect(p.statut).toBe('exploitable'); expect(p.masse?.planche?.type).toBe('plan-de-masse');`. Oui / non ?
2. **C02, ouvertures de façade 7 → 6 (vraies 9)** : la maison en PDF passe de 2 à 12 pièces et de 1 à 2 niveaux justes,
   mais LP-18 (poché reconstruit) et LP-17A (doublages, appariement) ensemble laissent « 6 interruption(s) de mur sans
   ouverture » au RDC (le DXF du même plan, C01, en lit 9/9). Les 7 d'AVANT étaient comptées sur un seul niveau, garage
   seul, emprise 42 m². Même cas que C09 : fixer le plancher à 6 avec la note « à améliorer : menuiseries de la maison
   en PDF », ou le garder à 7 jusqu'à un lot de correction ? (Le test échoue tant que rien n'est décidé.)
3. **C15, étiquettes justes 157 → 155** : effet du banc, pas de la lecture. Les étiquettes abrégées sans surface écrite
   (« Entr. », « Rang. ») deviennent des pièces « Entrée » / « Rangement » (trouvées 166 → 195, fermées 123 → 152) ;
   l'appariement du banc (par nom, puis surface la plus proche, dans l'ordre de la vérité) leur donne alors deux vérités
   qui prenaient avant une pièce à surface écrite exacte d'un autre niveau. Choix : plancher 155, ou appariement du banc
   « surface écrite exacte d'abord » (`scripts/corpusPlans/banc.ts`, à remesurer AVANT / APRÈS).
4. **Hauteurs** : `volume.hauteursNiveaux` à poser dans `versModeleBatiment` après la fusion de HAUTEURS-NIVEAUX-1
   (`c2-hauteurs-niveaux-1`) ; la question `q-hauteur-dernier-niveau` n'a pas encore de clé de réponse
   (`ReponsesUtilisateur`) ni de choix dans la carte du site ; nombre de niveaux des coupes non repris (toit-terrasse
   coté lu comme un plancher : à corriger dans `altitudes.ts`).
5. **Contrat** (`lecture-contrat-1`) : à proposer à l'autre conversation ; défaut 64 ou 256 sommets pour un plan importé.
6. Restent ouverts (inchangés) : doublon de RDC (plan + plan PMR) de la maison PCMI ; R+1 de la tourelle ; fenêtres
   d'étage en PDF au 1/200 (C09 99/102) ; alignesSepares de LP-17A désactivé ; locaux sans séparation dessinée ; DWG,
   scans ; un plan de masse DXF déposé avec d'autres plans n'est lu par masseDxf que pour sa masse (le classement LP-12
   reste celui de la lecture ordinaire) ; DXF de masse sans calque de bâti conventionnel (« 12-CONSTRUCTIONS… »).
7. Contrôle de types des fichiers de test et banc complet SANS cache (génération ~35 s par cas R+4) : à lancer sous
   Windows (§ 9).

## 8. Fichiers touchés

Studio `lecture-integration-1` (hors fusions) : `src/core/importPlans/analyser.ts`, `dxfTexte.ts`, `index.ts`,
`types.ts`, `versModeleBatiment.ts` ; `src/core/lecturePlan/textes.ts` ; `tests/importPlans/lectureIntegration1.test.ts`
(nouveau) ; `tests/corpusPlans/lectureCorpus.test.ts` (table de rang) ; `tests/corpusPlans/planchers.json` ;
`paquets/importPlans/importPlans.mjs` ; ce journal. `echange/modeleBatiment.ts` : non touché.
Site `lecture-integration-site-1` : `supabase/functions/_shared/importPlans/importPlans.mjs`,
`docs/copies-studio/EMPREINTES.json`, `supabase/functions/_shared/plansNavigateur/contrat.ts`,
`supabase/functions/copilot-chat/__outils__/tsc/deno-globals.d.ts`,
`supabase/functions/import-plans-v1/tests/lecture-integration-1.test.ts` (nouveau), `docs/mon-petit-promoteur/LECTURE-INTEGRATION-1-journal.md`.

## 9. Commandes PowerShell (poste d'Albé)

Les copies de travail sont utilisées par l'autre conversation : passer par des worktrees voisins.

```powershell
# --- Studio ---
cd C:\Users\maigr\Dev\mimmozia-studio
git log --oneline -4 lecture-integration-1
git worktree add ..\mimmozia-studio-li1 lecture-integration-1
cd ..\mimmozia-studio-li1
cmd /c mklink /J node_modules ..\mimmozia-studio\node_modules
npx vitest run tests/importPlans/lectureIntegration1.test.ts
npx vitest run tests/importPlans
npx vitest run tests/importPlans.test.ts tests/lecturePlan tests/modeleBatiment.test.ts tests/mppProjectGraphV2Adaptateurs.test.ts
npx vitest run tests/moteur/moteurAnalysePlan.test.ts --testTimeout=60000
npx vitest run tests/corpusPlans/lectureCorpus.test.ts
$env:PLANS_TEST_DOSSIER = "C:\Users\maigr\Dev\plans-test"; npx vitest run tests/importPlans/lecturePlans12.test.ts -t F3; Remove-Item Env:PLANS_TEST_DOSSIER
npx tsc -p tests/importPlans/tsconfig.json
npx tsc -p tests/corpusPlans/tsconfig.json
node scripts/paquet-import-plans.mjs --verifier
cd C:\Users\maigr\Dev\mimmozia-studio
git worktree remove ..\mimmozia-studio-li1

# --- Site ---
cd C:\Users\maigr\Dev\mimmoza-front-v2
git worktree add ..\mimmoza-front-li1 lecture-integration-site-1
cd ..\mimmoza-front-li1
cmd /c mklink /J node_modules ..\mimmoza-front-v2\node_modules
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/import-plans-v1/tests/lecture-integration-1.test.ts
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/import-plans-v1/tests/lecture-navigateur.test.ts supabase/functions/import-plans-v1/tests/lecture-plans-22b.test.ts supabase/functions/relire-plan-v1/tests/relire-plan.test.ts
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/plans-navigateur/lecturePlanNavigateur.test.ts src/spaces/copilot/pieces-jointes/piecesJointesLogique.test.ts src/lib/copiesStudio/copiesStudio.test.ts
node node_modules/typescript/bin/tsc -p supabase/functions/copilot-chat/__outils__/tsc/tsconfig.index.json
node scripts/taille-fonction.mjs import-plans-v1 --max 4000000
cd C:\Users\maigr\Dev\mimmoza-front-v2
git worktree remove ..\mimmoza-front-li1

# --- Déploiement (quand vous l'aurez décidé ; rien n'est déployé par ce lot) ---
# npx supabase functions deploy import-plans-v1 --project-ref fwvrqngbafqdaekbdfnm --yes
```

## 10. Récapitulatif pour Codex

```text
LECTURE-INTEGRATION-1 (Mimmoza, 09/12/2026). Rien poussé ni déployé ; aucun appel payant.
STUDIO mimmozia-studio, branche lecture-integration-1 depuis mpp-integration-16 (a7af9e4) :
- Fusions --no-ff, sans aucun conflit (fichiers disjoints), dans l'ordre : lecture-corpus-1 (87c328f), lecture-plans-12
  (e21dcca, type de feuille), lecture-plans-18 (d268fd2, hachures PDF → poché), lecture-plans-17a (8c3c328, murs /
  ouvertures), lecture-plans-14 (6d2e900, contour > 64 sommets, intérieur au ProjectGraph), lecture-plans-13 (05b4645,
  altitudes des façades / coupes), lecture-plans-19 (c33d18f, plan de masse DXF).
- Raccordements (commit d94d8d7) : analyser.ts appelle lirePlanDeMasseDxf (analyserPlan cas dxf ; plusieurs fichiers :
  lecture ordinaire + masse reprise) et dans analyserDxfTexte ; bloc d'altitudes D15 remplacé par lireAltitudesVue sur
  les feuilles classées façade / coupe (LP-12) puis rapprocherNiveaux (repli D15 sans feuille classée ; complément D15
  pour altitude / HSP ÉCRITES hors feuille) ; PlanReconnu.hauteursNiveauxLues facultatif ; question utile
  q-hauteur-dernier-niveau ; aucune HSP déduite ; nombre de niveaux des coupes NON repris (toit-terrasse lu comme 4e
  plancher) ; versModeleBatiment prend la hauteur d'étage commune lue quand la sienne est supposée ; volume.hauteursNiveaux
  NON posé (champ absent de a7af9e4). dxfTexte.roleDuCalque : BATI → dalle, PERIMETRE → limite, ESPACES_VERTS →
  végétation. index.ts : exports masseDxf, typeFeuille, altitudes. lecturePlan/textes.ts : ANNOTATIONS_TECHNIQUES
  (PE1, GT (s), VMC, LOGT…, SHAB) écartées des noms ; ABREVIATIONS_PIECES (« WC. », « Rang. », « Entr. »… → nom complet,
  nature déduit ; ambiguës gardées).
- Corpus : « exploitable » ajouté à la table de rang ; planchers relevés (C09 ouvertures fixé à 99, « à améliorer :
  fenêtres d'étage en PDF au 1/200 »). Paquet importPlans.mjs régénéré (commit 0862a9c ; 3 158 807 o ; sha256 2983729b…).
- Mesures : corpus 23 cas, pièces trouvées 898 → 1 208 / 1 383, fermées 629 → 857, étiquettes 839 → 1 106, niveaux
  justes 12 → 17 cas ; dossier R+2 PDF 8 → 3 niveaux, 31/56 → 56/56, emprise 288 ; quartier DXF 11/11 ; F2 maquette
  1 volume ; F3 altitudes ±0,00 / +4,40 / +8,80 ; F2+F3 : R+2 à +8,80 lu, hauteurs [4,40 ; 4,40]. Barème AUDIT-LECTURE-2 :
  47 → 61 / 100.
- Tests : nouveau lectureIntegration1.test.ts 12/12 ; LP-2 à LP-18, relecture 2, aller-retour, lecteur, reconnaissance,
  importPlans.test, D7a, modeleBatiment, moteurAnalysePlan, adaptateurs ProjectGraph : verts. ÉCHECS ATTENDUS (décision
  d'Albé) : lecturePlans19 « AVANT, à raccorder » (affirme non-exploitable) ; corpus C02 (ouvertures 6 < 7) et C15
  (étiquettes 155 < 157, effet d'appariement du banc).
CONTRAT (proposition, NON fusionnée) : branche Studio lecture-contrat-1 (empriseLue?, interieurLu?, pointsMaxImporte 256),
voir LECTURE-CONTRAT-1-journal.md.
SITE mimmoza-front-v2, branche lecture-integration-site-1 depuis lecture-plans-22b (36410d14), commit 8a458a15 : paquet
copié + EMPREINTES (scripts/synchroniser-copies-site.mjs, 0 écart) ; contrat.ts erreursPlanReconnu contrôle masse.planche
(denominateur null accepté) et hauteursNiveauxLues ; deno-globals.d.ts : getPage d'unpdf (corrige index.ts(80,39)) ;
nouveau test import-plans-v1/tests/lecture-integration-1.test.ts 2/2 ; tests import-plans-v1, relire-plan-v1, front de
lecture : tous verts, aucune assertion modifiée ; tsc ciblé 0 erreur. À redéployer : import-plans-v1, front.
```
