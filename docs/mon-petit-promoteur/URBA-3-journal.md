# URBA-3 « exploiter la collecte réelle des 6 parcelles et corriger ce qu'elle révèle » — journal

Suite d'URBA-2 (lu en premier : `docs/mon-petit-promoteur/URBA-2-journal.md`). Site : branche `urba-1`, worktree
`C:\Users\maigr\Dev\mimmoza-front-v2-urba`. Rien poussé, rien déployé, aucune écriture en base, aucun appel au modèle,
aucun paquet installé. Interrupteur `COPILOT_SYNTHESE_URBANISME` inchangé (éteint). Worktrees `-orch3` et `-bilan2`
non touchés.

## 0. Fil de l'eau (UTC, 02/12/2026)

- 12:5x Lecture d'URBA-2, de `C:\Users\maigr\Dev\_urba-reel` (collecte 12:50, bilan 12:53 UTC = 13:53 Paris). La
  jonction `node_modules` du worktree existe mais n'est PAS lisible depuis la VM (« Input/output error ») : le rejeu a
  été refait dans la VM avec `--sans-pdf` sur une COPIE des réponses (les `*.pages.json` produits par pdfjs sur le PC
  servent de cache ; PDF remplacés par des fichiers vides). Aucun fichier de `_urba-reel` n'a été modifié.
- Le rejeu reproduit exactement les constats d'Albé (Ascain 0 m² / 6 m, Saint-Cloud 1 règle, Lyon
  `selection_trop_longue`, Paris `zone_non_reperee`, « Lin?aire »).
- Corrections dans l'ordre : enveloppe (terrain concave, prospect), Saint-Cloud (« Art. UA 9. »), Lyon (sommaire,
  chapitre UPr1, sections « 2.5 - … »), Paris (« ZONE … (UG) », sections « UG.3.1.1 … », pages thématiques), puis
  Géorisques, cadastre PLM, Saint-Cloud `urlfic`, accents, rejeu de ppr-detail-v1 / risques-v1, tests, commit.
- ⚠ Vers 13:45 UTC le disque de la VM (`/sessions`) est plein à 100 % (9,3 Go, restes d'autres lots ; `rm` interdit) :
  la fin des rejeux a été écrite dans `/tmp/reel` (copie).

## 1. Ce que la collecte réelle a révélé, et ce qui est corrigé

| Constat (rejeu d'Albé, 13:53) | Cause | Correction |
|---|---|---|
| Ascain : enveloppe « 0 m² » | Terrain CONCAVE (deux bandes en V, 12 sommets) : l'intersection des demi-plans de chaque arête (méthode prudente d'URBA-1) est vide sur un terrain concave | `zoneParEchantillonnage` (grille ≤ 60 000 cellules, pas ≥ 0,25 m : points à distance ≥ recul de CHAQUE limite, distance au segment) dès que le terrain n'est pas convexe ; convexe : méthode d'URBA-1 inchangée |
| Ascain : hauteur 7 → 6 m | Prospect UC 7 « R ≥ (H − 3) mini 3 m » appliqué avec le retrait MINIMUM (3 m → H ≤ 6 m). Ce n'est pas une erreur de lecture : avec 3 m de retrait, 7 m n'est pas permis | Les DEUX lectures sont calculées (3 m → 6 m ; 4 m → 7 m) ; la plus grande surface de plancher brute est retenue, l'autre est écrite. Ascain : 6 m / 2 niveaux / 595 m² (SDP 1 190 m²) contre 7 m / 2 niveaux / 499 m² (SDP 998 m²) |
| Ascain : recul « 10 m » partout | Règle UC 6 : 5 m si la plate-forme ≤ 10 m, 10 m sinon | `reculVoieSelonLargeur` : par façade, avec bornes chaussée BD TOPO ≤ plate-forme ≤ alignements (cadastre). Chemin d'Izotzagerria (4,4 m entre alignements) → 5 m ; Rue Burdin Bidea (chaussée 5 m, 11,4 m entre alignements) → non tranché → 10 m par prudence, ÉCRIT |
| Saint-Cloud : 1 seule règle | Articles « Art. UA 9. » (minuscules) non reconnus | `RE_ARTICLE` accepte « Art. » ; largeur de voie (« voies dont la largeur est supérieure à 10 mètres »), pan coupé, retrait des étages exclus ; formule de prospect RÉDIGÉE (symboles ≥ perdus par pdfjs) ; « le nombre de niveaux étant limité à 5 » ; « Elles devront … 2 m » après une exception = exception ; « en limite d'emprise des voies » = 0 m |
| Lyon : `selection_trop_longue` | (1) la ligne de SOMMAIRE « Zones UPr1 à UPr7 ……… » (p. 115) faisait commencer UPr1 en p. 115 ; (2) la zone mère UPr (p. 379 → 80 pages) englobait UPr1 | En-tête de zone refusé devant « à UPr7 », des points de conduite ou « p. 119 » ; si le chapitre de la zone mère dépasse le budget et que le code exact a son chapitre, c'est lui qui est lu (UPr1 p. 401-420) |
| Lyon : aucune règle | Règlement « modernisé » sans « Article » : sections « 2.1 - Implantation … », « 2.5 - Hauteur … », « CHAPITRE 3 - LA NATURE EN VILLE » | `RE_SECTION` (seulement si le texte ne contient aucun « Article ») ; sous-section « Règles alternatives » = exceptions ; « s'implanter en limite de référence » = 0 m ; « en ordre continu d'une limite latérale à l'autre » = 0 m ; « indiquée au document graphique » → point non résolu dédié |
| Paris : `zone_non_reperee` | En-tête « RÈGLEMENT TOME 1 ZONE URBAINE GÉNÉRALE (UG) » (code entre parenthèses) ; pages de SOMMAIRE p. 2-5 ; UGSU « sous-zone » de UG par le code | `RE_TITRE_PAREN` ; page « SOMMAIRE » ignorée ; une « sous-zone » avec son propre TITRE sur une page sans la zone mère ferme le chapitre (UG p. 38-117, plafonné à 80 pages) |
| Paris : chapitre trop long (≈ 300 000 car.) | — | `pagesThematiques` : pages des seuls articles d'implantation, hauteur, emprise, espaces libres, stationnement (+ page suivante), statut `pret`, `selection_thematique: true`, message listant les articles NON lus |
| Paris : sections « UG.3.1.1 Implantation … » | — | `RE_SECTION` (forme « CODE.n.n Titre » et « 3° Dispositions particulières … » = exceptions) ; « Clôtures en limite séparative » n'est pas un thème ; hauteur < 2,5 m ignorée (garde-corps) ; « à la limite de la voie » = 0 m ; « doivent en principe être implantées en limite séparative » = 0 m ; « au-delà de la bande de constructibilité principale » = bande secondaire |
| « Lin?aire de diversit? commerciale » | PAS un défaut de décodage : les octets de la réponse API Carto contiennent un VRAI « ? » (0x3F) — donnée convertie en ASCII avant publication (vérifié dans `gpu-prescription-lin.json`). Aucun décodage ne peut la retrouver | `retablirAccentsPerdus` dans `_shared/texte/reparerEncodage.ts` (donc partout où `reparerEncodage` / `reparerEncodageProfond` est appelé : gpu-parcelle-v1, servitudes-gpu-v1, copilot-chat, patrimoine-merimee-v1, parcel-dossier-watch-v1, rechercher-parcelles-v1, et le rejeu) : un mot n'est rétabli que s'il est dans un LEXIQUE FERMÉ du vocabulaire d'urbanisme ; URL, ponctuation, mot inconnu : inchangés. « 5? du Code » → « 5° », « n?3 » → « n°3 » |
| Géorisques 404 / 401 | Voir § 3 | Voir § 3 |
| `cadastre-idu-1` 400 (Paris, Lyon) | (1) variante `numero=12` : API Carto exige 4 caractères (« Le numéro de parcelle est sur 4 caractères ») ; (2) `code_insee=75111` renvoie 0 parcelle (200 vide) | Variante retirée ; arrondissement PLM → `code_insee=75056&code_arr=111` (vérifié : 75111000BL0012, 184 m² ; 69123 + 383 → 69383000EM0156, 4 696 m²), puis l'INSEE d'arrondissement en repli. `gpu-parcelle-v1/logique.ts`, `copilot-chat/agent/extension.ts` (`urlCadastre`), collecteur |
| `reglement-urlfic` 404 (Saint-Cloud) | Le champ `urlfic` du GPU pointe vers une page retirée du site de la ville (2015) | URL officielle actuelle trouvée sur https://www.saintcloud.fr/plan-local-durbanisme-plu : « 4. Règlement avril 2024 suite à la MS3 » (`https://www.saintcloud.fr/sites/st-cloud/files/inline-files/4.%20R%C3%A8glement_avril%202024%20suite%20%C3%A0%20la%20MS3_VF.pdf`) ; collectée en `reglement-commune` (comparaison). Voir § 2.6 : la version du GPU est ANTÉRIEURE |

## 2. Analyse des 6 synthèses (règles vérifiées à la main contre le texte du PDF)

Texte de référence : pages extraites par pdfjs-dist sur le PC d'Albé (`*.pages.json`, même texte que le PDF ;
numéro = page du PDF). « Avant » = rejeu d'Albé 13:53 ; « URBA-3 » = rejeu dans la VM après corrections, mêmes réponses.

