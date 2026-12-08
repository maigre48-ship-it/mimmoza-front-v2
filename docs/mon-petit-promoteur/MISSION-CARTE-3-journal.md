# MISSION-CARTE-3 « Préparer l'ouverture du dossier banque (M17) et de la brochure (M18) » — journal

Date : 07/12/2026. Branche `mission-carte-3` (base `mpp-integration-13` ebef6aaf), clone VM `$HOME/work/front-mc3`.
**Rien n'est ouvert** : la grille active reste `2026-12-a` (empreinte `0a393c07`), M17 et M18 restent « Bientôt ».
Rien poussé, rien déployé, aucune migration appliquée, aucun secret, aucun appel réel, aucune dépense.

Lectures : `MISSION-CARTE-2-journal.md`, `MC-0-jetons-journal.md`, `DOSSIER-BANQUE-1`, `BROCHURE-2`, `COUVERTURE-1`,
`IMAGES-4`, `INTEGRATION-7/11/13-journal.md`, code de `_shared/billing/`, `_shared/mission-carte/`,
`copilot-chat/agent/mission-carte*.ts`, `src/spaces/copilot/rendu/export/`, migration MC-0 (RPC de devis et de règlement).
NON lu : `MISSION-CARTE-1-journal.md` (absent du dépôt : aucun fichier ni commit de ce nom ; le lot équivalent est
CONFIG-1, cité par MISSION-CARTE-2) et les documents du Projet claude.ai (aucun outil Projects dans cet agent).

## 1. Constats avant le lot

| Point | Constat |
|---|---|
| Grille | M17 « bientôt » exige **M13b Trésorerie (bientôt)** ; M18 « bientôt » exige **M14 Perspective (vente fermée, IMAGES-4)** : même passés « disponible », ils seraient restés non cochables. |
| Documents | Le dossier banque (12 rubriques + couverture) et la brochure existent dans le site et sont **gratuits** : boutons « Dossier banque » / « Brochure » sous la réponse (aucun jeton, INTEGRATION-7). |
| Mission → document | Une mission émet M03 (urbanisme), M05 (marché), M13 (synthèse) en blocs ; mais **ni la parcelle ni le programme** n'étaient lisibles par le site (outils appelés dans la mission, pas dans la conversation) : un dossier issu d'une mission sortait « Parcelle : non renseignée », « Programme : non renseigné ». |
| Fermeture | Double verrou déjà en place : le devis écarte un module « bientôt » ; la base refuse tout devis qui en contient (`MODULE_INDISPONIBLE`). |
| **Faille trouvée** | Une validation contenant un module FERMÉ à 0 jeton (ou absent du devis recalculé) était acceptée si le total coïncidait : le module était ignoré en silence et le reste lancé. Corrigé (§ 3.3). |

## 2. Tableau des modules

Coût mesuré sur la VM (Node 22, moteurs réels sur jeux FICTIFS, sans réseau) — `mission-carte-documents.test.ts`, `missionCarte3.test.ts` :

| Module | État (grille active 2026-12-a) | État proposé (2026-12-b) | « Exige : … » proposé | Conseillé | Coût mesuré | Prix 2026-12-a | Prix PROPOSÉ |
|---|---|---|---|---|---|---|---|
| M17 Dossier banque | bientôt | disponible | M13 Bilan, M05 Marché, M03 Urbanisme, M04 Risques (fermeture : M01, M06) | M13b | **0 jeton de modèle, 0 appel d'outil**, 0,13 ms d'assemblage serveur ; PDF 107 ms + Word 182 ms dans le navigateur (mesuré sous Node) | 99 € (990 j.) | **inclus (0 €)** |
| M18 Brochure | bientôt | disponible | M06 Programme (fermeture : M01, M03) | M05, M14, M08 | **0 jeton de modèle, 0 appel d'outil**, 0,04 ms serveur ; PDF 7 ms | 149 € (1 490 j.) | **inclus (0 €)** |
| M14 Perspective | bientôt | **bientôt (inchangé)** | — | — | — | 149 €/vue | inchangé (verrou IMAGES-4) |
| Autres « bientôt » (M02, M07–M12b, M13b, M15, M16, M19), packs Dossier banque et Commercialisation | bientôt | inchangés | — | — | — | — | — |

