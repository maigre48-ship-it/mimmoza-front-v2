# PMR-ARTICLES-1 — vérification des citations juridiques de M10 (contrôle PMR) et M19 (pièces du permis)

Date : 18/12/2026. Branche `pmr-articles-1` (base `gh/main` f7e0be04). Périmètre : `supabase/functions/_shared/plans/pmr/`
et `supabase/functions/_shared/permis/` (et leurs tests). Rien d'autre n'a été modifié (géométrie des plans : ESCALIER-1).

## 1. État des lieux

Le lot M10-M19-PERMIS-1 avait cité l'arrêté du 24 décembre 2015 d'après une version de travail (La Gazette) et n'avait pas
vérifié les articles du CCH (recodifiés au 1er juillet 2021) ni ceux du code de l'urbanisme. Chaque citation et chaque valeur
chiffrée de `controlePmr.ts`, `piecesPermis.ts` et `pagesPermis.ts` a été comparée à une source officielle (Légifrance en
priorité ; sinon service-public.gouv.fr, culture.gouv.fr, préfectures, AQC). Paraphrases seulement, aucun long extrait recopié.

Limite : plusieurs pages Légifrance n'ont pu être lues que dans une copie récente (copie datée par l'outil, 2 nov. – 6 déc. 2026).
Les articles R.425-1, R.425-30 et R.423-24 n'ont pas pu être relus directement sur Légifrance (voir statut).

## 2. Tableau de vérification

Statuts : **exact** = conforme au texte en vigueur ; **corrigé** = le code a été modifié ; **précisé** = juste, rendu plus précis ;
**non relu** = cohérent avec une source officielle secondaire, texte de l'article pas relu.

### 2.1 M10 — `controlePmr.ts` (arrêté du 24/12/2015 modifié, Légifrance JORFTEXT000031692481)

