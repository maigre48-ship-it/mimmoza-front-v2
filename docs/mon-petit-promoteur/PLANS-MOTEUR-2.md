# PLANS-MOTEUR-2 — M08 (plans), M12a / M12b (chiffrage, DPGF) de la maquette proposée : branchement, fichiers clients, grille

_17/12/2026 — branche `plans-moteur-2` partie de `main` = 27315dd4 (MEP 50, copilot-chat v423). Aucune base modifiée,
aucun déploiement, aucun interrupteur allumé, aucune installation._

## En deux phrases

Quand Albé allumera `COPILOT_MISSION_PLANS_MAQUETTE`, M08, M12a et M12b de la mission à la carte seront produits à partir
de la **maquette proposée par M07** (la même que le client ouvre en 3D), avec **le même code que la vue BIM du site**
(montants identiques au centime, testé sur Ascain 12 logements) : un PDF de planches cotées pour M08, le tableau par lot
pour M12a, la DPGF en Excel pour M12b, sans PC allumé ni dépense. Le calcul tourne dans une **nouvelle fonction Edge
réservée au serveur, `mission-plans-v1`**, parce que la chaîne de la maquette (174 ko compactés) ne tient pas dans les
120 ko de marge de `copilot-chat`.

---

## 1. Ce qui est livré (commits séparés)

| Lot | Commit | Contenu |
|---|---|---|
| 2a | `b070c7b7` | Imports « `.ts` » explicites dans les 13 fichiers de la chaîne de `dossierProposition.ts` (33 imports, mécanique) — site identique |
| 3 | `cde45fe0` | Écrivains PURS sans dépendance : PDF vectoriel des planches, classeur XLSX (`_shared/fichiers/`) + 6 tests |
| 2b | `c68d33e6` | Fonction `mission-plans-v1` + branchement copilot-chat derrière l'interrupteur + contrôle du coût dans M13 + 13 tests |
| ménage | `913f0d06` | 3 migrations de la MEP 50 marquées « APPLIQUÉE EN PRODUCTION le 17/12/2026 » + registre |
| journal | (ce fichier) | et une correction de typage dans le test bout en bout |

Le lot 3 est commité AVANT le 2b parce que `mission-plans-v1` produit directement le PDF et le XLSX (chaque commit compile
et passe ses tests).

---

## 2. Architecture retenue (et pourquoi une fonction à part)

```
mission à la carte (copilot-chat)                       mission-plans-v1 (NOUVELLE, réservée au serveur)
  M07 « maquette proposée » → donnees.maquette_3d.proposition
  M08 / M12a / M12b (mission-plans-maquette.ts)
     ├─ garde locale : 1 parcelle, ≤ 40 logements, ≤ 7 niveaux
     └─ POST { user_id, proposition, livrables } ─────────► clé de service vérifiée (estAppelService)
                                                            dossierDepuisProposition (code du site, lot 1)
                                                            → PDF planches / SVG aperçu / DPGF XLSX
                                                            → seau bim-livrables/<user>/missions/plans-maquette/<empreinte>/
        ◄──────────── { chiffrage par lot, fichiers (chemin, octets, sha256), constats } ─┘
     └─ relecture SANS confiance (dossier du propriétaire, extension, SHA-256, Σ lots = total)
  M13 (CHIFFRAGE-1) reprend le chiffrage de M12a ET le contrôle (CHIFFRAGE-CONTROLE-1)
```

Mesure qui a décidé : une sonde (fonction factice important seulement `dossierProposition.ts`) donne
**`copie 21 fichiers, 174032 octets`** ; copilot-chat était à 3 879 244 octets (marge 120 756 sous 4 000 000). Le code
de la maquette n'entre donc PAS dans copilot-chat : seul le client HTTP (`mission-plans-maquette.ts`, ≈ 15 ko compactés)
y entre.

- Même bâtiment, mêmes montants que la vue BIM : la fonction appelle `dossierDepuisProposition` (PLANS-MOTEUR-1), qui
  enchaîne `planPropose → quantifierMaquette → chiffrerMaquette → dpgfDeLaMaquette`.
- Fichiers au chemin `<user_id>/missions/plans-maquette/<empreinte de la maquette>/…` : la même proposition redonne les
  mêmes octets (déterministe) ; la règle de lecture du seau (`(storage.foldername(name))[1] = auth.uid()`) permet au site
  de signer le lien pour le seul propriétaire. Seau `bim-livrables` : PDF, SVG et XLSX déjà admis (vérifié en base).