Mission complète « dossier banque » (7 modules, moteurs réels, sans réseau) : 82 ms. Le temps réel en production est
celui des outils amont (cadastre, urbanisme, Géorisques, DVF) ; M17 / M18 n'ajoutent rien de mesurable.

**Justification du prix proposé (inclus)** : le coût marginal mesuré est nul (aucun modèle, aucun outil : assemblage
des résultats déjà livrés ET déjà payés par la mission) ; surtout, le MÊME document est téléchargeable gratuitement par
les boutons du site. Le faire payer serait faire payer deux fois. Effet commercial : « Dossier banque » = pack
Faisabilité + dossier (1 190 jetons = 119 € HT) ; « Brochure » = M01 + M03 + M06 + brochure (770 jetons = 77 € HT).

Variantes à décider (même code, seul `PRIX_PROPOSES` change, puis `mc3_generer.ts`) :
- **B** 49 € / 29 € (490 / 290 jetons) : M17 rapporte 490 jetons au-dessus du pack ; testée (devis, remboursement en
  cascade 490 jetons). Incohérente tant que les boutons gratuits restent.
- **C** prix de 2026-12-a (99 € / 149 €) : seulement si les boutons gratuits sont retirés ou réservés aux documents issus
  d'une mission (décision produit).
- Avec « inclus », les packs Dossier banque et Commercialisation (encore « bientôt ») ne pourront jamais s'appliquer tels
  quels (un pack exige des lignes au tarif plein) : à revoir le jour où on les ouvre.

## 3. Ce qui change dans le code (AVANT → APRÈS)

Nouveaux fichiers : `_shared/billing/grille-2026-12-b.ts` (grille candidate, NON active, importée seulement par les
tests et le générateur), `copilot-chat/agent/mission-carte-documents.ts` (exécutants M17 / M18), tests, SQL (§ 4).

### 3.1 `_shared/billing/catalogue.ts` — grille paramétrable (résultat par défaut inchangé, empreinte `0a393c07`)
AVANT
```ts
export function lignesCatalogue(): LigneCatalogue[] {
…
  for (const m of MODULES_MISSION) {
…
  for (const p of PACKS_MISSION) {
…
export function empreinteCatalogue(): string {
  return fnv1a(jsonCanonique({ version: VERSION_GRILLE, jeton_valeur_eur: JETON_VALEUR_EUR, lignes: lignesCatalogue() }));
}
```
APRÈS
```ts
export interface GrilleMission { readonly version: string; readonly modules: readonly ModuleMission[]; readonly packs: readonly PackMission[] }
export function grilleActive(): GrilleMission { return { version: VERSION_GRILLE, modules: MODULES_MISSION, packs: PACKS_MISSION }; }
export function lignesCatalogue(grille: GrilleMission = grilleActive()): LigneCatalogue[] {
…
  for (const m of grille.modules) {
…
  for (const p of grille.packs) {
…
export function empreinteCatalogue(grille: GrilleMission = grilleActive()): string {
  return fnv1a(jsonCanonique({ version: grille.version, jeton_valeur_eur: JETON_VALEUR_EUR, lignes: lignesCatalogue(grille) }));
}
```
Même principe : `sommeModulesPackHT(p, modules = MODULES_MISSION)` ; `catalogue-sql.ts` : `catalogueEnSql(grille = grilleActive())`.

