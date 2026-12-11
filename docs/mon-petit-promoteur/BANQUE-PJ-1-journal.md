# BANQUE-PJ-1 — Pièces jointes du dossier banque et « Dossier complet » (journal)

Agent : BANQUE-PJ-1, nuit du 08/12/2026, seul (aucune question possible : lectures retenues écrites ci-dessous).
Branche : `banque-pj-1`, créée depuis `banque-integration-2` (7e0e9727). Audit : `_mimmoza-agents/banque-audit-1/AUDIT-BANQUE-1.md`,
bloc J, lot BANQUE-008. Décision d'Albé du 08/12 (D-3) : stockage dans le **navigateur seul**, rien sur le serveur.
Aucun paquet installé, aucun fichier d'un autre agent modifié, aucun push, aucun déploiement.

## 1. Ce qui est livré

| Fichier | Nature | Rôle |
|---|---|---|
| `src/spaces/copilot/rendu/export/piecesJointes.ts` | NOUVEAU, pur | Types de pièces (11 attendues + « Autre pièce »), `TAILLE_MAX_PIECE_JOINTE_MO` (20) et `TAILLE_MAX_TOTALE_PIECES_MO` (150), contrôle du format par la signature du fichier (PDF, JPEG, PNG), empreinte SHA-256 (Web Crypto), interface `StockagePiecesJointes` + implémentation en mémoire, `joindreFichier` (ajout / remplacement), `retirerPiece`, `etatPiecesJointes`, `tableDesAnnexes`, `sectionTableDesAnnexes`, `documentTableDesAnnexes`, `texteEmpreintes`, phrases d'écran. |
| `src/spaces/copilot/rendu/export/piecesJointesIndexedDb.ts` | NOUVEAU (navigateur) | Stockage IndexedDB par conversation (base `mimmoza-pieces-jointes`, magasins `pieces` + `contenus` écrits dans une seule transaction). Indisponible → repli en mémoire pour la session + `MESSAGE_STOCKAGE_INDISPONIBLE` affiché. Ouvert une fois, partagé par le composant et l'export. |
| `src/spaces/copilot/rendu/export/archiveZip.ts` | NOUVEAU, pur | Écriture d'un .zip **sans bibliothèque** (fichiers stockés sans compression, noms UTF-8, CRC-32). |
| `src/spaces/copilot/rendu/export/dossierComplet.ts` | NOUVEAU | `assemblerDossierComplet` : dossier PDF terminé par la table des annexes + `table-des-annexes.pdf` + pièces telles quelles (`annexe-NN-…`) + `empreintes-sha256.txt`. Pièce illisible ou dont l'empreinte ne correspond plus : écartée ET signalée. |
| `src/spaces/copilot/components/PiecesJointesBanque.tsx` | NOUVEAU | Composant sobre : liste des pièces attendues, état « Jointe / Non jointe », Joindre / Ajouter un fichier / Remplacer / Retirer, nom, taille, date, empreinte courte (complète au survol), bouton « Dossier complet (.zip) ». Phrase visible : « Ces fichiers restent dans ce navigateur. » |
| `src/spaces/copilot/rendu/export/exporterDossierProjet.ts` | MODIFIÉ (mon fichier) | Préparation commune extraite (`preparerDocument`), nouvel export `exporterDossierComplet`. Exports PDF / Word existants inchangés. |
| `src/spaces/copilot/rendu/export/banquePj1.test.ts` | NOUVEAU | 9 tests. |

