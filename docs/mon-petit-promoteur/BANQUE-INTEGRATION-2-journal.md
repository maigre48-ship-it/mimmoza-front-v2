# BANQUE-INTEGRATION-2 — Raccordement de BANQUE-FORME-1 et BANQUE-MARCHE-NEUF-1 au dossier de financement (agent BANQUE-RACCORD-1)

Date : 08/12/2026. Branche `banque-integration-2`, créée depuis `banque-integration-1` (2557c214). Travail fait dans une copie
`git clone --shared` à extraction partielle (`/tmp/banque-raccord-1`), branche rapatriée par `git fetch`. Aucun push, aucun
déploiement, aucune dépense, aucune migration ; aucun checkout, stash ni reset dans le dossier principal. `copilot-chat/**`,
`_shared/**` (hors fusion de banque-marche-neuf-1), `supabase/migrations/**`, Studio, `src/lib/**`, `src/spaces/promoteur/**`,
`MimmozIAPage.tsx`, `copilot/types/**`, `docs/coordination/**` : non modifiés.

Décisions d'Albé appliquées (08/12/2026, 17 h 40) : D1 (assertions de `dossierBanque.test.ts`), D2 (seuils d'écart du prix de
sortie), D3 (date de démarrage = début des travaux), D4 (assertion de BANQUE-004 dans `banquePieces1.test.ts`, confirmée,
inchangée ici).

## 1. Fusions

| Ordre | Branche | Commit | Mode | Conflits |
|---|---|---|---|---|
| 1 | `banque-forme-1` | 54125d51 | `--no-ff`, fusion 195051d5 | aucun |
| 2 | `banque-marche-neuf-1` | 457d292f | `--no-ff`, fusion b48c11a4 | aucun |

Journaux lus : `BANQUE-FORME-1-journal.md`, `BANQUE-MARCHE-NEUF-1-journal.md`, `BANQUE-INTEGRATION-1-journal.md` (conservés tels quels).
Aucun conflit textuel : les deux branches ne touchaient pas `dossierBanque.ts` (leurs correctifs y étaient seulement écrits
AVANT → APRÈS dans leurs journaux, appliqués ci-dessous). `_shared/marche/prixNeuf.ts` et son test arrivent par la fusion ;
aucune modification supplémentaire dans `_shared/**`.

