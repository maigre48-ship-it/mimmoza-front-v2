# BANQUE-INTEGRATION-3 — fusion des lots de la nuit (fiche comité, grille de lots, classeur Excel, pièces jointes) et raccordements (journal)

Date : 08/12/2026 (nuit). Agent seul, sans réponse possible : les lectures retenues sont écrites ici (§ 6).
Branche `banque-integration-3`, créée depuis `banque-integration-2` (7e0e9727) dans une copie
`git clone --shared --no-checkout` à extraction partielle (`/tmp/banque-integ-3`), rapatriée dans le dépôt par
`git fetch /tmp/banque-integ-3 banque-integration-3:refs/heads/banque-integration-3`. Dossier principal (`main`) non touché,
aucune autre branche modifiée, aucun push, aucun déploiement, aucune dépense, aucun paquet ajouté.
Journaux lus avant de fusionner : BANQUE-FICHE-1, BANQUE-LOTS-1, BANQUE-TABLEUR-1, BANQUE-PJ-1 (sections « À raccorder » et décisions).

## 1. Fusions (sans avance rapide, dans l'ordre demandé)

| Ordre | Branche fusionnée | Commit de fusion | Conflits |
|---|---|---|---|
| 1 | `banque-fiche-1` (95fa545e) | 23f6a32d | aucun |
| 2 | `banque-lots-1` (95ab74ac) | 15a09663 | aucun |
| 3 | `banque-tableur-1` (c9e9913c) | 55de0ef1 | aucun |
| 4 | `banque-pj-1` (4520a5dd) | 66c1ffa1 | aucun |
| — | raccordements + tests | ba51a027 | — |

Aucun conflit : les quatre lots touchaient des fichiers disjoints (chaque agent avait laissé ses raccords « À raccorder »
dans son journal au lieu de modifier les fichiers des autres). Résolution ligne par ligne : sans objet.

## 2. Raccordements appliqués (AVANT → APRÈS)

Fichiers modifiés par les raccords (tous autorisés) : `rendu/export/dossierBanque.ts`, `dossierBanqueFinancement.ts`,
`ficheComite.ts`, `piecesDeclarees.ts`, `bilanTresorerieExcel.ts`, `dossierComplet.ts`, `exporterDossierProjet.ts`,
`components/DocumentsProjet.tsx`. NOUVEAU : `rendu/export/banqueIntegration3.test.ts`. AUCUNE assertion de test existante modifiée.

### 2.1 LOTS-1 § 6.1 — SHAB du bilan transmise (dossierBanque.ts)
AVANT
```ts
  if (!sansPieces) for (const annexe of [sectionPiecesDeclarees(pieces, { caTtc: complet?.caTtc ?? null, apportDeclareUtilise: fin.apportDeclareUtilise }), sectionPorteur(pieces)]) if (annexe) sections.push(annexe);
```
APRÈS
```ts
  if (!sansPieces) for (const annexe of [sectionPiecesDeclarees(pieces, { caTtc: complet?.caTtc ?? null, shabM2: complet?.programme?.shab_m2 ?? null, apportDeclareUtilise: fin.apportDeclareUtilise }), sectionPorteur(pieces)]) if (annexe) sections.push(annexe);
  if (options.annexesJointes) sections.push(sectionTableDesAnnexes(options.annexesJointes.table, options.annexesJointes.nonJointes));
```
(+ `import { sectionTableDesAnnexes } from './piecesJointes.ts';` ; la 2e ligne est le raccord PJ-1 § 6.2, voir 2.5.)

### 2.2 LOTS-1 § 6.2 — UN SEUL taux de pré-commercialisation (dossierBanqueFinancement.ts, bilanTresorerieExcel.ts, ficheComite.ts)
Une seule règle, nouvelle fonction pure `montantPrecommercialisationRetenu(pieces)` dans dossierBanqueFinancement.ts :
grille de prix déclarée → `etatCommercialisation(pieces.lots).montantReserveTtc` (lots réservés et actés) ; sinon montant
global déclaré (repli) — même règle que `montantReserveRetenu` de dossierBanquePieces.ts (annexe A). Libellé commun
`calculPrecommercialisation(origine)`. Import de `etatCommercialisation` depuis piecesDeclarees.ts (pas de cycle).

