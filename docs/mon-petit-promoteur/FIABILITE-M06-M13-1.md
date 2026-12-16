# FIABILITE-M06-M13-1 — M06 et M13 : répondre prudemment au lieu de rembourser

Agent FIABILITE-M06-M13-1, 16/12/2026. Branche `fiabilite-m06-m13-1`, partie de `chiffrage-1` (7f174a60), elle-même sur
la production `d499e9aa`. Base de production `fwvrqngbafqdaekbdfnm` lue **uniquement par SELECT**. Rien poussé, rien
déployé, aucune migration, aucun paquet installé, aucune dépense, aucun test existant ni golden modifié.

Interrupteur : **`COPILOT_MISSION_M06_M13_ROBUSTES=actif`** (secret individuel ou liste `COPILOT_INTERRUPTEURS`, lu par
`valeurInterrupteur` / `lireEnv` de `_shared/config/interrupteurs.ts` ; **éteint par défaut** ; seule la valeur exacte
`actif` allume ; éteint = comportement actuel à l'octet, vérifié par les tests « ÉTEINT … au mot près »).

---

## 1. Les exécutions réelles de M06 et M13 (14 derniers jours) et leur cause exacte

Source : `agent_mission_modules` (statut, raison, jetons), `agent_missions` (terrain saisi), `copilot_tool_calls`
(sortie complète de `mission_carte` « valider » : blocs de M01, M03, M05, M06, M13). Toutes les missions sont des essais
d'Albé (un seul compte actif).

| Mission (date UTC) | Terrain saisi | M06 | M13 | Remboursé | Cause exacte (rejouée en test) | Corrigé par |
|---|---|---|---|---|---|---|
| `bb9c2d18` (09/12 08 h 19) | 6 parc de la Bérengère, Saint-Cloud (`92064000AC0030`, 37 082 m²) | livré (389 j.) | **remboursé** 309 j. : « aucune vente d’appartement NEUF dans l’étude de marché DVF » ; M17 retiré | 309 j. | Étude M05 : **3 ventes en VEFA** à 2 km / 24 mois (< 5, aucune médiane) ; à l'époque, M13 n'avait aucun préalable : panne directe (`m13`, `mission-carte-reels.ts`, « prix === null ») | **Déjà corrigé avant ce lot** : préalable « élargir puis demander » (5 km / 36 mois, commune / 60 mois) puis repli **ECLN** (`COPILOT_MISSION_REPLI_ECLN`, allumé) → Hauts-de-Seine 6 738 €/m² TTC (2026-T3, 773 réservations) → **M13 livré** ; sans ECLN, la mission **attend** le prix (question), jamais remboursée. Rejoué : test `bb9c2d18 (réel)` |
| `330b348d` (15/12 09 h 19) | « Ascain, parcelles AI0001 et AI0002 » | **remboursé** 389 j. : « enveloppe constructible non calculée par la synthèse d’urbanisme : aucun programme sans règle chiffrée » | retiré (dépend de M06), 309 j. ; M17, M18 retirés | 698 j. | (1) M01 a géocodé le texte comme « **Chemin des Parcelles, Aubigny-sur-Nère** » (confiance 33 %) → parcelle `18015000AW0739` ; (2) M03 : règlement écrit **non lu** (« chapitre de la zone Ub non repéré »), enveloppe nulle ; (3) M06 : aucune SDP et **aucune question posée** → panne. La sortie de M03 ne contient pas le bloc « Aucune règle chiffrée lue — à compléter » : soit `COPILOT_MISSION_M06_QUESTION` n'était pas encore en service à 9 h 19, soit une valeur secondaire avait été lue (dans ce cas, le trou existe encore aujourd'hui, voir § 2) | (1) M01-COMMUNE-1 (`COPILOT_M01_COMMUNE_GARDEE`, en service d'après la sortie de 15 h 15 : « terrain désigné par sa référence cadastrale ») ; (2)-(3) **ce lot** : M06 pose la question « hauteur + emprise » même quand d'autres règles sont lues |
| `e089d883` (15/12 15 h 15) | `64065000AI0001, 64065000AI0002` (parcel_ids) | **remboursé** 389 j. : « enveloppe constructible non calculée (règle de hauteur relative à la voie (alignement opposé) : non calculée…) » | retiré, 309 j. | 698 j. | La synthèse n'a porté que sur **AI0001 (66 m², bande de terrain)** : `COPILOT_MISSION_MULTI_PARCELLES` pas encore en service → reculs 10 m sur tout le pourtour → **emprise plafonnée à 0 m²** → SDP 0 (hauteur 7 m lue, 2 niveaux). Le message citait un point « non pris en compte » (hauteur relative à la voie) qui **n'était pas la cause** | Assiette des deux parcelles : `COPILOT_MISSION_MULTI_PARCELLES` (allumé depuis : mission suivante livrée, 2 349 m², 1 774 m² de SDP) ; **ce lot** : la raison dit la vraie règle limitante et propose l'unité foncière |
| `a4f9f4c4` (15/12 16 h 52) | `64065000AI0001, 64065000AI0002 à Ascain` | **livré** (389 j.) | **livré** (309 j.) | 0 | — (unité foncière de 2 parcelles, enveloppe partielle acceptée, prix d'acquisition saisi) | — |

Bilan : M06 2 livrés / 4, M13 1 livré / 4 (+ `bb9c2d18`) — conforme à l'audit du 16/12. **Aucune** des pannes n'était
due au moteur de bilan lui-même ; les deux retraits de M13 du 15/12 viennent de M06.

## 2. Ce qui pouvait encore échouer aujourd'hui (interrupteurs listés allumés) et ce que fait le lot

1. **M06, trou de la question** — `prealableM06` (`mission-carte-saisie.ts`) ne pose la question « hauteur + emprise »
   (MISSION-M06-1) que si M03 n'a lu **aucune** valeur (`a_completer`). Si M03 a lu une valeur secondaire (recul, pleine
   terre, stationnement…) mais **ni emprise ni hauteur ni niveaux**, le préalable ne rend rien et M06 tombe en panne,
   remboursé. → **Allumé** : même question, textes exacts (« Mimmoza n’a lu ni la hauteur maximale (ou le nombre de
   niveaux) ni l’emprise au sol maximale… »), réponse « R+1, emprise 40 % » → plafond « déclaré par l’utilisateur, non
   vérifié » ; « je ne sais pas » → remboursé, raison exacte. Aucune valeur n'est supposée.
2. **M06, raison trompeuse** — quand la SDP est nulle ou absente, la raison listait les « points non pris en compte » comme
   cause. → **Allumé** : `causePanneM06` dit la vraie cause (emprise nulle sous les reculs avec la règle citée ; hauteur
   inférieure à un niveau de 3 m ; emprise ou hauteur non lue) et, pour une emprise nulle, propose de désigner toutes les
   parcelles (unité foncière). **Le remboursement est gardé** : aucun programme n'est calculable.
3. **M13** — aucune panne réelle restante : le prix neuf manquant est traité (élargir → ECLN → question), les retraits du
   15/12 viennent de M06. **Aucun code M13 dans ce lot** (voir décision D-FIA-2 : le « prix de l'ancien décoté » proposé
   par l'audit contredit la décision d'Albé du 09/12).
4. **Voies de repli non retenues, faute d'honnêteté** : « emprise × hauteur PLU » est déjà la voie normale (et la voie
   `programme_lu`) ; les **règles RNU** ne fixent ni hauteur ni emprise chiffrées (le code le dit déjà, « règles nationales
   non chiffrées par Mimmoza ») : aucun chiffre RNU n'est produit ; le **plafond saisi** existe déjà
   (`COPILOT_MISSION_PLAFOND_SAISI`). Aucune n'est inventée ici.

