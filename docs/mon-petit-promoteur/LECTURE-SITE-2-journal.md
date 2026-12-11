# LECTURE-SITE-2 — journal (site `mimmoza-front-v2`, branche `lecture-site-2`)

Date : 11/12/2026. Base : `main` = 4fec9857 (mise en production 20). Studio de référence : `lecture-plans-24` (aa9bec3),
puis, à la demande du coordinateur en cours de lot, la voie A de `moteur-scans-1` (579f151, journal § 6).
Travail fait dans un clone `/tmp` (`--shared --no-checkout`, sparse-checkout) ; branche renvoyée par `git fetch` dans le dépôt
monté ; le dossier principal est resté sur `main`. Rien n'est poussé, déployé ni appliqué ; aucun appel à l'API Anthropic, au chat
de production ni à la base. Fichiers interdits (`copilot-chat/agent/mission-*`, `_shared/mission-*`, `_shared/billing/**`) :
non touchés.

## 1. Commits (dans l'ordre)

| Commit | Contenu |
|---|---|
| c814b53c | Fusion de `lecture-integration-site-1` dans `main` (reprend LECTURE-PLANS-16, -22, -22B, LECTURE-INTEGRATION-1) |
| 91d8d496 | Paquet `importPlans.mjs` du Studio `lecture-plans-24` (aa9bec3) copié + `EMPREINTES.json` (script officiel) |
| ca4ebaba | `import-plans-v1` : `lectureRaster: false` explicite ; message « plan scanné » sans contradiction ; 4 tests |
| 2a39d94e | Lecture sur l'appareil (Worker) : `lectureRaster: false` (décision D3) ; 1 test |
| 5eff6352 | Test du rendu de la carte du chat pour un plan scanné non lu |
| 1690475b | ESLint : 5 erreurs anciennes de `main` (RelecturePlan.tsx, relecturePlan.ts, rendrePagePlan.ts), commit séparé |
| 09d9b612 | ESLint : 2 erreurs de `_shared/plans` (relecture.ts ancienne, relectureTuiles.ts arrivée avec LP-16), commit séparé |
| aaf3fbe4 | Voie A de MOTEUR-SCANS-1 derrière l'interrupteur ÉTEINT `IMPORT_PLANS_SCANS_VERS_MOTEUR` ; 3 tests |
| (ce commit) | Ce journal |

## 2. Reprise de ce qui manquait à `main`

Vérification (`git rev-list --count origin/main..<branche>`) :

| Branche | Commits absents de `main` | Décision |
|---|---|---|
| `lecture-plans-7` … `-11`, `relecture-plans-1`/`-2`, `lecture-reponses-1`, `mpp-integration-18` | 0 | déjà dans `main` (mise en production 15 : LECTURE-PLANS-7, etc.) |
| `lecture-plans-16` | 3 (2df63d19, fe40a0e5, 17f99733) | contenus dans `lecture-plans-22b` |
| `lecture-plans-22` | 1 (532ff033) | contenu dans `lecture-plans-22b` |
| `lecture-plans-22b` | 6 (les 4 ci-dessus + 96e640fa, 36410d14) | contenus dans `lecture-integration-site-1` |
| `lecture-integration-site-1` | 8 (les 6 ci-dessus + 8a458a15, 3cc1e531) | **fusionnée** (`git merge --no-ff`) |

