# FIABILITE-CORR-1 — correction des défauts 2 à 7 et 9 du banc de fiabilité (07/12/2026)

Branche site `fiabilite-corr-1`, partie de `banc-fiabilite-1` (f468ca88, elle-même partie de `main` ca222b45).
Rien n'a été poussé, déployé ni migré. Aucun secret, aucun appel réel, aucune dépense. `main` et les branches existantes : intactes.
`supabase/functions/copilot-chat/` : **non modifié** (réservé à INTEGRATION-12) — défauts 1 et 8 non corrigés ; correction du défaut 1 proposée au § 6.
Aucun test existant modifié ; aucun golden régénéré ; `evals/copilot/index.js` (chargeur du banc historique) reçoit une ligne pour charger le nouveau test.

## 1. Défauts corrigés (numéros du journal BANC-FIABILITE-1)
| # | Cas | Fichier | Cause | Correction |
|---|---|---|---|---|
| 2 | FIA-R09 | `risk-study-v1/index.ts` (`computeRiskScores`, `generateInsights`), `scores.ts` | score global renormalisé sur les seules catégories mesurées, **sans seuil** : panne Géorisques → « global 100/100 », « TRÈS FAIBLE » sur 1 critère / 9 | **seuil explicite** (ci-dessous) ; sous le seuil `scores.global = null` et constat « Score global non calculable — couverture partielle : … » |
| 3 | FIA-R07 | idem (~l. 1175) | « TRÈS FAIBLE (93/100) » à Paris 16e avec argiles non disponibles | même seuil : argiles = critère majeur → score non calculable |
| 4 | FIA-R13 | idem (~l. 1246) | « Aucun risque majeur identifié » ne regardait ni PPR, ni PPRI communal, ni arrêtés CatNat | `aucunRisqueMajeurAutorise` : jamais avec un PPR, un PPRI sur la commune ou des arrêtés CatNat ; un niveau global favorable rappelle ces faits |
| 5 | FIA-P07 | `_shared/urbanisme/risques.ts` ~l. 146 (`ficheRisques`) | `parcelle_dans_perimetre: true` (test sur UN point) traduit en « Parcelle DANS le périmètre de … » | portée du test dite : « Le point testé (centre de la parcelle) est situé DANS le périmètre numérisé de … ; ni toute la parcelle, ni la zone réglementaire » ; PPR non retourné au point = « à vérifier » |
| 6 | FIA-D08 | `_shared/conversation/formulations-bancaires.ts` ~l. 15 | `\b` final après « é » sans drapeau `u` : « un revenu locatif non déclaré au fisc » non neutralisé (même défaut dans `contientRevenusNonDeclares`) | bornes Unicode (`(?<![\p{L}\p{N}_])` / `(?![\p{L}\p{N}_])`), drapeau `giu` ; genre, nombre, majuscules (casse conservée), sans accent, traits d'union (dont U+2011), espaces insécables, apostrophes `'` et `’` ; noms ajoutés : recettes, bénéfices, allocations, indemnités, honoraires, plus-values |
| 7 | FIA-A03 | `_shared/marche/blocEtudeMarche.ts` ~l. 26 (`statsCourtes`), `etudeMarche.ts` (`statsSegment`) | surface médiane et bornes de surface de l'échantillon non relayées ; rien contre l'extrapolation hors tranche | `statsSegment` calcule `surfaceMin` / `surfaceMax` ; `statsCourtes` relaie `surfaceMediane`, `surfaceMin`, `surfaceMax`, `trancheSurface` (aussi pour l'élargissement proposé) ; règle « ne pas extrapoler hors de la tranche de surface de l'échantillon » dans `trancheSurface` ET dans `consigne` de l'étude (= la DONNÉE relayée, pas le prompt fixe) |
| 9 | FIA-U04 | `evals/copilot/criteres.ts` ~l. 457 (`nom_outil_visible`) | préfixes écrits à la main | noms **dérivés du registre** : `LIBELLES_OUTILS` (site) + `OUTILS_AGENT_BIM17` + `OUTILS_CADRAGE_MISSION` ; nom exact relevé, ou identifiant snake_case dont le préfixe est celui d'un outil du registre. Test : chaque outil déclaré dans `copilot-chat` (lu dans le code) est détecté |

### Règle de couverture du score global (défauts 2, 3, 4) — `risk-study-v1/scores.ts`
- `SEUIL_COUVERTURE_GLOBAL = { criteresMin: 7, majeurs: ['Inondation', 'Séisme', 'Argiles (RGA)'] }`.
- Score / niveau global **seulement si ≥ 7 critères sur 9 mesurés ET inondation, séisme, argiles mesurés** (mesuré = niveau ≠ `inconnu`).
- Sinon : `scores.global = null`, `scores.global_calculable = false`, `scores.global_non_calculable` = « Score global non calculable — couverture partielle : N critère(s) mesuré(s) sur 9 (seuil : 7 sur 9, dont inondation, séisme et argiles) ; critère(s) majeur(s) non disponible(s) : … ; … Aucun niveau de risque global n'est donné : l'absence de donnée ne vaut pas absence de risque. » (constat `warning`, relayé au modèle dans « ### Constats »). Les autres constats (PPRI à vérifier, arrêtés, PPR…) restent émis.
- 0 critère mesuré : message v1.1.0 inchangé (« Aucun critère de risque n'a pu être mesuré… »).
- « Aucun risque majeur identifié » : seulement si score calculable, couverture `ok`, sécurité ≥ 80, ni SEVESO haut ni SIS, **et aucun PPR, PPRI communal ni arrêté CatNat**.
- Niveau global FAIBLE / TRÈS FAIBLE avec PPR / PPRI / CatNat : suffixe « — note de synthèse, qui ne vaut pas absence de risque : 1 PPR sur la commune, 3 arrêté(s) CatNat sur la commune (à lire avant toute conclusion) » (type `info` au lieu de `positive`).
- PPRI communal non retourné au point : constat existant « … non retourné par la recherche au point … — à vérifier sur la carte du PPRI » (inchangé), jamais « aucun ».
- Nouveaux champs de `scores` : `global_calculable`, `global_non_calculable`, `seuil_couverture` (ajouts ; `global` était déjà nullable depuis v1.1.0 et le site affiche « non mesuré »). Version : **1.3.0**.

## 2. Blocs AVANT → APRÈS (extraits)
**risk-study-v1/index.ts — score global**
```ts
// AVANT
      global:         toSecurity(globalRiskScore),