**Effet de bord de la fusion constaté (non corrigé, décision d'Albé nécessaire)** : `banqueTresorerie1.test.ts`, test 8
« PDF et Word : nouveaux tableaux rendus », assertion `assert.ok(/\d €/.test(xml));` échoue dès la fusion de banque-forme-1
seule (vérifié sur le commit de fusion 195051d5, avant toute autre modification) : la typographie de BANQUE-FORME-1 met une
espace INSÉCABLE entre le nombre et « € » dans le Word (`4 208 204\u00a0€`). Ce n'est ni un changement de date ni une
assertion autorisée par D1 : je ne l'ai PAS modifiée. Correctif proposé puis AUTORISÉ par Albé le 08/12 à 18 h 20 et appliqué (§ 5 bis) :
AVANT `assert.ok(/\d €/.test(xml));` → APRÈS `assert.ok(/\d[ \u00a0]€/.test(xml));`.

## 2. Correctifs de BANQUE-FORME-1 appliqués

### 2.1 Accords de « non renseigné » (`dossierBanque.ts`)
AVANT :
```ts
const cle = (libelle: string, valeur: string, source: string) => cles.push([libelle, valeur, valeur === NON_RENSEIGNE ? '—' : source]);
```
APRÈS :
```ts
const cle = (libelle: string, valeur: string, source: string) => {
  const v = estNonRenseigne(valeur) ? nonRenseignePour(libelle) : valeur;
  cles.push([libelle, v, estNonRenseigne(v) ? '—' : source]);
};
export const accorderLigne = (l: readonly string[]): string[] => (estNonRenseigne(l[1]) ? [l[0], nonRenseignePour(l[0]), ...l.slice(2)] : [...l]);
```
`accorderLigne` est appliquée aux tableaux « Élément / Valeur / Source » de la section 2, à l'enveloppe constructible (section 3)
et au tableau « Résultat » de la section 7 (`lignes: [...]` → `lignes: ([...] as string[][]).map(accorderLigne)`).
Lexique de `documentExport.ts` complété de deux mots (fermé, rien n'est deviné) : `ecart: ['m','s']` (« Écart prix de sortie /
marché ») et `niveaux: ['m','p']`. Aucune comparaison `=== NON_RENSEIGNE` ne subsistait dans `dossierBanqueFinancement.ts`,
`dossierBanquePieces.ts`, `exporterDossierProjet.ts`, `DocumentsProjet.tsx` ni `piecesDeclarees.ts`.
**Non accordé (limite)** : les lignes « non renseignée » du plan de financement (`dossierBanqueFinancement.ts` : « Fonds propres /
prix de revient », « Besoin maximal », « Pré-commercialisation », « Fonds propres apportés ») sont verrouillées mot pour mot par
`banqueTresorerie1.test.ts` et `banqueIntegration1.test.ts` (assertions non couvertes par D1).

### 2.2 Source courte et légende
AVANT : `const srcB = b ? sourceBilan(b) : NON_RENSEIGNE;`
APRÈS :
```ts
const srcB = b ? SOURCE_CALCUL_MIMMOZA : NON_RENSEIGNE;   // colonnes Source : « calcul Mimmoza »
const srcBDate = b ? sourceBilan(b) : NON_RENSEIGNE;      // phrases « Source de tous les montants » et « Chaque scénario… » : date gardée
…
legende: legendeSources({ dateCalcul: b?.calculeLe ? dateFr(b.calculeLe) : null, hypotheses: true }),
```
Ajouts dans le même esprit (jargon « moteur de bilan » dans les colonnes Source) : `dossierBanqueFinancement.ts`
`srcT` AVANT `'calcul de trésorerie mensuel du moteur de bilan Mimmoza'` → APRÈS `'calcul de trésorerie mensuel Mimmoza'` ;
phases AVANT `'calcul de trésorerie du moteur de bilan Mimmoza'` → APRÈS `'calcul de trésorerie Mimmoza'` ; synthèse
financière seule (`dossierBanque.ts`) AVANT `Bilan Mimmoza (moteur de bilan), 02/12/2026` → APRÈS `calcul Mimmoza, 02/12/2026`.
Gardés exprès : la phrase datée « Source de tous les montants : Bilan promoteur — moteur de bilan Mimmoza, calcul du … »,
« Chaque scénario … Source : … » et, avec pièces, « ne proviennent pas du moteur de bilan Mimmoza » (verrouillée par
`banquePieces1.test.ts`).

### 2.3 Couverture : porteur et sans illustration
`couverture.ts` — NOUVEAU (pur) :
```ts
export function couvertureAvecOptionsBanque(c, o: { porteur?: string | null; sansIllustration?: boolean } = {}): CouvertureDocument
export const NOTE_SANS_ILLUSTRATION = 'Couverture sans illustration : le projet n’a pas de visuel. Choisissez une illustration pour en ajouter une, avec la mention « Illustration — ne représente pas le projet ».';
```
`exporterDossierProjet.ts` — AVANT :
```ts
export interface OptionsExportDossier { readonly illustration?: CleIllustration | null }
…
    let c = couvertureDossierBanque(donnees, edite, { adresse: complements.adresse, illustration: options.illustration ?? null });
```
APRÈS :
```ts
export interface OptionsExportDossier { readonly illustration?: CleIllustration | null; readonly sansIllustration?: boolean }
…
    let c = couvertureDossierBanque(donnees, edite, { adresse: complements.adresse, illustration: options.illustration ?? null });
    if (nature === 'dossier_banque') c = couvertureAvecOptionsBanque(c, { porteur: pieces.promoteurSociete ?? null, sansIllustration: options.sansIllustration ?? !options.illustration });
```
Pourquoi un post-traitement plutôt que les options passées à `couvertureDossierBanque` (recette du journal BANQUE-FORME-1) :
`integration11Couverture.test.ts` et `couverture.test.ts` vérifient le TEXTE exact de cet appel ; il est gardé intact.
`DocumentsProjet.tsx` — AVANT : `noteIllustrationCouverture(donnees, illustration)` ; APRÈS : liste sur « Automatique » et projet
sans visuel → `NOTE_SANS_ILLUSTRATION` (sinon la phrase d'origine).
- Porteur = raison sociale de la société de promotion DÉCLARÉE (`promoteurSociete`) ; absente = rien d'affiché (la SCCV n'est
  pas reprise) — remplacé le 08/12 à 18 h 20 : à défaut, nom de la SCCV (§ 5 bis).
- **Arbitrage (confirmé par Albé le 08/12, 18 h 20)** : la liste « Illustration de couverture » (INTEGRATION-11, décision du 07/12) est gardée :
  sur « Automatique », couverture SANS illustration ; une illustration CHOISIE dans la liste reste imprimée, avec sa mention.
  Un visuel réel du projet est toujours utilisé.
- Le modèle (`dossierBanqueDepuisProjet(...).couverture`) est inchangé (verrouillé par `couverture.test.ts` et
  `banquePieces1.test.ts`) ; seul l'export du navigateur applique porteur et absence d'illustration. Brochure inchangée.

## 3. Correctif de BANQUE-MARCHE-NEUF-1 (§ 5 de son journal) et seuils D2

`dossierBanqueFinancement.ts` — NOUVEAU réglage nommé :
```ts
export const SEUILS_ECART_PRIX_SORTIE = Object.freeze({ neufMaxPct: 15, ancienMaxPct: 30 }); // décision D2 d'Albé du 08/12/2026
```
`dossierBanque.ts` — AVANT : `const marche = d.marche ? documentDepuisBloc(d.marche, editeLe) : null;`
APRÈS :
```ts
const hPrixM = hyp(b, 'prixVenteEurM2'), hBaseM = hyp(b, 'basePrixVente'), hTvaM = hyp(b, 'tvaVentePct');
const baseM = hBaseM && !estDefaut(hBaseM) && (hBaseM.valeur === 'TTC' || hBaseM.valeur === 'HT') ? hBaseM.valeur : null; // défaut [H] = base non précisée
const marche = d.marche ? documentDepuisBloc(d.marche, editeLe, { prixSortie: hPrixM && typeof hPrixM.valeur === 'number'
  ? { valeurEurM2: hPrixM.valeur, base: baseM, tauxTvaPct: baseM === 'HT' && hTvaM && typeof hTvaM.valeur === 'number' ? hTvaM.valeur : null } : null }) : null;
```
Synthèse (section 1) — APRÈS la ligne « Prix de marché — neuf (VEFA) » (valeur du neuf du TYPE du projet, ou « échantillon
insuffisant (N vente(s), minimum 5) — non publié », ou « absent des données — non estimé ») :
```ts
const ecartM = ind(/^Écart du prix de sortie retenu au marché$/);
cle('Écart prix de sortie / marché', ecartM?.valeur ?? NON_RENSEIGNE, ecartM ? sourceLisible(ecartM.source) : '—');
```
Section 5 — AVANT : `… — ${provenance(hPrix)}. À rapprocher des prix du neuf ci-dessus.` APRÈS : `… — ${provenance(hPrix)}.` suivi
d'un encadré (texte complet de l'écart ; ton « info » seulement pour un écart au neuf sous le seuil, sinon « alerte ») et, au-delà
des seuils D2, d'une ligne de vigilance reprise en section 11 :
```ts
export function alerteEcartPrixSortie(ec: EcartPrixSortie | null | undefined): string | null // null sous le seuil (strictement au-delà = alerte)
// « Marché : prix de sortie retenu au bilan supérieur de 106,8 % à la médiane de l’ancien (neuf non disponible), au-delà du
//   seuil de vigilance Mimmoza de +30 % applicable à l’ancien (base du prix retenu non précisée : TTC ou HT ? comparé tel quel) — prix de sortie à justifier. »
```
Base non précisée (défaut [H]) : écart calculé tel quel, marqué « base du prix retenu non précisée » (aucune supposition TTC).
Base HT : la TVA du bilan (`tvaVentePct`, hypothèse datée et sourcée) est transmise explicitement ; la conversion est écrite
dans le texte. Écart négatif : aucun seuil décidé, aucun point. La vigilance existante « prix du neuf (VEFA) non disponible »
est gardée.