`lecture-integration-site-1` contient donc tout ; une seule fusion suffit, sans choix de commits (rien n'est perdu).
Base commune : ab40fb50 (Intégration 17). **Conflits : aucun.** Les 33 fichiers modifiés par la branche n'ont été touchés par
`main` depuis ab40fb50 (intersection vide, `comm -12` des deux listes).

Point signalé : la fusion apporte la modification d'une assertion existante de
`import-plans-v1/tests/integration7-corrections-navigateur.test.ts` (« refus 422 inchangé » → succès 200, corrections appliquées).
Elle date de LECTURE-PLANS-22B (36410d14) et y est justifiée par l'« autorisation d'Albé du 09/12 12 h 12 » ; elle n'a pas été
faite par ce lot (aucune assertion modifiée ici).

## 3. Paquet du Studio `lecture-plans-24`

Méthode de LECTURE-INTEGRATION-1 (commit 8a458a15) : script officiel du Studio `scripts/synchroniser-copies-site.mjs`, lancé
depuis un clone du Studio sur `lecture-plans-24` (sparse-checkout des 20 sources de la liste `COPIES`).

- `--verifier` AVANT : 2 écarts, tous deux sur `supabase/functions/_shared/importPlans/importPlans.mjs` (copie + manifeste) ;
  les 40 autres fichiers suivis étaient déjà identiques.
- Copie : « 1 écrit(s) ; 0 écart(s) ».

| | AVANT (main + fusion, Studio 0862a9c) | APRÈS (Studio aa9bec3) |
|---|---|---|
| `importPlans.mjs` | 3 158 807 o, sha256 `2983729b…a92f` | **3 253 398 o, sha256 `6b864eccbe510f37a950dc19d8feb8abc14e61b3a963fd6671283a536d9ae4f6`** |
| Paquet du Studio `paquets/importPlans/importPlans.mjs` (aa9bec3) | — | même sha256 `6b864ecc…e4f6` (= journal LP-24 § 2.7) |
| `EMPREINTES.json` `commitStudio` | `0862a9cfe25edf92933b762d424bd7990ea61d01` | `aa9bec391c13171b469fe2c82919a42d59cdfb43` |

`main` (4fec9857) avait un paquet encore plus ancien (3 012 543 o). `moteur-scans-1` (579f151) ne modifie pas le paquet
(`git diff lecture-plans-24 moteur-scans-1` : services/moteur, tests, journal seulement) : la copie reste à jour.

## 4. Changements AVANT / APRÈS (hors fusion et paquet)

### 4.1 `supabase/functions/import-plans-v1/handler.ts` — `lectureRaster: false` explicite

AVANT :
```ts
export interface DependancesAnalyse {
  …
  readonly precedent?: Obj | null;
}
…
      projet: projet ? { nom: String(projet['name'] ?? 'Projet'), id: String(projet['id']) } : null,
      precedent: precedentV2,
    },
  );
```
APRÈS :
```ts
export interface DependancesAnalyse {
  …
  readonly precedent?: Obj | null;
  /** LECTURE-SITE-2 (paquet LECTURE-PLANS-24) : false ici — un scan (PDF scanné, PNG, JPEG) n'est pas lu en ligne (limite de
   *  2 s) ; le paquet rend alors MOTIF_PLAN_SCANNE_HORS_LIGNE. Le Studio et le service moteur passent true. */
  readonly lectureRaster?: boolean;
}
…
      projet: projet ? { nom: String(projet['name'] ?? 'Projet'), id: String(projet['id']) } : null,
      precedent: precedentV2,
      // LECTURE-SITE-2 : explicite (défaut du paquet depuis LECTURE-PLANS-24) — aucun calcul raster dans la fonction en ligne.
      lectureRaster: false,
    },
  );
```

### 4.2 `handler.ts` — motif du paquet et message propre

AVANT (`ModuleImportPlans` se terminait par `appliquerCorrections?(…)` ; pas de constante) :
```ts
  appliquerCorrections?(plan: unknown, corrections: readonly unknown[], origine?: Obj): { … };
}
```
APRÈS :
```ts
  appliquerCorrections?(plan: unknown, corrections: readonly unknown[], origine?: Obj): { … };
  /** LECTURE-SITE-2 : motif d'un scan non lu en ligne (paquet LECTURE-PLANS-24) ; absent : MOTIF_PLAN_SCANNE_DEFAUT. */
  readonly MOTIF_PLAN_SCANNE_HORS_LIGNE?: string;
}

export function scanNonLuEnLigne(r: ResultatAnalyse, motif: string): boolean {   // message, ou data.plan.resume (corrections)
  if (r.message.includes(motif)) return true;
  const plan = r.data && typeof r.data['plan'] === 'object' && r.data['plan'] ? r.data['plan'] as Obj : null;
  return typeof plan?.['resume'] === 'string' && plan['resume'].includes(motif);
}
export const RAISON_PLAN_SCANNE = 'plan scanné';
export const MOTIF_PLAN_SCANNE_DEFAUT = 'Plan scanné : lecture complète dans le Studio ou par le service moteur.';
```

Message final, AVANT :
```ts
  const message = `${viaMoteur ? 'Plan lu par le service moteur (planche lourde). ' : lu ? '…' : ''}${r.message.replace(…)}${enregistrement.enregistre ? ` Enregistré comme version ${…} du projet.` : ` Non enregistré : ${enregistrement.raison}.`}`;
```
APRÈS :
```ts
  const scanNonLu = !enregistrement.enregistre && r.message.includes(d.module.MOTIF_PLAN_SCANNE_HORS_LIGNE ?? MOTIF_PLAN_SCANNE_DEFAUT);
  const message = `${viaMoteur ? `Plan lu par le service moteur (${viaMoteur['raison_orientation'] === RAISON_PLAN_SCANNE ? 'plan scanné' : 'planche lourde'}). ` : lu ? '…' : ''}${r.message.replace(…)}${enregistrement.enregistre ? ` Enregistré comme version ${…} du projet.` : scanNonLu ? '' : ` Non enregistré : ${enregistrement.raison}.`}`;
```
Effet mesuré (PDF scanné fictif, conversation sans projet) — AVANT : « Plan « scan-rdc.pdf » non lu : Plan scanné : lecture
complète dans le Studio ou par le service moteur. Si le plan existe en DXF ou en PDF issu du logiciel, déposez-le : il est lu tout
de suite. **Non enregistré : conversation non rattachée à un projet : le plan est lu, rien n'est enregistré.** » (contradiction
« non lu » / « le plan est lu »). APRÈS : la même phrase sans la partie en gras ; la raison reste dans `enregistrement.raison`.