### 3.2 `_shared/billing/mission.ts` — devis d'une grille candidate
AVANT
```ts
    version_grille: VERSION_GRILLE,
    empreinte_catalogue: empreinteCatalogue(),
```
APRÈS
```ts
    version_grille: catalogue.version ?? VERSION_GRILLE,
    empreinte_catalogue: catalogue.version ? empreinteCatalogue({ version: catalogue.version, modules: catalogue.modules, packs: catalogue.packs }) : empreinteCatalogue(),
```
(`CatalogueMission` reçoit `version?` facultatif ; sans lui, comportement d'avant.)

### 3.3 `_shared/mission-carte/configurateur.ts` — validation : un module absent du devis refuse tout
AVANT
```ts
  if (devis.erreurs.length) return { ok: false, raison: `Devis invalide : ${devis.erreurs.join(' ')}` };
  if (!devis.lignes.length) return { ok: false, raison: 'Aucun module disponible dans la sélection.' };
```
APRÈS
```ts
  if (devis.erreurs.length) return { ok: false, raison: `Devis invalide : ${devis.erreurs.join(' ')}` };
  const absents = v.selection.filter((c) => !devis.lignes.some((l) => l.code === c));
  if (absents.length) {
    return { ok: false, raison: `Module non disponible : ${absents.map((c) => moduleMission(c)?.libelle ?? c).join(', ')}. Rien n’est lancé, un nouveau devis est proposé.` };
  }
  if (!devis.lignes.length) return { ok: false, raison: 'Aucun module disponible dans la sélection.' };
```
Sans effet sur le parcours normal (la sélection du configurateur ne contient que des modules cochables) ; toutes les
suites existantes restent vertes.

### 3.4 `copilot-chat/agent/mission-carte-reels.ts` — branchement et pré-vol
AVANT `  return { ...ext, ...base };` APRÈS
```ts
  // MISSION-CARTE-3 : documents M17 / M18 (une extension fournie pour eux garde la priorité ; un module branché jamais remplacé).
  return { ...executeursDocuments(), ...ext, ...base };
```
Pré-vol (`modulesImpossiblesServeur`), APRÈS la boucle existante :
```ts
  for (const code of MODULES_DOCUMENTS) {
    if (moduleMission(code)?.statutOffre !== 'disponible') continue;   // fermés : rien d'ajouté (sortie inchangée)
    const amont = (moduleMission(code)?.dependances ?? []).find((d) => d.sorte === 'obligatoire' && raisons.has(d.code));
    if (amont) raisons.set(code, `dépend de ${moduleMission(amont.code)?.libelle ?? amont.code}, indisponible`);
  }
  return [...MODULES_BRANCHES, ...MODULES_DOCUMENTS].filter((c) => raisons.has(c)).map((code) => ({ code, raison: raisons.get(code)! }));
```

### 3.5 Exécutants (`agent/mission-carte-documents.ts`, nouveau)
- **M17** : exige M01 (parcelle vérifiée), M03, M04, M05, M13 livrés (synthèse chiffrée) et le programme de M06 ; sinon
  `PanneModule` AVANT tout affichage (→ remboursé). Montre « Dossier de financement — prêt » : tableau des rubriques
  (contenu repris + module source), pièces à fournir (même liste que le site, testé), renvoi au bouton « Dossier
  banque », mention professionnel. Artefact `dossier_banque:<IDU>:<empreinte du contenu>`.
- **M18** : exige M01 et le programme de M06. Montre « Brochure commerciale — prête » (« environ N logements à … »,
  rubriques à compléter, mentions légales, aucun chiffre interne). Artefact `brochure:<IDU>:<empreinte>`.
- Programme recalculé par le MÊME moteur (`entreesDepuisProgramme`) depuis la SDP de M06, refusé s'il diffère de celui
  affiché par M06 (testé égal).

### 3.6 `execution.ts`, `mission-carte.ts`, `recapitulatif.ts`
- `RapportExecution.donneesLivrees?` (données des modules livrés, ajout).
- Sortie de l'outil, AVANT `journal: rapport.journal, mimmoza_blocs: …` APRÈS
  `journal: rapport.journal, ...(projetMission ? { projet_mission: projetMission } : {}), mimmoza_blocs: …`
  — `projet_mission` (parcelle, adresse, programme) **seulement si M17 ou M18 est livré** : jamais avec la grille active.
- Récapitulatif : carte M17 / M18 = `document-navigateur:<type>:<mission>`, format « PDF / Word » (même préfixe que
  `PREFIXE_DOCUMENT_NAVIGATEUR`, testé) : un clic renvoie aux boutons au lieu de chercher un fichier.

### 3.7 Site : `donneesProjet.ts`, `dossierBanque.ts`, `brochure.ts`
- `projetMissionDepuisSortie(output)` (pur) ; `donneesProjetDepuisConversation` lit l'outil `mission_carte` :
  parcelle vérifiée + `programme` (nouveau champ facultatif de `DonneesProjet`).
- `dossierBanque.ts` et `brochure.ts`, AVANT `  const prog = b?.programme ?? null;` APRÈS
  `  const prog = b?.programme ?? d.programme ?? null;` (le bilan programme garde la priorité).
- Sans `projet_mission` (toutes les missions d'aujourd'hui) : données strictement inchangées (testé).

## 4. Migration de grille — À DÉCIDER (non appliquée)

| Fichier | Rôle |
|---|---|
| `supabase/migrations_a_decider/20261207120000_mc3_grille_2026_12_b.sql` | **Hors de `supabase/migrations/`** : `db push` ne l'applique pas. Garde MC-0, bloc GÉNÉRÉ (`catalogueEnSql(grilleB())`, empreinte **`99a1fa79`**, 51 lignes), activation en deux temps (l'index « une seule active » est vérifié ligne à ligne), contrôles (b active, M17/M18 disponibles, M14 bientôt, même nombre de lignes). Ne contient pas le littéral `'2026-12-a'` : le test existant « aucune autre migration ne réécrit 2026-12-a » restera vert une fois copiée. |
| `…_rollback.sql` | Réactive 2026-12-a ; supprime 2026-12-b si aucune mission ni pack n'y renvoie (gel suspendu dans la transaction), sinon la garde INACTIVE (les missions lancées se terminent normalement). Aucun solde touché. |
| `docs/mon-petit-promoteur/MISSION-CARTE-3-ouverture.patch` | Correctif de code (NON appliqué) : `catalogue.ts` (VERSION_GRILLE `2026-12-b`, lignes M17/M18 identiques à la grille candidate) + données de démonstration du configurateur (version/empreinte). `git apply --check` OK. |
| `supabase/scripts/mc3_generer.ts` | Régénère le bloc SQL et les devis figés si un prix change. |

