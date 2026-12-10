# DVF-FORMAT-2 — journal (10/12/2026)

Branche `dvf-format-2`, partie de `4fec9857` (main, mise en production 20). Suite de COMMUNE-RESOLUTION-3 (63876335).
Objet : auditer les fonctions Edge (hors market-study-investisseur-v1, market-study-promoteur-v1, smartscore-enriched-v3,
risk-study-v1, copilot-chat) qui lisent DVF / BPE / INSEE par code commune, chercher le même défaut de format
(code INSEE complet contre suffixe DVF, zéro de tête, arrondissements PLM, outre-mer, Corse), corriger.

## Formats vérifiés en base (SELECT, projet fwvrqngbafqdaekbdfnm)

| Table / RPC | Clé | Format constaté |
|---|---|---|
| `dvf`, `dvf_2025_s1_typed` | `code_departement` + `code_commune` | suffixe sans zéro (64/65 : 95 ventes ; « 64065 » : 0 ; aucun code à 5 caractères) |
| `dvf_2025_s1` (RPC `get_dvf_stats_for_cp_type`, `get_dvf_stats`) | `code_postal` | SANS zéro de tête : 391 172 lignes à 4 caractères (« 1000 »…« 9800 ») ; RPC('06000','Appartement') = 0, RPC('6000') = 4 368 |
| `insee_communes_stats` | `code_commune` | communes seulement (75056/69123/13055/2A004/97411 : 1 ; arrondissements : 0) |
| `insee_socioeco_communes`, `insee_demographie_communes` | `code_commune` | communes ET arrondissements (5 caractères) |
| `insee_grille_densite` | `code_insee` | communes seulement |
| `bpe_depcom_aggregates` | `depcom` | arrondissements seulement (75116 : 1 ; 75056 : 0), 23 520 lignes |
| `logements_sociaux_sru` | `code_insee` | commune (75056, 69123, 13055 ; 0 arrondissement ; 0 Corse) |
| `logements_sociaux_sne_commune` | `code_insee` | 13055, 69123 ; 1 060 lignes Corse (2A/2B) |
| `logements_sociaux_rpls` | `code_insee` | table VIDE (0 ligne) |
| RPC `get_dvf_market_stats_commune`, `dvf_market_trend_commune_v1` | `p_code_commune` seul | filtre `code_commune = p_code_commune` SANS département |

## Audit fonction par fonction

Voir le rapport final (tableau). Résumé : 2 fonctions corrigées (besoin-logements-sociaux, smartscore-enriched-v4) ;
défauts signalés sans correction sur des fonctions sans appelant (banque-market-v1, promoteur-v1, smartscore-ultra-v1,
populate-commune-cp-map-v1) ; aucun défaut dans les autres.

## Corrections

1. `besoin-logements-sociaux/index.ts` — `resolveCommune` : code INSEE valide (dont 2A/2B) → `communeParente` avant
   geo.api `/communes/{code}` (qui ne sert pas les arrondissements). 69386 → 69123, 13216 → 13055, 75101 → 75056
   (même règle que 75116, déjà ramené à 75056 par le repli code postal). Avertissement « Arrondissement … : inventaire
   SRU tenu à la commune entière ». Codes postaux : comportement inchangé.
2. `smartscore-enriched-v4/index.ts` — (a) code postal « 0xxxx » → « xxxx » pour `get_dvf_stats_for_cp_type` ;
   (b) `insee_communes_stats` : repli sur la commune parente pour un arrondissement (+ note) ; (c) lecture de la clé
   `commune_insee` envoyée par le front (quartierApi.ts), jusqu'ici ignorée.

`_shared/commune/resolution.ts` réutilisé sans modification (normaliserInsee, communeParente).

## Tests

- `besoin-logements-sociaux/dvf-format-2.test.ts` (8) : 5 rouges avant (69386, 13216, 75101, 2A004, avertissement), 8 verts après.
- `smartscore-enriched-v4/dvf-format-2.test.ts` (11) : 6 rouges avant (06000, 01000, commune_insee 64065, 69386, 13216, 75116), 11 verts après.
- Non-régression : `_shared/commune/resolution.test.ts` (6), `market-study-investisseur-v1/commune-resolution-3.test.ts` (5),
  `market-study-promoteur-v1/commune-resolution-3.test.ts` (8) : verts (fichiers non modifiés).

## Tailles (scripts/taille-fonction.mjs --max 4000000)

| Fonction | Avant | Après |
|---|---|---|
| besoin-logements-sociaux | 17 529 o (1 fichier) | 30 430 o (3 fichiers : + resolution.ts, georisques/insee.ts) |
| smartscore-enriched-v4 | 25 890 o (2 fichiers) | 38 895 o (4 fichiers) |
