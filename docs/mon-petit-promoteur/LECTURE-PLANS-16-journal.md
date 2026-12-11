# LECTURE-PLANS-16 — Relecture v2 des plans (journal)

Branche : `lecture-plans-16`, créée depuis `mpp-integration-17` (ab40fb50). Rien n'est poussé ni déployé.
Origine : écart n° 5 de `_mimmoza-agents/lecture-audit-2/AUDIT-LECTURE-2.md`. La relecture Sonnet ne lisait que les noms et les surfaces des pièces. Elle ignorait les DXF. Elle ne jugeait ni le type de feuille, ni les niveaux, ni les cotes, ni les ouvertures. Elle envoyait la page entière en 1 568 px. Les corrections d'une planche lourde étaient refusées (422).

## 0. Décision d'Albé (09/12, 10 h 30)

> « On fait ce qui coûte le moins. »

Ce que cela change dans ce lot :
- la **relecture par tuiles** est écrite et testée, mais **désactivée** : `RELECTURE_PAR_TUILES_ACTIVE = false` côté site, et le serveur la refuse (403 `tuiles_desactivees`) sans le secret `RELECTURE_TUILES_ACTIVE=1`, qui n'est pas posé ;
- la **relecture des DXF** est écrite et testée, mais **désactivée** : `RELECTURE_DXF_ACTIVE = false`. Chaque DXF importé ajouterait une relecture débitée ;
- les **questions élargies** passent dans le **même appel** qu'aujourd'hui. Le surcoût a été mesuré (§ 2) puis réduit : la question la plus chère, les ouvertures douteuses, est ramenée de 30 à 5 réponses au plus.

## 1. AVANT → APRÈS

| Sujet | AVANT | APRÈS |
|---|---|---|
| Questions posées | Nom et surface de chaque pièce | Les mêmes, **plus** un bloc `controles` dans le **même appel** : type de feuille, niveaux écrits sur la page, présence de cotes, ouvertures douteuses (5 au plus) |
| Validation | Texte recopié de l'image exigé pour un nom ou une surface | Même règle pour les contrôles. Le type de feuille doit figurer dans le titre recopié : « PLAN DE MASSE » ne peut pas passer pour un plan de niveau. Un niveau doit être recopié **et** reconnaissable (`rangNiveau` : RDC = 0, R+1 = 1, Sous-sol = -1…). « Cotes présentes » exige une cote recopiée contenant un nombre. Une absence de cotes doit être justifiée. Une ouverture doit viser une pièce connue. Tout le reste est **rejeté**, raison dans `rejetees` |
| Décisions | — | Les **alertes sont décidées par le code** (`decisionsControles`), jamais écrites par le modèle : feuille de façade, coupe ou plan de masse alors que des pièces ont été lues ; niveau écrit ≠ niveau retenu ; plus de niveaux sur la page que dans la carte ; cotes présentes sans échelle établie ; ouvertures signalées alors que la lecture n'en a vu aucune |
| Affichage | Corrections pièce par pièce | En plus : bloc « Contrôles de la page », avec le texte lu, et alertes « À vérifier : … » |
| Compatibilité | — | Une réponse sans `controles` reste valide (relectures déjà en mémoire). Le `contexte` (niveaux de la carte, format) n'entre **pas** dans l'empreinte : une page déjà relue n'est **jamais refacturée** |
| Résolution | Page entière, côté long 1 568 px. Sur A0 avec Sonnet 4.6 : l'API réduit l'image à ~1 318 px, soit **1,09 px/mm** (texte de 2,5 mm ≈ 3 px) | Inchangée par défaut. Option tuiles : **4 px/mm** (texte de 2,5 mm = 10 px) |
| DXF | « Pas d'image, pas de relecture » | Option : image tirée des **propres entités** du DXF (traits, arcs, textes lus par `preparerDxf` du paquet). Échelle choisie pour que les petits textes fassent ~10 px |
| 422 sur planche lourde | Refus | **Cause trouvée et reproduite** (§ 4). Le correctif est prêt et vérifié, mais il touche `import-plans-v1` (hors périmètre) et contredit une assertion existante : **décision d'Albé** |

