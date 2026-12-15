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
