# BANQUE-FORME-1 — journal (mission BANQUE-002A)

Branche `banque-forme-1`, créée depuis `mpp-integration-15` (a61e9c5b). Objet : corriger au niveau du **modèle générique
et des rendus** (PDF, Word) les défauts de forme relevés par `AUDIT-BANQUE-1.md` § 3 « Défauts de forme » (points 3 à 6
et 8), **sans toucher au contenu du dossier banque** (`dossierBanque.ts`, `donneesProjet.ts`, `DocumentsProjet.tsx`
et `exporterDossierProjet.ts` non modifiés : occupés ou hors périmètre).

Fichiers modifiés : `src/spaces/copilot/rendu/export/documentExport.ts`, `documentExportPdf.ts`, `documentExportWord.ts`,
`couverture.ts`, `couverturePdf.ts`, `couvertureWord.ts`. Nouveau test : `banqueForme1.test.ts`. Aucun test existant modifié.

## 1. Accords de « non renseigné »

`documentExport.ts` — AVANT :
```ts
export const NON_RENSEIGNE = 'non renseignée';
```
APRÈS (la constante est gardée, même valeur) :
```ts
/** Forme historique (féminin singulier), gardée pour compatibilité. Pour accorder, utiliser `nonRenseigne()`. */
export const NON_RENSEIGNE = 'non renseignée';
export function nonRenseigne(genre: 'm' | 'f' = 'f', nombre: 's' | 'p' = 's'): string {
  return `non renseigné${genre === 'f' ? 'e' : ''}${nombre === 'p' ? 's' : ''}`;
}
export const NON_RENSEIGNE_M = nonRenseigne('m');        // non renseigné
export const NON_RENSEIGNE_F = nonRenseigne('f');        // non renseignée
export const NON_RENSEIGNES_M = nonRenseigne('m', 'p');  // non renseignés
export const NON_RENSEIGNEES_F = nonRenseigne('f', 'p'); // non renseignées
export const estNonRenseigne = (v) => /^non renseign[ée]e?s?$/.test(v.trim());   // remplace `=== NON_RENSEIGNE`
export function nonRenseignePour(libelle: string): string  // genre/nombre du 1er nom du libellé, lexique FERMÉ ;
                                                          // mot inconnu → « non renseignée » (rien n'est deviné)
```
Lexique : masculin (chiffre, coût, résultat, nombre, prix, document, programme, ratio, taux, bilan, planning, seuil,
montant, calendrier, foncier, terrain, permis, apport), masculin pluriel (fonds, risques, postes, frais, honoraires),
féminin (commune, parcelle, zone, surface, marge, hauteur, emprise, référence, adresse, date, durée, synthèse, étude,
garantie, autorisation, maîtrise, trésorerie), féminin pluriel (typologies, règles, hypothèses, sensibilités, références).

### Correctif à appliquer par le lot de raccordement dans `dossierBanque.ts` (NON appliqué ici)

AVANT (l. 88) :
```ts
const cle = (libelle: string, valeur: string, source: string) => cles.push([libelle, valeur, valeur === NON_RENSEIGNE ? '—' : source]);
```
APRÈS :
```ts
const cle = (libelle: string, valeur: string, source: string) => {
  const v = estNonRenseigne(valeur) ? nonRenseignePour(libelle) : valeur;
  cles.push([libelle, v, estNonRenseigne(v) ? '—' : source]);
};
```
(import : `estNonRenseigne, nonRenseignePour` depuis `./documentExport.ts`). Même principe pour les tableaux
« Élément / Valeur / Source » (l. 123-127, 152) : `valeur ?? nonRenseignePour(libelle)`.

**Conflit à arbitrer par Albé** : `dossierBanque.test.ts` (test « dossier incomplet ») vérifie le texte exact
`'non renseignée'` pour « Chiffre d’affaires TTC », « Coût total HT », « Résultat avant impôt », « Prix de marché — neuf ».
Après ce correctif, ces lignes deviendraient « non renseigné » : le test existant devra être mis à jour par le lot de
raccordement, **avec l'accord d'Albé** (règle : on ne modifie pas un test existant sans décision).

## 2. Formules tronquées (Σ)

Cause : `textePdf` (police standard WinAnsi) supprime « Σ » → « 6 % × base travaux ( lignes ci-dessus) ». Constat
supplémentaire : « Σ encours de crédit en début de mois × 4 % / 12 » devenait « encours de crédit … » (formule fausse,
sans parenthèse orpheline pour le signaler).