### 2.1 Ascain — 64065000AP0350 — UC (PLU 64065_PLU_20230204) — `a_verifier_professionnel`

| Règle | Valeur extraite (avant → URBA-3) | Texte du PDF | Page | Verdict |
|---|---|---|---|---|
| Hauteur | 7 m égout ou acrotère (UC 10) | « - 7 mètres à l'égout du toit ou à l'acrotère au droit du point considéré. » (UCa : 9 m, listé autre secteur) | 28 | juste |
| Emprise au sol | 40 % | « L'emprise au sol des constructions ne doit pas excéder 40% de la superficie de l'unité foncière » | 28 | juste |
| Recul / voies | 20 (axe) / 5 / 10 ambiguë → idem, tranchée PAR VOIE : 10 m Rue Burdin Bidea (non tranché, prudence), 5 m Chemin d'Izotzagerria | « - 20 m par rapport à l'axe de la RD 918, - 5 m … des voies dont la plate-forme ne dépasse pas 10 m. - 10 m … des autres voies. » | 26 | juste (ambiguïté réelle) |
| Limites séparatives | 3 m mini, (H − 3) | « … diminuée de 3 mètres, sans pouvoir être inférieure à 3 mètres : R2 ≥ (H - 3) mini 3 m. » ; implantation sur limite admise si H ≤ 3 m (→ manquant écrit) | 27 | juste |
| Pleine terre | 35 % | « 35% minimum de l'unité foncière doit être maintenue en « pleine terre » » | 32 | juste |
| Stationnement | 2 places / logt (+ 1 / 60 m²) | « une place pour 60 m² de plancher, avec un minimum de 2 places par logement » | 31 | juste |

**Enveloppe vérifiée à la main** (contour réel, projection locale ; contrôle INDÉPENDANT en Python, grille 0,2 m) :
zone à l'intérieur des reculs 10 m (Burdin Bidea) / 5 m (Izotzagerria) / 3 m (autres limites) = **623 m²** (code :
623) ; avec 4 m sur les limites = **499 m²** (code : 499). Emprise plafond = min(40 % × 1 487 = 595 ; pleine terre
1 487 × 65 % = 967 ; reculs 623) = **595 m²** ; hauteur : variante A (3 m → 6 m → 2 niveaux) SDP 1 190 m², variante B
(4 m → 7 m → 2 niveaux, 499 m²) SDP 998 m² → A retenue, B écrite. Avant : 0 m² (défaut), 6 m (explication ci-dessus).

### 2.2 Saint-Cloud — 92064000AH0545 — UA (PLU 92064_PLU_20120705) — `a_verifier_professionnel`

