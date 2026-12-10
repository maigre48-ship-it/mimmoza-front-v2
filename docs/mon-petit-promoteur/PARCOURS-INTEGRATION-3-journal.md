# PARCOURS-INTEGRATION-3 — journal (10/12/2026)

Branche `parcours-integration-3`, créée depuis `mission-m06-1` (6f48417b, qui contient `mission-m07-1` 7b779372, lui-même
construit sur `parcours-integration-2` 083e4b4f). C'est LA branche unique à remettre à la conversation des mises en
production. Pas de push, aucun déploiement, aucune dépense, aucun appel à l'API Anthropic, au chat de production ni à la
base, aucun prix modifié, aucune donnée inventée. Dossier principal du site laissé sur `main`.

NON fusionnées (autre chemin) : `bilan-bascule-3`, `bilan-base-1`, toutes les branches banque.

| Commit | Contenu |
|---|---|
| `cb13572e` | fusion de `config-m07-front-1` (9cb4c8a6) — aucun conflit |
| `5df98615` | fusion de `urba-ruptures-1` (104fdcd3) — aucun conflit |
| `df845991` | fusion de `urba-rnu-1` (b0729676) — 6 conflits, tous « ajout des deux côtés », résolus en gardant les deux (§ 2) |
| `778b63b3` | test d'intégration `copilot-chat/agent/parcours-integration-3.test.ts` (Riguepeu, vrai `rnu.ts`) |
| (ce commit) | ce journal |

Aucune assertion existante modifiée. Aucun golden créé ni régénéré (registre 17/17, mission-carte 11/11, urbanisme 11/11) :
pas de commit « GOLDEN À VALIDER PAR ALBÉ ». Le correctif du banc (`MISSION-M07-1-banc-copie.patch`) n'a été appliqué que
dans une copie non versionnée ; aucune version adaptée n'est commitée.

## 1. Fusions

Journaux lus avant de fusionner : MISSION-M06-1, MISSION-M07-1, CONFIG-M07-FRONT-1 (+ PARCOURS-AFFICHAGE-1), URBA-RUPTURES-1,
URBA-RNU-1.

1. **`config-m07-front-1`** (base commune 7b779372) : la branche ne touche que `src/spaces/copilot/rendu/**` et ses journaux ;
   `mission-m06-1` ne touche que `supabase/functions/**`. Fusion automatique, 19 fichiers, aucun conflit.
2. **`urba-ruptures-1`** (base commune 083e4b4f) : `_shared/urbanisme/*`, `plu-reglement-v1/index.ts`, fixtures. Aucun
   fichier commun avec `mission-m06-1` / `config-m07-front-1`. Fusion automatique, aucun conflit.
3. **`urba-rnu-1`** (base commune 083e4b4f) : conflits dans `synthese.ts` (×4) et `plu-reglement-v1/index.ts` (×2) avec
   `urba-ruptures-1`, qui ajoutaient chacune des lignes au MÊME endroit. Résolution : les deux ajouts gardés, ruptures puis
   RNU (§ 2). Rien de perdu : chaque ligne des deux côtés est présente.