## 3. Correctifs (AVANT / APRÈS)

### 3.1 Nouveau module `supabase/functions/copilot-chat/agent/mission-m06-m13-robustes.ts`

Interrupteur `m06M13RobustesActif(lire?)`, `causePanneM06(u)` (pur), `avecReglesPartiellesM06(base)` (préalable enrichi,
inerte si M03 a lu une emprise, une hauteur, des niveaux, une SDP > 0, ou est déjà « à compléter »).

### 3.2 `mission-carte-reels.ts` — panne de M06

AVANT
```ts
function m06(plafondSaisi = false, chiffres = false, garde = false): Executeur {
…
    if (sdp === null || sdp <= 0) {
      const manque = (Array.isArray(u.manquants) ? (u.manquants as string[]) : []).slice(0, 3).join(' ; ');
      throw new PanneModule(`enveloppe constructible non calculée par la synthèse d’urbanisme${manque ? ` (${manque})` : ''} : aucun programme sans règle chiffrée`);
    }
```
APRÈS
```ts
function m06(plafondSaisi = false, chiffres = false, garde = false, robustes = false): Executeur {
…
    if (sdp === null || sdp <= 0) {
      // FIABILITE-M06-M13-1 (interrupteur allumé) : la vraie règle limitante (emprise nulle, hauteur < 1 niveau, valeurs non lues).
      if (robustes) throw new PanneModule(causePanneM06(u));
      const manque = (Array.isArray(u.manquants) ? (u.manquants as string[]) : []).slice(0, 3).join(' ; ');
      throw new PanneModule(`enveloppe constructible non calculée par la synthèse d’urbanisme${manque ? ` (${manque})` : ''} : aucun programme sans règle chiffrée`);
    }
```

