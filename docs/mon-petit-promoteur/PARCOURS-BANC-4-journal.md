# PARCOURS-BANC-4 — jeu élargi : 6 parcelles réelles de plus, notées une par une

Agent PARCOURS-BANC-4, 09/12/2026. Branche `parcours-banc-4`, créée depuis `parcours-banc-3` (bd24ca80). Fichiers touchés :
`scripts/parcours/`, `tests/parcours/` et ce journal seulement. Aucune autre branche modifiée, aucun fichier du site modifié,
aucun modèle appelé, aucune dépense, aucun déploiement, pas de push.

## 1. Ce qui change (résumé)

- **Jeu élargi** séparé du jeu de référence : `tests/parcours/fixtures/parcelles-elargies.json` (6 parcelles). Le jeu de
  référence (Ascain ×2, Bayonne, Lyon 3e), la grille `parcours-banc-3` et `planchers.json` sont **inchangés** (scores de
  référence re-mesurés identiques : m18 38 / 38, integration-1 46 / 54, integration-2 46 / 54).
- **Score par parcelle** (`scoresParCas`, deux missions par parcelle : adresse et identifiant) et score du jeu entier.
- `banc.ts --jeu reference|elargi` ; champ `dvf: false` ⇒ M05 **NON REJOUABLE** (jamais de marché inventé).
- `tests/parcours/banc-elargi.test.ts` + `tests/parcours/planchers-elargis.json` : chaque nouvelle parcelle reçoit un
  plancher **égal à sa mesure** (communs = m18 ; par branche : integration-1, integration-2).
- `preparer-collecte-web.mjs` et `preparer-fixtures.mjs` : option `--idu` ; `--dvf` devient facultatif ; `--dvf-seul oui`
  (fige seulement des fichiers geo-dvf, pour la suite).

## 2. Les parcelles et pourquoi

| Clé | IDU | Adresse | Cas couvert (choix) | Collecte |
|---|---|---|---|---|
| `paris11-BL0012` | 75111000BL0012 | 93 Rue Sedaine 75011 Paris (réelle, dans le contour) | **Paris** (arrondissement) **et terrain déjà bâti** : 184 m², zone UG du PLU bioclimatique 75056_PLU_20260616, cœur d'îlot dense | réelle 02/12 (brute, SHA-256, règlement + 3 OAP PDF) |
| `marseille4-0E0219` | 132048180E0219 | 40 Boulevard de la Blancarde 13004 Marseille (réelle, dans le contour) | **Marseille** (arrondissement) : préfixe cadastral **818** (com_abs ≠ 000), PLUi AMP « PARTIALLY_ANNULLED », zone UAp patrimoniale, enveloppe PPRI + abords MH ; petite parcelle bâtie (169 m²) | web 09/12 |
| `ladapeyre-AW0034` | 23102000AW0034 | aucune (adresse la plus proche à 79 m, hors contour) | **commune rurale au RNU** (GPU : `is_rnu = true`, aucun document) ; 4 850 m² | réelle 02/12 |
| `riguepeu-0D0002` | 323430000D0002 | aucune (géocodeur inverse vide) | **carte communale** 32343_CC_20161219 (zonage seul, RNU pour les règles) ; section « 0D » ; 5 208 m² | réelle 02/12 |
| `stpierre-BC0187` | 37233000BC0187 | 12 Impasse de la Noue 37700 Saint-Pierre-des-Corps (réelle, dans le contour) | **zone inondable** : servitude PM1 « PPRI Val de Tours – Val de Luynes » au point + « zone de dissipation de l'énergie identifiée dans le PPRi » ; PLU zone UB ; 641 m² | web 09/12 |
| `castelnau-CM0412` | 34057000CM0412 | 1107 Avenue de l'Europe 34170 Castelnau-le-Lez (réelle, dans le contour) | **ville moyenne à fort marché du neuf** (métropole de Montpellier) : PLUi 243400017 zone UB 2-10, hauteur graphique R+2+A, PAPAG, PPRn ; 601 m² | web 09/12 |

Points d'adresse vérifiés **dans** le contour cadastral par calcul (point dans le polygone) pour les quatre adresses réelles.