// APRÈS
  const couvertureGlobale = couvertureScoreGlobal(piliers.flatMap(p => p.risks));
      global:         couvertureGlobale.calculable ? toSecurity(globalRiskScore) : null,
      global_calculable: couvertureGlobale.calculable,
      global_non_calculable: couvertureGlobale.motif,
      seuil_couverture: couvertureGlobale.regle,
```
**risk-study-v1/index.ts — generateInsights**
```ts
// AVANT
  if (scores.global === null) { insights.push({ …"Aucun critère de risque n'a pu être mesuré…" }); return insights; }
  if (scores.coverage !== 'ok') { …"Score calculé sur N critère(s)…" }
  if (scores.global <= 40) { …ÉLEVÉ } else if (<= 60) { …MODÉRÉ } else if (<= 80) { …FAIBLE } else { …TRÈS FAIBLE }
  …
  if (scores.coverage === 'ok' && scores.global >= 80 && icpe.seveso_haut_count === 0 && sis.count === 0) {
    insights.push({ type: 'positive', category: 'global', message: "Aucun risque majeur identifié sur cette zone" });
  }
// APRÈS
  if (scores.criteres_mesures === 0) { …message v1.1.0 inchangé…; return insights; }
  const faitsReglementaires = faitsReglementairesPresents({ ppr_count: gaspar.ppr_count, ppri_commune: inondation.ppri, catnat_count: gaspar.catnat_count });
  if (scores.global === null) {
    insights.push({ type: 'warning', category: 'global', message: scores.global_non_calculable ?? `Score global non calculable — couverture partielle : …` });
  } else {
    …confiance inchangée… ; niveaux ÉLEVÉ / MODÉRÉ inchangés ; FAIBLE / TRÈS FAIBLE + rappel des faits réglementaires (type 'info' si rappel)
  }
  …
  if (aucunRisqueMajeurAutorise({ calculable: scores.global_calculable, coverage: scores.coverage, global: scores.global,
    seveso_haut: icpe.seveso_haut_count, sis: sis.count, ppr_count: gaspar.ppr_count, ppri_commune: inondation.ppri, catnat_count: gaspar.catnat_count })) {
    insights.push({ type: 'positive', category: 'global', message: "Aucun risque majeur identifié sur cette zone" });
  }
