# PARCOURS-PONT-1 — journal : pont mission → projet (Project Core) → moteur → bilan

Agent PARCOURS-PONT-1, 09/12/2026. Branche `parcours-pont-1` depuis `mpp-integration-18` (4c572b59). Travail dans une copie
`/tmp` (clone partagé, extraction partielle) ; aucun fichier du dossier principal modifié, aucune branche existante touchée,
aucune base, aucun déploiement, aucun appel au modèle, **aucune dépense**. Studio lu seulement (`mimmozia-studio`
`mpp-integration-16` : `services/moteur/src/contrat.ts`, `parametres.ts`, `execution.ts`, `src/core/bim/chiffrage/contrat.ts`,
`src/core/projectGraph/**`). Le journal de PARCOURS-MOTEUR-1 n'existait pas encore : contrat lu dans `services/moteur`.

Source du besoin : `_mimmoza-agents/parcours-complet-1/PARCOURS-COMPLET-1.md`, rupture 1 (« rien ne relie la mission à la
3D : ni `agent_conceptions` ni le Project Core ne sont alimentés »), lots **PC-D** (pont mission → conception / Project Core)
et **PC-G** (DPGF → bilan).

## 1. Livrables

| Fichier | Rôle |
|---|---|
| `supabase/functions/_shared/projet/pontMission.ts` | module PUR (aucun réseau, aucune base, aucune horloge) |
| `supabase/functions/_shared/projet/pontMission.test.ts` | 8 tests nouveaux |
| `supabase/functions/_shared/projet/__fixtures__/parcours-complet-1/*.json` | sorties RÉELLES de l'essai, copiées telles quelles : `mission-ascain-AP0350.json`, `mission-ascain-AP0350-repli-ecln.json` (prix du neuf ECLN **simulé** par l'essai, dit dans la source), `mission-ascain-AI0002.json`, `moteur-ascain.json` |

Aucune migration. Aucun fichier existant modifié.

## 2. Carte des données

### 2.1 Ce que la mission produit réellement (`donnees` des modules, `mission-carte-reels.ts`)

| Module | Données structurées gardées (`ContexteExecution.livres`) | Ce qui N'EST PAS gardé |
|---|---|---|
| M01 parcelle | `idu, lat, lng, code_insee, contenance_m2, commune, adresse` (+ `bati`, `terrain_bati`) | contour (géométrie), voisines |
| M03 urbanisme | `statut_global, zone, sdp_brute_m2, enveloppe_statut, niveaux, emprise_max_m2, surface_terrain_m2, limites[] (texte), manquants[] (texte)` | **les règles une à une** (hauteur, emprise %, reculs, pleine terre, stationnement — présentes dans la synthèse, ex. Ascain UC : 7 m, 40 %, reculs 20/5/10, 3 m, 35 %, 2 pl./lgt), type de document (PLU/PLUi), hauteur retenue |
| M04 risques | **aucune** (blocs seulement) | faits Géorisques |
| M05 marché | `prixNeufM2, refPrixNeuf, transactionsNeuf` | prix de l'ancien, segments |
| M06 programme | `sdp_m2, shab_m2, logements` (+ `terrain_bati`, `plafond_theorique`) | hypothèses (recalculables : ratio 0,85 [H], 62 m² [H]) |
| M13 bilan | `charge_fonciere_admissible_eur, resultat_eur` | **prix retenu par le préalable** (phase 2 : paliers élargis ou saisie), postes du bilan |
| M17/M18 | `projet_mission` (parcelle + programme M06) | — |

### 2.2 Ce qu'attendent les consommateurs

