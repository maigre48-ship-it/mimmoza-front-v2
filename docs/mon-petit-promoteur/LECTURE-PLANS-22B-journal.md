# LECTURE-PLANS-22B — correctif de l'erreur 422 sur planche lourde (corrections de relecture)

Décision d'Albé du 09/12, 12 h 12 : appliquer le correctif décrit au § 4 de `LECTURE-PLANS-16-journal.md` et mettre à jour les DEUX assertions qui vérifiaient l'ancien refus. Aucune autre assertion ne change.
Rien n'est poussé ni déployé. Aucun appel payant (aucun appel à l'API d'Anthropic) : plans synthétiques, faux client en mémoire.

## 1. Branche et fusion

- Branche `lecture-plans-22b`, créée depuis `lecture-plans-22` (532ff033).
- Fusion de `lecture-plans-16` (17f99733) sans avance rapide (`git merge --no-ff`) : **aucun conflit** (commit de fusion 96e640fa). Base commune des deux branches : ab40fb50.
- Fichiers apportés par LP-16 : relecture v2 côté serveur (`relire-plan-v1/handler.ts`, `index.ts`, `_shared/plans/relecture.ts`, `relectureTuiles.ts`) et côté site (`RelecturePlan.tsx`, `relecturePlan.ts`, `relecturePlanClient.ts`, `relecturePlanDxf.ts`, `rendrePagePlan.ts`), tests et journal LP-16.

## 2. Correctif (`supabase/functions/import-plans-v1/handler.ts`)

Cause (LP-16 § 4) : avec des corrections, la lecture faite dans le navigateur était ignorée ; la planche lourde partait vers le service moteur, qui ne sait pas appliquer les corrections → 422 `corrections_planche_lourde`.

AVANT :
```ts
  if (versMoteur && corrige) {
    return refus(422, 'corrections_planche_lourde', 'Cette planche est lue par le service moteur : …');
  }
  if (!lu && versMoteur && !fileMoteur && orienter) {
    // LECTURE-PLANS-22 : service moteur non en service → refus explicite (pas de file sans fin, pas d'échec silencieux).
    return refus(422, 'planche_lourde', messagePlancheLourdeSansService(versMoteur));
  }
  if (lu) {
    const maintenant = (d.maintenant ?? (() => new Date()))().toISOString();
    r = await executerDepuisPlanReconnu(appliquerAdresse(lu.plan, entree.adresse), { … }, { … }, d.module as unknown as ModuleSuitePlan);
  } else if (versMoteur && fileMoteur) {
```
APRÈS :
```ts
  let luCorrige: LectureNavigateur | null = null;
  let planNav: Obj | null = lu ? appliquerAdresse(lu.plan, entree.adresse) : null;
  let corrNav: { appliquees: unknown[]; refusees: { raison?: string }[] } | null = null;
  if (versMoteur && corrige) {
    luCorrige = d.module.appliquerCorrections && !entree.pages ? await lectureNavigateurRecevable(corps, entree, d) : null;
    if (!luCorrige) {
      if (!fileMoteur && orienter) return refus(422, 'planche_lourde', messagePlancheLourdeSansService(versMoteur));
      return refus(422, 'corrections_planche_lourde', 'Cette planche est lue par le service moteur : …');
    }
    const c = d.module.appliquerCorrections!(appliquerAdresse(luCorrige.plan, entree.adresse), entree.corrections!, entree.relecture ?? {});
    planNav = c.plan;
    corrNav = { appliquees: c.appliquees, refusees: c.refusees };
  }
  if (!planNav && versMoteur && !fileMoteur && orienter) {
    // LECTURE-PLANS-22 : service moteur non en service → refus explicite (pas de file sans fin, pas d'échec silencieux).
    return refus(422, 'planche_lourde', messagePlancheLourdeSansService(versMoteur));
  }
  if (planNav && corrNav && !corrNav.appliquees.length) {
    // Même réponse que la voie du module : aucune correction applicable → rien n'est enregistré, la raison est dite.
    r = { status: 'partial', source: 'import-plans', message: `Aucune correction n’a pu être appliquée : <raisons>. Rien n’est enregistré.`, data: { plan, bloc, enregistre: false, corrections: { appliquees: [], refusees } } };
  } else if (planNav) {
    const maintenant = (d.maintenant ?? (() => new Date()))().toISOString();
    r = await executerDepuisPlanReconnu(planNav, { … }, { … }, d.module as unknown as ModuleSuitePlan);
    if (corrNav) r = { ...r, data: { ...(r.data ?? {}), corrections: corrNav } };
  } else if (versMoteur && fileMoteur) {
```
Plus :
- interface `ModuleImportPlans` : `appliquerCorrections?(plan, corrections, origine?)` (exporté par le paquet `importPlans.mjs`, non modifié) ;
- `data.lecture_navigateur` est aussi renseigné quand c'est la lecture navigateur reprise pour les corrections (`lu ?? luCorrige`) : la provenance est dite ;
- commentaires d'en-tête et d'INTEGRATION-7 complétés.

