# LECTURE-M02-1 — rendre vendable M02 « Lecture du plan déposé » (16/12/2026)

Branche `lecture-m02-1`, partie de **main 3de15f87** (MEP 48). Rien n'a été poussé, déployé, migré ni publié ; aucune
grille n'a été modifiée ; base de production `fwvrqngbafqdaekbdfnm` lue **uniquement par SELECT**. Aucun plan réel de
tiers dans le dépôt : les essais utilisent le corpus FICTIF du Studio déjà présent
(`supabase/functions/import-plans-v1/tests/fixtures/corpus-studio/C11-maison-r1-projet-dxf-plans/`).

## 1. État des lieux (main 3de15f87 + production)

### Ce qui existe pour lire un plan

| Brique | État |
|---|---|
| Lecteur de plans (paquet du Studio `_shared/importPlans/importPlans.mjs`, 3,2 Mo) | Lit DXF et PDF vectoriel ; rend une **carte** (`mimmoza.plan-reconnu/1`) : niveaux, murs, ouvertures, pièces (nom, surface, **nature** lue / mesurée / déduite / supposée), emprise, sommes écrites et mesurées, hauteur sous plafond, incertitudes, questions, plan de masse. Ne reconnaît **pas** de « logement » en tant que tel. |
| Edge `import-plans-v1` (verify_jwt **true**) | Appelée sous le JWT de l'utilisateur ; lit le bucket `copilot-pieces-jointes` ; planche lourde ou scan → service moteur (`moteur_jobs`, exige un projet rattaché) ; lecture faite dans le navigateur (`<chemin>.lecture-plan.json`) réutilisée. |
| Outil du chat `analyser_plan` (`agent/outil-analyser-plan.ts`) | Famille BIM-17 : présent seulement si `COPILOT_MIMMO_BIM17=actif` (actif en production) et vertical promoteur ; la page dépose les DXF/DWG (et PDF) dans le bucket ; copilot-chat ajoute au message la note « [PLAN(S) JOINT(S) — chemins pour analyser_plan … ] », persistée avec le message. |
| Site : import dans la maquette 3D / « Mimmoza dessine » | Lecture dans le navigateur (Web Worker), maquette enregistrée dans `maquettes_3d` — **sans passer par le chat**. |
| M02 dans la mission à la carte | Catalogue : `M02 Lecture du plan déposé`, 0 €, `bientot`, exécutant `moteur`, dépend de M01 (obligatoire) ; M06 le « conseille ». **Aucun exécutant** dans `mission-carte-reels.ts` (vendu, il serait « Exécutant non branché » → remboursé). |
| Grille en base | `billing_catalogue_versions` active **2026-12-i** ; ligne M02 : `prix_ht_eur 0`, `statut_offre 'bientot'`. |

### Pourquoi M02 est « bientôt »

Personne ne l'a jamais branché : aucun exécutant, et rien ne dit à la mission **quel** fichier lire (le configurateur
ne prend pas de fichier). La grille le laisse donc « bientôt » (0 €).

### Pourquoi `analyser_plan` n'a jamais été appelé en production (constaté en base, SELECT)

- `copilot_tool_calls` : **0** appel d'un outil dont le nom contient « plan ».
- `copilot_messages` : **aucun** message utilisateur portant la note de plan joint, un `.dxf` ou le marqueur « Plan de la maison joint ».
- `storage.objects` (`copilot-pieces-jointes`) : **un seul** plan déposé depuis l'origine — un PDF le 11/12 à 14 h 03 dans un dossier
  `brouillon-…`, avec sa lecture navigateur (`.lecture-plan.json`) ; la maquette « Kaufman&Broad… A0-4 » est créée dans
  `maquettes_3d` à 14 h 03 min 30 s, et **aucun message de chat** n'existe entre 13 h 55 et 14 h 40.