| Consommateur | Attendu | Couverture par le pont |
|---|---|---|
| Project Core / ProjectGraph (`_shared/projet/graphe.ts`, `projet-core-v1`, schéma v2 copié du Studio) | document `mimmozia.project-graph` v2 : sources, hypothèses, parcelles, règles, scénarios, programmes, modèles économiques, dérivés ; chaque `Quantity` avec provenance (`source`, `derived`, `declared-default`, `user-input`) | **oui** : `etatProjetDepuisMission` ; valide au schéma v2 du site ET au validateur complet du Studio (R1-R19, V1-V12, mode `initial`) |
| `agent_conceptions` (`mission.ts` `persisterConception`) | `idu, commune, regles_plu: RegleConception[], programme {nb_logements, typologies, shab_cible_m2, sdp_cible_m2, gabarit, stationnement}, parcelle {geometrie…}` ; contrainte base : `mission_id` d'une mission de type « conception » | **partiel** : `conceptionDepuisMission` (programme + gabarit) ; `regles_plu` vide et `parcelle` absente (non transmis par la mission, jamais reconstruits) |
| Service moteur du Studio (`services/moteur/src/contrat.ts`, `DemandeMoteur`) | `operation` admise + `params` au schéma du catalogue (`creer-batiment` : type, niveaux R+n, longueur, largeur, toiture, forme) + `livrables` {chiffrage {niveau, departement, aleas, tva}, ifc {}, plans {…}} ; clé d'idempotence par `fileMoteur.ts` | **oui** : `entreeMoteurDossierProjet` ; validée contre la copie site du catalogue (`catalogueCommandesStudio.json`, empreinte fnv1a32:4c6df38f) |
| Retour du moteur (`DonneesOperation`) | `chiffrage {niveau, totalHT (HORS aléas), totalTTC, aleasHT, parLot[], nonChiffres[], precision}`, `maquette {sdpM2, shabM2, logements, batiments[]}` | **oui** : `retourMoteurDepuisDonnees` (lecture sans confiance) |
| DPGF → bilan (BRANCHEMENTS-CHAT-2, `chaine-rendus.ts` `travauxDpgfDuContexte`, `src/lib/bim/dpgfVersBilan.ts`) | `EntreesProgramme.travauxParLot {lots, source}` + `taux.aleasPct` ; un coût au ratio est retiré | **oui**, même mécanisme (`travauxParLot`, moteur unique) appliqué au bilan À REBOURS de M13 : `bilanAvecDpgfMoteur` |
| Chaîne des rendus (`src/lib/studio/chaineRendus`) | version des plans, plan de visite, séquence (rendus) | hors pont : aucune donnée de la mission n'y entre ; tests existants relancés (§ 4) |

## 3. Contrat de `pontMission.ts`

Entrée commune : `SortiesMission = { lignes: {code, statut, raison}[], donnees: {M01…M13}, version_grille?, sources? }` — la
forme de `ContexteExecution.livres` et des sorties de l'essai. Un module compte seulement s'il est « livre ».