Différences avec le texte de LP-16 § 4 (cohérence avec LP-22) :
- planche lourde + corrections **sans** lecture navigateur recevable et service moteur **non en service** : refus `planche_lourde` avec le message clair de LP-22 (l'ancien message « Cette planche est lue par le service moteur » serait faux puisque le service n'est pas en service) ; service moteur en service : `corrections_planche_lourde`, inchangé ;
- avec `pages` (dossier lu page par page, LP-22), la lecture navigateur (planche entière) n'est pas reprise : le refus reste ;
- corrections inapplicables : la raison du paquet est citée (même phrase que `executerAnalyserPlan`) et le bloc du plan est rendu.

Les planches légères avec corrections gardent la voie d'INTEGRATION-7 (le serveur relit le PDF, `executerAnalyserPlan`) : test INTEGRATION-7 n° 1 inchangé et vert.

## 3. Assertions modifiées (Autorisation d'Albé du 09/12 12 h 12)

### 3.1 `supabase/functions/import-plans-v1/tests/integration7-corrections-navigateur.test.ts`, test 2

Titre AVANT : `INTEGRATION-7 — planche LOURDE + corrections + lecture navigateur : refus 422 inchangé, moteur non sollicité`
Titre APRÈS : `INTEGRATION-7 — planche LOURDE + corrections + lecture navigateur : corrections appliquées au plan lu dans le navigateur, moteur non sollicité`

AVANT :
```ts
  const n = deps(base, p, { pdf: lourde, moteur: f, lecture: await lectureNavigateur(lourde) });
  const correction = { niveauId: 'n0', texteLu: 'Cellier', justification: 'essai', pieceId: null, genre: 'piece_manquante', nom: 'Cellier' };
  …
  na.equal(r.status, 422, JSON.stringify(j).slice(0, 300));
  na.match(JSON.stringify(j), /corrections_planche_lourde/);
  na.equal(f.appels, 0, 'service moteur non sollicité');
```
APRÈS :
```ts
  const lecture = await lectureNavigateur(lourde);
  const n = deps(base, p, { pdf: lourde, moteur: f, lecture });
  const correction = { niveauId: JSON.parse(lecture).plan.niveaux[0].id, texteLu: 'Cellier', justification: 'essai', pieceId: null, genre: 'piece_manquante', nom: 'Cellier' };
  …
  na.equal(r.status, 200, JSON.stringify(j).slice(0, 300));
  na.equal(j.resultat.data.corrections.appliquees.length, 1, 'la correction est appliquée');
  na.equal(j.enregistrement.enregistre, true, 'nouvelle version enregistrée');
  na.equal(f.appels, 0, 'service moteur non sollicité');   // inchangée
```
Ligne par ligne :
- `na.equal(r.status, 422, …)` → `na.equal(r.status, 200, …)` ;
- `na.match(JSON.stringify(j), /corrections_planche_lourde/)` → remplacée par `appliquees.length === 1` et `enregistrement.enregistre === true` ;
- `na.equal(f.appels, 0, …)` : inchangée.
- Donnée de test (pas une assertion) : le niveau `'n0'` n'existe pas dans ce plan synthétique ; avec le correctif, la correction aurait été refusée (« niveau « n0 » absent de la lecture actuelle du plan »). Le niveau est désormais celui de la lecture navigateur, comme dans le test de reproduction LP-16.

### 3.2 `supabase/functions/relire-plan-v1/tests/corrections-planche-lourde.test.ts`, test 2

Titre AVANT : `422 : UNE correction sur une planche LOURDE est refusée alors que le plan lu dans le navigateur peut la recevoir`
Titre APRÈS : `LP-22B : UNE correction sur une planche LOURDE déjà lue dans le navigateur est appliquée à ce plan (plus de 422)`

