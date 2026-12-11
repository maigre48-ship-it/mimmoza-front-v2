# BANQUE-TRESORERIE-1 — Plan de financement, échéancier trimestriel et indicateurs du comité (dossier de financement)

Date : 08/12/2026 · Branche `banque-tresorerie-1` créée depuis `mpp-integration-15` (a61e9c5b) · aucun push, aucun déploiement.

## 1. Ce que la sortie de `calculer_bilan_financier` (mode programme) transmet au front

Lecture de `supabase/functions/_shared/finance/bilan/moteur.ts`, `bilan/programme.ts`, `finance/chatBilan.ts` (lecture
seule) et `src/spaces/copilot/rendu/export/donneesProjet.ts` à a61e9c5b.

- Le moteur unique (`calculerBilanUnique`) calcule bien : `tresorerie: MoisTresorerie[]` (encaissements, décaissements,
  frais financiers, intérêts, apports, tirages, remboursements, encours, ventes cumulées, avancement des travaux),
  `indicateurs.besoinMaxTresorerie`, `creditMaxEncours`, `fondsPropres`, `interets`, `dureeOperationMois`,
  `tri.projet` / `tri.fondsPropres`.
- `bilanProgramme` (programme.ts) n'en garde RIEN : il renvoie `bilan` (postes arrondis), `seuil`, `scenarios`,
  `hypotheses`, `hypotheses_moteur_par_defaut`, `reserves`, `a_citer`. `r0.tresorerie`, `r0.tri` et les indicateurs de
  trésorerie sont perdus.
