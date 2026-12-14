# COORDONNEES-1 — point de recherche des outils à rayon (copilot-chat) et SmartScore v3 (point, GTFS, marché)

Agent COORDONNEES-1 · 14/12/2026 · branche `coordonnees-1` (base : fb071c15 + fusions `marche-periode-1` 50c7bd66 et
`chat-coherence-1` fa46c9d4, comme la MEP 31). Rien n'a été poussé, déployé ni appliqué ; aucune écriture en base.

## 1. Causes (vérifiées dans les journaux et la base, lecture seule)

| # | Constat de production | Cause |
|---|---|---|
| 1 | « Quels commerces et écoles y a-t-il autour du 12 rue de Rivoli, 75004 Paris ? » → carte « Centre de commune · Rayon 800 m » | Journal 14/12 15:13 : `get_parcelle_depuis_adresse` OK (parcelle 75104000AM0008), puis `get_equipements_proches` reçoit `{address, city:"Paris", rayon_m:800}` **sans coordonnées**. `resolvePointForTool` ne connaissait que lat/lng de l'entrée, l'IDU, puis le centre de la commune : `[bpe] precision= centre_commune | lat= 48.8589 | lon= 2.347` (Châtelet, à 1 016 m de l'adresse). `get_equipements_proches` n'est pas dans `OUTILS_PARCELLE_REFERENCE`, donc la parcelle résolue n'était jamais injectée. Même trou dans Sitadel, SIRENE, potentiel solaire et l'outil quartier (VIS-70). |
| 2 | SmartScore 29 av. Georges Mandel calculé à Châtelet | `toolSmartScore` copiait le centroïde communal dans `ref.lat/lng` quand la parcelle n'avait pas de coordonnées ; smartscore-enriched-v3 préfère lat/lon au `parcel_id` (« Point resolu depuis payload lat/lon »). Écart : 4 676 m. |
| 3a | Transport 30/100 | transport-score-gtfs-v1 renvoie `{ score: { total, pillars: { rail: { score, details } … }, top_stops } }` ; `extractMobilityFromGtfsResponse` lisait `json.scoring ?? json` puis `.scoreTransport ?? .total` → `json.total` absent → null → « réponse invalide ou score=0 » → OSM puis IDFM (30). GTFS **jamais** retenu, nulle part. |
| 3b | Marché 22/100 | CSV geo-dvf filtré à 2 km de Châtelet → 0 vente → repli RPC `get_dvf_market_stats_radius` sur `dvf_geo` (**0 ligne**) → 0 → composite (tendance 50 × 0,35 + liquidité 0 × 0,45) / 0,8 = 22. |
| 3c | (trouvé en route) | Clé de cache DVF = `dvf:<commune>:<mois>:<type>` **sans point ni rayon** : `api_cache` contient `dvf:75116:24:Appartement` = `no_data, n=0` (11:21:17, expire le 15/12 11:21) — même avec le bon point, le 16e aurait reçu 0 vente pendant 24 h. Les résultats vides étaient mis en cache. |

## 2. Correctifs

### copilot-chat — une règle, une fonction pure
Nouveau module `supabase/functions/copilot-chat/agent/point-recherche.ts` :
`choisirPointRecherche(candidats)` → `{ lat, lon, precision, origine, phrase }`.
Ordre : coordonnées déjà connues (entrée / parcelle ouverte — inchangé) > centre cadastral de l'IDU > **point d'adresse BAN
de la parcelle résolue dans la conversation** (il est DANS la parcelle ; ignoré si l'entrée désigne un autre lieu,
`autreLieu`) > **point BAN non confirmé de ce tour** (voie / adresse sans parcelle, même commune) > centre de la commune,
DERNIER recours, avec sa phrase. `precision` garde ses valeurs historiques (`parcelle` | `point` | `centre_commune`) :
le site affiche « Parcelle localisée » au lieu de « Centre de commune » sans aucun changement du front.

AVANT (`resolvePointForTool`) :
```ts
let lat = num(input.lat) ?? ref.lat;
let lon = num(input.lng) ?? ref.lng;
let precision = lat != null && lon != null ? 'point' : 'centre_commune';
const insee = await resoudreInseeFiable(input, ctx, ref);
if (lat == null || lon == null) { /* IDU → centre cadastral → 'parcelle' */ }
// Dernier repli : centroïde de la commune vérifiée.
if ((lat == null || lon == null) && insee.lat != null && insee.lng != null) {
  lat = insee.lat; lon = insee.lng; precision = 'centre_commune';
}
return { lat, lon, precision, insee };
```
APRÈS :
```ts
const choix = choisirPointRecherche({
  coordonnees: { lat, lon, origine: num(input.lat) != null ? 'coordonnees_transmises' : 'parcelle_ouverte' },
  parcelleCadastre,                                   // IDU → centre cadastral (inchangé)
  ...candidatsAdresseConversation(input, ctx),         // parcelleReference(ctx) sauf autreLieu ; pointNonConfirmeDuTour(ctx)
  codeInsee: insee.code,
  centreCommune: { lat: insee.lat, lon: insee.lng, nom: insee.nom },
});
return { ...choix, insee };
```
- `get_equipements_proches` : `summarizeBpe` reçoit le point ; la sortie porte `point_recherche { origine, phrase, lat, lon }`
  et l'avertissement cite la phrase (« Recherche centrée sur le point d’adresse « 12 Rue de Rivoli 75004 Paris » (Base
  Adresse Nationale), situé dans la parcelle 75104000AM0008 … »). Centre de commune : texte d'avant, inchangé.
