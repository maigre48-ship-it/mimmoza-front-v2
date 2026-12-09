# BILAN-INDICES-2 — journal site (barème rénovation unique, recalé poste par poste)

Date : 08/12/2026. Branche `bilan-indices-2`, créée depuis `mpp-integration-15` = `a61e9c5b`.
Décision d'Albé du 08/12/2026 (D-MB6) : recaler le barème poste par poste ; un SEUL barème pour le simulateur
marchand et `couts-renovation-v1` ; fourchettes € HT/m² validées (valeur T3 2026) ; coefficient régional par code
commune, « à confirmer (non sourcé, validé par Albé le 08/12/2026) » ; indexation NON changée dans ce lot.
Rien poussé, déployé ni migré ; aucun paquet installé ; aucun golden régénéré ; **aucun test existant modifié** ;
`supabase/functions/copilot-chat` non modifié.

## 1. Correspondance des niveaux (proposition retenue)

| Code | Écran (inchangé) | Niveau métier | Aléas par défaut |
|---|---|---|---|
| `refresh` | Rafraîchissement | rafraîchissement | 10 % |
| `standard` | Standard | rénovation partielle | 12 % |
| `full` | Complète | rénovation complète (tous corps d'état intérieurs, sans structure) | **15 %** (18 % avant) |
| `heavy` | Lourde | rénovation lourde / restructuration — la plus chère | **18 %** (15 % avant) |

Pourquoi pas `heavy` = complète et `full` = lourde (piste du coordinateur) : l'écran affiche déjà « Lourde » pour
`heavy` et « Complète » pour `full` ; garder ces libellés évite de changer l'interface et les données enregistrées.

Différences de postes (avant : `heavy` et `full` identiques, seuls les aléas changeaient) :
- `refresh` : ajoute sol stratifié / souple sur toute la surface, plinthes, reprises de supports (30 % des surfaces
  peintes) ; peinture de toutes les surfaces (facteur 0,6 retiré).
- `heavy` seul : dépose de cloisons (0,35 m²/m²), cloisons neuves (0,45), doublages (0,5), ratissage complet.
- `full` : plus de ratissage (il doublait la peinture).
- Correction : la plomberie complète ajoutait un 2e tableau électrique (doublon avec l'électricité complète) : retiré.

## 2. Coefficient régional

`regionDepuisCodeCommune` : 75 → Paris ; 77, 78, 91, 92, 93, 94, 95 → Île-de-France ; autre, Corse (2A/2B), DROM,
absent ou invalide → province. Coefficients : **province 1 ; Île-de-France 1,18 ; Paris 1,50** — « à confirmer (non
sourcé, validé par Albé le 08/12/2026) ». Appliqué UNE fois au total, avec la complexité (MOE comprise), en mode simple
et expert. Nouveau champ facultatif `TravauxSimulationV1.codeCommune` ; le résultat porte `region` et `coefRegional`.
Sans code commune → province (×1) : c'est le cas aujourd'hui de l'écran Simulation travaux, du tchat bilan marchand
(schéma `travaux_bareme` inchangé) et de l'outil `get_couts_renovation` (copilot-chat n'envoie pas encore
`code_commune`) — voir questions.

## 3. Totaux obtenus (gamme standard, complexité 1, aléas compris, profil de référence, € HT/m²)

Profils de référence (`PROFILS_NIVEAU`) : partielle = SDB complète + électricité, plomberie, démolition, gravats
partiels ; complète = SDB, électricité, plomberie, démolition, gravats complets, **cuisine partielle**, menuiseries
partielles ; lourde = tout complet + menuiseries, isolation thermique complètes, phonique partielle.

| Niveau | Zone | 40 m² | 60 m² | 80 m² | Fourchette validée |
|---|---|---|---|---|---|
| Rafraîchissement | Province | 231 | 219 | 212 | 150–350 |
| | Île-de-France | 273 | 258 | 251 | 200–400 |
| | Paris | 347 | 328 | 318 | 250–600 |
| Partielle | Province | 718 | 589 | 524 | 400–750 |
| | Île-de-France | 847 | 695 | 618 | 500–900 |
| | Paris | 1 077 | 883 | 786 | 600–1 100 |
| Complète | Province | 1 180 | 976 | 871 | 700–1 200 |
| | Île-de-France | 1 392 | 1 152 | 1 028 | 800–1 400 |
| | Paris | 1 769 | 1 465 | 1 307 | 1 000–1 800 |
| Lourde | Province | 1 876 | 1 610 | 1 470 | 1 200–2 000 |
| | Île-de-France | 2 214 | 1 900 | 1 734 | 1 400–2 300 |
| | Paris | 2 814 | 2 415 | 2 205 | 1 800–3 200 |

**36/36 dans les fourchettes** (testé aussi à 50 et 70 m² : `bareme.test.ts`). Les marges sont faibles à 40 m²
(complète : 1 180 / 1 200 ; Île-de-France 1 392 / 1 400) : les forfaits cuisine / SDB pèsent lourd sur les petites
surfaces. Les gammes éco et premium sortent des fourchettes (attendu : les fourchettes sont celles de la gamme standard).

**Contrainte rencontrée** : `bilan.test.ts` (test existant) fige `sol_parquet` 75, `mur_peinture_simple` 32,
`cuisine_pack` 9 500, `prelim_protection` 450, `prelim_nettoyage` 400, `divers_petites_reparations` 600. Ces prix sont
gardés. Avec une cuisine neuve complète (9 500 + pose), la complète dépasse 1 200 €/m² sous ~50 m² ; le profil de
référence de la complète prend donc une cuisine « partielle » (question Q2).

## 4. AVANT / APRÈS des prix (eco / standard / premium, € HT)

| Poste | AVANT | APRÈS |
|---|---|---|
| `demol_curage_complet` (m²) | 45 / 65 / 95 | 30 / 40 / 60 |
| `gravats_evacuation` (m²) | 15 / 25 / 38 | 11 / 18 / 25 |
| `gravats_benne` (forfait) | 550 / 800 / 1 100 | 445 / 650 / 895 |
| `macon_ragreage` (m²) | 18 / 25 / 35 | 14 / 20 / 30 |
| `macon_reprises_supports` (m²) | 10 / 16 / 24 | 8 / 12 / 18 |
| `plomb_reseau_complet` (m²) | 45 / 70 / 105 | 30 / 50 / 75 |
| `plomb_deplacement_points_eau` (u) | 250 / 380 / 600 | 225 / 340 / 535 |
| `elec_mise_aux_normes_partielle` (m²) | 25 / 40 / 60 | 20 / 35 / 50 |
| `elec_reseau_complet` (m²) | 70 / 105 / 150 | 50 / 75 / 110 |
| `elec_tableau` (u) | 650 / 950 / 1 500 | 580 / 850 / 1 340 |
| `vent_vmc` (u) | 650 / 1 100 / 1 800 | 530 / 900 / 1 475 |
| `chauff_seche_serviette` (u) | 220 / 350 / 550 | 190 / 300 / 470 |
| `cuisine_pose` (forfait) | 800 / 1 300 / 2 200 | 615 / 1 000 / 1 690 |
| `sdb_pack` (forfait) | 6 500 / 10 500 / 18 500 | 4 950 / 8 000 / 14 095 |
| `sdb_spec_etancheite` (forfait) | 350 / 550 / 900 | 285 / 450 / 735 |
| `sol_stratifie` (m²) | — | 35 / 55 / 85 (= variante « stratifié » existante) |
| `sdb_wc_complet`, `chauff_generateur`, `isol_th_combles` | — | repris de couts-renovation-v1 : 1 500 / 2 500 / 3 500 ; 10 000 / 15 000 / 20 000 ; 25 / 42 / 60 |
| lot `exterieur` : `ext_cuve_fioul`, `ext_assainissement`, `ext_toiture` (m²), `ext_ravalement` (m²), `ext_piscine`, `ext_amenagements` | — | bas / milieu / haut de couts-renovation-v1 : 1 000 / 1 750 / 2 500 ; 8 000 / 11 500 / 15 000 ; 120 / 185 / 250 ; 50 / 80 / 110 ; 8 000 / 16 500 / 25 000 ; 5 000 / 17 500 / 30 000 |

Règle : la gamme standard est fixée, l'éco et la premium suivent dans le même rapport (arrondi à 5 €). Tous les
autres postes sont inchangés.

En-tête de `bareme.ts` APRÈS : barème unique, valeur T3 2026, HT, non indexé, sources du rapport BILAN-INDICES-1
(Saint-Gobain, ARTEP via Batiweb / Mon Immeuble, Home Select, prix-travaux-m2, Effy, Hello Watt, Obat, Habitatpresto ;
pour mémoire DREAL/CERC Grand Est, SDES/Anah, Insee IPEA), validation d'Albé du 08/12/2026, et la mention que les
postes ne sont pas sourcés un par un. Nouvelles exportations : `BAREME_TRAVAUX_DATE_VALEUR` (« 2026-T3 »),
`BAREME_TRAVAUX_VERSION`, `FOURCHETTES_NIVEAU_HT_M2`, `LIBELLES_NIVEAU`, `COEFFICIENTS_REGIONAUX_TRAVAUX`,
`MENTION_COEFFICIENT_REGIONAL`, `regionDepuisCodeCommune`, `coefficientRegionalTravaux`, `PROFILS_NIVEAU`, `prixPoste`.

## 5. couts-renovation-v1 sur le barème unique

AVANT : `index.ts` portait son propre catalogue (17 postes en fourchettes bas / haut), ses `NIVEAUX_GLOBAUX`
(250–500 … 2 100–3 200 €/m²) et des coefficients de gamme 0,8 / 1 / 1,35.

APRÈS : `index.ts` ne garde que le service HTTP ; le calcul passe dans `calcul.ts` (testable) :
- chaque poste reconnu → postes du barème unique (ex. cuisine = `cuisine_pack` + `cuisine_pose`), prix de la gamme
  (économique → eco), × quantité × coefficient régional, fourchette **± 15 % [H]** ;
- forfait global → simulateur, profil de référence du niveau, complexité 1, avant aléas, ± 15 % ; clés inchangées
  (`rafraichissement` → refresh, `partielle` → standard, `moyenne` et `complete` → full, `lourde` → heavy). Attention :
  « complete » était le niveau le plus cher, c'est désormais « lourde » ;
- aléas (12 % par défaut), MOE 8–12 % : inchangés ; « cohérence » lue dans les fourchettes de la zone ;
- contrat de sortie conservé ; `stats` gagne `region`, `coef_regional`, `bareme` ; entrée facultative `code_commune`
  (ou `code_insee`).

Prix qui baissent nettement en poste par poste : électricité 90–130 → 75 €/m² (± 15 %), plomberie 80–120 → 50 €/m².

## 6. Indexation (non changée — option seulement)

Option A, IPEA Insee (indice des prix d'entretien-amélioration des bâtiments, base 2021, trimestriel ; T3 2026 =
121,2, logement 121,4) : mesure directement les prix de la rénovation ; actualiser `prix × IPEA(cible)/IPEA(T3 2026)`.
Option B, BT01 (mensuel, construction neuve, cohérent avec le Studio). Dans les deux cas : table d'indices sourcée
comme `actualisation.ts` du Studio et date cible saisie. Rien n'est appliqué dans ce lot.

## 7. Tests (VM Linux, Node 22.23.5, TMPDIR=/tmp/bi2-tmp, MAJ_GOLDEN vide)

| Contrôle | Résultat |
|---|---|
| Nouveaux : `travaux/bareme.test.ts` (6) et `couts-renovation-v1/calcul.test.ts` (4) | **10/10** |
| `marchand/bilan.test.ts` + integration14-marchand, -marchand-eteint, -budget-travaux | **27/27** (montant figé 20 482 € inchangé) |
| `bilanMarchandAdaptateurs.test.ts` (front) | **12/12** |
| Goldens SANS régénération | registre-golden **17/17**, urbanisme **11/11**, mission-carte **11/11**, registre-integration **4/4**, faisabilité allumée **10/10** |
| Banc de fiabilité | « **67 cas — 63 vert(s), 1 rouge(s), 3 non testable(s)** », seul rouge FIA-A06, « 0 régression(s), 0 amélioration(s) » |
| Serveur complet : 248 fichiers `supabase/functions/**/*.test.ts`, un processus par fichier | **1 771 réussis, 16 échecs** = les 16 d'environnement connus (PGlite ×10 dont conception-c9, extractionPdf, agent-action-envoyer-v1, interior-architect-v1 ×4) ; 1 761 + 10 nouveaux |
| tsc `copilot-chat/__outils__/tsc/tsconfig.index.json` | **0 erreur** |
| tsc ciblé (couts-renovation-v1 + nouveaux tests + bilan.test) | 0 erreur |
| tsc ciblé des écrans (SimulationTravauxPage, PieceEditor, PieceResultList, TravauxPage, PlanningTravauxPage, bilanMarchandAdaptateurs) | 0 erreur hors 3 `import.meta.env` (types `vite/client` introuvables par le lien node_modules de la VM) |
| Copie compacte copilot-chat (`preparer-deploiement.mjs` puis `taille-fonction --max 4000000`) | 212 fichiers, **3 182 876 o** (+5 064 o vs 3 177 812), code 0, marge 817 124 o |
| Front complet | non mené à terme dans la VM (lenteur du montage) ; seul `bilanMarchandAdaptateurs.test.ts` importe les modules touchés (recherche faite) |

**Tests existants qui figent d'anciens montants : aucun ne casse.**

## 8. À redéployer (graphe d'imports, `taille-fonction --source`)

- Edge `copilot-chat` (importe `_shared/finance/marchand/mod.ts` → barème, simulateur) : `node scripts/preparer-deploiement.mjs copilot-chat` juste avant le déploiement.
- Edge `couts-renovation-v1` (importe désormais `_shared/finance/marchand/travaux/*`).
- Front (Vercel) : écran Simulation travaux, Deal Center / panneau Rentabilité (réexports du barème).
- Aucune migration.

## 9. Questions pour Albé

1. Faire passer le code commune du bien à l'écran Simulation travaux, au tchat bilan marchand (champ `code_commune` dans
   `travaux_bareme`) et à `get_couts_renovation` (dans copilot-chat, autre agent) ? Sans lui : province.