- Chaque module ne demande QUE ses fichiers (M12a : aucun fichier ; M08 : planches ; M12b : DPGF) — un client qui n'a
  pas payé M08 n'a pas de PDF de plans dans son dossier.

---

## 3. AVANT / APRÈS

### 3.1 `_shared/mission-file/livrablesMoteur.ts` — `raisonLivrableImpossible`

AVANT
```ts
  if (valeurInterrupteur(lire, 'COPILOT_M07_MAQUETTE') === 'actif' && valeurInterrupteur(lire, 'COPILOT_MAQUETTE_3D') === 'actif') {
    return 'plans, IFC et DPGF demandent la maquette du service moteur : M07 livre ici la maquette 3D proposée par Mimmoza';
  }
```
APRÈS
```ts
  if (valeurInterrupteur(lire, 'COPILOT_M07_MAQUETTE') === 'actif' && valeurInterrupteur(lire, 'COPILOT_MAQUETTE_3D') === 'actif') {
    // PLANS-MOTEUR-2 (COPILOT_MISSION_PLANS_MAQUETTE, éteint : texte d'avant) : M08 / M12a / M12b tirés de la maquette
    // PROPOSÉE (fonction mission-plans-v1, aucun PC) ; M09 (IFC) reste au service moteur.
    if (code !== 'M09' && valeurInterrupteur(lire, 'COPILOT_MISSION_PLANS_MAQUETTE') === 'actif') return null;
    return 'plans, IFC et DPGF demandent la maquette du service moteur : M07 livre ici la maquette 3D proposée par Mimmoza';
  }
```

### 3.2 `copilot-chat/agent/mission-carte-reels.ts` — `executeursLivrablesMoteur`

AVANT
```ts
export function executeursLivrablesMoteur(lire?: (k: string) => string | undefined): Executeurs {
  return {
    ...(livrableMoteurActif('M08', lire) ? { M08: executeurM08 } : {}),
```
APRÈS
```ts
export function executeursLivrablesMoteur(lire?: (k: string) => string | undefined, plans?: OptionsPlansMaquette): Executeurs {
  // PLANS-MOTEUR-2 (COPILOT_MISSION_PLANS_MAQUETTE, inerte sans M07 « maquette proposée » ; éteint : objet d'avant) :
  // M08 / M12a / M12b tirés de la maquette proposée (mission-plans-v1) ; M09 reste au service moteur.
  if (plansMaquetteActive(lire)) {
    const m = executeursPlansMaquette(plans ?? { userId: null }, m13ChiffrageActif(lire) ? avecEffetBilan : undefined);
    return {
      ...(livrableMoteurActif('M08', lire) ? { M08: m.M08 } : {}),
      ...(livrableMoteurActif('M09', lire) ? { M09: executeurM09 } : {}),
      ...(livrableMoteurActif('M12a', lire) ? { M12a: m.M12a, M12b: m.M12b } : {}),
    };
  }
  return {
    ...(livrableMoteurActif('M08', lire) ? { M08: executeurM08 } : {}),
```
(+ import de `mission-plans-maquette.ts` et de `avecEffetBilan`.)

### 3.3 `mission-carte-reels.ts` — `executeursReels` et ses trois appelants (propriétaire des fichiers)

AVANT
```ts
  const tous0: Executeurs = { ...executeursDocuments(), ...executeursLivrablesMoteur(o.lire), ...ext, ...base };
```
APRÈS
```ts
  const tous0: Executeurs = { ...executeursDocuments(), ...executeursLivrablesMoteur(o.lire, o.plansMaquette), ...ext, ...base };
```
Nouvelle option `readonly plansMaquette?: OptionsPlansMaquette;` dans `OptionsExecuteursReels`, passée par
`dependancesReelles` (mission du chat et reprise : `plansMaquette: { userId }`) et par `mission-fond.ts`
(`plansMaquette: { userId: id.userId }`). Elle n'est lue que l'interrupteur allumé.

### 3.4 `mission-carte-reels.ts` — M13 : le chiffrage au barème est CONTRÔLÉ (D4 de PLANS-MOTEUR-1)