| Règle | Avant → URBA-3 | Texte du PDF | Page | Verdict |
|---|---|---|---|---|
| Emprise au sol | — → 65 % | « l'emprise au sol des bâtiments ne doit pas excéder 65 % de la surface du terrain. » | 21 | corrigé, juste |
| Hauteur | — → 17 m (point le plus haut) ; niveaux 5 | « … à une hauteur de 17 mètres au point le plus haut, le nombre de niveaux étant limité à 5 ; » (plan à 45° « H ≤ L » depuis l'alignement opposé : non calculé, écrit) | 21 | corrigé, juste |
| Recul / voies | — → 0 m, à vérifier | « Les constructions de premier rang doivent être implantées en limite d'emprise des voies … des limites figurées au plan (marge de recul, zone non aedificandi) » | 18 | corrigé, juste |
| Limites séparatives | — → 6 / 3 ambiguë, (H − 3) | façade avec baies : « … diminuée de 3 mètres, sans pouvoir être inférieure à 6 mètres » (p. 19) ; façade aveugle : « au moins égale à la moitié de la hauteur … sans pouvoir être inférieure à 3 mètres » (p. 20) ; « 2 m » des constructions existantes = exception | 19-20 | corrigé ; ambiguïté réelle ; implantation SUR limite dans la bande de 25 m non modélisée (écrit) |
| Pleine terre | — → 20 % | « Au moins 20 % de la surface du terrain doit être traitée en espaces verts de pleine terre » | 26 | corrigé, juste |
| Stationnement | 1 place / logt | « 1 place par logement plus 1 place supplémentaire pour tous les logements d'une superficie supérieure à 100 m² … plus 1 place par tranche de trois logements » | 24 | juste mais incomplet (compléments cités, non chiffrés) |

**Enveloppe vérifiée à la main** : 47 sommets, façades Square Sainte-Clotilde et Rue de la Libération (13 arêtes + 3
décrochements de moins de 5 m désormais rattachés à la façade). 0 m sur façade / 6 m sur les autres limites =
**957 m²** (contrôle indépendant : 959 m², grille 0,25 m). Hauteur : variante A (6 m → 9 m → 3 niveaux, 957 m², SDP
2 871 m²) retenue contre B (14 m → 17 m → 5 niveaux, 119 m², SDP 595 m²). Avant : « impossible ». Limite écrite :
l'enveloppe MINORE (implantation sur limites admise dans la bande de 25 m).

### 2.3 Lyon — 69383000EM0156 — UPr1 (PLU-H 200046977_PLUi_20261103) — `a_verifier_professionnel` (avant : `insuffisant`)

| Règle | Avant → URBA-3 | Texte du PDF | Page PDF (folio) | Verdict |
|---|---|---|---|---|
| Recul / voies | — → 0 m | « 2.1.1 - Règle générale Les constructions doivent s'implanter en limite de référence. » | 405 (403) | corrigé, juste |
| Limites séparatives | — → 0 m (ordre continu) ; 4 m « au-delà de la bande » = exception, écartée | « Les constructions doivent s'implanter dans une bande constructible principale de 30 mètres et en ordre continu d'une limite latérale de propriété à l'autre. » | 407 (405) | corrigé, juste (limite de fond non traitée) |
| Hauteur | — → aucune valeur ; « valeur reportée au document graphique » | « La hauteur maximale des constructions est indiquée au document graphique. » — un correctif intermédiaire lisait 20 m dans « sections n'excédant pas 20 m dans le sens de la pente » : exclu (test) | 411 (409) | corrigé, juste |
| Emprise | aucune valeur chiffrée | « En l'absence d'indication graphique, l'emprise au sol n'est pas réglementée. » | 410 (408) | juste ; libellé du point non résolu imprécis |
| Stationnement | aucune valeur | « … se situent au chapitre 5 de la partie I du règlement » (renvoi, partie I non lue) | 419 (417) | juste |

Enveloppe : emprise 4 663 m² (aucun recul) ; hauteur non lue → pas de niveaux ni de SDP (`partielle`). La façade sur
rue retenue (arête de 8,8 m le long d'une desserte de 3 m) est au milieu du terrain : bande de 30 m NON calculée (écrit).

### 2.4 Paris — 75111000BL0012 — UG (PLU bioclimatique 75056_PLU_20260616) — `a_verifier_professionnel` (avant : `insuffisant`)

Chapitre UG p. 38-124 (≈ 300 000 caractères) : lecture thématique p. 55-56, 61-73, 77-78, 80-83, 85-88, 93-96, 103-105,
113-115 (articles non lus listés dans le message).

| Règle | Avant → URBA-3 | Texte du PDF | Page | Verdict |
|---|---|---|---|---|
| Recul / voies | — → 0 m, à vérifier | « le nu extérieur de la façade* de toute construction doit être implanté à la limite de la voie* ou, le cas échéant, à l'emplacement du filet de couleur* figurant aux documents graphiques » | 61 | corrigé, juste |
| Limites séparatives | — → 0 / 6 / 3 ambiguë | « Dans la bande de constructibilité principale*, les constructions doivent en principe être implantées en limite séparative* » (p. 63) ; 6 m devant les baies de pièces principales, 3 m sinon (p. 64) | 63-64 | corrigé ; ambiguïté réelle |
| Hauteur | — → 15 (bande secondaire) / 28 ambiguë ; plafond au plan | « Le Plan général des hauteurs … fixe la hauteur plafond » ; « Au-delà de la bande de constructibilité principale*, la hauteur des constructions est limitée à 15 mètres » (p. 69) ; 28 m = maximum de la verticale du gabarit-enveloppe en bordure de voie (p. 72) | 69, 72 | juste (aucune hauteur de calcul : plafond au plan) |
| Emprise | aucune valeur | emprise constructible maximale (ECM) et coefficient au plan | 68 | juste |
| Espaces libres / pleine terre | aucune valeur chiffrée | « S ELC min = (S T × 0,26) − 10 » pour 150 ≤ S < 1 000 m² (hors secteur de renforcement du végétal) → 38 m² pour 184 m² | 93 | **MANQUÉ** (formule en tableau non lue) |
| Stationnement | aucune valeur | pas de norme minimale pour le logement (création de places encadrée) | 113-114 | juste |

Enveloppe : **0 m² — non significatif** : 184 m² avec 6 m (valeur la plus forte, retenue par prudence) sur les limites ;
le manquant le dit (« implantation en limite séparative prévue par le règlement (0 m cité, p. 63) … MINORE ») ;
hauteur non calculée (plafond au plan). Graphiques : 7 prescriptions (Hauteur plafond, Gabarits-enveloppes [au_plan]).

### 2.5 Ladapeyre (RNU) et Riguepeu (carte communale)

`insuffisant`, aucune règle, aucune enveloppe : juste (inchangé).

### 2.6 Constat de procédure (Saint-Cloud)

La version publiée au GPU (92064_PLU_20120705, page de garde « Modification n° 1 ») est ANTÉRIEURE au règlement en
vigueur publié par la commune (« 4. Règlement avril 2024 suite à la MS3 » : modifications des 30/03/2021, 07/12/2023
et 03/04/2024). Comparaison faite pour la zone UA (WebFetch du PDF de la commune, 02/12/2026) : emprise 65 %, 17 m /
5 niveaux, 6 m / 3 m sur limites, 20 % de pleine terre, 1 place par logement — **valeurs identiques**, pages
différentes (UA 6 p. 13 … UA 13 p. 23 dans la version 2024). La synthèse ne peut pas le savoir seule (le GPU ne publie
pas ces modifications) : point à ajouter en dur pour Saint-Cloud seulement si Albé le souhaite ; le PLUi de POLD est
prescrit depuis le 27/06/2023.

## 3. Géorisques : points d'accès vérifiés, fonctions de production touchées

Vérifiés le 02/12/2026 dans la description OpenAPI publiée (`https://georisques.gouv.fr/api/v3/api-docs`) et par appels
réels (outil de lecture web ; la VM et le conteneur n'atteignent pas Géorisques).

| Besoin | Point d'accès MORT (constaté) | Point d'accès ACTUEL (v1, sans jeton) |
|---|---|---|
| PPR au point | `/api/v1/ppr?latlon=` → 404 « No endpoint GET /api/v1/ppr » | `/api/v1/gaspar/pprn`, `/pprt`, `/pprm` `?latitude=&longitude=&page=0&page_size=50` (réponse `{ totalElements, content: [ { idGaspar, libPpr, modeleProcedure, etatRevision, supExists, zonageReglementaire … } ] }`) |
| PPR de la commune | `/api/v1/ppr?code_insee=` → 404 | idem `?codeInsee=` (UN code ; Paris / Lyon / Marseille : commune globale) ; fiche `/api/v1/gaspar/{famille}/{idGaspar}` (aléas, dates de prescription / approbation / abrogation) |
| GASPAR v2 | `/api/v2/gaspar/ppr` → 401 « Inscription gratuite obligatoire pour pouvoir accéder aux APIs. Voir www.georisques.gouv.fr/inscription/ » (et ce chemin n'existe pas : la v2 publie `/api/v2/gaspar/pprn|pprt|pprm`) | non utilisée |
| SIS | `/api/v1/sis` → 404 | `/api/v1/ssp/conclusions_sis?latlon=&rayon=` (`{ results, data: [ { id_sis, nom, statut_classification, fiche_risque, geom … } ] }`) |
| Anciens sites (SSP / CASIAS) | `/api/v1/sites_sols_pollues` → 404 | `/api/v1/ssp/casias` (ex-BASIAS) ; `/api/v1/ssp` (toutes familles : casias, instructions, conclusions_sis, conclusions_sup) |
| InfoSols | `/api/v1/infosols` → 404 | pas de point d'accès propre : données servies par `/api/v1/ssp` (fiches « infosols » dans `fiche_risque`) |

**Jeton v2** : obligatoire pour toute la v2 ; la page https://www.georisques.gouv.fr/inscription/ indique qu'il s'obtient
depuis un compte **Cerbère ou FranceConnect**, qu'il est **valable un an**, qu'il se place dans un **en-tête** des
requêtes (nom d'en-tête NON précisé par la page) et que **la v1 reste accessible sans jeton** ; le message 401 de l'API
parle d'« inscription gratuite ». Mimmoza n'a pas besoin de la v2 aujourd'hui.

Autres signaux (discussions data.gouv.fr de l'API) : filtrage des IP non françaises depuis octobre 2026 (à surveiller
pour les fonctions Edge si elles s'exécutent hors de France), instabilités de `resultats_rapport_risque` (sept. 2026),
erreur 500 de `/api/v1/ssp` dans 17 départements (famille conclusions_sup, nov. 2026).

**Fonctions de production touchées** (recherche `georisques.gouv.fr` dans `supabase/functions`) :

| Fonction | Points d'accès morts | Effet en production | URBA-3 |
|---|---|---|---|
| `risques-v1` (outil `get_risks_georisques` du chat) | `/api/v1/ppr`, `/sis`, `/infosols`, `/sites_sols_pollues` | PPR et SIS « missing » pour TOUTES les parcelles ; PPRN / PPRT / inondation jamais signalés | **corrigée** (`risques-v1/logique.ts`) |
| `ppr-detail-v1` (outil `get_ppr_detail`) | `/api/v2/gaspar/ppr` (401) puis repli `/api/v1/gaspar/risques` | présentait les TYPES DE RISQUES de la commune comme des « PPR » (sans nom ni statut) | **corrigée** (`ppr-detail-v1/logique.ts` : listes commune + point, fiches) |
| `banque-risques-v1` | `/api/v1/ppr` (l. 239, 244, 258) | PPR absents | NON corrigée (lot à part : format de lecture propre) |
| `marchand-risques-v1` | `/api/v1/gaspar/ppr` (l. 316), `/api/v1/sis` (l. 400), `/api/v1/argiles` (l. 350, absent de l'OpenAPI : `/rga`) | PPR, SIS, argiles absents | NON corrigée |
| `risk-study-v1` | `/api/v1/gaspar/ppr` (l. 368), `/api/v1/sis` (l. 594), `/api/v1/argiles` (l. 794) | idem | NON corrigée |
| `risks-refresh-v1` | `/api/v1/ppr` (l. 206, 226) | PPR absents | NON corrigée |
| `servitudes-gpu-v1`, `terrain-analysis-v1`, `dossier-terrain-v1`, `smartscore-terrain-v1` | aucun appel direct à Géorisques | — | (servitudes : accents rétablis via `reparerEncodage`) |

## 4. Blocs AVANT → APRÈS (fichiers existants)

Le différentiel complet : `git diff 8ac96a5 urba-1` (worktree `-urba`). Blocs principaux :

### 4.1 `supabase/functions/_shared/urbanisme/enveloppe.ts`
AVANT :
```ts
    else if (fac) {
      const distances = anneau.map((_, i) => (aretesFacade.has(i) ? rv?.valeur ?? 0 : rl?.valeur ?? 0));
      env = retraitParAretes(anneau, distances);
      …
    } else {
      env = retraitParDemiPlans(anneau, recul);
```
APRÈS :
```ts
    else if (fac) {
      // URBA-3 — recul selon la largeur de CHAQUE voie quand le règlement l'écrit (jamais pour un recul graphique).
      const parFacade = new Map<number, { valeur: number; note: string }>();
      if (rv && rv === rv0) for (const f of fac.facades) { const x = reculVoieSelonLargeur(r('recul_voie_m'), f); if (x) parFacade.set(f.arete, x); }
      const reculFacade = (i: number) => parFacade.get(i)?.valeur ?? rv?.valeur ?? 0;
      const distances = anneau.map((_, i) => (aretesFacade.has(i) ? reculFacade(i) : rl?.valeur ?? 0));
      if (concave) ech = zoneParEchantillonnage(anneau, distances);
      else env = retraitParAretes(anneau, distances);
      …
    } else {
      if (concave) ech = zoneParEchantillonnage(anneau, anneau.map(() => recul!));
      else env = retraitParDemiPlans(anneau, recul);
```
AVANT :
```ts
export function calculerEnveloppe(p: EntreeEnveloppe): Enveloppe {
  const r = (cle: CleRegle) => p.regles.find((x) => x.cle === cle);
```
APRÈS :
```ts
export function calculerEnveloppe(p: EntreeEnveloppe): Enveloppe {
  const a = calculerEnveloppeAvec(p, null);
  … // prospect « (H - a) » / « H/k » : retrait requis pour la hauteur maximale ; si > retrait appliqué :
  const b = calculerEnveloppeAvec(p, arrondi(requis, 2));
  const [retenue, autre] = sdp(b) > sdp(a) ? [b, a] : [a, b];
  retenue.explications.push(`Prospect « ${formule} » : autre lecture possible — avec ${rAutre} m de retrait …`);
  return retenue;
}
function calculerEnveloppeAvec(p: EntreeEnveloppe, retraitForce: number | null): Enveloppe {
  const r = (cle: CleRegle) => p.regles.find((x) => x.cle === cle);
```
Ajouts : `estConvexe`, `zoneParEchantillonnage`, `reculVoieSelonLargeur`, petites arêtes (≤ 5 m cumulés) entre deux
arêtes de façade rattachées à la façade, épannelage sur grille (et refusé si la façade retenue est au milieu du terrain),
SDP `null` si la hauteur est inconnue (au lieu de 0), `hauteurAuPlan` (hauteur au plan + règle écrite non univoque → pas
de hauteur), `valeurDeCalcul` refuse plus de 3 valeurs distinctes, manquants « implantation sur limite séparative ».

### 4.2 `supabase/functions/_shared/urbanisme/regles.ts`
AVANT :
```ts
const RE_ARTICLE = /(?:^|[\s.;:])(?:ARTICLE|Article|ART\.?)\s+(…)/g;
```
APRÈS :
```ts
const RE_ARTICLE = /(?:^|[\s.;:])(?:ARTICLE|Article|ART\.?|Art\.)\s+(…)/g;
const RE_SECTION = /…(CHAPITRE\s+\d{1,2})|(\d{1,2}(?:\.\d{1,2}){1,3})[ \t]*[-–—]… | ([1-9]?(?:AU|U|A|N)[A-Za-z]{0,5}\.\d{1,2}…)\.?[ \t]+([A-ZÀ-ÝÉ]…) | (\d{1,2})°[ \t]+…/g;
```
AVANT :
```ts
  return texte.split(…).map((s) => s.trim()).filter(Boolean);
```
APRÈS :
```ts
  return texte.split(…).map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean); // URBA-3 : retours à la ligne du PDF → espaces
```
AVANT :
```ts
      if (/implant[ée]e?s? (?:obligatoirement )?à l.alignement/i.test(phrase) && !RE_METRES.test(phrase)) {
```
APRÈS :
```ts
      if (/(?:implant[ée]e?s?|s.implanter) (?:obligatoirement )?(?:à l.alignement|en limite d.emprise (?:des|de la) voies?|en limite de r[ée]f[ée]rence|à la limite de la voie)/i.test(phrase) && !/cl[ôo]ture/i.test(phrase) && !RE_METRES.test(phrase)) {
```
Ajouts : `AVANT_LARGEUR` (largeur de voie), `RE_PAS_UN_RECUL` (étages supérieurs, pan coupé), « largeur minimale de »,
« sections / sens de la pente » exclus, hauteur < 2,5 m ignorée, « nombre de niveaux … limité à N », formule de
prospect rédigée (« diminuée de 3 mètres », « moitié de la hauteur »), « ordre continu », « en principe … en limite
séparative », exception continuée (« Elles devront … »), « peuvent s'implanter soit sur les limites » = exception,
`themeDuTitre` (« par rapport aux voies », `\bplantations`, clôtures / saillies sans thème), bande secondaire « au-delà
de la bande de constructibilité principale », point non résolu « valeur reportée au document graphique ».

### 4.3 `supabase/functions/_shared/documents/lectureCiblee.ts`
AVANT :
```ts
const RE_ENTETE = new RegExp(`…(?:ZONES?|Zones?)\\s+${MOTIF_CODE_ZONE}\\b(?!\\s*(?:et|,)\\s*[1-9]?(?:AU|U|A|N))`, 'g');
```
APRÈS :
```ts
const RE_ENTETE = new RegExp(`…(?:ZONES?|Zones?)\\s+${MOTIF_CODE_ZONE}\\b(?!\\s*(?:et|,|à)\\s*[1-9]?(?:AU|U|A|N))(?![ \\t]*\\.{4,})(?!\\s*p\\.\\s*\\d)`, 'g');
const RE_TITRE_PAREN = new RegExp(`(?:^|\\n|TOME\\s+\\d+\\s+)\\s*ZONES?\\s+[A-ZÀ-ÝÉÈ'’ ,-]{3,80}?\\(\\s*${MOTIF_CODE_ZONE}\\s*\\)(?![ \\t]*\\.{3,})`, 'g');
```
Ajouts : page « SOMMAIRE » ignorée ; sous-zone par le code avec son propre titre = autre zone ; chapitre de la zone
mère trop long → chapitre du code exact.

### 4.4 `supabase/functions/_shared/documents/lectureReglementPages.ts`
AVANT :
```ts
  if (sel.statut === 'zone_trouvee' && sel.tronque) {
    const ch = …; const articles = titresArticles(pages, ch.debut, ch.fin);
    return { ...commun, statut: 'selection_trop_longue', … };
```
APRÈS :
```ts
  if (sel.statut === 'zone_trouvee' && sel.tronque) {
    const ch = …; const articles = titresArticles(pages, ch.debut, ch.fin);
    const them = pagesThematiques(pages, ch.debut, ch.fin, Math.floor(maxCar * 0.85));
    if (them) { … return { ...commun, statut: 'pret', selection_thematique: true, pages_retenues: them, message: `… seules les pages des articles d'implantation, de hauteur, d'emprise, d'espaces libres et de stationnement sont lues (p. …). Autres articles NON lus : …` }; }
    return { ...commun, statut: 'selection_trop_longue', … };   // inchangé si rien de thématique
```
⚠ Effet aussi dans le chat (plu-reglement-v1 action « gpu ») : un chapitre trop long est désormais lu par thèmes au lieu
de demander les pages (la réponse liste les articles non lus).

### 4.5 `supabase/functions/_shared/urbanisme/gabarit.ts`
AVANT : `const thematique = t.theme === 'hauteur' || t.theme === 'voies' || t.theme === 'emprise' || …;`
APRÈS : `… || t.theme === 'limites' || …` — bande lue dans l'article des limites SEULEMENT sous la forme « doivent
s'implanter dans une bande … » ; hauteur relative à la voie jamais lue dans l'article des limites.

### 4.6 `supabase/functions/_shared/urbanisme/synthese.ts`
AVANT : `calculerEnveloppe({ regles, …, graphiques: valeursPourCalcul(graphiques) })`
APRÈS : `calculerEnveloppe({ regles, …, graphiques: valeursPourCalcul(graphiques), hauteurAuPlan: graphiques.find((g) => g.nature === 'Hauteur reportée au plan' && g.statut === 'au_plan')?.libelle ?? null })`

### 4.7 `supabase/functions/_shared/urbanisme/rejeu.ts`
AVANT :
```ts
export function pprDepuisBrut(d: DossierCollecte): SortieOutil {
  const nom = ['georisques-gaspar-ppr-v2', 'georisques-ppr-commune', 'georisques-ppr'].find((n) => etatReponse(d, n).ok);
  …
  ecarts.push('risques-v1 et ppr-detail-v1 non rejoués eux-mêmes : …');
```
APRÈS :
```ts
export function pprDepuisBrut(d: DossierCollecte, insee: string | null = null): SortieOutil {
  … // listes georisques-gaspar-{pprn,pprt,pprm}-{commune,point} + fiches georisques-gaspar-detail--<id>
  const items = itemsPpr({ commune, point, details, insee });     // = ppr-detail-v1/logique.ts
  return { status: 'ok', …, data: { ppr: items.slice(0, 20), … } };   // = summarizePprDedicated
…
  for (const k of Object.keys(d.json)) if (k.startsWith('gpu-')) d.json[k] = reparerEncodageProfond(d.json[k]);
  const diag = indicateursRisquesV1(d);   // = risques-v1/logique.ts (fusionnerPpr, mapPprFlags, mapCount)
```
SIS lu dans `georisques-ssp-sis` (repli : ancien nom).

### 4.8 `supabase/functions/_shared/texte/reparerEncodage.ts`
AVANT :
```ts
export function reparerEncodage(texte: string): string {
  if (!texte || !ressembleAMojibake(texte)) return texte;
```
APRÈS :
```ts
export function reparerEncodage(texte: string): string {
  if (texte && texte.includes('?')) texte = retablirAccentsPerdus(texte);
  if (!texte || !ressembleAMojibake(texte)) return texte;
```
(+ `LEXIQUE_ACCENTS`, `accentsPerdus`, `retablirAccentsPerdus`.)

### 4.9 `supabase/functions/gpu-parcelle-v1/logique.ts` (et `copilot-chat/agent/extension.ts`, collecteur)
AVANT :
```ts
  return (numero === String(Number(numero)) ? [numero] : [numero, String(Number(numero))]).map((num) => {
    u.searchParams.set('code_insee', insee); … u.searchParams.set('numero', num);
```
APRÈS :
```ts
  const plm = communeEtArrondissement(insee);   // 751xx → 75056, 6938x → 69123, 132xx → 13055 + code_arr
  return [...(plm ? [{ insee: plm.commune, arr: plm.arr }] : []), { insee, arr: null }].map((x) => {
    u.searchParams.set('code_insee', x.insee); if (x.arr) u.searchParams.set('code_arr', x.arr); … u.searchParams.set('numero', numero);
```
`extension.ts` (`urlCadastre`, une URL) : `code_insee=75056&code_arr=111` pour un arrondissement.

### 4.10 `supabase/functions/ppr-detail-v1/index.ts`
AVANT :
```ts
const PPR_ENDPOINTS: Array<(insee: string) => string> = [
  (insee) => `https://georisques.gouv.fr/api/v2/gaspar/ppr?code_insee=${encodeURIComponent(insee)}&page_size=20`,
  (insee) => `https://georisques.gouv.fr/api/v1/gaspar/risques?code_insee=${encodeURIComponent(insee)}&rayon=1000`,
];
… for (const build of PPR_ENDPOINTS) { … } … normalizePpr(it) … pointInGeoJSON(lon, lat, n._geom)
```
APRÈS :
```ts
import { FAMILLES_PPR, itemsPpr, listeGaspar, urlPprCommune, urlPprDetail, urlPprPoint, type FamillePpr } from './logique.ts';
… // commune (code retenu puis commune globale PLM) : pprn, pprt, pprm ; point : pprn, pprt, pprm ; fiches (≤ 8)
const items = itemsPpr({ commune, point, details, insee: codeInterroge });
```
Contrat de sortie inchangé (`status, summary, stats, items` ; item : `nom_ppr, id_gaspar, risques, statut, opposable,
date_approbation, date_fin_validite, parcelle_dans_perimetre` + champs ajoutés). `parcelle_dans_perimetre` vaut `true`
(retourné par la recherche au point) ou `null` (jamais `false` : un PPR sans périmètre numérisé n'est pas exclu).

### 4.11 `supabase/functions/risques-v1/index.ts`
AVANT :
```ts
    ppr: commune_insee ? `https://georisques.gouv.fr/api/v1/ppr?code_insee=${commune_insee}` : `https://georisques.gouv.fr/api/v1/ppr?latlon=${latlon}`,
    sis_candidates: [ `…/api/v1/sis?…`, `…/api/v1/infosols?…`, `…/api/v1/sites_sols_pollues?…` ],
…
    const [radon, sism, cavites, ppr, icpe] = await Promise.all([ …, tryFetch("ppr", urls.ppr), … ]);
```
APRÈS :
```ts
import { buildV1Endpoints, fusionnerPpr, mapCount, mapPprFlags } from "./logique.ts";
…
    const [radon, sism, cavites, icpe, ...pprPoint] = await Promise.all([ …, ...urls.ppr_point.map((u, k) => tryFetch(`ppr_${k}`, u)) ]);
    let ppr = fusionnerPpr(pprPoint);
    if (!ppr && urls.ppr_commune.length) ppr = fusionnerPpr(await Promise.all(urls.ppr_commune.map((u, k) => tryFetch(`ppr_commune_${k}`, u))));
```
`mapCount` lit `results` / `totalElements` ; `mapPprFlags` lit `modeleProcedure` (PPRN-I = inondation, PPRT, PPRM).

### 4.12 `scripts/urbanisme/collecter-reel.mjs`
Version `urba-3-collecte-1` : Géorisques `gaspar/{pprn,pprt,pprm}` (commune via `inseeGlobal`, et point) + fiches
`georisques-gaspar-detail--<id>`, `ssp/conclusions_sis`, `ssp/casias`, `ssp` ; anciens noms retirés ; cadastre PLM ;
Saint-Cloud `reglement_commune`.

## 5. Tests exacts (VM Linux, Node 22.23.5 ; Deno absent → adaptateur ; aucune commande coupée n'est comptée)

`$S = ./supabase/functions/copilot-chat/__outils__/deno-node.mjs` ; Deno : `node --experimental-transform-types --no-warnings --import $S --test <f>`.

| Suite | Résultat |
|---|---|
| NOUVEAUX (extraits réels, source / date / licence dans `fixtures/reel-urba3-20261202.ts`) : `_shared/urbanisme/regles-urba3` / `enveloppe-urba3` / `_shared/documents/lectureCiblee-urba3` / `ppr-detail-v1/logique` / `risques-v1/logique` / `_shared/texte/reparerEncodage` / `gpu-parcelle-v1/logique-urba3` | **3/3 / 4/4 / 2/2 / 2/2 / 2/2 / 2/2 / 1/1** (16) |
| `_shared/urbanisme` (tous) : document, enveloppe-urba2, enveloppe, gabarit, graphiques, oap, procedures, regles, rejeu, risques, synthese, voirie | 4/4, 6/6, 3/3, 4/4, 4/4, 4/4, 4/4, 8/8, 4/4, 3/3, 4/4, 4/4 |
| `_shared/documents` : dispositionsCommunes, gpuReglement, lectureCiblee, lectureReglementPages, piecesJointes, reglementIndices | 15/15, 10/10, 11/11, 2/2, 10/10, 7/7 ; `extractionPdf` 0/1 = échec ANCIEN d'environnement (`npm:unpdf`) |
| `servitudes-gpu-v1/index`, `gpu-parcelle-v1/logique` (1 test modifié, § 6), `_shared/texte/miseEnForme` | 3/3, 3/3, 20/20 |
| Golden ÉTEINT `registre-golden` / `mission-carte-golden` (sans régénération) | **17/17 / 11/11** |
| Golden urbanisme `urbanisme-golden` (sans régénération) | **11/11** |
| `copilot-chat/agent/urbanisme` / `reponse-blocs` / `extension-maison` | 5/5 / 7/7 / 19/19 |
| Front (`node --import ./scripts/crochets-tests.mjs --test`) : `apiResultModel.urbanisme` / `apiResultModel.cartesPlu` / `cartesAffichees` | 2/2 / 6/6 / 5/5 |
| tsc `copilot-chat/index.ts` (config commitée, chemins vers une copie locale de node_modules) | **rc 0, 0 erreur** (45 s) |
| tsc serveur strict `noUnused*` (ppr-detail-v1, risques-v1, logiques, rejeu, enveloppe, regles, gabarit, synthese, lectureCiblee, lectureReglementPages, reparerEncodage, gpu-parcelle-v1, nouveaux tests, essai-reel) | **0 erreur dans le code d'URBA-3** ; 3 anciennes / d'environnement dans risques-v1/index.ts (`https://esm.sh/…` introuvables, `Uint8Array` du PDF d'export) |
| ESLint (config du dépôt) sur les 24 fichiers touchés ou nouveaux, comparé aux mêmes fichiers à 8ac96a5 | **0 nouvelle erreur** ; ppr-detail-v1 16 → 7 `no-explicit-any` (−1 `no-unused-vars`), risques-v1 29 → 27 (code déplacé dans logique.ts, typé `unknown`) |
| Taille (`node ..\mimmoza-front-v2-taille\scripts\taille-fonction.mjs copilot-chat --racine <worktree> --source`) | 8ac96a5 : **4 997 992** o (204 fichiers) → URBA-3 : **5 028 070** o (204) : **+30 078** (regles +8 759, enveloppe +13 449, lectureCiblee +2 313, reparerEncodage +4 579, gabarit +543, synthese +124, extension +311). ⚠ Le seuil de 4 000 000 était DÉJÀ dépassé à 8ac96a5 avec ce script (qui suit aussi les `import type`, comme la CLI) ; limite du serveur 5 242 880 : marge 214 810 o. `scripts/taille-fonction.mjs` n'existe pas dans la branche `urba-1` |
| Rejeu des 6 parcelles (`--sans-pdf`, caches pdfjs d'Albé) | rc 0 ; résultats § 2 |

**Non lancés** : `npm test` complet (198 fichiers : la jonction `node_modules` n'est pas lisible depuis la VM), suite
Deno complète (161+ fichiers), `deno check` réel, collecte réelle avec les nouveaux points d'accès (la VM n'atteint pas
Géorisques ni API Carto), essai navigateur, déploiement.

## 6. Tests existants modifiés

1. `supabase/functions/gpu-parcelle-v1/logique.test.ts`, test « Q3-10 : contour récupéré au cadastre » — **règle
   changée** (la variante `numero=414` répond toujours 400) :
   AVANT `['…code_insee=92050&section=AE&numero=0414', '…code_insee=92050&section=AE&numero=414']`
   APRÈS `['…code_insee=92050&section=AE&numero=0414']`.
Aucun autre test modifié ; golden et `registre.json` non régénérés.

## 7. Commandes PowerShell pour Albé

### 7.1 Collecte réelle (nouveaux points d'accès Géorisques, cadastre PLM, règlement de Saint-Cloud)
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2-urba
node scripts/urbanisme/collecter-reel.mjs
# Une parcelle : node scripts/urbanisme/collecter-reel.mjs --seulement saint-cloud
```
### 7.2 Rejeu (avec pdfjs ; les caches *.pages.json existants sont réutilisés)
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2-urba
$S = "./supabase/functions/copilot-chat/__outils__/deno-node.mjs"
node --experimental-transform-types --no-warnings --import $S scripts/urbanisme/essai-reel-urba.ts
Get-Content C:\Users\maigr\Dev\_urba-reel\essai-reel-bilan.md
```
### 7.3 Tests
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2-urba
$S = "./supabase/functions/copilot-chat/__outils__/deno-node.mjs"
foreach ($f in "supabase/functions/_shared/urbanisme/regles-urba3.test.ts","supabase/functions/_shared/urbanisme/enveloppe-urba3.test.ts","supabase/functions/_shared/documents/lectureCiblee-urba3.test.ts","supabase/functions/ppr-detail-v1/logique.test.ts","supabase/functions/risques-v1/logique.test.ts","supabase/functions/_shared/texte/reparerEncodage.test.ts","supabase/functions/gpu-parcelle-v1/logique-urba3.test.ts","supabase/functions/gpu-parcelle-v1/logique.test.ts","supabase/functions/copilot-chat/urbanisme-golden.test.ts","supabase/functions/copilot-chat/registre-golden.test.ts") { node --experimental-transform-types --no-warnings --import $S --test $f }
npm test
node node_modules/typescript/bin/tsc -p supabase/functions/copilot-chat/__outils__/tsc/tsconfig.index.json
node ..\mimmoza-front-v2-taille\scripts\taille-fonction.mjs copilot-chat --racine . --source
```
### 7.4 Déploiement des fonctions corrigées (NON fait ; après relecture, et après la fusion de la branche)
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2-urba
$ProjectRef = "fwvrqngbafqdaekbdfnm"
# Points d'accès Géorisques morts en production : prioritaires
npx supabase functions deploy ppr-detail-v1 --project-ref $ProjectRef
npx supabase functions deploy risques-v1 --project-ref $ProjectRef
# Cadastre PLM, accents rétablis, lecture des règlements
npx supabase functions deploy gpu-parcelle-v1 --project-ref $ProjectRef
npx supabase functions deploy servitudes-gpu-v1 --project-ref $ProjectRef
npx supabase functions deploy plu-reglement-v1 --project-ref $ProjectRef
npx supabase functions deploy copilot-chat --project-ref $ProjectRef
```

## 8. Commits, verrous, restes

Commit sur `urba-1` après 8ac96a5 (write-tree / commit-tree sur une COPIE de l'index, référence écrite directement ;
`git log -1 urba-1`). Contrôle après commit : aucun `*.lock` nouveau dans `C:\Users\maigr\Dev\mimmoza-front-v2\.git`
(les restes connus `stale-urba2-worktree-index.lock` et `worktrees\mimmoza-front-v2-integ2\index.lock` sont antérieurs).
Dans la VM : `$HOME/u3` (copies de travail), `/tmp/reel`, `/tmp/base` (arbre de 8ac96a5 pour la mesure de taille).
⚠ Le disque `/sessions` de la VM est plein (9,3 Go de restes d'autres lots).

## 9. Estimation

**≈ 87 %** (URBA-2 annonçait 93 % sans données réelles ; la collecte a fait tomber Saint-Cloud, Lyon et Paris). Après
URBA-3 : 4 parcelles sur 6 lisent leurs règles (2 RNU / CC justement « insuffisant ») ; 23 règles vérifiées à la main (Ascain 6, Saint-Cloud 6, Lyon 5, Paris 6),
1 manquée (Paris espaces libres, formule en tableau), 0 valeur fausse retenue ; enveloppes justes à Ascain et
Saint-Cloud (prudentes, limites écrites), partielles à Lyon et Paris. Restent : collecte avec les nouveaux points
d'accès et déploiement de risques-v1 / ppr-detail-v1 (production aujourd'hui sans PPR ni SIS), 4 autres fonctions
Géorisques à corriger, versions du GPU en retard sur les communes (Saint-Cloud), formules en tableau (Paris),
épannelage quand la façade est douteuse (Lyon), npm test complet sous Windows.

## 10. Récapitulatif pour Codex (autonome)
```
LOT URBA-3 — collecte réelle des 6 parcelles exploitée (suite d'URBA-2). Branche urba-1 du site
(worktree C:\Users\maigr\Dev\mimmoza-front-v2-urba), commit après 8ac96a5. Rien poussé / déployé / écrit en base, aucun
appel au modèle. Journal : docs/mon-petit-promoteur/URBA-3-journal.md.

CORRIGÉ
- Enveloppe (_shared/urbanisme/enveloppe.ts) : terrain concave → zoneParEchantillonnage (avant : 0 m² à Ascain) ;
  prospect « (H - a) » / « H/k » : deux lectures calculées, la plus grande SDP retenue, l'autre écrite ; recul selon la
  largeur de chaque voie (reculVoieSelonLargeur) ; petites arêtes entre façades ; SDP null sans hauteur ; hauteur au plan
  → pas de hauteur ; > 3 valeurs → pas de valeur de calcul.
- Lecture des règlements : « Art. UA 9. » (Saint-Cloud), sections « 2.5 - … » / « CHAPITRE 3 - … » (PLU-H Lyon),
  « UG.3.1.1 … » et « ZONE URBAINE GÉNÉRALE (UG) » (Paris), sommaires ignorés, chapitre exact si la zone mère est trop
  longue, lecture par thèmes d'un chapitre trop long (statut pret, selection_thematique, articles non lus listés),
  nombreuses exclusions (largeur de voie, pan coupé, étages, sections de pente, garde-corps), exceptions (règles
  alternatives, dépassements admis, dispositions particulières).
- Géorisques : /api/v1/ppr, /sis, /infosols, /sites_sols_pollues → 404 ; /api/v2/gaspar/ppr → 401 (jeton). Remplacés par
  /api/v1/gaspar/pprn|pprt|pprm (codeInsee / latitude+longitude, fiche /{idGaspar}) et /api/v1/ssp/conclusions_sis|casias.
  risques-v1 et ppr-detail-v1 corrigés (logique.ts testés). NON corrigés : banque-risques-v1, marchand-risques-v1,
  risk-study-v1, risks-refresh-v1 (mêmes points d'accès morts + /api/v1/argiles).
- Cadastre PLM : code_insee=75056|69123|13055 + code_arr ; variante numero sans zéros retirée (400).
- Accents perdus à la source (« Lin?aire ») : retablirAccentsPerdus (lexique fermé) dans reparerEncodage.
- Rejeu : ppr-detail-v1 et risques-v1 rejoués par leur logique ; réponses GPU réparées comme en production.
- Saint-Cloud : urlfic 404 ; règlement en vigueur = saintcloud.fr « 4. Règlement avril 2024 suite à la MS3 » (GPU en retard,
  valeurs UA identiques).

RÉSULTATS (rejeu des réponses réelles) : Ascain 6 règles justes, enveloppe 595 m² / 6 m / 2 niv. ; Saint-Cloud 7 règles
(0 avant), 957 m² / 9 m / 3 niv. ; Lyon UPr1 recul 0, limites 0, hauteur « au plan » ; Paris UG recul 0, limites 0/6/3,
hauteur 15/28 (plafond au plan), espaces libres manqués ; RNU et CC insuffisant.

TESTS : 16 nouveaux (extraits réels) verts ; urbanisme, documents, goldens éteint 17/17 + 11/11 et urbanisme 11/11 sans
régénération ; tsc index.ts 0 ; ESLint 0 nouvelle erreur ; test modifié : gpu-parcelle-v1/logique.test.ts (Q3-10).
Taille copilot-chat 4 997 992 → 5 028 070 octets (seuil 4 000 000 déjà dépassé avant ; limite serveur 5 242 880).

À FAIRE : collecte + rejeu sur le PC (journal § 7), déployer ppr-detail-v1, risques-v1, gpu-parcelle-v1,
servitudes-gpu-v1, plu-reglement-v1, copilot-chat ; corriger les 4 autres fonctions Géorisques ; npm test sous Windows ;
réduire copilot-chat sous 4 Mo.
```