## 4. D3 : date prévue de démarrage des TRAVAUX

`dossierBanqueFinancement.ts` — NOUVEAU :
```ts
export function moisUnOperation(demarrageTravaux: string | null, mois: readonly MoisTresorerie[]): string | null {
  const debTrav = mois.findIndex((m) => m.avancementTravauxPct > 0);
  return demarrageTravaux && debTrav >= 0 ? dateDuMois(demarrageTravaux, -debTrav) : null;
}
```
AVANT (`planFinancement`) : `const phases = phasesDuMoteur(r, debut); ech = echeancierTrimestriel(r.tresorerie, b, debut);`
APRÈS : `const debutOp = moisUnOperation(debut, r.tresorerie); const phases = phasesDuMoteur(r, debutOp); ech = echeancierTrimestriel(r.tresorerie, b, debutOp);`
Texte de la section 9 — AVANT : « Dates calculées à partir de la date de démarrage déclarée par l’utilisateur (annexe A), prise
comme premier mois de l’opération (mois 1 = mars 2027). » APRÈS : « Dates calculées à partir de la date prévue de démarrage des
travaux déclarée par l’utilisateur (annexe A) : premier mois des travaux = mars 2027 ; les phases antérieures du calcul
(acquisition, permis, délais de recours) sont remontées avec leurs durées (mois 1 = mars 2026, premier mois de l’opération). »
(même sens pour un paramètre explicite : « … fournie : … » ; sans date : « date de démarrage non renseignée (date prévue de
démarrage des travaux) » ; calcul sans mois de travaux : mois relatifs, dit).
`demarrageEffectif` — AVANT : paramètre explicite → origine `parametre` ; APRÈS : si le paramètre est le même mois que la date
déclarée (cas de l'export, qui passe `pieces.dateDemarrage`), origine `declaree` (le dossier cite l'annexe A).
Vigilance — AVANT « Planning : les phases du calcul (acquisition, permis, délais de recours) partent du mois 1 … » ; APRÈS, quand le
calendrier est daté : « Planning : les phases du calcul antérieures aux travaux (acquisition, permis, délais de recours) sont
remontées depuis la date prévue de démarrage des travaux avec les durées par défaut [H] ; elles ne reprennent pas les dates
déclarées du foncier et du permis (annexe A) — calendrier à rapprocher. »
`piecesDeclarees.ts` — AVANT `{ cle: 'dateDemarrage', piece: 'demarrage', libelle: 'Date de démarrage prévue', type: 'date' }`
APRÈS `{ …, libelle: 'Date prévue de démarrage des travaux', type: 'date', aide: 'ouverture du chantier ; les phases antérieures
(acquisition, permis, délais de recours) sont remontées dans le calendrier' }` ; `PiecesBanque.tsx` affiche l'aide sous un champ
date (un placeholder n'est pas visible sur un champ date). `dossierBanquePieces.ts` — AVANT `'Date de démarrage de l’opération :
non renseignée'` → APRÈS `'Date prévue de démarrage des travaux : non renseignée'`.
Gardés (verrouillés par des tests non couverts par les décisions) : titre de la pièce « Date de démarrage prévue »
(`banquePieces1.test.ts` l. 243), texte de l'incohérence « Date de démarrage prévue (…) antérieure à l’obtention du permis »
(l. 177 ; le contrôle devient juste avec D3), ligne `PIECES_BANCAIRES_NON_PRODUITES[5]` (`missionCarte3.test.ts`).

### Tests du jour mis à jour (dates attendues changées par D3), ligne par ligne
`banqueTresorerie1.test.ts` :
- l. 153 AVANT `'T1 (03/2027 à 05/2027)'` → APRÈS `'T1 (03/2026 à 05/2026)'`
- l. 157 AVANT `'mars 2028 à août 2029'` → APRÈS `'mars 2027 à août 2028'`
- l. 158 AVANT `/mois 1 = mars 2027/` → APRÈS `/mois 1 = mars 2026/`
- l. 204 AVANT `'T1 (03/2027 à 05/2027)'` → APRÈS `'T1 (03/2026 à 05/2026)'`
`banqueIntegration1.test.ts` :
- l. 94 AVANT `'T1 (03/2027 à 05/2027)'` → APRÈS `'T1 (03/2026 à 05/2026)'` (+ une ligne de commentaire D3)
- l. 96 AVANT `'mars 2028 à août 2029'` → APRÈS `'mars 2027 à août 2028'`
- l. 97 AVANT `/date de démarrage déclarée par l’utilisateur \(annexe A\), prise comme premier mois de l’opération \(mois 1 = mars 2027\)/`
  → APRÈS `/date prévue de démarrage des travaux déclarée par l’utilisateur \(annexe A\) : premier mois des travaux = mars 2027 ; .* \(mois 1 = mars 2026, premier mois de l’opération\)/`
  (la phrase vérifiée affirmait le sens contraire à D3 ; les dates changent avec elle)
- l. 99 AVANT `'T1 (06/2027 à 08/2027)'` → APRÈS `'T1 (06/2026 à 08/2026)'`
`banquePieces1.test.ts` : aucune modification (D4 confirmée).

### D1 : `dossierBanque.test.ts`, deux assertions
- l. 104 AVANT `/^SDP × 0,85 \[H\] — Bilan promoteur — moteur de bilan Mimmoza, calcul du 02\/12\/2026$/` → APRÈS `/^SDP × 0,85 \[H\] — calcul Mimmoza$/`
- l. 169 AVANT `for (const k of ['Chiffre d’affaires TTC', 'Coût total HT', 'Résultat avant impôt', 'Commune', 'Prix de marché — neuf']) assert.equal(…, 'non renseignée', k);`
  → APRÈS mêmes libellés, valeurs `'non renseigné'` (CA, coût, résultat, prix) et `'non renseignée'` (commune).

## 5. PDF : titre de section jamais seul en bas de page (`documentExportPdf.ts`)
AVANT : `const section = (titre: string) => { place(16); y += 3; …`
APRÈS :
```ts
export const LIGNES_MIN_APRES_TITRE = 12; // mm, environ 3 lignes
const section = (titre: string, suite = 0) => { place(Math.max(16, 9 + Math.min(Math.max(LIGNES_MIN_APRES_TITRE, suite), BAS - HAUT - 9))); y += 3; …
// appel : section(s.titre, debutElement(s.elements[0])) — hauteur du début du 1er élément : encadré entier (il ne se coupe pas),
// 3 lignes de paragraphe, 2 lignes de puce, titre de tableau + en-tête + 1re ligne.
```
Le reste du rendu est inchangé. Test de balayage (70 positions) : il échoue sur l'ancien code (« remplissage 35 : titre page 1,
contenu page 2 ») et passe sur le nouveau.

