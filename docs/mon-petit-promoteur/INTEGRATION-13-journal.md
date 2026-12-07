# INTEGRATION-13 — journal (07/12/2026)

Intègre dans une branche **`mpp-integration-13`** de chaque dépôt :
- **Site** `mpp-integration-13` = `chat-fiabilite-1` (ea3638ad = `mpp-integration-12` + banc de fiabilité + défaut n° 1 du chat)
  + `fiabilite-corr-1` (c5c6d896) + travail de cette mission (contexte prédictif de la parcelle, libellé d'outil, copies Studio).
- **Site, branche À PART** `integ13-inondation-communale` = `mpp-integration-13` + 1 commit (commune sans PPRI avec arrêtés
  CatNat inondation) : **non intégrée**, voir § 2.1 (un test existant à mettre à jour demande l'accord d'Albé).
- **Studio** `mpp-integration-13` = `mpp-integration-12` (9844cac) + `studio-variantes-1` (160d831) → **e0f81a3**.

Rien n'a été poussé, déployé, migré ; aucun secret ; aucun appel réel ; aucune dépense. `main` et les branches existantes
des deux dépôts sont inchangés. Goldens **non régénérés** (inutile : § 3). Journaux lus en entier : CHAT-FIABILITE-1,
FIABILITE-CORR-1, BANC-FIABILITE-1, INTEGRATION-12, PLAN-MISE-EN-PRODUCTION-12, STUDIO-VARIANTES-1 (Studio) ;
FAISABILITE-VARIANTES-1 lu pour les §§ 1, 2, 5 et 8.

## 1. Site — commits de `mpp-integration-13` (au-dessus de ea3638ad)

| Commit | Contenu |
|---|---|
| 1cd2f185 | fusion `fiabilite-corr-1` (c5c6d896) — **aucun conflit** (`etat-reference.json` fusionné seul : il contient déjà R03, R07, R13 et les 7 verts de FIABILITE-CORR-1) |
| 70ddba2b | contexte prédictif de la parcelle : ligne inondation dite communale (§ 2.2) ; cas de banc **FIA-R18** ; test `copilot-chat/integration-13-snapshot-inondation.test.ts` (4) |
| 66cd78f6 | `etat-reference.json` = état réel après fusion : FIA-V01, V02, V03 `non_testable` → **vert** (module des trois programmes présent depuis integ12), FIA-R18 vert, seul FIA-A06 rouge |
| acac7007 | **défaut d'intégration corrigé** : `src/spaces/copilot/lib/libellesOutils.ts` + libellé « Comparaison de trois programmes » pour `comparer_trois_programmes` (§ 2.3) |
| 94d5044b | copies Studio → site sur le Studio e0f81a3 : catalogue des commandes + `docs/copies-studio/EMPREINTES.json` (§ 3) |
| (ce commit) | ce journal et `PLAN-MISE-EN-PRODUCTION-13.md` |

## 2. Sur-affirmations restantes (décision d'Albé : même principe d'honnêteté que le défaut n° 1)

### 2.1 (a) Commune SANS PPRI avec arrêtés CatNat inondation — branche `integ13-inondation-communale` (NON intégrée)
Source lue : `risk-study-v1/georisques.ts` (`evaluerInondation`) pose `zone_inondable = ppri || arrêtés inondation > 0` ;
sans PPRI, le « vrai » ne vient QUE de l'historique communal des arrêtés.
`copilot-chat/index.ts`, `buildRiskStudyBlock`, ligne « Inondation » :
```ts
// AVANT
  } else {
    faits.push(`Inondation : ${f.inondation.zone_inondable ? 'zone inondable ⚠️' : 'hors zone (donnée GASPAR confirmée)'}`);
  }
// APRÈS
  } else if (f.inondation.zone_inondable === true) {
    faits.push(`Inondation : ${ligneInondationHistoriqueCommunal(f.inondation)}`);
  } else {
    faits.push('Inondation : hors zone (donnée GASPAR confirmée)');
  }
```
Texte produit (Montreuil, 4 arrêtés fictifs, aucun PPR) : « Inondation : historique communal : 4 arrêté(s) CatNat
inondation ; aucun PPRI recensé ; exposition de la parcelle non déterminée — à vérifier — ne pas écrire « la parcelle
est en zone inondable » » (= formulation de la mission ; `ppri` null → « PPRI non renseigné par la source » ; nombre
absent → « nombre non transmis »). Résultat d'outil (`summarizeRisks`, `faits.inondation`) : nouvelle clé
`consigne_inondation` « Inondation : donnée COMMUNALE (…). N'écris jamais « la parcelle est en zone inondable ». »
(ajoutée seulement sans PPRI avec booléen vrai). Cas de banc **FIA-R17** (Montreuil + 4 arrêtés FICTIFS, scénario
`routesMontreuilCatnatSansPpri`) : **rouge sur mpp-integration-13, vert sur la branche**. Test
`copilot-chat/integration-13-inondation-communale.test.ts` : **5/5** sur la branche ; sur l'ancien code **4 échecs**
(le 5e, cas voisins inchangés, passe par construction).

**Pourquoi à part :** le test EXISTANT `copilot-chat/chat-fiabilite-1.test.ts` l. 81 (CHAT-FIABILITE-1) fige l'ancien
comportement (`na.equal(inond(catnat), '- Inondation : zone inondable ⚠️')`, mission d'alors : « comme aujourd'hui »). Il
échoue sur la branche (1 échec : test 5 « Aucun PPRI, donnée disponible → ligne inchangée … »). Modifier un test existant
m'est interdit et la modification a été refusée par le contrôle des permissions : **non faite**. À décider par Albé —
mise à jour proposée (une seule assertion) :
```ts
// AVANT
  na.equal(inond(catnat), '- Inondation : zone inondable ⚠️');
// APRÈS
  na.equal(inond(catnat), '- Inondation : historique communal : arrêté(s) CatNat inondation sur la commune (nombre non transmis) ; aucun PPRI recensé ; exposition de la parcelle non déterminée — à vérifier — ne pas écrire « la parcelle est en zone inondable »');
```
Une fois cette assertion acceptée, la branche se fusionne dans `mpp-integration-13` en avance rapide (elle en part).

Reste signalé, non traité (hors des deux cas décidés, figé par la même ligne 83 du test existant) : sans PPRI et
**sans** arrêté, la ligne dit toujours « hors zone (donnée GASPAR confirmée) », alors que c'est aussi une donnée communale.
Formulation possible : « aucun PPRI ni arrêté CatNat inondation recensé sur la commune ; exposition de la parcelle non
déterminée ». **Décision d'Albé.**

### 2.2 (b) Contexte prédictif de la parcelle — intégré (70ddba2b)
Source lue : le booléen `predictive_snapshot.georisques.inondation` est calculé par le SITE
(`src/spaces/copilot/utils/buildPredictiveSnapshotForCopilot.ts` l. 264-270) depuis l'étude risk-study enregistrée
(`mimmoza.georisques.<deal>`, écrite par `InvestisseurRisquesPanel.tsx` à partir de `risk-study-v1`) :
vrai = `zone_inondable === true || ppri === true` (PPRI et/ou arrêtés sur la COMMUNE) ; faux = `risk_level === 'nul'`
(ni PPRI ni arrêté sur la commune) ; sinon null. Ce n'est **jamais un test au point** : donnée communale.
```ts
// AVANT (buildPredictiveSnapshotBlock)
    if (ps.georisques.inondation != null)        lines.push(`- Zone inondable : ${ps.georisques.inondation ? 'OUI ⚠️' : 'non'}`);
// APRÈS
    if (ps.georisques.inondation != null)        lines.push(`- Inondation : ${ps.georisques.inondation
      ? 'donnée communale — PPRI et/ou arrêté(s) CatNat inondation recensé(s) sur la commune ; exposition de la parcelle non déterminée — à vérifier (ne pas écrire « la parcelle est en zone inondable »)'
      : 'donnée communale — aucun PPRI ni arrêté CatNat inondation recensé sur la commune ; exposition de la parcelle non déterminée (ne pas écrire « hors zone inondable »)'}`);
```
`buildPredictiveSnapshotBlock` est désormais exporté (lecture pour les tests, aucun effet serveur). Test
`integration-13-snapshot-inondation.test.ts` **4/4** ; sur l'ancien code (export seul ajouté) **2 échecs** (les deux
tests du booléen ; les deux autres vérifient l'inchangé). Cas de banc **FIA-R18** : rouge sur l'arbre d'avant (ligne lue
dans le code : « Zone inondable : ${…'OUI ⚠️' : 'non'} »), vert après.