AVANT
```ts
    const ctrl = controleCout && !inatteignable ? controleCoutM13({
      entrees: entreesMx, bilan: bb, foncierEur: bPa ? pa!.valeur_eur : x, rebours: !bPa,
      niveaux: niveauxDuProgramme(c.livres as never), sourceCout: cb?.source ?? null, chiffrageParLot: !!cout,
    }) : null;
```
APRÈS
```ts
    const ctrl = controleCout && !inatteignable ? controleCoutM13({
      entrees: entreesMx, bilan: bb, foncierEur: bPa ? pa!.valeur_eur : x, rebours: !bPa,
      niveaux: niveauxDuProgramme(c.livres as never),
      // PLANS-MOTEUR-2 : un chiffrage tiré de la maquette proposée est une estimation au BARÈME (±20 %) : il est contrôlé
      // comme un ratio (marge rejouée, charge foncière au centre ; zone ABC lue dans le barème du préalable), il ne fait
      // pas foi. Chiffrage du service moteur, ou aucun chiffrage : entrée d'avant.
      ...(cout && chiffrageAuBareme(cout.retour.reference)
        ? { sourceCout: (coherence ? coutBaremeDuPrealable(c.prealable)?.source : null) ?? null, chiffrageParLot: false, chiffrageAuBareme: true }
        : { sourceCout: cb?.source ?? null, chiffrageParLot: !!cout }),
    }) : null;
```

### 3.5 `copilot-chat/agent/chiffrage-controle-m13.ts`

AVANT
```ts
  /** true : coût issu d'un chiffrage par corps d'état (rien n'est rejoué). */
  readonly chiffrageParLot: boolean;
}
…
    '### Contrôle du coût des travaux',
    ...controle.phrases.slice(0, -1).map((p) => `- ${p}`),
```
APRÈS
```ts
  /** true : coût issu d'un chiffrage par corps d'état (rien n'est rejoué). */
  readonly chiffrageParLot: boolean;
  /** PLANS-MOTEUR-2 : coût issu du chiffrage de la MAQUETTE PROPOSÉE (…) : contrôlé comme un ratio et dit. Absent : texte d'avant. */
  readonly chiffrageAuBareme?: boolean;
}
…
    '### Contrôle du coût des travaux',
    ...(e.chiffrageAuBareme ? ['- Le coût des travaux vient du chiffrage par corps d’état de la maquette proposée (M12, barème Mimmoza, précision ±20 %) : c’est une estimation, contrôlée ici comme un ratio — elle ne fait pas foi sans ce contrôle.'] : []),
    ...controle.phrases.slice(0, -1).map((p) => `- ${p}`),
```

### 3.6 `copilot-chat/agent/mission-m13-chiffrage.ts` — `coutDepuisChiffrage` (source dite)

AVANT
```ts
    const nc = obj(obj(obj(livres.get('M07')?.donnees)[CLE_LIVRABLES_MOTEUR]).chiffrage).non_chiffres;
    const nonChiffres = Array.isArray(nc) ? nc.map((x) => tx(x, 200)).filter((x): x is string => !!x) : [];
    const travail = tx(d.travail_id, 60) ?? 'dossier-projet';
    …
      reference: `moteur:${travail}#chiffrage.parLot`,
    …
    const source = `chiffrage par corps d’état de la mission (${code} : totaux par lot de la DPGF du service moteur, chiffrage …
```
APRÈS
```ts
    const travail = tx(d.travail_id, 60) ?? 'dossier-projet';
    const bareme = travail.startsWith(PREFIXE_TRAVAIL_MAQUETTE);   // 'maquette:' — jamais produit interrupteur éteint
    const nc = bareme ? d.non_chiffres : obj(obj(obj(livres.get('M07')?.donnees)[CLE_LIVRABLES_MOTEUR]).chiffrage).non_chiffres;
    const nonChiffres = Array.isArray(nc) ? nc.map((x) => tx(x, 200)).filter((x): x is string => !!x) : [];
    …
      reference: bareme ? `${travail}#chiffrage.parLot` : `moteur:${travail}#chiffrage.parLot`,
    …
    const source = `chiffrage par corps d’état de la mission (${code} : totaux par lot de la DPGF ${bareme ? 'de la maquette proposée, barème Mimmoza' : 'du service moteur'}, chiffrage …
```
Et dans `ajoutsM13` : « non chiffré(s) **au barème** » au lieu de « par le moteur », et « Une seule source est retenue (…),
mais c’est une estimation au barème (±20 %) : elle ne fait pas foi sans le contrôle du coût des travaux. » au lieu de
« Une seule source fait foi » — **seulement** quand la référence commence par `maquette:`.