## 5 bis. Autorisation d'Albé du 08/12 18 h 20 (second commit de la branche)

Les quatre points du § 9 sont autorisés ; appliqués ainsi.

**1. `banqueTresorerie1.test.ts`, test 8 (seule ligne)** — l. 205 AVANT `assert.ok(/\d €/.test(xml));` → APRÈS
`assert.ok(/\d[ \u00a0]€/.test(xml)); // espace insécable (BANQUE-FORME-1), autorisé par Albé (08/12, 18 h 20)`.

**2. Couverture : illustration choisie gardée, « Automatique » sans illustration** — comportement déjà codé, désormais isolé
dans une fonction pure et testé de bout en bout. `couverture.ts` — NOUVEAU :
```ts
export function optionsCouvertureBanque(pieces, illustrationChoisie, forcer?): { porteur: string | null; sansIllustration: boolean }
// sansIllustration = forcer ?? !illustrationChoisie
```
`exporterDossierProjet.ts` — AVANT :
`if (nature === 'dossier_banque') c = couvertureAvecOptionsBanque(c, { porteur: pieces.promoteurSociete ?? null, sansIllustration: options.sansIllustration ?? !options.illustration });`
APRÈS : `if (nature === 'dossier_banque') c = couvertureAvecOptionsBanque(c, optionsCouvertureBanque(pieces, options.illustration, options.sansIllustration));`
Testé (banqueIntegration2) : projet sans visuel + illustration « maisons mitoyennes » choisie → illustration imprimée avec la
mention ; « Automatique » → aucune image ; visuel réel → toujours le visuel.