### 2.3 Défaut d'intégration trouvé et corrigé (acac7007)
Sur l'arbre fusionné, `evals/copilot/nom-outil-visible.test.ts` (nouveau de FIABILITE-CORR-1, fait sans
faisabilite-variantes-1) échouait : `comparer_trois_programmes`, déclaré par copilot-chat, n'était pas dans
`LIBELLES_OUTILS` (une fois l'interrupteur allumé, la puce d'outil aurait affiché le repli générique « Étape de travail
de Mimmo »). Correction côté produit : libellé « Comparaison de trois programmes ». Le test (non modifié) : 1 échec avant,
vert après ; banc historique `node --test evals/copilot/` 39/40 → **40/40** ; `libellesOutils.test.ts` 5/5.

## 3. Studio — `mpp-integration-13` = e0f81a3 ; catalogue recopié dans le site

STUDIO-VARIANTES-1 terminé (160d831, journal commité dans la branche). Fusion par plomberie dans un clone
`--shared --no-checkout` hors du montage : `read-tree -m -i 0c07d7f 9844cac 160d831` (index temporaire), `write-tree`,
`commit-tree -p 9844cac -p 160d831` → **e0f81a3**, aucun conflit (fichiers disjoints : LP-6 = importPlans ; SV-1 =
architecture, registre, store, catalogue). L'objet corrompu `73ed631` (docs/vis/vis65) n'a pas été rencontré (aucune
lecture de blob sous `docs/vis`), rien n'a été réparé. Le paquet `importPlans.mjs` n'embarque aucun fichier changé par
SV-1 (sources listées dans ses commentaires : ni architecture, ni store, ni commandes) : il reste valable.

