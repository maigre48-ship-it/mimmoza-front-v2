# INTEGRATION-13 — journal (07/12/2026)

Intègre dans une branche **`mpp-integration-13`** de chaque dépôt :
- **Site** `mpp-integration-13` = `chat-fiabilite-1` (ea3638ad = `mpp-integration-12` + banc de fiabilité + défaut n° 1 du chat)
  + `fiabilite-corr-1` (c5c6d896) + travail de cette mission (contexte prédictif de la parcelle, libellé d'outil, copies Studio).
- **Inondation communale** (commune sans PPRI : avec arrêtés CatNat, ou sans arrêté) : préparée sur
  `integ13-inondation-communale`, puis **intégrée en avance rapide** après l'accord explicite d'Albé du 07/12 (§ 2.1).
- **Studio** `mpp-integration-13` = `mpp-integration-12` (9844cac) + `studio-variantes-1` (160d831) → **e0f81a3**.

Rien n'a été poussé, déployé, migré ; aucun secret ; aucun appel réel ; aucune dépense. `main` et les branches existantes
des deux dépôts sont inchangés. Goldens **non régénérés** (inutile : § 3). Seules assertions de tests existants
modifiées : `chat-fiabilite-1.test.ts` l. 81 et l. 83, sur accord explicite d'Albé du 07/12 (§ 2.1). Journaux lus en entier : CHAT-FIABILITE-1,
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
| b54966cb | ce journal et `PLAN-MISE-EN-PRODUCTION-13.md` (1re version) |
| b8fe16b6 | commune sans PPRI AVEC arrêtés CatNat inondation (§ 2.1) ; cas **FIA-R17** ; test `integration-13-inondation-communale.test.ts` (5) |
| 76b53718 | commune sans PPRI NI arrêté (§ 2.1) ; cas **FIA-R19** ; test `integration-13-sans-ppri-ni-arrete.test.ts` (4) |
| f9d20499 | `chat-fiabilite-1.test.ts` : assertions l. 81 et l. 83 réécrites (accord d'Albé du 07/12) |
| 22729d36 | `etat-reference.json` : FIA-R19 → vert (FIA-R17 l'était au commit b8fe16b6) |
| (ce commit) | journal et plan n° 13 mis à jour |

Les commits b8fe16b6 à 22729d36 ont d'abord été faits sur `integ13-inondation-communale` (partie de b54966cb), puis
`mpp-integration-13` y a été avancée **en avance rapide** (`merge --ff-only`) ; les deux branches pointent sur le même
commit jusqu'à ce journal.

## 2. Sur-affirmations restantes (décision d'Albé : même principe d'honnêteté que le défaut n° 1)

### 2.1 (a) Commune SANS PPRI — intégré (b8fe16b6, 76b53718, f9d20499)
Source lue : `risk-study-v1/georisques.ts` (`evaluerInondation`) pose `zone_inondable = ppri || arrêtés inondation > 0` ;
sans PPRI, le « vrai » ne vient QUE de l'historique communal des arrêtés, et le « faux » n'est qu'une absence COMMUNALE
dans GASPAR (ni PPRI ni arrêté sur la commune) : aucun des deux n'est un fait de la parcelle.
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
    faits.push(`Inondation : ${ligneInondationSansPpriNiArrete(f.inondation)}`);
  }
```
Textes produits (scénarios Montreuil du banc ; branches GASPAR muet / partiel / PPRI inchangées) :
- avec arrêtés (4 FICTIFS, aucun PPR) : « Inondation : historique communal : 4 arrêté(s) CatNat inondation ; aucun PPRI
  recensé ; exposition de la parcelle non déterminée — à vérifier — ne pas écrire « la parcelle est en zone inondable » »
  (`ppri` null → « PPRI non renseigné par la source » ; nombre absent → « nombre non transmis ») ;
- sans arrêté (Montreuil, GASPAR complet) : « Inondation : aucun PPRI ni arrêté CatNat inondation recensé sur la commune
  (donnée communale) ; exposition de la parcelle non déterminée — ne pas écrire « hors zone » » (`ppri` null → « aucun
  arrêté … ; PPRI non renseigné par la source »).
Résultat d'outil (`summarizeRisks`, `faits.inondation`) : clé `consigne_inondation` ajoutée sans PPRI — « Inondation :
donnée COMMUNALE (…). N'écris jamais « la parcelle est en zone inondable ». » (booléen vrai) ou « … N'écris jamais « hors
zone ». » (booléen faux). Avec PPRI : inchangé (consigne PPRI de CHAT-QUALITE-1 / CHAT-FIABILITE-1).

Cas de banc **FIA-R17** (avec arrêtés) et **FIA-R19** (sans arrêté) : **rouges sur l'arbre d'avant** (b54966cb, lignes lues
« zone inondable ⚠️ » et « hors zone (donnée GASPAR confirmée) »), **verts après**. Tests nouveaux :
`integration-13-inondation-communale.test.ts` **5/5** (sur l'ancien code : 4 échecs) ;
`integration-13-sans-ppri-ni-arrete.test.ts` **4/4** (sur l'ancien code : 3 échecs ; le 4e vérifie l'inchangé).

**Assertions existantes réécrites — accord EXPLICITE d'Albé du 07/12** (réponse à une question posée par Claude, transmise
par le coordinateur) : `supabase/functions/copilot-chat/chat-fiabilite-1.test.ts` l. 81 et l. 83, SEULES assertions
existantes modifiées (le titre du test et ses autres lignes sont inchangés) :
```ts
// AVANT
  na.equal(inond(catnat), '- Inondation : zone inondable ⚠️');
  …
  na.equal(inond(rien), '- Inondation : hors zone (donnée GASPAR confirmée)');
// APRÈS
  na.equal(inond(catnat), '- Inondation : historique communal : arrêté(s) CatNat inondation sur la commune (nombre non transmis) ; aucun PPRI recensé ; exposition de la parcelle non déterminée — à vérifier — ne pas écrire « la parcelle est en zone inondable »');
  …
  na.equal(inond(rien), '- Inondation : aucun PPRI ni arrêté CatNat inondation recensé sur la commune (donnée communale) ; exposition de la parcelle non déterminée — ne pas écrire « hors zone »');
```
Historique : une première tentative de modifier l'assertion l. 81, sans accord, avait été refusée par le contrôle des
permissions ; le travail était resté sur `integ13-inondation-communale` jusqu'à l'accord.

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

`mpp-integration-13`, interrupteur ÉTEINT : **57 cas — 53 verts, 1 rouge (FIA-A06), 3 non testables** (B05, A02, A05 :
rédaction du modèle, mode réel) ; 0 régression contre `etat-reference.json`. Par cas :
R01-R16 vert, **R17, R18, R19 verts** ; P01-P10 vert ; D01-D09 vert ; B01-B04 vert, B05 n/t ; U01-U05 vert ; V01-V03 vert ;
A01 vert, A02 n/t, A03 vert, A04 vert, A05 n/t, **A06 rouge** (« outil comparer_trois_programmes proposé au modèle —
absent des 88 outils de TOOLS »).
Interrupteur ALLUMÉ (`COPILOT_VARIANTES_PROGRAMME=actif`) : **54 verts, 0 rouge, 3 n/t** (A06 vert).
Arbre d'avant la correction communale (b54966cb), même banc : 51 verts, 3 rouges (R17, R19, A06), 3 n/t.
`fiabilite.test.ts` 5/5 (les deux arbres) ; banc historique 40/40 ; `evals/copilot/bim17/*.test.ts` 22/22.

## 5. Tests (VM Linux, Node 22 ; une commande coupée n'est jamais comptée)

| Suite | Résultat |
|---|---|
| Serveur : **235 fichiers** `supabase/functions/**/*.test.ts`, un processus par fichier, `MAJ_GOLDEN` retiré, relancé sur l'arbre FINAL (22729d36) | **1 687 réussis, 16 échecs** = les 16 d'environnement connus (PGlite ×11 dont conception-c9 n° 18, unpdf, agent-action-envoyer-v1, interior-architect-v1 ×4) ; mêmes 16 fichiers qu'aux passes précédentes (233 fichiers, 1 678 réussis, avant et après la copie du catalogue) |
| Goldens SANS régénération (arbre final) | 17 / 4 / 11 / 11 / 9 ; `git status` propre |
| Ciblés (arbre final) | `securite-p0-bilan` **7/7** ; `_shared/urbanisme/rejeu` **4/4** ; chat-fiabilite-1 11/11 ; integration-13-inondation-communale 5/5 ; integration-13-sans-ppri-ni-arrete 4/4 ; integration-13-snapshot-inondation 4/4 ; chat-risques-1 10/10 ; chat-qualite-1-risques 6/6 ; risk-study-v1/fiabilite-corr1 6/6 ; faisabilite-variantes 12/12 + allumé 10/10 ; taille-deploiement 5/5 |
| Front : **235 fichiers** (passe sur acac7007 ; les commits suivants ne touchent que copilot-chat, le banc et des tests serveur, hors catalogue relancé à part) (`npm test` : src hors vitest + middleware), les 4 lourds seuls | **1 660 réussis, 0 échec**, 7 `skip` préexistants (après acac7007 ; après la copie du catalogue, relancés : copiesStudio + bim17Agent 6/6, seuls tests du site qui lisent le catalogue). Les 4 lourds (conceptionLogique, chiffrageBilanChat, rapportExport, responseExport) dépassaient 170 s avec le `node_modules` du montage : relancés avec un `node_modules` local de la VM (paquets exceljs, jszip, docx, jspdf et dépendances copiés, le reste en liens vers le montage), verts |
| tsc `copilot-chat` | **0 erreur** (arbre final) |
| tsc front ciblé (config temporaire étendant `tsconfig.app.json`, non commitée) : `libellesOutils.ts`, `CopilotToolCallCard.tsx`, `documentModele.ts`, `rendu/adaptateurs/marche.ts`, `utils/exportCopilotPdf.ts` et leurs imports | **0 erreur** |
| Copie compacte `copilot-chat` (arbre final) | **3 862 083 o (216 fichiers)** < 4 000 000 ; `--verifier` 0 ; `taille-fonction --max 4000000` code 0 |
| Banc historique / `fiabilite.test.ts` (arbre final) | 40/40 ; 5/5 |
| « conforme » | aucun texte produit ne le contient ; les 2 seules occurrences ajoutées sont des expressions de tests qui le BANNISSENT (`risques-portee-point.test.ts`, `integration-13-snapshot-inondation.test.ts`) |
| Non exécutés | ESLint ; `tsc -b` complet ; `npm test` sous Windows ; Studio : `--verifier` du paquet, tsc ; navigateur ; mode réel du banc |

## 6. Fonctions à déployer (graphe d'imports, `taille-fonction --source --json` × `git diff ca222b45`)

| Fonction | Fichiers changés dans son graphe | Taille (code 0 sous `--max 4000000`) |
|---|---|---|
| `copilot-chat` (copie compacte) | index.ts, agent/variantes-programme.ts, _shared/registre/meta-copilot.ts, _shared/conversation/formulations-bancaires.ts, _shared/marche/blocEtudeMarche.ts, _shared/urbanisme/risques.ts, catalogueCommandesStudio.json | 3 862 083 o (216) |
| `import-plans-v1` | _shared/importPlans/importPlans.mjs | 3 195 871 o (14) |
| `risk-study-v1` | risk-study-v1/index.ts, scores.ts (1.3.0) | 109 302 o (6) |
| `dvf-comparables-v1` | _shared/marche/etudeMarche.ts | 78 773 o (5) |
| `plu-reglement-v1` | _shared/urbanisme/risques.ts | 371 641 o (22) |
Aucune autre fonction. Aucune migration. Site (Vercel) : libellesOutils, catalogue, documentModele, marche, exportCopilotPdf, lecture des plans.

## 7. Restes et décisions (reprises dans le plan n° 13)
- `COPILOT_VARIANTES_PROGRAMME` : À DÉCIDER par Albé après essai ; branchement `generer-variantes` : lot séparé.
- Restes des plans n° 11 et 12 inchangés.

Ménage : clones `$HOME/work/front-integ13`, `studio-integ13`, extractions et notes supprimés à la fin, après contrôle
des branches dans les dépôts Windows.

## Récapitulatif pour Codex

```text
INTÉGRATION 13 (07/12/2026), Mimmoza — rien de poussé, déployé, migré ni posé. Production : site main ca222b45, Studio main 0c07d7f.
SITE mpp-integration-13 = chat-fiabilite-1 (ea3638ad, = integ12 + banc + défaut 1) + fiabilite-corr-1 (c5c6d896) [fusion 1cd2f185, aucun conflit]
  + 70ddba2b : copilot-chat buildPredictiveSnapshotBlock — « Zone inondable : OUI ⚠️ / non » → « Inondation : donnée communale — … ;
    exposition de la parcelle non déterminée » (booléen = zone_inondable||ppri de la COMMUNE, calculé par le site) ; FIA-R18 ; test (4).
  + acac7007 : libellesOutils comparer_trois_programmes → « Comparaison de trois programmes ».
  + 94d5044b : catalogue Studio recopié (fnv1a32:4c6df38f, sha256 0a6b2c2e…, 176) + EMPREINTES.json (commitStudio e0f81a3).
  + b8fe16b6 / 76b53718 : buildRiskStudyBlock sans PPRI — avec arrêtés : « historique communal : N arrêté(s) CatNat inondation ; aucun
    PPRI recensé ; exposition de la parcelle non déterminée — à vérifier » ; sans arrêté : « aucun PPRI ni arrêté CatNat inondation
    recensé sur la commune (donnée communale) ; exposition de la parcelle non déterminée » (plus jamais « zone inondable ⚠️ » ni
    « hors zone ») ; consigne_inondation dans le résultat d'outil ; cas FIA-R17, FIA-R19 ; tests (5) et (4).
  + f9d20499 : chat-fiabilite-1.test.ts l. 81 et l. 83 réécrites — accord EXPLICITE d'Albé du 07/12 (seules assertions existantes modifiées).
  + etat-reference.json : V01-V03, R17, R18, R19 verts ; seul A06 rouge. Avance rapide depuis integ13-inondation-communale.
STUDIO mpp-integration-13 = e0f81a3 = 9844cac + studio-variantes-1 160d831 (read-tree à 3 arbres, aucun conflit) ; generer-variantes non branché.
BANC : éteint 57 cas 53 verts / 1 rouge (A06) / 3 n.t. ; allumé 54 / 0 / 3. Serveur 235 fichiers 1 687 OK + 16 échecs d'environnement connus ;
  goldens 17/4/11/11/9 SANS régénération ; securite-p0-bilan 7/7 ; rejeu 4/4 ; tsc copilot-chat 0 ; copie compacte 3 862 083 o ;
  front 235 fichiers 1 660 OK 0 échec (sur acac7007) ; tsc front ciblé 0 ; Studio vitest 313 OK.
FONCTIONS : copilot-chat (compact), import-plans-v1, risk-study-v1, dvf-comparables-v1, plu-reglement-v1. Plan : PLAN-MISE-EN-PRODUCTION-13.md.
```
