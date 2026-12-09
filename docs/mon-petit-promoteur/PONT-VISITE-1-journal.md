# PONT-VISITE-1 — Plan de visite validé transporté du Studio au site par le pont, commande « montrer-plan-visite » au chat, options de la chaîne allumées côté site (journal, 04–07/12/2026)

Deux branches neuves, même journal dans les deux :
- **Studio** `mimmozia-studio` : branche **`c2-pont-visite-1`** partie de **`c2-chaine-4` (`7c7bcd3`)**.
- **Site** `mimmoza-front-v2` : branche **`c2-pont-visite-1`** partie de **`c2-site-chaine-2` (`8e49ceb2`)**.

Travail fait dans des clones `--shared` de la VM (`/tmp/c2-pont-visite`, Studio en sparse-checkout, outils de test installés hors
dépôt, dossier supprimé à la fin), branches renvoyées par `git fetch` depuis chaque dépôt monté. Aucun push, aucun déploiement,
aucune migration écrite ni appliquée (celle du 04/12 l'était déjà), aucun secret, aucun paquet installé dans un dépôt, aucune
dépense. `supabase/functions/copilot-chat/**` : non touché (branchement décrit au § 6). Aucun test existant de mpp-integration-5
modifié. Non touchés (lots parallèles) : `baiesDuRendu`, plans/IFC, `paquetDessin.ts`, `unreal/**`, fixtures du worker,
`docs/copies-studio/**`. Le travail a été interrompu (limite d'usage, puis redémarrage de la VM qui a effacé `/tmp`) ; il a été
refait à l'identique depuis les bases le 07/12 (mêmes empreintes des copies du pont qu'avant l'interruption).

## 0. Décisions (prises sans question, lot validé par Albé le 04/12)

1. **Interrupteur allumé** : `CHAINE_RENDUS_OPTIONS_ACTIVES = true` (migration `c2_options_chaine_rendus` appliquée en production
   le 04/12 avec l'accord d'Albé). Le repli (un seul nouvel essai sans les clés de la chaîne si la base répond 22023) reste.
   Les deux tests c2 qui affirmaient « false » vérifient maintenant « true » et testent l'interrupteur éteint EXPLICITEMENT
   (paramètre `actif = false`), § 3.2.
2. **Transport = un fichier joint au compte rendu** de la commande `montrer-plan-visite` : `plan-visite-valide.json`
   (`NOM_FICHIER_PLAN_VISITE`, nouvelle constante du pont), contenu = `planVisitePourRendu()` du Studio (format
   `mimmozia.plan-visite-valide` v1). Le champ `fichiers` existait déjà dans le protocole (`FichierCompteRendu`) : **aucun
   changement de forme du protocole**, seulement une constante et une entrée de catalogue. Le plan voyage avec le compte rendu
   de cette commande seulement (pas avec « Lancer la visite avec ce plan », qui n'a pas de compte rendu vers le site).
3. **Le Studio ne joint le plan que s'il est valable** : aucun plan validé → rien de joint, dit ; dessin changé depuis la
   validation (empreinte du dessin différente) → rien, dit ; plan illisible (mêmes règles que la machine de rendu) → rien, dit ;
   version du plan ≠ version des plans d'architecte (règle CHAINE-1) → rien, dit. Sinon joint, avec « Plan de visite validé
   joint (N points de vue, départ : …) : la prochaine visite 360° lancée depuis le site l'utilisera. »
4. **Le site relit sans confiance** (`lirePlanVisitePourTravail`, règles du Studio + taille de la base), garde le plan **par
   conversation** (comme `memoireVersionPlans.ts`) et le **range dans la conversation** (trace `copilot_action_runs`
   `params.type = 'plan-visite'`, avec le plan nettoyé et le `requeteId`) pour le retrouver au rechargement. **Le dernier
   compte rendu « montrer-plan-visite » réussi décide** : s'il n'apporte pas de plan valable, le plan gardé est OUBLIÉ (jamais
   un plan périmé envoyé en silence). Le JSON n'est pas déposé comme document (transport, comme la variante de façade).
5. **`FilmVisitePanel`** passe le plan à `creerTravail(travail, { planVisite })` pour une **visite 360° seulement**, et la
   feuille « Visite 360° » dit ce qui partira (« Plan de visite validé dans le Studio : … ; la visite l'utilisera. » ou « Aucun
   plan de visite validé reçu du Studio : la visite calculera ses points de vue elle-même. »).
6. **Commande `montrer-plan-visite` au catalogue du chat** (`CATALOGUE_COMMANDES_CHAT`), lecture seule, sans confirmation,
   sans paramètre, `contrat: 'VISITE-3'` ; placée **juste après `lancer-visite`** (le test du site `bim16Chat` exige que les
   commandes BIM restent en fin de liste). Catalogue complet JSON regénéré par le script existant (176 commandes,
   `montrer-plan-visite` : `chat: true`, `contrat: "VISITE-3"`).
7. **Copies du site identiques à l'octet** : `pontCommandesStudio.ts` et `catalogueCommandesStudio.json` recopiés du Studio
   (SHA-256 `d3513e08…c57c1c` et `d2d8e76c…b5975`). **`docs/copies-studio/EMPREINTES.json` n'est PAS mis à jour** (fichier
   interdit à ce lot) : le test du site `copiesStudio.test.ts` (« chaque fichier a l'empreinte du manifeste ») échoue donc
   sur ces 2 copies tant que le manifeste n'est pas mis à jour — mise à jour exacte donnée au § 5.3. C'est le seul écart.
8. Le Studio ne peut joindre le plan que si la commande arrive **par son identifiant** (`commande.id`) ; une phrase libre
   rejouée (« montre le plan de la visite ») passe par l'exécution normale, sans pièce jointe. Le chat envoie des identifiants.

## 1. Chemin complet (après ce lot)

Studio « Lancer la visite avec ce plan » (garde `transport`) → chat du site : `studio_commande montrer-plan-visite` →
Studio `executerCommandeChat` : exécution (plan montré) puis `planVisiteDuStudio(scene)` → compte rendu + `plan-visite-valide.json`
→ site `recevoirCompteRendu` : `planVisiteDuFichier` → `noterPlanVisite(conversation, plan|null)` + trace « plan-visite » →
`FilmVisitePanel` (`usePlanVisite`) → `creerTravail(…, { planVisite })` → `optionsChaineRendu` : `options.plan_visite` (visite360,
version contrôlée ; autre version → refus avant création) → base (migration C2 : format v1, ≤ 64 Kio) → machine de rendu
(`worker/src/planVisiteValide.ts`, VISITE-3) → chaîne de calcul des panoramas (`--plan-valide`).

## 2. Nouveaux fichiers

| Dépôt | Fichier | Rôle |
|---|---|---|
| Studio | `src/ui/visite360/fichierPlanVisite.ts` | `planVisiteATransmettre` (pur : règles du § 0.3, phrases), `fichierPlanVisite` (pur : pièce jointe JSON), `planVisiteDuStudio(scene)` (lit le dernier plan validé, l'empreinte du dessin par `sourceDuDossier`, la version des plans ; ne lève jamais), `PHRASE_AUCUN_PLAN_VALIDE`, `PHRASE_PLAN_PERIME`. |
| Studio | `tests/pontVisite1.test.ts` | 6 tests vitest (§ 4.1). |
| Site | `src/lib/studio/chaineRendus/memoirePlanVisite.ts` | `planVisiteDuFichier`, `noterPlanVisite` / `planVisiteMemorise` / `oublierPlansVisite`, `planVisiteRetenu`, `tracePlanVisite`, `planVisiteDesTraces`, `lignePlanVisite`, `COMMANDE_PLAN_VISITE`, `TYPE_TRACE_PLAN_VISITE`. Pur hors mémoire du module. |
| Site | `src/spaces/copilot/studio3d/usePlanVisite.ts` | Crochet React : mémoire de la session, sinon traces de la conversation courante. |
| Site | `src/lib/studio/chaineRendus/pontVisite1.test.ts` | 6 tests `node:test` (§ 4.2). |
| les deux | `docs/mon-petit-promoteur/PONT-VISITE-1-journal.md` | Ce journal. |

## 3. Fichiers existants modifiés (AVANT → APRÈS)

### 3.1 Studio

**1. `src/core/echange/pontCommandesStudio.ts`** (3 endroits ; copie IDENTIQUE côté site, § 3.2-1)

a) En-tête — AVANT :
```ts
 *   Studio → site   : `commande.compte-rendu`  fait / échec / confirmation requise (+ fichiers, surfaces des plans)
```
APRÈS :
```ts
 *   Studio → site   : `commande.compte-rendu`  fait / échec / confirmation requise (+ fichiers, surfaces des plans ;
 *                                                PONT-VISITE-1 : plan de visite validé `NOM_FICHIER_PLAN_VISITE`)
```
b) Catalogue — AVANT :
```ts
  { id: 'lancer-visite', libelle: 'Lancer la visite temps réel', quoi: 'Prépare le bâtiment dans Unreal (PC de rendu) et ouvre la visite dans le Studio.', confirmation: true, params: {} },
  { id: 'produire-images', …
```
APRÈS :
```ts
  { id: 'lancer-visite', libelle: 'Lancer la visite temps réel', quoi: 'Prépare le bâtiment dans Unreal (PC de rendu) et ouvre la visite dans le Studio.', confirmation: true, params: {} },
  // PONT-VISITE-1 — plan de visite (VISITE-3), lecture seule ; le compte rendu joint le plan VALIDÉ (NOM_FICHIER_PLAN_VISITE).
  { id: 'montrer-plan-visite', libelle: 'Montrer le plan de la visite', contrat: 'VISITE-3', confirmation: false,
    quoi: 'Montre dans le Studio où seront les panoramas 360° de la visite (plan de repérage par niveau, départ, meubles pris en compte), calculé sur le bâtiment dessiné, sans rien rendre ni dépenser. Si un plan de visite a été validé dans le Studio et correspond au bâtiment dessiné, il est joint au compte rendu : la prochaine visite 360° lancée depuis le site l’utilisera.',
    params: {} },
  { id: 'produire-images', …
```
c) Après `interface FichierCompteRendu { … }` — AVANT :
```ts
  readonly taille: number;
}

export interface LigneSurface { readonly libelle: string; readonly m2: number }
```
APRÈS :
```ts
  readonly taille: number;
}

/**
 * PONT-VISITE-1 — fichier joint au compte rendu de `montrer-plan-visite` : le plan de visite VALIDÉ dans le Studio (JSON
 * `mimmozia.plan-visite-valide` v1). C'est un transport, pas un document : le site le relit sans confiance, le garde
 * pour la conversation et le joint à la prochaine visite 360° (`options.plan_visite`).
 */
export const NOM_FICHIER_PLAN_VISITE = 'plan-visite-valide.json';

export interface LigneSurface { readonly libelle: string; readonly m2: number }
```

**2. `src/core/echange/catalogueCommandesStudio.json`** : regénéré par `node scripts/generer-catalogue-commandes.mjs`
(176 commandes, empreinte `fnv1a32:2bde0238` inchangée). Seul changement, entrée `montrer-plan-visite` — AVANT :
```json
      "chat": false,
      "contrat": null
```
APRÈS :
```json
      "chat": true,
      "contrat": "VISITE-3"
```

**3. `src/ui/preparation/pontCommandesEcoute.ts`** (3 endroits)

a) `interface Executeur` — AVANT :
```ts
  fichiersBim?: (commande: …, captes: readonly FichierATelecharger[]) => Promise<FichierCompteRendu[]>;
}
```
APRÈS :
```ts
  fichiersBim?: (commande: …, captes: readonly FichierATelecharger[]) => Promise<FichierCompteRendu[]>;
  /** PONT-VISITE-1 — plan de visite VALIDÉ joint au compte rendu de `montrer-plan-visite`, et sa phrase ; injectable. */
  planVisite?: () => Promise<{ fichiers: FichierCompteRendu[]; phrase: string }>;
}
```
b) AVANT :
```ts
const executeurParDefaut = (): Executeur => ({
```
APRÈS :
```ts
const planVisiteParDefaut: NonNullable<Executeur['planVisite']> = async () => {
  try {
    const { planVisiteDuStudio } = await import('../visite360/fichierPlanVisite');
    return await planVisiteDuStudio(useStudioStore.getState().scene as never);
  } catch {
    return { fichiers: [], phrase: '' }; // module absent : le compte rendu part sans plan
  }
};
const executeurParDefaut = (): Executeur => ({
```
c) Fin de `executerCommandeChat` — AVANT :
```ts
  if (issue.ok && c.commande && capture) fichiers.push(...await (ex.fichiersBim ?? fichiersBimParDefaut)(c.commande, capture.fichiers()));
  return fin(issue.ok ? 'fait' : 'echec', texte, fichiers.length ? { fichiers } : {});
```
APRÈS :
```ts
  if (issue.ok && c.commande && capture) fichiers.push(...await (ex.fichiersBim ?? fichiersBimParDefaut)(c.commande, capture.fichiers()));
  // PONT-VISITE-1 : « montrer-plan-visite » réussie → plan de visite VALIDÉ joint s'il correspond au dessin ; dit dans tous les cas.
  if (issue.ok && c.commande?.id === 'montrer-plan-visite') {
    const pv = await (ex.planVisite ?? planVisiteParDefaut)();
    fichiers.push(...pv.fichiers);
    if (pv.phrase) return fin('fait', `${texte} ${pv.phrase}`.trim().slice(0, 2000), fichiers.length ? { fichiers } : {});
  }
  return fin(issue.ok ? 'fait' : 'echec', texte, fichiers.length ? { fichiers } : {});
```

