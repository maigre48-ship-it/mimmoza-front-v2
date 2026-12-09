# PARCOURS-MISSION-1 — la mission à la carte accepte une parcelle, un prix de sortie de repli et une hauteur saisie

Agent PARCOURS-MISSION-1, 09/12/2026. Branche **proposée** `parcours-mission-1`, partie de `mpp-integration-18` (4c572b59).
Lots PC-A, PC-B, PC-C de PARCOURS-COMPLET-1 (ruptures 6, 4, 5). Décisions d'Albé du 09/12 (17 h 55) : **D-1** prix de sortie
sans vente de neuf = repli ECLN départemental + saisie possible ; **D-2** hauteur / niveaux saisis quand le PLU ne les donne pas.
Aucun déploiement, aucun push, aucun appel au modèle, aucun appel au chat de production, aucune dépense. `index.ts` et les
fichiers de dvf-ancrage-1 ne sont pas modifiés. Aucun test existant ni golden modifié ; aucune migration.

## 1. Commits

| Commit | Contenu |
|---|---|
| 5cc1ca41 | Repère ECLN repris **à l'identique** de `banque-ecln-1` (80a95099) : `_shared/marche/ecln.ts`, `prixNeuf.ts`, `donnees/ecln-prix-departements.json`, leurs tests, `__outils__/regenerer-ecln.mjs` (mêmes blobs : fusion sans conflit). Pas de cherry-pick : il toucherait `rendu/adaptateurs/marche.ts` (dvf-ancrage-1) et dépend de 457d292f. |
| cfe0e898 | PC-A, PC-B, PC-C, front (champ prix facultatif, exemple du champ de réponse), tests nouveaux. |
| (ce commit) | Ce journal. |

## 2. AVANT → APRÈS

### PC-A — M01 par référence cadastrale

AVANT (`mission-carte-reels.ts`, m01) :
```ts
if (!adresse) throw new PanneModule('aucune adresse de terrain dans la mission');
const s = await appeler('get_parcelle_depuis_adresse', { adresse });
if (s.status !== 'ok') throw new PanneModule(echec(s, 'adresse non résolue'));
```
APRÈS :
```ts
if (!adresse) throw new PanneModule('aucune adresse de terrain dans la mission');
const ref = chercher ? lireReferenceCadastrale(adresse) : null;
const s: SortieOutilChat = ref ? await resoudreReferenceCadastrale(ref, chercher!) : await appeler('get_parcelle_depuis_adresse', { adresse });
if (s.status !== 'ok') throw new PanneModule(echec(s, ref ? 'référence cadastrale non résolue' : 'adresse non résolue'));
```
- Nouveau `_shared/mission-carte/parcelle-cadastrale.ts` : reconnaît l'IDU (« 64065000AI0002 », « 64065 000 AI 0002 ») et les
  formes « section AI n° 2 à Ascain », « parcelle AI 2, Ascain (64) », « … numéro 350 à Ascain 64310 » ; résout par **API Carto
  cadastre** (source déjà utilisée par `get_parcelle_depuis_adresse` et `parcelCentroidDetaille` d'index.ts : mêmes paramètres,
  numéro sur 4 chiffres puis court, `com_abs`, `code_arr` pour Paris / Lyon / Marseille) et la commune par **geo.api.gouv.fr**
  (référentiel de `resoudreInseeFiable`). Sortie de la même forme que `get_parcelle_depuis_adresse`.