**3. Porteur** : raison sociale déclarée de la société de promotion, à défaut nom déclaré de la SCCV (espaces normalisées) ; ni
l'un ni l'autre → `porteur: null`, aucune ligne « Présenté par » (testé).

**4a. « non renseignée » du plan de financement accordés** (`dossierBanqueFinancement.ts`) — AVANT : `lignes: res` et
`lignes: lignesInd` ; `` `${NON_RENSEIGNE} (aucun apport saisi)` ``. APRÈS : `lignes: res.map(accorder)`, `lignes: lignesInd.map(accorder)`
avec `const accorder = (l) => (estNonRenseigne(l[1]) ? [l[0], nonRenseignePour(l[0]), ...l.slice(2)] : [...l]);` et
`` `${nonRenseignePour('Fonds propres apportés')} (aucun apport saisi)` ``. Lexique fermé de `documentExport.ts` complété :
`besoin` (m s), `credit` (m s), `ventes` (f p), `preventes` (f p). Résultats : « Fonds propres apportés : non renseignés (aucun
apport saisi) », « Fonds propres / prix de revient : non renseignés », « Besoin maximal… : non renseigné », « Préventes exigées… :
non renseignées », « Pré-commercialisation / CA TTC : non renseignée » (inchangé, féminin).

**4b. Titre de pièce** (`piecesDeclarees.ts`) — AVANT `{ cle: 'demarrage', libelle: 'Date de démarrage prévue', … }` → APRÈS
`libelle: 'Date prévue de démarrage des travaux'` ; incohérence AVANT `` `Date de démarrage prévue (${…}) antérieure à l’obtention du permis (${…}).` ``
→ APRÈS `` `Date prévue de démarrage des travaux (${…}) antérieure à l’obtention du permis (${…}).` ``.
(`PIECES_BANCAIRES_NON_PRODUITES[5]`, verrouillée par la liste du chat M17 et `missionCarte3.test.ts`, est inchangée.)

**Assertions mises à jour, ligne par ligne** :
- `banqueTresorerie1.test.ts` l. 72 AVANT `/^non renseignée/` → APRÈS `/^non renseignés/` (Fonds propres apportés)
- `banqueTresorerie1.test.ts` l. 80 AVANT `'non renseignée'` → APRÈS `'non renseignés'` (Fonds propres / prix de revient)
- `banqueTresorerie1.test.ts` l. 182 AVANT `'non renseignée'` → APRÈS `'non renseigné'` (Besoin maximal)
- `banqueTresorerie1.test.ts` l. 183 AVANT `'non renseignée'` → APRÈS `'non renseignés'` (Fonds propres / prix de revient)
- `banqueTresorerie1.test.ts` l. 205 : point 1 ci-dessus
- `banqueIntegration1.test.ts` l. 158 AVANT `'non renseignée'` → APRÈS `'non renseignés'` (Fonds propres / prix de revient)
- `banqueIntegration1.test.ts` l. 185 AVANT `'non renseignée', 'pas de ratio sans trésorerie rejouée'` → APRÈS `'non renseignés', …`
- `banquePieces1.test.ts` l. 177 AVANT `/démarrage prévue \(15\/01\/2026\) antérieure à l’obtention du permis/` → APRÈS
  `/Date prévue de démarrage des travaux \(15\/01\/2026\) antérieure à l’obtention du permis/`
- `banquePieces1.test.ts` l. 243 AVANT `'Date de démarrage prévue'` → APRÈS `'Date prévue de démarrage des travaux'`
- `banqueIntegration2.test.ts` (nouveau, à moi) : contrôle du câblage de l'export adapté ; 2 tests ajoutés (12 au total).
Inchangées car toujours justes : `banqueTresorerie1.test.ts` l. 82 et `banqueIntegration1.test.ts` l. 157 (pré-commercialisation,
« non renseignée » féminin).

## 6. Tests (VM Linux, `TMPDIR=/tmp/banque-raccord-1-tmp ESBUILD_MODULE=/opt/cowork-node-tools/node_modules/esbuild/lib/main.js`)

