# BANQUE-TABLEUR-1 — Classeur Excel « Dossier banque — bilan et trésorerie » et appels de fonds VEFA

Agent : BANQUE-TABLEUR-1 (nuit du 08/12/2026, travail seul, sans question à Albé). Branche `banque-tableur-1`, créée depuis
`banque-integration-2` (7e0e9727). Aucun push, aucun déploiement, aucune dépense, aucun paquet installé.

## 1. Ce qui manquait
La maquette UI-2 promet « Bilan détaillé XLSX » et « Plan de trésorerie XLSX » (audit, défaut 10 ; bloc E : trésorerie
MENSUELLE et appels de fonds VEFA) ; rien n'existait. Les banques retravaillent les chiffres dans un tableur.

## 2. Bibliothèque
L'export « Excel » de la réponse (CopilotMessage.tsx → `agent/rapport/exporterRapport.ts` → `rapportExcel.ts` / `bilanExcel.ts`)
utilise **exceljs** (`import ExcelJS from 'exceljs'`, chargé au clic). Réutilisé tel quel ; `xlsx` (SheetJS) non utilisé.

## 3. Fichiers (seulement les miens)
| Fichier | Nature |
|---|---|
| `src/spaces/copilot/rendu/export/dossierBanqueFinancement.ts` | modifié : trésorerie mensuelle, décaissements par nature, contrôle VEFA, vigilance VEFA |
| `src/spaces/copilot/rendu/export/bilanTresorerieExcel.ts` | NOUVEAU : construction du classeur (pur, sans DOM) |
| `src/spaces/copilot/rendu/export/exporterBilanTresorerie.ts` | NOUVEAU : téléchargement dans le navigateur |
| `src/spaces/copilot/components/DocumentsProjet.tsx` | modifié : bouton « Bilan et trésorerie (Excel) » |
| `src/spaces/copilot/rendu/export/banqueTableur1.test.ts` | NOUVEAU : 5 tests |
| `docs/mon-petit-promoteur/BANQUE-TABLEUR-1-journal.md` | ce journal |