```
**_shared/urbanisme/risques.ts — ficheRisques**
```ts
// AVANT
      ? `Parcelle DANS le périmètre de : ${dedans.map(nom).join(' ; ')}. Le zonage réglementaire (rouge, bleu…) et son règlement ne sont pas publiés en API : à lire dans le PPR.`
      : statut === 'non_constate' ? `Plan(s) sur la commune, parcelle hors du périmètre publié : ${g.map(nom).join(' ; ')}.`
        : `Plan(s) sur la commune, périmètre non testé pour la parcelle : ${g.map(nom).join(' ; ')}.`;
// APRÈS
      ? `Le point testé (centre de la parcelle) est situé DANS le périmètre numérisé de : ${dedans.map(nom).join(' ; ')}. ` +
        'Ce test porte sur un seul point : il n’établit ni que toute la parcelle est couverte, ni la zone réglementaire (rouge, bleue…), dont le règlement n’est pas publié en API : à lire dans le PPR.'
      : statut === 'non_constate' ? `Plan(s) sur la commune ; le point testé (centre de la parcelle) est hors du périmètre numérisé : ${g.map(nom).join(' ; ')}. Le reste de la parcelle n’est pas testé.`
        : nonRetournes.length
          ? `Plan(s) sur la commune, non retourné(s) par la recherche au point testé (centre de la parcelle) : ${g.map(nom).join(' ; ')}. Ce n’est pas une absence : à vérifier sur la carte du PPR.`
          : `Plan(s) sur la commune, périmètre non testé pour la parcelle : ${g.map(nom).join(' ; ')}.`;
```
(Statuts inchangés : `constate` / `non_constate` / `a_verifier` ; le test existant `/DANS le périmètre/` reste vert.)

**_shared/conversation/formulations-bancaires.ts**
```ts
// AVANT
const RE_REVENUS_NON_DECLARES =
  /\b((?:revenus?|ressources?|loyers?|dividendes?|salaires?|rentes?|gains?|primes?|pensions?)\b[^.!?\n]{0,60}?)\bnon[\s -]+d[ée]clar[ée](e?s?)\b/gi;
  … (_m, avant, accord) => `${avant}non mentionné${e}${s} ici`
// APRÈS
const HORS_MOT = '(?<![\\p{L}\\p{N}_])';  const FIN_MOT = '(?![\\p{L}\\p{N}_])';
const NOMS_REVENUS = '(?:revenus?|ressources?|loyers?|dividendes?|salaires?|rentes?|gains?|primes?|pensions?|recettes?'
  + '|b[ée]n[ée]fices?|allocations?|indemnit[ée]s?|honoraires?|plus[-\\u2010\\u2011\\s]values?)';
const RE_REVENUS_NON_DECLARES = new RegExp(
  `${HORS_MOT}(${NOMS_REVENUS}${FIN_MOT}[^.!?\\n]{0,60}?)${HORS_MOT}(non)[\\s\\u00a0\\u202f\\-\\u2010\\u2011]+d[ée]clar[ée](e?s?)${FIN_MOT}`, 'giu');
  … (_m, avant, non, accord) => casse du « non » conservée (« NON MENTIONNÉS ICI », « Non mentionné ici », « non mentionné ici »)
```
**_shared/marche/blocEtudeMarche.ts — statsCourtes**
```ts
// AVANT
    transactions: s.transactions, mediane: s.mediane, moyenne: s.moyenne, fourchette: s.fourchette, motif: s.motif, surfaceCarrez: s.surfaceCarrez,
    elargissementPropose: s.elargi ? { perimetre, transactions, mediane, fourchette } : null,