### 4.3 `handler.ts` + `index.ts` — voie A de MOTEUR-SCANS-1, interrupteur ÉTEINT

AVANT : rien après `executerAnalyserPlan` ; `passerParLeMoteur` disait toujours « Plan trop lourd pour une lecture immédiate (…) ».

APRÈS (`handler.ts`, juste après l'analyse en ligne) :
```ts
  if (d.scansVersMoteur === true && fileMoteur && scanNonLuEnLigne(r, d.module.MOTIF_PLAN_SCANNE_HORS_LIGNE ?? MOTIF_PLAN_SCANNE_DEFAUT)) {
    if (corrige) return refus(422, 'corrections_plan_scanne', 'Ce plan scanné est lu par le service moteur : les corrections de la relecture ne peuvent pas encore y être enregistrées. Elles restent visibles dans la relecture ; rien n’est modifié.');
    const m = await passerParLeMoteur(fileMoteur, entree, RAISON_PLAN_SCANNE, projetId && projet ? projetId : null, courante);
    if (m.reponse) return m.reponse;
    r = m.resultat!;
    viaMoteur = m.suivi!;
  }
```
`passerParLeMoteur`, AVANT :
```ts
  const lourd = `Plan trop lourd pour une lecture immédiate (${raison})`;
  …Rien n’est lu ; réessayez plus tard ou envoyez un plan par niveau plus léger.`) };
```
APRÈS :
```ts
  const scan = raison === RAISON_PLAN_SCANNE;
  const lourd = scan ? 'Plan scanné (lecture complète par le service moteur)' : `Plan trop lourd pour une lecture immédiate (${raison})`;
  …Rien n’est lu ; réessayez plus tard ou ${scan ? 'déposez le plan en DXF ou en PDF issu du logiciel' : 'envoyez un plan par niveau plus léger'}.`) };
```
`DependancesImport` : `readonly scansVersMoteur?: boolean;` ajouté. `index.ts`, AVANT :
```ts
      moteurEnService: env('IMPORT_PLANS_SERVICE_MOTEUR') === 'actif',
```
APRÈS :
```ts
      moteurEnService: env('IMPORT_PLANS_SERVICE_MOTEUR') === 'actif',
      // LECTURE-SITE-2 (voie A de MOTEUR-SCANS-1) : option lue, jamais posée — scans non lus en ligne confiés au service moteur.
      scansVersMoteur: env('IMPORT_PLANS_SCANS_VERS_MOTEUR') === 'actif',
```