Lectures retenues (sans réponse possible cette nuit) :
- **Plusieurs fichiers par type** quand c'est l'usage (constats d'affichage, attestations de non-recours, Kbis SCCV + promoteur, statuts, liasses de 3 exercices, plans) ; un seul pour promesse/compromis, arrêté de PC, GFA, état des réservations, notice : en joindre un second **remplace** le premier (dit à l'écran).
- **« Autre pièce »** ajoutée, facultative (non comptée dans « x sur 11 »).
- **20 Mo par pièce** (un acte ou une liasse numérisés en 200 dpi tiennent dedans) et **150 Mo au total** par conversation (l'archive est assemblée en mémoire). 1 Mo = 1 048 576 octets, comme l'explorateur Windows.
- Le format est reconnu par la **signature** du fichier, pas par l'extension (un .docx renommé .pdf est refusé).
- Un même fichier (même empreinte) joint deux fois sous le même type : refusé (« déjà joint »).
- Web Crypto absent (page en http non sécurisée) : la pièce est refusée avec un message (pas de pièce sans empreinte). En production (https) ce cas n'arrive pas.
- Ordre sûr : la nouvelle pièce est écrite **avant** que l'ancienne soit retirée ; une écriture refusée (quota) laisse l'ancienne jointe et le dit.

## 2. Fusion PDF : ce qui est installé, décision prise, décision laissée à Albé

Inventaire de `node_modules` (lecture seule) :

| Paquet | Version | Licence | Direct dans package.json ? | Fusion de PDF ? |
|---|---|---|---|---|
| pdf-lib | **absent** | — | — | (c'est l'outil adapté) |
| jspdf | 4.2.1 | MIT | oui | non : écrit des PDF, ne sait pas en relire |
| pdfjs-dist | 6.2.108 | Apache-2.0 | oui | non : lit et affiche ; seule « fusion » possible = rastériser chaque page en image puis la redessiner avec jspdf → pièces floues, lourdes, texte non sélectionnable, empreinte différente de l'original. **Écarté.** |
| jszip | 3.10.1 | MIT ou GPL-3.0 | **non** (dépendance de `docx`) | archive .zip |
| fflate | 0.8.3 | MIT | non (dépendance de jspdf) | compression |

Décision prise : **« Dossier complet (.zip) »**, avec un écrivain .zip maison (`archiveZip.ts`, ~70 lignes, sans compression) plutôt
que jszip : jszip n'est pas déclaré dans package.json (il n'est là que parce que `docx` en dépend ; une mise à jour de docx peut le
faire disparaître) et je n'ai pas le droit de toucher package.json. Les PDF et images étant déjà compressés, « stocker » sans
compression ne coûte presque rien et garantit que chaque pièce est remise **octet pour octet** (empreinte vérifiable).
Contenu de l'archive : `dossier-financement-….pdf` (terminé par la section « Table des annexes — pièces jointes »),
`table-des-annexes.pdf`, `annexe-01-promesse-compromis-….pdf`, …, `empreintes-sha256.txt` (format `sha256sum`).

