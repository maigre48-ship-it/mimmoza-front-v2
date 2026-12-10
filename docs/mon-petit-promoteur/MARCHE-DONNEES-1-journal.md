# MARCHE-DONNEES-1 — journal (10/12/2026)

Étude de marché INVESTISSEUR (et PROMOTEUR, même code d'origine) — trois défauts vus en production le 10/12/2026
vers 12:26 UTC : 29 avenue Georges Mandel, Paris 16e, parcelle 75116000DT0032, point 48.86319 / 2.28341,
market-study-investisseur-v1 v148, main 4fec9857. Branche `marche-donnees-1` partie de 4fec9857.

## 1. « Score transport 0/100 faute d'arrêts OSM à moins d'1 km [Overpass] »

**Cause : notre code.** La requête Overpass finissait par `out tags 50;`. Ce mode de sortie renvoie
« seulement les identifiants et les tags, sans coordonnées ». La boucle écartait alors CHAQUE élément
(`if (!el.lat || !el.lon) continue`) : aucun arrêt n'a jamais pu être retenu en régime transports en commun,
quelle que soit la santé d'Overpass. Une réponse vide (ou un échec Overpass rendu en HTTP 200 avec `remark`)
donnait `score: 0`, `coverage: "ok"` ; le scoring écartait le pilier avec le motif « aucun arrêt référencé
dans OpenStreetMap à moins d'1 km », et le 0 restait dans `core.transport.score`.

Preuves :
- journaux de la fonction (12:26:04 → 12:26:09) : aucun `[Transport]`, aucun `[safeFetch]` → ni erreur HTTP,
  ni exception : le chemin « réponse OK, aucun arrêt utilisable » a été pris ;
- `mobility_nearby_stops(48.86319, 2.28341, 1000)` : 37 arrêts, Trocadéro à 281 m ;
  `get_nearby_gtfs_stops` : 50 arrêts, le plus proche à 81 m.

Source interne existante : table `mobility_stops` (IDFM complet ≈ 53 400 arrêts + gares TER/TGV/RER France
entière). Limites constatées : couverture urbaine = Île-de-France seulement (Lyon, Bordeaux, Marseille… : 0) ;
le `mode` des arrêts IDFM vaut « metro » pour tout (bus compris) → aucun bonus métro tiré de l'IDFM.

Correction (les deux fonctions) : arrêts `mobility_stops` (boîte 1 km, accès `StopPlaceEntrance` écartés)
EN PARALLÈLE d'Overpass corrigé (`out body;`, `remark` = erreur, éléments sans coordonnées = erreur).
Aucun arrêt + Overpass en échec → `score: null`, `coverage: "error"` (non mesuré), jamais 0.
Les blocs `specific` ne fabriquent plus 50 (`score_transport` / `score_flux` = null si non mesuré).
Promoteur : le pilier est désormais écarté quand le score est null (il comptait 0 dans la moyenne) ;
le repli « estimation départementale » existant (75, 69, 13…) n'est utilisé que si la base ET Overpass échouent.

## 2. « BPE géolocalisée indisponible pour ce point (source externe muette) » à 1 500 m

**Cause : hors de ces deux fonctions.** Le message vient de l'outil copilot `get_equipements_proches`
(copilot-chat) qui appelle `bpe-proxy` → OpenDataSoft (`buildingref-france-bpe-all-geolocated`).
Journaux : `bpe-proxy v4.5 … radius=800` (12:26:09) puis `radius=1500` (12:26:15), HTTP 200 en 880 / 551 ms,
registre copilot `statut: ok` → réponse `success` avec ZÉRO élément (sinon `summarizeBpe` aurait rendu une
erreur). Le réseau de la VM et du conteneur bloque opendatasoft.com : impossible de dire si le jeu ODS a
changé (champs renommés → tout écarté par bpe-proxy) ou s'il ne renvoie rien.

Base interne : `bpe_equipements` a des coordonnées (274 856 / 279 007 lignes géolocalisées ; 75116 : 850,
dont 845 géolocalisées). Autour du point : **353 équipements à 800 m, 742 à 1 500 m**.
Les RPC existantes par rayon sont cassées : `bpe_nearby_v1` (« no geometry/geography column »),
`get_bpe_proximite` (colonne `bp.type_code` inexistante), `dvf_market_kpis_*` (vue matérialisée absente).

L'étude de marché elle-même lit `bpe_equipements` par commune (filtre depcom) : 850 équipements pour 75116,
non touchée par ce défaut. Correction préventive dans l'investisseur : lecture paginée (8 communes dépassent
1 000 équipements, jusqu'à 2 163). **À faire hors lot (copilot-chat / bpe-proxy, autre agent)** : repli de
bpe-proxy sur `bpe_equipements` par boîte englobante + haversine quand ODS ne renvoie rien.

## 3. DVF « sur au moins 500 transactions »

**Cause : notre code.** `.limit(500)` sur la requête des statistiques (et sur les deux périodes de
l'évolution), triée par date décroissante. En base (vue `dvf`, 75 / 116) : 5 489 lignes, **1 960 ventes
exploitables** sur 24 mois (prix_m2 500–25 000), du 03/01 au 30/06/2025. Les 500 lues couvraient
31/03 → 30/06/2025 : médiane **10 227** €/m² au lieu de **10 927** (−6,4 %), moyenne 10 654 au lieu de 11 179,
`nb_transactions_plafonne: true` → « au moins 500 ». Journal : `[DVF] évolution 75: … anciens=500`.
Promoteur : même `.limit(500)` ×3, sans aucun indicateur de plafond.

Aucune RPC existante utilisable (`dvf_market_kpis_depcom_v1` cassée ; `get_dvf_market_stats_commune` sans
filtre département → 0 sur « 75116 »). Pas de migration : lecture paginée `range()` jusqu'au COUNT exact
PostgREST (robuste à `max_rows`), ordre total sur les colonnes lues (pages stables), pages en parallèle,
plafond de sécurité 20 000 lignes déclaré (`nb_transactions_plafonne`, `nb_transactions_total_periode`).
Requête paginée mesurée en base : ~42 ms par page.

Remarque (non corrigée) : la vue `dvf` s'arrête au 30/06/2025 ; les fenêtres glissantes partent
d'aujourd'hui, donc « 0-12 mois » est vide et `evolution_prix_pct` reste null (honnête, mais à rafraîchir).

## Vérifications
- Tests neufs : `market-study-investisseur-v1/marche-donnees-1.test.ts` (7) et
  `market-study-promoteur-v1/marche-donnees-1.test.ts` (5), données simulées dans
  `market-study-investisseur-v1/marche-donnees-1.faux.mjs` (table qui applique filtres, limit, range, max_rows).
  12 rouges sur 4fec9857, 12 verts sur la branche.
- Tests existants : 24 (commune-resolution-3 ×3 + resolution) + marche2-gardes (2) + evolutionPopulation (5) : verts.
- tsc (shim Deno) : aucune nouvelle erreur (la seule, `fenetre_mois` absent de `DvfData`, préexiste).
- Taille : investisseur 190 055 → 199 951 octets ; promoteur 124 032 → 131 525 octets (limite 4 000 000).
- Aucun fichier `_shared` modifié.