Effets à l'ouverture : configurateurs affichés avant → refusés à la validation (« la grille de prix a changé »), nouveau
devis ; entre l'application de la migration et le déploiement de copilot-chat, tout devis est refusé
(`CATALOGUE_DESYNCHRONISE`, rien n'est débité) : déployer juste après.

**Exécution SQL réelle** (PostgreSQL 16 jetable de l'espace de travail cloud ; jamais Supabase) —
`bash supabase/scripts/mc3_bouchon/run.sh` : bouchon MC-0b + complément (`mc3_bouchon/stub_mc3.sql`, `stub_m6.sql`) +
`20261030_agent_autonome` + MC-0 + MC-0b, puis :

| Étape | Résultat |
|---|---|
| Scénarios AVANT (grille a) : devis falsifié avec M17 → `MODULE_INDISPONIBLE M17` ; devis de la grille b → `CATALOGUE_DESYNCHRONISE` ; aucune ligne, solde intact | `MC3_AVANT_OK` |
| Migration ×2 (rejouée) | OK, idempotente ; b active (`99a1fa79`), a inactive |
| Scénarios APRÈS : ancien devis refusé ; M17 : 7 lignes (pack + M17 inclus), dépendance retirée → `DEPENDANCE_MANQUANTE M17 demande M13`, M17 à 990 j. → `PRIX_INCORRECT M17`, réservation 1 190, M17 bloqué avant ses amonts (`AMONT_NON_LIVRE`), 7 livrés, 0 débité pour M17, solde 810 ; M18 : M06 en panne sans résultat visible → remboursé 490, M18 retiré, solde 530 ; grille b figée | `MC3_SCENARIOS_OK` |
| Retour arrière ×2 | b supprimée (aucune mission) ; **schéma et données identiques à l'avant** (catalogue, soldes, transactions, missions) |
| Scénarios AVANT rejoués | `MC3_AVANT_OK` |
| Re-migration, une mission enregistrée sur b, retour | b conservée INACTIVE, a active, 4 lignes de mission intactes |

Limite : le bouchon MC-0 d'origine n'est pas dans le dépôt ; `mc0_scenarios.sql` n'a pas été rejoué en entier ici (il
s'arrête au contrôle D-MC8 sur ce bouchon partiel, `agent_mission_debiter` répondant « non réservée » au lieu d'échouer).

## 5. Tests (VM, Node 22 ; commandes du § 7)

| Suite | Résultat |
|---|---|
| NOUVEAU `_shared/billing/grille-2026-12-b.test.ts` | **10 réussis, 1 sauté** (test « après ouverture ») |
| NOUVEAU `copilot-chat/agent/mission-carte-documents.test.ts` | **12 réussis, 1 sauté** (outil réel de bout en bout « après ouverture ») |
| NOUVEAU site `rendu/export/missionCarte3.test.ts` | **4/4** |
| Les 3 nouveaux fichiers sur l'ANCIEN code (ebef6aaf) | **échouent** (exports absents : `grilleActive`, `PREFIXE_DOCUMENT_NAVIGATEUR_MISSION`, `projetMissionDepuisSortie`) |
| Suite serveur complète (237 fichiers, un processus par fichier, 25 s max, `MAJ_GOLDEN` retiré) | **1 709 réussis, 16 échecs** = les 16 d'environnement connus (PGlite ×11 dont conception-c9 n° 18, unpdf, agent-action-envoyer-v1, interior-architect-v1 ×4) ; mêmes fichiers qu'à l'intégration 13 (1 687 + 22 nouveaux) |
| Goldens SANS régénération : registre-golden / urbanisme-golden / mission-carte-golden / registre-integration | **17/17 · 11/11 · 11/11 · 4/4** (aucun golden ne change, ni fermé ni ouvert) |
| `securite-p0-bilan` | **7/7** (executeTool toujours appelé 3 fois dans index.ts ; index.ts non modifié) |
| Site complet (236 fichiers, un par un) | **1 664 réussis, 0 échec** (les 6 fichiers lourds relancés seuls, jusqu'à 172 s ; `conceptionLogique` avec un node_modules local de la VM) |
| tsc `__outils__/tsc/tsconfig.index.json` (index.ts et tout son graphe) | **0 erreur** ; idem avec les 3 tests nouveaux + `mc3_generer.ts` |
| tsc du site (`tsconfig.app.json`, fichiers modifiés et leurs importeurs : donneesProjet, dossierBanque, brochure, exporterDossierProjet, DocumentsProjet, ConfigurateurMission, demo, billing) | **0 erreur** (le projet complet dépasse 175 s dans la VM : non conclu, à relancer sous Windows) |
| Copie compacte `copilot-chat` | **217 fichiers, 3 872 420 octets = 3,872 Mo** (< 4 000 000 ; avant : 3,862 Mo, +10 Ko) |
| SQL (§ 4) | `MC3_AVANT_OK`, `MC3_SCENARIOS_OK`, retour arrière identique |

**Simulation de l'ouverture** (correctif appliqué dans un arbre jetable, rien gardé) : suite serveur complète
1 696 réussis, 23 échecs = les 16 d'environnement + **7 tests EXISTANTS qui décrivent la grille 2026-12-a** ; mes tests
passent en mode « ouvert » (configurateur cochable, devis 2026-12-b, outil réel de bout en bout, débit, `projet_mission`,
pré-vol M17 impossible si DVF absent). **Goldens : aucun écart.** Tests à faire évoluer LE JOUR de l'ouverture (non
modifiés ici) :

| Test existant | Écart attendu |
|---|---|
| `catalogue-table` n° 1 | le bloc de la migration MC-0 n'est plus celui de la grille active → comparer à `catalogueEnSql(grilleActive())` pour la migration 2026-12-b |
| `catalogue-table` n° 3 | devis figés `mc0_devis/*.json` en version 2026-12-a → les lier à leur version |
| `catalogue-table` n° 7 | « prix validés » : M17 99 → 0, M18 149 → 0 |
| `mission.test` n° 10 et 11 | packs Dossier banque / Commercialisation (catalogue « tout disponible ») : M17 / M18 inclus ne sont plus au tarif plein → pas de pack (voir § 2) |
| `mission-carte-reel` n° 1 et 8 | pré-vol urbanisme absent : `['M03','M06','M13']` → `['M03','M06','M13','M17','M18']` |
| site `grilleCatalogue` n° 4 | somme des modules : pack Dossier banque 555 → 456 €, Commercialisation 3 768 → 3 619 € |
| site `grilleValidee` n° 1 et 3 | version `2026-12-a` → `2026-12-b`, empreinte `0a393c07` → `99a1fa79` |
| site `rendu/configurateur` n° 6 | corrigé par le correctif lui-même (données de démonstration) |

## 6. Cohérence vérifiée (point 2 de la consigne)

| Exigence | Preuve |
|---|---|
| Un module « Bientôt » n'est jamais débité | devis : écarté ; configurateur : non cochable ; validation forgée : refusée sans réservation (simulation : aucune opération du port ; réel : aucune mission, solde intact) ; base : `MODULE_INDISPONIBLE` |
| Devis, réservation, règlement couvrent M17 / M18 | SQL : devis revérifié par la base (prix, dépendances), réservation, `AMONT_NON_LIVRE`, débit au livrable (0 inclus), clôture ; TS : port en mémoire et port Supabase (faux client) |
| Un échec = remboursement | panne avant affichage → remboursé ; amont en panne → retiré et remboursé (490 j. en variante payante ; M06 490 j. en SQL) ; résultat déjà montré puis panne → dû (règle d'Albé) |
| Le chat ne propose jamais un module fermé | « devis » M17/M18 → aucune ligne ; configurateur ne les coche pas ; schéma de l'outil : packs `faisabilite` / `express` seulement ; sortie d'une mission ouverte aujourd'hui inchangée (pas de `projet_mission`, pas de carte de document) |
| IMAGES-4 | M14 reste « bientôt » dans 2026-12-b (testé, contrôle SQL) |

## 7. Commandes PowerShell

```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -7 mission-carte-3
git diff --stat mpp-integration-13 mission-carte-3

# Tests de ce lot (sous Windows : ne pas poser ESBUILD_MODULE)
git switch mission-carte-3
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/billing/grille-2026-12-b.test.ts supabase/functions/copilot-chat/agent/mission-carte-documents.test.ts supabase/functions/_shared/billing/catalogue-table.test.ts supabase/functions/copilot-chat/agent/mission-carte-reel.test.ts supabase/functions/copilot-chat/mission-carte-golden.test.ts supabase/functions/copilot-chat/agent/securite-p0-bilan.test.ts
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/missionCarte3.test.ts src/spaces/copilot/rendu/export/dossierBanque.test.ts src/spaces/copilot/rendu/export/brochure.test.ts
npx tsc -p tsconfig.app.json --noEmit
node node_modules/typescript/bin/tsc -p supabase/functions/copilot-chat/__outils__/tsc/tsconfig.index.json
node scripts/preparer-deploiement.mjs copilot-chat
node scripts/taille-fonction.mjs copilot-chat --max 4000000

# Si un prix proposé change (supabase/functions/_shared/billing/grille-2026-12-b.ts, PRIX_PROPOSES) :
node --experimental-transform-types --no-warnings supabase/scripts/mc3_generer.ts
```

**Ouverture — SEULEMENT après décision d'Albé** (prix, et sort des boutons gratuits si prix non nul) :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git switch -c ouverture-m17-m18 mission-carte-3          # ou sur la branche d'intégration où mission-carte-3 est fusionnée
git apply docs/mon-petit-promoteur/MISSION-CARTE-3-ouverture.patch
Copy-Item supabase\migrations_a_decider\20261207120000_mc3_grille_2026_12_b.sql supabase\migrations\
# Faire évoluer les tests listés au § 5 (écarts attendus), puis relancer toutes les suites.
npx supabase migration list --linked                      # db push applique TOUTES les migrations en attente : vérifier la liste
npx supabase db push --linked
node scripts/preparer-deploiement.mjs copilot-chat
node scripts/taille-fonction.mjs copilot-chat --max 4000000
npx supabase functions deploy copilot-chat --project-ref fwvrqngbafqdaekbdfnm   # juste après la migration
# puis déployer le site (configurateur, donneesProjet, dossier banque, brochure)
```
Retour arrière : exécuter `supabase\migrations_a_decider\20261207120000_mc3_grille_2026_12_b_rollback.sql` (éditeur SQL
Supabase) ET redéployer copilot-chat et le site depuis la version d'avant le correctif.

## 8. Ce qui reste / décisions d'Albé
1. **D-1 Prix** de M17 / M18 : inclus (recommandé), 49 € / 29 €, ou 99 € / 149 €.
2. **D-2 Boutons gratuits** « Dossier banque » / « Brochure » : gardés (cohérent avec « inclus ») ou réservés aux
   documents issus d'une mission (nécessaire pour un prix non nul). Avec un prix non nul, la consigne du chat
   « (aucun jeton débité) » pour les cartes de documents devient inexacte pour la mission : à reformuler.
3. **D-3 Ouvrir** : appliquer le correctif + la migration (§ 7) ; faire évoluer les 7 + 3 tests listés.
4. Packs Dossier banque / Commercialisation : à repenser avant leur ouverture si M17 / M18 restent inclus.
5. tsc complet du site et ESLint à relancer sous Windows ; essai réel en préproduction.

## 9. Récapitulatif pour Codex
```
MISSION-CARTE-3 — préparation de l'ouverture de M17 (dossier banque) et M18 (brochure) dans la mission à la carte
(Mimmoza, dépôt mimmoza-front-v2, branche mission-carte-3 depuis mpp-integration-13 ebef6aaf). RIEN N'EST OUVERT :
grille active 2026-12-a (empreinte 0a393c07), M17/M18 « bientôt » ; rien poussé, déployé ni appliqué.
Code :
- _shared/billing/catalogue.ts : GrilleMission, grilleActive() ; lignesCatalogue/empreinteCatalogue/sommeModulesPackHT et
  catalogue-sql.ts catalogueEnSql acceptent une grille (défaut = active, résultat inchangé).
- _shared/billing/grille-2026-12-b.ts (NOUVEAU, non importé en production) : grille candidate 2026-12-b = 2026-12-a sauf
  M17 (disponible, exige M13+M05+M03+M04, conseille M13b, exécutant edge) et M18 (disponible, exige M06, conseille
  M05/M14/M08, exécutant edge), PRIX_PROPOSES { M17: 0, M18: 0 } (inclus). Empreinte 99a1fa79. M14 reste bientôt.
- _shared/billing/mission.ts : CatalogueMission.version? → devis porte version + empreinte de la grille candidate.
- _shared/mission-carte/configurateur.ts verifierValidation : refus si un module validé est absent du devis recalculé
  (faille : un module fermé à 0 jeton était ignoré en silence).
- copilot-chat/agent/mission-carte-documents.ts (NOUVEAU) : exécutants M17/M18 (assemblage, 0 modèle, 0 outil, panne
  avant affichage si une rubrique exigée manque), PIECES_BANCAIRES_A_FOURNIR, projetMissionDuRapport.
- mission-carte-reels.ts : executeursDocuments branchés (extension prioritaire), pré-vol des documents seulement s'ils
  sont disponibles. execution.ts : RapportExecution.donneesLivrees. mission-carte.ts : data.projet_mission si M17/M18
  livré. recapitulatif.ts : cartes M17/M18 = 'document-navigateur:<type>:<mission>'.
- Site : donneesProjet.ts projetMissionDepuisSortie + DonneesProjet.programme ; dossierBanque.ts et brochure.ts :
  prog = b?.programme ?? d.programme ?? null.
SQL (à décider) : supabase/migrations_a_decider/20261207120000_mc3_grille_2026_12_b.sql (+ _rollback.sql), hors
supabase/migrations ; scripts mc3_generer.ts, mc3_devis/, mc3_scenarios_avant.sql, mc3_scenarios.sql,
mc3_bouchon/run.sh — exécutés sur PostgreSQL 16 jetable : MC3_AVANT_OK, MC3_SCENARIOS_OK, retour arrière identique.
Ouverture = git apply docs/mon-petit-promoteur/MISSION-CARTE-3-ouverture.patch + copier la migration dans
supabase/migrations + faire évoluer 7 tests serveur et 3 tests site (liste au journal § 5) + db push + déployer
copilot-chat et le site.
Tests : nouveaux 10+12 serveur (1 sauté chacun : état ouvert), 4 site ; échouent sur l'ancien code ; serveur 237 fichiers
1709 ok / 16 échecs d'environnement connus ; goldens sans régénération verts (aucun écart, même ouvert) ;
securite-p0-bilan 7/7 ; site 1664 ok / 0 échec ; tsc index 0, tsc site ciblé 0 ; copilot-chat 3,872 Mo.
Coût mesuré : M17 0,13 ms, M18 0,04 ms, 0 jeton de modèle ; PDF dossier 107 ms, Word 182 ms (Node).
Décisions d'Albé : prix (inclus recommandé / 49-29 / 99-149), sort des boutons gratuits, date d'ouverture.
```