### 3.2 Site

**1. `src/spaces/promoteur/shared/echangeStudio/pontCommandesStudio.ts`** et **`catalogueCommandesStudio.json`** : recopiés à
l'octet du Studio (mêmes AVANT/APRÈS que § 3.1-1 et 3.1-2 ; le catalogue du site passe de 175 à 176 commandes : il reçoit
aussi l'entrée `montrer-plan-visite` ajoutée par VISITE-3, qui n'avait pas été recopiée).

**2. `src/lib/studio/chaineRendus/optionsChaine.ts`** — AVANT :
```ts
 * n'est pas appliquée. À passer à true par Albé APRÈS l'application de cette migration (journal SITE-CHAINE-1, § 6).
 */
export const CHAINE_RENDUS_OPTIONS_ACTIVES = false;
```
APRÈS :
```ts
 * n'est pas appliquée. À passer à true par Albé APRÈS l'application de cette migration (journal SITE-CHAINE-1, § 6).
 * PONT-VISITE-1 (04/12/2026) : ALLUMÉ — migration `c2_options_chaine_rendus` appliquée en production le 04/12 avec
 * l'accord d'Albé (`version_plans`, `version_maquette`, `sequence_film`, `plan_visite`). Le repli sans ces clés reste
 * (base qui répondrait encore 22023). Retour arrière : remettre false AVANT tout retour arrière de la base.
 */
export const CHAINE_RENDUS_OPTIONS_ACTIVES = true;
```

