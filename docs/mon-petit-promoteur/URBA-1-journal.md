# URBA-1 « amener l'urbanisme de Mimmoza à 100 % » — journal

Lot validé par Albé. Finaliser le module d'urbanisme existant, **sans nouvel écran** : tout passe par le chat (cahier
« Mon petit promoteur » § 12). Branche `urba-1` partie de `mpp-integration-4` (054be145). Rien n'est poussé, déployé
ni appliqué en base. Aucun appel au modèle. Les interrupteurs restent éteints.

## 0. Fil de l'eau (UTC, 02/12/2026)

- 07:52 PC joint. VM : `/sessions` 98 % (239 Mo libres), `/` 1,8 Go libres. Travail dans un clone `/tmp/urba`
  (`git clone -s`, objets partagés avec `C:\Users\maigr\Dev\mimmoza-front-v2\.git`), branche `urba-1` sur 054be145.
- 07:58 Réseau : depuis la VM ET depuis le conteneur cloud, `apicarto.ign.fr`, `www.geoportail-urbanisme.gouv.fr`,
  `georisques.gouv.fr`, `api-adresse.data.gouv.fr` sont REFUSÉS (VM : code 000 ; conteneur : proxy HTTP 403
  « host not allowed »). **Aucun jeu réel n'a pu être enregistré** : voir § 6 (jeux réels déjà présents au dépôt +
  jeux synthétiques marqués FICTIF). La validation sur données réelles reste à faire.
- 08:00-08:25 Audit en lecture (§ 1), écrit ici avant toute ligne de code.
- 08:25-09:05 Modules purs `_shared/urbanisme/*` (document, règles, risques, enveloppe, synthèse, bloc), mis au point sur
  le règlement RÉEL d'Ascain (zone UC) et les extraits RÉELS du PLUi Est Ensemble. Trois corrections de l'extracteur en
  cours de route, toutes vérifiées sur le texte réel (§ 2.2).
- 09:05-09:20 Outil `synthese_urbanisme` (interrupteur), bloc `contraintes_reglementaires`, carte du chat, annexe PDF.
- 09:20 **Message de la coordination** : copilot-chat a été refusé au déploiement (source > 5 Mo, graphe à 4,81 Mo ;
  lot TAILLE-1 en cours). Le calcul a été SORTI de copilot-chat : il vit dans `plu-reglement-v1` (action « synthese ») ;
  copilot-chat n'importe que des TYPES des modules de calcul. Taille ajoutée au graphe de copilot-chat : § 4.
- 09:20-09:50 Tests (§ 5) : suite Deno complète, `npm test` complet, tsc, ESLint, banc à blanc.
- 09:50 Commit **f8d18818** dans le clone, ramené dans `C:\Users\maigr\Dev\mimmoza-front-v2` (`git fetch` : branche
  `urba-1`). Le fetch a laissé `.git\objects\maintenance.lock` (maintenance automatique de git ; suppression et
  déplacement refusés depuis la VM) : **à supprimer par Albé** (§ 11).
- 09:14-09:37 Worktree `C:\Users\maigr\Dev\mimmoza-front-v2-urba` (`worktree add --no-checkout`, `.git` et `gitdir`
  réécrits en chemins Windows, fichiers écrits par lots depuis `git archive`, index construit hors montage) :
  **3 468 / 3 468 fichiers contrôlés (SHA-1)** ; `.env.local` copié (ignoré). Fumée dans le worktree Windows :
  `regles` 8/8, `synthese` 4/4, `agent/urbanisme` 5/5, `urbanisme-golden` 11/11, `registre-golden` 17/17.
  Pas de lien `node_modules` de la VM dans ce worktree (rien à renommer) : la jonction est l'étape 0 du § 10.
- 09:30 Un test existant échouait (`mission-carte-interrupteur` n° 2 : il exige que `...outilsMissionCarte(…)` soit la
  DERNIÈRE ligne de `TOOLS`). Le test n'a PAS été modifié : la ligne d'URBA-1 a été placée AVANT celle de CONFIG-1.

## 1. Audit de l'existant (lecture seule, base 054be145)

### 1.1 Ce qui existe