2. Complète = cuisine « partielle » dans le profil de référence : d'accord ? Sinon baisser `cuisine_pack` (9 500 €,
   figé par `bilan.test.ts`) ou relever le haut de la fourchette complète sous 50 m².
3. Fourchette ± 15 % [H] de couts-renovation-v1 : d'accord ?
4. Indexation : IPEA ou BT01 (§ 6) ?

## 10. Commandes PowerShell

```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git -c core.autocrlf=false worktree add ..\_wt-bilan-indices-2-site bilan-indices-2
cd ..\_wt-bilan-indices-2-site
New-Item -ItemType Junction -Path node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/finance/marchand/travaux/bareme.test.ts supabase/functions/couts-renovation-v1/calcul.test.ts supabase/functions/_shared/finance/marchand/bilan.test.ts
node --import ./scripts/crochets-tests.mjs --test src/spaces/investisseur/engine/bilanMarchandAdaptateurs.test.ts
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/registre-golden.test.ts supabase/functions/copilot-chat/urbanisme-golden.test.ts supabase/functions/copilot-chat/mission-carte-golden.test.ts supabase/functions/copilot-chat/registre-integration.test.ts supabase/functions/copilot-chat/faisabilite-variantes-allume.test.ts
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./evals/copilot/fiabilite/__outils__/capture-serve.mjs --import ./scripts/crochets-tests.mjs evals/copilot/fiabilite/banc-fiabilite.ts
node scripts/preparer-deploiement.mjs copilot-chat
node scripts/taille-fonction.mjs copilot-chat --max 4000000
npx tsc -b
cmd /c rmdir node_modules
cd ..\mimmoza-front-v2
git worktree remove --force ..\_wt-bilan-indices-2-site
```