- Jamais de choix arbitraire : communes homonymes sans code postal, commune inconnue, 0 ou plusieurs parcelles, panne → M01 en
  panne motivée **avant tout affichage** (remboursé). Point transmis = centre géométrique de la parcelle (même formule qu'index.ts).
- Paris / Lyon / Marseille (demande du coordinateur) : AVANT, `code_insee: tx(u.code_insee, 5) ?? tx(p.code_insee, 5)` (69123 pour
  EM0156 si la sortie porte la commune entière) ; APRÈS, `inseeDeLaParcelle(…, idu)` rend l'arrondissement lu dans l'IDU
  (69383), table nommée `ARRONDISSEMENTS_PLM` (INSEE, COG : 75101–75120, 69381–69389, 13201–13216). M05 (DVF), ECLN et la taxe
  d'aménagement reçoivent ainsi l'arrondissement.
- Branché en production par `dependancesReelles` (`chercherCadastre`, défaut : réseau réel, délai 8 s). `executeursReels` sans
  `chercherCadastre` garde le comportement d'avant (tests existants inchangés).

### PC-B — M13 : repli ECLN et prix saisi

AVANT (`prealableM13`, après les 3 paliers DVF) : `throw new SaisieRequise({ … prix HT … })` (la mission attend le prix).
APRÈS : si `repliEcln`, `referenceEcln(code_insee, 'Appartement')` ; valeur **publiée** → prix retenu `provenance: 'ecln'`,
`base: 'TTC'`, libellé « moyenne départementale ECLN 2026-T3 », source complète (SDES, millésime, réservations, constats DVF) ;
secret statistique, aucune réservation, DOM → **aucune valeur**, la question du prix est posée comme avant (constat ECLN ajouté).
- M13 : avertissement AVANT « Prix de vente : médiane DVF du neuf, … » ; APRÈS (ECLN) « Prix de vente : moyenne départementale
  ECLN 2026-T3, 4804 €/m² TTC hors parking (département 64, appartements neufs réservés, SDES) — aucune vente de neuf exploitable
  autour du terrain ; converti en HT par le moteur ; remplacez-le par votre prix au configurateur. » Provenance moteur : `outil`.
- M17 : ligne nouvelle « Prix de sortie retenu » quand le prix vient d'ECLN ou d'une saisie (rien ne change avec une médiane DVF).
- **Prix saisi** (D-1, « saisie possible ») : champ facultatif « Votre prix de vente des logements neufs (facultatif) … € HT/m²
  habitable » dans la confirmation du configurateur (si M13 coché) ; porté par l'action `valider_mission`
  (`contexte.prix_vente_ht_m2`, 1 000 à 50 000, sinon ignoré) ; `executerReel` le passe en `saisies` → M13 le retient **avant**
  DVF et ECLN (HT, « saisi par l'utilisateur »). Le devis n'en dépend jamais.
- **Interrupteur** `COPILOT_MISSION_REPLI_ECLN=actif` (éteint par défaut, lu dans `mission-carte-reels.ts`). Éteint : comportement
  de banque-declenchement-1 (question du prix, non bloquante : mission en attente, rien de débité ni de remboursé).

### PC-C — M06 : hauteur / niveaux saisis

AVANT (m06) : `sdp_brute_m2` nul → `PanneModule('enveloppe constructible non calculée …')` → M06, M13, M17, M18 remboursés.
APRÈS : préalable `prealableM06` (avant tout démarrage) — seulement si M03 chiffre l'emprise plafond mais n'a lu **ni hauteur
ni niveaux** : sans réponse → `SaisieRequise` « Le règlement du PLU lu par Mimmoza ne donne pas de hauteur maximale : quelle
hauteur (en mètres) ou quel nombre de niveaux retenez-vous pour ce projet ? » (M06 et dépendants non démarrés) ; avec la réponse
→ SDP = emprise plafond × niveaux (formule de l'enveloppe ; hauteur seule → ⌊h ÷ 3 m⌋, `HAUTEUR_ETAGE_M`), M06 affiche
« **Hauteur saisi par l'utilisateur** : R+3, soit 4 niveau(x) … à vérifier au PLU », M13 et M17 le rappellent.
- Lecture de la réponse (chat ou carte) : « 12 m », « 13,5 mètres », « 4 niveaux », « R+3 », « 3 étages » (lu R+3 = 4 niveaux,
  convention affichée) ; m², prix, texte libre, hors bornes (2,5–200 m, 1–60 niveaux) refusés. `repriseDuTour` (déjà appelé par
  index.ts) reconnaît la réponse **seulement** si une mission attend ce champ en base. Carte : exemple « ex. 12 m ; 4 niveaux ;
  R+3 » et libellé « Hauteur (m) ou nombre de niveaux » (`ReponseMission.tsx`).
- M03 transmet désormais `hauteur_max_m` (null = non lue). Emprise inconnue → M06 tombe en panne comme avant (aucune emprise
  supposée).

## 3. Tests exacts (VM Linux, Node 22.23, deno-node.mjs ; site : crochets-tests.mjs)

Existants, **sans modification**, AVANT (4c572b59 + ECLN) puis APRÈS (cfe0e898) : tous verts.

| Fichier | AVANT | APRÈS |
|---|---|---|
| `_shared/mission-carte/configurateur.test.ts` | 7/7 | 7/7 |
| `_shared/mission-carte/execution.test.ts` | 8/8 | 8/8 |
| `_shared/mission-carte/port-supabase.test.ts` | 10/10 | 10/10 |
| `copilot-chat/agent/banque-declenchement-1.test.ts` | 14/14 | 14/14 |
| `…/banque-declenchement-1-phase2.test.ts` | 13/13 | 13/13 |
| `…/banque-declenchement-1-phase3.test.ts` | 10/10 | 10/10 |
| `…/mission-carte-documents.test.ts` | 9/9 | 9/9 |
| `…/mission-carte-interrupteur.test.ts` | 3/3 | 3/3 |
| `…/mission-carte-reel.test.ts` | 8/8 | 8/8 |
| `…/mission-carte-tick.test.ts` | 2/2 | 2/2 |
| `…/mission-carte.test.ts` | 5/5 | 5/5 |
| `copilot-chat/faisabilite-variantes-allume.test.ts` | 10/10 | 10/10 |
| `copilot-chat/mission-carte-golden.test.ts` | 11/11 | 11/11 (golden inchangé : la description de l'outil n'a pas changé) |
| `copilot-chat/taille-deploiement.test.ts` | 5/5 | 5/5 |
| `_shared/marche/ecln.test.ts`, `prixNeuf.test.ts` (repris) | 8/8, 11/11 | 8/8, 11/11 |
| `src/spaces/copilot/rendu/configurateur.test.ts` | 6/6 | 6/6 |
| `…/export/missionCarte3.test.ts` | 4/4 | 4/4 |
| `…/livrablesMission.test.ts` | 2/2 | 2/2 |
| `…/reponseMission.test.ts` | 3/3 | 3/3 |

Nouveaux : `_shared/mission-carte/parcelleCadastrale.test.ts` **10/10** (réponses réelles d'API Carto enregistrées dans
`__fixtures__/cadastre-reel.json`) ; `copilot-chat/agent/parcours-mission-1.test.ts` **14/14** ; `src/spaces/copilot/rendu/configurateurPrix.test.ts` **3/3**.
Typage : `tsc --strict` sans erreur sur les fichiers modifiés (hors `Deno` global, comme les autres fichiers du chat, et
`configurateur.css` sans déclaration côté site, préexistant).

**Taille de copilot-chat** (taille-deploiement) : copie déployée **3 302 762 → 3 420 726 octets** (+117 964, dont le JSON ECLN),
226 → 232 fichiers ; limite Mimmoza 4 000 000.

## 4. Essai à blanc rejoué (mêmes données que PARCOURS-COMPLET-1)

Script : `C:\Users\maigr\Dev\_mimmoza-agents\parcours-mission-1\essai\essai-pm1.ts` ; sorties : `…\essai\sorties\`.
Sorties d'outils SIMULÉES depuis des données réelles : urbanisme = rejeu hors ligne de la collecte du 02/12 avec le code de la
branche (`essai-reel-urba.ts`) ; DVF = moteur réel sur geo-dvf 2021–2025 (rayon et horizon de chaque appel, paliers compris) ;
Géorisques collectés le 02/12 ; cadastre = réponses réelles d'API Carto (AP0350, EM0156 : collecte 02/12 ; AI0002 : lecture web du
09/12, anneau transcrit par l'outil de lecture) ; géocodeur : 0 résultat pour un identifiant (constaté). Repli ECLN **allumé**.
Entrées : l'**identifiant** (pas l'adresse). Réponse de l'utilisateur pour Lyon **simulée** (« R+3 », non vérifiée au PLU-H).

| Étape | Ascain AP0350 AVANT | APRÈS | Lyon 3e EM0156 AVANT | APRÈS | Ascain AI0002 AVANT | APRÈS (« section AI n° 2 à Ascain ») |
|---|---|---|---|---|---|---|
| Entrée par identifiant | ❌ 0 résultat → tout remboursé | ✅ API Carto, 1 487 m² | ❌ | ✅ 69123 + code_arr 383, 4 696 m², INSEE 69383 | ❌ | ✅ 64065 puis API Carto, 2 283 m² |
| M03 urbanisme | ✅ (par adresse) | ✅ UC, SDP 1 190 m² | ✅ UPr1, hauteur non lue | ✅ idem | 🌐 | 🌐 non rejouable (pas de collecte) |
| M04 risques | ✅ | ✅ | ✅ | ✅ | 🌐 | 🌐 |
| M05 marché | ✅ neuf : 0 | ✅ neuf : 0 (2 km, 5 km, commune) | ✅ neuf 6 727 €/m² | ✅ | ✅ | ✅ |
| M06 programme | ✅ 1 190 m² | ✅ 1 190 m², 16 logements | ❌ remboursé | ❓ question hauteur → ✅ 4 663 m² × 4 = 18 652 m² SDP, 255 logements, « saisi par l'utilisateur » | ❌ retiré | ❌ retiré (M03) |
| M13 bilan | ❌ remboursé | ✅ ECLN 64 : 4 804 €/m² TTC → charge foncière 167 076 € HT, marge 728 887 € | ❌ retiré | ✅ DVF neuf 6 727 €/m² → charge foncière 22 217 817 € HT | ❌ | ❌ |
| M17 dossier banque | ❌ retiré | ✅ (ligne « Prix de sortie retenu ») | ❌ | ✅ | ❌ | ❌ |
| M18 brochure | ✅ | ✅ | ❌ | ✅ | ❌ | ❌ |
| Mission | close, 3 modules remboursés | **close, 8/8 livrés**, 0,2 s | close, M06–M18 remboursés | **attente puis 8/8 livrés** après « R+3 », 0,4 s | close | close (M03/M04 non rejouables) |

Lyon : le programme de 255 logements n'est qu'un plafond (emprise des reculs 0 m × 4 niveaux saisis) ; les règles d'emprise et de
pleine terre restent non lues (listées « non pris en compte »).

## 5. Banc PARCOURS-BANC-1 (procédure § 6 de son journal, fichiers du banc posés dans /tmp, non versionnés)

| Mesure | Score |
|---|---|
| mpp-integration-18 (donné par le coordinateur) | 36 / 100 |
| **parcours-mission-1, procédure officielle** (`banc.ts --urba-rejeu` avec le rejeu de la branche) | **38 / 100** (+2) ; `tests/parcours/banc.test.ts` 6/6 |
| parcours-mission-1 avec les options branchées en production (variante locale : `chercherCadastre` = réponses réelles API Carto, `repliEcln: true`) | **47,25 / 100** (+11,25) |

Pourquoi l'écart : le banc appelle `executeursReels({ appeler, adresse })` et `prealablesReels(appeler)` sans options ; l'entrée
par identifiant (B1) et le repli ECLN (B4, B6, B11) n'y sont donc pas visibles. Variante : B1 3 → 5,25 (identifiant 3/4 ; Bayonne
BC0009 sans réponse API Carto enregistrée), B4 6 → 7, B6 0 → 4, B11 1 → 3. Les réponses de l'utilisateur (hauteur) ne sont pas
rejouées par le banc (Lyon reste « en attente », compté en B12). Détail : `…\essai\sorties\banc-parcours-mission-1*.json`.

## 6. Limites

- Commune homonyme sans code postal / département : pas de résolution (question implicite via le message d'échec de M01). « Lyon »
  seul + section : ambigu entre arrondissements (l'IDU est demandé).
- M01 par identifiant ne lit pas d'adresse postale ; le dossier affiche « Parcelle … — commune » comme adresse.
- ECLN : moyenne **départementale**, TTC hors parking, prix des réservations du trimestre ; appartements seulement (programme
  collectif) ; moins précis que des ventes proches (dit dans le bilan et le dossier).
- Hauteur saisie : SDP = emprise plafond × niveaux, sans les règles non lues (emprise au sol, pleine terre, prospects) : plafond
  théorique, marqué « saisi par l'utilisateur ».
- La réponse d'une mission en attente reste limitée à 72 h (mécanisme de banque-declenchement-1).
- La lecture `lireHauteurSaisie` interprète « N étages » comme R+N (convention affichée dans la réponse).

## 7. À raccorder (hors de mon périmètre)

1. **Production** : poser `COPILOT_MISSION_REPLI_ECLN=actif` (secret de copilot-chat) pour appliquer D-1 ; sinon la mission
   demande le prix (prix saisi au configurateur disponible dans les deux cas).
2. **index.ts — `get_parcelle_depuis_adresse`** : `parcelle.code_insee` et `a_utiliser_ensuite.code_insee` reprennent
   `pp.code_insee` d'API Carto (69123 / 75056 / 13055 pour Lyon / Paris / Marseille). Correctif proposé (hors mission) :
   `code_insee: /^(?:2[AB]|\d{2})\d{3}/.exec(pp.idu ?? '')?.[0] ?? pp.code_insee ?? …` (l'arrondissement de l'IDU). Dans la mission,
   c'est déjà corrigé par `inseeDeLaParcelle`.
3. **dvf-comparables-v1** : la conversion commune → arrondissement passe par le code postal de la BAN inverse (`resolveDvfCode`,
   table `CP_TO_ARR`, correcte pour Paris, Lyon, Marseille) et ne marche pas sans point ou sans BAN ; proposer d'accepter un
   `code_insee` d'arrondissement déjà fourni (c'est ce que la mission envoie désormais) et, à défaut, de lire l'IDU (`parcel_id`).
4. **Description de l'outil `mission_carte`** (golden `outils-advanced.json`, `outils-report.json`) : « pour l'adresse donnée »
   pourrait devenir « pour l'adresse ou la référence cadastrale donnée » — non fait (golden à valider par Albé) ; le modèle passe
   déjà l'identifiant dans `adresse` (constat PARCOURS-COMPLET-1).
5. **Banc** : `scripts/parcours/banc.ts` pourrait passer `chercherCadastre` (réponses enregistrées) et `repliEcln` selon
   l'interrupteur, et rejouer une réponse « hauteur » simulée, pour mesurer ces lots.
6. Collecte API Carto de Bayonne BC0009 (et des autres parcelles du banc) à enregistrer pour le banc.

## 8. Décisions

- Repli ECLN derrière un interrupteur éteint par défaut (convention du chat) ; ordre retenu : saisie → DVF (3 paliers) → ECLN →
  question. Prix saisi au configurateur plutôt que question systématique (1 message + 1 validation quand tout est disponible).
- Question hauteur posée par un **préalable** (rien de débité, mécanisme `SaisieRequise` existant) au lieu d'une panne.
- Pas de nouvelle migration : `mission_module_attendre` (déjà à décider, BANQUE-DECLENCHEMENT-1) couvre M06 en attente.
- Débris : un `git fetch` interrompu par le délai a laissé `tmp_pack_*` / `tmp_idx_*` dans `.git/objects/pack` du dépôt monté
  (aucune suppression possible ni faite ; `git gc` les retire).

## 9. Commandes PowerShell

```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline mpp-integration-18..parcours-mission-1
git diff --stat mpp-integration-18 parcours-mission-1
# Tests (worktree jetable, dépôt principal intouché)
git -c core.autocrlf=false worktree add ..\mimmoza-front-v2-pm1 parcours-mission-1
New-Item -ItemType Junction -Path ..\mimmoza-front-v2-pm1\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
cd ..\mimmoza-front-v2-pm1
$S = "./supabase/functions/copilot-chat/__outils__/deno-node.mjs"
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/_shared/mission-carte/parcelleCadastrale.test.ts
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/copilot-chat/agent/parcours-mission-1.test.ts
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/configurateurPrix.test.ts
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/copilot-chat/mission-carte-golden.test.ts
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/copilot-chat/taille-deploiement.test.ts
cd C:\Users\maigr\Dev\mimmoza-front-v2
git worktree remove --force ..\mimmoza-front-v2-pm1
Get-Content -Raw -Encoding UTF8 C:\Users\maigr\Dev\_mimmoza-agents\parcours-mission-1\essai\sorties\resume.json
```

## 10. Récapitulatif pour Codex

```
PARCOURS-MISSION-1 (Mimmoza, 09/12/2026) — branche proposée parcours-mission-1 (depuis mpp-integration-18 4c572b59),
non poussée, non déployée. Lots PC-A/B/C de PARCOURS-COMPLET-1, décisions d'Albé D-1 (prix de sortie : ECLN + saisie)
et D-2 (hauteur / niveaux saisis).
PC-A : M01 (mission à la carte) accepte un identifiant cadastral (IDU 14 car.) ou « section AI n° 2 à Ascain » :
_shared/mission-carte/parcelle-cadastrale.ts → API Carto cadastre (+ code_arr Paris/Lyon/Marseille) et geo.api.gouv.fr ;
ambiguïté/absence → panne motivée remboursée ; code INSEE d'arrondissement lu dans l'IDU (table ARRONDISSEMENTS_PLM).
Branché via dependancesReelles (chercherCadastre). PC-B : prealableM13 → après les 3 paliers DVF, « moyenne départementale
ECLN <trimestre> » (fichier SDES repris de banque-ecln-1 à l'identique) si COPILOT_MISSION_REPLI_ECLN=actif (éteint par
défaut) ; prix HT facultatif saisi au configurateur (contexte prix_vente_ht_m2 de valider_mission) prioritaire ; M17 dit
l'origine du prix. PC-C : prealableM06 → si M03 chiffre l'emprise sans hauteur ni niveaux, la mission attend « 12 m /
4 niveaux / R+3 » (SaisieRequise, rien débité), puis SDP = emprise × niveaux « saisi par l'utilisateur ».
index.ts et fichiers dvf-ancrage-1 non modifiés ; aucun test existant ni golden modifié ; tests existants mission tous
verts ; nouveaux : parcelleCadastrale.test.ts 10/10, parcours-mission-1.test.ts 14/14, configurateurPrix.test.ts 3/3.
copilot-chat déployé : 3 302 762 → 3 420 726 octets. Essai à blanc (identifiant en entrée) : Ascain AP0350 8/8 livrés
(ECLN 64 4 804 €/m² TTC → charge foncière 167 076 € HT) ; Lyon EM0156 attente hauteur puis 8/8 (réponse simulée R+3) ;
Ascain AI0002 M01 OK, M03/M04 non rejouables hors ligne. Banc PARCOURS-BANC-1 : 36 → 38 (procédure officielle),
47,25 avec cadastre + ECLN branchés. À raccorder : secret ECLN, code INSEE d'arrondissement dans get_parcelle_depuis_adresse
(index.ts) et dvf-comparables-v1, description de l'outil mission_carte (golden), options du banc.
Journal : docs/mon-petit-promoteur/PARCOURS-MISSION-1-journal.md.
```
