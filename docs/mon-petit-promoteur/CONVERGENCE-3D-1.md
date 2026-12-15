# CONVERGENCE-3D-1 — une seule 3D visible : la maquette de la visite (15/12/2026)

Branche `convergence-3d-1`, base `origin/main` = `20df0711` (production, MEP 35). Côté SITE uniquement : aucune fonction
Edge, aucun fichier de `supabase/functions/copilot-chat/**`, aucune migration appliquée, aucune écriture Supabase, aucun
paquet npm ajouté, aucun golden régénéré, aucun test existant modifié.

## 1. Les deux 3D aujourd'hui

| | Maquette 3D de la visite | MimmozIA Studio |
|---|---|---|
| Où | `/maquette-3d`, `/maquette-3d/<plan>`, `/visite/<id>?vue=maquette` (src/lib/maquette3d, src/spaces/visite) | `/studio/` embarqué (StudioIntegre), onglet « mimmoza-studio » |
| Ce qu'on y voit | plan → maquette (murs, ouvertures, pièces, escaliers), intérieur meublé, finitions, extérieur/jardin, parcelle(s), vue BIM | scène à plots R+1, métriques, volume d'étude |
| Rendus | « Images & film pro » : export `.glb` « mimmozia.maquette-glb » → `fiche.maquette_architecte` → machine de rendu / Unreal | moteur de rendu (images, film, Unreal) |
| Décision d'Albé | **seul espace 3D visible** | **moteur caché** (rendus à partir du `.glb`) |

## 2. Reprise du code de la copie de travail