| Citation dans le code (avant) | Texte en vigueur vérifié | Source | Statut |
|---|---|---|---|
| Arrêté art. 2 : cheminement ≥ 1,20 m, pente ≤ 5 %, dévers ≤ 2 %, ressaut ≤ 2 cm | identique (ressaut 4 cm si chanfrein, tolérances de pente courtes) | [Légifrance, arrêté](https://www.legifrance.gouv.fr/loda/id/JORFTEXT000031692481) | exact |
| Art. 3 : 5 % des places occupants et 5 % visiteurs, arrondi supérieur, largeur ≥ 3,30 m | identique. **2 % est la règle des ERP**, pas des logements (la valeur « 2 % » évoquée dans la mission n'est pas celle des logements) | Légifrance (idem) ; [avis CNCPH 2016](https://www.info.gouv.fr/upload/media/organization/0001/01/sites_default_files_contenu_piece-jointe_2016_10_avis_cncph_24_06_16_places_stationnement_coproprietes.pdf) | exact (commentaire ajouté) |
| Art. 4 : commandes entre 0,90 et 1,30 m | identique (et à plus de 0,40 m d'un angle rentrant) | Légifrance | exact |
| Art. 5 (renvoi à l'art. 2) : circulations communes ≥ 1,20 m | art. 5 renvoie aux exigences de l'art. 2 | Légifrance | exact |
| Art. 6 : escalier ≥ 1,00 m entre mains courantes, marche ≤ 17 cm, giron ≥ 28 cm | art. 6.1, version du 19/10/2019 (arrêté du 11/10/2019) : identique | [Légifrance, art. 6](https://www.legifrance.gouv.fr/loda/article_lc/LEGIARTI000039239994) | exact |
| Art. 6 cité pour l'obligation d'ascenseur | l'art. 6.2 ne fixe que les caractéristiques (type 2 ou 3, NF EN 81-70) ; l'obligation est au CCH | Légifrance, art. 6 | corrigé (« art. 6.2 (caractéristiques) ») |
| Art. 8 : porte d'entrée du bâtiment 0,90 m (passage utile 0,83 m), ressaut ≤ 2 cm | identique | Légifrance | exact |
| Art. 11 : porte d'entrée du logement 0,90 / 0,83 m ; portes intérieures 0,80 / 0,77 m ; circulations ≥ 0,90 m | identique | Légifrance | exact |
| Art. 13 : unité de vie (cuisine, séjour, chambre, WC, salle d'eau) | identique ; studio : partie de la pièce | Légifrance | exact |
| Art. 13 : chambre = lit 1,40 × 1,90 + cercle 1,50 + **un** passage de 0,90 le long du lit | passages sur les **deux grands côtés** : soit 0,90 m de chaque côté et 1,20 m au petit côté libre, soit 1,20 m de chaque côté et 0,90 m au pied ; demi-tour (Ø 1,50 m, annexe 2) hors lit ; un seul grand côté seulement pour un logement d'une pièce | Légifrance (art. 13) | **corrigé** (valeur et calcul) |
| Art. 13 : salle d'eau, cercle 1,50 m hors équipements et débattement de porte | demi-tour Ø 1,50 m de l'annexe 2, chevauchements limités admis (25 cm sur le débattement de porte, 15 cm sous un lavabo) | Légifrance (art. 13, annexe 2) | précisé (texte ; le contrôle « pièce vide < 1,50 m → non conforme » reste valable) |
| Art. 13 : WC, espace 0,80 × 1,30 m à côté de la cuvette hors débattement de porte | identique | Légifrance | exact |
| « CCH, art. R.162-1 et suivants (décret n° 2019-305) » pour l'ascenseur | **CCH R.162-3** (ex-R.111-5), en vigueur depuis le 1/7/2021 (décret n° 2021-872) : ascenseur dans les parties de bâtiment de **plus de deux étages de logements au-dessus ou au-dessous** du rez-de-chaussée | [Légifrance, CCH R.162-1 à R.162-4](https://www.legifrance.gouv.fr/codes/section_lc/LEGITEXT000006074096/LEGISCTA000043819251/) | corrigé (numéro précis, « ou au-dessous ») |
| Décret n° 2019-305, permis déposés depuis le 1/10/2019 (seuil R+3) | décret du 11 avril 2019 : seuil abaissé de trois à deux étages, demandes de permis déposées à compter du 1er octobre 2019 | [Actu-Juridique](https://www.actu-juridique.fr/civil/immobilier/laccessibilite-des-habitations-est-precisee/) ; [AQC fiche F03](https://qualiteconstruction.com/wp-content/uploads/2024/05/Fiche-Qualite-Reglementaire-F03-Accessibilite-Circulations-Interieures-Communes-AQC.pdf) | exact |
| « loi ELAN : 20 % accessibles (au moins un), les autres évolutifs » | la règle chiffrée est au **CCH R.162-4** I 2° et 3° (ex-R.111-18-2, décret 2019-305 pris pour l'art. 64 de la loi n° 2018-1021) : 20 % (et au moins un) des logements du RDC ou desservis par ascenseur accessibles dès la construction ; les autres logements **desservis par ascenseur** évolutifs | Légifrance CCH R.162-4 ; Actu-Juridique | corrigé (source réglementaire, champ des évolutifs) |
| Arrêté, art. 16 (non cité avant) | logements évolutifs : « travaux simples » (pas de structure, gaines communes, entrées d'air, tableau électrique) | Légifrance | ajouté à la citation |
| Arrêté pris pour les « R.162-1 à R.162-7 » | l'art. 1 de l'arrêté vise encore les anciens R.111-18 et suivants (non mis à jour) ; l'AQC le rattache aux R.162-1 à R.162-7 | Légifrance ; [AQC fiche F01](https://qualiteconstruction.com/wp-content/uploads/2024/05/Fiche-Qualite-Reglementaire-F01-Accessibilite-Cheminements-Places-Stationnement-AQC.pdf) | information (rien à corriger) |

### 2.2 M19 — `piecesPermis.ts` / `pagesPermis.ts` (code de l'urbanisme, loi n° 77-2)

| Citation dans le code (avant) | Texte en vigueur vérifié | Source | Statut |
|---|---|---|---|
| R.431-2 : architecte au-delà de 150 m², « facultatif pour une personne physique » | R.431-2 a) : dispense pour la personne physique (et l'exploitation agricole) qui construit **pour elle-même** une construction non agricole ≤ 150 m² de surface de plancher | [Légifrance, R.431-1 s.](https://www.legifrance.gouv.fr/codes/id/LEGISCTA000006143424) ; [service-public F1986](https://www.service-public.gouv.fr/particuliers/vosdroits/F1986) | précisé (« pour elle-même ») |
| Loi n° 77-2, art. 3 et 4 : personne morale → architecte toujours | art. 3 : recours obligatoire ; art. 4 : dispenses. Les personnes morales, **hors exploitations agricoles**, y recourent toujours | [Pas-de-Calais, fiche Club ADS 2017](https://www.pas-de-calais.gouv.fr/content/download/29746/198768/file/note%20MA%20%20recours%20%C3%A0%20un%20architecte.pdf) ; service-public F1986 | précisé (exception agricole) |
| R.431-7 a) plan de situation | R.431-7 a) plan situant le terrain ; b) projet architectural | Légifrance | exact |
| R.431-8 notice ; R.431-9 plan de masse | identiques | Légifrance | exact |
| R.431-10 a) façades et toitures, b) coupe, c) insertion, d) photographies | identiques | Légifrance | exact |
| R.431-14 « notice en abords de MH ou en site » | matériaux et modalités d'exécution : immeuble inscrit MH, SPR, abords des MH, **site classé** (le site inscrit n'est pas visé) | Légifrance | corrigé (texte de la notice et commentaire) |
| R.431-16 (PC16-1, attestation RE2020) | **R.431-16 j)** : attestation de prise en compte des exigences de performance énergétique et environnementale (renvoi au CCH R.122-24-1) ; version du 17/04/2026 | [Légifrance, R.431-16](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000044390575/) | corrigé (« R.431-16 j) ») |
| R.431-16 f) étude préalable PPR | f) : attestation de l'architecte ou d'un expert que l'étude imposée par un PPR a été faite et prise en compte | Légifrance, R.431-16 | exact |
| R.425-1 (accord de l'ABF en abords) | accord de l'ABF en abords (et en SPR) confirmé par le ministère de la Culture ; texte de R.425-1 non relu | [culture.gouv.fr, abords](https://www.culture.gouv.fr/Thematiques/Monuments-Sites/Interventions-demarches/Realiser-des-travaux-en-abords-d-un-monument-historique) ; [fiche espace protégé](https://www.culture.gouv.fr/Media/medias-creation-rapide/fiche-pratique-demande-autorisation-d-urbanisme-en-espace-protege.pdf) | non relu (contenu exact) |
| R.425-30 (site inscrit) | avis simple de l'ABF en site inscrit (accord seulement pour démolir, R.425-18) | [DDTM Eure, fiche 05](https://www.eure.gouv.fr/contenu/telechargement/45022/287660/file/ESSENTIEL_URBANISME_05+Site+inscrit+et+site+class%C3%A9.pdf) | non relu (contenu exact) |
| R.423-24 (délai majoré) | R.423-24 (lettre c) : délai majoré d'un mois en SPR ou en abords (PC : 4 mois au lieu de 3) ; **site classé : R.423-31 (8 mois)** | [culture.gouv.fr, mallette ABF](https://www.culture.gouv.fr/fr/Media/Medias-creation-rapide/MaletteABFv6.pdf) ; [UDAP 38, 2025](https://www.culture.gouv.fr/Media/medias-creation-rapide/fiches_delais-d-instruction_udap38_code-de-lurbanisme-et-patrimoine_01-2025.pdf) | précisé (site classé ajouté) |
| (absent) site classé | autorisation spéciale du ministre (code de l'environnement, L.341-10) | DDTM Eure ; fiche Culture | ajouté |
| R.111-22 (surface de plancher) | définition de la surface de plancher | (numéro usuel, non relu) | non relu |
| Art. 3 de l'arrêté : 5 % de places adaptées (notice) | identique | Légifrance (arrêté) | exact |
| PC39 / PC40 réservées aux ERP | dossier spécifique ERP (accessibilité / sécurité, cerfa 13824) | [APIJ, cerfa 13824](https://www.apij.justice.fr/fichier/c_ressource/18679/riv_pc_arc_00_ens_to_pe_pc39.40.1_0_0_cerfa_13824.04.1.pdf) (intitulé) | exact |
| Attestation d'accessibilité à l'achèvement | exigée à l'achèvement, pas au dépôt | [DDT Haut-Rhin, 2023](https://www.haut-rhin.gouv.fr/index.php/contenu/telechargement/42318/293318/file/Les%20attestations.pdf) | exact |
| Cerfa n° 13409 | « Demande de permis de construire comprenant ou non des démolitions », 13409*17 | [service-public R20835](https://www.service-public.gouv.fr/particuliers/vosdroits/R20835) | exact |
| Lien Légifrance `LEGISCTA000006188190` | lien non résolu ; section R.431-1 s. = `LEGISCTA000006143424` | Légifrance | corrigé |
| `pagesPermis.ts` | aucune citation juridique (mise en page, PC3) | — | rien à corriger |

## 3. Blocs modifiés (AVANT / APRÈS, résumés)

`controlePmr.ts`
- AVANT `article: 'CCH, art. R.162-1 et suivants (décret n° 2019-305) ; arrêté…, art. 6'` / exigence « au-dessus du
  rez-de-chaussée » → APRÈS `'CCH, art. R.162-3 (ex-R.111-5 ; seuil du décret n° 2019-305, permis déposés depuis le
  1er octobre 2019) ; arrêté…, art. 6.2 (caractéristiques)'` / « au-dessus ou au-dessous du rez-de-chaussée ».
- AVANT `article: 'arrêté…, art. 13 ; loi ELAN (20 % …)'` → APRÈS `'CCH, art. R.162-4 (ex-R.111-18-2 ; décret n° 2019-305
  pris pour l'art. 64 de la loi ELAN) ; arrêté…, art. 13 et 16'` ; exigence : évolutifs = autres logements desservis par ascenseur.
- AVANT `chambreAccueilleLitEtCercle` : trois placements avec un passage de 0,90 m d'un seul côté → APRÈS : lit tête au mur,
  passages 0,90/0,90/1,20 ou 1,20/1,20/0,90, cercle de 1,50 m hors lit (pouvant empiéter sur les passages), deux orientations ;
  calcul exact (la distance au lit est convexe : seuls les sommets sont examinés).
- Textes « exigence » de la chambre et de la salle d'eau ; note de l'ascenseur (sous-sol non compté) ; commentaire « 2 % = ERP ».

`piecesPermis.ts`
- PC16-1 : `article: 'R.431-16'` → `'R.431-16 j)'`.
- Notice : « en secteur protégé … (art. R.431-14) » → « en abords de monument historique, en SPR ou en site classé … (art. R.431-14) ».
- Secteur protégé : ajout du site classé (L.341-10 env., R.423-31, 8 mois) ; « délai majoré d'un mois en abords et en SPR (R.423-24) ».
- Architecte : « personne physique qui construit pour elle-même » ; « seules les exploitations agricoles y échappent ».
- Source Légifrance : lien de la section corrigé.

## 4. Effet sur les résultats

Une seule valeur change un résultat de contrôle : la **chambre**. Sur la proposition d'essai (plans M08), les chambres de
2,75 × 4,20 m passent de « conforme » à **« non conforme »** (A02, B02, C01) : 2,75 m ne logent pas 0,90 + 1,40 + 0,90 = 3,20 m.
Dimensions minimales désormais : 3,20 × 3,40 m (cercle au pied) ou 2,80 × 4,10 m (variante 1,20 m sur les côtés).
M10 est derrière l'interrupteur `COPILOT_MISSION_M10_PMR` (éteint) : rien de visible tant qu'il n'est pas allumé.

## 5. Tests

- Nouveau : `supabase/functions/_shared/plans/pmr/pmr-articles-1.test.ts` (4 tests : chambre, proposition d'essai,
  citations M10, citations M19).
- **À VALIDER PAR ALBÉ** (commit séparé) : `controlePmr.test.ts`, `chambreAccueilleLitEtCercle(2.75, 4.2)` attendu `false`
  au lieu de `true` (art. 13).
- Fonctions (pmr, permis, mission-plans-v1) : 32/32. `npm test` : 2756 / 2740 / 0 (16 ignorés). `npx tsc -b` : 0.
- `node scripts/preparer-deploiement.mjs mission-plans-v1` : `copie 40 fichiers, 304378 octets`. copilot-chat non touché.

## 6. Décisions pour Albé

1. Valider le changement de la règle de la chambre (commit « À VALIDER PAR ALBÉ »).
2. Les plans de principe M08 dessinent des chambres de 2,75 m de large : pour que les logements accessibles passent, il faut
   au moins une chambre de 3,20 × 3,40 m (ou 2,80 × 4,10 m) — lot de géométrie à part (pas dans ce périmètre).
3. Étages de logements en sous-sol : R.162-3 les compte (« au-dessus ou au-dessous ») ; le contrôle ne compte que les étages
   au-dessus (note affichée). À traiter si Mimmoza dessine un jour des logements en sous-sol.
4. Relire sur Légifrance, à l'occasion, R.425-1, R.425-30, R.423-24 et R.111-22 (contenu confirmé par des sources officielles
   secondaires, texte non relu ici).
