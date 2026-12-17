# EXPORT-PDF-BILAN-1 — PDF « bilan promoteur » de la réponse du chat

Branche `export-pdf-bilan-1` (depuis `mep-54`, fa1ab1fc). Aucune fonction serveur touchée (copilot-chat intact), aucune migration, aucun paquet installé.

## État des lieux

- Le bouton PDF d'une réponse (`CopilotMessage.tsx` → `exportCopilotResponseToPdf`, `src/spaces/copilot/utils/exportCopilotPdf.ts`) ouvre une **fenêtre d'impression** à partir du **texte Markdown** de la réponse. Les tableaux calculés par le moteur (sortie de `calculer_bilan_financier`) n'y figurent pas : le PDF ne contient que ce que le modèle a recopié.
- Word, Excel et PowerPoint passent par `buildResponseReport` (`exports/responseExportModel.ts`), qui reprend les tableaux du bilan : Résultats, Dépenses par poste, Sensibilités, Leviers, Contrôle du coût des travaux (CHIFFRAGE-2, si `VITE_CHIFFRAGE_CONTROLE=actif` et `data.controle_cout` présent), Coût des travaux — hypothèses, Calendrier, Jalons, Frais financiers, plus les hypothèses et réserves du moteur.
- Bibliothèques déjà présentes (package.json) : `jspdf` 4.1, `jspdf-autotable` 5.0 (déjà utilisées par le dossier banque, `rendu/export/documentExportPdf.ts`). Rien installé.

## Ce qui est fait