## 11. Récapitulatif pour Codex

```
CONTEXTE : Mimmoza, dépôt site mimmoza-front-v2, branche bilan-indices-2 depuis mpp-integration-15 (a61e9c5b).
DÉCISION D'ALBÉ (08/12/2026, D-MB6) : un seul barème rénovation, recalé poste par poste, valeur T3 2026, HT ; fourchettes
€ HT/m² (gamme standard, complexité 1, aléas compris, appartement 40-80 m²) : rafraîchissement 150-350 / 200-400 / 250-600 ;
partielle 400-750 / 500-900 / 600-1100 ; complète 700-1200 / 800-1400 / 1000-1800 ; lourde 1200-2000 / 1400-2300 / 1800-3200
(province / Île-de-France / Paris).
FAIT :
  - _shared/finance/marchand/travaux/bareme.ts : 15 prix recalés (standard ; eco/premium au même rapport), 10 postes ajoutés
    (sol_stratifie, sdb_wc_complet, chauff_generateur, isol_th_combles, lot exterieur ×6 repris de couts-renovation-v1),
    FOURCHETTES_NIVEAU_HT_M2, PROFILS_NIVEAU, coefficients régionaux 1 / 1,18 / 1,5 « à confirmer (non sourcé, validé par
    Albé le 08/12/2026) », regionDepuisCodeCommune (75 Paris ; 77, 78, 91-95 IdF ; sinon province), prixPoste, en-tête sourcé.
  - travaux/simulateur.ts : coefficient régional × complexité une seule fois ; refresh enrichi (sols, plinthes, reprises,
    peinture totale) ; heavy = lourde (cloisons, doublages, ratissage) ; full = complète sans ratissage ; aléas heavy 18 % /
    full 15 % ; doublon du tableau électrique retiré de la plomberie complète.
  - travaux/types.ts : codeCommune?, region?, coefRegional?, RegionTravaux, nouveaux codes de postes et lot « exterieur ».
  - couts-renovation-v1 : calcul.ts (nouveau, sur le barème unique, ± 15 % [H], code_commune facultatif) ; index.ts = service seul.
  - tests nouveaux : travaux/bareme.test.ts (6), couts-renovation-v1/calcul.test.ts (4). Aucun test existant modifié.
VÉRIFS : 36/36 totaux dans les fourchettes ; bilan + integration14 27/27 ; adaptateurs 12/12 ; goldens 17/11/11/4/10 sans
  régénération ; banc 67 cas 63 verts, seul rouge FIA-A06, 0 régression ; serveur 1 771 OK + 16 échecs d'environnement connus ;
  tsc copilot-chat 0 ; copie compacte copilot-chat 3 182 876 o < 4 000 000.
NON FAIT : indexation (IPEA ou BT01) ; passage du code commune par l'écran, le tchat et copilot-chat.
À REDÉPLOYER : copilot-chat, couts-renovation-v1, front. Aucune migration.
```