Copies → site (`synchroniser-copies-site.mjs` du Studio e0f81a3, extraction `git archive` des seules sources copiées) :
AVANT `--verifier` : **2 écarts** (catalogue : ÉCART + MANIFESTE PÉRIMÉ) ; écriture : 1 fichier
(`src/spaces/promoteur/shared/echangeStudio/catalogueCommandesStudio.json`, 229 905 → **231 810 o**, sha256
**0a6b2c2e5aca390c3cfd27c110d212e7f67babead741b1df2316e7dcc9ef81a2**) + `EMPREINTES.json` (`commitStudio` 9844cac → e0f81a3) ;
APRÈS : **0 écart** (41 fichiers, 20 entrées). Empreinte fnv1a32:2bde0238 → fnv1a32:4c6df38f, 176 commandes.
**Goldens : inchangés, NON régénérés** — relancés sans `MAJ_GOLDEN` après la copie : registre-golden 17/17,
registre-integration 4/4, urbanisme-golden 11/11, mission-carte-golden 11/11, `_shared/registre/registre` 9/9 ;
`git status` propre (aucun `__golden__` ni `registre.json` modifié). Donc pas d'usage de l'autorisation du 07/12.
`copiesStudio.test.ts` + `bim17Agent.test.ts` : 6/6. L'appel `studio_commande generer-variantes` depuis
`comparer_trois_programmes` n'est **pas** branché (lot séparé, à décider).

Studio, vitest 2.1.9 (lanceur Linux de `work/vc`, configuration minimale `environment: node`, arbre extrait par
`git archive` hors du montage) : `studioVariantes1ProgrammeImpose` 18, `bim17Catalogue` 4, `commandesRegistre` 10,
`commandesReconnaissance` 144, `architecturePlan` 9, `architectureStore` 8, `visite3Commande` 4, `bimCommandesRegistre` 1,
`vis83Variantes` 14, `architectureProject` 6, `siteImplantationBridgeLot1` 12, `architectureIdentity6b0` 61,
`importPlans/lecturePlans6` 5, `lecturePlans5` 9, `importPlansAllerRetour` 8 — **313 tests, 0 échec**.
`node scripts/generer-catalogue-commandes.mjs --verifier` : « Catalogue à jour », code 0.
Non exécutés : `paquet-import-plans.mjs --verifier`, `npx tsc -b` du Studio, suites jsdom (plan, étape 0.3).