**3. `src/lib/studio/chaineRendus/index.ts`** — AVANT :
```ts
export * from './planVisiteTravail.ts';
```
APRÈS :
```ts
export * from './planVisiteTravail.ts';
export * from './memoirePlanVisite.ts';
```

**4. `src/spaces/copilot/studio3d/pontCommandesSite.ts`** (3 endroits)

a) Imports — AVANT :
```ts
import { noterVersionPlans } from '../../../lib/studio/chaineRendus/memoireVersionPlans.ts';
```
APRÈS :
```ts
import { noterVersionPlans } from '../../../lib/studio/chaineRendus/memoireVersionPlans.ts';
// PONT-VISITE-1 : plan de visite validé joint par le Studio → relu sans confiance, gardé pour SA conversation (visite 360°).
import { COMMANDE_PLAN_VISITE, NOM_FICHIER_PLAN_VISITE, noterPlanVisite, planVisiteDuFichier, tracePlanVisite } from '../../../lib/studio/chaineRendus/memoirePlanVisite.ts';
import type { LecturePlanVisite } from '../../../lib/studio/chaineRendus/planVisiteTravail.ts';
```
b) Boucle des fichiers — AVANT :
```ts
    if (f.nom === NOM_FICHIER_VARIANTE) continue;
```
APRÈS :
```ts
    if (f.nom === NOM_FICHIER_VARIANTE) continue;
    // PONT-VISITE-1 : le plan de visite validé est aussi un transport (lu plus bas), pas un document à déposer.
    if (f.nom === NOM_FICHIER_PLAN_VISITE) continue;
```
c) Fin de `recevoirCompteRendu` — AVANT :
```ts
  if (c.commandeId === 'plans-architecte' && c.statut === 'fait') noterVersionPlans(conversationId, { … });
  const etat: EtatCommande = …;
  const suivi: SuiviCommande = { requeteId: c.requeteId, appelId: c.origine.appelId, libelle: c.libelle, etat, message: phraseCompteRendu(c), fichiers, surfaces: c.surfaces };
```
APRÈS :
```ts
  if (c.commandeId === 'plans-architecte' && c.statut === 'fait') noterVersionPlans(conversationId, { … });
  // PONT-VISITE-1 : « montrer-plan-visite » réussie → le plan validé joint (s'il y en a un) est relu sans confiance, gardé
  // pour la conversation et rangé dans la conversation ; sans plan valable, le plan gardé est oublié (le dernier décide).
  let notePlan = '';
  if (c.commandeId === COMMANDE_PLAN_VISITE && c.statut === 'fait') {
    let lu: LecturePlanVisite | null = null;
    for (const f of c.fichiers) lu = lu ?? planVisiteDuFichier({ nom: f.nom, octets: f.octets ?? null });
    const plan = lu?.ok ? lu.plan : null;
    noterPlanVisite(conversationId, plan);
    if (plan && messageId) deps.ranger(tracePlanVisite(plan, messageId, c.requeteId, new Date(c.termineLe || Date.now()).toISOString()), conversationId);
    if (lu && !lu.ok) notePlan = ` ${lu.raison} La visite calculera ses points de vue elle-même.`;
  }
  const etat: EtatCommande = …;
  const suivi: SuiviCommande = { requeteId: c.requeteId, appelId: c.origine.appelId, libelle: c.libelle, etat, message: `${phraseCompteRendu(c)}${notePlan}`, fichiers, surfaces: c.surfaces };
```