AVANT :
```ts
  const r1 = await traiterImportPlans(requete({ …, corrections: [correction(1)] }), deps(…));
  const j1: any = await r1.json();
  na.equal(r1.status, 422); na.equal(j1.code, 'corrections_planche_lourde');
```
APRÈS :
```ts
  const r1 = await traiterImportPlans(requete({ …, corrections: [{ ...correction(1), niveauId: lecture.plan.niveaux[0].id }] }), deps(…));
  const j1: any = await r1.json();
  na.equal(r1.status, 200, JSON.stringify(j1).slice(0, 300));
  na.equal(j1.enregistrement.enregistre, true, JSON.stringify(j1.enregistrement).slice(0, 300));
  na.equal(j1.enregistrement.version.n, 3); // n° 1 : création du projet ; n° 2 : import sans correction (r0) ; n° 3 : version corrigée
  na.equal(j1.resultat.data.corrections.appliquees.length, 1);
  na.equal(f.appels, 0, 'service moteur non sollicité');
```
Ligne par ligne :
- `na.equal(r1.status, 422)` → `na.equal(r1.status, 200, …)` ;
- `na.equal(j1.code, 'corrections_planche_lourde')` → remplacée par : version enregistrée, numéro de version, 1 correction appliquée, service moteur non sollicité.
- Numéro de version : dans ce test, l'appel sans correction (`r0`, inchangé) enregistre déjà la version n° 2 ; la version corrigée est donc la n° **3**. La « version 2 enregistrée avec la correction » est vérifiée dans le nouveau test LP-22B n° 1 (projet neuf, un seul appel).
- Les autres assertions du fichier (test 1, `r0` 200, `appliquerCorrections` direct) sont inchangées.

## 4. Nouveau test (aucune assertion existante modifiée) : `import-plans-v1/tests/lecture-plans-22b.test.ts`

1. Service moteur NON en service : planche lourde (PDF > 10 Mo) lue dans le navigateur + 1 correction → 200, 1 correction appliquée, `lecture_navigateur` dit, version **n° 2** enregistrée, service moteur non sollicité.
2. Service moteur NON en service : planche lourde + correction SANS lecture navigateur → 422 `planche_lourde`, message de LP-22 (« n’est pas en service : rien n’est lu ni mis en attente », « Chrome ou Edge »).
3. Service moteur en service, SANS lecture navigateur → 422 `corrections_planche_lourde` (inchangé).
4. Lecture navigateur + correction inapplicable → `partial`, « Aucune correction n’a pu être appliquée : niveau « niveau-inexistant » … », rien n'est enregistré.

## 5. Tests exécutés (VM Linux, Node v22.23.5)

Serveur : `node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <fichier>`
Site : `ESBUILD_MODULE=<esbuild Linux> node --import ./scripts/crochets-tests.mjs --test <fichier>`

| Fichier | Résultat |
|---|---|
| import-plans-v1/tests/import-plans.test.ts | 3/3 |
| import-plans-v1/tests/import-plans-corrections.test.ts | 3/3 |
| import-plans-v1/tests/import-plans-moteur.test.ts | 4/4 |
| import-plans-v1/tests/integration7-corrections-navigateur.test.ts | 2/2 (test 2 modifié) |
| import-plans-v1/tests/lecture-navigateur.test.ts | 7/7 |
| import-plans-v1/tests/lecture-plans-22.test.ts | 8/8 |
| import-plans-v1/tests/lecture-plans-22b.test.ts (nouveau) | 4/4 |
| relire-plan-v1/tests/corrections-planche-lourde.test.ts | 2/2 (test 2 modifié) |
| relire-plan-v1/tests/relire-plan.test.ts | 7/7 |
| relire-plan-v1/tests/relire-plan-v2.test.ts | 4/4 |
| relire-plan-v1/tests/relire-plan-memoire.test.ts | 3/3 |
| _shared/plans/relecture-v2.test.ts | 10/10 |
| src/…/rendu/relecturePlan.test.ts | 6/6 |
| src/…/rendu/relecturePlan2.test.ts | 7/7 |
| src/…/rendu/relecturePlan16.test.ts | 4/4 |
| src/…/rendu/composants/RelecturePlan.test.ts | 2/2 |
| src/…/rendu/composants/RelecturePlan2.test.ts | 3/3 |
| src/…/rendu/composants/RelecturePlan16.test.ts | 2/2 |
| src/…/plans-navigateur/lecturePlans22.test.ts | 3/3 |
| src/…/plans-navigateur/lecturePlanNavigateur.test.ts | 6/6 |
| src/…/pieces-jointes/piecesJointesLogique.test.ts | 8/8 |