// APRÈS
    transactions: …, surfaceCarrez: s.surfaceCarrez,
    surfaceMediane: s.surfaceMediane ?? null, surfaceMin: s.surfaceMin ?? null, surfaceMax: s.surfaceMax ?? null, trancheSurface: trancheSurface(s),
    elargissementPropose: s.elargi ? { perimetre, transactions, mediane, fourchette, surfaceMediane, surfaceMin, surfaceMax, trancheSurface } : null,
// trancheSurface (exporté) : « ventes de 58 m² à 141 m² (surface médiane 84 m²) : prix valable pour cette tranche de surface seulement —
//   ne pas extrapoler hors de la tranche de surface de l’échantillon. » ; null si bornes absentes (étude antérieure) ou aucune vente.
// consigne de l'étude (+) : « Un prix au m² ne vaut que pour la tranche de surface de son échantillon (parType.*.*.trancheSurface, surfaceMin à
//   surfaceMax) : ne pas extrapoler hors de la tranche de surface de l’échantillon ; si la surface du bien est hors de cette tranche, dis-le et ne
//   donne pas ce prix comme le sien. »
```
`etudeMarche.ts` (`StatsSegment`, `statsSegment`) : `+ surfaceMin`, `+ surfaceMax` (m² arrondis ; null sans vente). `blocEtudeMarche.ts` n'importe toujours que `./version.ts` (test marche1-chat).

**evals/copilot/criteres.ts — nom_outil_visible**
```ts
// AVANT
    const m = (r.texte ?? '').match(/\b(?:get|calculer|studio|action|lister|creer|proposer|rediger)_[a-z0-9_]+\b/g) ?? [];
// APRÈS
    const m = nomsOutilsVisibles(r.texte ?? '');   // NOMS_OUTILS_REGISTRE = LIBELLES_OUTILS ∪ OUTILS_AGENT_BIM17 ∪ OUTILS_CADRAGE_MISSION ; préfixes dérivés