**5. `src/spaces/copilot/studio3d/FilmVisitePanel.tsx`** (4 endroits)

a) AVANT :
```tsx
import { LigneVersionPlans } from './LigneVersionPlans';
```
APRÈS :
```tsx
import { LigneVersionPlans } from './LigneVersionPlans';
// PONT-VISITE-1 : plan de visite validé dans le Studio (reçu par le pont) joint à la visite 360° et montré avant le lancement.
import { usePlanVisite } from './usePlanVisite';
import { lignePlanVisite, planVisiteMemorise, planVisiteRetenu } from '@/lib/studio/chaineRendus/memoirePlanVisite';
```
b) AVANT :
```tsx
  const habillage = useHabillageProjet();
```
APRÈS :
```tsx
  const habillage = useHabillageProjet();
  const planVisite = usePlanVisite(conversationId);
```
c) AVANT :
```tsx
      const r = await creerTravail({ ...avecDessin.travail, fiche: ficheAvecHabillage(avecDessin.travail.fiche, habillage) });
```
APRÈS :
```tsx
      // PONT-VISITE-1 : visite 360° → plan de visite validé dans le Studio (le plus récent reçu), relu sans confiance par creerTravail.
      const r = await creerTravail({ ...avecDessin.travail, fiche: ficheAvecHabillage(avecDessin.travail.fiche, habillage) },
        type === 'visite360' ? { planVisite: planVisiteRetenu(planVisiteMemorise(conversationId), planVisite) } : {});
```
d) AVANT :
```tsx
          <LigneVersionPlans conversationId={conversationId} type={feuille} className="mzia-rendu__estimation" />
```
APRÈS :
```tsx
          <LigneVersionPlans conversationId={conversationId} type={feuille} className="mzia-rendu__estimation" />
          {feuille === 'visite360' && <p className="mzia-rendu__estimation" role="note">{lignePlanVisite(planVisite)}</p>}
```