Nouveau module `src/spaces/copilot/exports/exportBilanPdf.ts` :
- **mêmes données que le Word** : `buildResponseReport` (aucun recalcul) ; un seul ajout, la **rentabilité** (TRI de l'opération, TRI des fonds propres, besoin maximal de trésorerie, fonds propres, encours maximal du crédit, durée), lue telle quelle dans `data.tresorerie` **seulement si le moteur l'a jointe** (mode programme, interrupteur serveur de trésorerie) ; TRI non calculable → « Non calculable (motif) ». Le modèle Word n'est pas modifié.
- **mise en page** jsPDF + autotable, police standard et typographie du dossier banque (`textePdfRecette`, `alignerLargeurInsecable`) :
  - A4 portrait, marges 16 mm, **aucune police sous 9 pt** (constante `POLICE_MIN_PT`, vérifiée par test sur tous les `Tf` de chaque page) ;
  - pied de page sur chaque page : « Mimmoza · <titre> · estimation à valider » et « Page i / n » ;
  - tableaux : un tableau court (≤ 45 % de la page utile) n'est **jamais coupé** ; un tableau qui tient sur une page n'est coupé que si au moins la moitié de sa hauteur tient sur la page en cours ; sinon il commence avec au moins son en-tête et deux lignes ; en-tête répété sur chaque page ; une ligne n'est jamais coupée en deux (`rowPageBreak: 'avoid'`) ; hauteurs mesurées sur un brouillon (même méthode que BANQUE-RECETTE-1) ;
  - montants alignés à droite, ligne « Résultat avant fiscalité » et « Coût total » en gras.
- **ordre du document** : en-tête MIMMOZA + date ; titre de l'opération ; base des montants, statut, source du moteur ; encadré « Demande » ; 4 tuiles (Recettes, Coût total, Résultat avant fiscalité, Marge sur recettes — orange si négatif) ; Résultats du bilan ; Dépenses par poste (+ ligne Coût total) ; Rentabilité (si TRI) ; Sensibilités ; Leviers de marge cible ; **Contrôle du coût des travaux** (titre, encadré du verdict — orange si « sous la fourchette » —, tableau et ventilation, gardés ensemble) ; Hypothèses de coût, provenance et calendrier ; Hypothèses, provenance et réserves (notes du moteur, marque [H] en toutes lettres) ; Commentaire de l'analyse (texte de la réponse, mêmes blocs que le Word) ; autres résultats de la réponse (DVF, DPE, web… comme le Word) ; **Mentions** (encadré « Estimation » : `MENTION_BILAN_PDF` + avis du modèle d'export) et **Sources**.
- Fichier téléchargé : `Mimmoza-bilan-AAAA-MM-JJ.pdf` (pas de fenêtre surgissante).

## Interrupteur

`VITE_EXPORT_PDF_BILAN` (site) — seule la valeur exacte `actif` allume. **Éteint par défaut** : `exportCopilotResponseToPdf` ne passe pas par le nouveau module (fenêtre d'impression d'avant, même HTML — testé). Allumé mais réponse **sans** bilan calculé (`calculer_bilan_financier` statut `ok`, `kind: chat_bilan_vente_v1`) : fenêtre d'impression d'avant aussi. L'encart de contrôle suit en plus `VITE_CHIFFRAGE_CONTROLE` (comme le Word).

## AVANT / APRÈS (blocs modifiés)

`src/spaces/copilot/utils/exportCopilotPdf.ts`

AVANT :
```ts
export type ResponsePdfResult = 'opened' | 'popup_blocked';
```
APRÈS :
```ts
/** EXPORT-PDF-BILAN-1 : 'downloaded' = PDF de bilan téléchargé directement (interrupteur VITE_EXPORT_PDF_BILAN allumé). */
export type ResponsePdfResult = 'opened' | 'popup_blocked' | 'downloaded';

/** EXPORT-PDF-BILAN-1 : interrupteur du site (seule la valeur « actif » allume ; hors Vite, ex. tests Node : éteint). */
const EXPORT_PDF_BILAN_ACTIF = (import.meta as { env?: Record<string, unknown> }).env?.VITE_EXPORT_PDF_BILAN === 'actif';
```

AVANT :
```ts
export async function exportCopilotResponseToPdf(params: ResponsePdfParams): Promise<ResponsePdfResult> {
  const printWindow = window.open('', '_blank');
```
APRÈS :
```ts
export async function exportCopilotResponseToPdf(params: ResponsePdfParams, options: { pdfBilan?: boolean } = {}): Promise<ResponsePdfResult> {
  // EXPORT-PDF-BILAN-1 : interrupteur allumé ET bilan calculé dans la réponse → vrai PDF de bilan (…), téléchargé.
  if (options.pdfBilan ?? EXPORT_PDF_BILAN_ACTIF) {
    const bilan = await import('../exports/exportBilanPdf.ts');
    if (bilan.reponseAvecBilan(params.response)) {
      bilan.telechargerPdfBilan({ response: { ...params.response, toolCalls: params.response.toolCalls ?? [] } as never, question: params.question });
      return 'downloaded';
    }
  }
  const printWindow = window.open('', '_blank');
```
(Import dynamique : jsPDF n'entre pas dans le paquet principal ; pas de cycle d'import avec responseExportModel.ts.)

Fichiers nouveaux : `src/spaces/copilot/exports/exportBilanPdf.ts`, `src/spaces/copilot/exports/exportBilanPdf.test.ts`. `CopilotMessage.tsx` inchangé (il ne teste que `popup_blocked`).

## Tests

`exportBilanPdf.test.ts` (9 tests, sorties RÉELLES du moteur sur opérations FICTIVES) :
- interrupteur : seule « actif » allume ;
- éteint : `exportCopilotResponseToPdf` ouvre la fenêtre d'impression avec le même HTML que `buildCopilotResponsePrintHtml` ; allumé sans bilan : idem ;
- détection du bilan (statut ok + bilan de vente seulement) ;
- **contenu** : chacun des montants numériques des tableaux de la section bilan du modèle Word (> 30 montants) est présent dans le texte du PDF ; rubriques présentes ; mention « à valider par un économiste de la construction », mention du document, source du moteur ;
- TRI présent avec sa valeur quand le moteur a joint la trésorerie ; absent sinon ;
- encart de contrôle seulement si présent dans le modèle (site allumé ET `controle_cout`) ;
- **forme** (3 réponses : programme complet, programme nu, montants déclarés + DVF + DPE + web) : A4, police ≥ 9 pt sur chaque page, « Page i / n » sur chaque page, 1 à 8 pages ;
- tableau « Résultats » jamais coupé, quel que soit le texte qui le précède (14 longueurs) ;
- sérialisation (`%PDF-` … `%%EOF`).

Résultats :
- `npm test` : **2685 / 2669 / 0** (ligne de base 2676 / 2660 / 0 : + 9 tests, tous verts ; aucun test existant modifié) ;
- `npx tsc -b` : 0 erreur ;
- `npx vite build` : OK (« built in 4m 8s ») ; le module est un morceau séparé chargé à la demande : `dist/assets/exportBilanPdf-*.js` 11,35 kB (gzip 5,49 kB).

## Vérification visuelle

Pages rasterisées avec `pdftoppm` (déjà présent sur la machine de travail), 60 et 110 ppp :
- programme complet (contrôle, hypothèses de coût, calendrier, trésorerie) : **7 pages** — p.1 en-tête, demande, 4 tuiles, Résultats, début des Dépenses par poste ; p.2 fin des postes + Coût total, Rentabilité (TRI 33,66 % / 60,95 %), Sensibilités ; p.3 Contrôle du coût (verdict orange « ATTENTION — coût des travaux SOUS la fourchette… ») et son tableau entier ; p.4 ventilation, Coût des travaux — hypothèses ; p.5 calendrier, jalons, frais financiers, début des hypothèses ; p.6 hypothèses (suite), commentaire ; p.7 Mentions + Sources ;
- montants déclarés (fixture d'export) : **4 pages**.
- Rien ne déborde, aucun tableau court coupé, pagination lisible.
- Remarque : le rendu de cette machine (police de substitution TeX Gyre Heros) n'affiche pas « ² » ; le fichier contient bien « m² » (vérifié par `pdftotext` sur un PDF jsPDF minimal) ; Acrobat / Chrome / Edge dessinent Helvetica avec « ² ». Même comportement que les PDF existants du dossier banque.

## Ce que verra Albé

- Interrupteur éteint (défaut) : **rien ne change**.
- `VITE_EXPORT_PDF_BILAN=actif` sur Vercel : sur une réponse contenant un bilan calculé, le bouton PDF **télécharge** `Mimmoza-bilan-<date>.pdf` (au lieu d'ouvrir l'aperçu d'impression), avec tous les tableaux du bilan, le TRI si calculé, l'encart de contrôle si `VITE_CHIFFRAGE_CONTROLE=actif`, les hypothèses et les mentions. Les autres réponses : aperçu d'impression comme avant.

## Décisions pour Albé

1. Allumer `VITE_EXPORT_PDF_BILAN=actif` (Vercel, puis redéploiement du site) quand le rendu convient.
2. Téléchargement direct (choisi) plutôt que fenêtre d'impression : un vrai fichier PDF, mêmes chiffres que le Word.
3. Le PDF de bilan met le **bilan en tête** et le commentaire de l'IA après ; si tu préfères le commentaire d'abord, c'est un déplacement de bloc.

Fonctions serveur à déployer : **aucune**.