### 4.4 `src/spaces/copilot/plans-navigateur/lecturePlanCoeur.ts` (Worker du site)

AVANT :
```ts
  const plan = await d.paquet.analyserPlan([{ nom, octets: e.octets, mime: null }], { adresse: null, pdfjs, reponses });
```
APRÈS :
```ts
  // LECTURE-SITE-2 : `lectureRaster: false`, comme import-plans-v1 — le site n'a ni décodeur d'image ni OCR (lecture des scans
  // du Studio, LECTURE-PLANS-24) : un PDF scanné reçoit le motif « Plan scanné : … » au lieu d'une géométrie raster sans noms.
  const plan = await d.paquet.analyserPlan([{ nom, octets: e.octets, mime: null }], { adresse: null, pdfjs, reponses, lectureRaster: false });
```
(et l'en-tête du fichier, « Même appel que le serveur », cite `lectureRaster: false`.)

### 4.5 ESLint (commits séparés, comportement inchangé)

| Fichier | AVANT | APRÈS |
|---|---|---|
| `rendu/relecturePlan.ts` l. 48 | `.replace(/[<U+202F><U+00A0>]/g, ' ')` (caractères bruts) | `.replace(/[\u202f\u00a0]/g, ' ')` |
| `rendu/relecturePlan.ts` l. 179 | `if (d[id] === choix) { const { [id]: _retire, ...reste } = d; return reste; }` | même ligne, précédée de `// eslint-disable-next-line @typescript-eslint/no-unused-vars -- la clé est retirée par déstructuration (valeur ignorée)` |
| `rendu/rendrePagePlan.ts` l. 24 | `// @ts-ignore - import worker Vite (?worker), comme FoncierPluPage` | `// Import worker Vite (?worker), comme FoncierPluPage : typé par vite/client (module « *?worker »).` (tsc : 0 erreur sans lui) |
| `rendu/composants/RelecturePlan.tsx` l. 123 | `if (phase.etat !== 'attente' \|\| …) { setServeurVu(true); return; }` | même ligne, précédée de `// eslint-disable-next-line react-hooks/set-state-in-effect -- rien à chercher sur le serveur : drapeau posé une fois (serveurVu stoppe l'effet)` |
| `rendu/composants/RelecturePlan.tsx` l. 135 | `if (serveurVu && … && !LANCEES.has(cle)) void lancer();` | même ligne, précédée de `// eslint-disable-next-line react-hooks/set-state-in-effect -- lancement unique (LANCEES) d'un traitement asynchrone, voulu sans clic` |
| `_shared/plans/relecture.ts` l. 572 | `/(\d)[\s<U+00A0><U+202F>](?=\d{3}\b)/g` (caractères bruts) | `/(\d)[\s\u00a0\u202f](?=\d{3}\b)/g` |
| `_shared/plans/relectureTuiles.ts` l. 219 | `const { controles: _c, ...PROPRIETES_PAGE } = SCHEMA_REPONSE.properties;` | même ligne, précédée de `// eslint-disable-next-line @typescript-eslint/no-unused-vars -- « controles » retiré du schéma par déstructuration (valeur ignorée)` |

**Signalement demandé.** Les erreurs ESLint anciennes de `main` (4fec9857) :

| Fichier | `main` | `banque-integration-4` (9ab32e24) | `lecture-site-2` |
|---|---|---|---|
| `rendu/composants/RelecturePlan.tsx` | 2 (set-state-in-effect) | **2 (non corrigées)** | 0 |
| `rendu/relecturePlan.ts` | 2 (no-irregular-whitespace, no-unused-vars) | **2 (non corrigées)** | 0 |
| `rendu/rendrePagePlan.ts` | 1 (ban-ts-comment) | **1 (non corrigée)** | 0 |
| `rendu/reponseMission.ts` | **0** (déjà corrigée sur `main` par NETTOYAGE-LINT-1, b6eba284) | fichier absent (branche plus ancienne) | 0 (non touché) |

Contrairement à ce qu'annonçait la consigne, `banque-integration-4` ne corrige pas ces trois fichiers : ses commits ESLint
(da21e104, ddf0f243) portent sur DocumentsProjet.tsx, brochurePdf.ts, piecesDeclarees.ts et banqueMoteurFront1.test.ts. Aucune
autre branche du dépôt ne les corrige (`git log --all --full-history` sur ces chemins). Je les ai donc corrigées ici, en commit
séparé (1690475b). Si l'autre conversation les corrige aussi, le conflit sera limité à ces 5 lignes (garder l'une des deux versions).