Aucun fichier interdit touché (supabase/**, src/lib/**, types/**, promoteur/**, studio3d/**, MimmozIAPage.tsx,
docs/coordination/**, package*.json) ; aucun fichier des autres agents banque (dossierBanque.ts, ficheComite.ts,
documentExport*.ts, piecesDeclarees.ts, dossierBanquePieces.ts, PiecesBanque.tsx, exporterDossierProjet.ts) modifié.

## 4. Le classeur (onglets)
Titre : « Dossier banque — bilan et trésorerie ». Fichier : `dossier-banque-bilan-tresorerie-<projet>-<AAAA-MM-JJ>.xlsx`.
Montants = NOMBRES, format `#,##0" €"` (séparateur de milliers selon la langue d'Excel) ; pourcentages `0.0%` ; mois réels
`mmmm yyyy`. Totaux = FORMULES Excel, chacune avec sa valeur en cache ; `fullCalcOnLoad` (Excel recalcule à l'ouverture).
1. **Synthèse** : chiffres clés (CA HT, coût total, résultat, marge = formules vers « Bilan » ; fonds propres, besoin maximal,
   crédit maximal, tirages cumulés (formule vers la trésorerie), TRI opération et fonds propres, durée) ; indicateurs du comité
   avec « seuil de vigilance Mimmoza » (SEUILS_COMITE existant ; seuil non décidé = « seuil non défini — présenté sans
   jugement ») ; points de vigilance = MÊMES textes que le dossier PDF / Word (`planFinancement(...).vigilance`).
2. **Bilan** : recettes (formule de chaque recette) + total CA HT `SUM` ; postes groupés par nature (foncier, travaux, honoraires,
   taxes, commercialisation, structure, frais financiers) avec formule et source, total par nature `SUM`, coût total = somme des
   totaux par nature, résultat = CA − coût, marge = résultat ÷ CA ; CA TTC et TVA collectée (valeurs transmises).
3. **Trésorerie mensuelle** : une ligne par mois du moteur. Colonnes : n° du mois, mois (date réelle si la date prévue de
   démarrage des travaux est connue, sinon « mois 1… »), encaissements (ventes HT), décaissements PAR NATURE, total des
   décaissements (formule), frais financiers hors intérêts, intérêts, flux net (formule), cumul des flux nets (formule), apports,
   tirages, remboursements, restitution des fonds propres, encours de crédit fin de mois, trésorerie disponible fin de mois,
   avancement des travaux, ventes cumulées. Ligne Total (`SUM`) ; « Besoin maximal » = `-MIN(0,MIN(cumul))`.
4. **Trimestres** : chaque trimestre = `SUM('Trésorerie mensuelle'!…)` des mois ; encours = référence au dernier mois ; total.
5. **Hypothèses et sources** : date de démarrage (et son origine), hypothèses du bilan (provenance, source lisible via
   `sourceLisible`), hypothèses par défaut [H], hypothèses du calcul de trésorerie (durées, taux, plafonds, frais), appels de
   fonds VEFA (R261-14), sommes de contrôle (somme des mois / total attendu), manques et réserves, limites.

Trésorerie indisponible (bilan incomplet, aucun bilan, données d'entrée absentes, rejeu ≠ bilan à l'euro) : onglets
Trésorerie et Trimestres = « Trésorerie mensuelle : non renseignée — bilan incomplet ou écart de contrôle (motif). », AUCUN
chiffre. Bilan incomplet : « Bilan : non renseigné (bilan détaillé non calculé) », aucun chiffre nulle part.

### Origine des chiffres (rien d'estimé)
- Tout vient de `tresorerieDuBilan` (rejeu du moteur unique, contrôle à l'euro existant de BANQUE-TRESORERIE-1).
- Arrondis : chaque colonne de flux est arrondie à l'euro avec `arrondirVersCible` (existant) vers son total : encaissements =
  CA HT du bilan ; chaque nature = total de la nature au bilan ; intérêts = poste « Intérêts sur l'encours » ; frais hors
  intérêts = section financière − intérêts ; apports / tirages / remboursements / restitution = somme des mois arrondie.
- **Décaissements par nature** : le moteur ne transmet que le total mensuel (`decaissementsOperation`). `decaissementsParNature`
  retrouve la répartition avec les règles de placement du moteur (moteur.ts, « Échéancier mensuel » : foncier et taxes à l'acte,
  travaux et SPS/CT/OPC selon l'avancement, MOE/BET/structure linéaires jusqu'à la livraison, géomètre/étude de sol/divers au
  mois 1, DO à l'ouverture du chantier, commission selon les ventes, commercialisation fixe au début de la commercialisation),
  la courbe d'avancement et le rythme de vente étant relus dans les séries transmises. CONTRÔLE : chaque mois, Σ natures = total
  du moteur à 5 centimes près, et chaque colonne retrouve le total de la nature à l'euro ; sinon colonnes par nature absentes et
  « Décaissements par nature : non renseignés (motif) — total du mois seulement ».

## 5. Appels de fonds VEFA (art. R261-14 du CCH)
**Texte** : « les paiements ou dépôts ne peuvent excéder au total : 35 % du prix à l'achèvement des fondations ; 70 % à la mise
hors d'eau ; 95 % à l'achèvement de l'immeuble. Le solde est payable lors de la mise du local à la disposition de
l'acquéreur ». Légifrance n'a pas répondu depuis l'environnement (erreur client) : texte relevé dans la réponse ministérielle
publiée au JO du 9 mars 2021 (question écrite n° 24934, XVe législature, assemblee-nationale.fr). À relire sur Légifrance par Albé.

**Lecture du moteur** (moteur.ts l. 369-413, lecture seule) : `appelsFonds` absent → mode `avancement` : part appelée à la fin
du mois t = min(plafond, avancement des travaux), plafond = hypothèse `plafondAvantLivraisonPct` = 95 % (defauts.ts l. 68) ;
100 % à la livraison ; encaissement = prix × part vendue × part appelée. Le mode `jalons` existe dans le moteur
(`{ avancement, cumulPct }[]`) mais `programme.ts` ne le renseigne jamais. L'avancement est un avancement EN TEMPS (linéaire
ou en S), pas un avancement physique : **le moteur n'a pas de jalons « achèvement des fondations » ni « mise hors d'eau »**.

**Vérification par le code** (`controleAppelsFondsVefa`, test 5) : plafond de 95 % avant l'achèvement TENU (recalculé mois par
mois : Σ encaissements ≤ 95 % du prix des lots vendus). Plafonds 35 % / 70 % : NON vérifiables. Projet fictif : 35 % du prix
appelés à 38,9 % d'avancement en temps, 70 % à 72,2 % ; si les fondations s'achèvent plus tôt et la mise hors d'eau plus tard
en proportion du temps, le calcul encaisse plus tôt que la loi ne le permet → besoin de trésorerie possiblement sous-estimé.

**Vigilance ajoutée** (dossierBanqueFinancement.ts, dans `planFinancement`, donc dans le dossier PDF / Word ET le classeur) :
AVANT
```ts
    if (r.avertissements.some((x) => /Complément de fonds propres/.test(x))) vigilance.push('Financement : le calcul appelle un complément de fonds propres (apport saisi ou plafond du crédit insuffisant).');
  } else {
```
APRÈS
```ts
    if (r.avertissements.some((x) => /Complément de fonds propres/.test(x))) vigilance.push('Financement : le calcul appelle un complément de fonds propres (apport saisi ou plafond du crédit insuffisant).');
    // BANQUE-TABLEUR-1 : appels de fonds VEFA (art. R261-14 du CCH). Le moteur n'a pas de jalons fondations / hors d'eau.
    const vefa = controleAppelsFondsVefa(r);
    if (!vefa.jalonsModelises && r.recettes.length) vigilance.push(VIGILANCE_VEFA_JALONS);
    if (vefa.plafond95Tenu === false) vigilance.push(`Appels de fonds VEFA : avant la livraison, le calcul encaisse jusqu’à … au-delà du plafond de 95 % à l’achèvement (art. R261-14 …) — à vérifier.`);
  } else {
```
Texte : « Appels de fonds VEFA : échéancier des appels de fonds VEFA non modélisé par jalons — à vérifier. Le calcul appelle le
prix des lots vendus au prorata de l'avancement des travaux, plafonné avant la livraison ; les plafonds de 35 % à l'achèvement
des fondations et de 70 % à la mise hors d'eau (art. R261-14 du code de la construction et de l'habitation) ne sont pas
rapprochés des jalons du chantier. » Ajoutée seulement si la trésorerie est rejouée (jamais sur un bilan incomplet).

**Correctif proposé pour le moteur (NON appliqué — supabase/** interdit)** : `programme.ts`, `entreesDepuisProgramme`, passer
le mode `jalons` déjà géré par `moteur.ts`, dès qu'Albé aura fixé les avancements (en part de la durée des travaux) de
l'achèvement des fondations et de la mise hors d'eau — deux NOUVELLES hypothèses de `defauts.ts`, valeurs à décider (aucune
valeur inventée ici) :
AVANT (programme.ts, entrées du moteur)
```ts
  // (aucun champ appelsFonds : le moteur prend { mode: 'avancement' }, plafond 95 %)
```
APRÈS
```ts
  appelsFonds: avFondations !== null && avHorsEau !== null
    ? { mode: 'jalons', jalons: [{ avancement: avFondations, cumulPct: 35 }, { avancement: avHorsEau, cumulPct: 70 }, { avancement: 1, cumulPct: 95 }] }
    : undefined,  // valeurs non décidées : mode avancement + vigilance (comportement actuel)
```
puis `controleAppelsFondsVefa` renverra `jalonsModelises: true` (à brancher : lire une hypothèse `jalonsAppelsFonds` du moteur).

## 6. Bouton (DocumentsProjet.tsx)
AVANT
```tsx
          ))}
          {nature === 'dossier_banque' && <ChoixIllustrationDossier valeur={illustration} note={noteIllustration} onChange={choisirIllustrationDossier} disabled={enCours !== null} />}
```
APRÈS
```tsx
          ))}
          {nature === 'dossier_banque' && (
            <button type="button" onClick={() => void exporterTableur()} disabled={enCours !== null}
              aria-label="Télécharger le bilan et la trésorerie du dossier banque en Excel"
              title="Bilan détaillé, trésorerie mensuelle et trimestrielle, hypothèses (Excel), établi depuis les données du projet">
              <Download size={14} aria-hidden="true" /> {enCours === 'dossier_banque:xlsx' ? 'Préparation…' : 'Bilan et trésorerie (Excel)'}
            </button>
          )}
          {nature === 'dossier_banque' && <ChoixIllustrationDossier valeur={illustration} note={noteIllustration} onChange={choisirIllustrationDossier} disabled={enCours !== null} />}
```
et, après `exporter` :
```tsx
  const exporterTableur = async () => {
    if (enCours) return;
    setEnCours('dossier_banque:xlsx'); setInfo(null);
    try {
      const { exporterBilanTresorerie } = await import('../rendu/export/exporterBilanTresorerie');
      const r = await exporterBilanTresorerie(messages);
      if (r.tresorerieIndisponible) setInfo(`Bilan et trésorerie (Excel) : trésorerie mensuelle non renseignée (${r.tresorerieIndisponible}).`);
    } catch {
      setInfo('Le classeur n’a pas pu être préparé. Réessayez dans quelques instants.');
    } finally { setEnCours(null); }
  };
```
Chargé au clic (import dynamique ; exceljs n'entre pas dans le paquet initial). Mêmes données que le dossier : conversation +
pièces déclarées (date prévue de démarrage des travaux, réservations) relues dans le stockage du navigateur.

## 7. Tests (VM Linux, `TMPDIR=/tmp/banque-tableur-1-tmp ESBUILD_MODULE=/opt/cowork-node-tools/node_modules/esbuild/lib/main.js`)
NOUVEAU `banqueTableur1.test.ts` — **5/5** :
1. projet synthétique complet (données FICTIVES, vraie sortie de l'outil) : 5 onglets dans l'ordre ; montants = nombres au
   format monétaire ; formules RECALCULÉES par un petit évaluateur (SUM, MIN, + − × ÷, références inter-onglets, sans lire le
   cache) = CA HT, coût total, résultat, totaux par nature du bilan ; totaux mensuels = CA HT, coût total − frais financiers,
   frais financiers, intérêts du bilan, tirages du moteur ; Σ des mois = ligne Total pour chaque colonne ; besoin maximal
   recalculé ≈ moteur (± 1 € par mois) ; trimestres = moteur ; Synthèse liée au Bilan ; seuils « seuil de vigilance Mimmoza » ;
   aucun « conforme », « purgé », « norme bancaire », ni nom de fichier ou constante interne.
2. dates réelles (date déclarée 2027-09-15 → premier mois des travaux = septembre 2027, cellule Date `mmmm yyyy`) vs mois relatifs.
3. projet incomplet et conversation sans bilan : aucun chiffre dans aucune cellule ; textes « non renseigné(e) » ; pas de vigilance VEFA.
4. écart de contrôle (foncier altéré) : bilan chiffré, Trésorerie et Trimestres sans aucun chiffre, motif écrit.
5. VEFA : plafond 95 % tenu (recalcul indépendant mois par mois), jalons non modélisés → vigilance unique, présente dans le dossier.

Vérification supplémentaire : l'exemple, enregistré SANS valeurs en cache (openpyxl), a été recalculé par LibreOffice (headless,
export CSV) : **230 formules, 0 écart** avec les valeurs du moteur.

Tests existants lancés SANS modification (aucune assertion touchée) :
| Fichier | Résultat |
|---|---|
| rendu/export/banqueIntegration2.test.ts | 12/12 |
| rendu/export/banqueIntegration1.test.ts | 5/5 |
| rendu/export/banqueTresorerie1.test.ts | 8/8 |
| rendu/export/banquePieces1.test.ts | 12/12 |
| rendu/export/dossierBanque.test.ts | 8/8 |
| rendu/export/integration11Couverture.test.ts | 6/6 |
| rendu/export/missionCarte3.test.ts | 4/4 |
| rendu/rendu.test.ts | 19/19 |
| rendu/export/banqueForme1.test.ts (en plus) | 8/8 |

`tsc --noEmit` (tsconfig.app.json + noUnusedLocals/noUnusedParameters) sur bilanTresorerieExcel.ts, exporterBilanTresorerie.ts,
dossierBanqueFinancement.ts, DocumentsProjet.tsx, et (types node) sur banqueTableur1.test.ts : **0 erreur dans ces fichiers**
(4 erreurs seulement dans rapportModele.ts / medias.ts, fichiers absents du clone partiel : src/lib, utils).

Durée : banqueTableur1 ≈ 70 à 125 s sur la VM, dont ≈ 60 s pour charger exceljs depuis le node_modules monté ; quelques
secondes sous Windows.

Exemple déposé : `C:\Users\maigr\Dev\_mimmoza-agents\banque-nuit\exemple-bilan-tresorerie.xlsx` (projet « Résidence des
Tilleuls (FICTIF) », date prévue de démarrage des travaux déclarée 09/2027 ; mois 1 = septembre 2026 par remontée des phases).

## 8. Limites
- Aucun essai dans un vrai navigateur ni dans Excel (LibreOffice seulement) ; ESLint non lancé.
- Décaissements par nature RECONSTRUITS (règles du moteur copiées) puis contrôlés : si le moteur change ses règles de
  placement, le contrôle échoue proprement (total seul). Correctif durable : § 10, moteur.
- Trimestres du classeur = somme des mois arrondis ; ceux du dossier PDF sont arrondis par trimestre : un trimestre peut
  différer de quelques euros (totaux identiques) — écrit dans l'onglet.
- « Cumul des flux nets » arrondi à l'euro par mois : le besoin maximal du tableur peut différer de quelques euros du moteur
  (montré à côté).
- Fonds propres : le classeur ne montre pas le MONTANT de l'apport déclaré (le dossier ne le montre qu'en annexe A) ; il le dit.
- Préventes exigées, TVA et son préfinancement, IS : non modélisés (écrit dans « Hypothèses et sources »).
- `jalonsModelises` est toujours faux aujourd'hui (le moteur ne transmet pas son mode d'appels de fonds).

## 9. Décisions pour Albé
1. Maquette UI-2 : deux libellés (« Bilan détaillé XLSX », « Plan de trésorerie XLSX ») ; j'ai fait UN classeur et UN bouton
   « Bilan et trésorerie (Excel) » (lecture la plus simple). Garder un bouton, ou deux boutons ouvrant le même classeur ?
2. VEFA : fixer (ou non) l'avancement des travaux correspondant à l'achèvement des fondations et à la mise hors d'eau pour
   passer le moteur en mode `jalons` (§ 5) ; tant que ce n'est pas décidé, la vigilance reste.
3. Relire l'article R261-14 sur Légifrance (non joignable cette nuit) avant de citer le texte dans un document client.

## 10. À raccorder (fichiers d'autres lots — non modifiés)
- **Moteur (supabase/**, interdit)** — exposer les décaissements par nature pour supprimer la reconstruction :
  AVANT (types.ts, `MoisTresorerie`) `readonly decaissementsOperation: number;`
  APRÈS `readonly decaissementsOperation: number;` + `readonly decaissementsParSection?: Readonly<Record<string, number>>;`
  et dans moteur.ts (boucle `mois.push`) : `decaissementsParSection: Object.fromEntries(Object.entries(decSection).map(([k, a]) => [k, arrondi2(a[t])]))`
  (clés de poste à regrouper par section). Puis `decaissementsParNature` lira ce champ s'il est présent.
- **programme.ts (supabase/**)** : appels de fonds par jalons (§ 5).
- **BANQUE-PJ-1 (`exporterDossierProjet.ts`)**, si le classeur doit partir avec les pièces jointes :
  ```ts
  const { construireClasseurBilanTresorerie, nomFichierBilanTresorerie } = await import('./bilanTresorerieExcel');
  const { classeur } = construireClasseurBilanTresorerie(donnees, edite, { pieces, dateDemarrage: pieces.dateDemarrage ?? null });
  const octets = new Uint8Array(await classeur.xlsx.writeBuffer() as ArrayBuffer); // nom : nomFichierBilanTresorerie(donnees, edite)
  ```
- **BANQUE-FICHE-1 (`dossierBanque.ts`)** : rien à faire ; la vigilance VEFA arrive par `planFinancement(...).vigilance`
  (vérifié : présente dans le dossier, tests existants inchangés et verts).

## 11. Commandes PowerShell pour Albé
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -3 banque-tableur-1
git worktree add ..\_wt-banque-tableur-1 banque-tableur-1
cd ..\_wt-banque-tableur-1
cmd /c mklink /J node_modules ..\mimmoza-front-v2\node_modules
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/banqueTableur1.test.ts
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/banqueIntegration2.test.ts
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/banqueIntegration1.test.ts
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/banqueTresorerie1.test.ts
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/banquePieces1.test.ts
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/dossierBanque.test.ts
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/integration11Couverture.test.ts
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/missionCarte3.test.ts
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/rendu.test.ts
npx tsc -p tsconfig.app.json --noEmit
$env:BANQUE_TABLEUR_EXEMPLE = "$PWD\exemple-bilan-tresorerie.xlsx"; node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/banqueTableur1.test.ts; Remove-Item Env:BANQUE_TABLEUR_EXEMPLE
```
(La dernière ligne régénère l'exemple de classeur dans le dossier courant.)

## 12. Récapitulatif pour Codex
```
MISSION BANQUE-TABLEUR-1 — dépôt mimmoza-front-v2, branche banque-tableur-1 (base banque-integration-2, 7e0e9727). Front
React/Vite, tests node --test avec scripts/crochets-tests.mjs.
BUT : la banque retravaille les chiffres dans un tableur. Ajout d'un classeur Excel « Dossier banque — bilan et trésorerie »
généré dans le navigateur avec exceljs (même bibliothèque que l'export Excel du rapport), bouton « Bilan et trésorerie
(Excel) » à côté de « Dossier banque PDF · Word » dans src/spaces/copilot/components/DocumentsProjet.tsx (import dynamique).
FICHIERS : rendu/export/bilanTresorerieExcel.ts (construction pure : construireClasseurBilanTresorerie(donnees, editeLe,
{ pieces, dateDemarrage }) → { classeur, plan, tresorerie } ; nomFichierBilanTresorerie) ; rendu/export/exporterBilanTresorerie.ts
(téléchargement) ; rendu/export/dossierBanqueFinancement.ts (tresorerieMensuelle, decaissementsParNature,
controleAppelsFondsVefa, PLAFONDS_VEFA_R261_14, VIGILANCE_VEFA_JALONS ; vigilance VEFA ajoutée dans planFinancement) ;
rendu/export/banqueTableur1.test.ts (5 tests).
ONGLETS : Synthèse (chiffres clés liés par formules, indicateurs avec « seuil de vigilance Mimmoza » = SEUILS_COMITE, points de
vigilance du dossier) ; Bilan (postes par nature avec formule et source, totaux SUM, résultat, marge) ; Trésorerie mensuelle (une
ligne par mois : encaissements, décaissements par nature, total, frais hors intérêts, intérêts, flux net, cumul, apports, tirages,
remboursements, restitution, encours, trésorerie fin de mois ; Total SUM ; besoin maximal = -MIN(0,MIN(cumul)) ; dates réelles si
date prévue de démarrage des travaux connue, sinon « mois N ») ; Trimestres (SUM des mois) ; Hypothèses et sources.
RÈGLES : montants = nombres au format '#,##0" €"' ; totaux = formules avec valeur en cache = totaux du moteur (rejeu
tresorerieDuBilan, contrôle à l'euro ; arrondis par arrondirVersCible) ; trésorerie indisponible → « Trésorerie mensuelle : non
renseignée — bilan incomplet ou écart de contrôle (motif) », aucun chiffre ; jamais « conforme », « purgé », « norme bancaire ».
DÉCAISSEMENTS PAR NATURE : reconstruits avec les règles de placement de moteur.ts puis contrôlés mois par mois (5 centimes) ;
échec → total seul. Correctif durable proposé : exposer decaissementsParSection dans MoisTresorerie (moteur, non modifié).
VEFA : art. R261-14 CCH (35 % fondations, 70 % hors d'eau, 95 % achèvement, solde à la mise à disposition). Le moteur appelle
min(95 %, avancement en temps) ; pas de jalons fondations / hors d'eau → vigilance « échéancier des appels de fonds VEFA non
modélisé par jalons — à vérifier » ; 95 % vérifié par le code. Correctif proposé : programme.ts passe appelsFonds
{ mode: 'jalons', jalons: [{avancement: A_fond, cumulPct: 35}, {avancement: A_he, cumulPct: 70}, {avancement: 1, cumulPct: 95}] }
quand Albé aura fixé A_fond et A_he.
TESTS : banqueTableur1 5/5 ; banqueIntegration2 12/12, banqueIntegration1 5/5, banqueTresorerie1 8/8, banquePieces1 12/12,
dossierBanque 8/8, integration11Couverture 6/6, missionCarte3 4/4, rendu 19/19, banqueForme1 8/8 (aucune assertion modifiée) ;
tsc 0 erreur sur les fichiers touchés ; exemple recalculé par LibreOffice : 230 formules, 0 écart.
COMMANDE : node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/banqueTableur1.test.ts
DÉCISIONS EN ATTENTE : un ou deux boutons (maquette UI-2) ; avancements fondations / hors d'eau ; relecture Légifrance de R261-14.
```