### Pourquoi le DXF n'est pas relu sur l'aperçu SVG de la carte
`apercuSvg` du paquet dessine la **reconnaissance** : contours, noms et surfaces que la lecture a retenus. Le relire reviendrait à faire confirmer la lecture par elle-même. Le garde-fou « texte recopié » accepterait alors nos propres valeurs. On dessine donc les entités du fichier lui-même (`relecturePlanDxf.ts`). DWG : pas de rendu, le paquet ne fait qu'un diagnostic (`diagnosticDwg`). Il reste non relu.

## 2. Coût en jetons par page — AVANT / APRÈS

Barème du dépôt : `debitRelecture` = tarif du modèle (`_shared/registre/tarifs.ts`) × 0,95 (USD→EUR) × 3 (marge du chat) ÷ 0,10 € par jeton, arrondi au jeton supérieur, plancher 1 jeton. Sonnet 4.6 : 3 $ / 15 $ par million de jetons. Sonnet 5.5 : 2 $ / 10 $. Plafond réservé = entrée estimée au plus haut + 4 096 jetons de sortie.

### 2.1 Page entière (seul mode actif) — mesuré sur le code

| | AVANT (ab40fb50) | APRÈS |
|---|---|---|
| Consigne (caractères) | 1 397 | 1 713 |
| Schéma de sortie (caractères) | 1 204 | 2 421 |
| Demande (caractères, plan d'essai) | 558 | 669 (avec le contexte des niveaux) |
| Entrée estimée au plus haut (jetons) | 3 872 | 4 420 (+14 %) |
| **Plafond réservé, Sonnet 4.6** | **3 jetons** | **3 jetons** |
| **Plafond réservé, Sonnet 5.5** | **2 jetons** | **2 jetons** |
| Débit typique, Sonnet 4.6 (estimation : entrée ~2 800 → ~3 270, sortie ~500 → ~650) | 0,45 → **1 jeton** | 0,56 → **1 jeton** |
| Débit typique, Sonnet 5.5 | 0,30 → **1 jeton** | 0,37 → **1 jeton** |

Bilan : environ +0,1 jeton de coût fournisseur par page, soit environ 0,01 € HT. Le **débit reste 1 jeton par page**, et le plafond est inchangé. Le test `relecture-v2.test.ts` verrouille deux choses : entrée estimée ≤ AVANT × 1,15, et plafonds 3 / 2. Sans le plafonnement des ouvertures douteuses (30 → 5), la sortie pouvait gagner jusqu'à ~1 800 jetons (≈ 0,8 jeton avec Sonnet 4.6). C'est la seule question retirée en partie.

### 2.2 Option tuiles (désactivée) — plafonds mesurés par le test, débit typique estimé

Grille : tuiles de 1 092 px, 4 px/mm, recouvrement de 40 mm, lots de 4 tuiles par appel, sortie maximale de 8 192 jetons par lot.

| Format | AVANT : px/mm vus par le modèle (4.6 / 5.5) | APRÈS : tuiles / appels | Plafond réservé 4.6 / 5.5 | Débit typique 4.6 / 5.5 (estimation ~7 600 jetons d'entrée et ~1 500 de sortie par lot) |
|---|---|---|---|---|
| A3 | 3,1 / 3,7 | 4 / 1 | 5 / 3 | ~2 / ~1 jeton |
| A1 | 1,55 / 1,86 | 12 / 3 | 15 / 9 | ~6 / ~3 jetons |
| A0 | 1,09 / 1,32 | 20 / 5 | 25 / 15 | ~10 / ~5 jetons |

Page entière AVANT : 1 jeton (plafond 3 / 2). Une planche A0 relue par tuiles coûterait donc environ **10 fois plus** avec Sonnet 4.6. D'où la décision du 09/12.

## 3. Grandeurs nommées (relectureTuiles.ts)

- `HAUTEUR_TEXTE_VISEE_MM = 1,8` : plus petite hauteur d'écriture normalisée (ISO 3098 : 1,8 · 2,5 · 3,5 mm). `PX_MIN_PAR_CARACTERE = 7`. D'où `RESOLUTION_TUILE_PX_PAR_MM = ⌈7 ÷ 1,8⌉ = 4`.
- `COTE_TUILE_PX = 1 092` : plus grand carré que l'API ne réduit pas (39 × 39 carrés de 28 px = 1 521 jetons ≤ 1 568, palier standard). Le palier haute résolution le garde aussi tel quel.
- `RECOUVREMENT_MM = 40` (160 px) : une étiquette de pièce mesure moins de 40 mm, elle est donc entière dans au moins une tuile.
- `MAX_TUILES_PAR_PAGE = 20` : un A0 entier à 4 px/mm (5 × 4). Au-delà, la résolution descend par pas de 0,25 px/mm, avec un plancher de 1,5 px/mm. Le budget n'est jamais dépassé.
- `MAX_TUILES_PAR_APPEL = 4`, `MAX_JETONS_SORTIE_TUILES = 8 192`, `MAX_BASE64_APPEL_TUILES = 12 Mo`.
- Fusion par le code (`fusionnerRelectures`) :
  - propositions identiques regroupées ;
  - propositions différentes : **aucune retenue**, la pièce passe « non relue » et entre dans `conflits` ;
  - une proposition l'emporte sur « ok » ;
  - pièces manquantes dédoublonnées par nom et surface ;
  - types de feuille réunis (plusieurs types donnent « planche mixte ») ;
  - niveaux réunis par rang ;
  - cotes « absentes » seulement si toutes les tuiles le disent ;
  - alertes recalculées.

  La fusion est faite par le serveur dans un lot, et par le site entre les lots. Un conflit reste un conflit.

## 4. Erreur 422 sur planche lourde — cause, reproduction, correctif proposé

**Cause.** Ce n'est ni la taille du corps, ni le nombre de corrections. Avec 200 corrections, le maximum, et un corps de plus de 25 Ko, une planche légère passe. Dans `import-plans-v1/handler.ts`, dès qu'il y a des corrections, la lecture faite **dans le navigateur est ignorée** (`lu = corrige ? null : …`). La planche lourde (PDF de plus de 10 Mo, ou dessin de plus de 512 Ko) part alors vers le service moteur, qui ne sait pas appliquer les corrections : refus 422 `corrections_planche_lourde`. Pourtant le plan lu dans le navigateur est disponible et revalidé, et le paquet exporte `appliquerCorrections`.

**Reproduction.** `supabase/functions/relire-plan-v1/tests/corrections-planche-lourde.test.ts` (nouveau, 2/2) :
- 200 corrections sur une planche légère : pas de 422 ;
- une seule correction sur une planche lourde : 422 ;
- la même correction appliquée au plan lu dans le navigateur par `appliquerCorrections` : 1 correction appliquée.

**Correctif proposé (NON appliqué).** Il touche `import-plans-v1`, hors du périmètre de ce lot. Il a été vérifié dans la copie de travail puis annulé. Résultat de l'essai : planche lourde + 1 correction donne 200, la version 2 est enregistrée avec 1 correction et le service moteur n'est pas sollicité. `import-plans-corrections` reste à 3/3. En revanche, deux assertions passent alors au rouge :
- `integration7-corrections-navigateur.test.ts`, test 2 « refus 422 inchangé » ;
- le test de reproduction ci-dessus.

**Décision d'Albé** : appliquer ce correctif implique de **changer ces deux assertions**.

AVANT (`supabase/functions/import-plans-v1/handler.ts`) :
```ts
  if (versMoteur && corrige) {
    return refus(422, 'corrections_planche_lourde', 'Cette planche est lue par le service moteur : …');
  }
  if (lu) {
    const maintenant = (d.maintenant ?? (() => new Date()))().toISOString();
    r = await executerDepuisPlanReconnu(appliquerAdresse(lu.plan, entree.adresse), { … }, { … }, d.module as unknown as ModuleSuitePlan);
  } else
```
APRÈS :
```ts
  let planNav: Obj | null = lu ? appliquerAdresse(lu.plan, entree.adresse) as Obj : null;
  let corrNav: { appliquees: unknown[]; refusees: unknown[] } | null = null;
  if (versMoteur && corrige) {
    const luC = d.module.appliquerCorrections ? await lectureNavigateurRecevable(corps, entree, d) : null;
    if (!luC) return refus(422, 'corrections_planche_lourde', 'Cette planche est lue par le service moteur : …');
    const c = d.module.appliquerCorrections!(appliquerAdresse(luC.plan, entree.adresse), entree.corrections!, entree.relecture ?? {});
    planNav = c.plan; corrNav = { appliquees: c.appliquees, refusees: c.refusees };
  }
  if (planNav && corrNav && !corrNav.appliquees.length) {
    r = { status: 'partial', source: 'import-plans', message: 'Aucune correction n’a pu être appliquée à la lecture du plan. Rien n’est enregistré.', data: { plan: d.module.donneesCarte ? d.module.donneesCarte(planNav, { svg: false }) : null, corrections: corrNav } };
  } else if (planNav) {
    const maintenant = (d.maintenant ?? (() => new Date()))().toISOString();
    r = await executerDepuisPlanReconnu(planNav, { … }, { … }, d.module as unknown as ModuleSuitePlan);
    if (corrNav) r = { ...r, data: { ...(r.data ?? {}), corrections: corrNav } };
  } else
```
(plus `appliquerCorrections?(plan, corrections, origine?)` dans l'interface `ModuleImportPlans`). Sans lecture navigateur (planche lue par le service moteur seul), le 422 reste : le moteur ne sait pas appliquer les corrections.

## 5. Fichiers

- `supabase/functions/_shared/plans/relecture.ts` : contrôles (`validerControles`, `decisionsControles`, `rangNiveau`), `contexte`, consigne n° 9, schéma `controles`, plafonds `MAX_NIVEAUX_LUS = 6` et `MAX_OUVERTURES_DOUTEUSES = 5`.
- `supabase/functions/_shared/plans/relectureTuiles.ts` (nouveau) : grille, lots, entrée, demande, plafond, validation tuile par tuile, fusion, `jetonsImageApi`.
- `supabase/functions/relire-plan-v1/handler.ts` : parcours commun page / tuiles, contexte passé à la validation, refus 403 sans option. `index.ts` : `tuilesActives` = secret `RELECTURE_TUILES_ACTIVE` = `1`.
- `src/spaces/copilot/rendu/relecturePlan.ts`, `relecturePlanClient.ts`, `rendrePagePlan.ts`, `relecturePlanDxf.ts` (nouveau), `composants/RelecturePlan.tsx`.
- Tests nouveaux : `_shared/plans/relecture-v2.test.ts`, `relire-plan-v1/tests/relire-plan-v2.test.ts`, `relire-plan-v1/tests/corrections-planche-lourde.test.ts`, `src/spaces/copilot/rendu/relecturePlan16.test.ts`, `src/spaces/copilot/rendu/composants/RelecturePlan16.test.ts`.

## 6. Tests exacts (VM Linux, Node 22)

Serveur : `node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <fichier>`

| Fichier | Résultat |
|---|---|
| `_shared/plans/relecture.test.ts` (existant, inchangé) | 12/12 |
| `_shared/plans/relecture-v2.test.ts` (nouveau) | 10/10 |
| `relire-plan-v1/tests/relire-plan.test.ts` (existant) | 7/7 |
| `relire-plan-v1/tests/relire-plan-memoire.test.ts` (existant) | 3/3 |
| `relire-plan-v1/tests/relire-plan-v2.test.ts` (nouveau) | 4/4 |
| `relire-plan-v1/tests/corrections-planche-lourde.test.ts` (nouveau) | 2/2 |
| `import-plans-v1/tests/import-plans-corrections.test.ts` (existant) | 3/3 |
| `import-plans-v1/tests/integration7-corrections-navigateur.test.ts` (existant) | 2/2 |

Site : `node --import ./scripts/crochets-tests.mjs --test <fichier>` (VM : `ESBUILD_MODULE=/opt/cowork-node-tools/node_modules/esbuild/lib/main.js`)

| Fichier | Résultat |
|---|---|
| `rendu/relecturePlan.test.ts` (existant) | 6/6 |
| `rendu/relecturePlan2.test.ts` (existant) | 7/7 |
| `rendu/relecturePlan16.test.ts` (nouveau) | 4/4 |
| `rendu/composants/RelecturePlan.test.ts` (existant) | 2/2 |
| `rendu/composants/RelecturePlan2.test.ts` (existant) | 3/3 |
| `rendu/composants/RelecturePlan16.test.ts` (nouveau) | 2/2 |

`tsc --noEmit` (options de `tsconfig.app.json`) sur `rendrePagePlan.ts`, `relecturePlan.ts`, `relecturePlanClient.ts`, `relecturePlanDxf.ts` et `RelecturePlan.tsx` : 0 erreur.
Aucune assertion existante ni golden modifiée. Aucun appel à l'API d'Anthropic : toutes les réponses du modèle sont simulées.

## 7. Limites

- Coûts « typiques » : **estimations**, faute d'essai réel (aucune dépense permise). Les plafonds, eux, sont calculés par le code.
- Rendu DXF et rendu par tuiles (canvas, pdf.js `transform`) : non exécutés dans un navigateur ici. Seuls les ordres de dessin purs sont testés. À vérifier à l'écran avant toute activation.
- Image d'un DXF : hachures non dessinées. Les calques écartés par la lecture (mobilier, axes, **cartouche**) sont absents, donc le type de feuille d'un DXF est rarement établi.
- Un DXF portant plusieurs niveaux est rendu en entier pour chaque niveau. Le contexte des niveaux de la carte est envoyé, mais le modèle peut signaler des pièces d'un autre niveau (elles restent des propositions à valider).
- Tuiles : deux pièces manquantes de même nom **et** même surface sont fusionnées en une seule.
- Relecture par tuiles : les décisions ne sont gardées que localement (pas de ligne unique dans `plan_relectures`). Les lots, eux, sont mémorisés par le serveur et jamais refacturés.
- Activer `RELECTURE_DXF_ACTIVE` fera échouer l'assertion existante `relecturePlan.test.ts` « DXF sans relecture » (`s[1] === null`). C'est voulu : la changer fait partie de la décision.
- Le choix de Sonnet en production (4.6 ou 5.5, secret `COPILOT_MODEL_SONNET`) n'a pas été vérifié. Les deux sont chiffrés.

## 8. Décisions pour Albé

1. **Correctif du 422** (§ 4) : l'appliquer dans `import-plans-v1` et changer l'assertion « refus 422 inchangé » d'INTEGRATION-7 et celle du test de reproduction ? Recommandé : oui, coût nul (aucun appel au modèle).
2. **Relecture par tuiles** : laisser désactivée (décision du 09/12) ou l'ouvrir plus tard, par exemple au seul clic « Relire en détail », avec annonce du coût (A0 : ~10 jetons avec Sonnet 4.6, ~5 avec Sonnet 5.5).
3. **Relecture des DXF** : laisser désactivée ou l'activer (≈ 1 jeton par DXF, même coût qu'une page entière).

## 9. Commandes À LANCER PAR ALBÉ (PowerShell)

```powershell
Set-Location C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -3 lecture-plans-16

# Tests sur la branche (dans un dossier de travail séparé, sans toucher à main)
git worktree add ..\_wt-lecture-plans-16 lecture-plans-16
Set-Location ..\_wt-lecture-plans-16
cmd /c mklink /J node_modules ..\mimmoza-front-v2\node_modules
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/plans/relecture.test.ts supabase/functions/_shared/plans/relecture-v2.test.ts supabase/functions/relire-plan-v1/tests/relire-plan.test.ts supabase/functions/relire-plan-v1/tests/relire-plan-memoire.test.ts supabase/functions/relire-plan-v1/tests/relire-plan-v2.test.ts supabase/functions/relire-plan-v1/tests/corrections-planche-lourde.test.ts
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/relecturePlan.test.ts src/spaces/copilot/rendu/relecturePlan2.test.ts src/spaces/copilot/rendu/relecturePlan16.test.ts src/spaces/copilot/rendu/composants/RelecturePlan.test.ts src/spaces/copilot/rendu/composants/RelecturePlan2.test.ts src/spaces/copilot/rendu/composants/RelecturePlan16.test.ts

# Déploiement, APRÈS fusion dans la branche de mise en production (aucune migration, aucun nouveau secret ;
# NE PAS poser RELECTURE_TUILES_ACTIVE)
npx supabase functions deploy relire-plan-v1 --project-ref fwvrqngbafqdaekbdfnm
# Puis le site (build habituel) pour l'affichage des contrôles.
```

## 10. Récapitulatif pour Codex

```
LECTURE-PLANS-16 (Mimmoza, dépôt mimmoza-front-v2, branche lecture-plans-16 depuis mpp-integration-17 ab40fb50 ; rien poussé ni déployé)
Objet : relecture v2 des plans par Sonnet (écart n° 5 de AUDIT-LECTURE-2). Décision d'Albé du 09/12 : « on fait ce qui coûte le moins ».
FAIT
- Questions élargies dans le MÊME appel (relecture.ts) : bloc « controles » = type de feuille, niveaux écrits, cotes, ouvertures
  douteuses (5 au plus). Validation par le code : indice recopié de l'image exigé, sinon rejet. Alertes décidées par le code
  (decisionsControles). Réponse sans « controles » toujours valide. « contexte » (niveaux de la carte, format) hors empreinte.
- Coût page entière : plafond inchangé (3 jetons Sonnet 4.6, 2 jetons Sonnet 5.5) ; entrée estimée 3 872 → 4 420 ; débit typique 1 jeton.
- Tuiles (relectureTuiles.ts) : 4 px/mm, tuiles de 1 092 px, recouvrement de 40 mm, 20 tuiles max par page, lots de 4,
  fusion par le code. DÉSACTIVÉ : site RELECTURE_PAR_TUILES_ACTIVE=false ; serveur 403 sans secret RELECTURE_TUILES_ACTIVE=1.
  Plafonds A3/A1/A0 : 5/15/25 jetons (4.6) contre 3 pour la page entière.
- DXF (relecturePlanDxf.ts + rendrePagePlan.ts) : image des PROPRES entités du DXF (preparerDxf du paquet), pas l'apercuSvg
  (qui dessine la reconnaissance). DÉSACTIVÉ : RELECTURE_DXF_ACTIVE=false. DWG : non relu.
- Site : contrôles affichés dans RelecturePlan.tsx (« À vérifier : … ») ; lot de tuiles de la mémoire serveur ignoré.
- 422 « corrections_planche_lourde » : cause = import-plans-v1 ignore la lecture navigateur quand il y a des corrections, donc la
  planche lourde part au service moteur, qui ne sait pas appliquer les corrections. Ni la taille du corps ni le nombre de
  corrections. Reproduit par relire-plan-v1/tests/corrections-planche-lourde.test.ts. Correctif écrit et vérifié mais NON appliqué
  (import-plans-v1 hors périmètre ; il fait tomber l'assertion « refus 422 inchangé » d'INTEGRATION-7) : voir journal § 4, AVANT/APRÈS.
TESTS (tous verts) : relecture 12, relecture-v2 10, relire-plan 7, relire-plan-memoire 3, relire-plan-v2 4,
  corrections-planche-lourde 2, import-plans-corrections 3, integration7 2 ; site relecturePlan 6, relecturePlan2 7,
  relecturePlan16 4, RelecturePlan 2, RelecturePlan2 3, RelecturePlan16 2 ; tsc des fichiers du site touchés : 0 erreur.
À DÉCIDER (Albé) : appliquer le correctif du 422 ; activer ou non les tuiles et les DXF.
DÉPLOIEMENT (Albé) : npx supabase functions deploy relire-plan-v1 --project-ref fwvrqngbafqdaekbdfnm, puis le site. Ni migration ni secret.
```