| Brique | Fichier | Ce qu'elle fait réellement |
|---|---|---|
| `plu-from-parcelle-v2` | `supabase/functions/plu-from-parcelle-v2/index.ts` (185 l.) | Ancienne chaîne parcelle → PLU (table importée). N'est plus le chemin du chat. |
| `terrain-analysis-v1` | `supabase/functions/terrain-analysis-v1/index.ts` (1 099 l.) | Analyse de terrain de l'espace Promoteur (hors chat). |
| `gpu-parcelle-v1` | idem | API Carto GPU au point : commune (`au_rnu`, `commune_littorale`), zones (`libelle`, `typezone`, `idurba`, `nomfic`, `datvalid`, `gpu_status`), prescriptions surf./lin./pct. (codes CNIG BRUTS + `enjeu_probable` heuristique), informations ; prescriptions lues sur la PARCELLE (lot Q3). |
| `plu-reglement-v1` + `_shared/documents/*` | `gpuReglement.ts`, `lectureCiblee.ts`, `reglementIndices.ts`, `dispositionsCommunes.ts` | Règlement écrit récupéré au GPU (document au point, pièces écrites, PDF en cache, texte page par page), lecture CIBLÉE de la zone (dispositions générales + chapitre + lexique), PLUi à indices (Est Ensemble), dispositions communes (stationnement, mixité). Statuts honnêtes : `choix_requis`, `zone_non_reperee`, `selection_trop_longue`, `zonage_seul` (scanné, protégé, trop gros), `aucun_document`. |
| `servitudes-gpu-v1` | idem | SUP au GPU (API Carto), catégorie déduite de `idgen/idass/partition` (AC1, AC2, PM1…), `date_maj`, avertissement « GPU non exhaustif ». |
| `risques-v1` / risk-study | `supabase/functions/risques-v1/index.ts` | Géorisques : radon, zonage sismique, RGA (argiles), cavités, PPR, ICPE, SIS / InfoSols / sites et sols pollués ; couverture `ok/missing/error` par catégorie. |
| `ppr-detail-v1` | idem | PPRN/PPRT/PPRM de la commune (BD GASPAR), statut approuvé/prescrit, dates, test « dans le périmètre » si coordonnées ; PAS le zonage rouge/bleu. |
| `patrimoine-merimee-v1` | idem | Monuments historiques (Mérimée) autour du point. |
| Outils du chat (`copilot-chat/index.ts`) | `get_zonage_plu`, `get_prescriptions_urbanisme`, `get_parcel_plu`, `get_servitudes`, `get_risks_georisques`, `get_ppr_detail`, `get_monuments_historiques` | Chaque outil renvoie sa source ; consignes « n'invente pas », « absence ≠ preuve ». `get_parcel_plu` renvoie le TEXTE des pages lues : c'est le MODÈLE qui en tire les valeurs (article/page cités par lui). |
| Mission « conception » | `copilot-chat/agent/conception.ts` (1 440 l.) | Règles STRUCTURÉES (`RegleConception` : hauteur, niveaux, emprise, reculs, formule de prospect, pleine terre, stationnement, mixité ; statuts confirmé/estimé/manquant ; par secteur ; alternatives ; renvoi au document graphique) — mais extraites par l'IA (lecture du PDF) ou saisies. |
| Enveloppe (site) | `src/spaces/promoteur/plan2d/plan.buildableEnvelope.ts`, `pluEnvelope.geometry.ts` | Enveloppe par reculs (demi-plans, prudente sur parcelle concave). Module pur. |
| Studio `src/core` (dépôt `mimmozia-studio`) | foncier / contraintes / enveloppe | Fonctionne sur données saisies ou injectées (phase 6) ; non relié aux données réelles. |
| Blocs du chat | `_shared/conversation/blocs.ts`, `agent/reponse-blocs.ts`, `src/spaces/copilot/rendu/*` | Contrat UI-2, registre FERMÉ ; composants construits PAR LE CODE (synthèse financière, livrables, variantes, tâches). **Aucun bloc « contraintes réglementaires » ni « carte » n'existe encore.** |
| Export | `src/spaces/copilot/exports/*`, `document/PanneauDocument.tsx` | Toute réponse du chat s'exporte en PDF (impression) et DOCX (`docx`) ; les résultats d'outils y entrent via `buildApiResult` (cartes `apiResultModel.ts`). |

### 1.2 Ce qui manque, point par point