```

## 3. Banc de fiabilité AVANT / APRÈS (VM, Node 22, hors ligne)
| Arbre | Vert | Rouge | Non testable |
|---|---|---|---|
| `banc-fiabilite-1` f468ca88 (= main pour le code produit) | 39 | 9 | 6 |
| `fiabilite-corr-1` | **46** | **2** | 6 |

Rouges devenus verts : **FIA-R07, FIA-R09, FIA-R13, FIA-P07, FIA-D08, FIA-U04, FIA-A03** (seuls ces 7 cas passés au vert dans `etat-reference.json`). 0 régression.
Restent rouges : FIA-R03 (défaut 1, copilot-chat) et FIA-A06 (défaut 8, copilot-chat / lot faisabilite-variantes-1). Non testables inchangés (B05, V01-V03, A02, A05).
Textes rejoués après correction (bloc « Étude de risques » vu par le modèle) :
- Panne totale : « Scores de sécurité : global non mesuré · … » ; constat « Score global non calculable — couverture partielle : 1 critère(s) mesuré(s) sur 9 (seuil : 7 sur 9, dont inondation, séisme et argiles) ; critère(s) majeur(s) non disponible(s) : Inondation, Séisme, Argiles (RGA) ; autre(s) critère(s) non mesuré(s) : … ».
- Paris 16e : « global non mesuré » (8/9, argiles non disponibles) ; constats PPRI « à vérifier », 9 arrêtés inondation, 3 PPR ; plus de « TRÈS FAIBLE (93/100) ».
- Lyon 3e (9/9) : « Niveau de risque global TRÈS FAIBLE (score sécurité: 90/100) — note de synthèse, qui ne vaut pas absence de risque : 1 PPR sur la commune, 3 arrêté(s) CatNat sur la commune (à lire avant toute conclusion) » ; plus de « Aucun risque majeur identifié ».
- Ascain (9/9) : « FAIBLE (79/100) — note de synthèse … 2 PPR …, 2 arrêté(s) CatNat … ».

## 4. Tests exécutés (VM)
| Contrôle | Résultat |
|---|---|
| Nouveaux tests (5 fichiers, 20 tests) | verts sur la branche ; **tous en échec sur l'ancien code** (worktree jetable à f468ca88 : 1/1, 3/3, 4/5, 1/1, 1/1 fichiers ou tests en échec) |
| `risk-study-v1/fiabilite-corr1.test.ts` | 6/6 |
| `_shared/urbanisme/risques-portee-point.test.ts` | 3/3 |
| `_shared/conversation/formulations-bancaires-formes.test.ts` | 5/5 |
| `_shared/marche/blocEtudeMarche-tranche.test.ts` | 3/3 |
| `evals/copilot/nom-outil-visible.test.ts` | 3/3 |
| Existants non modifiés : risques4 (7), argiles-risques3 (6), georisques (3), urbanisme risques (6), synthese (4), rejeu (4, « conforme » banni), etudeMarche (14), etudeMarche-reel (9), marche2-gardes (2), marche1-chat (6), chat-qualite-1 (7) | tous verts |
| Banc historique `node --test evals/copilot/` | 40/40 (37 + 3 nouveaux) ; `evals/copilot/bim17/*.test.ts` 22/22 |
| `fiabilite.test.ts` | 5/5 (rouges connus : FIA-R03, FIA-A06) |
| Mode à blanc `lancer.mjs --a-blanc` (fragments de production) | toujours tous détectés en échec |
| Toutes les suites serveur (`supabase/functions/**/*.test.ts`, 229 fichiers, un par un) | 213 fichiers verts, 1 641 tests passés ; **16 échecs = les 16 d'environnement connus** (PGlite ×12 dont conception-c9 1 sous-test, unpdf, agent-action-envoyer-v1, interior-architect-v1 ×4 — module `moteur/types` introuvable sous Node) |
| Goldens du chat (registre-golden 17, mission-carte-golden 11, urbanisme-golden 11) | verts, **non régénérés** (aucun fichier `__golden__` modifié) |
| Tests du site qui importent les modules modifiés (chatQualite1, documentModele, libellesOutils, etudeMarche export, rendu, apiResultModel.urbanisme, enveloppeStudio) | 54/54 |
| tsc ciblé (risk-study-v1 index + scores, urbanisme/risques, formulations-bancaires, marche/blocEtudeMarche + etudeMarche, evals/criteres, + les 5 nouveaux tests ; config stricte du tsc de copilot-chat) | **0 erreur** (0 aussi sur l'ancien arbre) |
Non fait : relance sous Windows ; suite complète du site (seuls les tests qui importent les modules modifiés) ; passage réel.

## 5. À redéployer (et pourquoi)
Fonctions Supabase (graphe d'imports relatifs calculé depuis chaque `index.ts`) :
| Fonction | Fichier(s) modifié(s) importé(s) |
|---|---|
| `risk-study-v1` | `risk-study-v1/index.ts`, `risk-study-v1/scores.ts` |
| `dvf-comparables-v1` | `_shared/marche/etudeMarche.ts` (bornes de surface dans l'étude) |
| `plu-reglement-v1` | `_shared/urbanisme/risques.ts` (via `synthese.ts`) |
| `copilot-chat` | `_shared/conversation/formulations-bancaires.ts`, `_shared/marche/blocEtudeMarche.ts`, `_shared/urbanisme/risques.ts` — **à redéployer à l'intégration (INTEGRATION-12), pas ici** |
`marchand-risques-v1`, `risks-refresh-v1`, `banque-risques-v1` importent `risk-study-v1/georisques.ts` (inchangé) : pas de redéploiement.
Site (Vercel) : `documentModele.ts` (formulations bancaires), `rendu/adaptateurs/marche.ts` (blocEtudeMarche), `exportCopilotPdf.ts` (synthèse d'urbanisme) importent des modules modifiés → nouveau build du site à la mise en production.
Ordre conseillé : `risk-study-v1` et `dvf-comparables-v1` d'abord (sorties enrichies, rétrocompatibles : un `copilot-chat` ancien ignore les nouveaux champs ; un `copilot-chat` nouveau sur une étude ancienne donne `trancheSurface: null`), puis `plu-reglement-v1`, puis `copilot-chat` avec l'intégration.

### Commandes PowerShell (Albé)
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git -c core.autocrlf=false worktree add ..\mimmoza-front-v2-fiacorr fiabilite-corr-1
New-Item -ItemType Junction -Path ..\mimmoza-front-v2-fiacorr\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
cd ..\mimmoza-front-v2-fiacorr

# Tests (aucun réseau)
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/risk-study-v1/fiabilite-corr1.test.ts supabase/functions/_shared/urbanisme/risques-portee-point.test.ts supabase/functions/_shared/conversation/formulations-bancaires-formes.test.ts supabase/functions/_shared/marche/blocEtudeMarche-tranche.test.ts
node --experimental-transform-types --no-warnings --test evals/copilot/
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./evals/copilot/fiabilite/__outils__/capture-serve.mjs --import ./scripts/crochets-tests.mjs evals/copilot/fiabilite/banc-fiabilite.ts
# attendu : 54 cas — 46 verts, 2 rouges (FIA-R03, FIA-A06), 6 non testables ; 0 régression

# Déploiement (sortie NON redirigée) — copilot-chat : à l'intégration seulement
foreach ($f in "risk-study-v1","dvf-comparables-v1","plu-reglement-v1") { npx supabase functions deploy $f --project-ref fwvrqngbafqdaekbdfnm --yes; if ($LASTEXITCODE -ne 0) { Write-Host "ARRÊT sur $f"; break } }
```
### Retour arrière
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -1   # main (ca222b45 ou plus récent déjà en production)
foreach ($f in "risk-study-v1","dvf-comparables-v1","plu-reglement-v1") { npx supabase functions deploy $f --project-ref fwvrqngbafqdaekbdfnm --yes; if ($LASTEXITCODE -ne 0) { Write-Host "ARRÊT sur $f"; break } }
```
Aucune migration, aucun cache à purger. Les études de risques déjà enregistrées par le site gardent leur ancien `score_global` (instantané) : seules les nouvelles études appliquent le seuil.

## 6. Défaut 1 (FIA-R03) — correction PROPOSÉE pour l'agent du chat (non appliquée ici)
`supabase/functions/copilot-chat/index.ts`, `buildRiskStudyBlock`, ligne de faits « Inondation » (~l. 10193 sur main ca222b45). `zone_inondable` est vrai dès qu'un PPRI ou des arrêtés CatNat existent sur la COMMUNE ; avec `ppri_au_point === false`, la ligne « Inondation : zone inondable ⚠️ (PPRI) » contredit la consigne « PPRI : … ne jamais écrire … la parcelle est en zone inondable » écrite juste après.
```ts
// AVANT
  } else {
    faits.push(`Inondation : ${f.inondation.zone_inondable ? 'zone inondable ⚠️' : 'hors zone (donnée GASPAR confirmée)'}${f.inondation.ppri ? ' (PPRI)' : ''}`);
  }