**Non obtenu : le prix du neuf DVF.** Les fichiers geo-dvf (`files.data.gouv.fr/geo-dvf/latest/csv/…`) sont refusés à
l'outil de lecture web (robots), injoignables depuis la VM et depuis le conteneur (proxy : hôte non autorisé). Aucune des
6 communes n'est dans `_dvf-reel` (64065, 64102, 69383 seulement). Les 6 parcelles sont donc gardées avec **M05 « non
rejouable »** (exclu du dénominateur), et M17 (qui dépend de M05) aussi. Conséquence : Castelnau-le-Lez **ne mesure pas
encore** B4 « prix du neuf » ; le volume de VEFA de la commune n'a pas été vérifié (aucune donnée DVF lue). Commande pour
lever ce manque : § 6.2.

## 3. Sources (URL et date)

Collecte réelle du 02/12/2026 (`C:\Users\maigr\Dev\_urba-reel\<idu>\`, réponses brutes, empreintes SHA-256 vérifiées sur
la sérialisation compacte) : Paris, Ladapeyre, Riguepeu — rejouée hors ligne le 09/12/2026 avec le code de
`mpp-integration-18` (4c572b59, `scripts/urbanisme/essai-reel-urba.ts`), copie dans `/tmp`, jamais `_urba-reel` lui-même.

Collecte web du 09/12/2026 (WebFetch, **champs transcrits**, pas d'empreinte ; chaque réponse dans
`tests/parcours/fixtures/collecte-web/<idu>/manifest.json` avec URL, date, remarque) :

| Source | URL (forme) | Remarque |
|---|---|---|
| Géocodeur Géoplateforme | `data.geopf.fr/geocodage/search?q=…` et `/reverse?lon=…&lat=…` | api-adresse.data.gouv.fr refusé (robots) |
| Cadastre API Carto | `apicarto.ign.fr/api/cadastre/parcelle?geom=…` et `?code_insee=…&section=…&numero=…[&code_arr][&com_abs]` | contours transcrits sommet par sommet |
| GPU (API Carto) | `apicarto.ign.fr/api/gpu/{municipality,document,zone-urba,prescription-surf}?geom=Point` | réponses longues lues en deux parties (offset) |
| GPU (WFS Géoplateforme) | `data.geopf.fr/wfs/ows?…TYPENAMES=wfs_du:info_surf|wfs_du:prescription_surf|wfs_sup:assiette_sup_s&PROPERTYNAME=…&CQL_FILTER=INTERSECTS(the_geom,POINT(lat lon))` | même couche que l'API Carto, sans géométrie (API Carto : 1,7 à 3,3 Mo) ; `idass`/`idgen` relevés par une 2e requête |
| API GPU | `geoportail-urbanisme.gouv.fr/api/document/<id>/details` | Marseille et Castelnau : `writingMaterials` réduit aux pièces « règlement » ; Saint-Pierre : 26 pièces complètes |
| Géorisques | `georisques.gouv.fr/api/v1/{rga,zonage_sismique,radon,gaspar/risques,cavites,ssp/conclusions_sis}` | `gaspar/pprn?code_insee=` ignore le paramètre (liste nationale) : non retenu |
| Communes | `geo.api.gouv.fr/communes?code=32343` | code postal de Riguepeu (32320) |

Non collecté (dit dans chaque manifeste) : PDF de règlement (Marseille, Saint-Pierre, Castelnau), liste des versions
`api/document?partition=` (Marseille : erreur client), couches linéaires/ponctuelles, Mérimée, BD TOPO, GASPAR PPR.
API Carto enregistrées pour l'accès cadastre de la mission : 9 URL ajoutées à `cadastre-api/reponses.json` ; une URL
**non** enregistrée (jamais inventée) : `code_insee=13204&section=0E&numero=219&com_abs=818` (erreur client à l'outil).

Fixtures : 1,6 Mo au total (< 5 Mo) ; `collecte-web/` 3 nouveaux dossiers (≈ 130 Ko).

## 4. Scores (grille `parcours-banc-3`, production actuelle / interrupteurs allumés)

| Parcelle | m18 (4c572b59) | parcours-integration-1 (b9162005) | parcours-integration-2 (083e4b4f) |
|---|---|---|---|
| Paris 11e BL0012 (bâti) | 23 / 23 | 26 / 26 | 26 / 26 |
| Marseille 4e 0E0219 | 23 / 23 | 26 / 26 | 26 / 26 |
| Ladapeyre AW0034 (RNU) | 20 / 20 | 23 / 23 | 23 / 23 |
| Riguepeu 0D0002 (carte communale) | 20 / 20 | 23 / 23 | 23 / 23 |
| Saint-Pierre-des-Corps BC0187 (PPRI) | 23 / 23 | 26 / 26 | 26 / 26 |
| Castelnau-le-Lez CM0412 | 23 / 23 | 26 / 26 | 26 / 26 |
| **Jeu élargi entier** | **23 / 23** | **26 / 26** | **26 / 26** |
| *Jeu de référence (rappel, inchangé)* | *38 / 38* | *46 / 54* | *46 / 54* |

Détail par bloc (identique pour les 6 parcelles, sauf B1) :

| Bloc (poids) | m18 | integration-1 et -2 |
|---|---|---|
| B1 Entrée adresse et identifiant (6) | 3 (adresse) ; 0 pour les deux rurales sans adresse | 6 ; 3 pour les deux rurales (identifiant seul) |
| B2 Urbanisme chiffré (10) | 0 (M03 livré, SDP absente partout) | 0 |
| B3 Risques (4) | 4 | 4 |
| B4 Marché + neuf (8) | 0 (M05 non rejouable) | 0 |
| B5 Programme (6) | 0 (M06 en panne partout) | 0 |
| B6 Bilan sans saisie (8) | 0 (M13 retiré : dépend de M06) | 0 |
| B7 / B13 | 0 / 0 | 0 / 0 |
| B8 (12) / B9 (4) / B10 (12) | 6 / 1 / 3 (constats communs) | 6 / 1 / 3 |
| B11 Documents (8) | 0 (M18 retiré ; M17 non rejouable) | 0 |
| B12 Orchestration (8) | 6 (aucune question posée) | 6 |

Étapes (les deux branches d'intégration, les deux modes, les deux entrées) : M01 OK, M03 OK, M04 OK, M05 nr, **M06 X**,
M13 X (retiré), M17 nr, M18 X (retiré) ; missions « terminee » ; **aucune question** posée à l'utilisateur. Sur m18,
l'entrée par identifiant échoue dès M01 (pas d'accès cadastre). parcours-integration-2 ne change rien sur ces cas par
rapport à integration-1 (ni ici, ni sur le jeu de référence).

Tests (VM, Node 22.23, `BANC_BRANCHE` posé) : `banc.test.ts` + `banc-elargi.test.ts` = **17 / 17** sur m18,
integration-1 et integration-2. Contrôle négatif : code de m18 avec `BANC_BRANCHE=parcours-integration-1` ⇒ 2 échecs
(« paris11-BL0012 : score 23 < plancher 26 ») : les planchers mordent.

## 5. Ruptures nouvelles révélées (classées)

**Bloquantes (le dossier s'arrête au M04 sur les 6 cas)**

1. **M06 en panne dès qu'aucune règle chiffrée n'est lue, sans question à l'utilisateur** (6 / 6). Message : « enveloppe
   constructible non calculée par la synthèse d'urbanisme : aucun programme sans règle chiffrée ». La mission se clôt
   « terminee », M13 et M18 sont retirés, B5/B6/B11 à 0. Sur Lyon 3e (référence) la mission pose la question de la
   hauteur ; ici elle ne demande ni emprise, ni hauteur, ni « voulez-vous fournir le règlement ? ». C'est la rupture qui
   rend « fais-moi le dossier de telle parcelle » inutilisable hors des PLU lus automatiquement.
2. **Règlement écrit non lu pour les PLU / PLUi hors collecte réelle** (Marseille, Saint-Pierre, Castelnau : statut
   `zonage_seul`, « règlement non collecté ») — en partie limite du banc (PDF non enregistrables par l'outil web), mais
   montre que M03 est « livré » (B2 = 0 seulement par l'absence de SDP) avec « aucune règle chiffrée » : le livrable
   ne dit pas qu'il est vide de règles au niveau de la mission.
3. **RNU et carte communale : aucune voie** (Ladapeyre, Riguepeu). La synthèse dit « RNU : Mimmo ne se prononce pas » ;
   la mission n'a pas de chemin RNU (règles nationales, constructibilité limitée, demande d'hypothèses) ⇒ panne M06.

**Majeures**

4. **Terrain bâti dense : emprise calculée à 0 m²** (Paris BL0012). Le rejeu lit 3 règles (hauteur 15/28 ambiguë, recul
   voie 0, retraits 0/6/3) et retient « par prudence » 6 m sur toutes les limites séparatives d'une parcelle de 184 m²
   ⇒ emprise 0, SDP nulle, M06 en panne. Rien ne signale l'existant (bâti) ni ne propose démolition / surélévation.
5. **Castelnau : hauteur graphique lue (R+2 ⇒ 3 niveaux) mais inutilisée** : sans emprise ni règlement, M06 tombe en
   panne alors qu'une hypothèse d'emprise demandée à l'utilisateur suffirait. La prescription **PAPAG** (périmètre
   d'attente, quasi-gel) est vue « sans valeur » et n'alerte pas.
6. **Marseille : PPRI classé « PPRN hors inondation »**. La servitude `PM1_MARSEILLE_ass` (nom sans « inondation ») est
   rangée en PPRN, alors que le GPU dit au même point « Enveloppe d'application du PPR Inondation (PPRI) » (info-surf,
   typeinf 21) : l'information n'est pas croisée. À Saint-Pierre, le PPRI est bien reconnu (nom explicite).

**Moyennes (à confirmer avec une collecte complète)**

7. **PLUi « PARTIALLY_ANNULLED » non signalé** (Marseille) : le détail du document l'indique (`legalStatus`), la synthèse
   dit `procedure.suspecte = false` (procédures « non lues » faute de la liste des versions, non collectée).
8. **Entrée par adresse d'une parcelle sans adresse** (rurales) : B1 plafonne à 3 ; c'est attendu, mais le chat n'a pas
   d'autre entrée que l'identifiant pour ces terrains (aucun cas d'adresse « lieu-dit »).

**Limites du banc (pas du produit)**

9. M05 non rejouable sur les 6 parcelles (geo-dvf inaccessible) : B4 et le prix du neuf non mesurés (Castelnau surtout).
10. La mise en forme Géorisques **du banc** lit GASPAR au code de l'arrondissement (13204 et 75111 ⇒ liste vide, réponses
    réelles) ; la production, elle, passe par `_shared/georisques/insee.ts` (repli sur 13055 / 75056). B3 ne vérifie que
    « M04 livré ». Constat annexe : `zonage_sismique?latlon=` au point de Marseille 4e rend deux fois le 12e (13212).

## 6. Commandes PowerShell

### 6.1 Mesurer une branche et lancer les tests (jeu de référence + jeu élargi)

```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
$B = "parcours-integration-2"   # ou mpp-integration-18, parcours-integration-1
git -c core.autocrlf=false worktree add ..\mimmoza-front-v2-banc4-$B $B
New-Item -ItemType Junction -Path ..\mimmoza-front-v2-banc4-$B\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
cd ..\mimmoza-front-v2-banc4-$B
git restore --source parcours-banc-4 --worktree -- scripts/parcours tests/parcours
$S = "./supabase/functions/copilot-chat/__outils__/deno-node.mjs"
New-Item -ItemType Directory -Force C:\Temp | Out-Null
node --experimental-transform-types --no-warnings --import $S --import ./scripts/crochets-tests.mjs scripts/parcours/banc.ts --jeu elargi --sortie C:\Temp\banc4-elargi-$B.json
node --experimental-transform-types --no-warnings --import $S --import ./scripts/crochets-tests.mjs --test tests/parcours/banc.test.ts tests/parcours/banc-elargi.test.ts
cd C:\Users\maigr\Dev\mimmoza-front-v2
git worktree remove --force ..\mimmoza-front-v2-banc4-$B
```

### 6.2 (Suite proposée) Télécharger les DVF des 6 communes pour rendre M05 rejouable

À lancer sur le PC (le réseau de l'agent n'y accède pas). Ne fige que les fichiers geo-dvf ; il faudra ensuite passer
`dvf` à `true` dans `parcelles-elargies.json` et relever les planchers à la nouvelle mesure (mission suivante).

```powershell
$D = "C:\Users\maigr\Dev\_dvf-reel"
$C = @{ "75111"="75"; "13204"="13"; "23102"="23"; "32343"="32"; "37233"="37"; "34057"="34" }
foreach ($an in 2021..2025) { foreach ($k in $C.Keys) {
  $u = "https://files.data.gouv.fr/geo-dvf/latest/csv/$an/communes/$($C[$k])/$k.csv"
  try { Invoke-WebRequest -Uri $u -OutFile "$D\$k-$an.csv" -ErrorAction Stop; "ok $k-$an" } catch { "absent $k-$an" }
} }
cd C:\Users\maigr\Dev\mimmoza-front-v2-banc4-parcours-integration-2   # worktree de 6.1, avant sa suppression
node scripts/parcours/preparer-fixtures.mjs --dvf $D --dvf-seul oui
```

## 7. Décisions à prendre (Albé)

- **D-B4-1** — M06 sans règle chiffrée : poser une question (emprise et hauteur, ou « joignez le règlement ») au lieu de
  tomber en panne ? (rupture 1 ; ferait passer B12 et ouvrirait B5/B6 après réponse).
- **D-B4-2** — RNU / carte communale : chemin dédié (règles nationales + hypothèses demandées) ou refus explicite et
  remboursé dès le devis ?
- **D-B4-3** — terrain bâti : détecter l'existant et proposer démolition / surélévation au lieu d'une emprise 0.
- **D-B4-4** — lancer § 6.2 pour mesurer B4 (et le prix du neuf de Castelnau).

## 8. Récapitulatif pour Codex

```text
CONTEXTE — Mimmoza (SaaS PropTech, dépôt C:\Users\maigr\Dev\mimmoza-front-v2). Le « banc Parcours complet »
(scripts/parcours/banc.ts, grille scripts/parcours/banc-grille.ts, tests tests/parcours/*.test.ts) rejoue hors ligne
la mission à la carte du chat sur des parcelles réelles, par adresse et par identifiant, et note sur 100 (13 blocs),
en « production actuelle » et « interrupteurs allumés ». Aucun réseau, aucun modèle, aucune base.

CE QUI A ÉTÉ FAIT (branche parcours-banc-4, depuis parcours-banc-3 bd24ca80 ; non poussée) :
1. Jeu ÉLARGI séparé (tests/parcours/fixtures/parcelles-elargies.json), 6 parcelles réelles : Paris 11e 75111000BL0012
   (bâti, 93 rue Sedaine), Marseille 4e 132048180E0219 (préfixe 818, 40 bd de la Blancarde), Ladapeyre 23102000AW0034
   (RNU), Riguepeu 323430000D0002 (carte communale), Saint-Pierre-des-Corps 37233000BC0187 (PPRI Val de Tours,
   12 impasse de la Noue), Castelnau-le-Lez 34057000CM0412 (PLUi Montpellier, 1107 av. de l'Europe).
   Sources : collecte réelle du 02/12 (_urba-reel, SHA-256) pour Paris / Ladapeyre / Riguepeu ; collecte web WebFetch
   du 09/12 (champs transcrits, URL et date dans collecte-web/<idu>/manifest.json) pour les 3 autres ; synthèses
   rejouées avec le code de mpp-integration-18. DVF : AUCUN fichier geo-dvf obtenu (robots / proxy) => dvf:false,
   M05 et M17 « non rejouables ».
2. banc.ts : --jeu reference|elargi, scoresParCas (score par parcelle), dvf:false => M05 NON REJOUABLE.
3. tests/parcours/banc-elargi.test.ts + planchers-elargis.json (plancher de chaque parcelle = sa mesure ; communs = m18,
   par branche integration-1 et -2). Jeu de référence, grille et planchers.json inchangés.
4. preparer-collecte-web.mjs / preparer-fixtures.mjs : --idu, --dvf facultatif, --dvf-seul oui.

SCORES jeu élargi (prod / allumés) : m18 23/23 ; parcours-integration-1 (b9162005) 26/26 ; parcours-integration-2
(083e4b4f) 26/26 ; rurales sans adresse 3 points de moins (B1). Référence inchangée : 38/38, 46/54, 46/54.
Tests : 17/17 sur les trois branches ; contrôle négatif OK.

RUPTURES (classées) : 1) M06 en panne sans question quand aucune règle chiffrée (6/6, mission close, M13/M18 retirés) ;
2) règlement non lu => M03 « livré » sans règle ; 3) aucun chemin RNU / carte communale ; 4) Paris bâti : emprise 0 m²
(retrait 6 m retenu par prudence sur 184 m²) ; 5) Castelnau : hauteur R+2 lue mais inutilisée, PAPAG sans alerte ;
6) Marseille : PM1 PPRI classé « PPRN hors inondation » malgré info-surf typeinf 21 ; 7) PLUi PARTIALLY_ANNULLED non
signalé. Limites du banc : M05 non mesuré (DVF), mise en forme Géorisques du banc au code d'arrondissement.

RÈGLES : ne jamais inventer de donnée, aucune dépense, pas de push, pas de déploiement, planchers jamais abaissés,
textes en français. Lancer : docs/mon-petit-promoteur/PARCOURS-BANC-4-journal.md § 6.
```