`documentExport.ts` — APRÈS (nouveau) : `sansSigma(t)`, pure et idempotente :
« (Σ lignes ci-dessus) » → « (somme des lignes ci-dessus) » ; « Σ encours » → « somme des encours » ;
« Σ section foncier » → « somme de la section foncier » ; « Σ coût HT » → « somme du coût HT » ; « −Σ (flux) » → « −somme (flux) ».

`documentExportPdf.ts` — AVANT :
```ts
import { textePdf as T } from '../../agent/rapport/rapportTexte.ts';
```
APRÈS :
```ts
import { textePdf } from '../../agent/rapport/rapportTexte.ts';
export const textePdfDocument = (s: string): string => typoRendu(textePdf(sansSigma(s)));
const T = textePdfDocument;
```
`documentExportWord.ts` : chaque texte (titres, paragraphes, puces, cellules, titres de tableaux) passe par
`texteRendu = typoRendu(sansSigma(t))` ; AVANT `text: t` → APRÈS `text: R(t)` ; `table(tete, lignes)` → `table(teteBrute,
lignesBrutes)` avec `const tete = teteBrute.map(R), lignes = lignesBrutes.map((l) => l.map(R));`.
Le modèle garde son texte d'origine (« Σ ») : seul le rendu change.

## 3. Typographie française

`documentExport.ts` — APRÈS (nouveau) : `typoRendu(t)` + `INSECABLE = '\u00a0'`. Seules des espaces sont ajoutées
ou rendues insécables (chiffres, identifiants, dates, références « p. 29 », adresses web inchangés ; idempotente) :
« 2% » → « 2 % », « 0€ » → « 0 € », « 5%/an » → « 5 %/an », « 4,8 % » (insécable), « 1 020 m² », « 4 208 204 € ».

Police du PDF : Helvetica standard, jeu WinAnsi : l'octet 0xA0 est dessiné comme une espace (vérifié : le flux du PDF
contient `2\xa0%`, `136\xa0800\xa0\x80`). La métrique de jsPDF ne connaissait pas U+00A0 (0,53 em au lieu de 0,278 em) :
`alignerLargeurInsecable(doc)` lui donne la largeur de l'espace (appelé au début de `construirePdfDocument`).
`textePdf` transforme U+00A0 en espace normale : `typoRendu` est donc appliquée APRÈS `textePdf` (ordre : Σ → police → typo).

**Constat honnête sur l'audit** : dans le PDF d'avant, le texte réel était déjà « 2 % », « 0 € », « 5 % » (`pdftotext -raw`) ;
les « 2% », « 0€ », « 5% » relevés venaient de `pdftotext -layout`, qui recolle les colonnes. Les espaces sont maintenant
insécables (aucune coupure entre le nombre et « % » / « € »), et les cas réellement collés sont corrigés.

## 4. Jargon interne : source courte et légende

`documentExport.ts` — `sourceLisible` APRÈS (ajout avant le nettoyage existant) :
```ts
export const SOURCE_CALCUL_MIMMOZA = 'calcul Mimmoza';
// « Bilan promoteur — moteur de bilan Mimmoza, calcul du 02/12/2026 » → « calcul Mimmoza »
// « SDP × 0,85 [H] — Bilan promoteur — moteur de bilan Mimmoza, calcul du … » → « SDP × 0,85 [H] — calcul Mimmoza »
// « Bilan Mimmoza (moteur de bilan), 02/12/2026 » → « calcul Mimmoza »
s = s.replace(RE_MOTEUR_BILAN, SOURCE_CALCUL_MIMMOZA);
```
Comportements existants gardés (« [H] valeur par défaut du bilan Mimmoza », « barème Mimmoza indexé BT01 »).

Modèle générique — AVANT : pas de légende. APRÈS :
```ts
readonly legende?: LegendeDocument;   // dans DocumentExport, facultatif
export interface LegendeDocument { readonly titre: string; readonly lignes: readonly string[] }
export function legendeSources(o: { dateCalcul?: string | null; hypotheses?: boolean } = {}): LegendeDocument
// → { titre: 'Lecture du document', lignes: ['[H] = hypothèse par défaut ou non officielle, à remplacer par une donnée de l’opération.',
//      'calcul Mimmoza = montant ou surface issu du bilan promoteur calculé par Mimmoza (calcul du 02/12/2026).'] }
```
Rendu PDF : bloc « Lecture du document » après le titre et le bandeau, avant la section 1 (`if (d.legende) legende(d.legende);`).
Rendu Word : même place (titre en gras + lignes grises). `textesDuDocument` inclut la légende. Sans légende : rendu inchangé.

