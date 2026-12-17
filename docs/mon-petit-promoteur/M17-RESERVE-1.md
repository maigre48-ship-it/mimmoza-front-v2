# M17-RESERVE-1 — dossier banque « sous réserve » quand M06 n'est pas livré, et M13b trésorerie préparé (17-18/12/2026, nuit)

Branche `m17-reserve-1`, partie de **`mission-fond-2`** (99f847dd = mep-54 + MISSION-FOND-2). Agent seul autorisé à modifier
`supabase/functions/copilot-chat` pendant ce lot. Rien poussé, rien déployé, **aucune migration** (la fonction SQL utilisée est
déjà en production depuis la MEP 50), aucun paquet, aucune dépense, aucun golden régénéré, aucun test existant modifié.
Base de production lue **par SELECT seulement** : définitions de `mission_module_demarrer`, `mission_module_demarrer_sans_amont`,
`mission_module_terminer` (pour vérifier la cascade et le remboursement d'un module démarré puis annulé).

Suites de : AUDIT-MODULES-3 lot 3 (« M17 sans M06 et M13b »), MISSION-SUITE-1 D-MS1-4, BANQUE-REPRISE-1.

| Lot | Interrupteur (ÉTEINT ; seule la valeur exacte `actif` allume ; secret individuel ou liste `COPILOT_INTERRUPTEURS`) | Éteint |
|---|---|---|
| 1. M17 sous réserve | **`COPILOT_MISSION_M17_SOUS_RESERVE`** | rapport et opérations du port identiques (testé, y compris mode fond) |
| 2. M13b trésorerie (préparé) | **`COPILOT_MISSION_M13B_TRESORERIE`** | aucun exécutant, aucun préalable, M13 sans clé ajoutée (testé) |

## 1. État des lieux

- M13 sans M06 (MISSION-SUITE-1) : quand M06 tombe et qu'un programme souhaité est saisi, M13 est démarré par
  `mission_module_demarrer_sans_amont` AVANT l'enregistrement de la panne de M06, et livré « votre programme, non vérifié ».
- `mission_module_terminer` (lu en base) : la cascade est une CTE récursive qui TRAVERSE tous les dépendants (même en cours)
  et retire ceux qui sont `devis` / `en_attente`. M17 (dépend de M13) était donc retiré à la panne de M06, même si M13 survivait.
- L'exécutant M17 exigeait le programme de M06 (`programmeDeLaMission`) : panne « programme (M06) absent ».
- M13b « Trésorerie et TRI » : « bientôt » dans la grille ; aucun exécutant. Le moteur sait déjà tout calculer
  (`bilanProgramme(…, { tresorerieMensuelle: true })`, `tresorerieCompacte`, `controleAppelsFondsVefa`, `postesAChiffrer`,
  `lireEntreesBanque`).

## 2. Lot 1 — M17 sous réserve

### Ce que fait le lot (interrupteur allumé, avec `COPILOT_MISSION_M13_SANS_M06` allumé)

1. M06 tombe, M13 est démarré sans M06 (inchangé). **Juste après, toujours avant l'enregistrement de la panne de M06**, M17 est
   démarré par la MÊME fonction SQL (`mission_module_demarrer_sans_amont(M17, amont = M13)` : M13 non livré, M03 / M04 / M05
   livrés). M17, en cours, échappe à la cascade.
2. M17 attend M13 : M13 livré → M17 s'exécute (sans nouveau `demarrer`) ; M13 en attente d'une réponse → M17 attend aussi
   (saisie de reprise `sous_reserve`) ; M13 en panne → M17 **arrêté et remboursé** (`annule`, rien montré) ; jamais de dossier sans bilan.
3. Le dossier dit partout que le programme n'est pas vérifié :
   - chat : titre « Dossier de financement — prêt, SOUS RÉSERVE (programme non vérifié) », encadré
     « Réserve — Programme déclaré par le porteur, non vérifié par une étude de faisabilité (M06 non livré : <raison>). … »,
     ligne « Programme (sous réserve) … NON VÉRIFIÉ … », bilan « sur le programme déclaré, non vérifié » ;
   - données transmises au site : `projet_mission.programme_non_verifie { sans_m06, raison_m06, reserve }` ;
   - site (PDF, Word, .zip, classeur) : 1re ligne du bandeau « RÉSERVE — … », **en-tête et pied de chaque page**
     (« Dossier de financement · Programme déclaré, non vérifié par une étude de faisabilité »), ligne « Réserve » en
     couverture, encadré en tête de la section 6, **1er point de vigilance** (section 11) repris EN PREMIER par la fiche du
     comité (priorité la plus haute), ligne en tête de l'onglet de synthèse du classeur.
4. Programme du dossier = programme DÉCLARÉ du bilan M13 (programme souhaité), recalculé par le même moteur, identique à l'octet.
5. Mode fond : la réserve est rangée dans le point de reprise (`sous_reserve`) et relue à la tranche suivante (testé de bout en
   bout avec la route planifiée).
6. Garde : port sans `demarrerSansAmont`, ou appel refusé → journal « démarrage sous réserve impossible », M17 retiré comme avant.

### AVANT / APRÈS (extraits)

`_shared/mission-carte/execution.ts` — après le démarrage de M13 sans M06

AVANT
```ts
    journal.push(`${dep.code} : démarré sans ${code} (programme souhaité par l’utilisateur)`);
```
APRÈS
```ts
    journal.push(`${dep.code} : démarré sans ${code} (programme souhaité par l’utilisateur)`);
    // M17-RESERVE-1 : dépendants de M13 démarrés à leur tour AVANT l'enregistrement de la panne (sinon retirés par la cascade).
    await demarrerSousReserve(dep.code, code, raison);
```
Même fichier — boucle des modules

AVANT
```ts
    if (livres.has(code)) continue; // reprise : déjà livré
    …
    if (!sa) await p.port.demarrer(code);
```
APRÈS
```ts
    if (livres.has(code)) continue; // reprise : déjà livré
    // M17-RESERVE-1 : module démarré sous réserve — il attend son amont (M13) ; non livré, il est arrêté et remboursé.
    const rs = reserve.get(code);
    if (rs && !livres.has(rs.amont)) {
      if (attente.has(rs.amont)) { attente.add(code); journal.push(`${code} : en attente (dépend de ${rs.amont})`); continue; }
      if (suite.has(rs.amont)) { suite.add(code); journal.push(`${code} : à suivre (dépend de ${rs.amont})`); continue; }
      const e = await p.port.terminer(code, 'annule', [], `Dépend de ${rs.amont}, arrêté : non livré`);
      …
      continue;
    }
    if (rs) journal.push(`${code} : poursuivi sous réserve (programme non vérifié, ${rs.origine} non livré)`);
    …
    if (!sa && !rs) await p.port.demarrer(code);
```
(+ paramètre `sousReserve?` (défaut : interrupteurs ; `sansAmont: null` ⇒ jamais), relecture de `CLE_SOUS_RESERVE` à la reprise,
ajout à `saisiesReprise` seulement si un module sous réserve attend, rappel facultatif `fond.sousReserve`.)

`_shared/mission-file/tranche.ts` — rappel du mode fond : `sousReserve` range `{ modules, amont, origine, raison }` dans
`point.saisies.sous_reserve` (jamais appelé éteint) ; paramètre de test `sousReserve?`.

`_shared/mission-carte/sans-amont.ts` — ajouts : `INTERRUPTEUR_M17_SOUS_RESERVE`, `INTERRUPTEUR_M13B_TRESORERIE`,
`CLE_SOUS_RESERVE`, `m17SousReserveActif`, `m13bTresorerieActif`, `modulesSousReserve`, `sousReserveDesSaisies`.

`copilot-chat/agent/mission-carte-documents.ts` — M17

AVANT
```ts
function m17(): Executeur {
  …
    const programme = programmeDeLaMission(c);
…
export function executeursDocuments(): Executeurs {
  return { M17: m17(), M18: m18() };
```
APRÈS
```ts
function m17(sousReserve = false): Executeur {
  …
    // M17-RESERVE-1 (COPILOT_MISSION_M17_SOUS_RESERVE ; éteint : null, dossier d'avant) : programme déclaré, non vérifié.
    const pnv = sousReserve ? programmeDeclareSansM06(c) : null;
    const reserve = pnv ? texteReserveProgramme(pnv.raison) : null;
    const programme = pnv ? pnv.programme : programmeDeLaMission(c);
…
export function executeursDocuments(m17SousReserve = false): Executeurs {
  return { M17: m17(m17SousReserve), M18: m18() };
```
(+ ligne « Programme (sous réserve) », bilan « sur le programme déclaré, non vérifié », titre et encadré de réserve, résumé
« prêt SOUS RÉSERVE », `projet.programme_non_verifie` ; `programmeDeclareSansM06` n'existe que si M06 n'est PAS livré et que M13
porte la marque `programme_non_verifie` de MISSION-SUITE-1.)

Site (`src/spaces/copilot/rendu/export/`) — tout est conditionné à `d.programmeNonVerifie`, présent SEULEMENT si le serveur
l'envoie (interrupteur allumé) :

`dossierBanque.ts` AVANT
```ts
  const bandeau = [
    `Statut du dossier : …`,
…
    typographieRecette: true,
  };
```
APRÈS
```ts
  const bandeau = [
    ...(pnv ? [`RÉSERVE — ${pnv.reserve}. ${TEXTE_RESERVE_SUITE}`] : []),
    `Statut du dossier : …`,
…
    typographieRecette: true,
    // M17-RESERVE-1 : réserve en tête et en pied de CHAQUE page (PDF et Word) ; absente : rendu d'avant.
    ...(pnv ? { entetePied: ENTETE_RESERVE } : {}),
  };
```
(+ encadré section 6, `vigilance.unshift(vigilanceProgrammeNonVerifie(raison))`.) `donneesProjet.ts` : lecture de
`programme_non_verifie` (champ `programmeNonVerifie` ajouté seulement s'il est présent). `ficheComite.ts` : 1re priorité
`/^Programme déclaré par le porteur, non vérifié/`. `couverture.ts` : ligne « Réserve ». `bilanTresorerieExcel.ts` : ligne
« RÉSERVE — … » en tête de la synthèse.

## 3. Lot 2 — M13b trésorerie (préparé, grille inchangée)

Nouveau `copilot-chat/agent/mission-m13b.ts` :
- **M13** (interrupteur allumé seulement) garde `entrees_tresorerie` = les entrées EXACTES du bilan transmis (`entreesMx`) et le
  foncier retenu (charge foncière admissible ou prix saisi).
- **Préalable de M13b** : entrées banque SAISIES lues par `lireEntreesBanque` (GFA, commission, plafond du crédit, frais
  bancaires et de structure, appels de fonds `avancement`/`jalons`) + `fonds_propres_eur` ; valeurs illisibles ignorées et dites ;
  GFA en % ET en € : aucune prise.
- **Exécutant M13b** : rejoue le bilan (même moteur) et exige le CA, le coût et le résultat de M13 **à l'euro** (sinon panne) ;
  puis plan mensuel : encaissements (appels de fonds VEFA), décaissements, frais financiers, apport FP, tirage / remboursement /
  encours du crédit, trésorerie fin de mois, ventes et travaux cumulés ; indicateurs : durée, **besoin maximal**, encours
  maximal, fonds propres, intérêts, **TRI opération / TRI fonds propres** ; contrôle R261-14 ; postes à chiffrer. Réserve
  « programme non vérifié » quand M13 a été calculé sans M06 (et M13b démarré sous réserve comme M17).
- Pré-vol : si une grille ouvre M13b alors que l'interrupteur est éteint → « impossible ici » (jamais vendu pour rien).
  Aujourd'hui (« bientôt ») : rien d'ajouté (testé).

AVANT (`mission-carte-reels.ts`, `executeursReels`)
```ts
  const tous0: Executeurs = { ...executeursDocuments(), ...executeursLivrablesMoteur(o.lire, o.plansMaquette), ...ext, ...base };
```
APRÈS
```ts
  const tous00: Executeurs = { ...executeursDocuments(o.m17SousReserve ?? m17SousReserveActif(o.lire)), ...executeursLivrablesMoteur(o.lire, o.plansMaquette), ...ext, ...base };
  // M17-RESERVE-1 (COPILOT_MISSION_M13B_TRESORERIE ; éteint : même objet) : M13b, jamais appelé tant que la grille le dit « bientôt ».
  const tous0: Executeurs = (o.m13bTresorerie ?? m13bTresorerieActif(o.lire)) && !tous00.M13b ? { ...tous00, M13b: executeurM13b() } : tous00;
```
(+ `m13(…, tresorerie)`, `prealablesReels` → `prealablesReels0` enveloppé (M13b ajouté seulement allumé), options
`m17SousReserve` / `m13bTresorerie`.)

### Ce qu'Albé devra publier pour ouvrir M13b (non fait ici)

1. Allumer `COPILOT_MISSION_M13B_TRESORERIE` (secret ou liste) — sans effet visible tant que la grille dit « bientôt ».
2. Publier une NOUVELLE grille (procédure MC-0 / Administration › Tarifs, jamais modifier une grille publiée) où **M13b** passe
   « bientôt » → « disponible » (exécutant `edge`, dépendance obligatoire M13, prix : 29 € HT aujourd'hui au catalogue, à
   décider ; recommandation : prix d'un module « calcul » sans appel au modèle, ou inclus si le classeur du site reste gratuit).
   Optionnel : M17 garde M13b en « conseillé » (inchangé).
3. Ensuite seulement, une mission qui coche M13b le livre ; dans une mission « M13 sans M06 », M13b est démarré sous réserve
   comme M17 et dit la même réserve.

## 4. Tests

Nouveaux : `supabase/functions/copilot-chat/agent/m17-reserve-1.test.ts` (**14 tests**) et
`src/spaces/copilot/rendu/export/m17Reserve1.test.ts` (**4 tests**).

| Test | Ce qu'il prouve |
|---|---|
| interrupteurs | éteints par défaut, « actif » seul, secret ou liste |
| **ÉTEINT** e089d883 (Ascain, M06 en panne, M13 sans M06) | M17 retiré par la cascade comme en production ; rapport ET opérations identiques avec `sousReserve: null` ; exécutant d'avant si la réserve survit à une coupure d'interrupteur → remboursé |
| **ALLUMÉ** e089d883 | M06 remboursé, M13 livré, **M17 livré sous réserve** ; ordre `demarrer:M13 < demarrer:M17 < rembourser:M06` ; jamais redémarré ; textes ; `projet_mission.programme_non_verifie` ; 12 logements / 744 m² |
| arrêt des dépendants (production) + M13 en panne après coup | M17 arrêté et remboursé, rien montré (avec et sans l'arrêt) |
| M13 sans M06 éteint | rien ne change |
| M13 en attente du prix | M17 attend, saisie de reprise `sous_reserve`, reprise → M13 et M17 livrés |
| rappel fond (moteur) | `fond.sousReserve` appelé allumé, jamais éteint |
| **mode fond RÉEL** (lancerMissionDeFond + route planifiée, base fictive) | tranche 1 : M13 et M17 en cours, réserve dans le point ; tranche 2 : M13 puis M17 livrés sous réserve ; éteint : point sans `sous_reserve` |
| M06 livré | M17 identique allumé / éteint |
| pré-vol M13b « bientôt » | jamais listé, allumé ou éteint |
| **M13b, programme Ascain type** (12 logements, M13 sans M06) | plan mensuel, besoin maximal, TRI FP, R261-14, postes à chiffrer, réserve ; saisies banque (GFA 1 %, apport 300 000 €) prises, valeur illisible dite |
| M13b garde-fous | bilan différent de M13 → panne ; sans entrées → panne ; aller-retour JSON identique |
| site (4) | lecture du champ ; bandeau, en-tête/pied, couverture, section 6, 1er point de vigilance, fiche ; **sans le champ : dossier, couverture, classeur d'avant** ; classeur avec réserve |

| Contrôle | mission-fond-2 (référence) | m17-reserve-1 |
|---|---|---|
| `npm test` | 2 676 / 2 660 / 0 | **2 680 / 2 664 / 0** (16 ignorés ; +4 nouveaux) |
| `npx tsc -b` | 0 | **0** |
| tsc `copilot-chat/index.ts` (`__outils__/tsc/tsconfig.index.json`) | 0 | **0** |
| tests des fonctions (468 fichiers, un processus par fichier) | 16 rouges connus | **3 280 verts / 16 fichiers rouges, les 16 connus** (extractionPdf, agent-action-envoyer, conception-c9, contrat-sql, extension-sql, studio-sql, studio, vis04/10/14/18b/19-sql, interior-architect ×4) ; 0 échec sur les 136 fichiers liés (mission-carte, mission-file, bilan, goldens) |
| `npx vite build` | — | **non lancé** (consigne : machine saturée ; `tsc -b` OK) |
| `node scripts/preparer-deploiement.mjs copilot-chat` | 3 898 035 o | **copie 329 fichiers, 3 912 787 octets** (+14 752 ; marge 87 213) ; `--verifier` : 0 écart |

## 5. Ce que verra Albé

- **Interrupteurs éteints (défaut)** : rien.
- **`COPILOT_MISSION_M17_SOUS_RESERVE` allumé (avec `COPILOT_MISSION_M13_SANS_M06` et `COPILOT_CARTE_PROGRAMME`, déjà en production)** :
  mission « 12 logements » avec Dossier banque sur une parcelle où M06 échoue → Programme et faisabilité **remboursé**, Bilan
  **livré** (« non vérifié »), Dossier banque **livré** :
  > ### Dossier de financement — prêt, SOUS RÉSERVE (programme non vérifié)
  > **Réserve — Programme déclaré par le porteur, non vérifié par une étude de faisabilité (M06 non livré : enveloppe constructible non calculée …).**

  Le bouton « Dossier banque » produit un PDF / Word dont chaque page porte en tête et en pied « Dossier de financement ·
  Programme déclaré, non vérifié par une étude de faisabilité », couverture avec la ligne « Réserve », fiche du comité dont le
  1er point de vigilance est cette réserve. Prix de M17 : celui de la grille active (0 € en 2026-12-b).
- **`COPILOT_MISSION_M13B_TRESORERIE` allumé** : rien de visible tant que M13b est « bientôt ».

## 6. Décisions pour Albé

- **D-M17R-1** — Allumer `COPILOT_MISSION_M17_SOUS_RESERVE` (revient sur D-MS1-4 « M17 retiré ») : recommandé, la réserve est dite
  partout, jamais présentée comme vérifiée. Sinon : comportement actuel.
- **D-M17R-2** — Facturation de M17 sous réserve : débité comme un M17 normal (prix de la grille). Alternative : 0 € (non fait).
- **D-M17R-3** — Ouvrir M13b : publier une grille où M13b est « disponible » (§ 3) et fixer son prix ; allumer l'interrupteur avant.
- **D-M17R-4** — Site : la réserve s'affiche dès que le serveur l'envoie (pas de constante du site) — choisi pour qu'un dossier non
  vérifié ne puisse jamais sortir sans sa réserve si le serveur est allumé avant le site. Déployer le site AVANT d'allumer.

## 7. Bascule (PowerShell, Albé)

Fonction à redéployer : **copilot-chat** seulement (`verify_jwt = false`, déploiement habituel `--no-verify-jwt`). Aucune migration.
Ordre : site Vercel (main) → copilot-chat → interrupteurs (plus tard, sur décision).

```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
$ProjectRef = 'fwvrqngbafqdaekbdfnm'
git fetch "$HOME\Downloads\m17-reserve-1.bundle" m17-reserve-1:m17-reserve-1
# m17-reserve-1 part de mission-fond-2 (lui-même sur mep-54) : fusionner mep-54 et mission-fond-2 d'abord.
git checkout main; git merge --ff-only m17-reserve-1
npx tsc -b; npx vite build
node scripts/preparer-deploiement.mjs copilot-chat
if ($LASTEXITCODE -eq 0) { node scripts/preparer-deploiement.mjs copilot-chat --verifier }
if ($LASTEXITCODE -eq 0) { npx supabase functions deploy copilot-chat --project-ref $ProjectRef --no-verify-jwt --yes }
git push origin main
# Après décision D-M17R-1 (site déjà déployé par Vercel) — partir de la VRAIE liste en production
$Actuels = '<valeur actuelle de COPILOT_INTERRUPTEURS, recopiée du tableau de bord Supabase>'
npx supabase secrets set "COPILOT_INTERRUPTEURS=$Actuels,COPILOT_MISSION_M17_SOUS_RESERVE" --project-ref $ProjectRef
```
Si `main` a avancé : `git merge m17-reserve-1` au lieu de `--ff-only`. Retour : remettre `COPILOT_INTERRUPTEURS=$Actuels`
(immédiat, aucune migration à défaire).