dossierBanqueFinancement.ts — AVANT
```ts
  const tauxPreco = tauxPrecommercialisation(pieces?.reservationsMontant, b.caTtc);
  if (tauxPreco !== null) {
    ligneRatio('Pré-commercialisation / CA TTC', tauxPreco, 'montant des réservations DÉCLARÉ (annexe A) ÷ CA TTC du bilan', S.preCommercialisationSurCaTtcMinPct, 'min');
    if (tauxPreco < S.preCommercialisationSurCaTtcMinPct) vigilance.push(`Indicateurs : pré-commercialisation de ${pct1(tauxPreco)} du CA TTC (réservations déclarées), en dessous …`);
```
APRÈS
```ts
  const preco = montantPrecommercialisationRetenu(pieces);
  const tauxPreco = tauxPrecommercialisation(preco.montant, b.caTtc);
  if (tauxPreco !== null) {
    ligneRatio('Pré-commercialisation / CA TTC', tauxPreco, calculPrecommercialisation(preco.origine), S.preCommercialisationSurCaTtcMinPct, 'min');
    if (tauxPreco < S.preCommercialisationSurCaTtcMinPct) vigilance.push(`Indicateurs : pré-commercialisation de ${pct1(tauxPreco)} du CA TTC (${preco.origine === 'grille' ? 'grille de prix déclarée' : 'réservations déclarées'}), en dessous …`);
```
Sans grille : textes et valeurs IDENTIQUES à avant (vérifié par banqueIntegration1 / banqueFiche1 inchangés et verts).

bilanTresorerieExcel.ts (onglet Synthèse) — AVANT
```ts
  const preco = tauxPrecommercialisation(options.pieces?.reservationsMontant, b.caTtc);
  ind('Pré-commercialisation / CA TTC', null, preco, preco === null ? '…' : 'montant des réservations DÉCLARÉ ÷ CA TTC du bilan', …);
```
APRÈS
```ts
  const retenu = montantPrecommercialisationRetenu(options.pieces);
  const preco = tauxPrecommercialisation(retenu.montant, b.caTtc);
  ind('Pré-commercialisation / CA TTC', null, preco, preco === null ? '…' : calculPrecommercialisation(retenu.origine), …);
```
(le libellé « Calcul » du classeur est désormais identique à celui de la section 7, « (annexe A) » compris.)

ficheComite.ts — la fiche lisait déjà la ligne de la section 7 (même taux sans rien changer). Ligne « Préventes » de
« État des pièces » — AVANT : `7 réservations, 1 357 911 € TTC` (montant global déclaré, même avec une grille) ;
APRÈS, seulement quand une grille existe : `3 lots réservés ou actés sur 4 (grille de prix), 912 600 € TTC` (montant
retenu pour le taux) ; sans grille : inchangé.

Contrôle : `banqueIntegration3.test.ts` vérifie le même taux dans la section 7, la fiche, la section 11, l'annexe A (deux
tableaux) et la cellule du classeur, puis balaie TOUTES les lignes du dossier qui parlent de pré-commercialisation.