**6. Tests c2 adaptés à l'interrupteur allumé** (tests des lots SITE-CHAINE-1/2, pas de mpp-integration-5)

`src/lib/studio/chaineRendus/siteChaine1.test.ts`, test 6 — AVANT :
```ts
  assert.equal(CHAINE_RENDUS_OPTIONS_ACTIVES, false, 'éteint tant que la migration n’est pas appliquée');
  …
  const eteint = optionsDuTravailChaine('film', 'conv-1', options);
```
APRÈS :
```ts
  // PONT-VISITE-1 : allumé (migration c2_options_chaine_rendus appliquée le 04/12) ; l'interrupteur éteint est vérifié explicitement.
  assert.equal(CHAINE_RENDUS_OPTIONS_ACTIVES, true, 'allumé : migration des options de la chaîne appliquée');
  …
  const eteint = optionsDuTravailChaine('film', 'conv-1', options, {}, false);
```
`src/lib/studio/chaineRendus/siteChaine2.test.ts`, test 5 — AVANT :
```ts
  assert.equal(CHAINE_RENDUS_OPTIONS_ACTIVES, false, 'la base refuse ces clés tant que la migration C2 n’est pas appliquée');
  …
  const eteint = optionsDuTravailChaine('visite360', 'conv-c2', options, { planVisite: copie(PLAN), versionPlans: A });
```
APRÈS :
```ts
  // PONT-VISITE-1 : allumé (migration C2 appliquée le 04/12) ; l'interrupteur éteint est vérifié explicitement.
  assert.equal(CHAINE_RENDUS_OPTIONS_ACTIVES, true, 'allumé : la base accepte ces clés depuis la migration C2');
  …
  const eteint = optionsDuTravailChaine('visite360', 'conv-c2', options, { planVisite: copie(PLAN), versionPlans: A }, false);
```

## 4. Tests (VM Linux, Node 22.23.5 ; vitest 2.1.9 / jsdom 25.0.1 / esbuild 0.28.2 installés HORS dépôt)

### 4.1 Studio (vitest ; le site de ce lot posé à côté sous le nom `mimmoza-front-v2`)
| Fichier | AVANT (c2-chaine-4) | APRÈS |
|---|---|---|
| `pontVisite1.test.ts` (nouveau) | — | **6/6** (catalogue ; règles du plan joint ; fichier relu à l'identique ; état réel du Studio : maison à tourelle validée → joint, autre version des plans → non, immeuble → périmé ; exécution par le pont ; **site à côté : copies du pont et du catalogue identiques à l'octet, plan du Studio accepté par `planVisiteDuFichier` du site**) |
| `commandesRegistre`, `commandesReconnaissance`, `bim17Catalogue`, `vis45ChatUnique` | 171/171 | **171/171** |
| `visite3PlanValide`, `visite3Meubles`, `visite3Commande` | 18/18 | **18/18** |
| `chaine4Branchements` | 8/8 | **8/8** |
| `bimCommandes` (format EXACT du site, lit la copie du site posée à côté) | 7/7 | **7/7** |
| `bimCommandesRegistre`, `bim10PontFichiers`, `vis85BranchementsStudio`, `vis54…`, `vis67…`, `vis83Configurateur`, `vis83Variantes`, `vis88PlaquetteCommande`, `productionCommandes` | verts | **verts** (29 + 14 + 3 + 9) |
| `bim16Chat` | 8/8 (avant l'interruption, mêmes fichiers) | 8/8 avant l'interruption ; après reprise : > 90 s, non relancé |
| `vis89Finitions` | **échoue déjà sur la base** (`COMMANDES_CONFIGURATEUR is not iterable`, import circulaire du registre) | identique (non lié à ce lot) |
| `atelierVisiteCommandes` | non lancé (> 90 s dans la VM) | non lancé |

### 4.2 Site (`npm test` = `node --test` des 209 fichiers, lancé par lots dans la VM)
- `pontVisite1.test.ts` (nouveau) : **6/6** ; `siteChaine1` 8/8 et `siteChaine2` 7/7 (adaptés, § 3.2-6) ; `bim16Chat`, `bim17Agent`,
  `varianteFacade`, `vis45ChatUnique` : verts.
- **Suite complète : 207 fichiers sur 209 lancés, 1 514 tests, 1 505 réussis, 2 échecs, 7 ignorés.**
  - Échec 1 (attendu, § 0.7) : `src/lib/copiesStudio/copiesStudio.test.ts` › « chaque fichier a l'empreinte du manifeste » :
    `pontCommandesStudio.ts` et `catalogueCommandesStudio.json` « modifié hors du Studio » tant que
    `docs/copies-studio/EMPREINTES.json` n'est pas mis à jour (§ 5.3).
  - Échec 2 (intermittent connu, hors lot, déjà signalé par SITE-CHAINE-2) : `dossierClient.test.ts` › « PDF complet … AUCUN
    fournisseur tiers » dans un lot ; **21/21 relancé seul**.
  - Ignorés : les mêmes conditions d'environnement que SITE-CHAINE-2 (marqués d'avance, jsdom absent, Studio absent à côté).
  - Non lancés dans la VM (> 85 s par appel, aucun lien avec ce lot) : `conceptionLogique.test.ts`, `responseExport.test.ts`.