| Point du lot | Existant | Manque |
|---|---|---|
| 1. Extraction fiable des règles | Texte des bonnes pages (zone, sous-zone via `zonesCandidates`, PLUi à indices), source du document. | **Aucune extraction STRUCTURÉE par le code** : valeurs, article, page, document ne sont rattachés que par le modèle. Pas de repérage déterministe des règles alternatives (« sauf », « toutefois », « peut être admis »), des renvois (« article 7 », « document graphique », « plan des hauteurs »), des valeurs propres à un sous-secteur (« En secteur UCa : 9 m »), des emplacements réservés / reculs / hauteurs graphiques (prescriptions GPU relayées mais non rattachées aux règles), des OAP (pièce non lue, jamais signalée comme règle non résolue), d'un PLU en procédure (plusieurs documents au point, statut GPU). Pas de lien GPU par règle. |
| 2. SUP et risques | Chaque source a son outil ; le modèle doit les appeler une à une. | Pas de **fiche unique** listant TOUS les sujets exigés (SUP, PPRI/PPRN/PPRT, argiles, sismicité, radon, ABF/MH, SIS) avec, pour chacun, **source et date** et un statut honnête « constaté / non constaté par la source / non vérifié » (un sujet non interrogé n'est jamais « absent »). |
| 3. Enveloppe indicative | Enveloppe 2D du site (reculs) ; mission conception (volume). | Aucun calcul **par le code depuis les règles extraites** dans le chat, avec la règle LIMITANTE expliquée (emprise vs reculs vs pleine terre ; hauteur vs niveaux vs prospect). |
| 4. Honnêteté | Consignes dans les descriptions d'outils. | Pas de statut global calculé : RNU, carte communale, scanné, règle ambiguë/renvoi → « à vérifier par un professionnel » ; pas de liste des règles non résolues ; rien n'empêche structurellement le mot « conforme ». |
| 5. Document de synthèse | Export PDF/DOCX de toute réponse. | Pas de **document d'urbanisme structuré** (sections fixes, sources, réserves) produit depuis le chat. |

### 1.3 Décisions de conception (avant code)
1. **Un seul outil d'assemblage**, `synthese_urbanisme`, derrière l'interrupteur `COPILOT_SYNTHESE_URBANISME=actif`
   (ÉTEINT par défaut : TOOLS, golden, registre et prompt INCHANGÉS — même patron que `COPILOT_MISSION_CARTE`).
   Il réutilise les exécuteurs EXISTANTS (zonage, prescriptions, servitudes, risques, PPR, MH, règlement lu, contour
   cadastral), injectés depuis `index.ts` (modification minimale et localisée), et passe leurs sorties à des modules PURS.
2. Modules purs nouveaux `supabase/functions/_shared/urbanisme/` : `document.ts` (type de document, RNU/CC, procédure,
   liens GPU), `regles.ts` (extraction déterministe article/page/document, sous-secteurs, alternatives, renvois,
   graphiques, OAP), `risques.ts` (fiche SUP et risques), `enveloppe.ts` (calcul + règles limitantes, géométrie
   réutilisée du site `plan.buildableEnvelope.ts`), `synthese.ts` (statut global, non résolues, document exportable).
3. Le Studio n'est PAS modifié : l'enveloppe réutilise la géométrie du site (déjà importée par le chat via `src/`) ;
   le branchement du Studio `src/core` foncier sur ces règles reste un lot à part (§ 9).
4. Affichage : nouveau bloc du contrat `contraintes_reglementaires` (construit par le code depuis la sortie de
   l'outil, offert au modèle par marqueur), rendu par un composant du registre fermé ; derrière `COPILOT_REPONSE_BLOCS`.
5. Export : carte `apiResultModel` de l'outil → la réponse s'exporte en PDF et DOCX avec les exports existants.
6. Vocabulaire : jamais « conforme » ; statut global ∈ { `indicatif`, `a_verifier_professionnel`, `insuffisant` }.


## 2. Ce qui a été fait

### 2.1 Architecture
```
chat ──► copilot-chat : outil synthese_urbanisme (interrupteur COPILOT_SYNTHESE_URBANISME=actif, éteint par défaut)
           │  sources = exécuteurs EXISTANTS, appelés en parallèle (aucun nouvel appel réseau) :
           │  toolZonagePlu, toolPrescriptionsUrbanisme, lireReglementGpuBrut (plu-reglement-v1 'gpu'),
           │  toolServitudes, toolRisksGeorisques, toolPprDetail, toolMonumentsHistoriques, chercherContourParcelle
           ▼
         plu-reglement-v1, action « synthese » (calcul PUR, aucun réseau)
           └─ _shared/urbanisme/ : document.ts · regles.ts · risques.ts · enveloppe.ts · synthese.ts · bloc.ts
           ▼
         sortie de l'outil : synthèse urba-1 + bloc « contraintes_reglementaires » (revalidé par le contrat dans le chat)
           ├─ carte du chat (apiResultModel) → export Word (modèle de rapport existant)
           ├─ annexe du PDF (impression existante) : documentMarkdown(synthèse), indépendante du texte du modèle
           └─ bloc riche (COPILOT_REPONSE_BLOCS=actif) : composant ContraintesReglementaires du registre fermé
```

### 2.2 Point 1 — extraction des règles (`_shared/urbanisme/regles.ts`)
- Règles : hauteur max (avec mesure égout / acrotère / faîtage si citée), niveaux (R+n), emprise, recul voie (alignement /
  axe distingués), retrait limites (formule de prospect H/2, (H - 3)… + minimum), pleine terre, stationnement.
- Chaque règle : valeur, **article, page, document, extrait mot pour mot, lien** (URL publique du PDF au Géoportail de
  l'urbanisme + `#page=N` ; `null` si l'URL n'est pas connue — aucun lien inventé).
- Sous-secteurs : « En secteur UCa : 9 m » ne s'applique qu'à UCa ; la zone peut être précisée par l'utilisateur (`zone_code`).
- PLUi à indices (Est Ensemble) : segment de l'indice dans sa fiche, valeurs par bande principale / secondaire.
- Règles graphiques : renvoi au document graphique / plan des hauteurs → « à vérifier » ; prescriptions du GPU
  (emplacements réservés, hauteurs, reculs, EBC, mixité, OAP…) classées par leur libellé officiel (codes CNIG bruts).
- OAP, renvois d'article, dispositions propres à une commune → « à vérifier » + point non résolu.
- Règles alternatives (« toutefois », « sauf », « peut être admis ») : listées ; une valeur portée par une phrase
  d'exception n'est JAMAIS prise pour la règle (ex. FICTIF : alignement 0 m, exception « retrait de 4 m »).
- Plusieurs valeurs applicables → « ambiguë » (Ascain UC 6 : 20 m de l'axe de la RD 918 / 5 m / 10 m de l'alignement).
- PLU en procédure : plusieurs documents au point, statut GPU ≠ production, mention « modification n° », « révision en
  cours », « projet arrêté »… → « version à vérifier » (jamais affirmé).
- Thème d'un article : titre ; sinon numérotation de l'ancien R.123-9 **seulement** pour un article préfixé d'une zone.
- Corrections faites sur le texte RÉEL pendant la mise au point : exclusions par fenêtre (pas par phrase : « avant tous
  travaux d'affouillement » excluait la hauteur de 7 m) ; renvoi = « à l'article … » et pas le titre de l'article ;
  bande la plus PROCHE avant la valeur (« BP : R+5 BS : R+3 »).

### 2.3 Point 2 — SUP et risques (`_shared/urbanisme/risques.ts`)
Neuf sujets TOUJOURS listés : SUP, PPRI, PPRN, PPRT, argiles, sismicité, radon, ABF / abords MH / sites / SPR, sols pollués.
Statuts : constaté / non constaté par la source / à vérifier / non vérifié ; source, **date de la donnée** (approbation
du PPR, mise à jour de la SUP ; « non publiée » sinon) et **date de consultation**. Le règlement lu qui cite un secteur
inondable / PPRI fait passer le PPRI à « à vérifier » s'il n'est pas constaté au point.

### 2.4 Point 3 — enveloppe indicative (`_shared/urbanisme/enveloppe.ts`)
Emprise plafond = min(CES × S ; S × (1 − pleine terre) ; aire intérieure aux reculs) ; hauteur plafond = min(hauteur
max ; prospect sur limites appliqué au recul) ; niveaux (3 m supposés, et règle R+n) ; surface de plancher BRUTE =
emprise × niveaux. Règle limitante nommée avec son article et sa page ; hypothèses et éléments non pris en compte
écrits (façade sur rue non identifiée → recul le plus fort sur tout le pourtour ; valeurs ambiguës → la plus restrictive).
Géométrie : même méthode que `src/spaces/promoteur/plan2d/plan.buildableEnvelope.ts` (demi-plans), réécrite en 25
lignes car ce fichier du site n'est pas importable par Deno (imports sans extension) et pour ne rien tirer de `src/`.
**Le Studio n'a pas été modifié** (pas de worktree `mimmozia-studio-urba`) : son `src/core` foncier travaille sur des
données saisies ; le brancher sur ces règles est un lot à part.

### 2.5 Point 4 — honnêteté
Statut global ∈ { indicatif, à vérifier par un professionnel, insuffisant } — aucune valeur « conforme » n'existe, ni
dans la synthèse, ni dans le contrat du bloc. RNU, carte communale, règlement non lu / scanné / protégé → « insuffisant »,
aucune règle, aucune enveloppe. Points non résolus listés (40 au plus). Tests : aucune phrase « est conforme »,
« conforme au PLU »… dans la synthèse, le document, la carte (§ 5).

### 2.6 Point 5 — document de synthèse
`documentMarkdown` (sections : statut, document applicable, règles, contraintes au plan, servitudes et risques,
enveloppe, points non résolus, sources, mention légale). Export **depuis le chat**, avec l'existant :
- PDF (impression) : annexe « Synthèse d'urbanisme (assemblée par le code) » ajoutée à `buildCopilotResponsePrintHtml` ;
- Word : `buildResponseReport` prend le titre « Synthèse d'urbanisme — IDU, commune » et la mention légale ; la carte
  de l'outil y entre comme section (règles, risques, contraintes, points ouverts).

## 3. Blocs AVANT → APRÈS (fichiers existants)

### 3.1 `supabase/functions/copilot-chat/index.ts` (modifications minimales et localisées : 5 endroits)
AVANT (import) :
```ts
import { missionCarteActive } from '../_shared/mission-carte/configurateur.ts';
import { grapheDeVersion, lireProjet, lireVersionParId } from '../_shared/projet/depot.ts';
```
APRÈS :
```ts
import { missionCarteActive } from '../_shared/mission-carte/configurateur.ts';
// URBA-1 : synthèse d'urbanisme dans le chat, derrière COPILOT_SYNTHESE_URBANISME=actif (éteint : TOOLS, golden et registre inchangés).
import { executerSyntheseUrbanisme, OUTIL_URBANISME, outilsUrbanisme, type SourcesUrbanisme, urbanismeActif, urbanismePertinent } from './agent/urbanisme.ts';
import { chercherContourParcelle } from './agent/conception.ts';
import { grapheDeVersion, lireProjet, lireVersionParId } from '../_shared/projet/depot.ts';
```
AVANT (TOOLS) :
```ts
  ...OUTILS_BIM17,
  // CONFIG-1 : mission à la carte — AUCUN outil ajouté quand COPILOT_MISSION_CARTE n'est pas « actif ».
  ...outilsMissionCarte((k) => Deno.env.get(k)),
];
```
APRÈS :
```ts
  ...OUTILS_BIM17,
  // URBA-1 : synthèse d'urbanisme — AUCUN outil ajouté quand COPILOT_SYNTHESE_URBANISME n'est pas « actif ».
  ...outilsUrbanisme((k) => Deno.env.get(k)),
  // CONFIG-1 : mission à la carte — AUCUN outil ajouté quand COPILOT_MISSION_CARTE n'est pas « actif ».
  ...outilsMissionCarte((k) => Deno.env.get(k)),
];
```
AVANT (exécution) :
```ts
  if (name === OUTIL_MISSION_CARTE && missionCarteActive((k) => Deno.env.get(k))) return await executerOutilMissionCarte(…) as ToolResult;
  switch (name) {
```
APRÈS :
```ts
  if (name === OUTIL_MISSION_CARTE && missionCarteActive((k) => Deno.env.get(k))) return await executerOutilMissionCarte(…) as ToolResult;
  // URBA-1 (interrupteur COPILOT_SYNTHESE_URBANISME) : assemblage par le code des exécuteurs EXISTANTS ci-dessous.
  if (name === OUTIL_URBANISME && urbanismeActif((k) => Deno.env.get(k))) return await executerSyntheseUrbanisme(input, sourcesUrbanisme(input, ctx) as unknown as SourcesUrbanisme, new Date()) as ToolResult;
  switch (name) {
```
AVANT (sélection des outils du tour) :
```ts
    ...(missionCartePertinente([userText, texteAssistantPrecedent], (k) => Deno.env.get(k)) ? [OUTIL_MISSION_CARTE] : []),
```
APRÈS :
```ts
    ...(missionCartePertinente([userText, texteAssistantPrecedent], (k) => Deno.env.get(k)) ? [OUTIL_MISSION_CARTE] : []),
    // URBA-1 : synthèse d'urbanisme (interrupteur COPILOT_SYNTHESE_URBANISME ; éteint, jamais proposée).
    ...(urbanismePertinent([userText, texteAssistantPrecedent], (k) => Deno.env.get(k)) ? [OUTIL_URBANISME] : []),
```
AJOUT (juste avant `async function toolZonagePlu`) : `function sourcesUrbanisme(input, ctx)` — 30 lignes qui branchent
les exécuteurs existants et l'appel `plu-reglement-v1 { action: 'synthese', entree }`.

### 3.2 `supabase/functions/plu-reglement-v1/index.ts`
AVANT :
```ts
    const r = body.action === 'extraire' ? await actionExtraire(body)
      : body.action === 'gpu' ? await actionGpu(body)
      : { statut: 'erreur', message: "action inconnue (attendu : 'gpu' ou 'extraire')" };
```
APRÈS :
```ts
    const r = body.action === 'extraire' ? await actionExtraire(body)
      : body.action === 'gpu' ? await actionGpu(body)
      : body.action === 'synthese' ? actionSynthese(body)
      : { statut: 'erreur', message: "action inconnue (attendu : 'gpu', 'extraire' ou 'synthese')" };
```
+ import de `construireSynthese` / `blocContraintes` et `function actionSynthese(body)` (10 lignes, pure).

### 3.3 `supabase/functions/_shared/conversation/blocs.ts`
AVANT :
```ts
  | BlocVideo | BlocVisiteVirtuelle | BlocAction | BlocConfigurateurMission;
…
  'configurateur_mission',
];
```
APRÈS :
```ts
  | BlocVideo | BlocVisiteVirtuelle | BlocAction | BlocConfigurateurMission | BlocContraintesReglementaires;
…
  'configurateur_mission', 'contraintes_reglementaires',
];
```
+ types `LigneContrainte`, `EnveloppeAffichee`, `BlocContraintesReglementaires`, `lienPublicAdmis` (liens limités à
geoportail-urbanisme.gouv.fr et georisques.gouv.fr), libellé, et le `case 'contraintes_reglementaires'` du validateur.

### 3.4 `supabase/functions/copilot-chat/agent/reponse-blocs.ts`
AVANT :
```ts
    : nomOutil === 'projet_etat' ? [variantesDepuisEtat(sortie), grilleDepuisEtat(sortie), tachesDepuisEtat(sortie)]
    : [];
```
APRÈS :
```ts
    : nomOutil === 'projet_etat' ? [variantesDepuisEtat(sortie), grilleDepuisEtat(sortie), tachesDepuisEtat(sortie)]
    : nomOutil === 'synthese_urbanisme' ? [contraintesDepuisSynthese(sortie)]
    : [];
```
+ `contraintesDepuisSynthese` (revalide le bloc reçu), résumé du bloc, libellé de progression.

### 3.5 `supabase/functions/_shared/registre/meta-copilot.ts`
`META_INTERRUPTEURS` reçoit `synthese_urbanisme` (famille urbanisme, lecture, confirmation « jamais », services listés).
Éteint, l'outil n'est pas dans TOOLS : `registre.json` inchangé.

### 3.6 Front
- `rendu/RegistreBlocs.tsx`, `rendu/registreTypes.ts` : `contraintes_reglementaires: ContraintesReglementaires` (nouveau
  composant `rendu/composants/ContraintesReglementaires.tsx`) ; `rendu.css` : 2 règles de couleur (jamais de vert).
- `rendu/demo/donneesSynthetiques.ts` : un exemple FICTIF (exigé par `rendu.test.ts` pour tout type du contrat).
- `results/apiResultModel.ts` : profil + `case 'synthese_urbanisme'` (carte et export Word).
- `exports/responseExportModel.ts` : AVANT `for (const call of params.response.toolCalls) {` ; APRÈS, juste avant,
  titre « Synthèse d'urbanisme — … » et mention légale quand la réponse porte une synthèse.
- `utils/exportCopilotPdf.ts` : `ExportableMessage.toolCalls?` (facultatif) et annexe PDF de la synthèse.

### 3.7 Banc `evals/copilot/bim17/banc-agent.ts`
Champ `urbanisme?` des scénarios, sources simulées (Ascain RÉEL + API FICTIVES), outil proposé SEULEMENT dans ces
scénarios, trois scénarios U01-U03 (règle ambiguë → à vérifier ; PPRI cité avec source et date ; RNU).

## 4. Taille ajoutée au graphe de copilot-chat
Mesure : somme des octets des fichiers atteints depuis `copilot-chat/index.ts` par les imports NON « type »
(script de la VM, imports relatifs). Base 054be145 : **186 fichiers, 4 758 516 octets**. URBA-1 : 187 fichiers.
Ajouts : `agent/urbanisme.ts` **+9 040** ; `index.ts` +3 123 ; `blocs.ts` +5 611 ; `reponse-blocs.ts` +956 ;
`meta-copilot.ts` +606 → **≈ +19,3 Ko (+0,4 %)**. Aucun JSON, aucune donnée de test, rien de `src/` (le contour
cadastral vient de `agent/conception.ts`, déjà dans le graphe par `agent/mission.ts`). L'extraction des règles, la fiche
des risques, l'enveloppe et la synthèse (≈ 65 Ko) sont dans le graphe de **plu-reglement-v1**, pas de copilot-chat.
Les jeux d'essai (`_shared/urbanisme/fixtures/jeux.ts`) ne sont importés que par des tests et par le banc.

## 5. Tests exacts (VM Linux, Node 22.23.5 ; Deno absent → adaptateur ; AUCUNE commande coupée n'est comptée)
`$S = ./supabase/functions/copilot-chat/__outils__/deno-node.mjs` ; Deno : `node --experimental-transform-types --no-warnings --import $S --test <f>`, un processus par fichier, budget ≤ 78 s par appel (un fichier coupé est relancé EN ENTIER).

| Suite | Résultat |
|---|---|
| NOUVEAUX `_shared/urbanisme/` : `regles` / `document` / `risques` / `enveloppe` / `synthese` (4 cas) | **8/8 / 4/4 / 3/3 / 3/3 / 4/4** |
| NOUVEAUX `copilot-chat/agent/urbanisme` / `urbanisme-golden` (interrupteur ALLUMÉ, références `__golden__/urbanisme/` créées par `MAJ_GOLDEN=1` sur CE test seulement) | **5/5 / 11/11** |
| Golden `registre-golden` SANS régénération / `mission-carte-golden` | **17/17 / 11/11** |
| Sécurité `securite-p0-bilan` / `_shared/auth/appelant` | 7/7 / 7/7 |
| Registre `registre` / `registre-integration` / `couts` | 9/9 / 4/4 / 5/5 |
| Blocs `conversation/blocs` (modifié, § 6) / `reponse-blocs` / `mission-carte-interrupteur` | 12/12 / 7/7 / 3/3 |
| Suite Deno complète (150 fichiers : copilot-chat, _shared, projet-core-v1, import-plans-v1, agent-proactif-v1) | **1 220 réussis / 11 échecs** = les 11 anciens d'environnement (PGlite : `contrat-sql`, `extension-sql`, `studio-sql`, `studio`, `vis04/10/14/18b/19-temoins-sql`, `conception-c9` n° 18 ; `unpdf` : `extractionPdf`). INTEGRATION-4 : 1 182 / 11 sur 143 fichiers |
| `npm test` : 197 fichiers (`scripts/lancer-tests.mjs`), `node --import ./scripts/crochets-tests.mjs --test`, un par un | **1 442 / 0** : 1 427 / 12 au premier passage, les 12 dans les 9 fichiers `studio3d` connus (esbuild Windows) → relancés avec l'esbuild Linux (`ESBUILD_MODULE`) : 70/70 ; `conceptionLogique`, `chiffrageBilanChat`, `rapportExport` coupés sur le montage, relancés EN ENTIER avec la copie locale de `exceljs`/`docx` (`/tmp/i4lnm`) : 12/12, 3/3, 10/10. Dont NOUVEAU `apiResultModel.urbanisme` 2/2, `rendu` 19/19, `responseExport` 9/9, `apiResultModel.cartesPlu` 6/6 |
| evals `notation` + `orch2-banc` + `integration3-banc` ; `node --test evals/copilot/criteres.test.ts` | 6/6 + 4/4 + 2/2 ; 37/37 |
| Banc à blanc `banc-agent.ts --a-blanc` | rc 0, **26 scénarios joués et notés** (23 + U01-U03), 2/26 réussis (modèle factice, comme avant : 2/23) |
| tsc `copilot-chat/index.ts` (config commitée) | **0 erreur** (rc 0, relancé après le dernier changement d'index.ts) |
| tsc serveur strict `noUnused*` (modules `_shared/urbanisme/*`, tests, `agent/urbanisme`, `reponse-blocs`, `blocs`, `meta-copilot`, `plu-reglement-v1`) | **0 erreur dans le code d'URBA-1** ; 2 erreurs d'environnement dans `plu-reglement-v1` (module `npm:unpdf` absent, `Deno.serve` absent des déclarations minimales) ; `blocs.test.ts` : 4 TS2352 déjà présentes à la base (vérifié sur 054be145) |
| tsc front (`tsconfig.app.json` étendu aux 8 fichiers front touchés + test) | **rc 0** (1er passage : 2 erreurs de MON code, `ExportableMessage.toolCalls`, corrigées) |
| ESLint (config du dépôt) sur les 31 fichiers nouveaux ou modifiés | **0 erreur** |

Non lancés : `deno test` / `deno check` réels (Deno absent), `npm test` et `tsc -b` sous Windows, tests navigateur.
**Validation sur données réelles des API (GPU, API Carto, Géorisques) : NON faite** — réseau refusé (§ 0).

## 6. Tests existants modifiés
1. `supabase/functions/_shared/conversation/blocs.test.ts` — **règle changée** : le contrat a désormais 15 types.
   AVANT : « un message complet couvre les 14 types », `blocs.length, 14`. APRÈS : 15 types, un bloc
   `contraintes_reglementaires` synthétique ajouté à l'exemple (même méthode que CONFIG-1 pour le 14e type).
2. `supabase/functions/copilot-chat/mission-carte-golden.test.ts`, test « complétude » — **règle changée** :
   `META_INTERRUPTEURS` porte maintenant deux interrupteurs. AVANT : `TOOLS ⇄ META_COPILOT ∪ META_INTERRUPTEURS`.
   APRÈS : `TOOLS ⇄ META_COPILOT ∪ { mission_carte }` (l'interrupteur allumé dans ce test) + `META_INTERRUPTEURS.mission_carte` existe.
Golden éteint et `registre.json` : NON régénérés, inchangés.

## 7. Jeux de test (origine, date, licence)
| Cas exigé | Jeu | Nature |
|---|---|---|
| Grande ville, PLU complexe | `PAGES_GRANDE_VILLE_FICTIF` (sous-secteur UGb, plan des hauteurs, OAP, renvoi d'article, alignement + exception, modification n° 3) | **FICTIF** |
| PLUi intercommunal | PLUi Est Ensemble, `200057875_reglement_20260223.pdf`, extraits relevés par Mimmoza le 10/11/2026 (repris du lot C5) | **RÉEL** (texte) ; réponses d'API FICTIVES |
| RNU / carte communale | `zonageRnu`, idurba `…_CC_…`, règlement scanné | **FICTIF** |
| PPRI + ABF | Règlement du PLU d'Ascain zone UC (`supabase/functions/_data/ascain-uc-articles.json`, déjà au dépôt, date d'extraction non documentée) ; PPRI, SUP AC1, Mérimée | Règlement **RÉEL** ; risques **FICTIFS** |
Licence : documents d'urbanisme = actes administratifs publiés ; le Géoportail de l'urbanisme annonce la Licence
Ouverte Etalab pour ses données — **à confirmer par Albé**. Aucun jeu réel nouveau n'a été enregistré (réseau refusé).

## 8. Parcours dans le chat (interrupteurs à allumer sur un environnement d'essai)
Secrets : `COPILOT_SYNTHESE_URBANISME=actif` (outil) ; `COPILOT_REPONSE_BLOCS=actif` (bloc riche, facultatif) ;
`COPILOT_FN_PLU_REGLEMENT`, `COPILOT_FN_GPU`, `COPILOT_FN_SERVITUDES`, `COPILOT_FN_RISKS`, `COPILOT_FN_PPR`,
`COPILOT_FN_MERIMEE` déjà en place.
1. « Fais-moi la synthèse d'urbanisme du 3 chemin X à Ascain » → `get_parcelle_depuis_adresse` puis `synthese_urbanisme`
   (modes advanced et report).
2. Mimmo répond : statut (« à vérifier par un professionnel »), règles avec article et page (hauteur 7 m à l'égout ou
   l'acrotère, art. UC 10 p. 29 ; emprise 40 % art. UC 9 ; recul sur voie ambigu 5 / 10 m, 20 m de l'axe de la RD 918),
   servitudes et risques datés, enveloppe (emprise plafond, hauteur, règle limitante), points non résolus.
3. Avec `COPILOT_REPONSE_BLOCS` : le composant « Contraintes réglementaires » s'affiche à l'endroit choisi par Mimmo.
4. « C'est en secteur UCa » → `synthese_urbanisme { zone_code: 'UCa' }` → hauteur 9 m.
5. Boutons du message : **PDF** (annexe « Synthèse d'urbanisme ») et **Word** (titre et sections de la synthèse).

## 9. Ce qui reste pour 100 %
- **Validation sur données réelles** (réseau refusé ici) : rejouer les quatre cas sur Paris ou Lyon, un PLUi, une commune
  au RNU, une parcelle en PPRI + abords MH, et comparer à une lecture humaine.
- Règles graphiques : la VALEUR d'une hauteur ou d'un recul reporté au plan n'est pas lue (pas d'API qui la publie) ;
  idem zonage rouge / bleu des PPR. Seuls le libellé et la présence sont connus.
- OAP : la pièce n'est pas lue (seul le renvoi est signalé).
- Procédures : la liste officielle des procédures en cours n'est pas interrogée (indices seulement).
- Enveloppe : façade sur rue non identifiée (recul le plus fort partout), règle de hauteur relative à la voie non
  calculée, pas d'épannelage par bande ; le Studio (`src/core` foncier) n'est pas encore branché sur ces règles.
- Réglages sous Windows : `npm test`, `tsc -b`, et un essai navigateur du composant et des exports.

## 10. Commandes PowerShell (Windows, worktree `C:\Users\maigr\Dev\mimmoza-front-v2-urba`)
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2-urba
# 0. Jonction node_modules (le lien de la VM a été renommé node_modules.lien-vm)
cmd /c mklink /J node_modules ..\mimmoza-front-v2\node_modules
$env:GIT_PAGER = "cat"; git log --oneline -3
# 1. Tests URBA-1 (Deno via l'adaptateur Node)
$S = "./supabase/functions/copilot-chat/__outils__/deno-node.mjs"
foreach ($f in "supabase/functions/_shared/urbanisme/regles.test.ts","supabase/functions/_shared/urbanisme/document.test.ts","supabase/functions/_shared/urbanisme/risques.test.ts","supabase/functions/_shared/urbanisme/enveloppe.test.ts","supabase/functions/_shared/urbanisme/synthese.test.ts","supabase/functions/copilot-chat/agent/urbanisme.test.ts","supabase/functions/copilot-chat/urbanisme-golden.test.ts","supabase/functions/copilot-chat/registre-golden.test.ts","supabase/functions/copilot-chat/mission-carte-golden.test.ts","supabase/functions/_shared/conversation/blocs.test.ts") { node --experimental-transform-types --no-warnings --import $S --test $f }
# 2. Front
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/results/apiResultModel.urbanisme.test.ts src/spaces/copilot/rendu/rendu.test.ts
npm test
npx tsc -p tsconfig.app.json --noEmit
node node_modules/typescript/bin/tsc -p supabase/functions/copilot-chat/__outils__/tsc/tsconfig.index.json
# 3. Banc à blanc
node --experimental-transform-types --no-warnings --import $S evals/copilot/bim17/banc-agent.ts --a-blanc --seulement U01,U02,U03
# 4. Démonstration visuelle du composant (données FICTIVES)
npm run dev   # puis http://localhost:5173/src/spaces/copilot/rendu/demo/index.html (page de démonstration des blocs, données FICTIVES ; adresse à confirmer)
```


## 11. Commits, restes, verrous
| Dépôt | Branche | Commits | Worktree |
|---|---|---|---|
| Site | `urba-1` (base `mpp-integration-4` 054be145) | f8d18818 (code, tests, journal) ; puis commit du journal final | `C:\Users\maigr\Dev\mimmoza-front-v2-urba` |
| Studio | — | aucun (non modifié, pas de worktree `mimmozia-studio-urba`) | — |
Rien poussé, rien déployé, aucune migration, aucune écriture en base, aucun appel au modèle. Zones marché / DVF / loyers
non touchées. Restes (suppression interdite depuis la VM) : `mimmoza-front-v2\.git\objects\maintenance.lock` (laissé
par le `git fetch`, à supprimer : `Remove-Item C:\Users\maigr\Dev\mimmoza-front-v2\.git\objects\maintenance.lock`
quand aucun git ne tourne) ; `mimmoza-front-v2\.git\worktrees\mimmoza-front-v2-urba\locked` (verrou de création,
inoffensif ; `git worktree unlock ..\mimmoza-front-v2-urba` le retire). Dans la VM : `/tmp/urba` (clone),
`$HOME/urba` (scripts et journaux de tests, non commités).

## 12. Récapitulatif pour Codex (autonome)
```
LOT URBA-1 — urbanisme de Mimmoza (dépôt mimmoza-front-v2, branche urba-1, base mpp-integration-4 054be145, commit f8d18818
+ commit du journal). Worktree : C:\Users\maigr\Dev\mimmoza-front-v2-urba. Rien poussé / déployé / appliqué en base.

CE QUI EXISTE MAINTENANT
- supabase/functions/_shared/urbanisme/ (modules PURS, sans réseau) :
  document.ts (PLU/PLUi/POS/CC/PSMV/RNU depuis du_type ou idurba, liens GPU, indices de procédure),
  regles.ts (extraction déterministe : hauteur, niveaux, emprise, recul voie, retrait limites + formule, pleine terre,
  stationnement ; article, page, document, extrait, lien #page=N ; sous-secteurs, bandes, alternatives, renvois,
  graphique, OAP ; statuts extraite / a_verifier / ambigue / non_reglementee ; points non résolus),
  risques.ts (9 sujets toujours listés : SUP, PPRI, PPRN, PPRT, argiles, sismicité, radon, ABF/MH, sols pollués ;
  constaté / non constaté / à vérifier / non vérifié ; source, date de la donnée, date de consultation),
  enveloppe.ts (emprise = min(CES, pleine terre, reculs), hauteur = min(Hmax, prospect), niveaux, SDP brute, règle limitante),
  synthese.ts (statut global indicatif / a_verifier_professionnel / insuffisant — JAMAIS « conforme » ; documentMarkdown),
  bloc.ts (bloc contraintes_reglementaires), fixtures/jeux.ts (jeux de test, jamais importés par index.ts).
- plu-reglement-v1 : action « synthese » (calcul pur ; corps { action:'synthese', entree }).
- copilot-chat : outil synthese_urbanisme (agent/urbanisme.ts, types seulement) derrière COPILOT_SYNTHESE_URBANISME=actif
  (éteint : golden et registre.json inchangés) ; modes advanced/report ; 5 points de câblage dans index.ts ; +19 Ko au graphe.
- Contrat des blocs : type contraintes_reglementaires (liens limités à geoportail-urbanisme.gouv.fr et georisques.gouv.fr),
  composant rendu/composants/ContraintesReglementaires.tsx, sortie revalidée dans reponse-blocs.ts (COPILOT_REPONSE_BLOCS).
- Export : carte apiResultModel 'synthese_urbanisme' (Word), annexe PDF dans exportCopilotPdf.ts.
- Banc evals/copilot/bim17 : scénarios U01 (règle ambiguë), U02 (PPRI + ABF), U03 (RNU).

TESTS (VM, adaptateur Node pour Deno) : nouveaux 40/40 (regles 8, document 4, risques 3, enveloppe 3, synthese 4, agent 5, golden allumé 11, front 2) ; golden éteint 17/17 sans régénération ; golden allumé urbanisme
11/11 ; mission-carte 11/11 ; Deno 150 fichiers 1 220 / 11 (anciens d'environnement) ; npm test 197 fichiers 1 442 / 0 ;
tsc index.ts 0 ; tsc front des fichiers touchés 0 ; ESLint 0 sur 31 fichiers ; banc à blanc 26 scénarios rc 0.
Tests existants modifiés (règle changée) : blocs.test.ts (15 types au lieu de 14) ; mission-carte-golden.test.ts
(complétude limitée aux interrupteurs allumés). Données : Ascain UC et PLUi Est Ensemble RÉELS (textes déjà au dépôt),
le reste FICTIF ; réseau public refusé dans la VM : validation sur données réelles À FAIRE.

À FAIRE ENSUITE : valider sur 4 parcelles réelles ; lire les valeurs des règles graphiques et des OAP ; liste officielle
des procédures ; enveloppe avec façade sur rue identifiée et épannelage par bande ; brancher le Studio (src/core foncier) ;
sous Windows : supprimer .git\objects\maintenance.lock, jonction node_modules, npm test, tsc -b ; allumer les
interrupteurs sur un environnement d'essai après déploiement de plu-reglement-v1 ET copilot-chat (après TAILLE-1).
```
