# BANQUE-FICHE-1 — Fiche comité en tête du dossier de financement (lot BANQUE-002 de l'audit AUDIT-BANQUE-1)

Date : 08/12/2026 (nuit). Branche `banque-fiche-1`, créée depuis `banque-integration-2` (7e0e9727). Travail fait dans une copie
`git clone --shared --no-checkout` à extraction partielle (`/tmp/banque-fiche-1`), branche rapatriée par `git fetch`. Aucun push,
aucun déploiement, aucune dépense, aucun paquet installé. Dossier principal (`main`) non touché.
Lus : `_mimmoza-agents/banque-audit-1/AUDIT-BANQUE-1.md` (§ 3 défauts de forme, lot BANQUE-002) et
`docs/mon-petit-promoteur/BANQUE-INTEGRATION-2-journal.md`.

Fichiers modifiés (tous dans mon périmètre) : `rendu/export/dossierBanque.ts`, `documentExport.ts`, `documentExportPdf.ts`,
`documentExportWord.ts`. Nouveaux : `rendu/export/ficheComite.ts`, `rendu/export/banqueFiche1.test.ts`, ce journal.
Non modifiés : `exporterDossierProjet.ts`, `piecesDeclarees.ts`, `dossierBanqueFinancement.ts`, `dossierBanquePieces.ts`,
`couverture.ts`, `DocumentsProjet.tsx`, tout `supabase/**`, et AUCUNE assertion de test existante.

## 1. Fiche de synthèse pour le comité (point 1)

`ficheComite.ts` (NOUVEAU, pur) : `ficheComite(entrées) → SectionDocument` NON numérotée. Elle ne calcule rien : elle reprend
- les lignes du tableau de synthèse (section 1) : commune, parcelle, SDP, SHAB, logements, CA HT/TTC, prix de revient, résultat, marge ;
- les lignes du tableau « Indicateurs du comité de crédit » (section 7) : valeur et colonne « Lecture » → feu ;
- l'écart du prix de sortie (section 5, `marche.confrontation.ecart`) et `alerteEcartPrixSortie` (seuils D2) ;
- les pièces DÉCLARÉES (`piecesEffectives`) : crédit sollicité, apport, société, SCCV, foncier, permis (+ `delaisRecours` →
  « date indicative de fin des délais de recours et de retrait », jamais « purgé »), GFA, préventes → « déclaré / non déclaré » ;
- 3 à 5 points de vigilance REPRIS de la section 11 (`pointsDeVigilanceFiche` : ordre de priorité comité — constat « à confirmer
  avant envoi », marge, résultat négatif, fonds propres, pré-commercialisation, écart de prix, sensibilités, financement, GFA,
  risques… — puis ordre de la section ; aucun point créé ; « TTC ou HT ? » réécrit en constat par `sansQuestionOuverte`).