- **Deno (non lancé, pas de Deno dans la VM)** : `supabase/functions/_shared/registre/registre.test.ts` affirme
  `r.taille === 175` (catalogue complet) : il trouvera **176** (entrée VISITE-3 désormais recopiée). Test existant non modifié
  (consigne) : à mettre à jour par le lot qui possède le registre (`175 → 176`), ou à relancer pour le constater.
- `tsc` : non lancé dans la VM (plus de 3 min sur le graphe des imports, au-delà de la durée d'un appel). Les fichiers ont été
  chargés par esbuild/vitest sans erreur ; **`npx tsc --noEmit -p tsconfig.app.json` (site) et `npx tsc -b` (Studio) à lancer
  sous Windows** (§ 7).

## 5. Ce qui reste

### 5.1 Branchement copilot-chat (fichiers réservés — NON écrits ici)
Fichier `supabase/functions/copilot-chat/agent/studio.ts` (en plus du § 7 de SITE-CHAINE-1) :
1. **Commande au chat** : rien à écrire. `agent/studio-commandes.ts` lit `CATALOGUE_COMMANDES_CHAT` de la copie du site : au
   prochain déploiement, `montrer-plan-visite` est dans l'énumération de l'outil (lecture seule, sans confirmation).
2. **Dépôt** (interface `DepotStudio` près de `typeRenduAutorise`, implémentation près de `habillageTraces`) : ajouter
   `tracesPlanVisite(userId, conversationId)` qui lit `copilot_action_runs`
   `select('message, params, created_at').eq('user_id', userId).eq('conversation_id', conversationId).eq('params->>origine', 'studio').eq('params->>commande', 'montrer-plan-visite')`
   `.order('created_at', { ascending: false }).limit(20)` et rend `{ message, params, createdAt: created_at }[]` (null en cas
   d'erreur). Les DEUX traces y sont : le compte rendu (`type: 'compte-rendu'`) et le plan (`type: 'plan-visite'`, même `requeteId`).
3. **`lancerRendu`**, dans le bloc SITE-CHAINE-1 (§ 7 de son journal), pour une visite 360° :
   ```ts
   import { planVisiteDesTraces } from '../../../../src/lib/studio/chaineRendus/memoirePlanVisite.ts';
   const planVisite = j.t === 'visite360' ? planVisiteDesTraces((await env.depot.tracesPlanVisite(uid, j.c)) ?? []) ?? null : null;
   const ch = optionsChaineRendu({ type: j.t, versionPlans: vp, sequence: sequenceDuFilm ?? null, planVisite });
   if (!ch.ok) return erreur(`${ch.message} RIEN N’A ÉTÉ LANCÉ.`); // plan d'une autre version : refus avant création
   ```
   et, dans le `catch` de repli, retirer aussi `plan_visite` (`sansOptionsChaine` le fait déjà : `CLES_CHAINE` le contient).
4. Relayer `ch.notes` (ex. « Plan de visite validé sans version du projet : version non vérifiée. ») dans le message de résultat.

### 5.2 Autres
- Essai réel sur le PC : valider un plan dans le Studio, « montre le plan de la visite » depuis le chat du site, vérifier la
  ligne de la feuille Visite 360°, lancer, puis lire `options.plan_visite` du travail et `visite.json › planValide` côté rendu.
- « Relancer » une visite en échec repart avec ses anciennes options ; si elles contenaient un `plan_visite`, le plan
  actuel le remplace, et s'il n'y a plus de plan, l'ancien reste dans les options (comportement hérité de SITE-CHAINE-1 pour
  `version_plans`) : à décider (retirer les clés de la chaîne avant une relance ?).
- Compte rendu resté en attente (onglet du chat fermé) : il est gardé SANS octets (règle du pont) → le site dit « fichier
  vide » et n'a pas de plan ; il suffit de redemander « montre le plan de la visite ».
- Test Deno du registre (175 → 176) et `tsc` complets (§ 4.2).

### 5.3 Manifeste des copies (fichier interdit à ce lot) — mise à jour exacte à faire
`docs/copies-studio/EMPREINTES.json` (site), deux entrées, `sha256Source` ET `sha256Cible` :
- `src/spaces/promoteur/shared/echangeStudio/catalogueCommandesStudio.json` :
  AVANT `a75d5c09797b43b1188c55349ca18863e412bd9664d736e0db17b8b0abdcf7b8` →
  APRÈS `d2d8e76c535fa0641e43c89d6052a724f01cdbec0904d3986b2e0ce6a47b5975`
- `src/spaces/promoteur/shared/echangeStudio/pontCommandesStudio.ts` :
  AVANT `e322f01850a4a64158ca0c117bf2b0aa571f0f8c29271fb4d697726d3d63ad63` →
  APRÈS `d3513e089d86cb26e56ab218f50361ab0d0f28e8249af1babf64edfbf8c57c1c`
(Ou, depuis le Studio de cette branche : `node scripts/synchroniser-copies-site.mjs <site> --verifier` pour voir les écarts,
puis le script sans `--verifier` — attention, il recopie TOUTES les copies du Studio vers le site.)

## 7. Vérifier sous Windows (PowerShell)

```powershell
# --- Studio ---
cd C:\Users\maigr\Dev\mimmozia-studio
git log --oneline -3 c2-pont-visite-1
git diff --stat c2-chaine-4 c2-pont-visite-1
$s = Join-Path $env:TEMP "studio-pont-visite"
git worktree add --detach $s c2-pont-visite-1
New-Item -ItemType Junction -Path (Join-Path $s "node_modules") -Target (Join-Path (Get-Location) "node_modules") | Out-Null
# --- Site (posé À CÔTÉ du Studio temporaire, sous le nom attendu par les tests croisés) ---
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -3 c2-pont-visite-1
git diff --stat c2-site-chaine-2 c2-pont-visite-1
$w = Join-Path $env:TEMP "mimmoza-front-v2"
git worktree add --detach $w c2-pont-visite-1
New-Item -ItemType Junction -Path (Join-Path $w "node_modules") -Target (Join-Path (Get-Location) "node_modules") | Out-Null
cd $w
node --import ./scripts/crochets-tests.mjs --test src/lib/studio/chaineRendus/pontVisite1.test.ts src/lib/studio/chaineRendus/siteChaine1.test.ts src/lib/studio/chaineRendus/siteChaine2.test.ts
npm test
npx tsc --noEmit -p tsconfig.app.json
cd $s
npx vitest run tests/pontVisite1.test.ts tests/commandesRegistre.test.ts tests/commandesReconnaissance.test.ts tests/bim17Catalogue.test.ts tests/vis45ChatUnique.test.ts tests/bimCommandes.test.ts
npx vitest run tests/visite3PlanValide.test.ts tests/visite3Meubles.test.ts tests/visite3Commande.test.ts tests/chaine4Branchements.test.ts tests/bim16Chat.test.ts
npx tsc -b
# --- Retrait : les jonctions d'abord (rmdir retire le lien, pas les node_modules), puis les copies temporaires ---
cd C:\Users\maigr\Dev\mimmozia-studio
cmd /c rmdir (Join-Path $s "node_modules")
git worktree remove --force $s
cd C:\Users\maigr\Dev\mimmoza-front-v2
cmd /c rmdir (Join-Path $w "node_modules")
git worktree remove --force $w
```

## 8. Avancement honnête
Le plan de visite validé dans le Studio **peut maintenant arriver jusqu'au site** (pont, commande du chat, relecture sans
confiance, mémoire par conversation, trace relue au rechargement) et **partir avec une visite 360° lancée depuis l'Espace 3D**
(interrupteur allumé, base prête). Testé des deux côtés, y compris le passage Studio → site sur une maquette synthétique. Reste :
le branchement du chat serveur (§ 5.1, réservé), la mise à jour du manifeste des copies (§ 5.3, interdit à ce lot — sans elle
`copiesStudio.test.ts` reste rouge), le test Deno du registre (175 → 176), `tsc` sous Windows et un essai réel sur le PC.
Estimation de la chaîne « plans → visite publiée » : ~85 % (contre ~80 % après VISITE-3).