- `calculerBilanProgramme` (chatBilan.ts) transmet donc : `programme`, `recettes_detail`, `postes`,
  `totaux_sections_eur`, `recettes_eur`, `cout_total_eur`, `resultat_eur`, `marge_sur_ca_pct`, seuils d'équilibre,
  `fonds_propres_eur` (SEULEMENT la valeur SAISIE, pas l'apport calculé), `scenarios`, `hypotheses_detail`,
  `hypotheses_moteur_par_defaut` (dont durées de planning, taux du crédit 4 % [H], frais de dossier), `reserves`,
  `a_citer`, et **`chiffres_entree`** (= l'entrée exacte de l'outil).
- Conclusion : **trésorerie mensuelle, besoin maximal, crédit maximal, TRI et apport calculé ne sont PAS transmis.**
  Seul le poste « Intérêts sur l'encours » (et donc le total « financier ») porte la trace de la trésorerie.

## 2. Solution retenue (cas 3 de la mission) : rejeu du moteur pur, avec égalité vérifiée

Le front rejoue le MÊME moteur partagé (`entreesDepuisProgramme` → `calculerBilanUnique` → `arrondirBilan`) à partir de
`chiffres_entree`, avec la même lecture des champs que `calculerBilanProgramme` (chatBilan.ts l. 67-126). Il compare
ensuite, à l'euro : chaque poste (libellé et montant), le CA HT, le coût total et le résultat avec la sortie de l'outil.
**Au moindre écart, aucune valeur de trésorerie n'est reprise** (« non renseignée », motif affiché). Testé : un foncier
modifié dans les entrées est refusé ; une sortie sans `chiffres_entree` aussi.

### Correctif à appliquer PLUS TARD (pas fait ici : chatBilan.ts et programme.ts sont occupés / hors périmètre)

Pour supprimer le rejeu, transmettre la trésorerie depuis l'outil.

`supabase/functions/_shared/finance/bilan/programme.ts` — interface `ResultatProgramme`, AVANT :
```ts
  readonly moteur_statut?: ResultatBilanUnique['statut'];
```
APRÈS :
```ts
  readonly moteur_statut?: ResultatBilanUnique['statut'];
  /** Trésorerie du scénario de base (moteur unique), pour le dossier de financement. */
  readonly tresorerie?: { readonly mois: ResultatBilanUnique['tresorerie']; readonly indicateurs: Pick<ResultatBilanUnique['indicateurs'], 'besoinMaxTresorerie' | 'creditMaxEncours' | 'fondsPropres' | 'interets' | 'dureeOperationMois'>; readonly tri: ResultatBilanUnique['tri'] };
```
et dans le `return` final de `bilanProgramme`, AVANT : `... a_citer, moteur_statut: r0.statut,` APRÈS :
`... a_citer, moteur_statut: r0.statut, tresorerie: { mois: r0.tresorerie, indicateurs: { besoinMaxTresorerie: r0.indicateurs.besoinMaxTresorerie, creditMaxEncours: r0.indicateurs.creditMaxEncours, fondsPropres: r0.indicateurs.fondsPropres, interets: r0.indicateurs.interets, dureeOperationMois: r0.indicateurs.dureeOperationMois }, tri: r0.tri },`

`supabase/functions/_shared/finance/chatBilan.ts` — `data` du mode programme, AVANT :
```ts
      hypotheses_moteur_par_defaut: r.hypotheses_moteur_par_defaut ?? [],
```
APRÈS :
```ts
      hypotheses_moteur_par_defaut: r.hypotheses_moteur_par_defaut ?? [],
      ...(r.tresorerie ? { tresorerie_moteur: r.tresorerie } : {}),
```
Attention : la sortie de l'outil grossit (≈ 31 mois × 16 champs) et est relue par le modèle ; le message de l'outil
devra dire de ne PAS citer ce bloc. Ensuite, `tresorerieDuBilan` pourra lire `tresorerie_moteur` en priorité.

## 3. Fichiers

### Nouveau : `src/spaces/copilot/rendu/export/dossierBanqueFinancement.ts` (pur)
- `entreesProgrammeDepuisChiffres`, `tresorerieDuBilan` (rejeu + égalité) ;
- `echeancierTrimestriel` : mois du moteur agrégés par trimestre (mois 1-3, 4-6…) ; chaque colonne arrondie à l'euro
  par la méthode des plus forts restes (`arrondirVersCible`) pour que **Σ trimestres = total du bilan** :
  encaissements = CA HT ; décaissements = coût total − frais financiers ; frais financiers = total financier ; tirages =
  remboursements ;
- `phasesDuMoteur` : durées = hypothèses du moteur (3 / 6 / 3 / 18 / 24 mois [H]) ; mois de début / fin lus dans les
  séries d'avancement des travaux et de ventes cumulées ; acquisition-permis-purge enchaînés seulement si leur somme
  tombe sur le mois d'ouverture du chantier du moteur ;
- `moisDemarrage`, `libelleMois`, `periodeCourte` : sans `dateDemarrage` → « mois 1 », « T1 (mois 1 à 3) » ; avec
  `dateDemarrage: '2027-03'` → « mars 2027 », « T1 (03/2027 à 05/2027) » ; date illisible → mois relatifs ;
- `SEUILS_COMITE` (voir § 4), `POSTES_ATTENDUS_PAR_LA_BANQUE` ;
- `planFinancement(b, srcBilan, { dateDemarrage })` → éléments de la section 7, de la section 9, points de vigilance.
  Elle renvoie aussi des `manques`, **non branchés** sur la section 12 (réservée à BANQUE-PIECES-1) : à brancher par lui
  s'il le souhaite.

Contenu ajouté au dossier (projet complet) :
- section 7 (titre « 7. Bilan promoteur et plan de financement ») : tableau « Plan de financement — emplois (coût total
  HT par nature) » ; tableau « Plan de financement — ressources et besoin de trésorerie » (fonds propres apportés,
  crédit encours maximal, tirages cumulés, ventes encaissées VEFA, besoin maximal, frais financiers dont intérêts, taux
  du crédit [H], TRI de l'opération, TRI des fonds propres, durée, ventes réservées au démarrage des travaux, préventes
  exigées « non modélisées ») ; tableau « Indicateurs du comité de crédit » ;
- section 9 : phrase de calendrier (relatif ou daté), tableau « Phases de l'opération », tableau « Échéancier de
  trésorerie par trimestre (HT) » + sommes de contrôle ;
- section 11 : vigilance financement (aucun apport saisi [H], TRI négatif, complément de fonds propres), seuils (§ 4),
  postes à 0 € attendus par un banquier.
Projet incomplet ou sans bilan : une phrase « Plan de financement (…) : non renseigné », aucun montant ; section 9
inchangée (« Planning : non renseigné. »). Bilan complet sans `chiffres_entree` : emplois et marge seulement,
ressources « non renseignés (données d'entrée du bilan non transmises) », section 9 d'origine.

### Modifié : `src/spaces/copilot/rendu/export/donneesProjet.ts` (format existant inchangé, champ facultatif ajouté)
AVANT (interface `BilanProjet`) :
```ts
  readonly manques: readonly string[];
  readonly question: string | null;
}
```
APRÈS :
```ts
  readonly manques: readonly string[];
  readonly question: string | null;
  /** BANQUE-TRESORERIE-1 : données d'entrée de l'outil (`chiffres_entree`), pour rejouer la trésorerie du moteur. */
  readonly chiffresEntree?: Readonly<Record<string, unknown>> | null;
}
```
AVANT (`bilanDepuisSortie`, cas complet) :
```ts
      manques: [], question: txt(d.question_unique),
    };
```
APRÈS :
```ts
      manques: [], question: txt(d.question_unique),
      chiffresEntree: estObj(d.chiffres_entree) ? d.chiffres_entree : null,
    };
```

### Modifié : `src/spaces/copilot/rendu/export/dossierBanque.ts` (branchement en quelques lignes ; section 12 intacte)
1. Import — AVANT : `import { couvertureDossierBanque } from './couverture.ts';` APRÈS : la même ligne +
   `import { planFinancement, type OptionsFinancement } from './dossierBanqueFinancement.ts';`
2. Signature — AVANT : `export function dossierBanqueDepuisProjet(d: DonneesProjet, editeLe: string): DocumentExport {`
   APRÈS : `export type OptionsDossierBanque = OptionsFinancement;` puis
   `export function dossierBanqueDepuisProjet(d: DonneesProjet, editeLe: string, options: OptionsDossierBanque = {}): DocumentExport {`
   (paramètre facultatif : les appelants actuels, dont exporterDossierProjet.ts, sont inchangés).
3. AVANT : `const srcB = b ? sourceBilan(b) : NON_RENSEIGNE;` APRÈS : la même ligne + `const fin = planFinancement(b, srcB, options);`
4. AVANT : `sections.push({ titre: '7. Bilan promoteur', elements: bil });`
   APRÈS : `bil.push(...fin.elementsBilan);` puis `sections.push({ titre: '7. Bilan promoteur et plan de financement', elements: bil });`
5. AVANT : `sections.push({ titre: '9. Planning prévisionnel', elements: durees.length`
   APRÈS : `sections.push({ titre: '9. Planning prévisionnel', elements: fin.elementsPlanning ? [...fin.elementsPlanning] : durees.length`
6. AVANT : `// ── 11. Points de vigilance ──` APRÈS : `vigilance.push(...fin.vigilance);` puis la même ligne.

Pourquoi pas une 13e section « Plan de financement » : le test existant `dossierBanque.test.ts` impose
`d.sections.length === 12` (interdit de le modifier) ; le plan de financement est donc dans la section 7, renommée.

### Nouveau : `src/spaces/copilot/rendu/export/banqueTresorerie1.test.ts` (8 tests).

## 4. Seuils du comité — décision d'Albé du 08/12/2026 (choix délégué au coordinateur)

Réglage nommé `SEUILS_COMITE` (remplace le `SEUILS_COMITE_A_VALIDER` de la première version) ; le dossier dit « seuil
de vigilance Mimmoza », jamais « norme bancaire », et précise que chaque banque fixe ses exigences.

| Clé | Valeur | Provenance | Utilisation |
|---|---|---|---|
| `margeSurCaHtMinPct` | 8 % | minimum de 8 % cité dans une offre de GFA (Aprilyos, 16/11/2026), seule source publique trouvée | indicateur + vigilance |
| `fondsPropresSurPrixRevientMinPct` | 10 % | bas de la fourchette 10–20 % des courtiers (ACPR AS 138 : 15,4 % de promoteurs sous 5 %) | indicateur + vigilance |
| `preCommercialisationSurCaTtcMinPct` | 40 % | fourchette 35–50 % des courtiers | affiché seulement : le moteur ne modélise pas les préventes ; à appliquer au taux DÉCLARÉ (BANQUE-PIECES-1) |
| `resultatSurCoutTotalMinPct`, `besoinMaxSurCoutTotalMaxPct`, `creditMaxSurCoutTotalMaxPct` | null | aucun seuil décidé | indicateur « présenté sans jugement » |

La marge cible du porteur (si saisie) est rappelée à côté du seuil ; l'ancienne lecture « marge cible par défaut 18 %
[H] » de la première version a été retirée (remplacée par le seuil de 8 %).
Postes attendus par un banquier (`POSTES_ATTENDUS_PAR_LA_BANQUE`) : garantie financière d'achèvement, commission
d'engagement, frais bancaires, frais de structure → s'ils sont absents (0 €) des postes du bilan : vigilance
« Bilan : <poste> — poste à 0 € dans le bilan — à chiffrer. », sans aucune valeur.

## 5. Tests exécutés (VM Linux, `ESBUILD_MODULE=/opt/cowork-node-tools/node_modules/esbuild/lib/main.js`)

| Fichier | Résultat |
|---|---|
| `banqueTresorerie1.test.ts` (nouveau) | **8 / 8** |
| `dossierBanque.test.ts` (inchangé) | **8 / 8** |
| `integration11Couverture.test.ts` (inchangé) | **6 / 6** |
| `missionCarte3.test.ts` (inchangé) | **4 / 4** |
| `etudeMarche.test.ts` (inchangé) | **7 / 7** |
| `couverture.test.ts`, `brochure.test.ts` (inchangés, contrôle en plus) | **19 / 19** |

Tests nouveaux : rejeu = sortie de l'outil (et refus si écart / sans entrées) ; projet complet (Σ trimestres = ligne
Total = CA HT, coût total − frais financiers, total financier ; tirages = remboursements ; encours final 0 ; chaque
valeur des ressources a une source ; phases « mois 13 à mois 30 » ; vigilance marge < 8 % et 4 postes à 0 € ; aucun
« conforme », aucun « norme bancaire », aucun nom interne ; section 12 non modifiée) ; apport 400 000 € + marge cible +
LLS (fonds propres et TRI des fonds propres du moteur, vigilance fonds propres < 10 %) ; sans / avec / avec date
illisible `dateDemarrage` ; projet incomplet (aucun montant en euros) ; bilan sans `chiffres_entree` ; arrondi des
trimestres et valeurs de `SEUILS_COMITE` ; PDF et Word.

`tsc` (tsconfig.app.json, fichiers `dossierBanqueFinancement.ts`, `dossierBanque.ts`, `donneesProjet.ts`) : **0 erreur**.

Contrôle `pdftotext -layout` du PDF du projet synthétique (SDP 1 200 m², 5 200 €/m², foncier 900 000 €, 1 900 €/m² SDP,
`dateDemarrage` 2027-03) : 9 pages ; en-têtes des nouveaux tableaux présents ; « € » rendu ; pied « n / 9 » ;
échéancier : T1 (03/2027 à 05/2027) … T11 (09/2029), Total 4 420 000 € / 4 151 287 € / 56 917 € / 0 € / 1 359 155 € /
1 359 155 € ; besoin maximal 1 349 983 € ; TRI de l'opération 20,6 % ; 0 occurrence de « conforme » / « norme bancaire ».
(Montants : sortie du moteur, cités ici pour le contrôle.)

## 6. Limites

- Trésorerie HT : TVA et son préfinancement non modélisés par le moteur (dit dans le dossier).
- Le moteur ne modélise ni préventes exigées, ni plafond de crédit, ni GFA : « non modélisé » / postes « à chiffrer ».
- Le rejeu duplique la lecture des champs de chatBilan.ts (~25 lignes) : protégé par l'égalité à l'euro ; une
  évolution de chatBilan.ts sans évolution ici donne « non renseigné », jamais un chiffre faux. Correctif durable : § 2.
- Mode déclaré (sans SDP) : pas de trésorerie (le moteur déclaré n'a pas de calendrier) → « non renseigné ».
- PDF : 8 colonnes dans l'échéancier → quelques retours à la ligne (« 1 342 336 / € ») ; rendu générique non modifié
  (autoTable répète l'en-tête si le tableau passe sur une page suivante).
- `dateDemarrage` : paramètre prêt, non encore fourni par l'interface (BANQUE-PIECES-1).
- tsc d'un fichier de test hors projet : erreurs seulement dues au clone partiel (src/lib absent), aucune dans mes fichiers.

## 7. Décisions pour Albé

1. Appliquer plus tard le correctif § 2 (transmettre la trésorerie depuis l'outil) ? Recommandé.
2. Seuils non décidés (résultat / coût total, besoin maximal / coût total, crédit maximal / coût total) : en fixer ?
3. Brancher `planFinancement(...).manques` dans la section 12 (avec BANQUE-PIECES-1) ?
4. Seuil de pré-commercialisation 40 % : à appliquer au taux déclaré dès que BANQUE-PIECES-1 le fournit.

## 8. Commandes PowerShell pour Albé

```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -3 banque-tresorerie-1
git worktree add ..\mimmoza-front-v2-banque-treso banque-tresorerie-1
cd ..\mimmoza-front-v2-banque-treso
cmd /c mklink /J node_modules ..\mimmoza-front-v2\node_modules
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/banqueTresorerie1.test.ts
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/dossierBanque.test.ts
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/integration11Couverture.test.ts
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/missionCarte3.test.ts
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/etudeMarche.test.ts
npx tsc -p tsconfig.app.json --noEmit
```

## 9. Récapitulatif pour Codex

```
MISSION BANQUE-TRESORERIE-1 — dépôt mimmoza-front-v2, branche banque-tresorerie-1 (base mpp-integration-15 = a61e9c5b).
Objet : le dossier de financement (src/spaces/copilot/rendu/export/dossierBanque.ts, 12 sections) présente désormais le
plan de financement, un échéancier de trésorerie trimestriel et des indicateurs du comité de crédit.
Constat : la sortie de l'outil calculer_bilan_financier (mode programme, chatBilan.ts → bilan/programme.ts) NE transmet
PAS la trésorerie du moteur unique (bilan/moteur.ts : mois, besoin max, crédit max, apports, TRI). Elle transmet
chiffres_entree (entrée exacte de l'outil).
Solution : nouveau module pur src/spaces/copilot/rendu/export/dossierBanqueFinancement.ts qui rejoue le moteur partagé
(entreesDepuisProgramme → calculerBilanUnique → arrondirBilan) avec chiffres_entree et VÉRIFIE l'égalité à l'euro
(postes, CA HT, coût total, résultat) avec la sortie ; écart ou entrées absentes → « non renseigné ».
Fonctions : tresorerieDuBilan, echeancierTrimestriel (Σ trimestres = totaux du bilan, arrondi plus forts restes),
phasesDuMoteur, planFinancement(b, srcBilan, { dateDemarrage? 'AAAA-MM' }), SEUILS_COMITE, POSTES_ATTENDUS_PAR_LA_BANQUE.
SEUILS_COMITE (décision d'Albé du 08/12/2026, « seuil de vigilance Mimmoza », jamais « norme bancaire ») : marge/CA HT
< 8 % ; fonds propres/prix de revient < 10 % ; pré-commercialisation/CA TTC < 40 % (constante seulement : le moteur
ne modélise pas les préventes, à appliquer au taux déclaré fourni par BANQUE-PIECES-1) ; autres ratios : null (sans
jugement). Vigilance « poste à 0 € dans le bilan — à chiffrer » pour GFA, commission d'engagement, frais bancaires,
frais de structure absents des postes.
Modifs existantes : donneesProjet.ts (BilanProjet.chiffresEntree? facultatif, lu depuis data.chiffres_entree) ;
dossierBanque.ts (3e paramètre facultatif options { dateDemarrage }, section 7 renommée « Bilan promoteur et plan de
financement » + éléments du plan, section 9 remplacée par phases + échéancier quand la trésorerie est disponible,
vigilance du financement ajoutée avant la section 11). Section 12 et DocumentsProjet.tsx NON modifiés. 12 sections
(test existant).
Tests : src/spaces/copilot/rendu/export/banqueTresorerie1.test.ts (8/8) ; existants inchangés et verts :
dossierBanque (8), integration11Couverture (6), missionCarte3 (4), etudeMarche (7), couverture + brochure (19).
Lancer : node --import ./scripts/crochets-tests.mjs --test <fichier>. tsc OK sur les fichiers touchés.
À faire plus tard : transmettre la trésorerie depuis l'outil (patch AVANT/APRÈS dans
docs/mon-petit-promoteur/BANQUE-TRESORERIE-1-journal.md § 2) ; brancher dateDemarrage et le taux de préventes déclaré
(BANQUE-PIECES-1) ; décider les seuils restants.
Règles : aucune donnée inventée ([H] = défaut sourcé), urbanisme jamais « conforme », aucun push, aucun déploiement.
```