- Sitadel, SIRENE, potentiel solaire : le « dernier repli » centroïde passe par `choisirPointRecherche` (adresse de la
  conversation d'abord). Outil quartier (VIS-70) : passe déjà par `resolvePointForTool`.
- `toolSmartScore` :

AVANT :
```ts
if (ref.lat == null && insee.lat != null && insee.lng != null) { ref.lat = insee.lat; ref.lng = insee.lng; }
const body = { mode: 'standard', parcel_id, commune_insee, lat: ref.lat ?? undefined, lon: ref.lng ?? undefined, type_local };
… data: summarizeSmartScore(raw)
```
APRÈS :
```ts
// pointVerifie : centre cadastral de l'IDU, sinon point d'adresse BAN de cette parcelle (Paris : « 0 feature »)
const point = choisirPointRecherche({ coordonnees, parcelleCadastre, parcelleAdresse, pointNonConfirme, codeInsee, centreCommune });
const body = { mode: 'standard', parcel_id, commune_insee, ...corpsPointSmartScore(point), type_local };
// corpsPointSmartScore : centre de commune → { lat, lon, point_precision: 'centre_commune' } ; sinon { lat, lon }
… data: { ...summarizeSmartScore(raw), point_recherche: { origine, precision, phrase, lat, lon } }
```
Aucune description d'outil, aucun schéma, aucun prompt modifié → goldens intacts (aucune régénération, aucun commit
« À VALIDER PAR ALBÉ » nécessaire). Exports de test ajoutés : `toolEquipementsProches`, `toolSmartScore`.

### smartscore-enriched-v3 — module pur `coordonnees.ts`
- **Point** (`ordreResolutionPoint`) : `point_precision: 'centre_commune'` + `parcel_id` → `resolvePointFromParcelId`
  d'abord ; le centre transmis n'est gardé qu'en dernier recours (`source: "commune"`). Sans le marqueur : comportement
  d'avant (un copilot-chat non redéployé ne change rien). Appliqué aux modes `standard` et `market_study`.
- **GTFS** (`extraireMobiliteGtfs`) : lit `score.total`, les piliers `{ score }`, `top_stops` (arrêt le plus proche,
  métro/RER/train, tram), `is_urban`, résumé tiré des `details`. Ancien format toujours accepté ; total 0 → null (repli inchangé).