### 2.3 LOTS-1 § 6.3 et PJ-1 § 6.1 — DocumentsProjet.tsx
AVANT
```tsx
import { PiecesBanque } from './PiecesBanque';
…
      {formulairePieces && <PiecesBanque key={clePieces} pieces={pieces} onChange={modifierPieces} aujourdhui={new Date().toISOString().slice(0, 10)} />}
```
APRÈS
```tsx
import { PiecesBanque } from './PiecesBanque';
import { PiecesJointesBanque } from './PiecesJointesBanque';
…
      {formulairePieces && <PiecesBanque key={clePieces} pieces={pieces} onChange={modifierPieces} aujourdhui={new Date().toISOString().slice(0, 10)} programme={donnees.bilan?.programme ?? donnees.programme ?? null} />}
      {formulairePieces && <PiecesJointesBanque key={`pj:${clePieces}`} messages={messages} complements={complements} optionsExport={{ illustration: illustrationDuChoix(illustration) }} />}
```
(+ deux lignes d'en-tête de commentaire.) Le bouton « Dossier complet (.zip) » est dans PiecesJointesBanque.tsx.

### 2.4 FICHE-1 n° 1 — titre « Pré-dossier » gardé à l'export (exporterDossierProjet.ts, `preparerDocument`)
AVANT `    d = { ...d, couverture: c };`
APRÈS `    d = { ...d, couverture: { ...c, titre: d.couverture.titre } };`
`preparerDocument` est commun à l'export simple (PDF / Word) et au « Dossier complet (.zip) » : les deux gardent le titre.

### 2.5 PJ-1 § 6.2 — option `annexesJointes` (table des annexes aussi dans le PDF simple et le Word)
dossierBanqueFinancement.ts — AVANT
```ts
export interface OptionsFinancement {
  readonly dateDemarrage?: string | null;
  readonly pieces?: PiecesDeclarees | null;
}
```
APRÈS
```ts
export interface OptionsFinancement {
  readonly dateDemarrage?: string | null;
  readonly pieces?: PiecesDeclarees | null;
  readonly annexesJointes?: { readonly table: readonly LigneAnnexe[]; readonly nonJointes: readonly string[] } | null;
}
```
dossierBanque.ts : voir 2.1 (section « Table des annexes — pièces jointes » en dernier ; le sommaire, construit depuis
les sections, la reprend). exporterDossierProjet.ts — AVANT
```ts
  let d = nature === 'dossier_banque' ? dossierBanqueDepuisProjet(donnees, edite, { pieces, dateDemarrage: pieces.dateDemarrage ?? null }) : brochureDepuisProjet(donnees, edite, complements);
```
APRÈS
```ts
  let d = nature !== 'dossier_banque' ? brochureDepuisProjet(donnees, edite, complements)
    : annexesJointes ? dossierBanqueDepuisProjet(donnees, edite, { pieces, dateDemarrage: pieces.dateDemarrage ?? null, annexesJointes })
    : dossierBanqueDepuisProjet(donnees, edite, { pieces, dateDemarrage: pieces.dateDemarrage ?? null });
```
(la forme sans pièce jointe garde la chaîne exacte exigée par banquePieces1.test.ts l. 266). L'export simple lit les pièces
jointes de la conversation (`piecesJointesListees` : stockage du navigateur ; illisible → aucune). `preparerDocument`
reçoit `annexesJointes` en 5e paramètre (défaut null) et renvoie aussi `pieces`.
dossierComplet.ts — AVANT : la table était toujours AJOUTÉE à la fin. APRÈS : si le dossier la porte déjà (option), elle
est REMPLACÉE à la même place par celle des pièces effectivement remises (pièce altérée ou illisible écartée) ; sinon
ajoutée en dernier, et au sommaire s'il existe. Le comportement de BANQUE-PJ-1 sans l'option est inchangé (banquePj1 vert).

### 2.6 TABLEUR-1 § 10 — classeur Excel dans « Dossier complet (.zip) »
dossierComplet.ts : 6e paramètre facultatif `options: OptionsDossierComplet = {}` (`classeur?: { nom, octets }`) ; le
classeur est placé après `table-des-annexes.pdf` et compté dans `empreintes-sha256.txt`. Sans lui, archive inchangée.
exporterDossierProjet.ts (`exporterDossierComplet`) — AVANT
```ts
  const { d, images, edite } = await preparerDocument('dossier_banque', messages, complementsSaisis, options);
  …
  const r = await assemblerDossierComplet(d, images, avecContenu, edite);
```
APRÈS
```ts
  const pj = await s.lister(conversation);
  const { d, images, edite, donnees, pieces } = await preparerDocument('dossier_banque', messages, complementsSaisis, options, annexesDesPieces(pj));
  …
  const { classeur } = construireClasseurBilanTresorerie(donnees, edite, { pieces, dateDemarrage: pieces.dateDemarrage ?? null });
  const octetsClasseur = new Uint8Array(await classeur.xlsx.writeBuffer() as ArrayBuffer);
  const r = await assemblerDossierComplet(d, images, avecContenu, edite, new Date(), { classeur: { nom: nomFichierBilanTresorerie(donnees, edite), octets: octetsClasseur } });
```
(exceljs chargé seulement au clic, par import dynamique, comme le bouton « Bilan et trésorerie (Excel) ».)

### 2.7 TABLEUR-1 — même vigilance VEFA (fiche, section 11, classeur)
Section 11 et classeur reprenaient déjà le même texte (`VIGILANCE_VEFA_JALONS`, via `planFinancement(...).vigilance`).
La fiche ne le reprenait pas (rang par défaut, hors des 5 points). ficheComite.ts — AVANT (`PRIORITES`)
```ts
  /^Marché : prix de sortie retenu/,
  /^Sensibilités/,
```
APRÈS
```ts
  /^Marché : prix de sortie retenu/,
  /^Appels de fonds VEFA/,
  /^Sensibilités/,
```
Le point est REPRIS mot pour mot (aucun point créé) ; dans l'exemple, il remplace « Sensibilités » en 5e position.

### 2.8 FICHE-1 n° 2 — durée du crédit sollicité (piecesDeclarees.ts, ficheComite.ts)
AVANT `  readonly creditSollicite?: number;` / APRÈS + `  readonly creditDureeMois?: number;`
AVANT `  { cle: 'creditSollicite', piece: 'credit', libelle: 'Montant de crédit sollicité (€)', type: 'montant' },`
APRÈS la même ligne + `  { cle: 'creditDureeMois', piece: 'credit', libelle: 'Durée du crédit sollicité (mois)', type: 'entier' },`
`validerChamp` accepte déjà le type `entier` (décimal refusé, négatif refusé). ficheComite.ts : la conversion
`(p as { creditDureeMois?: unknown })` devient `p.creditDureeMois`. Champ facultatif : absent, rien ne change (ni fiche
ni annexe A) ; présent, la fiche affiche « Durée du crédit | 24 mois (déclarée) » et l'annexe A la ligne déclarée.
Le champ apparaît dans le formulaire « Compléter le dossier banque » (pièce « Crédit ») — voir décision n° 4.

## 3. Raccordements NON faits (fichiers interdits à cet agent) — pour plus tard
1. Moteur (`supabase/functions/_shared/finance/bilan/types.ts` et `moteur.ts`) — exposer `decaissementsParSection` par mois
   pour supprimer la reconstruction des décaissements par nature du classeur (BANQUE-TABLEUR-1 § 10, correctif exact dans ce journal-là).
2. `supabase/functions/_shared/finance/bilan/programme.ts` — appels de fonds VEFA par jalons (fondations 35 %, hors d'eau 70 %,
   achèvement 95 %) ; tant qu'il n'est pas fait, la vigilance VEFA reste (fiche, section 11, classeur). Décision d'Albé requise
   (avancement correspondant à chaque jalon, journal TABLEUR-1 décision 2).
3. `supabase/functions/_shared/marche/prixNeuf.ts` — dernier « TTC ou HT ? » (BANQUE-FICHE-1 décision 2 ; demande aussi la
   modification de `banqueIntegration2.test.ts` l. 222-223, non faite).
4. Programme (moteur ou M06) — typologies T1…T5 pour pré-remplir la grille de lots avec des typologies réelles (BANQUE-LOTS-1 D1).
5. Chat (copilot-chat, MimmozIAPage.tsx) : aucun raccord demandé par les quatre journaux.
6. `package.json` — `pdf-lib` pour un PDF unique fusionné (BANQUE-PJ-1 § 2) : décision d'Albé, aucun paquet ajouté.

## 4. Tests (VM Linux, `TMPDIR=/tmp/banque-integ-3-tmp ESBUILD_MODULE=/opt/cowork-node-tools/node_modules/esbuild/lib/main.js`)

Commande : `node --import ./scripts/crochets-tests.mjs --test <fichier>`, un fichier par appel, au premier plan.

| Fichier | Résultat |
|---|---|
| `src/spaces/copilot/rendu/export/banqueIntegration3.test.ts` (NOUVEAU, 8 tests) | **8 / 8** (80 s) |
| `export/banqueFiche1.test.ts` | **7 / 7** |
| `export/banqueLots1.test.ts` | **7 / 7** |
| `export/banqueTableur1.test.ts` | **5 / 5** (69 s) |
| `export/banquePj1.test.ts` | **9 / 9** |
| `export/banqueIntegration2.test.ts` | **12 / 12** |
| `export/banqueIntegration1.test.ts` | **5 / 5** |
| `export/banqueTresorerie1.test.ts` | **8 / 8** |
| `export/banquePieces1.test.ts` | **12 / 12** |
| `export/banqueForme1.test.ts` | **8 / 8** |
| `export/dossierBanque.test.ts` | **8 / 8** |
| `export/integration11Couverture.test.ts` | **6 / 6** |
| `export/missionCarte3.test.ts` | **4 / 4** |
| `export/brochure.test.ts` | **10 / 10** |
| `export/couverture.test.ts` | **9 / 9** (après ajout de `public/illustrations/couverture/` à l'extraction partielle de la copie : le test lit les JPEG) |
| `export/etudeMarche.test.ts` | **7 / 7** |
| `export/etudeMarcheNeuf.test.ts` | **6 / 6** |
| `src/spaces/copilot/rendu/rendu.test.ts` | **19 / 19** |
| `tsc -p` (tsconfig.app.json + `noUnusedLocals` / `noUnusedParameters`) sur les 7 fichiers touchés + documentExport, documentExportPdf, documentExportWord, dossierBanquePieces, piecesJointes, piecesJointesIndexedDb, archiveZip, exporterBilanTresorerie + DocumentsProjet.tsx, PiecesBanque.tsx, PiecesJointesBanque.tsx | **0 erreur** |
| `tsc -p` (types node) sur `banqueIntegration3.test.ts` | **0 erreur** |
| ESLint | **non lancé jusqu'au bout** : dans la VM, le chargement de typescript-eslint depuis le node_modules monté dépasse 165 s (2 essais) ; à lancer sous Windows (script § 7). |

`banqueIntegration3.test.ts` couvre : (1) un seul taux — section 7, fiche, section 11, annexe A (2 tableaux), classeur
Excel (cellule et libellé « Calcul ») et balayage de toutes les lignes « pré-commercialisation » du dossier ; (2) même
vigilance VEFA fiche / section 11 / classeur ; (3) fiche sur UNE page (PDF : page 2, dernière ligne sur la même page, rien
en page 3, une page de plus exactement) avec pièces, grille et pièces jointes, préventes de la fiche = grille ; (4) table des
annexes dans le dossier avec l'option (dernière section, sommaire, texte du PDF simple, XML du Word), dossier inchangé
sans pièce jointe ; (5) archive : table une seule fois, classeur Excel joint (octets identiques, relu par ExcelJS, empreinte),
2 pièces intactes, ordre des fichiers, archive inchangée sans classeur, code de l'export du navigateur ; (6) titre
« Pré-dossier de financement » gardé par la couverture reconstruite (simulation de `preparerDocument`, couverture PDF,
archive) ; (7) câblage DocumentsProjet (programme, PiecesJointesBanque sous PiecesBanque), champ durée du crédit, SHAB
transmise à l'annexe A ; (8) aucun mot interdit (dossier complet, pré-dossier, fiche, classeur).

## 5. Exemples FICTIFS déposés dans `C:\Users\maigr\Dev\_mimmoza-agents\banque-nuit\`

Données : urbanisme FICTIF (Villefictive, 64999000AB0123), marché DVF « Ville-Moyenne » FICTIF, bilan = vraie sortie du
moteur unique (« Résidence des Tilleuls (FICTIF) »), pièces déclarées fictives (jeu `TOUTES` de banqueFiche1), grille
fictive de 4 lots (2 réservés, 1 acté, 1 libre), 2 pièces jointes fictives (PDF jsPDF « Compromis de vente FICTIF »,
image PNG 1 × 1). Couverture reconstruite comme dans le navigateur (aucune illustration choisie, aucun visuel du projet).

- `exemple-dossier-banque.pdf` — **17 pages**. Ordre : p. 1 couverture « DOSSIER DE FINANCEMENT » ; p. 2 fiche comité
  (seule) ; p. 3 titre, légende, sommaire, section 1 ; p. 4 sections 2-3 ; p. 5 sections 4-5 ; p. 6-8 sections 6-7 ;
  p. 9 sections 8-9 ; p. 10-11 section 10 ; p. 12 section 11 ; p. 13-15 section 12 et annexe A ; p. 16-17 annexe B et
  « Table des annexes — pièces jointes ». Occurrences de « non renseigné(e)(s) » (`pdftotext`, sans distinction de casse) :
  **13**. « conforme », « purgé », « norme bancaire » : **0**. Taux de pré-commercialisation : **17,2 %** partout
  (fiche, section 7, section 11, annexe A) ; seule autre valeur : « Taux sur le montant global déclaré (repli, non retenu) :
  25,6 % » en annexe A et son constat d'écart (voir décision n° 1).
- `exemple-pre-dossier.pdf` — projet incomplet (bilan partiel, sans parcelle, sans pièce) : **5 pages**, couverture
  « PRÉ-DOSSIER DE FINANCEMENT », titre « Pré-dossier de financement — Opération immobilière » ; « non renseigné(e)(s) » : **58** ; mots interdits : 0.
- `exemple-dossier-complet.zip` — 6 fichiers : `dossier-financement-Residence-des-Tilleuls-FICTIF-2026-12-08.pdf`,
  `table-des-annexes.pdf`, `dossier-banque-bilan-tresorerie-residence-des-tilleuls-fictif-2026-12-08.xlsx`,
  `annexe-01-promesse-compromis-compromis.pdf`, `annexe-02-plans-plan-masse.png`, `empreintes-sha256.txt` ;
  `sha256sum -c empreintes-sha256.txt` → 5 × OK.

### Fiche comité de l'exemple complet (page 2, `pdftotext -layout`, en entier)
```
MIMMOZA — FICHE COMITÉ
Fiche de synthèse pour le comité de crédit
Résidence des Tilleuls (FICTIF) · édition du 08/12/2026
Demande et porteur
 Demande                             Valeur                            Porteur                          Valeur déclarée
 Crédit sollicité                    3 197 531 € (déclaré)             Société de promotion             Promotion Fictive SAS (déclarée)
 Apport en fonds propres             802 468 € (déclaré)               SCCV de l’opération              SCCV Les Tilleuls Fictifs (déclarée)
Opération et chiffres clés
 Opération                                     Valeur                          Chiffres clés                                    Montant
 Commune                                       Villefictive                    Chiffre d’affaires HT                            4 420 000 €
 Parcelle                                      64999000AB0123                  Chiffre d’affaires TTC                           5 304 000 €
 Surface de plancher (SDP)                     1 200 m²                        Prix de revient (coût total HT)                  4 208 204 €
 Surface habitable (SHAB)                      1 020 m²                        Résultat avant impôt                             211 796 €
 Nombre de logements                           16 (estimation)                 Marge sur CA HT                                  4,8 %
Indicateurs du comité
 Indicateur                 Valeur                                                           Seuil de vigilance       Lecture
                                                                                             Mimmoza
 Marge / CA HT              4,8 %                                                            8 % minimum                sous le seuil de vigilance
                                                                                                                        Mimmoza
 Fonds propres / prix de    19,1 % (déclaré)                                                 10 % minimum               au-dessus du seuil de
 revient                                                                                                                vigilance Mimmoza
 Pré-commercialisation /    17,2 %                                                           40 % minimum               sous le seuil de vigilance
 CA TTC                                                                                                                 Mimmoza
 Prix de sortie / marché    +106,8 % par rapport à l’ancien (neuf non disponible), base      +30 % maximum              au-dessus du seuil de
                            du prix non précisée                                             (ancien)                   vigilance Mimmoza
Prix de sortie retenu au bilan : 5 200 €/m² SHAB (base non précisée) ; marché (section 5) : ancien 2 514 €/m², neuf absent des données — non
estimé. Les seuils sont des seuils de vigilance Mimmoza, pas des exigences de la banque.
État des pièces
 Pièce                        État             Détail déclaré
 Maîtrise foncière               déclarée      Compromis (promesse synallagmatique) de vente, signé le 15/10/2026
 Permis de construire            déclaré       Obtenu le 02/11/2026 ; date indicative de fin des délais de recours et de retrait : 02/02/2027 (attestation
                                               de non-recours à joindre)
 Garantie financière             déclarée      Demandée — Banque Fictive du Sud
 d’achèvement
 Préventes (réservations)        déclarées 3 lots réservés ou actés sur 4 (grille de prix), 912 600 € TTC
Principaux points de vigilance (5 sur 18 ; liste complète en section 11)
   Prix de vente (5 200 €/m² SHAB) : base de prix non précisée — à confirmer avant envoi (le calcul le retient TTC, TVA 20 %).
   Indicateurs : marge de 4,8 % du CA HT, en dessous du seuil de vigilance Mimmoza de 8 %.
   Indicateurs : pré-commercialisation de 17,2 % du CA TTC (grille de prix déclarée), en dessous du seuil de vigilance Mimmoza de 40 %.
   Marché : prix de sortie retenu au bilan supérieur de 106,8 % à la médiane de l’ancien (neuf non disponible), au-delà du seuil de
   vigilance Mimmoza de +30 % applicable à l’ancien (base du prix retenu non précisée, comparé tel quel) — prix de sortie à justifier.
   Appels de fonds VEFA : échéancier des appels de fonds VEFA non modélisé par jalons — à vérifier. Le calcul appelle le prix des lots
   vendus au prorata de l’avancement des travaux, plafonné avant la livraison ; les plafonds de 35 % à l’achèvement des fondations et de
   70 % à la mise hors d’eau (art. R261-14 du code de la construction et de l’habitation) ne sont pas rapprochés des jalons du chantier.
Montants : calcul Mimmoza du 02/12/2026, repris sans recalcul (sections 1, 7 et 8). Valeurs « déclarées » : saisies par l’utilisateur, non vérifiées par
Mimmoza (justificatifs à joindre : annexes A et B).
Dossier de financement — Résidence des Tilleuls (FICTIF)                                                                                              2 / 17
```
Remarque sur l'exemple : la section 11 et l'annexe A signalent aussi « nombre de réservations déclaré (7) différent du
nombre de lots réservés ou actés de la grille (3) » : les données fictives combinent le jeu de pièces de BANQUE-FICHE-1
(7 réservations) et la grille de BANQUE-LOTS-1 ; c'est le contrôle d'incohérence de LOTS-1 qui fonctionne.

## 6. Lectures retenues seul cette nuit
- **Un seul taux** : le taux RETENU est le même partout (fiche, section 7, section 11, annexe A, classeur). La ligne
  « Taux sur le montant global déclaré (repli, non retenu) » de l'annexe A est gardée parce que `banqueLots1.test.ts`
  l. 149 l'exige (assertion non modifiable) ; elle est explicitement marquée « non retenu ».
- **Table des annexes dans l'export simple** : ajoutée seulement s'il y a au moins une pièce jointe ; sans pièce jointe,
  dossier PDF / Word identique à avant (la section 12 liste déjà les pièces manquantes). L'archive, elle, garde le
  comportement de BANQUE-PJ-1 (table toujours présente, « Aucune pièce jointe à ce dossier. »).
- **Classeur dans l'archive** : après `table-des-annexes.pdf`, avant les pièces ; compté dans les empreintes.
- **Vigilance VEFA dans la fiche** : rang juste après l'écart du prix de sortie (avant sensibilités, financement, GFA).
- **Durée du crédit** : champ ajouté (raccord listé « À raccorder » n° 2 de FICHE-1), facultatif.

## 7. Script de vérification pour Albé
`C:\Users\maigr\Dev\_mimmoza-agents\banque-verif\verif-banque.ps1` (UTF-8 avec BOM, fins de ligne CRLF) : copie
`_wt-banque-integ-3` sur `banque-integration-3` (créée au premier lancement, node_modules par jonction), copie de
`.env.local` du dossier principal si absent, 18 fichiers de tests ci-dessus + moteur de marché, tsc, ESLint sur
`src/spaces/copilot/rendu/export` et les 3 composants ; chaque sortie dans `banque-verif\logs\`, résumé dans `resultats.txt`.
```powershell
powershell -ExecutionPolicy Bypass -File C:\Users\maigr\Dev\_mimmoza-agents\banque-verif\verif-banque.ps1
```
Pour voir l'écran (après le script, qui crée la copie) :
```powershell
cd C:\Users\maigr\Dev\_wt-banque-integ-3
npm run dev
```

## 8. Limites
- Aucun essai dans un vrai navigateur (IndexedDB réel, lecture des pièces jointes à l'export simple, téléchargement de
  l'archive avec le classeur) : couvert par les tests sur les fonctions pures et le stockage en mémoire, et par tsc.
- ESLint non abouti dans la VM (§ 4) ; Word : pagination de la fiche non vérifiée (pas de moteur de rendu Word).
- L'export simple lit maintenant le stockage des pièces jointes (IndexedDB) avant de construire le dossier : un stockage
  lent retarde le téléchargement ; une erreur de lecture donne un dossier sans table (jamais un échec d'export).
- La fiche reste limitée à 5 points : avec la vigilance VEFA, « Sensibilités » peut sortir de la fiche (il reste en section 11).
- Le libellé annexe A de la durée du crédit est « Durée du crédit sollicité (mois) | 24 » (sans « mois » dans la valeur).
- Fichiers de travail de la VM (`/tmp/banque-integ-3*`) supprimés à la fin.

## 9. Décisions restantes pour Albé
1. Supprimer la ligne « Taux sur le montant global déclaré (repli, non retenu) » de l'annexe A quand une grille existe ?
   (demande de changer `banqueLots1.test.ts` l. 149 et le constat d'écart l. 175 ; correctif : dans
   `dossierBanquePieces.ts`, `elementsGrille`, retirer la ligne `if (tauxGlobal !== null) lignes.push([...repli, non retenu...])`).
2. Rang de la vigilance VEFA dans la fiche (§ 2.7) : juste après le prix de sortie — à valider avec ton expérience de comité.
3. Table des annexes dans le PDF / Word simple seulement quand une pièce est jointe (§ 6) : d'accord ?
4. Champ « Durée du crédit sollicité (mois) » dans le formulaire : le garder ? (décision 4 de BANQUE-FICHE-1).
5. Décisions encore ouvertes des lots : FICHE-1 (section 10 en annexe C, « TTC ou HT ? », ordre des priorités,
   règle du pré-dossier), LOTS-1 (D1 à D6), TABLEUR-1 (un ou deux boutons Excel, jalons VEFA, relecture de l'art. R261-14
   sur Légifrance), PJ-1 (pdf-lib, limites 20 / 150 Mo, stockage persistant, mention RGPD).
6. Fusion de `banque-integration-3` dans `main` : à faire par toi, après le script de vérification.

## 10. Récapitulatif pour Codex

```
CONTEXTE : Mimmoza (SaaS PropTech, front React/Vite/TS), dépôt C:\Users\maigr\Dev\mimmoza-front-v2. Branche
`banque-integration-3` (depuis `banque-integration-2` 7e0e9727), NON poussée, non fusionnée dans main. Elle fusionne sans
avance rapide banque-fiche-1 (95fa545e), banque-lots-1 (95ab74ac), banque-tableur-1 (c9e9913c), banque-pj-1 (4520a5dd),
sans conflit, puis applique leurs raccordements (commit ba51a027). Dossier de financement généré dans le navigateur
(src/spaces/copilot/rendu/export/).

FAIT (raccords) :
- dossierBanqueFinancement.ts : montantPrecommercialisationRetenu(pieces) (grille de lots déclarée → montant réservé des
  lots réservés + actés ; sinon montant global déclaré) et calculPrecommercialisation(origine) ; section 7 « Indicateurs du
  comité » et vigilance utilisent ce montant ; OptionsFinancement.annexesJointes { table, nonJointes }.
- bilanTresorerieExcel.ts : même montant et même libellé pour le taux du classeur → UN SEUL taux partout.
- ficheComite.ts : ligne « Préventes » reprend la grille si elle existe ; PRIORITES : /^Appels de fonds VEFA/ après le prix
  de sortie (même texte VEFA dans fiche, section 11, classeur) ; durée du crédit lue sur p.creditDureeMois.
- piecesDeclarees.ts : champ facultatif creditDureeMois (« Durée du crédit sollicité (mois) », entier, pièce « credit »).
- dossierBanque.ts : shabM2 du bilan passé à l'annexe A ; section « Table des annexes — pièces jointes » en dernier si
  options.annexesJointes.
- exporterDossierProjet.ts : couverture reconstruite garde d.couverture.titre (« Pré-dossier de financement ») ; export
  simple : table des annexes si des pièces jointes existent ; exporterDossierComplet : classeur Excel joint à l'archive.
- dossierComplet.ts : table déjà présente → remplacée (pas doublée) ; options.classeur { nom, octets } ajouté après
  table-des-annexes.pdf et dans empreintes-sha256.txt.
- components/DocumentsProjet.tsx : <PiecesBanque … programme={donnees.bilan?.programme ?? donnees.programme ?? null} /> puis
  <PiecesJointesBanque key={`pj:${clePieces}`} messages={messages} complements={complements} optionsExport={{ illustration: illustrationDuChoix(illustration) }} />.
- Test NOUVEAU : src/spaces/copilot/rendu/export/banqueIntegration3.test.ts (8/8). Non-régression verte : banqueFiche1,
  banqueLots1, banqueTableur1, banquePj1, banqueIntegration2, banqueIntegration1, banqueTresorerie1, banquePieces1,
  banqueForme1, dossierBanque, integration11Couverture, missionCarte3, brochure, couverture, etudeMarche, etudeMarcheNeuf,
  rendu ; tsc 0 erreur. ESLint à lancer sous Windows.

RESTE À FAIRE (fichiers interdits à l'agent ou décisions d'Albé) : moteur supabase (decaissementsParSection ; appels de
fonds VEFA par jalons dans programme.ts) ; prixNeuf.ts « TTC ou HT ? » ; typologies T1…T5 dans le programme ; pdf-lib ;
ligne « repli, non retenu » de l'annexe A (assertion banqueLots1 l. 149).

RÈGLES : aucune donnée inventée (absente = « non renseigné ») ; l'IA orchestre, le code calcule ; jamais « conforme »,
« purgé », « norme bancaire » ; seuils = « seuil de vigilance Mimmoza » ; ne modifier aucune assertion de test existante ;
textes en français.
Vérifier : powershell -ExecutionPolicy Bypass -File C:\Users\maigr\Dev\_mimmoza-agents\banque-verif\verif-banque.ps1
Test seul : node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/banqueIntegration3.test.ts
```