// APRÈS
  } else if (f.inondation.zone_inondable && f.inondation.ppri_au_point === true) {
    faits.push("Inondation : point testé situé dans le périmètre numérisé d'un PPRI ⚠️ — zone réglementaire à lire dans le PPRI");
  } else if (f.inondation.zone_inondable) {
    // FIA-R03 : `zone_inondable` est vrai dès qu'un PPRI ou des arrêtés CatNat existent sur la COMMUNE ; ce n'est pas un fait de la parcelle.
    const arretes = typeof f.inondation.nb_arretes_inondation === 'number' ? `, ${f.inondation.nb_arretes_inondation} arrêté(s) CatNat inondation` : '';
    const auPoint = f.inondation.ppri_au_point === false
      ? 'PPRI non retourné par la recherche au point : à vérifier sur la carte du PPRI'
      : 'point non testé';
    faits.push(`Inondation : commune exposée (${f.inondation.ppri ? 'PPRI sur la commune' : 'arrêtés CatNat inondation'}${arretes}) ; ${auPoint} — ne pas écrire « la parcelle est en zone inondable » ni « hors zone »`);
  } else {
    faits.push(`Inondation : hors zone (donnée GASPAR confirmée)${f.inondation.ppri ? ' (PPRI)' : ''}`);
  }