AVANT :
```ts
const scoring = (j.scoring ?? j) as Record<string, unknown>;
const total = numOrNull(scoring.scoreTransport ?? scoring.total);      // undefined sur le contrat réel
… rail: numOrNull(pillars.rail)                                         // objet { score, … } → null
```
APRÈS :
```ts
const s = typeof j.score === 'object' && j.score !== null ? obj(j.score) : obj(j.scoring ?? j);
const total = nb(s.total ?? s.scoreTransport);
… rail: pilier(p.rail)            // nombre OU { score }
```
- **Marché** : `fetchDvfMarketStatsRpc` n'appelle plus `get_dvf_market_stats_radius` / `get_dvf_comps_radius` (`dvf_geo`
  vide) mais `get_dvf_estimate_v3` (vue `dvf`, 3 semestres, fenêtre ancrée sur `dvf_date_max()` = 30/06/2026, codes INSEE
  → DVF corrigés, SECURITY DEFINER, `service_role` a EXECUTE). Code commune = code DVF du CSV (`dvf_code`, arrondissement
  PLM) ou, à défaut, `resolveArrondissementCode`. Périmètre DIT dans `dvf.reason` (« Base DVF Mimmoza (vue dvf),
  périmètre COMMUNE 75116, 24 mois jusqu'au 2026-06-30 : 4005 ventes — pas un rayon autour du point. »),
  `dvf_source = "base:commune"`, aucun comparable individuel (la vue n'a pas de coordonnées). **Aucune migration.**
- **Cache DVF** : clé `dvf2:<commune>:<lat 3 déc.>:<lon 3 déc.>:<rayon>:<mois>:<type>` ; un résultat à 0 vente n'est plus
  mis en cache. (La nouvelle clé contourne aussi l'entrée empoisonnée `dvf:75116:24:Appartement` sans rien effacer.)

## 3. Mesures AVANT / APRÈS (lecture seule : journaux, SELECT, fonctions pures — aucune Edge Function appelée)

Arrêts : `mobility_deduplicate_by_mode(lat, lon, 1000)` (SELECT), score : `computeMobilityScore` de transport-score-gtfs-v1
chargé tel quel ; marché : `get_dvf_estimate_v3` (SELECT) puis formules de v3 (`computeLiquidityScore`,
`computePriceTrend`, `computeMarketComposite`) ; script `/tmp/coord1-mesure/mesure.ts` (hors dépôt).

| Cas | Point AVANT | Point APRÈS | Écart | Transport AVANT → APRÈS | Marché (pilier v4) AVANT → APRÈS |
|---|---|---|---|---|---|
| 29 av. Georges Mandel (75116000DT0032) — SmartScore | centre de Paris 48.8589, 2.347 (Châtelet) | point d'adresse dans la parcelle 48.863185, 2.283408 (centre cadastral : « 0 feature ») | 4 676 m | 30 (IDFM, GTFS jamais lu ; à Châtelet le GTFS aurait donné 79) → **77** GTFS (urbain 85 : métro Sablons-Cortambert 137 m ; rail 62 : TER Av. Henri Martin 829 m ; emploi 70 ; multimodal 75) | 22 (0 vente) → **75** si le CSV reste vide : repli base 4 005 ventes (appartements, 24 mois au 30/06/2026, médiane 11 000 €/m², Q1 9 299, Q3 12 958) → liquidité 95, tendance 50. Par le CSV au bon point (chemin normal), non mesurable d'ici (réseau fermé) : ≥ 200 ventes / 24 mois dans 2 km suffisent pour le même 75. |
| 12 rue de Rivoli (75104000AM0008) — équipements | centre de Paris (precision `centre_commune`, carte « Centre de commune · Rayon 800 m ») | point d'adresse 48.8556, 2.35995 (precision `parcelle`, « Parcelle localisée », `point_recherche.origine = adresse_dans_parcelle`) | 1 016 m | (SmartScore) 60 GTFS (métro Saint-Paul 130 m, pas de gare TER/TGV à 1 km) au lieu du repli OSM/IDFM | repli base 884 ventes d'appartements (médiane 12 913 €/m²) → 75 |
| Ascain 64065000AP0350 | centre de la commune si la parcelle n'avait pas de coordonnées au contexte (même code) | centre cadastral 43.34669, -1.62421 (`parcelle_cadastre`) ; écart non chiffré : le centre communal geo.api n'est pas lisible d'ici | — | GTFS : aucun arrêt « principal » à 1 km → null dans les deux cas (repli / « non évalué » selon la grille de densité : inchangé) | repli base 127 ventes tous types (médiane 4 951 €/m²) → liquidité 80 → **67** (AVANT, si CSV vide : 22) |

`dvf_geo` : 0 ligne ; `get_dvf_market_stats_radius` rend 0 vente à Mandel comme à Ascain (AVANT mesuré).

## 4. Tests

- Nouveaux : `supabase/functions/copilot-chat/coordonnees-1.test.ts` (7 : ordre pur, corps SmartScore, production Rivoli
  bout en bout avec fetch simulé, repli centre de commune dit, autre adresse non héritée, production Mandel, SmartScore
  sans point précis marqué) ; `supabase/functions/smartscore-enriched-v3/coordonnees-1.test.ts` (5 : contrat GTFS réel
  évalué depuis transport-score-gtfs-v1 sur les arrêts lus le 14/12 + ancien lecteur = null, ordre du point, réponse réelle
  de get_dvf_estimate_v3, clé de cache, absence de dvf_geo dans index.ts). 12/12 verts.
- Existants : 202 fichiers copilot-chat (racine + agent) + smartscore-enriched-v3 lancés sous Node : **0 régression**.
  Échecs constatés, tous environnementaux et sans rapport (PGlite indisponible sous Node :
  `npm:@electric-sql/pglite@0.5.15`) : contrat-sql, extension-sql, studio-sql, studio, vis04-sql, vis10-sql, vis14-sql,
  vis18b-sql, vis19-temoins-sql, conception-c9 (1 cas) ; + les `# TODO` connus (interrupteur éteint). Goldens
  (registre, urbanisme, mission-carte, marche-etude-neuf) et taille-deploiement : verts, **non régénérés**.
- `tsc` copilot-chat (`__outils__/tsc/tsconfig.index.json`) : 0 erreur. smartscore-enriched-v3 : transpile sans
  diagnostic ; `coordonnees.ts` tsc strict 0 erreur.
- Tailles : `preparer-deploiement.mjs copilot-chat` → 3 642 540 octets (< 4 000 000 ; `supabase/.deploiement` supprimé
  du clone) ; `taille-fonction.mjs smartscore-enriched-v3 --max 4000000` → 223 718 octets.

Commande :
```
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test supabase/functions/copilot-chat/coordonnees-1.test.ts supabase/functions/smartscore-enriched-v3/coordonnees-1.test.ts
```

## 5. À redéployer (dans cet ordre)
1. `smartscore-enriched-v3` (contrat GTFS, repli marché base, cache, respect du marqueur `point_precision`) — sans effet
   de bord pour les autres appelants (marqueur absent → comportement d'avant).
2. `copilot-chat` (point de recherche ; dans la MEP 31 avec chat-coherence-1 / marche-periode-1 / parcours-terrain-1).
Aucune migration, aucun secret. Retour arrière : redéployer la version précédente de chaque fonction.

## 6. Points ouverts
- **CSV geo-dvf au bon point** : non mesuré d'ici (réseau fermé) — vérifier après déploiement sur Mandel que
  `dvf_source` = `csv:…` (ou `base:commune` si vide) et marché ≈ 75.
- L'entrée de cache empoisonnée `dvf:75116:24:Appartement` expire seule le 15/12 11:21 ; la nouvelle clé `dvf2:` ne la
  lit plus (aucune suppression faite).
- Le repli base est COMMUNAL (pas de rayon) et sans évolution de prix ni comparables : `evolution_pct` reste null
  (tendance 50). Un vrai rayon exigera `dvf_geo` rempli (option A/A' de MARCHE-PERIODE-1).
- `get_dvf_estimate_v3` exige `p_surface_m2 > 0` : on passe 1 (l'estimation est ignorée, seules les stats servent).
- Non traités ici (hors périmètre ou sans repli silencieux) : altimétrie (déjà « mesure indicative au centre de la commune »
  dite), création de zone de veille (aperçu qui dit l'origine du centre), get_etude_marche (market-study-*, marche-periode-1).
- La description de `get_equipements_proches` dit encore « autour de la parcelle ouverte ou, à défaut, autour du centre de
  la commune » : la modifier toucherait les goldens (à faire dans un lot « À VALIDER PAR ALBÉ » si souhaité).
- `transport-score-gtfs-v1` : `line_ids` vides en base → résumé « 0 ligne(s) » (donnée, pas code).
