# COMMUNE-RESOLUTION-3 — journal (10/12/2026)

Branche `commune-resolution-3`, partie de `mpp-integration-19` (06c4dc4f = production 902f1478 + lot 19).
Périmètre : `market-study-investisseur-v1`, `market-study-promoteur-v1`, `smartscore-enriched-v3`.
`copilot-chat` et `risk-study-v1` non touchés. Aucune migration, aucun déploiement, rien sur GitHub.

## 1. Défauts (diagnostic COMMUNE-RESOLUTION-2, relus sur 06c4dc4f)

| # | Fonction | Lieu (avant) | Défaut |
|---|----------|--------------|--------|
| 1 | market-study-investisseur-v1 | `resolveCommune` l. 801-826 | Le reverse geo.api `/communes?lat&lon` passe en premier ; son code (75056 / 69123 / 13055) remplace le code transmis (75116, 6938x, 132xx). Résultat : DVF sur « 56 » / « 123 » / « 55 » (0 ligne), donc repli départemental ; BPE sur 75056 (table indexée à l'arrondissement), donc vide. |
| 2 | market-study-promoteur-v1 | `resolveCommune` l. 406-422, appel l. 1704-1715 | Le code INSEE du payload est ignoré. Si geo.api ne répond pas, la commune vaut null et l'étude est vide partout. |
| 2bis | market-study-promoteur-v1 | `fetchDvfFromSupabase` l. 465-474 | Hors Paris/Lyon/Marseille, `dvfCommuneCode = codeInsee` (« 64065 ») alors que la base stocke « 65 » : DVF toujours départemental. De plus, tout le 69 et tout le 13 recevaient le préfixe d'arrondissement : Villeurbanne 69266 → « 366 » (0 ligne) et **Aix-en-Provence 13001 → « 201 » = MARSEILLE 1ER (965 ventes)**, soit les prix d'une autre ville. |
| 3 | smartscore-enriched-v3 | `resolveArrondissementCode` l. 1011-1032 | geo.api est appelé sans `type=arrondissement-municipal` et rend donc 75056 ; la boucle sur `codesPostaux` prend le premier (75001 → 75101). Tout point de Paris, Lyon ou Marseille tombe dans le 1er arrondissement. Le repli BAN n'existait que pour Paris, et le code postal 75116 manquait. |

## 2. Preuves en base (lecture seule, projet fwvrqngbafqdaekbdfnm, 10/12)

`dvf` est une vue (union de `dvf_2025_s1` et `dvf_2025_s2`). Colonnes `code_departement` (texte) et `code_commune` (texte : suffixe après le département, **sans zéro de tête**).

| INSEE | code_departement / code_commune | Libellé | Lignes (s1) |
|-------|------------------|---------|-------------|
| 92064 Saint-Cloud | 92 / 64 | SAINT-CLOUD | 704 |
| 64065 Ascain | 64 / 65 | ASCAIN | 95 |
| 2A004 Ajaccio | 2A / 4 | AJACCIO | 2 982 |
| 97411 Saint-Denis (Réunion) | **974** / 11 | SAINT DENIS | 1 335 |
| 75116 | 75 / 116 | PARIS 16 | 5 489 |
| 69386 | 69 / 386 | LYON 6EME | 804 |
| 13216 | 13 / 216 | MARSEILLE 16EME | 291 |
| 69266 Villeurbanne | 69 / 266 | VILLEURBANNE | 2 622 |
| 13001 Aix | 13 / 1 | AIX EN PROVENCE | 4 978 |

Aucune ligne pour 92/064, 92/92064, 64/065, 64/64065, 75/56, 69/123, 13/55, 69/366. En revanche 13/201 = MARSEILLE 1ER (965 lignes).
La requête DVF filtre toujours `code_departement = dept` ET (en périmètre communal) `code_commune = suffixe`.

Autres tables :
- `bpe_equipements` : 75116 → 850 lignes, 69386 → 301, 13216 → 88, 64065 → 18, 97411 → 650. Aucune ligne pour 75056, 69123 ou 13055.
- `bpe_depcom_aggregates` : une ligne pour 75116, 69386, 13216, 64065 et 97411 ; aucune pour les codes de commune.
- `insee_grille_densite` : 75056, 69123, 13055, 64065 et 97411 présents ; **aucun arrondissement**. L'urbanité se lit donc sur la commune parente.
- `insee_socioeco_communes` et `insee_demographie_communes` ont les arrondissements et les communes ; `insee_communes_stats` n'a que les communes (l'évolution de population se replie alors sur socioeco, sans changement de code).