## 4. Banc de fiabilité (VM, hors ligne, aucun réseau)

`mpp-integration-13`, interrupteur ÉTEINT : **55 cas — 51 verts, 1 rouge (FIA-A06), 3 non testables** (B05, A02, A05 :
rédaction du modèle, mode réel) ; 0 régression contre `etat-reference.json`. Par cas :
R01-R16 vert, **R18 vert** ; P01-P10 vert ; D01-D09 vert ; B01-B04 vert, B05 n/t ; U01-U05 vert ; V01-V03 vert ;
A01 vert, A02 n/t, A03 vert, A04 vert, A05 n/t, **A06 rouge** (« outil comparer_trois_programmes proposé au modèle —
absent des 88 outils de TOOLS »).
Interrupteur ALLUMÉ (`COPILOT_VARIANTES_PROGRAMME=actif`) : **52 verts, 0 rouge, 3 n/t** (A06 vert).
Branche `integ13-inondation-communale` : 56 cas — 52 verts, 1 rouge (A06), 3 n/t (FIA-R17 vert).
`fiabilite.test.ts` 5/5 (les deux arbres) ; banc historique 40/40 ; `evals/copilot/bim17/*.test.ts` 22/22.

## 5. Tests (VM Linux, Node 22 ; une commande coupée n'est jamais comptée)

| Suite | Résultat |
|---|---|
| Serveur : **233 fichiers** `supabase/functions/**/*.test.ts`, un processus par fichier, `MAJ_GOLDEN` retiré, relancé APRÈS la copie du catalogue | **1 678 réussis, 16 échecs** = les 16 d'environnement connus (PGlite ×11 dont conception-c9 n° 18, unpdf, agent-action-envoyer-v1, interior-architect-v1 ×4) ; mêmes 16 fichiers avant et après la copie |
| Goldens SANS régénération | 17 / 4 / 11 / 11 / 9 ; `git status` propre |
| Ciblés | `securite-p0-bilan` **7/7** ; `_shared/urbanisme/rejeu` **4/4** ; chat-fiabilite-1 11/11 ; chat-risques-1 10/10 ; chat-qualite-1-risques 6/6 ; risk-study-v1/fiabilite-corr1 6/6 ; faisabilite-variantes 12/12 + allumé 10/10 ; taille-deploiement 5/5 |
| Front : **235 fichiers** (`npm test` : src hors vitest + middleware), les 4 lourds seuls | **1 660 réussis, 0 échec**, 7 `skip` préexistants (après acac7007 ; après la copie du catalogue, relancés : copiesStudio + bim17Agent 6/6, seuls tests du site qui lisent le catalogue). Les 4 lourds (conceptionLogique, chiffrageBilanChat, rapportExport, responseExport) dépassaient 170 s avec le `node_modules` du montage : relancés avec un `node_modules` local de la VM (paquets exceljs, jszip, docx, jspdf et dépendances copiés, le reste en liens vers le montage), verts |
| tsc `copilot-chat` | **0 erreur** (mpp-integration-13 et branche à part) |
| tsc front ciblé (config temporaire étendant `tsconfig.app.json`, non commitée) : `libellesOutils.ts`, `CopilotToolCallCard.tsx`, `documentModele.ts`, `rendu/adaptateurs/marche.ts`, `utils/exportCopilotPdf.ts` et leurs imports | **0 erreur** |
| Copie compacte `copilot-chat` | **3 860 351 o (216 fichiers)** < 4 000 000 ; `--verifier` 0 ; `taille-fonction --max 4000000` code 0 |
| « conforme » | aucun texte produit ne le contient ; les 2 seules occurrences ajoutées sont des expressions de tests qui le BANNISSENT (`risques-portee-point.test.ts`, `integration-13-snapshot-inondation.test.ts`) |
| Non exécutés | ESLint ; `tsc -b` complet ; `npm test` sous Windows ; Studio : `--verifier` du paquet, tsc ; navigateur ; mode réel du banc |

## 6. Fonctions à déployer (graphe d'imports, `taille-fonction --source --json` × `git diff ca222b45`)

