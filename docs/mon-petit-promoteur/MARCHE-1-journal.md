# MARCHE-1 « Mimmoza — Mon petit promoteur » — étude de marché à 100 % : journal

Lot MARCHE-1 (validé par Albé) : finaliser l'étude de marché du chat (cahier § 9) — affichage riche, document
exportable (PDF, Word), zéro invention (source et date de chaque chiffre, neuf / ancien distingués, neuf jamais
estimé), robustesse grande ville / ville moyenne / rural (échantillon faible, élargissement déclaré, doublons, valeurs
aberrantes). Site uniquement, branche `marche-1` depuis `mpp-integration-4` (054be145). Rien n'est poussé, déployé ni
appliqué en base. Aucun appel au modèle.

## 0. Fil de l'eau (UTC, horloge de la VM)

- 07:52 PC joint. VM : 239 Mo libres sur `/sessions` (98 %), 1,8 Go sur `/`. Travail dans un clone partagé
  `/tmp/mk` (objets empruntés à `mimmoza-front-v2\.git`, sparse : sans `public/`, `Illustrations/`, `Sons/`, `_drafts/`),
  branche `marche-1` = 054be145. `node_modules` → copie locale de la VM `/tmp/i4nm` (celle d'INTEGRATION-4).
- 07:55-08:00 Audit en lecture (§ 1) avant toute écriture de code.
- 08:00 Réseau : `files.data.gouv.fr` refusé (403 du mandataire) depuis la VM ET depuis le conteneur cloud → AUCUN jeu
  réel enregistré ; jeux synthétiques marqués **FICTIF** (§ 5). La validation sur données réelles reste à faire (§ 9).

## 1. Audit (lecture seule, avant code)

### 1.1 Outils du chat qui touchent au marché (`supabase/functions/copilot-chat/index.ts`)

| Outil (modes) | Fonction Edge (secret) | Source réelle | Ce qui revient au modèle |
|---|---|---|---|
| `get_dvf_comparables` (advanced, report — PAS quick) | `dvf-comparables-v1` v2.0.1 (`COPILOT_FN_DVF`) ; repli `smartscore-enriched-v3` | DVF géolocalisé Etalab, lu EN DIRECT (`files.data.gouv.fr/geo-dvf/latest/csv/<année>/communes/<dep>/<insee>.csv`), cache `api_cache` 7 j | `summary`, `empty`, `stats` (n, médiane, moyenne, Q1, Q3, `evolution_pct` TOUJOURS null, surface moyenne), 8 comparables (date, prix/m², surface, type, distance, commune, adresse) |
| `get_etude_marche` (quick, advanced, report) | `market-study-investisseur-v1` v1.5.1 (`COPILOT_FN_MARKET`) | table `dvf` (Supabase), INSEE, BPE (ODS), Overpass, grille de densité | `marche_dvf` (n, médiane, moyenne, min, max, évolution 0-12 / 12-24 mois, périmètre commune / repli département DÉCLARÉ, plafond 500), démographie INSEE avec provenance par champ, transport, équipements BPE, scores |
| `get_loyers_reference` | `loyers-reference-v1` (`COPILOT_FN_LOYERS`) | table `loyers_reference`, Carte des loyers ANIL/DHUP millésime 2025 | loyer médian €/m²/mois appart / maison, PLM par arrondissement |
| `get_equipements_proches` | `bpe-proxy` (`COPILOT_FN_BPE`) | BPE INSEE via ODS (buildingref) | équipements par catégorie |
| `get_sitadel` | `promoteur-permis-construire` (`COPILOT_FN_SITADEL`) | Sitadel via Koumoul (permis géolocalisés) | permis récents (concurrence en projet), PAS de prix |
| `get_zonage_abc`, `get_taxes_locales`, `get_logement_social`, `get_contexte_commune`, `get_etablissements_proches` | tables / API publiques | contexte (zonage A/B/C, fiscalité, SRU, Wikipédia, SIRENE) | pas de prix de marché |
| `get_quick_market_insight`, `recherche_biens`, `get_veille_marche` | vues d'annonces / zones surveillées | annonces (pas des ventes) | prix affichés, pas des prix signés |

Autres fonctions « marché » du dépôt, NON exposées au chat : `market-study-promoteur-v1`, `market-study-v1/v2`,
`market-context-v1`, `market-trends-v1`, `market-price-history-v1`, `market-stock-history-v1` (annonces),
`market-metrics-zone-v1`, `banque-market-v1`, `valuation-engine`. `_shared/dvf/stats.ts` : bornes 500-25 000 €/m²,
médiane et quartiles interpolés (utilisé par `dvf-comparables-v1` et `smartscore-enriched-v3`).

### 1.2 Affichage riche existant
- Contrat UI-2 `_shared/conversation/blocs.ts` : bloc `etude_marche` (synthèse, prix médian / moyen, transactions,
  fourchette Q1-Q3 ou min-max, évolution, série datée ≥ 3 points, comparables, sources avec date, confiance).
- Front : `src/spaces/copilot/rendu/composants/EtudeMarche.tsx` (rendu du bloc) et `rendu/adaptateurs/marche.ts`
  (`etudeMarcheDepuisDvf`, sortie `get_dvf_comparables` → bloc) — l'adaptateur n'est utilisé QUE par un test.
- Serveur : `copilot-chat/agent/reponse-blocs.ts` (`COPILOT_REPONSE_BLOCS=actif`, éteint) ne construit AUCUN bloc
  `etude_marche` : `composantsDeSortie` ne connaît que `projet_bilan` et `projet_etat`. Conclusion : l'étude de marché
  n'apparaît jamais en composant dans le chat aujourd'hui.

### 1.3 Export existant
- `src/spaces/copilot/agent/rapport/` : rapport de MISSION en PDF (jsPDF + autotable), Word (docx), Excel (exceljs),
  générés dans le navigateur, chargés au clic. Aucun document « étude de marché » ; rien à partir du bloc du chat.

### 1.4 Écarts par point demandé

| Point | État avant MARCHE-1 |
|---|---|
| Synthèse courte | `summary` de la fonction (une phrase) ; pas de synthèse neuf / ancien |
| Prix moyen ET médian | les deux calculés (`stats`), le bloc n'en affiche qu'un |
| Nombre de transactions | oui |
| Fourchette | Q1-Q3 (dvf-comparables) ; min-max écrêtés (market-study) |
| Évolution des prix | `dvf-comparables-v1` : `evolution_pct` toujours **null** ; market-study : 12 mois vs 12-24 mois (commune ou département) ; aucune série annuelle |
| Comparables | 8 (dvf-comparables), sans coordonnées |
| Répartition des typologies | **absente** (ni type de bien, ni nombre de pièces) |
| Carte des transactions | **absente** (latitude / longitude lues puis jetées) |
| Sources et dates | `source` = nom de fonction ; **aucune date** (ni millésime, ni dernière mutation, ni licence) |
| Neuf / ancien | **non distingués** : `dvf-comparables-v1` ne garde que `Vente` (les VEFA sont jetées) ; `market-study` mélange tout (table `dvf` sans filtre `nature_mutation`) |
| Neuf jamais estimé | `market-study-investisseur-v1` l. 2399 : `prix_m2_neuf = médiane ancien × 1,2` (**estimation présentée comme un prix du neuf**) dans `specific.marche_immobilier` ; NON relayé au chat (`summarizeMarketStudy` ne lit pas ce bloc), lu par `sitadelPredictive.service.ts` (investisseur) — hors chat, signalé § 9 |
| Doublons | clé `id_mutation:surface:valeur` : une vente groupée (plusieurs lots, valeur foncière répétée sur chaque ligne) donne un prix/m² = valeur TOTALE / surface d'UN lot → prix faux |
| Valeurs aberrantes | bornes 500-25 000 €/m² seulement ; pas de filtre statistique |
| Échantillon faible | `no_data` à 0 vente ; aucun avertissement entre 1 et 10 ventes ; aucun élargissement (le message propose d'élargir, rien n'est fait) ; market-study : repli département et fenêtre élargie DÉCLARÉS (bon modèle) |
| Document exportable | absent |
| `get_dvf_comparables` en mode quick | absent (`available_in_modes` advanced / report) — inchangé ici (golden, voir § 9) |