| `node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/…` | Résultat |
|---|---|
| `export/banqueIntegration2.test.ts` (NOUVEAU) | **12 / 12** (après § 5 bis) |
| `export/banqueIntegration1.test.ts` (4 lignes D3 + 2 lignes § 5 bis) | **5 / 5** |
| `export/banqueTresorerie1.test.ts` (4 lignes D3 + 5 lignes § 5 bis) | **8 / 8** |
| `export/banquePieces1.test.ts` (2 lignes § 5 bis) | **12 / 12** |
| `export/banqueForme1.test.ts` | **8 / 8** |
| `export/dossierBanque.test.ts` (D1) | **8 / 8** |
| `export/integration11Couverture.test.ts` | **6 / 6** |
| `export/missionCarte3.test.ts` | **4 / 4** |
| `export/brochure.test.ts` | **10 / 10** |
| `export/couverture.test.ts` | **9 / 9** |
| `export/etudeMarche.test.ts` | **7 / 7** |
| `export/etudeMarcheNeuf.test.ts` | **6 / 6** |
| `rendu.test.ts` | **19 / 19** |
| `node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/marche/*.test.ts` | **39 / 39** |
| `tsc --noEmit` (tsconfig.app.json + `noUnusedLocals`/`noUnusedParameters`, fichiers : dossierBanque, dossierBanqueFinancement, dossierBanquePieces, exporterDossierProjet, piecesDeclarees, documentExportPdf, documentExport, couverture, DocumentsProjet.tsx, PiecesBanque.tsx) | **0 erreur** |
| `tsc --noEmit` (types node) sur banqueIntegration2, banqueIntegration1, banqueTresorerie1, banquePieces1, dossierBanque (tests) | **0 erreur** |