### Correctif à appliquer par le lot de raccordement dans `dossierBanque.ts` (NON appliqué ici)
AVANT (l. 84) : `const srcB = b ? sourceBilan(b) : NON_RENSEIGNE;`
APRÈS : `const srcB = b ? SOURCE_CALCUL_MIMMOZA : NON_RENSEIGNE;` (garder `sourceBilan(b)` dans la phrase « Source de
tous les montants : … », qui porte la date), et dans l'objet renvoyé (l. ~330) ajouter :
`legende: legendeSources({ dateCalcul: b?.calculeLe ? dateFr(b.calculeLe) : null, hypotheses: true }),`
**Conflit à arbitrer par Albé** : `dossierBanque.test.ts` vérifie
`/^SDP × 0,85 \[H\] — Bilan promoteur — moteur de bilan Mimmoza, calcul du 02\/12\/2026$/` (SHAB, tableau 1) : il
faudra le mettre à jour avec son accord. « barème Mimmoza » et « Point à confirmer … TTC ou HT ? » (audit § 3.3) : non
traités (contenu du dossier).

## 5. Cellules trop étroites (« 16 (1 / 020 m²) »)

`documentExportPdf.ts` — AVANT :
```ts
styles: { font: 'helvetica', fontSize: tete.length >= 5 ? 7.6 : 8.3, cellPadding: 1.8, … },
```
APRÈS :
```ts
export const RE_COLONNE_VALEUR = /^(?:valeur|montant|ca\b|co[uû]t|r[ée]sultat|marge|dur[ée]e|tva|part\b)/i;
export const LARGEUR_MIN_VALEUR = 22; // mm
// pour chaque colonne dont l'en-tête correspond : minCellWidth = max(22 mm, plus long mot insécable + marges), ≤ 32 % de la largeur
columnStyles, styles: { font: 'helvetica', fontSize: taille, cellPadding: marge, … },
```
Avec les espaces insécables (§ 3), jsPDF et autotable ne coupent plus entre chiffres groupés ni entre nombre et unité
(autotable découpe sur `[^\S\u00A0]+`, jsPDF sur l'espace normale).

## 6. Couverture : porteur et couverture sans illustration

`couverture.ts` — APRÈS (facultatif ; **comportement par défaut inchangé**) :
```ts
interface OptionsCouverture { …; readonly porteur?: string | null; readonly sansIllustration?: boolean }
interface CouvertureDocument { …; readonly porteur?: string; readonly sansIllustration?: boolean }
type ImageCouverture = … | { id: 'couverture'; source: 'aucune'; legende: '' }   // nouvelle variante
export const PRESENTE_PAR = 'Présenté par';
```
- `porteur` (raison sociale saisie, espaces normalisées ; vide = absent) : « Présenté par SCCV … » sous le nom du projet
  (PDF `couverturePdf.ts`, Word `couvertureWord.ts`) et dans `textesCouverture`.
- `sansIllustration: true` : sans visuel réel → `image.source = 'aucune'` (couverture typographique, aucune mention
  d'image) ; `couvertureSansVisuel` (visuel illisible) replie aussi sur « aucune ». Un visuel RÉEL reste utilisé.
- AVANT `couvertureSansVisuel` : `return c.image.source === 'illustration' ? c : { ...c, image: illustration(c.choix) };`
  APRÈS : `if (c.image.source !== 'projet') return c; return { ...c, image: c.sansIllustration ? SANS_IMAGE : illustration(c.choix) };`

### Paramètres pour le lot de raccordement (NON appliqué ici)
`exporterDossierProjet.ts` l. 76 — AVANT :
`couvertureDossierBanque(donnees, edite, { adresse: complements.adresse, illustration: options.illustration ?? null })`
APRÈS : `couvertureDossierBanque(donnees, edite, { adresse: complements.adresse, illustration: options.illustration ?? null, porteur: options.porteur ?? null, sansIllustration: options.sansIllustration ?? false })`
avec `OptionsExportDossier { …; readonly porteur?: string | null; readonly sansIllustration?: boolean }`. La ligne 78
(`img = c.image.source === 'illustration' ? await lireImageUrl(...) : null`) fonctionne telle quelle avec « aucune ».
Le champ de saisie du porteur (DocumentsProjet.tsx) relève de BANQUE-PIECES-1 / du raccordement. Logo : non traité.

## 7. Tests et contrôles (VM Linux, esbuild Linux 0.28.2 installé dans /tmp, supprimé ensuite)

Nouveau `src/spaces/copilot/rendu/export/banqueForme1.test.ts` — **8 / 8** : accords ; Σ (fonction, PDF, Word) ;
typographie (cas de l'audit, identifiants intacts, idempotence) ; insécables dans le PDF (largeur, découpage, octet 0xA0) ;
colonne « Valeur » ≥ 22 mm et « 16 (1 020 m²) » sur une ligne ; source « calcul Mimmoza » et légende en tête (PDF et
Word, absente = inchangé) ; couverture avec porteur et sans illustration (défaut inchangé, repli, PDF, Word) ; dossier
synthétique du moteur (« somme des lignes ci-dessus » en PDF et Word, modèle inchangé).

Non-régression SANS modification : `dossierBanque.test.ts` **8/8**, `integration11Couverture.test.ts` **6/6**,
`missionCarte3.test.ts` **4/4**, `brochure.test.ts` **10/10**, `etudeMarche.test.ts` **7/7**, `couverture.test.ts` **9/9**,
`agent/rapport/rapportExport.test.ts` **10/10**, `rendu/rendu.test.ts` **19/19**.

tsc (`tsconfig.app.json` étendu : `noUnusedLocals`, `noUnusedParameters`, types `node` ; fichiers : les 6 modifiés,
`exporterDossierProjet.ts`, le nouveau test) : **rc 0**. Configuration temporaire retirée. ESLint : non lancé (VM).

### PDF du projet synthétique de `dossierBanque.test.ts`, AVANT → APRÈS (`pdftotext`)
9 pages → 9 pages. Texte comparé sans espaces (`-raw`) : **seule différence = 7 « somme des » ajoutés** (formules),
aucun autre mot changé. Dossier incomplet : 4 pages, 26 « non renseign… » avant et après (contenu inchangé).
- `-layout`, section 6 — AVANT : `Logements libres   16 (1` / `020 m²)` → APRÈS : `Logements libres   16 (1 020 m²)`
- section 7 — AVANT : `VRD / raccordements  136 800 €  6 % × base travaux ( lignes ci-dessus)`
  → APRÈS : `VRD / raccordements  136 800 €  6 % × base travaux (somme des lignes ci-dessus)`
- AVANT : `Intérêts sur l'encours  48 917 €  encours de crédit en début de mois × 4 % / 12`
  → APRÈS : `Intérêts sur l'encours  48 917 €  somme des encours de crédit en début de mois × 4 % / 12`
- Simulation du raccordement (fichier temporaire, non livré : sources passées par `sourceLisible`, `legendeSources`,
  couverture `porteur: 'SCCV Les Tilleuls (FICTIVE)'`, `sansIllustration`) : « moteur de bilan » 10 → 1 occurrence
  (la phrase « Source de tous les montants », gardée exprès) ; `Surface habitable vendable  1 020 m²  SDP × 0,85 [H] — calcul Mimmoza` ;
  en tête : `Lecture du document` / `[H] = hypothèse par défaut…` / `calcul Mimmoza = … (calcul du 02/12/2026).` ;
  couverture : `Résidence des Tilleuls (FICTIF)` / `Présenté par SCCV Les Tilleuls (FICTIVE)`, sans illustration.

## 8. Limites
- Rien n'est visible dans le dossier banque réel tant que le lot de raccordement n'applique pas les correctifs des § 1,
  4 et 6 à `dossierBanque.ts` / `exporterDossierProjet.ts` (deux tests existants à mettre à jour avec l'accord d'Albé).
- Effet immédiat sur le dossier ET sur tout document rendu par `documentExportPdf/Word` (brochure en DocumentExport,
  utilisée seulement par les tests) : Σ en toutes lettres, espaces insécables, colonnes « Valeur » ≥ 22 mm.
- `typoRendu` rend insécable l'espace entre deux nombres quand le second a exactement 3 chiffres (« 12 345 ») : aucun
  caractère changé, seulement la coupure de ligne.
- `alignerLargeurInsecable` corrige la métrique Helvetica partagée de jsPDF (valeur juste, idempotente).
- Aucun essai dans un vrai navigateur ; ESLint non lancé.

## 9. Commandes PowerShell pour Albé
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -3 banque-forme-1
git worktree add ..\_wt-banque-forme-1 banque-forme-1
cd ..\_wt-banque-forme-1
cmd /c mklink /J node_modules ..\mimmoza-front-v2\node_modules
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/banqueForme1.test.ts
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/dossierBanque.test.ts src/spaces/copilot/rendu/export/integration11Couverture.test.ts src/spaces/copilot/rendu/export/missionCarte3.test.ts src/spaces/copilot/rendu/export/brochure.test.ts src/spaces/copilot/rendu/export/etudeMarche.test.ts src/spaces/copilot/rendu/export/couverture.test.ts src/spaces/copilot/agent/rapport/rapportExport.test.ts src/spaces/copilot/rendu/rendu.test.ts
npx tsc -p tsconfig.app.json --noEmit
npx eslint src/spaces/copilot/rendu/export/documentExport.ts src/spaces/copilot/rendu/export/documentExportPdf.ts src/spaces/copilot/rendu/export/documentExportWord.ts src/spaces/copilot/rendu/export/couverture.ts src/spaces/copilot/rendu/export/couverturePdf.ts src/spaces/copilot/rendu/export/couvertureWord.ts src/spaces/copilot/rendu/export/banqueForme1.test.ts
```

## 10. Récapitulatif pour Codex
```
Contexte : Mimmoza (React/Vite/TS), dépôt mimmoza-front-v2. Branche banque-forme-1 (base mpp-integration-15 = a61e9c5b),
non poussée. Mission BANQUE-FORME-1 : défauts de forme GÉNÉRIQUES du dossier banque (audit AUDIT-BANQUE-1 § 3), traités
dans le modèle générique et les rendus, SANS changer le contenu du dossier.
Fichiers : src/spaces/copilot/rendu/export/documentExport.ts, documentExportPdf.ts, documentExportWord.ts, couverture.ts,
couverturePdf.ts, couvertureWord.ts ; test neuf banqueForme1.test.ts (8/8). Aucun test existant modifié ; non-régression
OK (dossierBanque 8, integration11Couverture 6, missionCarte3 4, brochure 10, etudeMarche 7, couverture 9, rapportExport 10,
rendu 19) ; tsc rc 0.
Ajouts : nonRenseigne(genre, nombre) + NON_RENSEIGNE_M/_F/NON_RENSEIGNES_M/NON_RENSEIGNEES_F + estNonRenseigne +
nonRenseignePour(libelle) (NON_RENSEIGNE inchangé) ; sansSigma (Σ → « somme des / de la / du ») appliqué AVANT textePdf
(PDF) et dans le Word ; typoRendu (U+00A0 avant % et €, milliers, nombre+unité ; identifiants intacts) appliquée APRÈS
textePdf ; alignerLargeurInsecable(doc) (métrique jsPDF de 0xA0) ; colonnes « Valeur/Montant… » minCellWidth ≥ 22 mm ;
sourceLisible : « Bilan promoteur — moteur de bilan Mimmoza, calcul du … » → « calcul Mimmoza » (SOURCE_CALCUL_MIMMOZA) ;
DocumentExport.legende?: { titre, lignes } rendue en tête (PDF, Word) + legendeSources({ dateCalcul, hypotheses }) ;
couverture : options porteur (« Présenté par … ») et sansIllustration (ImageCouverture source 'aucune'), défaut inchangé.
À FAIRE par le lot de raccordement (non fait ici, fichiers occupés) : dans dossierBanque.ts, helper cle() → valeur
estNonRenseigne ? nonRenseignePour(libelle) ; srcB → SOURCE_CALCUL_MIMMOZA (garder sourceBilan dans la phrase « Source
de tous les montants ») ; ajouter legende: legendeSources({ dateCalcul }) ; dans exporterDossierProjet.ts passer porteur
et sansIllustration à couvertureDossierBanque. Deux assertions de dossierBanque.test.ts (texte exact « non renseignée »
pour CA/Coût/Résultat/Prix neuf ; source SHAB « … moteur de bilan Mimmoza … ») devront être mises à jour avec l'accord
d'Albé. Journal : docs/mon-petit-promoteur/BANQUE-FORME-1-journal.md.
```