## 5. Tests (VM Linux, Node 22.23 ; esbuild Linux 0.28.2 dans `/tmp` pour les .tsx ; aucune assertion existante modifiée)

Fonctions (Node + `deno-node.mjs`) :

| Fichier | Résultat |
|---|---|
| import-plans-v1 : import-plans-corrections 3, import-plans-moteur 4, import-plans 3, integration7-corrections-navigateur 2, lecture-integration-1 2, lecture-navigateur 7, lecture-plans-22 8, lecture-plans-22b 4 | **33/33** |
| **import-plans-v1/tests/lecture-site-2.test.ts (nouveau)** | **4/4** — motif exporté ; PDF scanné et PNG fictifs : `lectureRaster: false` relevé, motif dans le message, plus de « Non enregistré : … le plan est lu », carte valide « non-exploitable » avec motif (résumé + incertitude bloquante) ; outil `analyser_plan` du chat (`executerAnalyserPlanDistant`, fetch factice) : motif dans la sortie et carte transmise |
| **import-plans-v1/tests/lecture-site-2-scans-moteur.test.ts (nouveau)** | **3/3** — interrupteur absent / false / moteur pas en service : motif tel quel, file non sollicitée ; allumé : 422 `projet_requis` (« Plan scanné (lecture complète par le service moteur) »), 422 `corrections_plan_scanne`, EN FILE puis « toujours EN FILE » (même travail), résultat simulé relu et enregistré (« Plan lu par le service moteur (plan scanné). ») |
| relire-plan-v1 : corrections-planche-lourde 2, relire-plan-memoire 3, relire-plan-v2 4, relire-plan 7 | **16/16** |
| _shared/plans : relecture-v2 10, relecture 12 | **22/22** |
| copilot-chat/agent : outil-analyser-plan 6, plan-niveaux 3, implantation-limite 6 | **15/15** |

Site (`node --import ./scripts/crochets-tests.mjs --test`) :

| Fichier | Résultat |
|---|---|
| rendu : relecturePlan 6, relecturePlan16 4, relecturePlan2 7, cartePlanMasse 3, integration2 6 | **26/26** |
| rendu/composants : RelecturePlan 2, RelecturePlan16 2, RelecturePlan2 3 | **7/7** |
| **rendu/composants/CartePlanScanne.test.ts (nouveau)** | **1/1** — « Plan non exploitable — scan-rdc.pdf », motif affiché en incertitude bloquante, ni aperçu ni pièces |
| plans-navigateur : blocNiveauxPlan 2, capaciteAppareil 7, lecturePlanNavigateur 6, lecturePlans22 3, reponsesPlan 7 | **25/25** |
| **plans-navigateur/lectureSite2.test.ts (nouveau)** | **1/1** — `analyserPlan` reçoit `lectureRaster: false` |
| pieces-jointes : piecesJointesLogique 8, televersementTus 4 ; lib/copiesStudio/copiesStudio 3 (empreintes) | **15/15** |

Contrôle de taille (`node scripts/taille-fonction.mjs <f> --max 4000000`) :

| Fonction | `main` (paquet) | `lecture-site-2` |
|---|---|---|
| import-plans-v1 | paquet 3 012 543 o | **3 521 442 o = 3,521 Mo** (15 fichiers) — sous la marge 4 000 000 et la limite 5 242 880 |
| relire-plan-v1 | — | **175 909 o** (9 fichiers) |
| copilot-chat | non touchée (aucun fichier déployé de copilot-chat modifié ; seul `__outils__/tsc/deno-globals.d.ts`, outil de tsc) | — |