## 3. Corrections

- **Nouveau module pur `_shared/commune/resolution.ts`** (importé seulement par les deux études de marché) :
  - `retenirCommune` : le code transmis valide fait foi. Le reverse ne complète nom, département et région que s'il porte le même code ou la commune parente. La population n'est reprise que si le reverse porte exactement le code transmis. La source est l'une de `geo_api`, `geo_api_commune_parente`, `transmis` ou `hors_ligne`.
  - `reverseGeoApi` (le réseau est injecté).
  - `codeCommuneDvf`, `departementDeInsee` (97x sur 3 caractères, 2A/2B), `communeParente`, `nomArrondissement`, `premierInseeValide`.
  - La table des arrondissements est celle de `_shared/georisques/insee.ts`, importée **sans modification**.
- **Investisseur (v1.5.2)** :
  - `resolveCommune` passe par `retenirCommune`. Le message « injoignable » ne sort que si le reverse est vraiment nul.
  - Le libellé de repli et l'urbanité (`fetchIsUrbanFromInsee`) sont lus sur `communeParente(code)`.
  - `dvfCodeCommuneFromInsee` délègue à `codeCommuneDvf` : métropole et Corse inchangées, l'outre-mer devient juste.
- **Promoteur (v1.3.25)** :
  - `inseeConnu = premier valide de (commune_insee, code_insee, parcel_id[0..5])`.
  - `resolveCommune(lat, lon, inseeConnu)`, avec un repli hors ligne `{code_insee, departement}`.
  - `codeInseeCommune = communeParente(code)` (clé de la taxe foncière).
  - `codeInsee` = l'arrondissement transmis s'il y en a un, sinon `resolveArrondissementInsee`.
  - Le code DVF passe par `codeCommuneDvf` (corrige 2bis, le 69, le 13 et l'outre-mer).
- **Smartscore** : `resolveArrondissementCode` est déplacé dans `smartscore-enriched-v3/arrondissement.ts` pour être testé.
  - geo.api est appelé avec `&type=arrondissement-municipal`, paramètre accepté par `/communes` : il remplace le filtre de type par défaut. Il est déjà utilisé en production par `market-study-promoteur-v1/resolveArrondissementInsee`.
  - La boucle `codesPostaux` est supprimée.
  - Le repli BAN reverse est étendu à Lyon et Marseille, avec le code postal 75116 ajouté. Un code postal n'est retenu que s'il désigne un arrondissement de la ville attendue.
  - Un arrondissement transmis reste conservé (source `direct`).

### Fichiers `_shared` et graphe des imports
- Ajoutés : `_shared/commune/resolution.ts` et son test, ainsi que le banc de test `_shared/commune/__banc__/*.mjs`, qui n'est importé par aucune fonction.
- Importé sans modification : `_shared/georisques/insee.ts`. Il est déjà importé par risk-study-v1, banque-risques-v1, marchand-risques-v1 et ppr-detail-v1, et le fichier ne change pas : **aucune autre fonction ne change de comportement**.
- `_shared/commune/resolution.ts` est importé uniquement par market-study-investisseur-v1 et market-study-promoteur-v1.

## 4. Tests

Commande : `node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <fichier>`.

Banc « handler complet » (`_shared/commune/__banc__/`) : le `index.ts` réel est importé sous Node. `serve` capture le handler, le client Supabase factice enregistre chaque requête (table et filtres) et le fetch est simulé. Rien ne sort de la machine : geo.api est bloqué sur la VM et simulé.

| Fichier | Après | Sur la base (index.ts de 06c4dc4f) |
|---------|-------|------------------------------|
| `market-study-investisseur-v1/commune-resolution-3.test.ts` | 5/5 | 4 rouges (75056 ≠ 75116, 69123 ≠ 69386, 13055 ≠ 13216 ; hors délai : nom null et urbanité « population »). La non-régression Ascain est verte des deux côtés. |
| `market-study-promoteur-v1/commune-resolution-3.test.ts` | 8/8 | 7 rouges (code ignoré ; hors délai, commune null, étude vide ; IDU ; Ascain « 64065 » ; outre-mer). La non-régression « point du 16e sans code » est verte des deux côtés. |
| `smartscore-enriched-v3/commune-resolution-3.test.ts` | 5/5 | 4 rouges avec le bloc de HEAD reconstitué (75101 ≠ 75116, 69381 ≠ 69386, pas de BAN à Lyon et Marseille, pas de « 1er inventé »). Le test « transmis conservé » est vert des deux côtés. |
| `_shared/commune/resolution.test.ts` | 6/6 | n/a (nouveau module) |

Tests existants :
- Les trois fonctions n'ont **aucun test existant**, et aucun test du front ne les vise (`git grep`).
- Les 84 fichiers de test de `_shared` donnent 455 tests sur la base (413 réussis, 42 échecs) et 461 après (419 réussis, 42 échecs).
- **Les 42 échecs sont exactement les mêmes avant et après.** Ils viennent de l'extraction partielle (disque de la VM plein) : fichiers absents comme `supabase/migrations`, `_data/ascain-uc-articles.json`, `copilot-chat/index.ts` ou `src`. Aucun ne touche à la résolution de commune.
- Aucun test existant n'a été modifié et aucun golden n'a été régénéré.

## 5. Taille des fonctions (`node scripts/taille-fonction.mjs <fn> --max 4000000`)

| Fonction | Avant | Après |
|----------|-------|-------|
| market-study-investisseur-v1 | 2 fichiers, 177 041 o | 4 fichiers, 190 018 o |
| market-study-promoteur-v1 | 2 fichiers, 110 382 o | 4 fichiers, 123 995 o |
| smartscore-enriched-v3 | 9 fichiers, 213 693 o | 10 fichiers, 215 651 o |

## 6. À redéployer

`market-study-investisseur-v1`, `market-study-promoteur-v1`, `smartscore-enriched-v3`. Aucune autre fonction.

## 7. Essais réels à faire après déploiement

1. Étude de marché **investisseur** sur une adresse du 16e (ex. 29 avenue Georges Mandel, IDU 75116000DT0032) : `meta.commune_insee = 75116`, `core.dvf.perimetre = commune` (« PARIS 16 », environ 5 500 ventes au 1er semestre), BPE non vide, `transport.is_urban_source = insee`.
2. La même étude en **promoteur** : `commune_insee = 75116`, DVF au périmètre `75/116`, BPE de l'arrondissement (agrégat 75116).
3. **Lyon 6e** (69386) dans les deux études : DVF `69/386`, BPE 69386.
4. **Ascain** (64065) en promoteur : journal `[DVF] granularité: 64/65 (… tx)`, et non plus « dept 64 » (95 ventes au 1er semestre en base).
5. **Smartscore** sur une adresse du 16e : arrondissement `75116`, source `geoapi_direct`, et non plus 75101.
6. Bonus : promoteur sur **Aix-en-Provence** (13001). Le DVF doit être « AIX EN PROVENCE » (13/1) et non plus MARSEILLE 1ER (13/201).