Source : `refs/p/mep34/copie-travail` = `ce4c5285` (photo du PC d'Albé), parent `97386647` (vieille base, ancêtre de main).
Pour chaque fichier, trois versions comparées (97386647 / photo / main) : **main n'a modifié aucun des fichiers repris depuis
97386647**, la fusion à trois voies se réduit donc à prendre la photo (aucun correctif de main perdu).

### Repris (commit `e0ea12f7`)
- `src/lib/maquette3d/**` : architecture, depuisPlan (escaliers du plan), escaliersPlan (lecture-site-3 : volées liées,
  demi-tournant…), exterieur / exterieur3d / jardinAuto / jardinSuitParcelle, modele, parcelle, placementParcelle,
  referenceCadastrale, scene, toitsNiveaux ; nouveaux : rechercheParcelles, unionParcelles (assiette de plusieurs
  parcelles), tests cadrageVue, escaliersLectureSite3, parcellesMultiples, placementParcelle, sousSol, toitsNiveaux ;
  fixtures `__fixtures__/lecture-site-3/*`.
- `src/spaces/visite/**` : ChoixParcelle, EncartParcelles (nouveau), PanneauExterieur, VisiteMaquette3D, visiteMaquette3D.css.

### Laissés (et pourquoi)
- **Vues « cuisine » / « salle de bains » de la maquette fidèle** : `src/lib/studio/catalogueVues.ts`,
  `src/lib/studio/commandeProMaquette.ts` (+ test), `src/spaces/promoteur/shared/echangeStudio/mimmozaProjetV2.ts`,
  `supabase/functions/_shared/rendu/commandeImage.ts`, `supabase/migrations_a_decider/20261214170000_studio_image_vues_cuisine_sdb*.sql`.
  Lot indissociable : `mimmozaProjetV2.ts` est une COPIE du Studio sous empreinte (test « copies du Studio : chaque fichier a
  l'empreinte du manifeste » rouge si on la touche seule) ; le site proposerait des vues que le serveur en production refuse
  (« Vue non proposée : cuisine ») tant que `commandeImage.validerDemande` et la migration ne sont pas déployés. À reprendre
  ensemble : Studio (`src/core/echange/mimmozaProjetV2.ts` + manifeste), fonction `commande-image-v1`, migration (éditeur SQL,
  avant le redéploiement), puis le site.
- `maquetteArchitecte.ts`, `suiviTravailRendu.ts` : identiques dans la photo et dans main (rien à reprendre).
- Hors périmètre (autres conversations) : banque*, billing / Stripe, JetonsPage / AbonnementPage / ApiKeysPage, goldens
  copilot-chat, `supabase/config.toml`, `supabase/functions/copilot-chat/**`, `supabase/functions/_shared/finance/**`,
  `_shared/marche/**` (ecln, prixNeuf), `_shared/texte/consignesFormat.ts`, exports dossier banque, Risques,
  migration `20261212030000_jetons_annuels_mensualises*`.

## 3. Pont « Mimmoza dessine » (`src/lib/maquette3d/planPropose.ts`)

`proposerPlan(entrée)` → `{ plan, maquette, logements, bilan, constats, mention }`.

**Entrée** : parcelle (GeoJSON WGS84 Feature/Polygon/MultiPolygon, ou contour en mètres), règles
(`hauteur_max_m`, `point_mesure` égout/faîtage/acrotère, `niveaux_max`, `emprise_sol_max_pct`, `recul_voie_m`,
`recul_limites_m`, `pleine_terre_min_pct`, `mixite_sociale_pct`), programme (`nb_logements`, `typologies`, `niveaux`, `nb_lls`).
Adaptateurs dans `convergence.ts` : `entreeDepuisConception` (agent_conceptions : RegleConception, ProgrammeConception,
ParcelleConception — point de mesure lu dans `mesure_retenue` / texte cité / mesures par secteur ; formule « H/2 min 3 m »)
et `entreeDepuisPreparation` (studio_preparations relue : PreparationStockee). Une assiette en MultiPolygon est réunie
par `unionParcelles` (maquetteProposee.ts) avant la proposition.

**Sortie** : un plan `mimmoza.plan-reconnu/1` (`origine: "proposition-mimmoza"`, `mention`) : niveaux, murs (façades 30 cm,
refends 20 cm, cloisons 10 cm), ouvertures rattachées aux murs (portes de cage, portes intérieures, fenêtres, baies),
pièces, escalier ; construit par **depuisPlan.ts tel quel**, puis : titres des pièces (« Chambre 1 · A01 (T4, LLS) »),
dalles par plot, escaliers des étages au-dessus de R+1, `parcelle_m` (jardin et parcelle de la maquette), avertissement.

**Méthode (simple et dite dans les constats)** :
- niveaux = hauteur ÷ 2,80 m (égout ; faîtage − 3 m de comble ; acrotère − 0,5 m ; point inconnu → lu comme l'égout) ;
- plots de 12 m de profondeur, cage d'escalier centrale de 3 m (volée droite 1,20 × 4,40 m), jusqu'à 4 logements par palier
  (traversant d'un côté, avant/arrière de l'autre) ; largeurs communes à tous les niveaux d'un plot ;
- logements par typologie : séjour/cuisine, chambres (T−1), entrée/dégagement, salle d'eau ; surfaces MESURÉES ;
- pose : rectangles entièrement dans la parcelle, à la distance de recul de toutes les limites (côté voie inconnu → le plus
  grand recul partout), orientations tirées des côtés de la parcelle, disposition la plus éloignée des limites ;
- emprise ≤ règle ; pleine terre contrôlée sur le non-bâti (voirie et stationnement non dessinés) ; programme trop grand →
  logements retirés, les plus petits d'abord, et c'est écrit ;
- LLS : nombre donné, sinon part de mixité arrondie au-dessus, répartis.

**Ascain** (assiette AI0001 + AI0002, 2 349 m², géométrie synthétique de même surface — le contour réel n'est pas dans le
dépôt) : R+1, 2 plots, 12 logements (3 T2, 6 T3, 3 T4) dont 7 LLS, emprise 572 m² = 24,4 % (≤ 40 %), 75,6 % non bâti
(≥ 35 % de pleine terre possible), recul mini mesuré 8,1 m (3 m exigés), 859 m² mesurés, 64 pièces, 217 meubles posés.
Captures : `/mnt/user-data/outputs/convergence-3d/` (ensemble, RDC, R+1 avec trémie et garde-corps, panneau Images & film pro).

**Limites** : plots rectangulaires seulement (pas de L, pas de bâtiment sur rue imposé) ; côté voie, prospects entre
bâtiments (4 m fixes), stationnement, locaux communs, PMR détaillée, structure non étudiés ; surfaces au nu approché ;
logements mono-orientés 6 m de profondeur → entrée/dégagement assez long ; T4 traversant large (12 m de profondeur) ;
la proposition est gardée sur l'appareil (planLocal, 5 dernières), pas en base.

## 4. Reroutage (interrupteur `CONVERGENCE_3D_SITE_ACTIF`, `src/lib/maquette3d/convergence.ts`, **false**)

false = aucun point d'entrée rerouté (le chemin d'avant est exécuté tel quel ; les nouveaux modules sont chargés à la demande).

| Point d'entrée | AVANT | APRÈS (interrupteur allumé) |
|---|---|---|
| Conception › « Laisser Mimmoza proposer » (PanneauConception) | choix de voie + Atelier Studio | choix de voie (inchangé) + **plan proposé → /maquette-3d/<id>** meublée |
| Conception › « Déposer le plan » (PDF) | dépôt bucket + Atelier Studio | dépôt bucket (inchangé) + **lecture sur l'appareil → /maquette-3d** ; PNG/JPG → Studio (lecture serveur) |
| Conception › « Déposer le plan » (DXF) | refusé (PDF/PNG/JPG) | **/maquette-3d** directement (le bucket n'accepte pas le DXF) |
| Conception › « Dessiner dans l'Atelier » | Studio | **inchangé** (pas d'outil de dessin côté maquette, voir VIS-25) |
| Conception › Film / Visite 360° d'une version (voie « auto ») | travail Studio | **/maquette-3d/<id>?panneau=pro** (Images & film pro, export .glb) ; autres voies : inchangé |
| Dossier 3D › « Ouvrir la 3D préparée » (PreparationStudioSection) | Studio (voirEn3D) | **« Ouvrir la maquette 3D »** : proposition depuis la 3D préparée |
| « Ouvrir mon projet en 3D » (fin de mission, EVENEMENT_OUVRIR_PROJET_3D) | préparation serveur + Studio | préparation serveur (inchangée) + **maquette proposée** |
| Parcours étape 3 « Volume 3D » (`dimensions`, `studio-batiment`), étapes `studio-interieur` / `studio-exterieur` | Espace 3D / Studio | **maquette proposée** (événement EVENEMENT_OUVRIR_MAQUETTE_3D → MimmozIAPage) |
| Parcours feuilles `feuille-image` / `feuille-film` / `feuille-visite` | FilmVisitePanel (Studio) | **maquette `?panneau=pro`** |
| « Voir le récapitulatif dans l'Espace 3D » (carte parcours) | workspace Espace 3D | **« Voir la maquette 3D »** |
| « Concevoir ce terrain » (SuiteConception) | message au chat (mission + devis) | **inchangé** (aucune 3D ouverte) |
| « Choisir comment obtenir le plan » (CarteConceptionPrete) | ouvre l'onglet Conception | **inchangé** (l'onglet est rerouté, voir plus haut) |
| Non reroutés (à décider) | CarteModeleBatiment « Voir dans Studio », CarteCommandeStudio « Ouvrir le Studio », MissionPreparation3DPanel, VolumeParcelleSection « Voir en 3D », « Rouvrir dans l'Atelier », commandes Studio du chat (variantes, plans) | Studio |

Nouveau sans effet tant que rien ne l'utilise : `VueMaquette3D.panneauInitial`, `/maquette-3d/<id>?panneau=pro`,
surtitre « Proposition indicative Mimmoza » pour un plan `proposition-mimmoza.json`, `CarteParcours.libelleDetail`.

## 5. Changements serveur nécessaires (agent suivant — copilot-chat, non touché ici)
1. **Libellés** quand l'interrupteur sera allumé : `agent/studio.ts` (l. ~2287 « Bouton « Ouvrir la 3D préparée » dans le Dossier 3D »),
   `agent/outils.ts` (~257), `agent/capacite.ts` (~369), `agent/mission.ts` (~2219) → « Ouvrir la maquette 3D » ; éviter
   « Studio » dans les phrases à l'utilisateur. Idéalement un drapeau serveur `CONVERGENCE_3D` aligné sur celui du site.
2. **Carte** : après `studio_preparer_3d` ou une conception terminée, renvoyer une carte `maquette_3d`
   `{ type: "maquette_3d", preparation_id | conception_id, libelle: "Ouvrir la maquette 3D" }` ; le site l'ouvre par
   EVENEMENT_OUVRIR_MAQUETTE_3D (déjà écouté par MimmozIAPage).
3. **Variantes / commandes Studio** (`studio_commande generer-variantes`, plans) : à reformuler sans « Studio ouvert » (le Studio
   devient caché) — ou à rebrancher sur la maquette ; non traité.
4. **Vues cuisine / salle de bains** : lot « maquette fidèle » (§2, laissés).
5. (Option) **Mimmoza dessine côté serveur** : le module est pur (Deno-compatible avec imports `.ts`) ; le copilot pourrait
   calculer la proposition et l'enregistrer comme maquette du compte (`sauvegardeServeur`, clé `plan:<id>`) pour l'avoir sur
   tous les appareils.

## 6. Migrations
Aucune créée, aucune appliquée. `20261214170000_studio_image_vues_cuisine_sdb` reste dans la photo, non reprise (§2).

## 7. Vérifications (machine 2 cœurs)
- `npx tsc -b` : 0 erreur (interrupteur éteint ET allumé, vérifié en basculant la constante puis en la remettant).
- `npx vite build` : OK (proposition chargée à la demande : chunk `maquetteProposee` 16,9 kB, 7,3 kB gzip).
- `npm test` : 2 496 tests / 2 480 verts / 0 rouge / 16 ignorés (production MEP 35 : 2 411 / 2 395 / 0 ; +62 tests repris de la
  copie de travail, +23 nouveaux : planPropose 15, convergence 8).
- ESLint sur les fichiers nouveaux : propre ; fichiers touchés : seulement des erreurs déjà présentes sur main.
- Capture Chromium sans interface (`google-chrome` + Playwright, build avec URL Supabase factice) : maquette Ascain RDC, R+1,
  panneau Images & film pro — `/mnt/user-data/outputs/convergence-3d/`.

## 8. Décisions pour Albé
1. Allumer `CONVERGENCE_3D_SITE_ACTIF` (site) — après les libellés serveur (§5.1) pour que le chat ne parle plus du Studio.
2. Voie « dessin de l'emprise » : garder l'Atelier du Studio en attendant VIS-25 (dessin libre dans la maquette), ou la masquer ?
3. Points non reroutés (§4, dernière ligne) : les basculer aussi, ou les garder pour les usages « variantes / plans d'architecte » ?
4. Hypothèses de la proposition à valider : hauteur d'étage 2,80 m, plots de 12 m, cage centrale, 4 m entre bâtiments,
   recul uniforme (côté voie inconnu), répartition 25/50/25 % T2/T3/T4 si typologies absentes, LLS arrondis au-dessus.
5. Lot « maquette fidèle » (cuisine / salle de bains) : à planifier avec la migration 20261214170000 et commande-image-v1.
6. Proposition gardée sur l'appareil seulement : faut-il l'enregistrer dans le compte (§5.5) ?

---

## CONVERGENCE-3D-2 — corrections de « Mimmoza dessine » (15/12/2026)

Branche `convergence-3d-2` (depuis `convergence-3d-1` = `66511e43`, base `20df0711`). Côté SITE uniquement : `src/lib/maquette3d/planPropose.ts`,
`src/lib/maquette3d/modele.ts`, `src/spaces/visite/VisiteMaquette3D.tsx`, tests. Aucun fichier `supabase/`, aucune migration,
aucun paquet npm. Tests existants modifiés uniquement dans le commit « À VALIDER PAR ALBÉ : … » (7 → 8 LLS).

### 1. Mixité sociale : 8 LLS à Ascain (et non 7)
- Cause : le nombre de LLS du programme (« 12 logements dont 7 LLS », lu dans le libellé du chat) **remplaçait** la règle
  du PLU. Or l'art. UC 2 impose 60 % **arrondi à l'entier supérieur** : 60 % × 12 = 7,2 → **8** (validé par le chat de
  production et par Albé).
- Correction : `llsMinimumMixite(n, pct)` (exportée) = plafond avec tolérance flottante (60 % de 10 = 6 reste 6 ;
  0,7 × 10 = 7,000000000000001 reste 7). Le PLU est un **minimum** : LLS retenus = max(programme, minimum PLU), plafonnés au
  nombre de logements ; un programme sous le minimum est relevé et c'est dit.

| | AVANT | APRÈS |
|---|---|---|
| Ascain (programme « dont 7 LLS », mixité 60 %) | 7 LLS | **8 LLS** — constat « Mixité sociale : 7 LLS au programme, sous le minimum du PLU (60 % de 12 = 7,2, arrondi à l'entier supérieur : 8) : 8 LLS retenus. » |
| Programme sans nombre de LLS | 8 (déjà arrondi au-dessus) | 8 |
| Programme plus social (10) | 10 | 10 (gardé) |

### 2. Hypothèses validées par Albé le 15/12
- **Hauteur d'étage de référence 2,70 m** : constante unique `HAUTEUR_ETAGE_REFERENCE_M = 2.7` (remplace `HAUTEUR_ETAGE_M = 2.8`) —
  niveaux permis, altitudes des niveaux, hauteur à l'égout du bilan, nombre de marches (15). Constantes nommées aussi pour
  `COMBLE_FAITAGE_M = 3` et `ACROTERE_M = 0,5`.
- **Combles non chiffrés** (ni surface ni logement) : dit dans la phrase de hauteur au faîtage et dans les constats
  (« Hypothèses validées par Albé le 15/12/2026 : hauteur d'étage de référence 2,70 m ; combles non chiffrés »).

| | AVANT | APRÈS |
|---|---|---|
| Ascain, 7 m à l'égout | 2 niveaux de 2,80 m, égout à 5,60 m | 2 niveaux de **2,70 m**, égout à **5,40 m** |
| 8,10 m à l'égout | 2 niveaux | **3 niveaux** (R+2) |

### 3. Surfaces : « 859 m² mesurés » contre « 991,5 m² habitables »
- **Explication de l'écart** : 991,5 = 859 (pièces des 12 logements) + **4 × 33 m²** (hall d'entrée et palier de chacun des 2
  bâtiments, 3 × 12 m de cage). Le panneau « Pièces » de la maquette additionnait toutes les pièces non extérieures, cage
  d'escalier commune comprise ; le constat ne comptait que les logements. Ni l'un ni l'autre n'était une SDP. Les entrées
  et dégagements des logements sont bien de la surface habitable (et le restent).
- **Correction** :
  - pièces dessinées **au nu intérieur des murs** (demi-épaisseur réelle de chaque mur : façade 15 cm, refend 10 cm,
    cloison 5 cm ; avant : 10 cm partout) ;
  - halls et paliers nommés « Hall commun » / « Palier commun » ; `modele.ts` : `estPartieCommune` (hall, palier,
    circulation, couloir, cage d'escalier… **marqués « commun »**, plateaux « non affectés ») et `surfacePartiesCommunes` ;
    `surfaceHabitable` les exclut (un « Hall » de maison et une « salle commune » restent habitables) ;
  - bilan nommé : `shab_m2` (SHAB = pièces des logements hors murs, sans hall ni palier), `parties_communes_m2`,
    `plateaux_libres_m2`, `surface_pieces_m2` (= somme des trois), `sdp_approchee_m2` (nu intérieur des façades, trémies
    déduites, avant les autres déductions de l'art. R.111-22), `hauteur_etage_m` ;
  - panneau Pièces : « X m² habitables » = la SHAB du bilan (parties communes au survol), et par niveau
    « Rez-de-chaussée · 426,9 m² (+ 98,3 m² communs) ».

| Ascain | AVANT | APRÈS |
|---|---|---|
| Constat | « 12 logements, 859 m² mesurés sur le dessin » | « 12 logements : surface habitable 855 m² (pièces des logements au nu intérieur des murs, entrées et dégagements compris), hors 197 m² de halls et paliers communs ; surface de plancher approchée 1095 m² » |
| Panneau Pièces (maquette) | 991,5 m² habitables (64 pièces, cages comprises) | **854,6 m² habitables** (78 pièces), 196,6 m² communs à part |
| SHAB bilan = maquette | 859 ≠ 991,5 | 855 = 854,6 (arrondi) — vérifié par test |

### 4. Entrées / dégagements : 22 m² → 8 à 12 % du logement
- Cause : avec 3 ou 4 logements par palier, les grands logements étaient **mono-orientés, 6 m de profondeur** ; les chambres
  côte à côte sur la façade imposaient un couloir de 2 m de profondeur sur toute la largeur : 21,96 m² dans un T4 de 79 m²
  (27,8 %) et un T3 de 80 m² (27,5 %) ; entrée des traversants 14 à 17 %.
- Correction (logements **traversants**, découpe différente) : **deux logements traversants par palier** (un de chaque
  côté de la cage ; plus de logements mono-orientés). Découpe d'un traversant (12 m) : séjour en façade avant (4,40 m,
  baie + fenêtre de pignon), cœur de 2 m (cuisine ouverte sur le séjour + salle d'eau 2,40 m), **entrée / dégagement de
  1,20 m** le long des chambres (porte de cage, portes cuisine, salle d'eau, chambres), chambres en façade arrière (4,40 m).
  Studio (T1) : séjour, et au fond une entrée proportionnée (≈ 0,38 × largeur) et la salle d'eau. Part du dégagement
  ≈ 1,2 / 12 = 10 % quelle que soit la largeur. La volée de la cage (15 marches, giron 0,27 m) s'arrête avant les portes
  palières.
- Test : pour **chaque logement** de 4 programmes (Ascain ; T1 à T5 ; 7 logements avec plateau libre ; R+2 de 9 logements),
  entrée / dégagement entre `PART_DEGAGEMENT_MIN` = 8 % et `PART_DEGAGEMENT_MAX` = 12 %, chambres ≥ 9 m².

| Ascain | AVANT | APRÈS |
|---|---|---|
| Implantation | 2 bâtiments, 3 logements par palier (2 mono-orientés + 1 traversant) | **3 bâtiments**, 2 traversants par palier |
| Entrée / dégagement T4 | 21,96 m² / 79,1 m² = 27,8 % | **9,3 m² / 95,3 m² = 9,8 %** |
| Entrée / dégagement T3 | 21,96 m² / 79,9 m² = 27,5 % | **6,1 m² / 62,7 m² = 9,7 %** |
| Entrée T2 | 7,0 m² / 48,5 m² = 14,4 % | **4,7 m² / 48,3 m² = 9,7 %** |
| Emprise | 572 m² = 24,4 % | 605 m² = 25,8 % (≤ 40 %) |
| Recul mini mesuré | 8,1 m | 5,8 m (3 m exigés) |
| Pièces / meubles posés | 64 / 217 | 78 / 252 |

**Limites (restent)** : une cage de 3 × 12 m pour 2 logements pèse lourd (≈ 33 m² par niveau et par bâtiment : 197 m² de
parties communes pour 855 m² de SHAB, 23 %) ; la largeur d'un côté de cage est commune à tous les niveaux, donc un T3 posé
au-dessus d'un T4 hérite de sa largeur (B11 : T3 de 95,7 m², chambres de 17,5 m²), et les traversants sont plus grands que
les surfaces visées (T4 95 m² pour 82, T5 ≈ 135 m² pour 100) ; 2 logements par palier → plus de bâtiments qu'avant pour un
programme dense (capacité moindre sur les petites parcelles, le programme est alors réduit et c'est dit) ; salle d'eau
sans fenêtre (VMC) ; pas de WC séparé ni de placards dessinés.

### Vérifications (2 cœurs, un à un)
- `npx tsc -b` : 0 erreur. `npx vite build` : OK (chunk `maquetteProposee` 17,7 kB, 7,8 kB gzip).
- `npm test` : **2 508 tests / 2 492 verts / 0 rouge / 16 ignorés** (convergence-3d-1 : 2 496 / 2 480 / 0 ; +12 tests
  `planPropose.convergence2.test.ts`). Tests ciblés `src/lib/maquette3d/*.test.ts` : 236 / 231 verts / 0 rouge / 5 ignorés.
- Captures Chromium (build avec URL Supabase factice) : `/mnt/user-data/outputs/convergence-3d-2/` — ensemble, RDC, R+1
  (trémies), plan 2D du RDC (dégagements), panneau Images & film pro ; `ascain-bilan.json`, `ascain-plan-propose.json`.

### Commits
- `99ee33ba` code + nouveaux tests ; `d0f0130c` **À VALIDER PAR ALBÉ** (tests Ascain et fixture : 8 LLS) ; `aaa41215` panneau
  Pièces ; journal (ce commit).