Feux : `favorable` (vert, au-dessus du seuil de vigilance Mimmoza pour un minimum ; sous le seuil pour l'écart de prix),
`vigilance` (orange), `neutre` (gris : non renseigné, déclaré, sans seuil). Durée du crédit : affichée seulement si un champ
`creditDureeMois` existe (aucun aujourd'hui → « À raccorder » n° 2).

`documentExport.ts` — AVANT :
```ts
  | { readonly type: 'tableau'; readonly titre?: string; readonly tete: …; readonly lignes: …; readonly derniereLigneTotal?: boolean }
…
  readonly legende?: LegendeDocument;
}
```
APRÈS :
```ts
  | { readonly type: 'tableau'; …; readonly derniereLigneTotal?: boolean;
      readonly feux?: readonly (Feu | null)[]; readonly colonneFeu?: number; }
export type Feu = 'favorable' | 'vigilance' | 'neutre';
…
  readonly legende?: LegendeDocument;
  readonly fiche?: SectionDocument;          // page à part après la couverture, hors `sections` et hors `textesDuDocument`
  readonly sommaire?: readonly string[];     // titres des sections et annexes, sans numéro de page
}
export function textesDuDocumentComplet(d: DocumentExport): string[] // textesDuDocument + sommaire + fiche
```
Pourquoi hors `sections` : 5 tests imposent 12 (ou 14) sections. Pourquoi hors `textesDuDocument` : `banquePieces1.test.ts`
l. 110 vérifie que les montants déclarés (802 468, 3 197 531…) n'apparaissent pas « dans les sections 1 à 11 » via
`textesDuDocument({ ...avec, sections: slice(0, 11) })` ; la fiche, qui les affiche par mission, ferait échouer ce test.

`documentExportPdf.ts` — AVANT : couverture → `addPage` → en-tête, titre, bandeau, légende → sections (boucle d'éléments
recopiée). APRÈS : couverture → **fiche seule sur sa page** (repère `MARQUE_FICHE` « MIMMOZA — FICHE COMITÉ », titre 15 pt,
rendu compact : tableaux 7,6 pt, puces 8,2 pt) → `addPage` → en-tête, titre, bandeau, légende, **sommaire** → sections. La boucle
d'éléments devient `elements(s)` (même rendu pour fiche et sections). Tableaux : `didParseCell` colore la cellule de feu,
`didDrawCell` dessine une pastille (place réservée par `cellPadding.left`).
`documentExportWord.ts` — APRÈS : fiche en tête (titre niveau 1, mêmes tableaux, cellule de feu « ● … » colorée 15803D /
B45309 / 5B5F78), puis `pageBreakBefore` sur « MIMMOZA » ; sommaire après la légende.

`dossierBanque.ts` — APRÈS (fin de `dossierBanqueDepuisProjet`) :
```ts
const preDossier = !complet && !d.parcelle;
const tabInd = fin.elementsBilan.find((e) => e.type === 'tableau' && e.titre === 'Indicateurs du comité de crédit');
const fiche = ficheComite({ titreProjet, editeLe, preDossier, synthese: cles, indicateurs: tabInd?.lignes ?? null,
  ecart: marche?.confrontation.ecart ?? null, alerteEcart: alerteEcartPrixSortie(marche?.confrontation.ecart),
  prixRetenu: hPrixM ? `${valeurHyp(hPrixM)}${baseM ? ` ${baseM}` : ' (base non précisée)'}` : null,
  pieces, vigilance, dateCalcul: b?.calculeLe ? dateFr(b.calculeLe) : null, annexes: !sansPieces });
…  fiche, sommaire: [TITRE_FICHE_COMITE, ...sections.map((x) => x.titre)],
```

## 2. Section 10 « Hypothèses » (point 2) — gardée, renvoi en tête

Déplacement en annexe IMPOSSIBLE sans toucher aux tests : `dossierBanque.test.ts` l. 107 (`tableauDe(d, /^10\./)` doit trouver
le tableau des hypothèses) et `sections.length === 12` (`dossierBanque.test.ts` l. 99, `banquePieces1.test.ts` l. 76,
`banqueTresorerie1.test.ts` l. 56, `banqueIntegration1.test.ts` l. 154). Section 10 gardée ; AVANT : premier élément
`[H] = hypothèse par défaut … N hypothèse(s) [H] sur M.` ; APRÈS : précédé de
`RENVOI_HYPOTHESES = 'Section de référence, à lire comme une annexe : les hypothèses qui pèsent sur la décision sont reprises
dans la fiche de synthèse et en section 11.'` (paragraphe discret).
**Correctif proposé (décision d'Albé)** : créer « Annexe C — Hypothèses et provenance des données » après les annexes A/B, la
section 10 devenant un renvoi d'une ligne ; il faudrait changer `dossierBanque.test.ts` l. 107 AVANT `tableauDe(d, /^10\./)` →
APRÈS `tableauDe(d, /^Annexe C/)` (le nombre de sections numérotées reste 12, mais `sections.length` passe à 13 / 15 : 4 assertions
de longueur à adapter, ou annexe C rendue hors `sections` comme la fiche).

## 3. Questions ouvertes → constats (point 3)

`dossierBanque.ts` — AVANT (section 1) :
```ts
if (complet?.question) enTete.push({ type: 'encadre', ton: 'alerte', lignes: [`Point à confirmer : ${complet.question}`] });
```
APRÈS :
```ts
const constat = b ? constatDepuisQuestion(b) : null;   // … puis, avant la section 11 :
if (constat) vigilance.unshift(constat);
export function constatDepuisQuestion(b: BilanProjet): string | null
// base TTC/HT : « Prix de vente (5 200 €/m² SHAB) : base de prix non précisée — à confirmer avant envoi (le calcul le retient TTC, TVA 20 %). »
// autre question d'un bilan complet : « Bilan : une précision demandée par le calcul est restée sans réponse dans la conversation — à confirmer avant envoi. »
// bilan partiel : « Bilan : calcul non abouti, donnée(s) à fournir (…manques…) — à compléter avant envoi. »
```
Section 7 (bilan partiel) — AVANT `` ...(b.question ? [`Question en attente : ${b.question}`] : []) `` → APRÈS
`...(b.question ? ['Données à compléter avant envoi du dossier (section 11).'] : [])`.
Prix et TVA du constat lus dans les hypothèses du bilan (`prixVenteEurM2`, `tvaVentePct`), jamais dans le texte de la question.
**Reste un « ? »** (verrouillé, non modifié) : « base du prix retenu non précisée : TTC ou HT ? comparé tel quel » en section 5
(texte de `_shared/marche/prixNeuf.ts`, dossier supabase interdit) et en section 11 (`alerteEcartPrixSortie`, phrase exacte
vérifiée par `banqueIntegration2.test.ts` l. 222 et 223). Dans la fiche, elle est réécrite (« non précisée, comparé tel quel »).
**Correctif proposé (décision d'Albé)** : `dossierBanque.ts` AVANT `' (base du prix retenu non précisée : TTC ou HT ? comparé tel quel)'`
→ APRÈS `' (base du prix retenu non précisée, comparé tel quel)'` ; `banqueIntegration2.test.ts` l. 222 même remplacement ;
`prixNeuf.ts` (lot supabase) AVANT `base non précisée : TTC ou HT ? comparé tel quel, sans conversion` → APRÈS
`base non précisée, comparé tel quel, sans conversion` et l. 223 AVANT `/base non précisée : TTC ou HT \? comparé tel quel, sans conversion/`
→ APRÈS `/base non précisée, comparé tel quel, sans conversion/`.

## 4. Pré-dossier et sommaire (point 4)

`dossierBanque.ts` — AVANT `titre: \`Dossier de financement — ${titreProjet}\`` et `couverture: couvertureDossierBanque(d, editeLe)` ;
APRÈS `titre: \`${preDossier ? TITRE_PRE_DOSSIER : TITRE_DOSSIER} — ${titreProjet}\`` et
`couverture: preDossier ? { ...couverture, titre: TITRE_PRE_DOSSIER } : couverture` (`TITRE_PRE_DOSSIER = 'Pré-dossier de financement'`).
Règle : ni bilan complet NI parcelle. `sujet`, `nomFichier`, sections, bandeau : inchangés. La fiche dit « pré-dossier de
financement » dans son sous-titre. Sommaire : `[fiche, 1. … 12., Annexe A, Annexe B]`, sans numéros de page (le rendu PDF ne
les connaît qu'à la fin ; Word : pas de champ TOC, pour ne pas demander une mise à jour des champs à l'ouverture).
**Limite** : à l'export du navigateur, `exporterDossierProjet.ts` reconstruit la couverture (`couvertureDossierBanque`) et
perd le titre « Pré-dossier » → « À raccorder » n° 1.

## 5. Tests (VM Linux, `TMPDIR=/tmp/banque-fiche-1-tmp ESBUILD_MODULE=/opt/cowork-node-tools/node_modules/esbuild/lib/main.js`)

| `node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/…` | Résultat |
|---|---|
| `export/banqueFiche1.test.ts` (NOUVEAU, 7 tests) | **7 / 7** |
| `export/banqueIntegration2.test.ts` | **12 / 12** |
| `export/banqueIntegration1.test.ts` | **5 / 5** |
| `export/banqueTresorerie1.test.ts` | **8 / 8** |
| `export/banquePieces1.test.ts` | **12 / 12** |
| `export/banqueForme1.test.ts` | **8 / 8** |
| `export/dossierBanque.test.ts` (12 sections numérotées) | **8 / 8** |
| `export/integration11Couverture.test.ts` | **6 / 6** |
| `export/missionCarte3.test.ts` | **4 / 4** |
| `export/brochure.test.ts` | **10 / 10** |
| `export/couverture.test.ts` | **9 / 9** |
| `export/etudeMarche.test.ts` | **7 / 7** |
| `export/etudeMarcheNeuf.test.ts` | **6 / 6** |
| `rendu.test.ts` | **19 / 19** |
| `tsc -p` (tsconfig.app.json + `noUnusedLocals`/`noUnusedParameters`) sur ficheComite, dossierBanque, documentExport, documentExportPdf, documentExportWord, exporterDossierProjet, DocumentsProjet.tsx | **0 erreur** |
| `tsc -p` (types node) sur banqueFiche1, dossierBanque, banqueIntegration2, banqueForme1 (tests) | **0 erreur** |

Aucune assertion existante modifiée. `banqueFiche1.test.ts` couvre : fiche complète avec pièces (valeurs identiques aux sections
1 et 7, feux, pièces « déclaré » avec date indicative 02/02/2027, 3 à 5 points tous présents en section 11, sommaire) ; fiche sans
pièces (« non déclaré(e)(s) », feux gris, aucune annexe citée, sortie stable pour les options vides) ; projet incomplet (titre et
couverture « Pré-dossier », aucun montant, constat « à compléter avant envoi », pré-dossier seulement sans bilan complet NI
parcelle, couverture PDF) ; absence de question ouverte (question du moteur jamais reprise, sections 1 et 7 et fiche sans « ? »,
seul « ? » restant = phrase verrouillée) ; section 10 + renvoi, priorité des points ; aucun mot interdit sur 5 variantes ;
PDF : fiche seule en page 2, sa dernière ligne sur la même page, rien d'elle en page 3, exactement une page de plus que sans fiche
(3 variantes ; un débordement ajouterait une page et ferait échouer ces assertions), fiche en page 1 sans couverture ; Word : fiche
avant le titre et la section 1, saut de page, feux colorés, sommaire.

## 6. PDF du projet synthétique complet avec pièces (urbanisme FICTIF + DVF « Ville-Moyenne » FICTIF + bilan du moteur + pièces
du jeu `TOUTES`) — `pdftotext`

| | Avec pièces | Sans pièces |
|---|---|---|
| Pages | **15** (couverture, **fiche p. 2**, titre + légende + sommaire + section 1 p. 3, …, annexes A et B) | **13** |
| « conforme », « purgé », « norme bancaire » | 0 | 0 |
| « ? » | 4 lignes, toutes « TTC ou HT ? » (sections 5 et 11, verrouillées, § 3) ; 0 dans la fiche | idem |

Aperçu image de la fiche : `C:\Users\maigr\Dev\_mimmoza-agents\banque-fiche-1\apercu-fiche-02.png` (la fiche occupe environ
les quatre cinquièmes de la page).

Fiche en entier (p. 2, `pdftotext -layout`, lignes vides retirées) :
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
 Pré-commercialisation /    25,6 %                                                           40 % minimum               sous le seuil de vigilance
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
 Préventes (réservations)        déclarées 7 réservations, 1 357 911 € TTC
Principaux points de vigilance (5 sur 17 ; liste complète en section 11)
   Prix de vente (5 200 €/m² SHAB) : base de prix non précisée — à confirmer avant envoi (le calcul le retient TTC, TVA 20 %).
   Indicateurs : marge de 4,8 % du CA HT, en dessous du seuil de vigilance Mimmoza de 8 %.
   Indicateurs : pré-commercialisation de 25,6 % du CA TTC (réservations déclarées), en dessous du seuil de vigilance Mimmoza de
   40 %.
   Marché : prix de sortie retenu au bilan supérieur de 106,8 % à la médiane de l’ancien (neuf non disponible), au-delà du seuil de
   vigilance Mimmoza de +30 % applicable à l’ancien (base du prix retenu non précisée, comparé tel quel) — prix de sortie à justifier.
   Sensibilités : 3 scénario(s) sur 4 donnent un résultat négatif (le plus défavorable : « Ventes -5 % et travaux +10 % », -303 217 €).
Montants : calcul Mimmoza du 02/12/2026, repris sans recalcul (sections 1, 7 et 8). Valeurs « déclarées » : saisies par l’utilisateur, non vérifiées par
Mimmoza (justificatifs à joindre : annexes A et B).
Dossier de financement — Résidence des Tilleuls (FICTIF)                                                                                              2 / 15
```

## 7. Limites

- Fiche « sur une page » vérifiée par le rendu PDF (jsPDF) sur 3 variantes ; en Word, la pagination dépend du traitement de
  texte : non vérifiée (pas de moteur de rendu Word dans la VM).
- Feux : couleurs + libellés (« au-dessus / sous le seuil de vigilance Mimmoza », « non renseigné ») ; pas de feu pour un
  indicateur sans seuil défini (besoin maximal, crédit maximal : non repris dans la fiche, restent en section 7).
- « Fonds propres / prix de revient » de la fiche = ligne de la section 7, donc l'apport DÉCLARÉ quand le bilan n'en a pas
  (« 19,1 % (déclaré) »), comme la section 7.
- Durée du crédit : aucun champ déclaratif aujourd'hui → jamais affichée (« À raccorder » n° 2).
- Pré-dossier : la couverture du modèle le dit ; celle de l'export navigateur non, tant que le raccord n° 1 n'est pas fait.
- `textesDuDocument` n'inclut pas la fiche (raison au § 1) : les contrôles de mots interdits des anciens tests ne la voient pas ;
  `banqueFiche1.test.ts` la contrôle via `textesDuDocumentComplet` / `textesFiche`.
- « purge des recours » (nom) subsiste dans deux libellés verrouillés des lots précédents (pièce non produite n° 2, phase du
  moteur) ; jamais « purgé ». La fiche ne contient pas « purg ».
- Aucun essai dans un vrai navigateur ; ESLint non lancé (VM).
- `/tmp` partagé : 0,8 à 1,5 Go libres pendant la nuit ; copie et fichiers temporaires supprimés à la fin.

## 8. Décisions pour Albé

1. Section 10 en annexe C (§ 2) : autoriser le changement de `dossierBanque.test.ts` l. 107 (+ longueurs de sections) ?
2. Dernier « TTC ou HT ? » (§ 3) : autoriser `banqueIntegration2.test.ts` l. 222-223 et le texte de `_shared/marche/prixNeuf.ts` ?
3. Ordre de priorité des points de la fiche (`PRIORITES` dans `ficheComite.ts`) : à valider avec ton expérience de comité.
4. Faut-il un champ « durée du crédit sollicité » dans « Compléter le dossier banque » (§ 7) ?
5. Pré-dossier : la règle « ni bilan complet ni parcelle » (lecture littérale de la mission) ; un bilan complet SANS parcelle
   reste un « Dossier » — à confirmer.

## 9. À raccorder (fichiers d'autres agents, non modifiés)

1. `exporterDossierProjet.ts` (BANQUE-PJ-1) — garder le titre « Pré-dossier » sur la couverture reconstruite à l'export :
   AVANT `    d = { ...d, couverture: c };`
   APRÈS `    d = { ...d, couverture: { ...c, titre: d.couverture.titre } };`
2. `piecesDeclarees.ts` (BANQUE-LOTS-1) — durée du crédit (la fiche l'affiche dès que le champ existe, rien d'autre à faire) :
   AVANT `  readonly creditSollicite?: number;`
   APRÈS `  readonly creditSollicite?: number;\n  readonly creditDureeMois?: number;`
   et dans `CHAMPS_PIECES`, AVANT `  { cle: 'creditSollicite', piece: 'credit', libelle: 'Montant de crédit sollicité (€)', type: 'montant' },`
   APRÈS la même ligne suivie de `  { cle: 'creditDureeMois', piece: 'credit', libelle: 'Durée du crédit sollicité (mois)', type: 'entier' },`
   (vérifier que `lirePieces` / `validerChamp` acceptent le type `entier` pour ce champ).

## 10. Commandes PowerShell pour Albé
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -3 banque-fiche-1
git worktree add ..\_wt-banque-fiche-1 banque-fiche-1
cd ..\_wt-banque-fiche-1
cmd /c mklink /J node_modules ..\mimmoza-front-v2\node_modules
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/banqueFiche1.test.ts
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
npx tsc -p tsconfig.app.json --noEmit
```

## 11. Récapitulatif pour Codex
```
MISSION BANQUE-FICHE-1 (lot BANQUE-002 de AUDIT-BANQUE-1) — dépôt mimmoza-front-v2, branche banque-fiche-1 (base
banque-integration-2 = 7e0e9727), non poussée. Dossier : src/spaces/copilot/rendu/export/.
- NOUVEAU ficheComite.ts (pur) : ficheComite(EntreesFiche) → SectionDocument NON numérotée « Fiche de synthèse pour le comité
  de crédit » : tableaux « Demande et porteur » (crédit sollicité, apport, société, SCCV DÉCLARÉS ; durée si champ
  creditDureeMois), « Opération et chiffres clés » (repris du tableau de la section 1), « Indicateurs du comité » (marge,
  fonds propres / prix de revient, pré-commercialisation : lignes de la section 7 ; écart prix de sortie / marché : section 5,
  seuils D2), « État des pièces » (foncier, permis + date indicative de fin des délais de recours et de retrait via
  delaisRecours, GFA, préventes : déclaré / non déclaré), 3 à 5 points REPRIS de la section 11 (pointsDeVigilanceFiche,
  priorité PRIORITES ; sansQuestionOuverte retire « TTC ou HT ? »). Feux 'favorable' | 'vigilance' | 'neutre'.
- documentExport.ts : tableau.feux / tableau.colonneFeu ; type Feu ; DocumentExport.fiche (hors sections, hors
  textesDuDocument) et DocumentExport.sommaire ; textesDuDocumentComplet().
- documentExportPdf.ts : fiche seule sur sa page juste après la couverture (MARQUE_FICHE, rendu compact), puis titre, bandeau,
  légende, sommaire, sections ; boucle elements() commune ; pastilles et couleurs de feux (COULEUR_FEU).
- documentExportWord.ts : fiche en tête, pageBreakBefore avant « MIMMOZA », feux « ● » colorés, sommaire.
- dossierBanque.ts : plus d'encadré « Point à confirmer : … ? » en section 1 ; constatDepuisQuestion(b) → constat « à confirmer
  avant envoi » (base TTC/HT : prix et TVA lus dans les hypothèses) ou « à compléter avant envoi » (bilan partiel), placé en
  tête de la section 11 ; « Question en attente » supprimé de la section 7 ; RENVOI_HYPOTHESES en tête de la section 10 (gardée :
  dossierBanque.test.ts l. 107) ; preDossier = !bilan complet && !parcelle → titre et couverture « Pré-dossier de financement »
  (TITRE_PRE_DOSSIER) ; fiche et sommaire ajoutés au document.
Tests : NOUVEAU banqueFiche1.test.ts 7/7 ; banqueIntegration2 12/12, banqueIntegration1 5/5, banqueTresorerie1 8/8,
banquePieces1 12/12, banqueForme1 8/8, dossierBanque 8/8, integration11Couverture 6/6, missionCarte3 4/4, brochure 10/10,
couverture 9/9, etudeMarche 7/7, etudeMarcheNeuf 6/6, rendu 19/19 ; tsc 0 erreur ; aucune assertion existante modifiée.
PDF synthétique complet avec pièces : 15 pages, fiche p. 2 sur une page ; 0 « conforme », « purgé », « norme bancaire ».
À raccorder : exporterDossierProjet.ts (garder couverture.titre « Pré-dossier ») ; piecesDeclarees.ts (champ creditDureeMois).
Décisions ouvertes : section 10 en annexe C (test l. 107), dernier « TTC ou HT ? » (banqueIntegration2 l. 222-223 + prixNeuf.ts),
priorités des points de la fiche, champ durée du crédit, règle du pré-dossier.
Règles : aucune donnée inventée ; jamais « conforme », « purgé », « norme bancaire » ; seuils = « seuil de vigilance Mimmoza ».
Journal : docs/mon-petit-promoteur/BANQUE-FICHE-1-journal.md.
```