tsc ciblé :
- Fonctions (`tsconfig.index.json` étendu, hors dépôt : import-plans-v1/index.ts, relire-plan-v1/index.ts et tous leurs tests) :
  **0 erreur dans les fichiers de ce lot.** 2 erreurs PRÉEXISTANTES, hors périmètre : `import-plans-corrections.test.ts(66,7)`
  TS2741 `surfaceVueM2` manquant (identique sur `main`, type requis depuis RELECTURE-PLANS-2) ; `reponsesPlan.ts(55,79)` TS2307
  `@/lib/supabaseClient` (alias `@/` absent de cette configuration de fonctions, fichier du site non touché).
- Site (`tsconfig.app.json` étendu, hors dépôt : lecturePlanCoeur, lecturePlanPiece, piecesJointesLogique, televersement,
  CartePlanReconnu, RelecturePlan, relecturePlan, relecturePlanClient, relecturePlanDxf, rendrePagePlan + les 2 tests site
  nouveaux) : **0 erreur.**

ESLint ciblé (eslint 9.39.5 et greffons aux versions du dépôt, configuration du dépôt) : **0 erreur sur les 31 fichiers .ts/.tsx
différents de `main`** (dont les 4 fichiers signalés).

## 6. Décisions

- **D1 — une seule fusion** (`lecture-integration-site-1`), qui contient `lecture-plans-16`, `-22`, `-22b` ; pas de cherry-pick.
- **D2 — message « plan scanné » sans la phrase « Non enregistré : … le plan est lu »** quand le scan n'est pas lu (elle le
  contredisait) ; la raison reste dans `enregistrement`. Les autres plans non lus (DWG…) gardent la phrase d'avant.
- **D3 — Worker du site avec `lectureRaster: false`.** Le paquet LP-24 garde `analyserPlan` à `true` par défaut ; sans ce
  changement, une planche scannée LOURDE (> 10 Mo) lue sur l'appareil passerait par la géométrie raster SANS décodeur ni OCR
  (6 à 8 s par page, pièces sans noms), changement de comportement non annoncé. Réversible en une ligne quand le site aura la
  lecture des scans du Studio (`lectureScans.ts`).
- **D4 — voie A de MOTEUR-SCANS-1 codée, interrupteur ÉTEINT** (`IMPORT_PLANS_SCANS_VERS_MOTEUR`, jamais posé). Elle n'agit que
  si `IMPORT_PLANS_SERVICE_MOTEUR=actif` aussi (file moteur branchée). Corrections sur un scan : code distinct
  `corrections_plan_scanne` (le site ne lit pas les codes 422 ; message clair). Détection aussi dans `data.plan.resume`, car avec
  des corrections le paquet rend « Aucune correction n'a pu être appliquée… » sans le motif dans le message.
- **D5 — ESLint** : désactivations motivées plutôt que réécriture des effets React (aucun changement de comportement) ;
  `@ts-ignore` retiré plutôt que `@ts-expect-error` (il n'y a pas d'erreur à attendre : tsc le confirme).

## 7. Limites

1. Le chat de production, la base et l'API n'ont pas été appelés : tests sur faux clients, PDF / PNG FICTIFS.
2. Voie A : le diagnostic en ligne est refait à chaque redemande (≈ 1 s pour un scan, rien n'est lu) ; la voie B (orientation
   avant analyse, paquet du Studio) reste plus nette. Le « PC moteur » doit d'abord recevoir MOTEUR-SCANS-1 (journal Studio § 5).
3. La relecture visuelle d'un scan non lu n'apparaît pas (pas de niveau) : normal, rien à relire.
4. Les questions de la carte d'un scan non lu (« Avez-vous ce plan en DXF… ? », « À quelle échelle… ? ») viennent du paquet du
   Studio (`contratImage`) ; la question d'échelle n'a pas d'effet tant que le scan n'est pas lu (Studio / moteur).