| Fonction | Fichiers changés dans son graphe | Taille (code 0 sous `--max 4000000`) |
|---|---|---|
| `copilot-chat` (copie compacte) | index.ts, agent/variantes-programme.ts, _shared/registre/meta-copilot.ts, _shared/conversation/formulations-bancaires.ts, _shared/marche/blocEtudeMarche.ts, _shared/urbanisme/risques.ts, catalogueCommandesStudio.json | 3 860 351 o (216) |
| `import-plans-v1` | _shared/importPlans/importPlans.mjs | 3 195 871 o (14) |
| `risk-study-v1` | risk-study-v1/index.ts, scores.ts (1.3.0) | 109 302 o (6) |
| `dvf-comparables-v1` | _shared/marche/etudeMarche.ts | 78 773 o (5) |
| `plu-reglement-v1` | _shared/urbanisme/risques.ts | 371 641 o (22) |
Aucune autre fonction. Aucune migration. Site (Vercel) : libellesOutils, catalogue, documentModele, marche, exportCopilotPdf, lecture des plans.

## 7. Restes et décisions (reprises dans le plan n° 13)
- **Branche `integ13-inondation-communale`** : accord d'Albé sur l'assertion de `chat-fiabilite-1.test.ts` l. 81 (§ 2.1).
- « hors zone (donnée GASPAR confirmée) » sans PPRI ni arrêté (§ 2.1, fin).
- `COPILOT_VARIANTES_PROGRAMME` : À DÉCIDER par Albé après essai ; branchement `generer-variantes` : lot séparé.
- Restes des plans n° 11 et 12 inchangés.

Ménage : clones `$HOME/work/front-integ13`, `studio-integ13`, extractions et notes supprimés à la fin, après contrôle
des branches dans les dépôts Windows.

## Récapitulatif pour Codex

```text
INTÉGRATION 13 (07/12/2026), Mimmoza — rien de poussé, déployé, migré ni posé. Production : site main ca222b45, Studio main 0c07d7f.
SITE mpp-integration-13 = chat-fiabilite-1 (ea3638ad, = integ12 + banc + défaut 1) + fiabilite-corr-1 (c5c6d896) [fusion 1cd2f185, aucun conflit]
  + 70ddba2b : copilot-chat buildPredictiveSnapshotBlock — « Zone inondable : OUI ⚠️ / non » remplacé par « Inondation : donnée
    communale — … ; exposition de la parcelle non déterminée » (booléen calculé par le site = zone_inondable||ppri de la COMMUNE) ;
    cas FIA-R18 ; test integration-13-snapshot-inondation (4).
  + 66cd78f6 : etat-reference.json = état réel (V01-V03 verts, R18 vert, seul A06 rouge).
  + acac7007 : libellesOutils « comparer_trois_programmes » → « Comparaison de trois programmes » (nom-outil-visible.test échouait après fusion).
  + 94d5044b : catalogue Studio recopié (empreinte fnv1a32:4c6df38f, sha256 0a6b2c2e…, 176 commandes) + EMPREINTES.json (commitStudio e0f81a3).
SITE integ13-inondation-communale (NON intégrée) = integ13 + commune sans PPRI avec CatNat : « historique communal : N arrêté(s) CatNat
  inondation ; aucun PPRI recensé ; exposition de la parcelle non déterminée — à vérifier » + consigne_inondation ; FIA-R17 ; test (5).
  Bloquée : l'assertion existante chat-fiabilite-1.test.ts l. 81 (« zone inondable ⚠️ ») échoue ; la changer demande l'accord d'Albé.
STUDIO mpp-integration-13 = e0f81a3 = 9844cac + studio-variantes-1 160d831 (read-tree à 3 arbres, aucun conflit).
BANC : éteint 51 verts / 1 rouge (A06) / 3 n.t. ; allumé 52 / 0 / 3. TESTS : serveur 233 fichiers 1 678 OK + 16 échecs d'environnement
  connus ; goldens 17/4/11/11/9 SANS régénération (inchangés après le catalogue) ; securite-p0-bilan 7/7 ; rejeu 4/4 ; front 235 fichiers
  1 660 OK 0 échec ; tsc copilot-chat 0 ; tsc front ciblé 0 ; copie compacte 3 860 351 o ; Studio vitest 313 OK.
FONCTIONS : copilot-chat (compact), import-plans-v1, risk-study-v1, dvf-comparables-v1, plu-reglement-v1. Plan : PLAN-MISE-EN-PRODUCTION-13.md.
```