### 3.3 `mission-carte-reels.ts` — préalable de M06

AVANT
```ts
  const m06p = question ? prealableM06({ ...(chiffres ? { chiffres: true } : {}), question: true }) : chiffres ? prealableM06({ chiffres: true }) : prealableM06();
```
APRÈS
```ts
  const m06p0 = question ? prealableM06({ ...(chiffres ? { chiffres: true } : {}), question: true }) : chiffres ? prealableM06({ chiffres: true }) : prealableM06();
  // FIABILITE-M06-M13-1 (avec COPILOT_MISSION_M06_QUESTION ; éteint : même préalable qu'avant) : règles lues sans hauteur ni emprise → question.
  const m06p = question && (o.m06m13Robustes ?? m06M13RobustesActif()) ? avecReglesPartiellesM06(m06p0) : m06p0;
```
(+ option `m06m13Robustes?: boolean` dans `OptionsExecuteursReels` et dans les options de `prealablesReels` ; M06 reçoit
`o.m06m13Robustes ?? m06M13RobustesActif(o.lire)` dans `executeursReels` ; import du nouveau module.)

### 3.4 `mission-carte-reels.ts` — titre du plafond déclaré (`m06Declare`)

AVANT
```ts
    `> **Synthèse d’urbanisme : aucune règle chiffrée lue, à compléter**${d.motif_m03 ? …
```
APRÈS
```ts
    `> **Synthèse d’urbanisme : ${d.regles_partielles ? 'ni hauteur ni emprise au sol lues' : 'aucune règle chiffrée lue'}, à compléter**${d.motif_m03 ? …
```

### 3.5 `mission-carte-saisie.ts` — `reglesDeclareesOuQuestion` exportée, variante « partielle »

AVANT
```ts
/** Préalable de M06 quand M03 n'a lu aucune règle chiffrée (interrupteur allumé) : valeurs déclarées, panne motivée, ou question. */
function reglesDeclareesOuQuestion(c: ContextePrealable, u: Obj): Readonly<Record<string, unknown>> {
…
    throw new PanneModule(`aucune règle chiffrée lue par Mimmoza${motif ? …
…
    code: c.ligne.code, champ: CHAMP_REGLES_DECLAREES, question: QUESTION_REGLES_M06,
    explication: `${precision}La synthèse d’urbanisme n’a lu aucune règle chiffrée pour ce terrain${…
…
    source: `… (aucune règle chiffrée lue par Mimmoza)`,
  };
```
APRÈS
```ts
export const QUESTION_REGLES_M06_PARTIELLES = 'Mimmoza n’a lu ni la hauteur maximale (ou le nombre de niveaux) ni l’emprise au sol maximale pour ce terrain : quelle hauteur maximale (en mètres) ou quel nombre de niveaux, et quelle emprise au sol maximale (en % du terrain ou en m²) lisez-vous dans votre règlement ? Vous pouvez aussi répondre « je ne sais pas ».';
const LU_PARTIEL = 'ni hauteur maximale (ou nombre de niveaux) ni emprise au sol maximale lues par Mimmoza';
export function reglesDeclareesOuQuestion(c: ContextePrealable, u: Obj, o: { readonly partielle?: boolean } = {}): Readonly<Record<string, unknown>> {
  const partielle = o.partielle === true;
…
    throw new PanneModule(`${partielle ? LU_PARTIEL : 'aucune règle chiffrée lue par Mimmoza'}${motif ? …
…
    code: c.ligne.code, champ: CHAMP_REGLES_DECLAREES, question: partielle ? QUESTION_REGLES_M06_PARTIELLES : QUESTION_REGLES_M06,
    explication: `${precision}La synthèse d’urbanisme n’a lu ${partielle ? 'ni hauteur maximale (ou nombre de niveaux) ni emprise au sol maximale' : 'aucune règle chiffrée'} pour ce terrain${…
…
    source: `… (${partielle ? 'ni hauteur ni emprise lues par Mimmoza' : 'aucune règle chiffrée lue par Mimmoza'})`,
    ...(partielle ? { regles_partielles: true as const } : {}),
  };
```
(+ champ facultatif `regles_partielles?: true` dans `ProgrammeReglesDeclarees`.) Sans `o.partielle` : textes d'avant.

## 4. Tests

Nouveau fichier `supabase/functions/copilot-chat/agent/fiabilite-m06-m13-1.test.ts` — **12 tests**, entrées recopiées
des sorties réelles enregistrées (données publiques du cadastre, aucun nom de personne) :

| Test | Cause rejouée |
|---|---|
| interrupteur : éteint par défaut, « actif » seul, secret ou liste | — |
| `e089d883` ÉTEINT : même raison qu'en production, **au mot près** | emprise 0 m² sous reculs (66 m²) |
| `e089d883` ALLUMÉ : vraie règle limitante + unité foncière ; remboursé, aucune question | idem |
| `330b348d` : M03 « à compléter » → question déjà posée aujourd'hui | règlement non lu |
| `330b348d` ÉTEINT, M03 non « à compléter » : même raison qu'en production, **au mot près** | trou de la question |
| `330b348d` ALLUMÉ : question « hauteur + emprise » (textes exacts), la mission attend | idem |
| `330b348d` ALLUMÉ, « R+1, emprise 40 % » : plafond déclaré 427 m² × 2 = 854 m², titre exact | idem |
| `330b348d` ALLUMÉ, « je ne sais pas » : remboursé, raison exacte | idem |
| garde : préalable enrichi inerte (emprise, hauteur, niveaux, SDP, « à compléter ») | non-régression |
| `causePanneM06` : hauteur < 1 niveau, emprise seule, hauteur seule | — |
| `bb9c2d18` : ECLN 92 → **M13 livré**, aucun prix tiré de l'ancien | 3 VEFA < 5 |
| `bb9c2d18`, repli ECLN éteint : la mission attend le prix, pas de remboursement | idem |

Le géocodage « Aubigny-sur-Nère » de `330b348d` est déjà couvert par `m01-commune-1.test.ts` (non modifié, vert).

### Vérifications (conteneur 2 cœurs ; Deno absent : tests des fonctions sous Node avec `deno-node.mjs`, un processus par fichier)

| Contrôle | chiffrage-1 (référence) | fiabilite-m06-m13-1 |
|---|---|---|
| tsc `copilot-chat/index.ts` (`__outils__/tsc/tsconfig.index.json`) | 0 | **0** (et 0 avec le nouveau test ajouté dans une copie temporaire non commitée de la configuration) |
| `npx tsc -b` (site) | 0 | **0** |
| `npm test` | 2 545 / 2 529 / 0 | **2 545 / 2 529 / 0** (16 ignorés ; aucun fichier `src/` touché) |
| tests fonctions (453 fichiers, un processus par fichier) | 3 129 verts / 16 rouges connus | **3 141 verts** (+12 : `fiabilite-m06-m13-1.test.ts`) / **16 rouges, les mêmes fichiers** (Deno-only / PGlite : extractionPdf, agent-action-envoyer, C9, contrat-sql, extension-sql, studio-sql, studio, vis04/10/14/18b/19-sql, interior-architect ×4), 10 todo, 9 ignorés |
| taille copilot-chat (copie de déploiement) | 3 825 966 o | **3 830 516 o** (320 fichiers ; plafond 4 000 000) |

## 5. Ce que verra Albé (interrupteur allumé)

- **Terrain dont le règlement lu donne un recul ou une pleine terre, mais ni hauteur ni emprise** : au lieu de
  « Programme et faisabilité : remboursé », la mission s'arrête sur M06 et demande, dans le chat :
  > Mimmoza n’a lu ni la hauteur maximale (ou le nombre de niveaux) ni l’emprise au sol maximale pour ce terrain : quelle
  > hauteur maximale (en mètres) ou quel nombre de niveaux, et quelle emprise au sol maximale (en % du terrain ou en m²)
  > lisez-vous dans votre règlement ? Vous pouvez aussi répondre « je ne sais pas ».

  Réponse « R+1, emprise 40 % » → M06 livré sous le titre « Programme et faisabilité — règles déclarées par l’utilisateur,
  non vérifiées », encadré « Synthèse d’urbanisme : ni hauteur ni emprise au sol lues, à compléter », « au plus N
  logements » ; M13 et les documents reprennent. « je ne sais pas » → M06 remboursé, M13 retiré, comme aujourd'hui.
- **Parcelle trop petite pour les reculs** (cas `e089d883`) : M06 toujours remboursé, mais la raison devient :
  > Panne : aucune surface constructible sur le terrain étudié (66 m²) (zone UC) : l’emprise bâtie y est nulle — L'emprise
  > bâtie est plafonnée à 0 m² par la règle « Reculs : 10 m sur tout le pourtour (voie 10 m, limites 3 m minimum) » (…).
  > Aucun programme n’est calculé. Si le projet réunit plusieurs parcelles, désignez-les toutes (unité foncière) :
  > l’enveloppe sera recalculée sur l’ensemble. Points non pris en compte par la synthèse (ils ne sont pas la cause) : …
- **Bilan sans ventes neuves proches** : rien de nouveau (déjà en production) : repère ECLN départemental dit comme tel,
  ou question du prix HT.

## 6. Décisions pour Albé

- **D-FIA-1 — allumer `COPILOT_MISSION_M06_M13_ROBUSTES`** (recommandé : oui). Aucun prix changé, aucun chiffre supposé ;
  effet seulement quand M06 tombait en panne. Dépend de `COPILOT_MISSION_M06_QUESTION` (allumé) pour la question.
- **D-FIA-2 — M13 : « prix de l'ancien décoté » (piste de l'audit du 16/12) — non fait.** Il contredit votre décision du
  09/12 (« jamais de prix inventé, ni de coefficient ancien + prime », commentaire de `mission-carte-saisie.ts`). Le repli
  ECLN la remplace déjà. À confirmer : on garde ECLN puis la question (recommandé).
- **D-FIA-3 — parcelle inconstructible sous les reculs : rembourser ou livrer le constat ?** Le lot garde le remboursement
  (rien de calculable comme programme). Option : livrer M06 comme « constat : aucune surface constructible sur cette
  parcelle seule » (facturé), avec M13 retiré. Recommandé : garder le remboursement.
- **D-FIA-4 — état réel des interrupteurs à confirmer au tableau de bord** : `COPILOT_M01_COMMUNE_GARDEE` et
  `COPILOT_URBA_CHIFFRES` (déduits allumés des sorties du 15/12 ; absents de la liste remise à cet agent). Sans
  `COPILOT_M01_COMMUNE_GARDEE`, la panne de `330b348d` (Aubigny-sur-Nère) peut revenir.
- **D-FIA-5 — piste suivante (non faite, touche le moteur de mission)** : quand M06 est remboursé mais que le client a
  saisi un nombre de logements souhaité (`COPILOT_CARTE_PROGRAMME`), M13 pourrait chiffrer ce programme sous hypothèses
  dites ([H] surface moyenne, ratio SHAB/SDP) au lieu d'être retiré. Demande de changer l'arrêt des dépendants
  (`_shared/mission-carte/execution.ts`) : lot séparé, à décider.

## 7. Bascule (PowerShell, Albé)

Fonction à redéployer : **copilot-chat** seulement (`--no-verify-jwt`). Aucun fichier du site, aucune migration.

```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
$ProjectRef = 'fwvrqngbafqdaekbdfnm'
git fetch "$HOME\Downloads\fiabilite-m06-m13-1.bundle" fiabilite-m06-m13-1:fiabilite-m06-m13-1
git checkout main; git merge --ff-only fiabilite-m06-m13-1
# 1. copilot-chat (verify_jwt = false) — inerte tant que l'interrupteur est éteint
node scripts/preparer-deploiement.mjs copilot-chat
if ($LASTEXITCODE -eq 0) { node scripts/taille-fonction.mjs copilot-chat --max 4000000 }
if ($LASTEXITCODE -eq 0) { npx supabase functions deploy copilot-chat --project-ref $ProjectRef --no-verify-jwt --yes }
git push origin main
# 2. interrupteur, APRÈS la décision D-FIA-1 (partir de la VRAIE valeur en production)
$Actuels = '<valeur actuelle de COPILOT_INTERRUPTEURS, recopiée du tableau de bord Supabase>'
$Liste = $Actuels + ',COPILOT_MISSION_M06_M13_ROBUSTES'
npx supabase secrets set "COPILOT_INTERRUPTEURS=$Liste" --project-ref $ProjectRef
```
Si `main` contient déjà d'autres lots non compris dans cette branche, remplacer `git merge --ff-only` par
`git merge fiabilite-m06-m13-1` (le seul fichier partagé avec chiffrage-1 est `mission-carte-reels.ts`, déjà inclus).

Retour : `npx supabase secrets set "COPILOT_INTERRUPTEURS=$Actuels" --project-ref $ProjectRef` (effet immédiat, sans
redéploiement). Code : `git revert` des commits FIABILITE-M06-M13-1 puis redéployer copilot-chat.

Essai : mission à la carte « Faisabilité » sur une seule petite parcelle en bande (ex. `64065000AI0001` seule) → M06
remboursé avec « aucune surface constructible … plafonnée à 0 m² … désignez-les toutes (unité foncière) ».