`banqueIntegration2.test.ts` couvre : accords (synthèse, présentation, « Fonds propres » → « non renseignés ») et source « — » ;
légende exacte, « calcul Mimmoza » en colonnes, « moteur de bilan » seulement dans les phrases datées, légende avant la section 1
dans le PDF ; couverture (porteur normalisé, sans illustration, visuel réel gardé, PDF « Présenté par », câblage de l'export et
de l'écran, brochure sans couverture) ; neuf disponible (Grande-Ville fictive : écart +10 % sans alerte, +25 % avec alerte +15 %) ;
échantillon insuffisant (Bayonne réel : aucune valeur, écart non calculé) ; ancien seul (Ascain réel : +9,2 % sans alerte, 6 500 €
→ +36,6 % avec alerte +30 %) ; base non précisée et base HT (TVA du bilan écrite) ; bornes des seuils (15 / 15,1 ; 30 / 30,1 ;
négatif) ; D3 (phases mars 2026 → travaux mars 2027 à août 2028, T1 03/2026, paramètre explicite juin 2027, sans date, export
avec date déclarée en paramètre, `moisUnOperation`, libellé du champ, incohérence permis) ; titre orphelin (balayage) ; aucun
mot interdit sur 5 variantes.

## 7. PDF du projet synthétique complet (urbanisme + marché DVF fictif « Ville-Moyenne » + bilan du moteur + visuels ;
couverture comme à l'export, visuel non lisible hors navigateur → couverture typographique) — `pdftotext`

| | Avec pièces complètes | Sans pièces |
|---|---|---|
| Pages | **15** (14 pour BANQUE-INTEGRATION-1) | **12** |
| Ordre | couverture ; p. 2 légende + 1 ; p. 3 : 2, 3, 4 ; p. 4 : 5 ; p. 5 : 6, 7 ; p. 8 : 8, 9 ; p. 9 : 10 ; p. 11 : 11 ; p. 12 : 12 + Annexe A ; **p. 14 : Annexe B avec son contenu** | même ordre jusqu'à la 12 (p. 12) |
| « non renseigné(e)(s) » | **8** (1 « non renseigné », 4 « … ée », 2 « … ées », 1 « … és ») | **20** (2 / 12 / 3 / 3) |
| « moteur de bilan » (lignes jointes) | **3** (Source de tous les montants ; Chaque scénario ; montants déclarés de l'annexe A) | **2** |
| « conforme », « purgé », « norme bancaire » | 0 | 0 |

Les pages supplémentaires viennent des lignes nouvelles (écart, encadré, vigilance) et des titres qui ne restent plus seuls.

Extraits (`pdftotext -layout`, dossier avec pièces) :
1. Couverture (p. 1) : `DOSSIER DE FINANCEMENT` / `Résidence des Tilleuls (FICTIF)` / `Présenté par Promotion Fictive SAS` / `Adresse : non renseignée` / `Commune : Villefictive (64)` / `Référence cadastrale : 64999000AB0123` / `Édition du 08/12/2026   Établi avec Mimmoza` (aucune illustration ni mention).
2. Légende (p. 2) : `Lecture du document` / `[H] = hypothèse par défaut ou non officielle, à remplacer par une donnée de l’opération.` / `calcul Mimmoza = montant ou surface issu du bilan promoteur calculé par Mimmoza (calcul du 02/12/2026).`
3. Synthèse (p. 2) : `Chiffre d’affaires TTC   5 304 000 €   calcul Mimmoza` … `Prix de marché — ancien   2 514 €/m²` / `Prix de marché — neuf (VEFA)   absent des données — non estimé` / `Écart prix de sortie / marché   +106,8 % par rapport à l’ancien (neuf non disponible) — base du prix retenu non précisée   … ; prix de sortie : bilan du projet` ; vigilance (p. 11) : `Marché : prix de sortie retenu au bilan supérieur de 106,8 % à la médiane de l’ancien (neuf non disponible), au-delà du seuil de vigilance Mimmoza de +30 % applicable à l’ancien (base du prix retenu non précisée : TTC ou HT ? comparé tel quel) — prix de sortie à justifier.`
4. Indicateurs du comité (p. 8) : `Marge / chiffre d’affaires HT  4,8 %  résultat ÷ CA HT (bilan)  seuil de vigilance Mimmoza : alerte en dessous de 8 %  sous le seuil de vigilance` / `Fonds propres / prix de revient  19,1 % (déclaré)  apport DÉCLARÉ par l’utilisateur (annexe A) ÷ coût total HT …`
5. Planning (texte p. 8, phases et échéancier p. 9) : `Dates calculées à partir de la date prévue de démarrage des travaux déclarée par l’utilisateur (annexe A) : premier mois des travaux = mars 2027 ; les phases antérieures du calcul (acquisition, permis, délais de recours) sont remontées avec leurs durées (mois 1 = mars 2026, premier mois de l’opération).` ; phases `Acquisition 3 mois mars 2026 à mai 2026` / `Permis de construire 6 mois juin 2026 à novembre 2026` / `Purge des recours 3 mois décembre 2026 à février 2027` / `Travaux 18 mois mars 2027 à août 2028` ; échéancier `T1 (03/2026 à 05/2026)  0 €  83 265 €  365 € …  Encours 83 630 €`.
6. Annexe B (p. 14, en tête de page avec son contenu) : `Annexe B — Porteur et références` / `Informations déclarées par l’utilisateur, non vérifiées par Mimmoza : à justifier par les pièces indiquées.` / `Raison sociale de la société de promotion  Promotion Fictive SAS  déclaré par l’utilisateur le 08/12/2026 — justificatif à joindre`.

## 8. Limites
- (Levées le 08/12 à 18 h 20, § 5 bis : test 8 de banqueTresorerie1, accords du plan de financement, titre de pièce et
  incohérence.) Les PDF et extraits du § 7 sont ceux du premier commit : seuls changent depuis « non renseignés (aucun apport
  saisi) » / « non renseignées » dans le plan de financement et le titre « Date prévue de démarrage des travaux » de l'annexe A.
- Phases du calendrier : une durée « non renseignée » garde la forme féminine (durée).
- Phase « Purge des recours » : libellé du moteur, inchangé (lot chat annoncé par BANQUE-INTEGRATION-1).
- Le calendrier remonté reste fondé sur les durées par défaut [H] du moteur ; les dates déclarées du foncier et du permis ne sont
  pas reprises (vigilance « calendrier à rapprocher »).
- Porteur = société de promotion, à défaut SCCV (§ 5 bis) ; logo non traité.
- Couverture sans illustration seulement sur « Automatique » (confirmé par Albé le 08/12, 18 h 20) ; le libellé de la liste reste
  « Automatique (selon le programme) » (verrouillé par `integration11Couverture.test.ts`), la phrase sous la liste dit l'effet réel.
- Aucun essai dans un vrai navigateur ; ESLint non lancé (VM).

## 9. Décisions pour Albé
Les quatre points posés ici ont été tranchés le 08/12 à 18 h 20 (§ 5 bis). Aucune décision en attente pour ce lot.

## 10. Commandes PowerShell pour Albé
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -4 banque-integration-2
git worktree add ..\_wt-banque-integration-2 banque-integration-2
cd ..\_wt-banque-integration-2
cmd /c mklink /J node_modules ..\mimmoza-front-v2\node_modules
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/banqueIntegration2.test.ts
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/banqueIntegration1.test.ts
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/banqueTresorerie1.test.ts
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/banquePieces1.test.ts
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/banqueForme1.test.ts
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/dossierBanque.test.ts
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/integration11Couverture.test.ts
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/missionCarte3.test.ts
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/brochure.test.ts
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/couverture.test.ts
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/etudeMarche.test.ts
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/etudeMarcheNeuf.test.ts
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/rendu.test.ts
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/marche/blocEtudeMarche-tranche.test.ts supabase/functions/_shared/marche/etudeMarche-reel.test.ts supabase/functions/_shared/marche/etudeMarche.test.ts supabase/functions/_shared/marche/marche2-gardes.test.ts supabase/functions/_shared/marche/prixNeuf.test.ts
npx tsc -p tsconfig.app.json --noEmit
```

## 11. Récapitulatif pour Codex
```
MISSION BANQUE-RACCORD-1 / BANQUE-INTEGRATION-2 — dépôt mimmoza-front-v2, branche banque-integration-2 (base banque-integration-1
= 2557c214), non poussée. Fusions --no-ff sans conflit : banque-forme-1 (54125d51 : accords nonRenseignePour/estNonRenseigne,
SOURCE_CALCUL_MIMMOZA, legendeSources, typographie, Σ en toutes lettres, couverture porteur/sansIllustration) puis
banque-marche-neuf-1 (457d292f : _shared/marche/prixNeuf.ts, documentDepuisBloc(bloc, editeLe, { prixSortie }) avec ligne
« Écart du prix de sortie retenu au marché » et champ confrontation).
Raccordements (src/spaces/copilot/rendu/export/) :
- dossierBanque.ts : cle() accorde « non renseigné » au libellé (nonRenseignePour) ; accorderLigne() sur les tableaux des sections
  2, 3 (enveloppe) et 7 (Résultat) ; colonnes Source = « calcul Mimmoza » (sourceBilan daté gardé dans « Source de tous les
  montants ») ; legende: legendeSources({ dateCalcul }) ; prix de sortie (hyp prixVenteEurM2, base basePrixVente sauf défaut [H]
  = non précisée, TVA du bilan si HT) passé à documentDepuisBloc ; synthèse : « Prix de marché — neuf (VEFA) » (type du projet)
  + « Écart prix de sortie / marché » ; section 5 : encadré de l'écart ; alerteEcartPrixSortie() → vigilance section 11 au-delà
  de SEUILS_ECART_PRIX_SORTIE = { neufMaxPct: 15, ancienMaxPct: 30 } (dossierBanqueFinancement.ts, décision D2, « seuil de
  vigilance Mimmoza ») ; base non précisée = écart calculé tel quel et marqué.
- dossierBanqueFinancement.ts : D3 — la date (déclarée ou paramètre) est le démarrage des TRAVAUX ; moisUnOperation() remonte le
  mois 1 (premier mois de travaux du moteur placé à la date) ; phases et échéancier datés depuis ce mois 1 ; texte section 9 et
  vigilance planning adaptés ; demarrageEffectif : paramètre = même mois que la date déclarée → origine 'declaree' ; srcT sans
  « moteur de bilan ».
- couverture.ts : couvertureAvecOptionsBanque(c, { porteur, sansIllustration }) + NOTE_SANS_ILLUSTRATION ; exporterDossierProjet.ts
  (dossier banque seulement) : porteur = pieces.promoteurSociete, sansIllustration = options.sansIllustration ?? !options.illustration
  (illustration choisie dans la liste gardée) ; DocumentsProjet.tsx : phrase sous la liste.
- documentExportPdf.ts : section(titre, debutElement(1er élément)) — saut de page si le titre et ~3 lignes (ou l'encadré entier,
  ou titre de tableau + 1re ligne) ne tiennent pas ; LIGNES_MIN_APRES_TITRE = 12 mm.
- documentExport.ts : lexique + ecart (m s), niveaux (m p). piecesDeclarees.ts : champ « Date prévue de démarrage des travaux »
  (+ aide) ; PiecesBanque.tsx : aide affichée sous un champ date ; dossierBanquePieces.ts : manque « Date prévue de démarrage des
  travaux : non renseignée ».
Tests : NOUVEAU banqueIntegration2.test.ts 12/12 ; dossierBanque 8/8 (2 assertions D1) ; banqueIntegration1 5/5 et
banqueTresorerie1 8/8 (dates D3 ; test 8 : /\d €/ → /\d[ \u00a0]€/, espace insécable de BANQUE-FORME-1, autorisé) ;
banquePieces1 12/12, banqueForme1 8/8, integration11Couverture 6/6, missionCarte3 4/4, brochure 10/10, couverture 9/9,
etudeMarche 7/7, etudeMarcheNeuf 6/6, rendu 19/19, _shared/marche 39/39 ; tsc 0 erreur.
PDF du projet synthétique : 15 pages avec pièces (annexe B en tête de page avec son contenu), 12 sans ; 0 « conforme »,
« purgé », « norme bancaire ».
Autorisation d'Albé du 08/12 18 h 20 (second commit) : couverture → optionsCouvertureBanque(pieces, illustrationChoisie, forcer?)
dans couverture.ts (porteur = promoteurSociete, à défaut sccvNom, sinon aucune ligne « Présenté par » ; sansIllustration = pas
d'illustration CHOISIE ; illustration choisie gardée) ; plan de financement : lignes « Ressources » et « Indicateurs du comité »
accordées (accorder() + nonRenseignePour ; lexique + besoin, credit, ventes, preventes) ; pièce et incohérence renommées « Date
prévue de démarrage des travaux » ; assertions mises à jour ligne par ligne (banqueTresorerie1 l. 72, 80, 182, 183, 205 ;
banqueIntegration1 l. 158, 185 ; banquePieces1 l. 177, 243).
Règles : aucune donnée inventée ; jamais « conforme », « purgé », « norme bancaire » ; seuils = « seuil de vigilance Mimmoza ».
Journal : docs/mon-petit-promoteur/BANQUE-INTEGRATION-2-journal.md.
```