Conclusion : ce n'est ni la description de l'outil, ni un interrupteur, ni une perte du fichier par le chat — **aucun
plan n'a jamais été envoyé au chat** ; la seule lecture réelle est passée par l'import de la maquette 3D. Le chemin
chat → `analyser_plan` est en place (note, sélection de l'outil par `agentPertinent` sur « plan », mode quick inclus),
mais jamais exercé. M02 dans la mission est la façon de le faire exercer et de le vendre.

### Chemin le plus court retenu

Pas de nouvel écran ni de nouvelle fonction : M02 relit, dans la conversation, le **dernier dépôt de plans** (chemins
notés par copilot-chat dans le message de l'utilisateur) et appelle l'outil **existant** `analyser_plan` (donc
`import-plans-v1`, même identité JWT) avec `enregistrer: false`. Il restitue, à partir de la carte, ce qu'un promoteur
attend : niveaux, pièces, surfaces, logements reconnus, chacun avec son niveau de confiance.

## 2. Ce qui est fait

### Fichiers

| Fichier | Rôle |
|---|---|
| `supabase/functions/copilot-chat/agent/mission-m02.ts` (nouveau) | interrupteur, dépôt de plans de la conversation, exécutant de M02, restitution, branchement `avecMissionM02` |
| `supabase/functions/copilot-chat/agent/mission-m02.test.ts` (nouveau) | 13 tests (bout en bout sur le corpus fictif) |
| `supabase/functions/copilot-chat/index.ts` | import + enveloppe `avecMissionM02` autour de `avecMissionDeFond(dependancesReelles(…))` (12 lignes) |
| `docs/mon-petit-promoteur/LECTURE-M02-1.md` | ce journal |

Aucun test existant ni golden modifié ; aucune grille, migration ou SQL d'écriture.

### Comportement allumé

- **Dépôt de plans** (`depotPlansDesTextes`) : message reçu à ce tour, puis les 30 derniers messages de l'utilisateur
  de la conversation (`copilot_messages`, client service_role filtré sur `user_id` du JWT et `conversation_id`), du plus
  récent au plus ancien ; on prend le premier message qui contient des chemins `.pdf` / `.dxf` **du dossier de
  l'utilisateur** (`validerCheminPieceJointe`, brouillons compris), 12 au plus. Un DWG n'est pas lu (décision du 09/12).
- **Lecture** : `analyser_plan({ pieces_jointes, enregistrer: false })` via `executeTool` (registre, budget, JWT) ;
  la mission ne crée **aucune** version du projet.
- **Restitution** (bloc texte « Lecture du plan déposé ») : fichiers lus, statut (complète / partielle), échelle,
  nombre de niveaux (avec sa nature), tableau par niveau (emprise, surfaces écrites, contours mesurés, pièces nommées,
  hauteur sous plafond), tableau des pièces nommées par niveau avec **confiance** (lue → élevée, mesurée → bonne,
  déduite → moyenne, supposée → faible), espaces sans nom comptés à part, **écarts > 10 %** entre surface écrite et
  mesurée signalés sans choisir, logements, plan de masse s'il est reconnu, incertitudes (bloquantes d'abord), questions.
- **Logements** : comptés **seulement** quand des étiquettes de logement sont lues sur le plan (« Logement A01 », « Lgt »,
  « T3 », « Appartement », « Studio »…). Sinon : « non lus », avec au plus un **indice** (nombre de séjours nommés) dit
  explicitement « ce n'est pas un comptage de logements ». Aucune valeur n'est complétée.
- **Données pour l'aval** : `donnees.plan_lu` (fichiers, niveaux, pièces avec nature et confiance, logements avec
  `nombre_lu` null quand rien n'est lu). Aucun module ne les consomme encore (M06 « conseille » M02).
- **Pannes → M02 non débité, remboursé, rien montré** : aucun plan dans la conversation ; outil en erreur (dont 422
  « projet requis » d'une planche lourde) ; plan confié au service moteur et non terminé (en file / en cours / échec) ;
  dossier PDF dont les pages sont à choisir ; aucune pièce ni emprise lue. Service moteur **terminé** avec sa carte : lu.
- **Devis** : M02 « disponible » dans la grille active **et** aucun plan dans la conversation (ou lecture impossible) →
  M02 « impossible ici » avec la raison « aucun plan (PDF vectoriel ou DXF) joint à cette conversation : joignez le plan
  au chat, puis redemandez le devis » (jamais vendu pour rien). M02 « bientôt » (grille 2026-12-i) : la conversation
  n'est même pas lue, rien n'est ajouté. Une lecture de la conversation par appel (mémorisée du devis à l'exécution).
- Reprise d'une mission en attente (`rattacher`) : M02 branché aussi.

### AVANT / APRÈS — `supabase/functions/copilot-chat/index.ts`

AVANT (import) :
```ts
import { executerAnalyserPlanDistant, notePlansJoints, OUTIL_ANALYSER_PLAN, sortiePourModele } from './agent/outil-analyser-plan.ts';
```
APRÈS :
```ts
import { executerAnalyserPlanDistant, notePlansJoints, OUTIL_ANALYSER_PLAN, sortiePourModele } from './agent/outil-analyser-plan.ts';
// LECTURE-M02-1 : M02 « Lecture du plan déposé » dans la mission à la carte (interrupteur COPILOT_MISSION_M02_LECTURE, éteint).
import { avecMissionM02, sourcePlansConversation } from './agent/mission-m02.ts';
```

AVANT (outil `mission_carte`, fin de l'objet d'`avecMissionDeFond`) :
```ts
  if (name === OUTIL_MISSION_CARTE && missionCarteActive((k) => Deno.env.get(k))) return await executerOutilMissionCarte(input, ctx as unknown as Record<string, unknown>, avecMissionImages(avecMissionFilm(avecMissionM07(avecMissionDeFond(dependancesReelles({
    …
    varianteRetenue: (ctx as unknown as Record<string, unknown>).variante_retenue_tour ?? null,
  }), (k) => Deno.env.get(k)), (k) => Deno.env.get(k), {
```
APRÈS :
```ts
  if (name === OUTIL_MISSION_CARTE && missionCarteActive((k) => Deno.env.get(k))) return await executerOutilMissionCarte(input, ctx as unknown as Record<string, unknown>, avecMissionImages(avecMissionFilm(avecMissionM07(await avecMissionM02(avecMissionDeFond(dependancesReelles({
    …
    varianteRetenue: (ctx as unknown as Record<string, unknown>).variante_retenue_tour ?? null,
  }), (k) => Deno.env.get(k), {
    // LECTURE-M02-1 (interrupteur COPILOT_MISSION_M02_LECTURE, éteint : dépendances rendues telles quelles) : M02 lit le
    // dernier plan joint à la conversation avec l'outil analyser_plan (executeTool, même contexte et même identité JWT
    // que les autres modules ; sans enregistrer de version du projet).
    executer: executeTool, ctx, auth,
    plans: sourcePlansConversation(getAdmin, {
      userId: auth?.userId ?? null,
      conversationId: typeof (ctx as unknown as Record<string, unknown>).conversation_id === 'string' ? (ctx as unknown as Record<string, unknown>).conversation_id as string : null,
      texteDuTour: typeof (ctx as unknown as Record<string, unknown>).message_utilisateur === 'string' ? (ctx as unknown as Record<string, unknown>).message_utilisateur as string : null,
    }),
  }), (k) => Deno.env.get(k)), (k) => Deno.env.get(k), {
```
Placement choisi pour ne toucher aucun test de câblage existant : `executeTool` est passé **par référence** (aucun
nouvel appel `executeTool(` dans index.ts : les comptes de `lecture-reponses`, `securite-p0-bilan` restent justes) et
le texte `recapLisible: true, }), { admin: getAdmin, lire:` reste intact (`mission-multi-parcelles-ui-2`). Une
première version (enveloppe autour de `dependancesReelles` avec un appel direct) faisait rougir ces trois tests : corrigée.
L'exécutant appelle `executer(nom, entrée, ctx, auth)` avec **quatre** arguments, comme `dependancesReelles` (testé).

Éteint, `avecMissionM02` rend **le même objet** (testé) : aucune lecture, aucun appel, sortie identique à l'octet près.

## 3. Interrupteur

`COPILOT_MISSION_M02_LECTURE` — via `valeurInterrupteur` (secret individuel, sinon liste `COPILOT_INTERRUPTEURS`) ;
seule la valeur exacte `actif` allume (`Actif`, `oui`, ` actif` : éteint — testé). Retour arrière : retirer le secret
(ou le mettre à `desactive`) ; la grille repassée à « bientôt » suffit aussi à ne plus vendre M02.

## 4. Vérifications (conteneur 2 cœurs ; Deno absent : fonctions sous Node avec `deno-node.mjs`)

| Vérification | main 3de15f87 (référence) | lecture-m02-1 |
|---|---|---|
| `npm test` | 2 608 / 2 592 / 0 échec / 16 ignorés | **2 608 / 2 592 / 0 / 16** (identique) |
| `npx tsc -b` | 0 erreur | **0 erreur** |
| `tsc -p supabase/functions/copilot-chat/__outils__/tsc/tsconfig.index.json` | sans sortie | **sans sortie** |
| `mission-m02.test.ts` | — | **13 / 13** |
| tests des fonctions (un processus par fichier) | voir § 4 bis | voir § 4 bis |
| `node scripts/preparer-deploiement.mjs copilot-chat` | 3 849 791 o | **3 862 974 o** (+13 183 ; plafond 4 000 000 ; marge 137 026) ; `--verifier` : 0 écart |

### 4 bis. Tests des fonctions

461 fichiers (`deno-node.mjs`, `--experimental-transform-types`, un processus par fichier, 2 en parallèle) :
**3 177 verts** (= 3 164 de BANQUE-REPRISE-1 + 13 de `mission-m02.test.ts`), 9 todo, 9 ignorés, **22 fichiers rouges —
les 22 MÊMES que main** (BANQUE-REPRISE-1 § vérifications) : 16 connus (Deno-only / PGlite : extractionPdf,
agent-action-envoyer, conception-c9, contrat-sql, extension-sql, studio-sql, studio, vis04/10/14/18b/19-sql,
interior-architect ×4) + 6 d'environnement de ce lanceur (carte-foncier-1, mep-28-interactions, mission-fond-projet,
parcours-integration-8, tout-en-ligne-1, tout-en-ligne-1-bout-en-bout). Aucun golden régénéré ni modifié.

### Ce que prouvent les 13 tests de `mission-m02.test.ts`
1. seule « actif » allume (secret ou liste) ; l'outil appelé est bien `analyser_plan` ;
2. éteint : même objet rendu, zéro lecture, zéro appel (simulation aussi inchangée) ;
3. allumé + M02 « bientôt » : exécutant ajouté (chat et reprise), conversation non lue, impossibles inchangés ;
4. allumé + M02 « disponible » : sans plan (ou lecture en panne) → « impossible ici » avec la raison ; avec plan → vendable ; une seule lecture ;
5. dépôt : chemins de la note réelle `notePlansJoints`, dernier dépôt d'abord, autre utilisateur / `.lecture-plan.json` / image ignorés, sans doublon ;
6. source réelle : filtres exacts sur `copilot_messages` ; panne de base → message du tour seul ; sans identité → rien ;
7. **bout en bout** : 2 DXF fictifs (RDC + R+1) → handler `import-plans-v1` → `analyser_plan` → M02 livré (0 € « inclus »), `enregistrer: false`, tableau par niveau exact (« Rez-de-chaussée | 108 m² (mesurée) | 279,09 m² (lue) | 69,85 m² (supposée) »), **les 16 surfaces de pièces affichées sont toutes des surfaces de la carte**, logements « non lus », écart RDC signalé ;
8. données transmises (niveaux, natures, confiance, `nombre_lu: null`) et artefact `plan_lu:…` ;
9. étiquettes de logement lues → comptées ; confiance par nature ;
10. 5 pannes (sans plan, outil en erreur, PDF non lu, service moteur en file, pages à choisir) → remboursé intégralement (grille d'essai à 29 €), rien montré ;
11. payant (grille d'essai à 29 €) : livré, débité une seule fois ;
12. service moteur terminé avec sa carte : lu normalement ;
13. câblage d'index.ts : `executeTool` par référence, appelé avec quatre arguments (contexte du tour, identité JWT), enveloppe à sa place.

## 5. Ce que verra Albé

- **Interrupteur éteint (défaut)** : rien ne change.
- **Interrupteur allumé, grille 2026-12-i (M02 « bientôt »)** : rien de visible non plus (M02 reste grisé « bientôt »).
- **Interrupteur allumé + M02 publié « disponible »** :
  - dans une conversation **sans** plan joint : au configurateur, M02 est « impossible ici — aucun plan (PDF vectoriel
    ou DXF) joint à cette conversation : joignez le plan au chat, puis redemandez le devis » ;
  - après avoir joint un plan (DXF, ou PDF issu d'un logiciel de dessin) dans le chat puis demandé la mission : M02
    cochable ; à la validation, la carte de mission montre « Lecture du plan déposé » (tableaux par niveau et par pièce,
    confiance, logements, écarts, incertitudes, questions) ; le chat aura aussi, au tour du dépôt, appelé
    `analyser_plan` lui-même (carte du plan avec aperçu) — c'est ce qui fera enfin apparaître l'outil dans
    `copilot_tool_calls`.
  - Le plan lu est le **dernier** dépôt de la conversation : si un PDF qui n'est pas un plan (règlement de PLU…) a été
    joint après, c'est lui qui est lu → panne honnête, M02 remboursé.

## 6. Ce qu'il faut pour ouvrir M02 à la vente (rien de cela n'est fait ici)

Ordre impératif : **interrupteur avant grille** (sinon M02 vendu sans exécutant → « Exécutant non branché », remboursé).

1. Fusionner `lecture-m02-1` dans la branche de mise en production, puis (PowerShell, à la racine du dépôt) :
   ```powershell
   node scripts/preparer-deploiement.mjs copilot-chat
   node scripts/preparer-deploiement.mjs copilot-chat --verifier
   npx supabase functions deploy copilot-chat --project-ref fwvrqngbafqdaekbdfnm
   ```
   (`copilot-chat` : `verify_jwt = false` dans `supabase/config.toml`, inchangé — la fonction vérifie elle-même le
   JWT ; `import-plans-v1` n'est **pas** modifiée, pas à redéployer.)
2. Allumer : `npx supabase secrets set COPILOT_MISSION_M02_LECTURE=actif --project-ref fwvrqngbafqdaekbdfnm`
   (ou l'ajouter à la liste `COPILOT_INTERRUPTEURS`).
3. **Administration › Tarifs** (publication d'une nouvelle grille, ex. 2026-12-j ; pas de migration) :
   module **M02** — statut `bientot` → `disponible` ; prix : **à décider** (D-M02-1). Aucun changement de structure
   (codes, dépendances, packs) : l'empreinte reste cohérente.
4. Essai réel conseillé : nouvelle conversation, joindre les deux DXF **fictifs** du corpus
   (`supabase/functions/import-plans-v1/tests/fixtures/corpus-studio/C11-maison-r1-projet-dxf-plans/`), demander
   « mission à la carte pour <adresse> », cocher M02, valider. Attendu : M02 livré, tableau RDC 108 m² / R+1.
   Puis vérifier en base :
   `select tool_name, status, created_at from copilot_tool_calls where tool_name = 'analyser_plan' order by created_at desc limit 5;`

## 7. Décisions pour Albé

- **D-M02-1 — prix de M02.** Aujourd'hui 0 € (ligne « inclus » du devis). Proposition : l'ouvrir d'abord à **0 €**
  (aucun risque commercial, fait exercer la lecture et la remplit en base), puis fixer un prix après 3 ou 4 lectures
  réelles réussies. Si payant d'emblée : un prix modeste (l'essai à 29 € est un prix de TEST, pas une recommandation).
- **D-M02-2 — enregistrer la lecture comme version du projet depuis la mission ?** Aujourd'hui non (`enregistrer: false`,
  lecture seule ; le chat, lui, enregistre quand on lui demande de lire le plan).
- **D-M02-3 — brancher la lecture sur M06** (programme à partir des surfaces lues plutôt que du gabarit) : lot suivant.
- **D-M02-4 — mission en tâche de fond** (`COPILOT_MISSION_ASYNC`, éteint) : M02 enveloppe le mode « fond » de
  l'extérieur ; une mission lancée en tâche de fond n'a donc PAS l'exécutant de M02 (ni la route planifiée, qui n'a pas
  le JWT de l'utilisateur exigé par `import-plans-v1`) → M02 « exécutant non branché », remboursé. Mode synchrone
  (production actuelle) : branché. À traiter avant d'allumer l'asynchrone (lire M02 dans la première tranche du chat).
- **D-M02-5 — choix du fichier** : on lit le **dernier** dépôt. Option future : proposer au configurateur le choix du
  plan quand plusieurs dépôts existent.
- Délai : un module a 40 s dans la mission (`DELAI_MODULE_MS`) ; l'appel à `import-plans-v1` est borné à 45 s. Un DXF
  de maison se lit en ≈ 0,5 s dans le test ; une planche lourde part au service moteur (→ panne honnête, « où en est
  la lecture du plan ? » dans le chat).