| Fonction | Sortie | Règles |
|---|---|---|
| `etatProjetDepuisMission(s, {projetId, horodatage, nom?, auteur?})` | `{ graphe, manques[], modulesRepris[] }` | ProjectGraph v2, révision 1 (`rebaserGraphe` pour l'écrire sur un projet existant). M01 → `parcels` (surface **lue**, contour **inconnu** avec raison) + `externalRefs` IDU/INSEE ; M03 → `regulation.ruleSets` + dérivé `buildable-envelope` (**calculé**, hypothèse d'interprétation « indicative » avec les manquants) ; M04/M05 → `sources` ; M06 → `programmes` (cibles **calculées**, hypothèses ratio et surface moyenne rattachées) ; M13 → `economicModels` (chaque hypothèse du moteur avec sa provenance : SDP calculée, prix lu dans M05, défauts **déclarés** avec leur source telle quelle — « [H] » seulement quand la source le dit, sinon texte légal) + dérivé `developer-balance`. Les `inputs` des dérivés sont fermés (règle R17 du Studio). Pur et reproductible (même empreinte). |
| `conceptionDepuisMission(s)` | champs `agent_conceptions` ou refus | programme M06, gabarit `R+(niveaux M03 − 1)`, `regles_plu: []`, pas de `parcelle` |
| `entreeMoteurDossierProjet(s)` | `{ demande, trace[], notes[] }` ou refus motivé | `creer-batiment` {type collectif, niveaux R+n, longueur = emprise M03 ÷ 16 m arrondie au demi-mètre INFÉRIEUR, largeur 16 m [H] = `HYPOTHESES_VOLUME.epaisseurMaxM` du site} + livrables {chiffrage DPGF (département lu dans l'INSEE), ifc, plans}. Chaque paramètre tracé (lu / calculé / [H]). Refus si M01, M03 (emprise, niveaux) ou M06 manque. |
| `retourMoteurDepuisDonnees(donnees, reference)` | `RetourMoteur` ou `{erreur}` | lecture sans confiance de `donnees.chiffrage` / `donnees.maquette` |
| `controlerTotauxDpgf(chiffrage)` | `{ok, detailParLot, sommeLotsHT, ecartEur, message}` | total > 0 ; Σ lots = total HT à 1 € près quand le détail est transmis, sinon refus |
| `bilanAvecDpgfMoteur(s, retour)` | bilan avant / à foncier constant / après, écarts poste par poste, notes, explication ; ou refus | même construction que `m13` (parité prouvée) ; la DPGF REMPLACE le coût au ratio (`travauxParLot`), jamais additionnée ni moyennée ; contrôles : aucune hypothèse de coût au ratio ne subsiste, base travaux du bilan = DPGF au centime, Σ écarts des postes = écart du coût total à l'euro ; aléas de la DPGF si transmis, sinon défaut [H] dit ; VRD (lot 01) et extérieurs (lot 18) neutralisés seulement si la DPGF les chiffre ; SDP et logements de la maquette comparés à ceux de la mission (dit) |
| `fermerEntreesDerivees(graphe)` | (en place) | fermeture R17 des entrées des dérivés |

## 4. Tests

Commande (Node, depuis la racine du dépôt) :
`node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/projet/pontMission.test.ts`

| Test | Vérifie |
|---|---|
| 1 | Ascain AP0350 (repli ECLN) : ProjectGraph v2 valide (schéma v2 du site, `validerGraphe` v2) ; 22 quantités, toutes avec provenance et références existantes ; aucune hypothèse en double, aucun « [H] » ajouté à une valeur légale ; parcelle 1 487 m² lue ; enveloppe 1 190 m² / 595 m² calculée ; programme 1 190 / 1 011,5 / 16 ; prix 4 804 €/m² lu dans M05 (source « simulé ») ; coût 1 850 €/m² déclaré par défaut ; bilan 167 076,33 € / 728 887 € ; fermeture R17 ; empreinte reproductible ; rebasable en révision 2 |
| 2 | AP0350 sans prix du neuf : état valide, aucun modèle économique, DPGF refusée faute de prix (« aucun prix de vente du neuf ») |
| 3 | AI0002 (M03 non rejouable) : parcelle seule ; moteur et conception refusés avec la raison |
| 4 | entrée moteur d'Ascain = `creer-batiment` {collectif, R+1, 37 × 16 m} + {chiffrage dpgf 64, ifc, plans}, valide au catalogue du Studio pour les 4 commandes ; 592 m² ≤ 595 m² ; épaisseur = `HYPOTHESES_VOLUME.epaisseurMaxM` ; chaque paramètre tracé |
| 5 | DPGF de l'essai 1 934 757,23 € HT : parité exacte avec M13 de la mission avant DPGF ; base travaux = DPGF au centime ; écarts ; une seule source ; notes |
| 6 | lecture sans confiance ; DPGF nulle refusée |
| 7 | répartition **synthétique** (marquée) du total réel en lots 01/18/03 : Σ lots contrôlée (écart de 5 € refusé), VRD et extérieurs neutralisés, aléas 3 % pris dans la DPGF, plus de mention de double compte |
| 8 | champs `agent_conceptions` d'Ascain ; source du prix « simulé » conservée |

Résultats : **8/8**. `tsc --strict` (configuration de `copilot-chat/__outils__/tsc`, sur les deux fichiers) : 0 erreur.

Validation COMPLÈTE par le Studio (lecture seule, `src/core/projectGraph/v2/validateV2.ts` de `mpp-integration-16` extrait par
`git archive` dans `/tmp` et empaqueté par esbuild, script jetable non commité) des trois états produits :
AP0350 repli ECLN, AP0350, AI0002 → `validateInitialV2` ok (0 erreur de schéma, 0 erreur d'invariant), `validateReadV2` ok.
(Un premier passage avait relevé `R17-fermeture` : corrigé par `fermerEntreesDerivees`.)

Tests existants relancés sans modification (git grep : Project Core / ProjectGraph, chaîne des rendus, DPGF → bilan) :
`_shared/projet/graphe.test.ts` 7/7 ; `projet-core-v1/tests/projet-core.test.ts` 13/13 ; `src/lib/studio/chaineRendus/`
`siteChaine1` 8/8, `siteChaine2` 7/7, `pontVisite1` 6/6, `filmVisite2EssaiLocal` 5/5 ; `src/lib/bim/dpgfBilan.test.ts` 5/5 ;
`src/lib/copiesStudio/copiesStudio.test.ts` 3/3 ; `_shared/finance/chatBilan.test.ts` 14/14 ; `_shared/finance/bilan/programme.test.ts`
14/14 ; `_shared/moteur/fileMoteur.test.ts` 4/4 ; `copilot-chat/agent/branchements-chat-1-chaine.test.ts` 12/12 ;
`copilot-chat/agent/branchements-chat-2.test.ts` 6/6 ; `copilot-chat/branchements-chat-1-allume.test.ts` 5/5.
(Remarque : en extraction partielle, `siteChaine2` et `copiesStudio` exigent aussi `supabase/migrations*`, `docs/studio`,
`docs/copies-studio` ; une fois extraits, tout passe.)

## 5. Résultat sur Ascain AP0350 (DPGF du moteur de l'essai)

| | Avant (M13, ratio) | DPGF, foncier constant | Après (à rebours) |
|---|---|---|---|
| Base travaux | 2 201 500 € (1 190 m² × 1 850 €/m² [H]) | 1 934 757,23 € | 1 934 757,23 € |
| Coût total | 3 320 485 € | 2 977 930 € | 3 320 486 € |
| Résultat | 728 887 € (18 %) | 1 071 442 € (26,5 %) | 728 886 € (18 %) |
| Charge foncière admissible | **167 076,33 €** | 167 076,33 € | **495 473,52 €** |

Écart expliqué (à foncier constant, −342 555 €) : base travaux −266 742,77 € ; VRD −16 005 € ; extérieurs −8 002 € ; aléas
−8 002 € ; MOE −26 674 € ; BET −8 002 € ; DO −5 335 € ; intérêts −3 792 € (les postes en % des travaux suivent la base). CA
HT inchangé (4 049 372 €). Charge foncière : +328 397,19 €.

À dire en même temps (notes produites par le code) : prix de vente = repli ECLN **simulé** par l'essai ; détail par lot non
transmis par le moteur dans la sortie de l'essai (`lots: 0`) → total en un seul poste, et VRD 6 % / extérieurs 3 % par
défaut toujours comptés (double compte possible si la DPGF chiffre les lots 01 et 18) ; aléas du moteur non transmis →
3 % [H] du bilan ; logements 16 (mission) contre 17 (maquette) — lot PC-J.

## 6. À raccorder (hors de ce lot — fichiers d'autres agents ou d'autres conversations)

1. **Runner de mission / mission asynchrone (PARCOURS-ASYNC-1, `_shared/mission-file/**`, `execution.ts`)** : après M06 (et
   M13), appeler `etatProjetDepuisMission(sorties, {projetId, horodatage})` et écrire la version par `projet-core-v1`
   (création du projet si besoin ; `rebaserGraphe` sur un projet existant). **Le secret `PROJET_CORE_ACCEPTER_V2=1` doit
   être posé** (sinon `validerGraphe` refuse la v2) — décision de mise en production (autre conversation).
2. **Exécutant « moteur » (PC-F, PARCOURS-MISSION-1 / PARCOURS-ASYNC-1)** : `entreeMoteurDossierProjet` → `cleIdempotenceMoteur`
   + `PortMoteur.demander({projetId, versionId, operation, params, livrables, cle})` de `_shared/moteur/fileMoteur.ts`. La
   RPC `moteur_job_demander` (migration T1.5) est générique ; c'est le chat qui n'enfile aujourd'hui que `analyser-plan`.
   Le service revalide la demande (`validerDemande`) contre le même catalogue que le test 4.
3. **Retour du moteur (PC-G)** : à la fin du travail, `retourMoteurDepuisDonnees(resultat.donnees, 'moteur:<job>#chiffrage.totalHT')`
   puis `bilanAvecDpgfMoteur(sorties, retour)` ; afficher `notes` + `explication` dans le bloc du bilan ; ne remplacer le bilan
   de M13 qu'avec l'accord de l'utilisateur (ou en second bloc « bilan avec la DPGF »). Derrière `COPILOT_CHAINE_RENDUS` (D-5).
4. **M03 (`mission-carte-reels.ts`, PARCOURS-MISSION-1)** : ranger dans `donnees` les règles chiffrées de la synthèse
   (`regles` au format `RegleConception`, statut « estime ») et le type de document ; le pont les reprendra alors en
   `regulation.rules` et `regles_plu` (aujourd'hui vides, jamais reconstruits depuis le texte des limites).
5. **M01** : garder le contour (géométrie API Carto) pour que `parcels[].geometry` soit connu et que l'implantation réelle
   (`implantationProgramme`) remplace le gabarit rectangulaire équivalent.
6. **M13** : ranger le prix retenu par le préalable (`prix_retenu {prixEurM2, base, source, provenance}`) — `entreesBilanMission`
   le reprend déjà s'il existe ; sans lui, un bilan refait depuis les données diverge si le préalable a servi.
7. **M04** : ranger les faits Géorisques en données (aujourd'hui blocs seulement) pour les porter en `regulation.rules`
   (topic `risk`).
8. **`agent_conceptions`** : la contrainte « `mission_id` = mission de type conception » empêche d'y écrire depuis une
   mission à la carte. Options (décision D-PP-2) : créer une mission « conception » fille (statut `plan`) portant
   `conceptionDepuisMission(...).champs`, ou une migration (`supabase/migrations_a_decider/`) qui admet une mission à la
   carte. Non fait ici.
9. **Moteur — chiffrage** : faire rendre `parLot` et `aleasHT` (déjà prévus par `contrat.ts` / `execution.ts` ; la sortie
   de l'essai n'avait que le total) pour lever le double compte VRD/extérieurs et prendre le taux d'aléas de la DPGF.

## 7. Décisions prises (et à prendre)

- **D1 — Project Core en v2** : le schéma v2 est la cible du Studio et du service moteur (qui écrit des révisions v2) ; v1
  n'a ni `programmes` ni `deliverables`. Conséquence : `PROJET_CORE_ACCEPTER_V2=1` requis (À raccorder 1).
- **D2 — gabarit rectangulaire équivalent** : emprise M03 ÷ 16 m (épaisseur [H] du volume de la parcelle, une seule valeur
  partagée, vérifiée par le test) arrondie au demi-mètre inférieur ; R+n = niveaux M03 − 1. L'essai PARCOURS-COMPLET-1
  avait choisi 35 × 17 m « à la main » ; le pont donne 37 × 16 m (592 m² ≤ 595 m²). La DPGF de l'essai (35 × 17 m, SDP
  mesurée 1 190 m²) n'est donc PAS celle que produirait la demande du pont : à refaire avec le moteur (PC-L).
- **D3 — une seule source de coût** : la DPGF remplace le coût au ratio ; contrôlé par le code (aucune hypothèse
  `coutTravauxEurM2Sdp` après injection).
- **D4 — CA inchangé** : le pont ne recalcule pas le CA avec la SHAB ou les logements de la maquette ; il le signale (PC-J).
- **D5 — aucune règle reconstruite** depuis les phrases de M03 : `regles_plu` vide tant que M03 ne range pas ses règles.
- **D-PP-1 (à prendre par Albé)** : la DPGF remplace-t-elle automatiquement le bilan de M13, ou s'affiche-t-elle en
  second bilan à accepter ? Recommandation : second bloc, accepté d'un clic.
- **D-PP-2 (à prendre)** : écriture dans `agent_conceptions` (mission fille « conception » ou migration) — À raccorder 8.

## 8. Récapitulatif pour Codex

```
CONTEXTE : Mimmoza, dépôt mimmoza-front-v2, branche parcours-pont-1 (depuis mpp-integration-18, 4c572b59). Rien poussé,
rien déployé, aucune migration.
NOUVEAU module pur supabase/functions/_shared/projet/pontMission.ts (+ pontMission.test.ts, 8 tests, fixtures réelles de
l'essai PARCOURS-COMPLET-1 dans supabase/functions/_shared/projet/__fixtures__/parcours-complet-1/).
FONCTIONS :
- etatProjetDepuisMission(sorties, {projetId, horodatage}) -> { graphe: ProjectGraph v2, manques, modulesRepris } ; chaque
  valeur avec provenance (source / derived / declared-default / user-input ; unknown + raison) ; fermeture R17 des dérivés.
  Valide au schéma v2 du site et au validateur complet du Studio (validateInitialV2 : 0 erreur).
- conceptionDepuisMission(sorties) -> champs agent_conceptions (programme M06, gabarit R+n ; regles_plu vide).
- entreeMoteurDossierProjet(sorties) -> { operation:'creer-batiment', params:{type, niveaux, longueur, largeur},
  livrables:{chiffrage:{niveau:'dpgf', departement}, ifc:{}, plans:{}} } + trace de provenance. Ascain : R+1, 37 x 16 m.
- retourMoteurDepuisDonnees(resultat.donnees, ref) ; controlerTotauxDpgf(chiffrage).
- bilanAvecDpgfMoteur(sorties, retour) : la DPGF du moteur REMPLACE le coût au ratio dans le bilan à rebours de M13
  (travauxParLot, moteur unique) ; contrôles des totaux ; écart poste par poste. Ascain : base 2 201 500 -> 1 934 757,23 € ;
  charge foncière admissible 167 076,33 -> 495 473,52 € (marge 18 % tenue).
COMMANDE DE TEST (racine du dépôt) :
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/projet/pontMission.test.ts
À RACCORDER (non fait) : runner de mission -> projet-core-v1 (secret PROJET_CORE_ACCEPTER_V2=1) ; exécutant moteur via
fileMoteur.ts (RPC moteur_job_demander générique ; le chat n'enfile aujourd'hui que analyser-plan) ; retour moteur -> bilanAvecDpgfMoteur derrière
COPILOT_CHAINE_RENDUS ; M03 doit ranger ses règles, M01 le contour, M13 le prix retenu, M04 ses faits ; agent_conceptions
exige une mission « conception » (décision D-PP-2) ; le moteur doit rendre parLot et aleasHT.
NE PAS : modifier une assertion existante ; mélanger la DPGF avec un coût au ratio ; reconstruire des règles depuis du texte.
```