**Décision à prendre par Albé — PDF unique fusionné :** ajouter `pdf-lib` (licence MIT ; dernière version publiée 1.17.1, projet
peu actif depuis — à vérifier ; taille à mesurer avant décision, chargée seulement au clic par import dynamique comme jspdf).
Il permettrait « dossier + annexes en un seul PDF », en gardant les pages des pièces telles quelles (pas de rastérisation) ;
limites connues : PDF chiffrés ou protégés à traiter à part, et l'empreinte des pièces ne serait plus vérifiable dans le PDF
fusionné (garder l'archive à côté). Commande si accord : `npm install pdf-lib` (dans le dossier du dépôt), puis un lot dédié.

## 3. AVANT → APRÈS (exporterDossierProjet.ts, seul fichier existant modifié)

AVANT (en-tête de la fonction exportée) :
```ts
export async function exporterDossierProjet(nature: NatureDocumentProjet, format: 'pdf' | 'docx', messages: readonly MessageProjet[], complementsSaisis: ComplementsBrochure = {}, options: OptionsExportDossier = {}): Promise<DocumentExport> {
  const donnees = donneesProjetDepuisConversation(messages);
  …                                   // (préparation du document, des images et de la couverture, inchangée)
    d = { ...d, couverture: c };
  }
  if (nature === 'brochure') {
```
APRÈS :
```ts
/** BANQUE-PJ-1 : préparation commune (document, images, compléments) de l'export simple et du « Dossier complet ». */
async function preparerDocument(nature: NatureDocumentProjet, messages: readonly MessageProjet[], complementsSaisis: ComplementsBrochure, options: OptionsExportDossier) {
  const donnees = donneesProjetDepuisConversation(messages);
  …                                   // (même code, à l'identique)
    d = { ...d, couverture: c };
  }
  return { d, images, donnees, edite, complements };
}

export async function exporterDossierProjet(nature: NatureDocumentProjet, format: 'pdf' | 'docx', messages: readonly MessageProjet[], complementsSaisis: ComplementsBrochure = {}, options: OptionsExportDossier = {}): Promise<DocumentExport> {
  const { d, images, donnees, edite, complements } = await preparerDocument(nature, messages, complementsSaisis, options);
  if (nature === 'brochure') {
```
AJOUTS : deux imports (`DossierComplet`, `clePiecesJointesConversation` / `StockagePiecesJointes`) et, en fin de fichier,
`exporterDossierComplet(messages, complementsSaisis?, options?, stockage?)` → lit les pièces de la conversation, appelle
`assemblerDossierComplet` (import dynamique) et télécharge `<nomFichier>-dossier-complet.zip`.

## 4. Tests (VM Linux : `TMPDIR=/tmp/banque-pj-1-tmp ESBUILD_MODULE=/opt/cowork-node-tools/node_modules/esbuild/lib/main.js`)

| `node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/…` | Avant | Après |
|---|---|---|
| `banquePj1.test.ts` (NOUVEAU) | — | **9 / 9** |
| `banqueIntegration2.test.ts` (non modifié) | 12 / 12 | **12 / 12** |
| `banquePieces1.test.ts` (non modifié) | 12 / 12 | **12 / 12** |
| `dossierBanque.test.ts` (non modifié) | 8 / 8 | **8 / 8** |
| `integration11Couverture.test.ts` (non modifié) | 6 / 6 | **6 / 6** |
| `missionCarte3.test.ts` (non modifié) | 4 / 4 | **4 / 4** |
| `tsc --noEmit` (tsconfig.app.json + `noUnusedLocals`/`noUnusedParameters`, fichiers : piecesJointes, piecesJointesIndexedDb, archiveZip, dossierComplet, exporterDossierProjet, PiecesJointesBanque.tsx, DocumentsProjet.tsx) | — | **0 erreur** |
| `tsc --noEmit` sur `banquePj1.test.ts` (types node) | — | **0 erreur** |

`banquePj1.test.ts` couvre : les 11 types attendus dans l'ordre + « Autre pièce » facultative + clé par conversation ; limite
20 Mo exacte acceptée, +1 octet refusé avec le message, fichier trop gros **jamais lu**, taille annoncée fausse recontrôlée, vide
refusé, format non PDF/JPEG/PNG refusé ; SHA-256 de « abc » (valeur de référence) et égalité avec `node:crypto` (y compris vue
partielle) ; ajout, horodatage (« 08/12/2026 à 22 h 14 », heure de Paris), doublon refusé, remplacement d'un type unique,
remplacement explicite, retrait, plafond total 150 Mo, quota plein sans perte, stockage illisible sans modification ; IndexedDB
absent → repli en mémoire + message, stockage partagé ; table des annexes (numéros, ordre, noms d'archive, empreinte courte,
section du dossier, 8 non jointes) ; absence de pièce (table vide, « Aucune pièce jointe à ce dossier. », 11 non jointes,
composant : phrase « Ces fichiers restent dans ce navigateur. », 11 « Non jointe », 12 champs fichier) ; .zip relu par JSZip
(CRC-32 de référence, octets identiques, noms UTF-8, doublon refusé, sortie déterministe) ; **dossier complet avec 2 pièces
fictives** (PDF jsPDF + PNG) : noms et ordre des fichiers, pièces identiques à l'octet, « Table des annexes », « Annexe 1/2 » et
empreintes courtes lues dans les deux PDF, `empreintes-sha256.txt` exact, dossier inchangé sauf la section ajoutée en dernier ;
pièce altérée et pièce illisible écartées et dites ; archive sans pièce. Aucun « conforme », « purgé », « norme bancaire ».

Contrôle manuel (VM) d'une archive produite par le même code : `unzip -t` → « No errors detected » ; `sha256sum -c
empreintes-sha256.txt` → 4 × OK ; `pdftotext` de `table-des-annexes.pdf` : tableau N° / Pièce / Fichier / Jointe le / Taille /
Empreinte lisible, liste des pièces non jointes ; dossier : 10 pages, la table en dernière section.

## 5. Limites

- **Non vérifié dans un vrai navigateur** (IndexedDB réel, choix de fichiers, téléchargement) : la couche IndexedDB n'est
  couverte que par tsc ; la logique, elle, est testée par l'implémentation en mémoire. À essayer par Albé (§ 7).
- Le navigateur peut effacer ces données (nettoyage du site, pression sur l'espace disque, navigation privée) ; l'écran le
  dit. Pas de demande de stockage « persistant » (`navigator.storage.persist()`), qui peut afficher une fenêtre selon le navigateur — à décider.
- Pas de PDF unique (voir § 2). Pas de ZIP64 (sans objet avec le plafond de 150 Mo).
- Le composant n'est **pas encore affiché** : il faut le raccord du § 6 dans DocumentsProjet.tsx (fichier de BANQUE-TABLEUR-1).
- Mentions RGPD demandées par l'audit pour BANQUE-008 : seule la phrase « restent dans ce navigateur / aucun serveur » est
  écrite ; une mention RGPD complète (Kbis, statuts = données personnelles des dirigeants) reste à rédiger avec Albé.
- Mimmoza ne lit pas les pièces : rien ne relie encore une pièce jointe aux pièces DÉCLARÉES (BANQUE-PIECES-1). Piste : dans
  la section 12 et les annexes A/B, remplacer « justificatif à joindre » par « joint (annexe N) » quand le type correspondant
  est joint — à faire après le raccord, dans le fichier de BANQUE-FICHE-1 / BANQUE-LOTS-1.

## 6. À raccorder (fichiers d'autres agents — NON modifiés)

### 6.1 `src/spaces/copilot/components/DocumentsProjet.tsx` (BANQUE-TABLEUR-1)
AVANT (imports) :
```tsx
import { PiecesBanque } from './PiecesBanque';
```
APRÈS :
```tsx
import { PiecesBanque } from './PiecesBanque';
import { PiecesJointesBanque } from './PiecesJointesBanque';
```
AVANT (rendu) :
```tsx
      {formulairePieces && <PiecesBanque key={clePieces} pieces={pieces} onChange={modifierPieces} aujourdhui={new Date().toISOString().slice(0, 10)} />}
```
APRÈS :
```tsx
      {formulairePieces && <PiecesBanque key={clePieces} pieces={pieces} onChange={modifierPieces} aujourdhui={new Date().toISOString().slice(0, 10)} />}
      {formulairePieces && <PiecesJointesBanque key={`pj:${clePieces}`} messages={messages} complements={complements} optionsExport={{ illustration: illustrationDuChoix(illustration) }} />}
```
(Les pièces jointes s'ouvrent avec « Compléter le dossier banque », sous les pièces déclarées ; le bouton « Dossier complet
(.zip) » est dans le composant. Si BANQUE-TABLEUR-1 préfère un bouton séparé « Pièces jointes », même composant.)

### 6.2 `src/spaces/copilot/rendu/export/dossierBanque.ts` (BANQUE-FICHE-1) et `dossierBanqueFinancement.ts` (BANQUE-TABLEUR-1)
But : que la table des annexes fasse partie du dossier lui-même (aussi en Word et dans l'export PDF simple), à la place
de l'ajout fait aujourd'hui par `assemblerDossierComplet`.
`dossierBanqueFinancement.ts` (l. 89), AVANT :
```ts
export interface OptionsFinancement {
  readonly dateDemarrage?: string | null;
  readonly pieces?: PiecesDeclarees | null;
}
```
APRÈS :
```ts
export interface OptionsFinancement {
  readonly dateDemarrage?: string | null;
  readonly pieces?: PiecesDeclarees | null;
  /** BANQUE-PJ-1 : pièces jointes (table des annexes) ; absent = dossier inchangé. */
  readonly annexesJointes?: { readonly table: readonly LigneAnnexe[]; readonly nonJointes: readonly string[] } | null;
}
```
(+ `import type { LigneAnnexe } from './piecesJointes';`)
`dossierBanque.ts`, AVANT :
```ts
  if (!sansPieces) for (const annexe of [sectionPiecesDeclarees(pieces, { caTtc: complet?.caTtc ?? null, apportDeclareUtilise: fin.apportDeclareUtilise }), sectionPorteur(pieces)]) if (annexe) sections.push(annexe);
```
APRÈS :
```ts
  if (!sansPieces) for (const annexe of [sectionPiecesDeclarees(pieces, { caTtc: complet?.caTtc ?? null, apportDeclareUtilise: fin.apportDeclareUtilise }), sectionPorteur(pieces)]) if (annexe) sections.push(annexe);
  // BANQUE-PJ-1 : table des annexes (pièces jointes), en dernier ; absente sans l'option (sortie inchangée).
  if (options.annexesJointes) sections.push(sectionTableDesAnnexes(options.annexesJointes.table, options.annexesJointes.nonJointes));
```
(+ `import { sectionTableDesAnnexes } from './piecesJointes';`). Ensuite, dans `dossierComplet.ts` (mon fichier) : ne plus
ajouter la section si elle est déjà présente (test sur `TITRE_SECTION_PIECES_JOINTES`) — je le ferai au raccord.

## 7. Décisions pour Albé

1. **PDF unique** : ajouter `pdf-lib` (MIT) oui / non (§ 2). D'ici là : archive .zip.
2. **Limites** : 20 Mo par pièce, 150 Mo au total — à confirmer (une constante chacune dans `piecesJointes.ts`).
3. **Stockage persistant** du navigateur (`navigator.storage.persist()`) : le demander ou non.
4. **Mention RGPD** des pièces (dirigeants, associés) : texte à valider.
5. **Raccord** § 6.1 (affichage) et § 6.2 (table dans le dossier Word/PDF simple) : à faire par les agents propriétaires ou au prochain lot d'intégration.

Essai par Albé (PowerShell, dossier du dépôt ; aucune modification du dossier principal) :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git worktree add ..\_wt-banque-pj-1 banque-pj-1
cd ..\_wt-banque-pj-1
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/banquePj1.test.ts
```
(le `node_modules` du dossier principal n'est pas dans le worktree : soit `npm ci` dans le worktree, soit lancer les tests depuis
le dossier principal après fusion de la branche.)

## 8. Récapitulatif pour Codex

Projet Mimmoza (front React/Vite, dépôt `mimmoza-front-v2`). Branche `banque-pj-1` (depuis `banque-integration-2`, 7e0e9727).
Objet : pièces jointes du dossier banque (promesse/compromis, arrêté de PC, constat d'affichage, attestation de non-recours,
Kbis, statuts, liasses fiscales, attestation de GFA, état des réservations, notice descriptive, plans, + « Autre pièce »),
stockées dans le NAVIGATEUR seul (IndexedDB, par conversation), et export « Dossier complet (.zip) ».
Nouveaux fichiers (dans `src/spaces/copilot/`) :
- `rendu/export/piecesJointes.ts` — pur : `TYPES_PIECES_JOINTES`, `TAILLE_MAX_PIECE_JOINTE_MO = 20`, `TAILLE_MAX_TOTALE_PIECES_MO = 150`,
  `formatDepuisOctets` (signature PDF/JPEG/PNG), `empreinteSha256` (Web Crypto), interface `StockagePiecesJointes` +
  `stockageMemoire()`, `joindreFichier(stockage, conversation, type, {nom, taille, lire}, maintenantIso, remplaceId?)`,
  `retirerPiece`, `etatPiecesJointes`, `tableDesAnnexes`, `sectionTableDesAnnexes`, `documentTableDesAnnexes`, `texteEmpreintes`,
  `clePiecesJointesConversation(messages)` = `mimmoza.banque.pj.v1:<id du 1er message>`.
- `rendu/export/piecesJointesIndexedDb.ts` — base `mimmoza-pieces-jointes` (magasins `pieces` indexé par `conversation`, et
  `contenus`), `stockagePiecesJointesNavigateur()` partagé ; sans IndexedDB : repli mémoire + `MESSAGE_STOCKAGE_INDISPONIBLE`.
- `rendu/export/archiveZip.ts` — .zip sans bibliothèque (méthode « stocké », UTF-8, CRC-32).
- `rendu/export/dossierComplet.ts` — `assemblerDossierComplet(d, images, [{piece, contenu}], editeLe)` → archive : dossier PDF
  + section « Table des annexes — pièces jointes », `table-des-annexes.pdf`, `annexe-NN-<type>-<nom>.<ext>` intacts,
  `empreintes-sha256.txt` ; pièces illisibles ou altérées écartées et listées dans `ecartees`.
- `components/PiecesJointesBanque.tsx` — `<PiecesJointesBanque messages complements? optionsExport? stockage? />`.
- `rendu/export/banquePj1.test.ts` — 9 tests.
Modifié : `rendu/export/exporterDossierProjet.ts` — `preparerDocument` extrait (comportement identique) + `exporterDossierComplet`.
Non fait (fichiers d'autres lots, correctifs AVANT → APRÈS dans ce journal § 6) : affichage du composant dans
`DocumentsProjet.tsx` ; table des annexes intégrée à `dossierBanque.ts` via une option `annexesJointes`.
Pas de PDF unique : pdf-lib absent, aucun paquet installé (décision d'Albé en attente). Règles : aucune donnée inventée ; ne
jamais écrire « conforme », « purgé », « norme bancaire » ; ne pas modifier les assertions des tests existants.
Tests (PowerShell, à la racine du dépôt) :
`node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/banquePj1.test.ts` (9/9) ; non-régression
inchangée : banqueIntegration2 12/12, banquePieces1 12/12, dossierBanque 8/8, integration11Couverture 6/6, missionCarte3 4/4.
