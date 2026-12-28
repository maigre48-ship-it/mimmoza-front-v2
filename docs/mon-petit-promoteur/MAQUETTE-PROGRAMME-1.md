# MAQUETTE-PROGRAMME-1 — la maquette proposée dessinée pour la surface vendue (28/12/2026)

Agent MAQUETTE-PROGRAMME-1, branche `maquette-programme-1` depuis `mep-64` (838ee9ad = production). Décision d'Albé
**D-BU2-2** : « la maquette est dessinée pour la surface vendue ». Interrupteur nouveau **`COPILOT_MAQUETTE_AU_PROGRAMME`**
(serveur, éteint par défaut ; liste `COPILOT_INTERRUPTEURS`). Éteint : sorties identiques à l'octet (empreintes relevées sur
le code de mep-64, testées). Non touchés (agents parallèles) : `_shared/permis`, M19, `quantitatifMaquette.ts`,
`controleCoutTravaux.ts`, `chiffrage-controle-m13.ts`.

## 1. Cause exacte des +111 m² (Ascain synthétique : 855 m² dessinés pour 744 m² vendus)

Le programme (M06, programme souhaité) : 12 logements × 62 m² = 744 m² SHAB, typologies 3 T2 / 6 T3 / 3 T4 (répartition
par défaut, la même que celle de planPropose : M07 passait `typologies: null`, sans effet ici). Le dessin d'avant
(`planPropose.ts`, `repartir`) — logements mesurés :

| Logement | Typo | m² | Pourquoi |
|---|---|---:|---|
| A01, B01, A11 | T4 | 95,3 | largeur = 3 chambres côte à côte × 2,90 m = 8,70 m (cible 82 m²) |
| B11 | T3 | **95,7** | posé au-dessus de B01 (T4) : un côté de cage a la largeur de son plus grand logement sur tous les niveaux |
| B12 | T2 | **63,1** | posé au-dessus de B02 (T3) : même raison |
| A02, B02, C01, A12, C11 | T3 | 62,7 | 2 × 2,90 = 5,80 m |
| C02, C12 | T2 | 48,3 | séjour minimal 4,50 m |

Décomposition des +111 m² (au m² près) :

