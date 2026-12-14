# DVF-COMPARABLES-2 — comparables géolocalisés + ventes plus récentes de la commune (base Mimmoza)

Agent DVF-COMPARABLES-2, 14–15/12/2026. Branche `dvf-comparables-2`, partie de `mep-32-essai` (5ae4a761).
Rien de poussé, de déployé ni d'appliqué ; aucune écriture en base (lectures SQL seulement : définitions, EXPLAIN, agrégats).

## 1. Constat (rappel MARCHE-PERIODE-1)
- `dvf-comparables-v1` lit geo-dvf (`files.data.gouv.fr/geo-dvf/latest/csv`) : géolocalisé, arrêté au **31/12/2025**.
- La base (vue `public.dvf` = 2025 S1 + 2025 S2 + 2026 S1, sans coordonnées ; `dvf_fraicheur` : 01/01/2025 → **30/06/2026**).
- Le chat disait « Données DVF jusqu'au 31/12/2025 (publication décalée d'environ 12 mois) » et ignorait le 1er semestre 2026.

## 2. Ce qui change (option B : dire la limite + compléter par la base, au niveau communal)
Deux blocs **distincts**, chacun sa source et sa période ; jamais de fusion :

| Champ (nouveau) | Source | Périmètre | Période |
|---|---|---|---|
| `ventes_geolocalisees` | geo-dvf (DGFiP / Etalab) | rayon (inchangé) | jusqu'à la **dernière vente du fichier lu** (date réelle : 31/12/2025 à Paris 16e, 22/12/2025 à Ascain) |
| `ventes_recentes_commune` | base Mimmoza (vue `dvf`) | commune entière | **strictement après** cette date → 30/06/2026 (aucun doublon) |
| `evolution_un_an` | base ou geo-dvf | dit | la plus récente **fiable**, période dite |

- Nettoyage du bloc commune = moteur d'étude (`ventesDepuisLignes`, `sansAberrants`, `statsSegment`) : mutation reconstituée
  (date + nature + valeur foncière + code postal), lignes répétées fusionnées, ventes groupées écartées, 500–25 000 €/m²,
  aberrants à 3 écarts interquartiles, médiane ≥ 5 ventes, quartiles ≥ 8.
- Par type (appartements / maisons), ancien et neuf (VEFA avec surface déclarée ; pas de Carrez en base) ; `segment_demande`
  quand `type_projet` (collectif → appartements, individuel → maisons) ou `type_local` est fourni.
- Évolution de la base : la base couvre 18 mois → **1er semestre 2026 contre 1er semestre 2025** (mêmes mois, un an plus tôt) ;
  12 mois contre 12 quand la base couvrira 24 mois. Retenue dans `evolution_un_an` si elle n'est pas indicative, sinon
  celle de geo-dvf (12 mois au 31/12/2025) ; l'évolution de la base reste dans son bloc, dite indicative.
- Code commune : `codeInseeVersDvf()` (pur) = `public.dvf_code_insee_vers_dvf()` (15 codes comparés en base : identiques).
- `summary` / `etude.synthese` : « Données DVF jusqu'au … (publication décalée …) » → « Ventes géolocalisées (geo-dvf,
  comparables au rayon) jusqu'au JJ/MM/AAAA (dernière vente du fichier) », + phrase du bloc commune, + évolution récente.