## 9. Récapitulatif pour Codex

```
CONTEXTE : Mimmoza (React/Vite + Supabase, C:\Users\maigr\Dev\mimmoza-front-v2) et MimmozIA Studio (C:\Users\maigr\Dev\mimmozia-studio).
Le pont des commandes chat → Studio (protocole mimmoza-commandes-studio, BroadcastChannel) est une COPIE IDENTIQUE :
Studio src/core/echange/pontCommandesStudio.ts + catalogueCommandesStudio.json ; site src/spaces/promoteur/shared/echangeStudio/ (mêmes noms).
Branches : Studio c2-pont-visite-1 (depuis c2-chaine-4 7c7bcd3) ; site c2-pont-visite-1 (depuis c2-site-chaine-2 8e49ceb2).
La migration c2_options_chaine_rendus (options version_plans, version_maquette, sequence_film, plan_visite) est APPLIQUÉE en prod depuis le 04/12.

FAIT (PONT-VISITE-1) :
1. Pont : CATALOGUE_COMMANDES_CHAT + 'montrer-plan-visite' (après 'lancer-visite', lecture seule, confirmation false, params {},
   contrat 'VISITE-3') ; constante NOM_FICHIER_PLAN_VISITE = 'plan-visite-valide.json'. Catalogue complet JSON regénéré
   (node scripts/generer-catalogue-commandes.mjs : 176 commandes, montrer-plan-visite chat true). Copies site identiques à l'octet.
2. Studio : src/ui/visite360/fichierPlanVisite.ts — planVisiteATransmettre({valide, empreinteActuelle, versionPlans}) : joint le
   dernier plan validé (planVisitePourRendu, format mimmozia.plan-visite-valide v1) seulement si même empreinte du dessin, lisible
   (lirePlanValide) et même version que les plans (controleVersionPlanValide) ; sinon rien, avec une phrase. fichierPlanVisite(plan)
   = pièce jointe JSON ; planVisiteDuStudio(scene). src/ui/preparation/pontCommandesEcoute.ts › executerCommandeChat : pour
   'montrer-plan-visite' réussie, ajoute le fichier et la phrase (Executeur.planVisite injectable).
3. Site : src/lib/studio/chaineRendus/memoirePlanVisite.ts — planVisiteDuFichier (lecture sans confiance via lirePlanVisitePourTravail),
   noterPlanVisite / planVisiteMemorise (par conversation ; null = oublié), planVisiteRetenu, tracePlanVisite (trace copilot_action_runs
   params {origine:'studio', type:'plan-visite', commande:'montrer-plan-visite', requeteId, planVisite}), planVisiteDesTraces (dernier
   compte rendu réussi décide), lignePlanVisite. pontCommandesSite.ts › recevoirCompteRendu : fichier non déposé, plan noté + trace,
   raison dite si refusé. usePlanVisite.ts (crochet). FilmVisitePanel.tsx : creerTravail(…, type==='visite360' ? { planVisite } : {})
   + ligne « Plan de visite validé dans le Studio … » sur la feuille Visite 360°.
4. Site : CHAINE_RENDUS_OPTIONS_ACTIVES = true (optionsChaine.ts) ; tests c2 siteChaine1 (6) et siteChaine2 (5) : « true » + éteint testé
   avec actif=false. Repli sans clés (22023) conservé.
TESTS : Studio tests/pontVisite1.test.ts 6/6 (+ non-régression commandesRegistre/Reconnaissance, bim17Catalogue, vis45, visite3*, chaine4,
bimCommandes : verts ; vis89Finitions échoue déjà sur la base). Site src/lib/studio/chaineRendus/pontVisite1.test.ts 6/6 ; npm test :
207/209 fichiers, 1514 tests, 2 échecs : copiesStudio (manifeste à mettre à jour, voir À FAIRE 1) et dossierClient intermittent (vert seul).
À FAIRE :
1. docs/copies-studio/EMPREINTES.json (site) : catalogueCommandesStudio.json a75d5c09…b7b8 → d2d8e76c535fa0641e43c89d6052a724f01cdbec0904d3986b2e0ce6a47b5975 ;
   pontCommandesStudio.ts e322f018…3d63ad63 → d3513e089d86cb26e56ab218f50361ab0d0f28e8249af1babf64edfbf8c57c1c (sha256Source et sha256Cible).
2. supabase/functions/copilot-chat/agent/studio.ts : dépôt tracesPlanVisite(userId, conversationId) (copilot_action_runs, params->>origine='studio',
   params->>commande='montrer-plan-visite') ; dans lancerRendu, visite360 : planVisite = planVisiteDesTraces(traces) ?? null, passé à
   optionsChaineRendu({ …, planVisite }) ; refus si !ch.ok ; notes relayées. La commande est déjà exposée au chat par studio-commandes.ts.
3. supabase/functions/_shared/registre/registre.test.ts (Deno) attend 175 commandes : il y en a 176.
4. tsc (site : npx tsc --noEmit -p tsconfig.app.json ; Studio : npx tsc -b) et essai réel sur le PC.
RÈGLES : jamais de donnée inventée, jamais le mot « conforme », textes utilisateur en français sans nom d'outil interne, aucun test existant
de mpp-integration-5 modifié, aucune dépense, pas de push ni de déploiement, aucune migration sans l'accord d'Albé.
```