5. Le `git fetch` vers le dépôt monté laisse un fichier `.git/objects/pack/pack-490fafea….keep` (suppression interdite dans le
   dossier monté) : non touché, comme demandé.
6. Les 2 erreurs tsc préexistantes du § 5 ne sont pas corrigées (hors périmètre).

## 8. Fonctions à déployer plus tard (rien n'est déployé par ce lot)

1. **`import-plans-v1`** (paquet LP-24, handler, index, dossierPdf, `_shared/plansNavigateur/contrat.ts`).
2. **`relire-plan-v1`** (relecture v2 de LP-16, `_shared/plans/relecture.ts`, `relectureTuiles.ts`).

Pas `copilot-chat`. Le front (Worker, relecture, carte) part avec la prochaine mise en production du site.
Options (secrets) à NE PAS poser sans décision : `IMPORT_PLANS_SCANS_VERS_MOTEUR=actif` (voie A),
`IMPORT_PLANS_SERVICE_MOTEUR=actif`, `RELECTURE_TUILES_ACTIVE` (LP-16).

## 9. Commandes PowerShell exactes (poste d'Albé ; votre copie de travail n'est pas touchée)

```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -10 lecture-site-2
git worktree add C:\Users\maigr\Dev\_wt-lecture-site-2 lecture-site-2
cd C:\Users\maigr\Dev\_wt-lecture-site-2
cmd /c mklink /J node_modules C:\Users\maigr\Dev\mimmoza-front-v2\node_modules

# Paquet : doit afficher 6B864ECCBE510F37A950DC19D8FEB8ABC14E61B3A963FD6671283A536D9AE4F6
(Get-FileHash supabase\functions\_shared\importPlans\importPlans.mjs -Algorithm SHA256).Hash

# Tests des fonctions
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test (Get-ChildItem supabase\functions\import-plans-v1\tests\*.test.ts).FullName
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test (Get-ChildItem supabase\functions\relire-plan-v1\tests\*.test.ts).FullName
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/plans/relecture.test.ts supabase/functions/_shared/plans/relecture-v2.test.ts supabase/functions/copilot-chat/agent/outil-analyser-plan.test.ts

# Tests du site (rendu de relecture et carte du chat, lecture sur l'appareil, empreintes)
node --import ./scripts/crochets-tests.mjs --test (Get-ChildItem src\spaces\copilot\rendu\relecturePlan*.test.ts).FullName (Get-ChildItem src\spaces\copilot\rendu\composants\*.test.ts).FullName (Get-ChildItem src\spaces\copilot\plans-navigateur\*.test.ts).FullName src/spaces/copilot/pieces-jointes/piecesJointesLogique.test.ts src/lib/copiesStudio/copiesStudio.test.ts

# Taille et ESLint ciblé
node scripts/taille-fonction.mjs import-plans-v1 --max 4000000
node scripts/taille-fonction.mjs relire-plan-v1 --max 4000000
npx eslint supabase/functions/import-plans-v1/handler.ts supabase/functions/import-plans-v1/index.ts src/spaces/copilot/plans-navigateur/lecturePlanCoeur.ts src/spaces/copilot/rendu/composants/RelecturePlan.tsx src/spaces/copilot/rendu/relecturePlan.ts src/spaces/copilot/rendu/rendrePagePlan.ts src/spaces/copilot/rendu/reponseMission.ts supabase/functions/_shared/plans/relecture.ts supabase/functions/_shared/plans/relectureTuiles.ts

# Retrait (la jonction d'abord : rmdir ne supprime que le lien, pas le node_modules du dépôt principal)
cd C:\Users\maigr\Dev\mimmoza-front-v2
cmd /c rmdir C:\Users\maigr\Dev\_wt-lecture-site-2\node_modules
git worktree remove C:\Users\maigr\Dev\_wt-lecture-site-2

# --- Déploiement (quand vous l'aurez décidé ; rien n'est déployé par ce lot) ---
# npx supabase functions deploy import-plans-v1 --project-ref fwvrqngbafqdaekbdfnm --yes
# npx supabase functions deploy relire-plan-v1 --project-ref fwvrqngbafqdaekbdfnm --yes
```