- Inchangés : `stats`, `comps`, `etude` (hors `synthese`), clé de cache de l'étude (`dvfc3:…`), `stats.evolution_pct` (geo-dvf).
- Lecture : 2 intervalles (bloc ; fenêtre précédente de l'évolution), pages de 1 000 (1re seule, puis 4 en parallèle),
  plafond 24 pages ; filtres `nature_mutation` ∈ {Vente, VEFA}, `type_local` ∈ {Appartement, Maison, Local}. Cache 1 jour
  (`dvfr1:…`, provider `dvf-live`). Base absente / en panne : bloc `indisponible` avec le motif, réponse toujours `ok`.
- copilot-chat : `summarizeDvfDedicated` seulement — relaie `ventes_geolocalisees`, `ventes_recentes_commune` (borné, avec
  consigne « ne l'additionne jamais aux comparables au rayon ») et `evolution_un_an` ; absents → sortie identique.

## 3. Mesures (lecture seule, 14–15/12/2026)
geo-dvf n'est joignable ni de la VM ni du conteneur (403) : le bloc géolocalisé est relu dans `api_cache` (étude réelle du 14/12).
Le bloc commune est calculé en SQL avec les mêmes règles ; à Ascain, la fonction pure réelle, rejouée sur les lignes de la base,
donne exactement les mêmes chiffres (15 / 4 046 ; 14 / 4 887, 1 aberrant ; évolution 11 → 14 maisons).

| | Bloc géolocalisé (geo-dvf) | Bloc commune (base, après la dernière vente géolocalisée → 30/06/2026) | Évolution sur un an |
|---|---|---|---|
| **Paris 16e** (parcelle 75116000DT0032, 48,8629 ; 2,2833 ; 500 m, collectif) | 553 appartements, médiane 11 707 €/m², du 01/01/2024 au **31/12/2025** | du 01/01/2026 : appartements **1 160** ventes, médiane **10 861** (Q1 9 333 – Q3 12 525) ; maisons 10, médiane 15 505 ; 18 aberrants écartés | base S1 2026 / S1 2025 appartements : 10 927 → 10 861 = **−0,6 %** (1 125 puis 1 160 ventes, fiable) — **retenue** ; geo-dvf : +4,8 % (12 mois au 31/12/2025) |
| **Ascain** (64065, 2 km) | maisons 56 ventes, médiane 5 114 ; appartements 34, médiane 4 516 ; du 23/12/2023 au **22/12/2025** | du 23/12/2025 : appartements **15**, médiane **4 046** ; maisons **14**, médiane **4 887** | base maisons : 5 801 → 4 887 = −15,8 % (11 puis 14 ventes : **indicatif**) ; **retenue : geo-dvf −2,3 %** (maisons, 12 mois au 22/12/2025) |
| **Bayonne** (64102) | non mesurable ici (geo-dvf injoignable, aucune étude `dvfc3` en cache) ; dernière vente 2025 en base : 31/12/2025 | du 01/01/2026 : appartements **418**, médiane **3 952** (Q1 3 418 – Q3 4 542) ; maisons **51**, médiane **4 429** ; neuf 1 VEFA (pas de médiane) | base S1 2026 / S1 2025 : appartements 4 000 → 3 952 = **−1,2 %** (340 puis 418) ; maisons 4 570 → 4 429 = −3,1 % (36 puis 51) |

Requête de page (Paris 16e, 1 000 lignes) : 1,2 s à froid, 33 ms à chaud.

## 4. Tests
`node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test …`
- Nouveaux : `dvf-comparables-v1/ventesRecentesCommune.test.ts` 12/12, `dvf-comparables-v1/handler-ventes-recentes.test.ts` 4/4,
  `copilot-chat/agent/dvf-comparables-2.test.ts` 2/2 (jeux FICTIFS : `dvf-comparables-v1/__fixtures__/base-dvf-fictive.ts`).
- Existants dvf-comparables-v1 : 7/7 (handler 4, type-projet 3).
- copilot-chat + _shared/marche + dvf-comparables-v1 (223 fichiers) : 1 678 tests, 1 654 réussis, 10 todo, 4 sautés,
  **10 échecs identiques sur mep-32-essai** (PGlite indisponible sous la VM : conception-c9, contrat-sql, extension-sql,
  studio-sql, studio, vis04/10/14/18b/19-sql) → **0 régression**. Goldens non régénérés, aucune assertion existante modifiée.
- tsc copilot-chat (`__outils__/tsc/tsconfig.index.json`) : 0 erreur ; tsc handler + module + tests dvf : 0 erreur.
- Taille : dvf-comparables-v1 126 246 o (avant 92 460) < 4 000 000 ; copilot-chat (copie `preparer-deploiement`)
  3 643 865 o < 4 000 000 (sources +2 225 o).

## 5. À redéployer
1. `dvf-comparables-v1` (vérifier `verify_jwt = false` comme en production ; l'appelant est contrôlé dans index.ts).
2. `copilot-chat` (via `node scripts/preparer-deploiement.mjs copilot-chat`) — facultatif mais nécessaire pour que le modèle
   reçoive les blocs structurés (sans lui, il les voit déjà dans `summary`).
Aucun secret, aucune migration.

## 6. Limites connues
- Bloc commune = commune entière (pas de rayon) : dit dans le bloc, la phrase et la consigne du chat.
- Pas d'identifiant de mutation en base : deux ventes distinctes le même jour, au même prix, dans le même code postal seraient
  fusionnées (rare) ; pas de Carrez : VEFA sans surface bâtie inexploitables (Bayonne : 1 seule VEFA retenue).
- Ville globale PLM non résolue (75056) : 75/56 n'existe pas en base → bloc « aucune vente » (la résolution par arrondissement
  existante s'applique avant).