| Cause | m² |
|---|---:|
| a. Repères de surface par typologie (45 / 65 / 82 m², moyenne 64,25 m²) contre 62 m² vendus en moyenne : 771 − 744 | +27 |
| b. T4 dessinés à 8,70 m (chambres de 2,90 m d'axe) : 3 × (95,3 − 82) | +40 |
| c. T3 dessinés sous leur repère : 6 × (62,7 − 65) | −14 |
| d. T2 au séjour minimal de 4,50 m : 3 × (48,3 − 45) | +10 |
| e. **Empilement** (largeur commune d'un côté de cage du RDC au dernier niveau) : B11 +33,1, B12 +14,8 | +48 |
| **Total** | **+111** |

Circulations : halls et paliers communs NE SONT PAS comptés en SHAB (197 m², à part) ; le dégagement intérieur (1,20 m)
est bien de la surface habitable. Arrondis de lots : largeurs arrondies au décimètre supérieur, effet < 1 m² par logement.
Trame / profondeur : 12 m d'axe en axe, inchangée (11,70 m au nu) — elle n'est pas en cause.

## 2. Ce qui est livré (allumé seulement)

1. **M07** (`copilot-chat/agent/mission-m07-maquette.ts`) : la proposition porte `programme.shab_cible_m2` (SHAB du
   programme retenu, sinon SHAB de M06) et `programme.typologies` (celles de M06 si leur somme = logements, sinon null) ;
   une ligne de sources « maquette dessinée pour la surface vendue : 744 m² habitables du programme de M06 (3 T2 + 6 T3 +
   3 T4) ; l'écart restant est dit sur la maquette ».
2. **Lecture de la proposition** (`src/lib/maquette3d/convergence.ts`, `lirePropositionMission`, utilisée par le site et
   par `mission-plans-v1`) : lit ces deux champs sans confiance ; absents → programme d'avant (aucune clé nouvelle).
3. **Dessin au programme** (`src/lib/maquette3d/planPropose.ts`) quand `shab_cible_m2` est présent :
   - cibles par typologie = repères 45 / 65 / 82 m² ramenés à la SHAB vendue (×744/771) ;
   - logements groupés par **colonne** (un côté de cage du RDC au dernier niveau), la plus grande typologie d'abord ;
     plot j = colonne j (côté A) + colonne 2P−1−j (côté B), longueurs équilibrées ; dans une colonne mêlée, l'ordre des
     niveaux qui demande la plus petite largeur (logement accessible au RDC) ;
   - largeurs minimales : séjour 4,50 m, **chambres de 2,50 m d'axe** (nu ≥ 2,30 × 4,20 m ≈ 9,7 m², **[H]**, avant 2,90 m),
     chambre accessible 3,00 m (inchangée, contrôlée par M10) ;
   - un seul facteur λ sur les largeurs visées, borné par les minimums (et à 150 % des largeurs visées), cherché par
     dichotomie pour que la SHAB dessinée = la SHAB vendue (la surface d'un logement est exactement affine en sa largeur :
     mesurée sur le dessin) ;
   - constat **en tête** (lu par M08 « À savoir », la DPGF, la maquette) : « Maquette au programme : X m² habitables pour
     Y m² au programme, écart Z % (tolérance ±3 %) ; … » et, hors tolérance, la raison ; bilan : `shab_programme_m2`,
     `ecart_programme_pct`.
   Inchangés : trame 12 m, cage et escalier (ESCALIER-1, 16 marches), reculs, emprise, pleine terre, hauteur / niveaux,
   LLS, désignation des logements accessibles (même règle, extraite en `designerAccessibles`), planches.

## 3. AVANT / APRÈS du code (blocs modifiés)

`src/lib/maquette3d/planPropose.ts` — programme :
```ts
// AVANT
  readonly nb_lls?: number | null;
}
// APRÈS
  readonly nb_lls?: number | null;
  /** MAQUETTE-PROGRAMME-1 : surface habitable VENDUE du programme (M06) … */
  readonly shab_cible_m2?: number | null;
}
```
`proposerPlan` — répartition :
```ts
// AVANT
  while (typos.length) {
    plots = repartir(typos, Math.min(niveaux, typos.length));
// APRÈS
  const shabCible = fin(P.shab_cible_m2) && P.shab_cible_m2 > 0 ? P.shab_cible_m2 : null;
  const cibles = shabCible !== null ? ciblesProgramme(demandes, shabCible) : null;
  const econome = (e.variantes?.chambre_accessible ?? VARIANTE_CHAMBRE_ACCESSIBLE) === "econome";
  …
  while (typos.length) {
    plots = cibles ? repartirProgramme(typos, Math.min(niveaux, typos.length), cibles, econome) : repartir(typos, Math.min(niveaux, typos.length));
```
`proposerPlan` — logements accessibles (même règle, extraite pour servir aussi au calcul des largeurs) :
```ts
// AVANT
  const accIdx = new Set<number>();
  if (varChambre === "econome") {
    const tous = niveauxUtiles - 1 > ETAGES_SANS_ASCENSEUR_MAX;
    … (tri RDC / rang / bâtiment, studios en dernier, ⌈20 %⌉) …
  }
// APRÈS
  const accIdx = varChambre === "econome" ? designerAccessibles(plots, niveauxUtiles) : new Set<number>();
```
Fin de `proposerPlan` (allumé seulement) :
```ts
// APRÈS (ajouts)
  const auProgramme = cibles ? (() => { … écart, surfaces par typologie, phrase … })() : null;
  …
  if (auProgramme) constats.unshift(auProgramme.phrase);
  … bilan : ...(auProgramme ? { shab_programme_m2: auProgramme.cible, ecart_programme_pct: auProgramme.ecart } : {}),
```
Nouveaux (bloc « MAQUETTE-PROGRAMME-1 » après `longueurPlot`) : `LARGEUR_CHAMBRE_PROGRAMME_M = 2.5`,
`TOLERANCE_SHAB_PROGRAMME = 0.03`, `surfaceAffine`, `largeurMinProgramme`, `ciblesProgramme`, `designerAccessibles`,
`repartirProgramme`.

`src/lib/maquette3d/convergence.ts` — `lirePropositionMission` :
```ts
// AVANT
    programme: { nb_logements: nombreOuNul(p["nb_logements"]), typologies: null, niveaux: nombreOuNul(p["niveaux"]), nb_lls: nombreOuNul(p["nb_lls"]) },
// APRÈS
    programme: {
      nb_logements: nombreOuNul(p["nb_logements"]), typologies: typologiesLues(p["typologies"]), niveaux: nombreOuNul(p["niveaux"]), nb_lls: nombreOuNul(p["nb_lls"]),
      ...(typeof p["shab_cible_m2"] === "number" && Number.isFinite(p["shab_cible_m2"]) && p["shab_cible_m2"] > 0 ? { shab_cible_m2: p["shab_cible_m2"] } : {}),
    },
```
`supabase/functions/copilot-chat/agent/mission-m07-maquette.ts` :
```ts
// AVANT
export function propositionDepuisLivres(livres: ReadonlyMap<CodeModule, ResultatModule>):
…
      programme: { nb_logements: logements, typologies: null, niveaux, nb_lls: vr && vr.logements_sociaux > 0 ? vr.logements_sociaux : null },
…
export function executeurM07Maquette(chercher: Chercher = chercherReseau): Executeur {
  return async (c: ContexteExecution): Promise<ResultatModule> => {
    const e = propositionDepuisLivres(c.livres);
// APRÈS
export function propositionDepuisLivres(livres: ReadonlyMap<CodeModule, ResultatModule>, o: { readonly auProgramme?: boolean } = {}):
…
  const auProg = o.auProgramme ? auProgrammeDeM06(m06, vr?.shab_m2 ?? pos(m06.shab_m2), logements) : null;
  if (auProg) sources.push(`maquette dessinée pour la surface vendue : … ; l’écart restant est dit sur la maquette`);
…
      programme: {
        nb_logements: logements, typologies: auProg?.typologies ?? null, niveaux, nb_lls: vr && vr.logements_sociaux > 0 ? vr.logements_sociaux : null,
        ...(auProg ? { shab_cible_m2: auProg.shab_cible_m2 } : {}),
      },
…
export function executeurM07Maquette(chercher: Chercher = chercherReseau, lire: (k: string) => string | undefined = lireEnv): Executeur {
  return async (c: ContexteExecution): Promise<ResultatModule> => {
    const e = propositionDepuisLivres(c.livres, maquetteAuProgrammeActive(lire) ? { auProgramme: true } : {});
```
+ `INTERRUPTEUR_MAQUETTE_AU_PROGRAMME`, `maquetteAuProgrammeActive` (`valeurInterrupteur`, seule la valeur « actif »),
`auProgrammeDeM06`, type `TypoM07`.

## 4. Chiffres AVANT / APRÈS (fixtures synthétiques)

### Ascain (12 logements R+1, programme 744 m² SHAB / 875,29 m² SDP ; chaîne réelle M07 → mission-plans-v1 → M12a → M13)

| | AVANT (éteint) | APRÈS (allumé) |
|---|---:|---:|
| SHAB dessinée | 855 m² (+14,9 %) | **756 m² (+1,7 %)** |
| SDP approchée | 1 093 m² | 992 m² |
| Typologies | 3 T2 / 6 T3 / 3 T4 | 3 T2 / 6 T3 / 3 T4 |
| Surfaces | T2 48–63, T3 63–96, T4 95 | T2 48–54, T3 54–82, T4 82–87 |
| Emprise / recul mini | 25,8 % / 5,82 m | 23,5 % / 5,79 m |
| M10 conformes / non conformes / non contrôlables | 11 / **0** / 6 | 11 / **0** / 6 |
| Escaliers (16 marches) | 3 | 3 |
| Portées de dalle (M11) | 8,85 / 8,85 / 5,95 m | 8,15 / 7,65 / 5,15 m |
| M12a total HT (fixture) | 1 599 341,19 € | **1 516 306,22 €** (−83 035) |
| Marge M13 sur CA HT | 22,5 % | **25,9 %** |
| avec `COPILOT_BAREME_ALIGNE` : total HT | 1 688 840,45 € | 1 603 427,89 € |
| avec `COPILOT_BAREME_ALIGNE` : coût bâtiment / m² SDP du contrôle | 1 654 | 1 729 |
| avec `COPILOT_BAREME_ALIGNE` : marge / marge au centre | 18,8 % / 3,4 % | **22,3 % / 11,2 %** |
| alerte « le bâtiment chiffré dépasse le programme » | oui (+12,4 %) | non (992 × 0,9 = 893 m², +2 %) |
| verdict du contrôle | sous la fourchette | sous la fourchette (aucun chiffre forcé, D-BU2-1) |

Les marges sont celles de la fixture (géométrie synthétique). BAREME-UNIQUE-2 donnait à l'échelle de production
(×1,0097) 21,8 % / 18,1 % ; même écart attendu (+3,4 à +3,5 points) → **≈ 25,2 % éteint-aligné / ≈ 21,6 % aligné**
(estimation, non rejouée sur le contour réel du cadastre, absent du dépôt). Le « 25,5 % pour mémoire » de BAREME-UNIQUE-2
était une règle de trois sur la surface ; le dessin réel garde des coûts fixes (cages, toitures, façades de pignon) et
756 m² au lieu de 744.

### R+4, 30 logements (terrain synthétique 60 × 40 m, 8 T2 / 14 T3 / 8 T4)

| | AVANT | APRÈS, programme 2 136 m² (BAREME-UNIQUE-2) | APRÈS, programme 1 860 m² (62 m² / logement) |
|---|---:|---:|---:|
| SHAB | 2 136 | **2 125 (−0,5 %)** | 1 948 (**+4,7 %**, hors tolérance, dit) |
| SDP approchée | 2 708 | 2 697 | 2 515 |
| M10 non conformes | ascenseur | ascenseur (inchangé) | ascenseur |
| Total HT (non aligné / aligné) | 3 662 495,37 / 4 078 972 | 3 631 886,69 / 4 047 922 | — |

À 62 m² par logement, le R+4 ne descend pas sous +4,7 % : 5 niveaux empilés, 6 logements accessibles au RDC (chambre de
3 m) et deux colonnes mêlées (T4/T3, T3/T2) ; c'est écrit sur la maquette.

### Robustesse (1 à 40 logements, 1 à 5 niveaux, deux répartitions de typologies, 480 cas)
Typologies toujours respectées ; jamais plus loin du programme que le dessin d'avant (testé). Limite connue : petits
programmes très empilés (2 à 7 logements sur 3 à 5 niveaux) — l'écart reste grand (jusqu'à +32 % ou plus), comme avant,
et il est dit : la colonne mêlée garde la largeur de son plus grand logement.

## 5. Temps de calcul (incident « CPU Time exceeded » de mission-plans-v1, MEP 62)

`proposerPlan` (médiane de 7, CPU) : Ascain éteint 77 ms → allumé **16 ms** ; R+4 10 → 13 ms. Appel complet de
mission-plans-v1 (Ascain, processus Node) : plans 162 → 194 ms, chiffrage + DPGF 79 → 137 ms, IFC 174 → 120 ms,
structure 78 → 68 ms (bruit de machine partagée) — tout sous 0,25 s. Test : < 0,5 s de CPU.

## 6. Tests

- Nouveaux : `src/lib/maquette3d/maquetteProgramme1.test.ts` (15 : 6 empreintes éteint = mep-64, lecture de la
  proposition, cibles, Ascain allumé, chiffrage + planches, R+4 2 136, R+4 1 860, 480 cas, CPU) ;
  `supabase/functions/copilot-chat/agent/maquette-programme-1.test.ts` (5 : interrupteur et liste, lecture de M06,
  chaîne éteinte identique, chaîne allumée, chaîne allumée + barème aligné).
- `npm test` : **2827 / 2811 / 0** (base 2812 / 2796 + 15).
- Tests des fonctions ciblés (47 fichiers : mission-plans-v1, _shared/config, _shared/plans/pmr, _shared/permis, agent
  m07 / plans / barème / mission-carte / m13 / maquette / variante / bim / permis) : 300 / 295 / 1 — le rouge est
  `interrupteurs.test.ts` « statique » sur `mission-m13b.ts` (`lireInterrupteur(INTERRUPTEUR_TRI_SIGNIFICATIF)`), fichier
  non touché, rouge déjà présent sur mep-64.
- `npx tsc -b` : 0 erreur. `npx vite build` : tué deux fois par manque de mémoire (machine partagée), après
  « 4427 modules transformed » — à relancer chez Albé.
- Aucun test existant ni golden modifié.

## 7. Interrupteur
`COPILOT_MAQUETTE_AU_PROGRAMME` (copilot-chat, M07) : `actif` dans la liste `COPILOT_INTERRUPTEURS`. Le site et
mission-plans-v1 n'ont pas d'interrupteur : ils dessinent selon le champ reçu. **Ordre** : déployer le site (Vercel) et
mission-plans-v1, puis copilot-chat, puis allumer — sinon la maquette ouverte en 3D (ancien site : 855 m²) ne serait pas
celle chiffrée par M12a (756 m²).

## 8. Fonctions à déployer
- `mission-plans-v1` : copie 40 fichiers, 333 236 octets (base 328 142).
- `copilot-chat` : `--noms-courts --fusion-declarations --max 3900000` → copie 335 fichiers, 3 627 738 octets (base
  3 625 355) ; sans option : 3 995 120 octets (base 3 993 981, plafond 4 000 000).
- Site (Vercel) : `src/lib/maquette3d/planPropose.ts`, `convergence.ts`.

## 9. Décisions pour Albé
- **D-MP1-1** — Chambres de 2,50 m d'axe au moins (nu ≈ 2,30–2,40 × 4,20 m, 9,7 à 10,1 m²) en mode programme, au lieu
  de 2,90 m : à valider [H].
- **D-MP1-2** — Colonnes mêlées : à Ascain, un T3 de 82 m² (B01, accessible, au RDC sous un T4) et un T2 de 54 m² ; les
  autres T3 font 54 m² (T3 compact). Accepter, ou changer la règle de répartition (ex. : moins de niveaux pour les petits
  programmes, local vélos / poubelles dans la largeur perdue) ?
- **D-MP1-3** — R+4 à 62 m² par logement : +4,7 % hors tolérance. Accepter l'écart écrit, ou réduire la chambre
  accessible / le nombre de niveaux ?

## 10. Ce que verra Albé (allumé)
M07 : une ligne « maquette dessinée pour la surface vendue : 744 m² habitables du programme de M06 (3 T2 + 6 T3 + 3 T4) ».
Maquette 3D / M08 « À savoir » / DPGF (onglet Constats) : en tête, « Maquette au programme : 756 m² habitables pour 744 m²
au programme, écart +1,7 % (tolérance ±3 %) ; 3 T2 de 48 à 54 m², 6 T3 de 54 à 82 m², 3 T4 de 82 à 87 m² ». M12a :
« 756 m² habitables dessinés » ; M13 : coût et marge du bâtiment au programme ; l'alerte de surface de BAREME-UNIQUE-2
disparaît (sous 5 %).