## 10. Récapitulatif pour Codex

```text
LECTURE-SITE-2 — dépôt mimmoza-front-v2, branche lecture-site-2 (partie de main 4fec9857), non poussée, non déployée.
1) Fusion de lecture-integration-site-1 (contient lecture-plans-16, -22, -22b et LECTURE-INTEGRATION-1) : aucun conflit
   (aucun fichier commun modifié par main depuis ab40fb50). lecture-plans-7..11, relecture-plans-1/2, lecture-reponses-1,
   mpp-integration-18 étaient déjà dans main.
2) Paquet supabase/functions/_shared/importPlans/importPlans.mjs = Studio lecture-plans-24 (aa9bec3), copié par
   mimmozia-studio/scripts/synchroniser-copies-site.mjs (1 fichier, 0 écart) ; 3 253 398 o ;
   sha256 6b864eccbe510f37a950dc19d8feb8abc14e61b3a963fd6671283a536d9ae4f6 (identique au paquet du Studio) ;
   docs/copies-studio/EMPREINTES.json commitStudio aa9bec3.
3) import-plans-v1/handler.ts : executerAnalyserPlan(..., { ..., lectureRaster: false }) ; constantes
   MOTIF_PLAN_SCANNE_DEFAUT ('Plan scanné : lecture complète dans le Studio ou par le service moteur.'), RAISON_PLAN_SCANNE,
   fonction scanNonLuEnLigne ; un scan non lu n'ajoute plus « Non enregistré : ... le plan est lu » au message.
   Voie A de MOTEUR-SCANS-1 (Studio 579f151) derrière DependancesImport.scansVersMoteur
   (index.ts : IMPORT_PLANS_SCANS_VERS_MOTEUR === 'actif', ÉTEINT ; exige aussi IMPORT_PLANS_SERVICE_MOTEUR=actif) :
   scan non lu → passerParLeMoteur(..., 'plan scanné', ...) avec libellé « Plan scanné (lecture complète par le service
   moteur) » ; sans projet 422 projet_requis ; corrections 422 corrections_plan_scanne ; résultat relu « Plan lu par le
   service moteur (plan scanné). ».
4) src/spaces/copilot/plans-navigateur/lecturePlanCoeur.ts : analyserPlan(..., lectureRaster: false) (pas d'OCR sur le site).
5) ESLint (commits séparés, sans changement de comportement) : RelecturePlan.tsx (2), relecturePlan.ts (2),
   rendrePagePlan.ts (1) — anciennes de main, NON corrigées dans banque-integration-4 ; reponseMission.ts déjà propre sur
   main ; _shared/plans/relecture.ts (1, ancienne), relectureTuiles.ts (1, arrivée avec LP-16).
6) Tests nouveaux : import-plans-v1/tests/lecture-site-2.test.ts (4), lecture-site-2-scans-moteur.test.ts (3),
   src/spaces/copilot/plans-navigateur/lectureSite2.test.ts (1), src/spaces/copilot/rendu/composants/CartePlanScanne.test.ts (1).
   Tous verts avec les suites import-plans-v1 (33), relire-plan-v1 (16), _shared/plans (22), outil analyser_plan, rendu de
   relecture (33), plans-navigateur, pièces jointes, empreintes. Aucune assertion existante modifiée par ce lot (celle
   d'integration7-corrections-navigateur vient de LECTURE-PLANS-22B, autorisée par Albé le 09/12).
7) Taille : import-plans-v1 3 521 442 o, relire-plan-v1 175 909 o (< 4 000 000). tsc ciblé : 0 erreur du lot
   (2 préexistantes hors périmètre). ESLint : 0 erreur sur les 31 fichiers modifiés.
8) À déployer plus tard : import-plans-v1, relire-plan-v1. Ne pas poser IMPORT_PLANS_SCANS_VERS_MOTEUR sans décision
   d'Albé et sans service moteur mis à jour (MOTEUR-SCANS-1).
```