### 3.7 `copilot-chat/agent/mission-m12.ts`

AVANT `const avecEffetBilan = (ex: Executeur, code: 'M12a' | 'M12b'): Executeur => async (c) => {`
APRÈS `export const avecEffetBilan = (ex: Executeur, code: 'M12a' | 'M12b'): Executeur => async (c) => {`

### 3.8 `supabase/config.toml` (ajout)

```toml
[functions.mission-plans-v1]
# PLANS-MOTEUR-2 : plans / DPGF de la maquette proposée (M08, M12a, M12b), appelée par copilot-chat seulement.
# Réservée au serveur : contrôle de la clé de service dans le code (_shared/auth/appelant.ts, estAppelService).
verify_jwt = false
```

### 3.9 Lot 2a (13 fichiers du site, exemple)

AVANT `import { proposerPlan, … } from "./planPropose";` — APRÈS `import { proposerPlan, … } from "./planPropose.ts";`
(33 imports dans `src/lib/maquette3d/{convergence,planPropose,depuisPlan,modele,escaliersPlan,parcelle,placementParcelle,exterieur,rolesExport}.ts`
et `src/lib/maquette3d-bim/{quantitatifMaquette,grilleReferenceStudio,chiffrageMaquetteBim,lotsCouleurs}.ts` ; rien d'autre).

### 3.10 Fichiers nouveaux

| Fichier | Rôle |
|---|---|
| `supabase/functions/mission-plans-v1/index.ts` | Entrée Deno : client de service, dépôt `upload(…, { upsert: true })` |
| `supabase/functions/mission-plans-v1/logique.ts` | `traiterPlans` : 405 / 401 (clé de service) / 400 / 422 (refus motivé) / 502 (dépôt) / 200 ; SHA-256 des fichiers |
| `supabase/functions/mission-plans-v1/production.ts` | PUR : proposition → dossier (code du site) → PDF + SVG + XLSX ; mentions ; le Studio n'est jamais nommé |
| `supabase/functions/_shared/fichiers/pdfPlanches.ts` | PUR : SVG des planches (vocabulaire fermé) → PDF 1.4 vectoriel, une page par planche au format du dessin |
| `supabase/functions/_shared/fichiers/xlsxSimple.ts` | PUR : classeur XLSX (ZIP stocké, CRC-32), texte / nombre / gras / format « # ##0,00 » / largeurs |
| `supabase/functions/copilot-chat/agent/mission-plans-maquette.ts` | Interrupteur, client HTTP, relecture sans confiance, exécutants M08 / M12a / M12b |
| tests | `_shared/fichiers/fichiers.test.ts` (6), `mission-plans-v1/logique.test.ts` (6), `copilot-chat/agent/plans-moteur-2.test.ts` (7) |

---

## 4. Lot 3 — fichiers lisibles par un client

- **jspdf / exceljs non retenus.** Deno n'est pas installé ici : leur chargement par `npm:` n'a pas pu être essayé
  (consigne : pas d'installation). `exceljs` s'appuie sur les flux et le système de fichiers de Node (archiver, unzipper) ;
  `jspdf` traîne html2canvas / canvg / dompurify. Pour ne prendre aucun risque au déploiement et rester testable sous
  Node, j'ai écrit deux petits écrivains purs (≈ 300 + 150 lignes) — c'est l'option « petit écrivain PDF pur » déjà
  envisagée au § 5 de PLANS-MOTEUR-1. (Pour mémoire : `npm:pdf-lib@1.17.1` tourne déjà en production dans
  `agent-action-envoyer-v1` ; c'est l'alternative si un jour on veut des polices embarquées.)
- **PDF** : une page par planche, **au format exact du dessin** (plan de masse 215 × 166 mm, niveaux 451 × 372 mm à
  Ascain) → l'échelle 1/500 et 1/100 tient à l'impression à 100 % ; Helvetica / Helvetica-Bold standard, codage WinAnsi
  (é, ², —, €, ± corrects ; caractère hors table → « ? ») ; textes tournés (cotes) ; bandeau rouge en haut de chaque page :
  **« Plans de principe — non contractuels, à reprendre par un architecte »** ; le cartouche de chaque planche porte
  déjà « ni plan d'exécution ni pièce de permis : à faire reprendre par un architecte ». Vérifié : `qpdf --check` sans
  erreur, `pdfinfo` 3 pages, rendu `pdftoppm` conforme au SVG, `pdftotext` relit les textes.
- **XLSX** : onglets « DPGF » (une ligne par ouvrage : n°, lot, désignation, ouvrage, unité, quantité, origine de la
  quantité, PU HT, origine du prix, montant HT, statut ; sous-totaux ; total HT, aléas, total avec aléas, TVA, TTC),
  « Récapitulatif par lot », « Constats » ; en tête **« Chiffrage estimatif au barème, précision ±20 % »**. Relu par
  `openpyxl` et par `exceljs` (côté test seulement) ; aucune formule écrite (une cellule « =… » reste du texte).
- Tailles à Ascain : PDF 59,8 ko, XLSX 61,1 ko, SVG 2 à 41 ko.

---

## 5. Tests

| Contrôle | main 27315dd4 (référence) | plans-moteur-2 |
|---|---|---|
| `npm test` (node --test) | 2 638 / 2 622 / 0 | **2 638 / 2 622 / 0** (16 ignorés ; seul le lot 2a touche `src/`) |
| `npx tsc -b` | 0 | **0** |
| `npx vite build` | OK | **OK** (1 min 22 s) |
| tsc de `copilot-chat/index.ts` (`__outils__/tsc/tsconfig.index.json`) | 0 | **0** ; et 0 avec `mission-plans-v1/index.ts` + les 3 nouveaux tests (configuration temporaire non commitée) |
| tests des fonctions sous Node (`deno-node.mjs` + `crochets-tests.mjs`, un processus par fichier) | 462 fichiers, 16 rouges connus (liste de MISSION-SUITE-1, non relancée sur main) | **465 fichiers, 3 246 verts, 16 rouges : les MÊMES fichiers** (extractionPdf, agent-action-envoyer, conception-c9, contrat-sql, extension-sql, studio-sql, studio, vis04/10/14/18b/19-sql, interior-architect ×4 — Deno seul / PGlite) |
| goldens | — | **non régénérés, non touchés** ; aucun test existant modifié |

Nouveaux tests (19) — les plus importants :
- **Bout en bout Ascain 12 logements** : M01/M03/M06 fictifs → **M07 réel** (cadastre simulé, assiette d'Ascain en WGS84)
  → M12a via le **client HTTP réel** et le **traitement HTTP réel** de mission-plans-v1 (dépôt en mémoire) →
  `total_ht = 1 093 813,08 € HT`, **égal au centime à la vue BIM** du site sur la même proposition, **lot par lot**
  (15 lots), et égal aussi à la vue BIM **meublée** (meubles posés comme sur /maquette-3d) ; puis M08 (PDF + 2 SVG,
  blocs validés par `validerBloc`) et M12b (XLSX) ; chaque module n'a demandé que ses fichiers.
- **M13 après M12a de la maquette** (CHIFFRAGE-1 + CHIFFRAGE-CONTROLE-1 allumés) : coût repris, **marge rejouée au centre
  de la fourchette**, phrase « ne fait pas foi » ; le même chiffrage déclaré par le service moteur garde le comportement
  d'avant (rien de rejoué).
- **Éteint** (variable absente ou « oui ») : `executeursLivrablesMoteur` / `executeursReels` rendent les **mêmes
  fonctions** qu'avant (`executeurM08`, `executeurM12a`…), `modulesImpossiblesServeur` identique à l'octet
  (JSON), raisons « impossible ici » identiques.
- Garde : 41 logements → panne avant affichage **sans appeler le service** ; plusieurs parcelles ; 8 niveaux (refus du
  service relayé) ; service injoignable ; propriétaire inconnu. Fonction : 401 sans clé de service (rien calculé), 400,
  422, 502, chemins dans le dossier du propriétaire, SHA-256 exacts, déterminisme.

---

## 6. Tailles de déploiement (lignes exactes)

```
copilot-chat : sources 352 fichiers, 7716500 octets -> copie 327 fichiers, 3894395 octets (3.894 Mo ; plafond 4000000)
mission-plans-v1 : sources 29 fichiers, 474974 octets -> copie 26 fichiers, 203154 octets (0.203 Mo ; plafond 4000000)
```
copilot-chat : +15 151 octets (marge restante 105 605) ; `--verifier` : 0 écart. mission-plans-v1 se déploie depuis ses
sources (475 ko, loin des 5 Mo) : pas d'entrée « entrypoint » à ajouter.

## 7. Fonctions à déployer

1. **`mission-plans-v1`** (NOUVELLE) — `verify_jwt = false` (config.toml) → `--no-verify-jwt` ; contrôle de la clé de
   service dans le code. Inerte tant que copilot-chat ne l'appelle pas.
2. **`copilot-chat`** — `verify_jwt = false` → `--no-verify-jwt` ; inerte tant que `COPILOT_MISSION_PLANS_MAQUETTE` est éteint.
3. Site : aucun changement visible (lot 2a mécanique) ; il part avec le prochain `git push`.

## 8. Interrupteurs (serveur, liste `COPILOT_INTERRUPTEURS`), dans l'ordre, APRÈS déploiement et grille

| Interrupteur | Rôle | Prérequis |
|---|---|---|
| `COPILOT_M07_MAQUETTE` + `COPILOT_MAQUETTE_3D` | M07 = maquette proposée | déjà allumés si M07 se vend (à vérifier dans la liste) |
| `COPILOT_MISSION_PLANS_MAQUETTE` | **nouveau** : M08 / M12 tirés de la maquette | les deux ci-dessus |
| `COPILOT_MISSION_M12` | ouvre l'exécutant de M12a / M12b | M12a « disponible » dans la grille |
| `COPILOT_MISSION_M08` | ouvre l'exécutant de M08 | M08 « disponible » dans la grille |
| `COPILOT_MISSION_M13_CHIFFRAGE` (facultatif) | M13 reprend le coût de M12a | — |
| `COPILOT_CHIFFRAGE_CONTROLE` (fortement conseillé avec le précédent) | contrôle du coût dans M13 | — |

Tant qu'un module est « bientôt » dans la grille, il n'est pas vendu, interrupteur ou pas.

---

## 9. Grille 2026-12-j à publier par Albé (Administration › Tarifs) — RIEN n'a été modifié en base

Grille active lue le 17/12/2026 : **2026-12-i**.

| Code | Aujourd'hui (2026-12-i) | Proposé (2026-12-j) | Justification |
|---|---|---|---|
| M02 | « Lecture du plan déposé », 0 €, bientôt | **disponible, 0 €** (déjà prévu) | inclus ; dépend de M01 (disponible) |
| M08 | « Plans d'architecte », 149 €, bientôt | **« Plans de principe cotés »**, **49 €**, disponible | ce ne sont pas des plans d'architecte (libellé trompeur) ; même prix que M07, dont c'est le prolongement ; 149 € gardé pour des planches « niveau architecte » plus tard |
| M12a | « Chiffrage par corps d'état », 79 €, bientôt | **29 €**, disponible | la vue BIM de /maquette-3d montre DÉJÀ gratuitement le chiffrage par lot de la même maquette : on vend ici sa remise dans le rapport, son effet sur le bilan M13 et le contrôle du coût, pas un chiffrage nouveau ; 29 € = prix d'un module de calcul simple (M05) |
| M12b | « DPGF », 149 €, bientôt | **49 €** proposé, **reste « bientôt » en 2026-12-j** | le classeur DPGF détaillé par ouvrage (Excel) a une vraie valeur de travail (consultation d'entreprises) mais reste au barème ±20 % ; 49 € < 149 € de M08 « architecte » d'hier. **Ne peut pas être ouvert par Tarifs** : voir ci-dessous |

**Dépendance de M12b (M09 → M07) : elle est dans le CODE ET dans l'empreinte de la grille — je ne l'ai PAS changée,
même derrière l'interrupteur.** Constat :
- `catalogue.ts` : `M12b … dependances: [ob('M09'), co('M11')]` ; en base, `billing_catalogue.details.dependances` de
  M12b (2026-12-i) = `[M09 obligatoire, M11 conseillée]` ;
- Administration › Tarifs ne peut modifier que prix, libellé, statut, prix réduit, paliers (`grilleDynamique.ts`), et
  refuse de publier un module ouvert dont une dépendance obligatoire est fermée (M09 est « bientôt ») ;
- les dépendances entrent dans l'empreinte de la grille (`lignesCatalogue` → `details.dependances`) : un code qui les
  change (même derrière un interrupteur lu au démarrage) rend la grille active 2026-12-i **incompatible** avec le code
  déployé (`appliquerGrilleServeur` refuse l'empreinte) → les prix publiés ne s'appliquent plus, et la page Tarifs refuse
  toute nouvelle publication (« Grille active incompatible avec le code déployé… redéployez ») ; en plus, le site (qui ne
  lit pas les interrupteurs du serveur) calculerait d'autres dépendances que le serveur.

Conséquence proposée (décision D-PM2-3) : **2026-12-j sans M12b** ; M12b ouvert par une **grille 2026-12-k
« structurelle »** (changement de `catalogue.ts` SANS interrupteur + migration qui publie les lignes de 2026-12-k, appliqués
ensemble), par un agent dédié. AVANT / APRÈS prêt :
```ts
// AVANT (catalogue.ts)
  { code: 'M12b', libelle: 'DPGF', groupe: 'economie', prixHT: 149, statutOffre: 'bientot', nature: 'calcul', executant: 'moteur', mentionProfessionnel: true, dependances: [ob('M09'), co('M11')] },
// APRÈS (2026-12-k, avec sa migration)
  { code: 'M12b', libelle: 'DPGF', groupe: 'economie', prixHT: 49, statutOffre: 'bientot', nature: 'calcul', executant: 'moteur', mentionProfessionnel: true, dependances: [ob('M07'), co('M11')] },
```
En attendant, M12a donne déjà les mêmes montants par lot ; seul le classeur détaillé attend.

Effets de bord à savoir en publiant 2026-12-j :
- **Pack Dossier banque** (bientôt, 479 €) contient M12a : avec M12a à 29 € la somme des modules passe de 456 € à 406 €
  — le pack restait déjà plus cher que ses modules ; l'administration affichera une **alerte** (non bloquante, pack fermé).
  À revoir le jour où le pack s'ouvre.
- M08 ouvert exige M07 ouvert : c'est le cas.

Publication (Administration › Tarifs), version `2026-12-j` : M02 statut → disponible ; M08 libellé → « Plans de principe
cotés », prix → 49, statut → disponible ; M12a prix → 29, statut → disponible ; M12b prix → 49 (statut inchangé, bientôt).

---

## 10. Ce que verra Albé

- **Interrupteurs éteints (aujourd'hui)** : rien. M08 / M12 restent « bientôt » ; une fonction `mission-plans-v1` existe
  mais personne ne l'appelle.
- **Allumés, grille 2026-12-j publiée** : au configurateur, « Plans de principe cotés — 49 € » et « Chiffrage par corps
  d'état — 29 € » cochables après la maquette 3D. Dans le rapport de mission :
  - **M08** : texte (plan de masse 1/500, un plan par niveau 1/100, formats papier), un PDF « Plans de principe cotés
    (3 planches) » à télécharger, un aperçu par niveau (RDC, R+1), la mention en gras « Plans de principe — non
    contractuels, à reprendre par un architecte. » ;
  - **M12a** : tableau des 15 lots avec part, total « 1 093 813 € HT » (Ascain), € HT / m² habitable, ouvrages non
    chiffrés (ex. réseaux enterrés, garde-corps), « Chiffrage estimatif au barème, précision ±20 % » ;
  - **M13** (si M13_CHIFFRAGE et CONTROLE allumés) : le bilan prend le coût de M12a, dit l'écart avec le ratio, et le
    **contrôle** le compare à la fourchette, rejoue la marge au centre et donne la charge foncière au centre — avec la
    phrase « estimation… elle ne fait pas foi sans ce contrôle ».
- Au-delà de 40 logements / 7 niveaux, ou sur plusieurs parcelles : le module s'arrête AVANT d'afficher quoi que ce soit,
  avec la raison (« impossible ici : programme de 41 logements… ») → **remboursé**.

### Constat à garder en tête (non corrigé ici : code de la maquette, autre conversation)
Sur Ascain, les **lots techniques** sortent très bas : plomberie 7 210 €, chauffage-ventilation 10 764 €, électricité
7 004 € pour 12 logements (2,3 % du total, quand une répartition type en compte ≈ 20 %). Le barème de la maquette ne
compte que ce qu'il voit. Le total (1 280 € HT / m² habitable) reste plausible parce que le gros œuvre pèse lourd, mais
c'est exactement pourquoi le chiffrage M12 **ne doit pas faire foi sans le contrôle** (décision D4 appliquée) et pourquoi
« précision ±20 % » est écrit partout. Piste : signaler à la conversation de la maquette (`quantitatifMaquette.ts`, postes
« par logement » des lots 14-16).

---

## 11. Décisions pour Albé

- **D-PM2-1 — Fonction à part `mission-plans-v1`** (imposée par la taille : 174 ko pour 120 ko de marge). OK pour la
  déployer (`--no-verify-jwt`, contrôle dans le code) ?
- **D-PM2-2 — Grille 2026-12-j** : M02 0 € disponible ; M08 « Plans de principe cotés » 49 € disponible ; M12a 29 €
  disponible ; M12b 49 € mais encore « bientôt ». Prix à valider (alternative M12a : inclus dans M13 à 0 €).
- **D-PM2-3 — M12b dépendant de M07** : par une grille structurelle 2026-12-k (code + migration, sans interrupteur),
  confiée à un agent dédié — pas par l'interrupteur (raisons au § 9). OK ?
- **D-PM2-4 — PDF / XLSX maison** plutôt que jspdf / exceljs (non essayables ici sans Deno). OK ?
- **D-PM2-5 — Garde 40 logements / 7 niveaux et parcelle unique** (refus remboursé) — inchangé depuis PLANS-MOTEUR-1 ;
  relever plus tard (lot 4 perf, ou réunion des parcelles par `npm:@turf/turf`).
- **D-PM2-6 — Lots techniques bas** : demander à la conversation « maquette » de revoir les postes par logement des
  lots 14-16 avant d'ouvrir M12a à la vente ? (recommandé)

---

## 12. Vérifier puis basculer (PowerShell, tout en un)

```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
$ProjectRef = 'fwvrqngbafqdaekbdfnm'
git fetch origin
git bundle verify "$HOME\Downloads\plans-moteur-2.bundle"
git fetch "$HOME\Downloads\plans-moteur-2.bundle" plans-moteur-2:plans-moteur-2
git log --oneline main..plans-moteur-2
# Vérifications locales (dans un worktree)
git worktree add ..\mimmoza-plans-moteur-2 plans-moteur-2
cd ..\mimmoza-plans-moteur-2
cmd /c mklink /J node_modules ..\mimmoza-front-v2\node_modules
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test supabase/functions/copilot-chat/agent/plans-moteur-2.test.ts supabase/functions/mission-plans-v1/logique.test.ts supabase/functions/_shared/fichiers/fichiers.test.ts
npm test
npx tsc -b
node scripts/preparer-deploiement.mjs copilot-chat
node scripts/preparer-deploiement.mjs mission-plans-v1
cd ..\mimmoza-front-v2
git worktree remove ..\mimmoza-plans-moteur-2 --force
# Fusion et déploiement (après D-PM2-1)
git checkout main; git merge --ff-only plans-moteur-2
npx supabase functions deploy mission-plans-v1 --project-ref $ProjectRef --no-verify-jwt --yes
node scripts/preparer-deploiement.mjs copilot-chat
if ($LASTEXITCODE -eq 0) { node scripts/preparer-deploiement.mjs copilot-chat --verifier }
if ($LASTEXITCODE -eq 0) { npx supabase functions deploy copilot-chat --project-ref $ProjectRef --no-verify-jwt --yes }
git push origin main
# Allumage (après D-PM2-2 et publication de 2026-12-j) — partir de la VRAIE liste en production
$Actuels = '<valeur actuelle de COPILOT_INTERRUPTEURS, recopiée du tableau de bord Supabase>'
npx supabase secrets set "COPILOT_INTERRUPTEURS=$Actuels,COPILOT_MISSION_PLANS_MAQUETTE,COPILOT_MISSION_M12,COPILOT_MISSION_M08" --project-ref $ProjectRef
```
Si `main` a avancé : `git merge plans-moteur-2` au lieu de `--ff-only`. Retour : remettre `COPILOT_INTERRUPTEURS=$Actuels`
(immédiat) et rouvrir 2026-12-i depuis Tarifs. Vérification de la fonction après déploiement (doit répondre 401) :
`curl.exe -s -X POST "https://$ProjectRef.supabase.co/functions/v1/mission-plans-v1" -H "Content-Type: application/json" -d "{}"`
→ `{"ok":false,"raison":"appel réservé au serveur"}`.

Essai réel (après allumage) : mission sur Ascain (parcelle unique) avec M01, M03, M06, M07, M08, M12a, M13 → PDF ouvert,
total M12a = total de « Voir la DPGF complète » de la maquette ouverte depuis la carte M07.