Avant mise à jour des assertions, INTEGRATION-7 test 2 échouait bien (200 au lieu de 422), comme annoncé par LP-16.

tsc (configuration `copilot-chat/__outils__/tsc/tsconfig.index.json`, fichiers : `import-plans-v1/index.ts`, `handler.ts`, `relire-plan-v1/index.ts`, `handler.ts`, les 3 fichiers de tests touchés) : aucune erreur dans les fichiers touchés. Une erreur PRÉEXISTANTE, hors de ce lot : `import-plans-v1/index.ts(80,39): Property 'getPage' does not exist on type '{ numPages: number; }'` (déclaration minimale de `npm:unpdf` dans `deno-globals.d.ts` ; `index.ts` n'est pas modifié par LP-22B).

Taille des sources téléversées (`scripts/taille-fonction.mjs`) : import-plans-v1 3 275 801 octets (15 fichiers) ; relire-plan-v1 175 909 octets (9 fichiers) ; sous la marge de 4 000 000.

## 6. Déploiement (à lancer par Albé, PowerShell, depuis `C:\Users\maigr\Dev\mimmoza-front-v2` sur la branche intégrée)

```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
node scripts/taille-fonction.mjs import-plans-v1 --max 4000000
npx supabase functions deploy import-plans-v1 --project-ref fwvrqngbafqdaekbdfnm --yes
node scripts/taille-fonction.mjs relire-plan-v1 --max 4000000
npx supabase functions deploy relire-plan-v1 --project-ref fwvrqngbafqdaekbdfnm --yes
```
`relire-plan-v1` : redéploiement dû à la relecture v2 apportée par la fusion de LP-16 (son code n'est pas modifié par LP-22B). Les fichiers du site apportés par LP-16 (relecture) et LP-22 partent avec la mise en production du site, gérée par l'autre conversation.

## Récapitulatif pour Codex

```
Projet Mimmoza (dépôt mimmoza-front-v2). Branche lecture-plans-22b = lecture-plans-22 (532ff033) + fusion --no-ff de lecture-plans-16 (17f99733), sans conflit, puis correctif du 422 sur planche lourde.
Problème : supabase/functions/import-plans-v1/handler.ts refusait (422 corrections_planche_lourde) les corrections de relecture sur une planche lourde (PDF > 10 Mo ou dessin > 512 Ko), car la lecture faite dans le navigateur était ignorée dès qu'il y avait des corrections, et le service moteur ne sait pas appliquer les corrections.
Correctif : si planche lourde + corrections validées (en-tête x-mimmoza-relecture: validee) et sans `pages`, le handler reprend la lecture navigateur recevable (lectureNavigateurRecevable, revalidée), applique les corrections avec appliquerCorrections du paquet importPlans.mjs (ajouté, facultatif, à l'interface ModuleImportPlans), puis executerDepuisPlanReconnu ; data.corrections et data.lecture_navigateur sont renseignés ; nouvelle version enregistrée (origine « utilisateur »). Aucune correction applicable → réponse partial, raison dite, rien enregistré. Sans lecture navigateur : refus 422 `planche_lourde` (message LP-22) si le service moteur n'est pas en service, sinon 422 `corrections_planche_lourde` (inchangé). Planche légère + corrections : voie inchangée (le serveur relit le PDF).
Tests modifiés (autorisation d'Albé du 09/12 12 h 12) : integration7-corrections-navigateur.test.ts test 2 (422 → 200 + 1 correction appliquée + version enregistrée ; niveauId pris de la lecture) ; relire-plan-v1/tests/corrections-planche-lourde.test.ts test 2 (422 → 200, version n° 3 enregistrée, 1 correction, moteur non sollicité). Nouveau : import-plans-v1/tests/lecture-plans-22b.test.ts (4 cas). Tous les tests import-plans-v1, relire-plan-v1 et front relecture/lecture plans verts.
À déployer : import-plans-v1 et relire-plan-v1 (node scripts/taille-fonction.mjs <fonction> --max 4000000 puis npx supabase functions deploy <fonction> --project-ref fwvrqngbafqdaekbdfnm --yes). Rien n'est poussé ni déployé.
```