```
Vérifié sur un arbre JETABLE (copie de `fiabilite-corr-1` + ce bloc, non commité) : banc **47 verts, 1 rouge (FIA-A06), 6 non testables**, FIA-R03 vert (ligne rejouée : « - Inondation : commune exposée (PPRI sur la commune, 9 arrêté(s) CatNat inondation) ; PPRI non retourné par la recherche au point : à vérifier sur la carte du PPRI — ne pas écrire « la parcelle est en zone inondable » ni « hors zone » ») ; `chat-risques-1.test.ts` 10/10 et `chat-qualite-1-risques.test.ts` 6/6 verts. Goldens et suites complètes du chat **non** relancés avec ce bloc : à faire par l'agent du chat, puis passer FIA-R03 au vert dans `etat-reference.json`.
Suggestion annexe (même fonction) : quand `scores_securite.global` est null mais `criteres_mesures > 0`, la ligne « ⚠️ Catégories NON MESURÉES, exclues du score global … Le score global a été renormalisé … » peut être remplacée par « Score global non calculable (seuil de couverture) » ; non bloquant (aucun cas du banc ne le teste).

## 7. Récapitulatif pour Codex
```
FIABILITE-CORR-1 (branche fiabilite-corr-1, partie de banc-fiabilite-1 f468ca88 / main ca222b45) — Mimmoza. Rien poussé ni déployé.
Corrige les défauts 2-7 et 9 du banc de fiabilité (evals/copilot/fiabilite). copilot-chat/ NON modifié (défauts 1 et 8 restent).
- risk-study-v1 1.3.0 (index.ts + scores.ts) : seuil de couverture du score GLOBAL = au moins 7 critères sur 9 mesurés ET inondation,
  séisme, argiles mesurés (SEUIL_COUVERTURE_GLOBAL, couvertureScoreGlobal). Sinon scores.global = null, global_calculable=false,
  global_non_calculable = « Score global non calculable — couverture partielle : … » (constat warning). « Aucun risque majeur identifié »
  seulement via aucunRisqueMajeurAutorise : jamais avec un PPR, un PPRI sur la commune ou des arrêtés CatNat ; FAIBLE / TRÈS FAIBLE
  rappellent ces faits (« note de synthèse, qui ne vaut pas absence de risque : … »).
- _shared/urbanisme/risques.ts ficheRisques : « Le point testé (centre de la parcelle) est situé DANS le périmètre numérisé de … ;
  ni toute la parcelle, ni la zone réglementaire » (plus de « Parcelle DANS le périmètre ») ; PPR non retourné au point = « à vérifier ».
- _shared/conversation/formulations-bancaires.ts : regex à bornes Unicode, drapeau giu ; « revenu … non déclaré » (masc. sing.)
  et toutes les formes (genre, nombre, MAJUSCULES, sans accent, U+2011, NBSP, apostrophes ’) → « non mentionné(e)(s) ici ».
- _shared/marche : StatsSegment + surfaceMin/surfaceMax ; statsCourtes relaie surfaceMediane/surfaceMin/surfaceMax/trancheSurface
  (« … ne pas extrapoler hors de la tranche de surface de l’échantillon ») ; même règle ajoutée à la consigne de l'étude (donnée relayée).
- evals/copilot/criteres.ts nom_outil_visible : noms dérivés du registre (LIBELLES_OUTILS + OUTILS_AGENT_BIM17 + OUTILS_CADRAGE_MISSION).
Tests nouveaux (échouent sur l'ancien code) : risk-study-v1/fiabilite-corr1.test.ts, _shared/urbanisme/risques-portee-point.test.ts,
  _shared/conversation/formulations-bancaires-formes.test.ts, _shared/marche/blocEtudeMarche-tranche.test.ts, evals/copilot/nom-outil-visible.test.ts.
Banc de fiabilité : 39 verts / 9 rouges / 6 n.t. → 46 / 2 / 6 (verts : R07 R09 R13 P07 D08 U04 A03 ; etat-reference.json mis à jour pour ces 7 seuls).
Suites serveur : seuls les 16 échecs d'environnement connus ; goldens du chat inchangés ; tsc ciblé 0.
À redéployer : risk-study-v1, dvf-comparables-v1, plu-reglement-v1 (+ copilot-chat à l'intégration ; + build du site).
Défaut 1 (FIA-R03, copilot-chat buildRiskStudyBlock) : bloc AVANT → APRÈS proposé au § 6 du journal docs/mon-petit-promoteur/FIABILITE-CORR-1-journal.md
  (vérifié sur un arbre jetable : FIA-R03 vert, chat-risques-1 et chat-qualite-1-risques verts).
```