Dépendance sémantique vérifiée : l'accroche `synthese.rnu` de mission-m06-1 (`secteurRnu` dans `mission-carte-reels.ts`)
lit `rnu.constructibilite.statut` et `rnu.constructibilite.secteur.secteurs[0].{libelle,typesect}` : c'est exactement la
forme produite par le vrai `syntheseRnu` de `rnu.ts` (test d'intégration, § 3.1).

## 2. Conflits (AVANT / APRÈS)

AVANT = les deux côtés du conflit (HEAD = mission-m06-1 + config-m07-front-1 + urba-ruptures-1 ; b0729676 = urba-rnu-1 ;
la base 083e4b4f n'avait AUCUNE ligne à ces endroits, sauf le conflit 2.5).

### 2.1 `_shared/urbanisme/synthese.ts` — imports

AVANT (HEAD)
```ts
import { alertesPerimetreAttente, alertesPourGabarit, alerteTerrainBati, niveauxDepuisGraphiques, type AlerteUrbanisme } from './ruptures.ts';
```
AVANT (urba-rnu-1)
```ts
import { documentRnuMarkdown, syntheseRnu, type SecteurCarteCommunale, type SyntheseRnu } from './rnu.ts';
```
APRÈS
```ts
import { alertesPerimetreAttente, alertesPourGabarit, alerteTerrainBati, niveauxDepuisGraphiques, type AlerteUrbanisme } from './ruptures.ts';
import { documentRnuMarkdown, syntheseRnu, type SecteurCarteCommunale, type SyntheseRnu } from './rnu.ts';
```

### 2.2 `synthese.ts` — fin de `SyntheseUrbanisme`

AVANT (HEAD)
```ts
  /** URBA-RUPTURES-1 (interrupteur COPILOT_URBA_RUPTURES, éteint : champ absent) : terrain déjà bâti, périmètre d'attente. */
  alertes?: AlerteUrbanisme[];
```
AVANT (urba-rnu-1)
```ts
  /** URBA-RNU-1 — règles nationales (RNU, carte communale) : présent SEULEMENT si l'entrée porte urbaRnu = true (…) */
  rnu?: SyntheseRnu;
```
APRÈS : les deux champs, `alertes?` puis `rnu?` (commentaires gardés tels quels).

### 2.3 `synthese.ts` — fin de `EntreeSynthese`

AVANT (HEAD) : `urbaRuptures?: boolean;` (avec son commentaire URBA-RUPTURES-1)
AVANT (urba-rnu-1) : `urbaRnu?: boolean;` (avec son commentaire URBA-RNU-1)
APRÈS : les deux, `urbaRuptures?` puis `urbaRnu?`.

### 2.4 `synthese.ts` — fin de `construireSynthese`

AVANT (HEAD)
```ts
  // URBA-RUPTURES-1 : niveaux d'une prescription graphique (« R+2+A ») et alertes de contexte pour le contrôle du gabarit.
  if (e.urbaRuptures === true) {
    synthese.alertes = alertes;
    synthese.chiffres = niveauxDepuisGraphiques(synthese.chiffres, graphiques, document.lien_carte_gpu);
    const ag = alertesPourGabarit(alertes);
    if (ag.length) synthese.chiffres = { ...synthese.chiffres, alertes_prealables: ag };
  }
```
AVANT (urba-rnu-1)
```ts
  // URBA-RNU-1 (interrupteur COPILOT_URBA_RNU, éteint par défaut) : règles nationales ; secteur de carte communale lu au point si fourni.
  if (e.urbaRnu === true && (regime === 'rnu' || regime === 'carte_communale')) {
    const secteurs = Array.isArray(zd.secteurs_cc) ? (zd.secteurs_cc as SecteurCarteCommunale[]) : null;
    const rnu = syntheseRnu({ regime, idu: e.point.idu, commune: txt(commune.nom), date_consultation: e.dateConsultation, secteurs_cc: secteurs, interrogation_secteur: secteurs ? 'point' : null });
    if (rnu) synthese.rnu = rnu;
  }
```
APRÈS : bloc ruptures, puis bloc RNU, puis `return synthese;`. Les deux blocs sont indépendants (l'un écrit `alertes` /
`chiffres`, l'autre `rnu`) : l'ordre ne change aucune sortie. `documentMarkdown` (section RNU avant la section 6) a été
fusionné automatiquement.

### 2.5 `plu-reglement-v1/index.ts` — retrait des clés d'interrupteur du corps reçu

AVANT (base 083e4b4f)
```ts
  const { urbaChiffres: _ignore, ...sansInterrupteur } = entree;
```
AVANT (HEAD)
```ts
  const { urbaChiffres: _ignore, urbaRuptures: _ignore2, ...sansInterrupteur } = entree;
```
AVANT (urba-rnu-1)
```ts
  const { urbaChiffres: _ignore, urbaRnu: _ignoreRnu, ...sansInterrupteur } = entree;
```
APRÈS (les TROIS clés retirées du corps : aucune ne peut être allumée par l'appelant)
```ts
  const { urbaChiffres: _ignore, urbaRuptures: _ignore2, urbaRnu: _ignoreRnu, ...sansInterrupteur } = entree;
```

### 2.6 `plu-reglement-v1/index.ts` — lecture des interrupteurs dans l'environnement

AVANT (HEAD)
```ts
  // URBA-RUPTURES-1 : interrupteur COPILOT_URBA_RUPTURES (ÉTEINT par défaut) lu ICI, jamais dans le corps reçu.
  if (urbaRupturesActif((k) => Deno.env.get(k))) entree = { ...entree, urbaRuptures: true };
```
AVANT (urba-rnu-1)
```ts
  // URBA-RNU-1 : interrupteur COPILOT_URBA_RNU (ÉTEINT par défaut) lu ICI, jamais dans le corps reçu.
  if (Deno.env.get('COPILOT_URBA_RNU') === 'actif') entree = { ...entree, urbaRnu: true };
```
APRÈS : les deux lignes, ruptures puis RNU, juste avant `construireSynthese(entree)`.

## 3. Tests

Copie de travail `/tmp/pi3` (clone `--shared`, clairsemé), Node 22.23.5. Serveur :
`node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test <fichier>`
(un fichier par appel). Front : `node --import ./scripts/crochets-tests.mjs --test <fichier>`.

### 3.1 Nouveau — `copilot-chat/agent/parcours-integration-3.test.ts` : 4/4

Fixture RÉELLE de Riguepeu 323430000D0002 : dossier de la collecte du 02/12/2026 (`_shared/urbanisme/fixtures/reel-20261202.ts`)
+ réponse `gpu-secteur-cc` relevée le même jour (`fixtures/urba-rnu-1/secteurs-cc-reel-20261202.json`). La synthèse est
calculée par le VRAI `construireSynthese` fusionné, avec `urbaRnu: true` et `urbaRuptures: true` (ce que pose
`plu-reglement-v1` quand `COPILOT_URBA_RNU=actif` et `COPILOT_URBA_RUPTURES=actif`), puis donnée à la mission RÉELLE
(harnais de mission-m06-1 : `executeursReels`, `prealablesReels`, `executerMission`, port en mémoire), avec
`COPILOT_MISSION_M06_QUESTION` allumé (option `m06Question`).

1. **Secteur lu, tout allumé** : `rnu.constructibilite.statut = non_ouvert_a_la_construction`, secteur « ZN », TYPESECT « 03 »,
   interrogé au point ; M03 livré « à compléter » avec `rnu_statut` et `rnu_secteur = "ZN, TYPESECT 03"` ; **M06 arrêté
   avec le motif** (« non ouvert à la construction (ZN, TYPESECT 03) … mairie »), **0 jeton débité** ; M13 retiré ; M01 et
   M03 livrés ; aucune question posée ; mission close ; ni « conforme », ni « purgé », ni « norme bancaire ».
   → **L'accroche fonctionne réellement avec le vrai module.**
2. **Sans réponse `secteur-cc`** (cas réel de production aujourd'hui : `gpu-parcelle-v1` n'interroge pas cette couche) :
   statut `aucun_secteur_renvoye` → M06 pose la question des règles (champ `regles_m06_declarees`), pas d'arrêt.
3. **Urbanisme allumé, `COPILOT_MISSION_M06_QUESTION` éteint** : la mission ignore le champ `rnu` (mêmes lignes, mêmes
   statuts, mêmes débits que sans lui) ; la fixture du harnais redonne exactement `eteint-avant.json`.
4. **Tout éteint** : la synthèse du vrai code n'a ni `rnu` ni `alertes`, et la réponse `secteur-cc` n'y change rien.

### 3.2 « Tous interrupteurs éteints = parcours-integration-2 »

- `mission-m06-1.test.ts` 11/11, dont le test 2 : sortie de la mission identique à l'octet près à `eteint-avant.json`
  (sortie figée de 7b779372) sur les 10 parcelles réelles.
- `mission-m07.test.ts` 5/5 (éteint = même objet), `missionM07.test.ts` 6/6, `grille-m07.test.ts` 3/3.
- `ruptures.test.ts` 12/12 (tests 2, 6, 9 : Paris, Castelnau, Marseille identiques au banc, éteint).
- `rnu.test.ts` 8/8 (test 2 : Ladapeyre, Riguepeu avec et sans secteur, Ascain identiques, éteint).
- `configM07Front1.test.ts` 6/6 (+1 aperçu sauté) : bloc sans M07 = HTML du composant d'avant au caractère près (7 rendus).
- **Banc, sans aucun interrupteur dans l'environnement** : sortie texte complète de `banc.ts` (référence et élargi)
  **identique** entre `parcours-integration-2` (083e4b4f) et `parcours-integration-3` (diff vide, durées en ms exclues).

### 3.3 Suites complètes

| Ensemble | Fichiers | Réussis | Échecs | Sautés |
|---|---|---|---|---|
| `_shared/urbanisme/*.test.ts` | 19 | **101** (81 + 12 ruptures + 8 RNU) | 0 | 0 |
| `copilot-chat/*.test.ts` + `copilot-chat/agent/*.test.ts` + `_shared/{mission-carte, mission-file, projet, billing, conversation, moteur}` | 164 | 1 085 | 12 (préexistants, ci-dessous) | 8 |
| `src/spaces/copilot/rendu/**/*.test.ts` | 19 | **117** | 0 | 1 |

Dont : mission-carte `configurateur` 7, `execution` 8, `parcelleCadastrale` 10, `port-supabase` 10 ; mission-file `fond` 3,
`identite` 3, `missionM07` 6, `parcoursIntegration` 5, `parcoursIntegration2` 4, `tranche` 6 ; projet `graphe` 7,
`pontMission` 8 ; agent `mission-m06-1` 11, `mission-m07` 5, `parcours-integration-1` 4, `-2` 6, `-3` 4 ; goldens
`registre-golden` 17, `mission-carte-golden` 11, `urbanisme-golden` 11 ; front `configM07Front1` 6, `parcoursAffichage1` 7,
`configurateur` 6, `configurateurPrix` 3, `rendu` 19, export (brochure, couverture, dossierBanque, etudeMarche,
integration11Couverture, missionCarte3) tous verts.

Les 12 échecs, tous **préexistants et sans lien** avec ces fusions :
- 10 fichiers SQL (`conception-c9` (1 test sur 18), `contrat-sql`, `extension-sql`, `studio-sql`, `studio`, `vis04-sql`,
  `vis10-sql`, `vis14-sql`, `vis18b-sql`, `vis19-temoins-sql`) : paquet `npm:@electric-sql/pglite` absent de la VM
  (absent aussi du `node_modules` du site) ; mêmes échecs sur 6f48417b.
- `lecture-reponses` (test 7) et `securite-p0-bilan` (test 7) : « câblage index.ts … expected 3, actual 4 » ; **même échec
  sur 083e4b4f et 6f48417b** (non causé par cette branche ; à signaler à l'agent qui a ajouté le 4ᵉ appel dans index.ts).

### 3.4 Taille, tsc, ESLint

- `taille-deploiement` 5/5 : copie déployée de copilot-chat **3 567 424 octets** (248 fichiers), sous 4 000 000
  (mission-m06-1 : 3 565 017 ; +2 407 octets après les fusions).
- tsc ciblé `--strict --noEmit` (déclaration minimale de `Deno`) sur `synthese.ts`, `rnu.ts`, `ruptures.ts`, `enveloppe.ts`,
  `risques.ts`, `chiffres.ts`, `complements.ts`, `rejeu.ts`, `mission-carte-reels.ts`, `mission-carte-saisie.ts`,
  `mission-carte.ts`, `execution.ts`, `configurateur.ts`, `parcours-integration-3.test.ts` et leurs imports : **0 erreur**.
  `plu-reglement-v1/index.ts` : seules les 2 erreurs d'environnement préexistantes (`npm:unpdf`, `npm:@supabase/supabase-js`),
  identiques sur 083e4b4f.
- tsc front (`tsconfig.app.json`, strict, + types node) sur les 9 fichiers front touchés : **0 erreur dans ces fichiers** ;
  8 erreurs d'environnement hors périmètre (`studio3d/visionneuseIfc` : types `three` et `vite/client` absents de la copie).
- ESLint 9.39.5 (config du dépôt, typescript-eslint 8.66.0, react-hooks 7.1.1, react-refresh 0.4.26) sur les 9 fichiers
  front touchés, `--max-warnings 0` : **0 problème**.

## 4. Banc `tests/parcours` (copie locale de parcours-banc-4 e3a74800, NON versionnée)

| Mesure | Référence (prod. / allumés) | Élargi (prod. / allumés) |
|---|---|---|
| `parcours-integration-2` (083e4b4f), banc d'origine | 46 / 54 | 26 / 26 |
| `parcours-integration-3`, banc d'origine, aucun interrupteur | **46 / 54** (sortie identique à 083e4b4f) | **26 / 26** (identique) |
| `parcours-integration-3`, banc d'origine, `COPILOT_MISSION_M06_QUESTION`, `COPILOT_URBA_*`, `COPILOT_MISSION_M07` = actif | 46 / 54 | 26 / 26 |
| **`parcours-integration-3`, copie adaptée M07, tous interrupteurs** | **46 / 65,45** | **26 / 26,25** |

`banc.test.ts` + `banc-elargi.test.ts` (`BANC_BRANCHE=parcours-integration-2`) : **17 / 17**, éteint, `M06_QUESTION` allumé,
et copie adaptée. **Aucun score ne baisse.**

Par parcelle (copie adaptée, allumés) : Ascain AI0002 72,45 ; Ascain AP0350 72,45 ; Bayonne 34,25 ; Lyon 62,45 ; Paris 26,25 ;
Marseille 26,25 ; Ladapeyre 23,25 ; Riguepeu 23,25 ; Saint-Pierre 26,25 ; Castelnau 26,25.

Blocs qui bougent (référence, allumés, copie adaptée) : **B7 0 → 10** (M07 commandé sur son programme), **B8 6 → 7,2**
(M07 atteint, 1 / 5), **B12 6 → 6,25** (9 / 16 modules commandables). Élargi : B12 6 → 6,25 et « missions interrompues par
une question : 5 / 5 » (avant : « aucune question posée ») avec `COPILOT_MISSION_M06_QUESTION`.

Pourquoi les interrupteurs d'urbanisme ne bougent pas le banc : le banc rejoue des synthèses FIGÉES (fixtures
`urbanisme/*.json`) ; `COPILOT_URBA_RUPTURES` / `COPILOT_URBA_RNU` sont lus par `plu-reglement-v1`, que le banc n'appelle
pas. Leur effet est mesuré par `ruptures.test.ts`, `rnu.test.ts` et `parcours-integration-3.test.ts`.

Adaptation M07 de la copie : `MISSION-M07-1-banc-copie.patch` (écrit pour parcours-banc-3) s'applique sur le `banc.ts` de
parcours-banc-4 sauf le bloc 6 (contexte changé : `'parcours-banc-4'`, `scoresParCas`). Ce bloc est refait à la main, à
l'identique (2 remplacements, commande au § 7). Rien n'est commité.

## 5. Interrupteurs et secrets — liste unique, ordre recommandé

Tous ÉTEINTS par défaut ; seule la valeur exacte indiquée les allume. Secrets Supabase communs au projet. Préproduction
d'abord, UN PAR UN, en vérifiant à chaque fois. Mise en production : AUTRE conversation.

| # | Secret | Lu par | Effet | Source |
|---|---|---|---|---|
| 0 | (déploiement) `plu-reglement-v1`, `copilot-chat`, `dvf-comparables-v1` + site (front) depuis `parcours-integration-3` | — | code présent, tout éteint = comportement de 083e4b4f | — |
| 0 b | `COPILOT_MISSION_CARTE=actif` | copilot-chat | outil « mission à la carte » ; PRÉREQUIS de tout ce qui suit (état actuel en production non vérifié ici) | CONFIG-1 |
| 1 | `COPILOT_MISSION_FOND_SECRET=<≥ 32 caractères>` + Vault `mission_fond_secret` (même valeur) + migration à décider `20261209150000_pa1_mission_carte_avancer_cron.sql` puis `.verification.sql` | copilot-chat, cron | secret de la route de fond | PI-1 |
| 2 | `COPILOT_MISSION_ASYNC=actif` | copilot-chat | mission de fond | PI-1 |
| 3 | `COPILOT_INSEE_ARRONDISSEMENT=actif` et `DVF_ARRONDISSEMENT_FOURNI=actif` | copilot-chat, dvf-comparables-v1 | arrondissements Paris / Lyon / Marseille | PI-1 |
| 4 | `COPILOT_URBA_CHIFFRES=actif` | copilot-chat, plu-reglement-v1 | règles chiffrées, alertes de gabarit | PI-2 |
| 5 | `COPILOT_URBA_RUPTURES=actif` | plu-reglement-v1 | Paris retrait non tranché, terrain bâti (BD TOPO), R+2+A, PAPAG, PPRI Marseille | URBA-RUPTURES-1 |
| 6 | `COPILOT_URBA_RNU=actif` | plu-reglement-v1 | règles nationales RNU / carte communale (après relecture Légifrance) | URBA-RNU-1 |
| 7 | `COPILOT_MISSION_PLAFOND_SAISI=actif` | copilot-chat | M06 « au plus N logements » sur hauteur saisie | PI-1 |
| 8 | `COPILOT_MISSION_M06_QUESTION=actif` | copilot-chat | M06 pose une question au lieu de tomber en panne ; arrêt TYPESECT 03 si `synthese.rnu` | MISSION-M06-1 |
| 9 | `COPILOT_MISSION_REPLI_ECLN=actif` | copilot-chat | repli ECLN du prix de sortie de M13 | PARCOURS-MISSION-1 |
| 10 | `PROJET_CORE_ACCEPTER_V2=1` puis `COPILOT_MISSION_PONT_PROJET=actif` | fonctions projet, copilot-chat | pont mission → projet | PI-1 |
| 11 | `COPILOT_MISSION_MOTEUR_DOSSIER=actif` (+ service moteur allumé sur le PC d'Albé) | copilot-chat | exécutant long M07 | PI-1 |
| 12 | `COPILOT_MISSION_M07=actif` — EN DERNIER, après le front déployé et D-M07-1/2/3 | copilot-chat | M07 ouvert (grille 2026-12-c, 49 € inchangé) | MISSION-M07-1 |

Pourquoi cet ordre : 4 → 6 avant 8 (la question de M06 cite les valeurs lues et l'arrêt TYPESECT 03 lit `synthese.rnu`) ;
1 → 2 avant 11 / 12 (M07 ne tourne qu'en mission de fond) ; 12 en dernier (le configurateur du site doit déjà lire la
grille du bloc). Retour arrière : `supabase secrets unset <NOM>` pour chacun ; pour 2, puis le `.rollback.sql`.

Rappel : en production, `gpu-parcelle-v1` n'interroge pas encore la couche `secteur-cc` ; avec 6 + 8 allumés, Riguepeu
recevra la QUESTION (test 3.1 n° 2), pas l'arrêt, tant que ce branchement n'est pas fait.

## 6. Décisions restantes (reprises des journaux)

- **D-M06-1** allumer `COPILOT_MISSION_M06_QUESTION` (recommandé, avec un essai manuel sur une parcelle au RNU).
- **D-M06-2** M03 sans règle : livré + « à compléter » (fait) ou prix réduit (nouvelle grille, non fait).
- **D-M06-3** carte communale TYPESECT 02 (activités) : arrêter M06 comme le 03 ?
- **D-M06-4** étendre l'arrêt des dépendants à toutes les reprises (hauteur saisie de Lyon comprise) : change l'éteint.
- **D-M06-5** banc : réponse simulée « je ne sais pas » ; compter « question au lieu d'une panne » dans B12.
- **D-M07-1** prix de M07 : 49 € HT (490 jetons) gardé (recommandé) ou prix « dossier projet » (M08 / M09 / M12b inclus).
- **D-M07-2** rendre 2026-12-c active (catalogue + migration) ou rester derrière l'interrupteur (recommandé d'abord).
- **D-M07-3** libellé « Conception 3D, plans, IFC et DPGF par le moteur » et mention « à valider par un professionnel ».
- **D-M07-4** banc : versionner l'adaptation M07 dans PARCOURS-BANC (B9 « DPGF de M07 → second bilan » ; « non rejouable »
  plutôt que « PC »).
- **D-M07-5** figer une sortie complète du moteur (`parLot`) sur Ascain AP0350.
- **D-UR-1** allumer `COPILOT_URBA_RUPTURES` en préproduction.
- **D-UR-2** Paris, retrait non tranché : garder « 0 m appliqué, emprise MAXIMUM » ou poser la question (« façade avec baies ? »).
- **D-UR-3** PM1 multiples sans aléa : collecter les arrêtés (GASPAR) ou garder « PPRN à vérifier ».
- **D-UR-4** ajouter `bdtopo-batiments` à la collecte réelle (banc).
- **URBA-RNU-1 (à faire)** relire L111-3 à L111-5, R111-16, R111-17 sur Légifrance avant d'allumer ; brancher `secteur-cc`
  dans `gpu-parcelle-v1` (sur la parcelle) ; R111-3 à R111-15 et R111-18 à R111-26 non relus.
- **Nouveau (PI-3)** : 2 tests préexistants en échec (`lecture-reponses` 7, `securite-p0-bilan` 7 : « expected 3, actual 4 »
  sur le câblage d'index.ts), déjà en échec sur parcours-integration-2 : à corriger ou mettre à jour par l'agent concerné.

## 7. Vérifier sous Windows (PowerShell)

```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -6 parcours-integration-3
git -c core.autocrlf=false worktree add ..\mimmoza-front-v2-pi3 parcours-integration-3
New-Item -ItemType Junction -Path ..\mimmoza-front-v2-pi3\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
Copy-Item .\.env.local ..\mimmoza-front-v2-pi3\.env.local
cd ..\mimmoza-front-v2-pi3
$S = "./supabase/functions/copilot-chat/__outils__/deno-node.mjs"
$T = @("--experimental-transform-types", "--no-warnings", "--import", $S, "--import", "./scripts/crochets-tests.mjs")
# 1) Nouveau test d'intégration (4 attendus) puis éteint = avant (11 attendus)
node @T --test supabase/functions/copilot-chat/agent/parcours-integration-3.test.ts
node @T --test supabase/functions/copilot-chat/agent/mission-m06-1.test.ts
# 2) Urbanisme (101 attendus), goldens, taille
node @T --test (Get-ChildItem supabase/functions/_shared/urbanisme/*.test.ts).FullName
node @T --test supabase/functions/copilot-chat/registre-golden.test.ts
node @T --test supabase/functions/copilot-chat/mission-carte-golden.test.ts
node @T --test supabase/functions/copilot-chat/urbanisme-golden.test.ts
node @T --test supabase/functions/copilot-chat/taille-deploiement.test.ts
# 3) Front
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/configM07Front1.test.ts
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/parcoursAffichage1.test.ts
# 4) Banc d'origine (copie locale, NE PAS committer) : attendu 46/54 et 26/26
git restore --source parcours-banc-4 --worktree -- scripts/parcours tests/parcours
node @T scripts/parcours/banc.ts --jeu reference
node @T scripts/parcours/banc.ts --jeu elargi
$env:BANC_BRANCHE = "parcours-integration-2"; node @T --test tests/parcours/banc.test.ts tests/parcours/banc-elargi.test.ts; Remove-Item Env:BANC_BRANCHE
# 5) Banc adapté M07 (copie locale, NE PAS committer) : attendu 46/65,45 et 26/26,25
git apply --reject docs/mon-petit-promoteur/MISSION-M07-1-banc-copie.patch
Remove-Item scripts/parcours/banc.ts.rej
$f = (Resolve-Path scripts/parcours/banc.ts).Path; $t = [IO.File]::ReadAllText($f)
$t = $t.Replace("  const ouverts = MODULES_MISSION.filter(", "  const m07 = mode === 'allumes' ? await chargerM07() : null; // MISSION-M07-1 (copie locale)`n  const ouverts = (m07 ? m07.modules : MODULES_MISSION).filter(")
$t = $t.Replace("toISOString(), grille: VERSION_GRILLE,", "toISOString(), grille: m07 ? m07.version : VERSION_GRILLE,")
[IO.File]::WriteAllText($f, $t, (New-Object System.Text.UTF8Encoding $false))
$env:COPILOT_MISSION_M06_QUESTION = "actif"
node @T scripts/parcours/banc.ts --jeu reference
node @T scripts/parcours/banc.ts --jeu elargi
Remove-Item Env:COPILOT_MISSION_M06_QUESTION
# 6) Retrait
cd C:\Users\maigr\Dev\mimmoza-front-v2
cmd /c rmdir ..\mimmoza-front-v2-pi3\node_modules
git worktree remove --force ..\mimmoza-front-v2-pi3
```
Attendu : `# fail 0` partout ; lignes « Résumé : production actuelle 46 / 100 ; interrupteurs allumés 54 / 100 » (4) puis
« … 65,45 / 100 » (5). `--force` : à cause de `.env.local` et des fichiers du banc, non suivis.

Ménage : un `git fetch` vers le dossier monté a laissé un fichier `.git\objects\pack\pack-e0544f76….keep` (suppression
interdite à l'agent) ; il peut être supprimé quand aucune commande git ne tourne.

## 8. Récapitulatif pour Codex

```
CONTEXTE : Mimmoza (SaaS immobilier ; Supabase Edge Functions Deno/TypeScript + front React). Dépôt mimmoza-front-v2.
Branche proposée « parcours-integration-3 » (non poussée) = mission-m06-1 (6f48417b ; contient mission-m07-1 et
parcours-integration-2 083e4b4f) + fusions, dans l'ordre : config-m07-front-1 (9cb4c8a6), urba-ruptures-1 (104fdcd3),
urba-rnu-1 (b0729676). NON fusionnées : bilan-bascule-3, bilan-base-1, branches banque. Aucun prix changé.

CONFLITS : seulement entre urba-ruptures-1 et urba-rnu-1, tous « ajout des deux côtés » : synthese.ts (import ruptures.ts
+ rnu.ts ; champs alertes? + rnu? ; entrées urbaRuptures? + urbaRnu? ; bloc ruptures puis bloc RNU en fin de
construireSynthese) et plu-reglement-v1/index.ts (les trois clés urbaChiffres/urbaRuptures/urbaRnu retirées du corps reçu ;
COPILOT_URBA_RUPTURES puis COPILOT_URBA_RNU lus dans l'environnement). Les deux côtés gardés.

AJOUT : supabase/functions/copilot-chat/agent/parcours-integration-3.test.ts (4 tests) — Riguepeu 323430000D0002, fixture
réelle (collecte 02/12/2026 + gpu-secteur-cc) → vrai construireSynthese avec urbaRnu + urbaRuptures → mission réelle
(harnais mission-m06-1) avec m06Question : secteur ZN TYPESECT 03 → M06 arrêté avec motif, 0 jeton, M13 retiré ; sans
secteur-cc → question ; M06_QUESTION éteint → champ rnu ignoré ; tout éteint → ni rnu ni alertes.

RÉSULTATS : urbanisme 101/101 ; serveur 164 fichiers 1085 réussis, 12 échecs PRÉEXISTANTS (pglite absent ×10 ;
lecture-reponses 7 et securite-p0-bilan 7 « expected 3, actual 4 », déjà en échec sur 083e4b4f) ; front 117/117 ;
goldens 17/11/11 inchangés ; taille copilot-chat 3 567 424 octets (< 4 000 000) ; tsc --strict 0 erreur dans les fichiers
touchés ; ESLint 0 problème. Banc parcours-banc-4 : tout éteint = sortie identique à 083e4b4f (46/54, 26/26) ; copie
adaptée M07 (non versionnée) : 46/65,45 et 26/26,25 ; 17/17 ; aucune baisse.

INTERRUPTEURS (ordre) : COPILOT_MISSION_CARTE (prérequis) ; COPILOT_MISSION_FOND_SECRET + Vault mission_fond_secret +
migration 20261209150000 ; COPILOT_MISSION_ASYNC ; COPILOT_INSEE_ARRONDISSEMENT + DVF_ARRONDISSEMENT_FOURNI ;
COPILOT_URBA_CHIFFRES ; COPILOT_URBA_RUPTURES ; COPILOT_URBA_RNU ; COPILOT_MISSION_PLAFOND_SAISI ;
COPILOT_MISSION_M06_QUESTION ; COPILOT_MISSION_REPLI_ECLN ; PROJET_CORE_ACCEPTER_V2=1 + COPILOT_MISSION_PONT_PROJET ;
COPILOT_MISSION_MOTEUR_DOSSIER (+ service moteur) ; COPILOT_MISSION_M07 en dernier. Valeur « actif » (sauf secret et =1).

RESTE : décisions D-M06-1..5, D-M07-1..5, D-UR-1..4 ; relire Légifrance et brancher secteur-cc dans gpu-parcelle-v1
(sinon Riguepeu reçoit la question, pas l'arrêt) ; corriger les 2 tests « câblage index.ts » préexistants.
```
