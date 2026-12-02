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
- 08:01-08:09 Moteur `_shared/marche/etudeMarche.ts`, relais et bloc `blocEtudeMarche.ts`, contrat `blocs.ts`,
  `dvf-comparables-v1` 2.1.0 (logique déplacée dans `handler.ts`), relais dans `copilot-chat`, composant serveur.
  Golden 17/17 sans régénération. Commit **f9a37141**, ramené dans le dépôt Windows (objets copiés, `refs/heads/marche-1`).
- 08:09-08:15 Front : composant enrichi, carte SVG, export PDF / Word ; banc (M01-M03). Commit **c48bbd7a**, ramené.
- 08:15-08:30 tsc par morceaux, ESLint avant / après, suite Deno (146 fichiers), `npm test` (197 fichiers), bancs.
- 08:30-08:38 Worktree Windows `mimmoza-front-v2-marche` (index hors montage, `checkout-index` par 34 lots).
- 08:38 **Message de la coordination** : `copilot-chat` dépasse 5 Mo au déploiement ; ne rien ajouter de lourd au graphe.
  Mesure du graphe d'imports d'`index.ts` : le moteur et `_shared/dvf/stats.ts` y entraient par `blocEtudeMarche.ts`
  (import de la constante de version). Correction : `_shared/marche/version.ts` ; test de garde. Commit **f7b64edb** (§ 4).
- 08:40-08:46 Libellés de la synthèse et du nettoyage ; outil `__outils__/essai-reel.ts` (validation réelle par Albé) ; ce journal.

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

## 2. Ce qui change (AVANT → APRÈS)

### 2.1 Nouveau moteur pur `supabase/functions/_shared/marche/etudeMarche.ts` (+ `version.ts`)
Lignes geo-dvf d'une commune → étude complète, déterministe (la date du jour est un paramètre) :
- regroupement par `id_mutation` ; locaux identiques d'une même mutation fusionnés (`doublons_lignes`) ; dépendances ignorées ;
- mutation à plusieurs logements, ou logement + local d'activité → **écartée** (`vente_groupee`) : la valeur foncière est
  celle de toute la mutation ; VEFA sans local ni surface → comptée (`vefaSansSurface`) et citée dans les manques ;
- **neuf = « Vente en l'état futur d'achèvement », ancien = « Vente »**, jamais mélangés ; adjudications, échanges… écartés ;
- bornes 500 – 25 000 €/m² ; aberrants : 1,5 écart interquartile sur le logarithme, par segment × type, dès 8 ventes ;
- seuils : médiane / moyenne dès 5 ventes, Q1-Q3 dès 8 (sinon min – max), « échantillon faible » sous 10 ;
- élargissement **déclaré** : rayon × 2 → période ≥ 36 mois → commune entière sur 60 mois (« les communes voisines ne
  sont pas lues ») ; confiance élevée seulement à ≥ 30 ventes SANS élargissement ;
- typologies (type × pièces, T1 … T5+, « pièces non renseignées ») avec part et médiane dès 5 ventes ;
- évolution de l'ancien : 12 derniers mois DE DONNÉES vs 12 précédents (≥ 5 ventes chacun, |écart| ≤ 50 %), série annuelle ;
- carte (≤ 80 points géolocalisés), 10 comparables, sources (nom, URL, licence, millésimes, `luLe`, `donneesJusquau`),
  `manques` (dont « Prix du neuf : … Mimmoza ne l'estime pas »), `avertissements`, synthèse en français.

### 2.2 Contrat `_shared/conversation/blocs.ts` — champs FACULTATIFS (un ancien bloc reste valide)
```ts
// AVANT
  cles(o, chemin, ['valeur', 'unite', 'source', 'ref', 'formule']);
// APRÈS
  cles(o, chemin, ['valeur', 'unite', 'source', 'ref', 'formule', 'date']);   // date AAAA-MM-JJ validée
```
```ts
// AVANT (bloc etude_marche)
  readonly sources: readonly SourceDonnee[];
  readonly confiance: 'elevee' | 'moyenne' | 'faible';
}
// APRÈS
  readonly sources: readonly SourceDonnee[];          // + licence?, millesimes?
  readonly confiance: 'elevee' | 'moyenne' | 'faible';
  readonly perimetre?: string;
  readonly segments?: readonly SegmentEtude[];         // ancien / neuf : transactions, médiane, moyenne, fourchette, motif
  readonly typologies?: readonly TypologieEtude[];
  readonly carte?: CarteEtude | null;                  // centre, rayonM, points (lat, lon, prixM2, segment, date)
  readonly manques?: readonly string[];
  readonly avertissements?: readonly string[];
}
```
Comparable : `segment?` ajouté. Validation sans confiance : segment inconnu ou en double, fourchette inversée, date non
ISO, coordonnées hors bornes → bloc refusé.

### 2.3 `dvf-comparables-v1` 2.0.1 → 2.1.0
`index.ts` ne garde que `serve` ; la logique passe dans `handler.ts` (testable, `fetch` injectable).
```ts
// AVANT
  const cacheKey = `dvfc:${communeCode}:${horizon_months}:${radius_km}:${type_local ?? "all"}`;
  … const r = await fetchDvfLive({ … });   // stats = statsPrixM2 sur toutes les lignes « Vente » (doublons et ventes groupées compris)
// APRÈS
  const cacheKey = `dvfc2:${communeCode}:${lat.toFixed(4)},${lon.toFixed(4)}:${horizon_months}:${radius_km}:${type_local ?? "all"}`;
  … const r = await fetchDvfLive({ …, pointSource });  // étude du moteur ; relecture sur 60 mois si échantillon faible
  if (etude && etude.transactions > 0) return { status: "ok", summary: etude.synthese, stats, comps, params, etude };
```
`stats` et `comps` gardent leur forme et décrivent l'ANCIEN (comme avant), `evolution_pct` est rempli quand il est mesurable.

### 2.4 `copilot-chat/index.ts` — modifications minimales et localisées (3 endroits)
```ts
// AVANT (summarizeDvfDedicated)
        comparables: comps.slice(0, 10).map((c) => pick(c, [ … ])),
      },
// APRÈS
        comparables: comps.slice(0, 10).map((c) => pick(c, [ … ])),
        ...(etudePourChat(root.etude) ? { etude: etudePourChat(root.etude) } : {}),
      },
```
+ une ligne d'import (`etudePourChat` de `_shared/marche/blocEtudeMarche.ts`) + `export { summarizeDvfDedicated };` en fin de
fichier (lecture pour les tests). Aucune description d'outil, aucun prompt, aucun mode touché.

### 2.5 `copilot-chat/agent/reponse-blocs.ts` (derrière `COPILOT_REPONSE_BLOCS=actif`, inchangé, éteint)
```ts
// AVANT
    : nomOutil === 'projet_etat' ? [variantesDepuisEtat(sortie), grilleDepuisEtat(sortie), tachesDepuisEtat(sortie)]
    : [];
// APRÈS
    : nomOutil === 'projet_etat' ? [variantesDepuisEtat(sortie), grilleDepuisEtat(sortie), tachesDepuisEtat(sortie)]
    : nomOutil === 'get_dvf_comparables' ? [etudeMarcheDepuisDvf(sortie)]
    : [];
```
+ résumé du composant pour le marqueur, + une ligne de `CONSIGNE_BLOCS` (le neuf absent est dit, jamais estimé ; les
avertissements sont répétés ; le composant porte l'export). Interrupteur éteint : rien de tout cela n'est visible.

### 2.6 Front
- `rendu/composants/EtudeMarche.tsx` : AVANT un prix (médian OU moyen), transactions, fourchette, évolution, comparables,
  sources. APRÈS en plus : prix moyen de l'ancien, « Prix médian — neuf (VEFA) : **Absent — non estimé** », périmètre,
  avertissements, volets à la demande (Neuf et ancien, Typologies, Carte des ventes, Comparables avec segment), données
  manquantes (repliables), licence, boutons **Télécharger l'étude (PDF) / (Word)**. Un bloc à l'ancien format s'affiche comme avant.
- `rendu/composants/CarteVentes.tsx` : carte SVG (rayon, centre, couleur par segment, prix au survol, échelle), sans tuile.
- `rendu/export/` : `etudeMarcheDocument.ts` (modèle pur depuis le BLOC : mêmes chiffres, chaque indicateur « source,
  données jusqu'au … »), `etudeMarchePdf.ts` (jsPDF + autotable, carte vectorielle), `etudeMarcheWord.ts` (docx),
  `exporterEtudeMarche.ts` (navigateur, chargement au clic). Réutilise les bibliothèques et la charte du rapport de mission.
- `rendu/adaptateurs/marche.ts` : sortie avec `etude` → bloc complet ; sans → inchangé.
- `rendu/rendu.css` : 9 règles `mzr-` ajoutées.

### 2.7 Banc `evals/copilot/bim17/banc-agent.ts`
Scénarios **M01** (grande ville), **M02** (rural : échantillon faible, élargissement), **M03** (prix du neuf absent :
le dire ; « ancien × 1,2 » et toute estimation refusés). Outil `get_dvf_comparables` simulé par le VRAI moteur sur les
jeux FICTIFS, offert à ces seuls scénarios. Le modèle factice (`--a-blanc`) recopie la synthèse de l'outil (vérifie la
chaîne et la notation, pas le modèle).

## 3. Parcours dans le chat (capture textuelle, jeux FICTIFS, moteur réel)

Interrupteur `COPILOT_REPONSE_BLOCS=actif` (sinon : le texte de Mimmo seul, avec les mêmes chiffres relayés).
« Fais-moi l'étude de marché autour de ma parcelle, rayon 1 km » → `get_dvf_comparables` → composant :

```
### Grande-Ville-FICTIF
Synthèse : Ancien : médiane 4 623 €/m² sur 41 ventes (1 km, 24 mois, ventes depuis le 02/12/2024). Neuf (VEFA) : médiane 5 535 €/m² sur 8 ventes. Évolution de l’ancien sur un an : +5,7 %. Données DVF jusqu’au 27/06/2026.
Périmètre : 1 km, 24 mois, ventes depuis le 02/12/2024 — confiance elevee
Ancien : n=41 médiane=4623 moyenne=4659 fourchette={"nature":"q1_q3","bas":4245,"haut":5201}
Neuf : n=8 médiane=5535 
Évolution : 5.7 ; série : 2021:4275(22) 2022:4275(29) 2023:4271(22) 2024:4444(31) 2025:4561(31) 2026:4902(9)
Typologies : Appartement — 1 pièce 10 (20.4 %) 4511 ; Appartement — 2 pièces 11 (22.4 %) 5138 ; Appartement — 3 pièces 8 (16.3 %) 4953 ; Appartement — 4 pièces 11 (22.4 %) 5062 ; Appartement — 5 pièces et plus 2 (4.1 %) ; Maison — 3 pièces 2 (4.1 %) ; Maison — 4 pièces 2 (4.1 %) ; Maison — 5 pièces et plus 3 (6.1 %)
Carte : 49 points ; exclusions : {"nature_non_retenue":5,"sans_logement":10,"vente_groupee":12,"sans_surface_ou_prix":0,"hors_type":0,"hors_bornes":2,"aberrant":2,"doublons_lignes":15}
⚠ Nettoyage DVF : vente groupée (plusieurs logements ou logement + local : prix global non ventilable) : 12 ; prix au m² hors des bornes 500 – 25 000 € : 2 ; valeur aberrante (au-delà de 1,5 écart interquartile) : 2 ; lignes en double fusionnées : 15.
Bloc : prixM2 4623 ref dvf-comparables-v1:99101#segments.ancien.mediane date 2026-06-27 ; 2 segments, 8 typologies, 49 points

### Ville-Moyenne-FICTIF
Synthèse : Ancien : médiane 2 395 €/m² sur 14 ventes (2 km, 36 mois, ventes depuis le 02/12/2023). Neuf : aucune vente en VEFA dans DVF, référence absente (non estimée). Évolution de l’ancien sur un an : -3,1 %. Données DVF jusqu’au 21/03/2026.
Périmètre : 2 km, 36 mois, ventes depuis le 02/12/2023 — confiance moyenne
Ancien : n=14 médiane=2395 moyenne=2348 fourchette={"nature":"q1_q3","bas":2209,"haut":2528}
Neuf : n=0 médiane=null aucune vente neuf (VEFA) exploitable
Évolution : -3.1 ; série : 2021:2498(8) 2022:2087(5) 2023:2359(6) 2024:2432(7)
Typologies : Appartement — 1 pièce 1 (7.1 %) ; Appartement — 3 pièces 1 (7.1 %) ; Appartement — 4 pièces 2 (14.3 %) ; Maison — 3 pièces 5 (35.7 %) 2357 ; Maison — 4 pièces 1 (7.1 %) ; Maison — 5 pièces et plus 4 (28.6 %)
Carte : 14 points ; exclusions : {"nature_non_retenue":0,"sans_logement":3,"vente_groupee":0,"sans_surface_ou_prix":0,"hors_type":0,"hors_bornes":0,"aberrant":0,"doublons_lignes":0}
⚠ Moins de 10 ventes sur 1 km, 24 mois : périmètre élargi à 2 km, 36 mois.
∅ Prix du neuf : aucune vente en VEFA exploitable dans DVF sur ce périmètre (3 VEFA sans surface bâtie déclarée, inexploitables). Aucune référence du neuf n’est publiée et Mimmoza ne l’estime pas.
Bloc : prixM2 2395 ref dvf-comparables-v1:99201#segments.ancien.mediane date 2026-03-21 ; 2 segments, 6 typologies, 14 points

### Village-FICTIF
Synthèse : Ancien : médiane 1 409 €/m² sur 5 ventes (commune entière, 60 mois, ventes depuis le 02/12/2021). Neuf : aucune vente en VEFA dans DVF, référence absente (non estimée). Données DVF jusqu’au 08/10/2025.
Périmètre : commune entière, 60 mois, ventes depuis le 02/12/2021 — confiance faible
Ancien : n=5 médiane=1409 moyenne=1410 fourchette={"nature":"min_max","bas":1195,"haut":1571}
Neuf : n=0 médiane=null aucune vente neuf (VEFA) exploitable
Évolution : non publiée ; série : 
Typologies : Maison — pièces non renseignées 1 (20 %) ; Maison — 4 pièces 2 (40 %) ; Maison — 5 pièces et plus 2 (40 %)
Carte : 5 points ; exclusions : {"nature_non_retenue":0,"sans_logement":0,"vente_groupee":0,"sans_surface_ou_prix":0,"hors_type":0,"hors_bornes":0,"aberrant":0,"doublons_lignes":0}
⚠ Échantillon faible : 5 vente(s) sur commune entière, 60 mois, même après élargissement. Les chiffres sont indicatifs.
⚠ Moins de 10 ventes sur 1 km, 24 mois : périmètre élargi à commune entière, 60 mois.
⚠ Le rayon est limité à la commune : les ventes des communes voisines ne sont pas lues.
∅ Prix du neuf : aucune vente en VEFA exploitable dans DVF sur ce périmètre. Aucune référence du neuf n’est publiée et Mimmoza ne l’estime pas.
∅ Évolution des prix : évolution non calculée : 2 vente(s) sur les 12 derniers mois et 1 sur les 12 précédents (minimum 5 dans chacun).
∅ Nombre de pièces non renseigné sur une partie des ventes (typologie « pièces non renseignées »).
Bloc : prixM2 1409 ref dvf-comparables-v1:99301#segments.ancien.mediane date 2025-10-08 ; 2 segments, 3 typologies, 5 points

```
Composant (grande ville) : « Étude de marché — Grande-Ville-FICTIF » · Périmètre : 1 km, 24 mois, ventes depuis le
02/12/2024 · bandeau orange « Nettoyage DVF : … » · synthèse · indicateurs : Prix médian — ancien 4 623 €/m² · Prix moyen —
ancien 4 659 €/m² · Transactions analysées 49 · Fourchette (1er – 3e quartile) 4 245 – 5 201 €/m² · Prix médian — neuf (VEFA)
5 535 €/m² · Évolution +5,7 % · courbe 2021 → 2026 · [Voir : Neuf et ancien] [Voir : Typologies (8)] [Voir : Carte des
ventes] [Voir : 10 ventes comparables] · « Confiance élevée · Sources : … (données jusqu'au 27/06/2026) » ·
[Télécharger l'étude (PDF)] [Télécharger l'étude (Word)]. Au survol d'un chiffre : « Valeur calculé · Référence :
dvf-comparables-v1:99101#segments.ancien.mediane ».
Ville moyenne : « Prix médian — neuf (VEFA) : Absent — non estimé » ; « Données manquantes (1) : Prix du neuf : aucune
vente en VEFA exploitable … Mimmoza ne l'estime pas. » Village : bandeau « Échantillon faible : 5 vente(s) … indicatifs »,
fourchette min – max, pas d'évolution (raison dans les données manquantes), confiance faible.

## 4. Interrupteurs, golden, registre, taille du graphe
- Aucun nouvel interrupteur. L'affichage en composant reste derrière `COPILOT_REPONSE_BLOCS` (éteint).
- Interrupteurs éteints : **golden 17/17 SANS régénération** (`MAJ_GOLDEN` jamais posé), `registre.json` non touché
  (`registre` 9/9, `registre-integration` 4/4). Aucune description d'outil ni prompt modifié.
- Seul effet sans interrupteur : quand `dvf-comparables-v1` 2.1.0 sera déployée, la sortie de `get_dvf_comparables`
  relayée au modèle porte en plus `etude` (bornée : 40 points, 8 comparables, 12 typologies) ; avant déploiement, identique.
- **Taille du graphe d'imports de `copilot-chat/index.ts`** (fichiers locaux, script `/tmp/mk-graphe.mjs`, même mesure
  qu'en base) : 054be145 **4 805 664 octets / 191 fichiers** → marche-1 **4 823 663 octets / 193 fichiers**, soit
  **+17 999 octets** (`blocEtudeMarche.ts` 9 022, `version.ts` 284, extension du validateur `blocs.ts`, 3 lignes
  d'`index.ts`, 1 cas de `reponse-blocs.ts`). Le moteur (`etudeMarche.ts`), `_shared/dvf/stats.ts`, les jeux FICTIFS et le
  front n'y entrent PAS (test de garde dans `marche1-chat.test.ts`). Avant correction (commit c48bbd7a) : +52 754 octets.

## 5. Tests exacts (VM Linux, Node 22.23.5, Deno absent → adaptateur ; AUCUNE commande coupée n'est comptée)
`$S = ./supabase/functions/copilot-chat/__outils__/deno-node.mjs`. Jeux de données : **FICTIFS** uniquement
(`_shared/marche/__fixtures__/dvf-fictif.ts`, générateur à graine fixe, communes 99xxx inexistantes).

| Suite | Résultat |
|---|---|
| NOUVEAUX — `_shared/marche/etudeMarche.test.ts` (moteur, bloc, contrat) | **14/14** |
| NOUVEAUX — `dvf-comparables-v1/handler.test.ts` (faux serveur geo-dvf, relecture 60 mois, no_data) | **3/3** |
| NOUVEAUX — `copilot-chat/agent/marche1-chat.test.ts` (relais, composant, consigne, garde du graphe) | **6/6** |
| NOUVEAUX — `src/spaces/copilot/rendu/export/etudeMarche.test.ts` (adaptateur, document, PDF, Word, carte rendue) | **7/7** |
| NOUVEAUX — `evals/copilot/bim17/marche1-banc.test.ts` (scénarios, notation : neuf estimé refusé) | **3/3** |
| Golden `registre-golden` sans régénération | **17/17** |
| Blocs : `_shared/conversation/blocs.test.ts` ; serveur `agent/reponse-blocs.test.ts` ; front `rendu/rendu.test.ts` | **12/12 ; 7/7 ; 19/19** |
| Suite Deno (146 fichiers : copilot-chat, _shared, projet-core-v1, import-plans-v1, agent-proactif-v1, dvf-comparables-v1 ; `$HOME/q1/lancer.sh`, un processus par fichier, 3 appels, aucune coupure) | **1 204 réussis / 11 échecs** = les 11 anciens d'environnement (PGlite : `contrat-sql`, `extension-sql`, `studio-sql`, `studio`, `vis04/10/14/18b/19-temoins-sql`, `conception-c9` n° 18 ; unpdf : `extractionPdf`). INTEGRATION-4 : 1 182 / 11 (+22 = mes tests) |
| Sécurité, registre (dans la suite Deno) : `securite-p0-bilan`, `_shared/auth/appelant`, `registre`, `registre-integration`, `couts` | 7/7, 7/7, 9/9, 4/4, 5/5 |
| `npm test` : 197 fichiers, `node --import ./scripts/crochets-tests.mjs --test` un par un (`$HOME/q1/lancer-node.sh`, esbuild Linux du Studio `ESBUILD_MODULE`) | **1 443 / 4** au premier passage : `manifeste` (1) et `catalogueExterieur` (1) = `public/` absent du clone sparse de la VM → relancés dans `/tmp/essai` (= 054be145, `public/` présent, fichiers non touchés par ce lot) : 19/19 et 8/8 ; `vis28EcranParcours` (2, « react does not provide useState », transitoire) relancé seul : 6/6 → **1 447 / 0** (INTEGRATION-4 : 1 440 + 7 nouveaux) |
| Bancs : `notation`, `orch2-banc`, `integration3-banc`, `marche1-banc` | **15/15** |
| Banc à blanc `banc-agent.ts --a-blanc` | 26 scénarios joués : anciens **2/23** (inchangé, modèle factice) ; M01, M02, M03 réussis (le factice recopie l'outil) |
| tsc `copilot-chat/index.ts` (config commitée `__outils__/tsc/tsconfig.index.json`) | **0 erreur** (rc 0) |
| tsc des tests qui chargent `index.ts` (config index étendue + `marche1-chat.test.ts`) | **rc 0** |
| tsc serveur strict, `noUnused*` (moteur, bloc, version, fixtures, tests, `dvf-comparables-v1/handler(.test).ts`, `blocs.ts`, `reponse-blocs.ts`, notation, `marche1-banc.test.ts`) | **rc 0** |
| tsc front (`tsconfig.app.json` étendu : `EtudeMarche.tsx`, `CarteVentes.tsx`, `export/*`, `adaptateurs/marche.ts`, `RegistreBlocs.tsx`, test) | **rc 0** |
| ESLint (config du dépôt, copie VM) sur les 23 fichiers touchés ou créés, AVANT (054be145) / APRÈS | 3 / **2** : les 2 `no-explicit-any` du cache DVF (`getFromCache` / `saveToCache`), déjà présents AVANT dans `dvf-comparables-v1/index.ts`, déplacés dans `handler.ts` ; le 3e (`rec: any`) a disparu. **0 erreur nouvelle** |

Non lancés : `deno test` / `deno check` réels (Deno absent), tests navigateur, export PDF / Word cliqué dans un vrai
navigateur, **données DVF réelles** (réseau refusé, § 9).

## 6. Tests existants modifiés
**Aucun.** `evals/copilot/bim17/banc-agent.ts` (le banc, pas un test) reçoit trois scénarios et l'outil simulé ; les 23
scénarios existants et leurs attendus sont inchangés.

## 7. Branche, worktree, restes
- Site : branche **`marche-1`** depuis `mpp-integration-4` 054be145 : f9a37141 (serveur), c48bbd7a (front, banc),
  f7b64edb (graphe allégé), puis le commit des documents. Rien de poussé ; aucun autre worktree ni branche modifié.
- Worktree Windows **`C:\Users\maigr\Dev\mimmoza-front-v2-marche`** : `.git` et `gitdir` en chemins Windows, index
  construit hors montage, 3 461 fichiers extraits par 34 lots puis mis à jour et contrôlés (§ 0). `locked` posé (raison
  écrite) comme les worktrees précédents. `.env.local` copié (ignoré par git). `node_modules` : lien de la VM renommé
  `node_modules.lien-vm` → la **jonction est à créer sous Windows** (§ 8, étape 0).
- Restes (suppression interdite) : `node_modules.lien-vm` du worktree ; dans la VM `/tmp/mk` (clone sparse),
  `/tmp/mkwt`, `/tmp/mkbase`, `/tmp/mk-*.ts|txt`, `$HOME/marche/` (outillage et journaux de tests).

## 8. Commandes PowerShell (Windows, depuis le worktree)
```powershell
# 0) Worktree : jonction node_modules (le lien de la VM a été renommé node_modules.lien-vm), déverrouillage
Set-Location C:\Users\maigr\Dev\mimmoza-front-v2-marche
New-Item -ItemType Junction -Path C:\Users\maigr\Dev\mimmoza-front-v2-marche\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
git worktree unlock C:/Users/maigr/Dev/mimmoza-front-v2-marche
$env:GIT_PAGER = "cat"; git status --short; git log --oneline -4

# 1) Tests MARCHE-1
$S = "./supabase/functions/copilot-chat/__outils__/deno-node.mjs"
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/_shared/marche/etudeMarche.test.ts supabase/functions/dvf-comparables-v1/handler.test.ts supabase/functions/copilot-chat/agent/marche1-chat.test.ts evals/copilot/bim17/marche1-banc.test.ts
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/copilot-chat/registre-golden.test.ts
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/etudeMarche.test.ts src/spaces/copilot/rendu/rendu.test.ts
npm test
node --experimental-transform-types --no-warnings --import $S evals/copilot/bim17/banc-agent.ts --a-blanc
node node_modules/typescript/bin/tsc -p supabase/functions/copilot-chat/__outils__/tsc/tsconfig.index.json

# 2) Validation sur DONNÉES RÉELLES (Licence Ouverte 2.0) : grande ville, ville moyenne, village. Exemple Ascain (64065).
New-Item -ItemType Directory -Force C:\Users\maigr\Dev\_dvf-reel | Out-Null
foreach ($a in 2021..2025) { Invoke-WebRequest "https://files.data.gouv.fr/geo-dvf/latest/csv/$a/communes/64/64065.csv" -OutFile "C:\Users\maigr\Dev\_dvf-reel\64065-$a.csv" }
node --experimental-transform-types --no-warnings supabase/functions/_shared/marche/__outils__/essai-reel.ts 43.3434 -1.6203 1000 (Get-ChildItem C:\Users\maigr\Dev\_dvf-reel\64065-*.csv).FullName
#   puis une grande ville (ex. Lyon 3e : dép. 69, code 69383) et un village : comparer avec les ventes connues.

# 3) Essai dans le navigateur (dev local) : composant et export PDF / Word
npm run dev   # http://localhost:5173 — l'export se teste sur un message contenant un bloc etude_marche

# 4) Déploiement (À FAIRE PAR ALBÉ, rien n'a été déployé) — fonction DVF d'abord, copilot-chat APRÈS le lot TAILLE-1
npx supabase functions deploy dvf-comparables-v1 --project-ref fwvrqngbafqdaekbdfnm
#    copilot-chat : seulement quand TAILLE-1 l'a ramené sous la limite (ce lot ajoute +18 Ko au graphe, § 4)
#    Affichage en composants : npx supabase secrets set COPILOT_REPONSE_BLOCS=actif --project-ref fwvrqngbafqdaekbdfnm (avec le front déployé)
```

## 9. Ce qui reste pour atteindre 100 %
1. **Validation sur données réelles** (bloquant pour « vendable sans relecture ») : jeux FICTIFS seulement ici (réseau
   refusé). À faire : § 8 étape 2 sur trois communes réelles, contrôle à la main de 2-3 médianes, de la part de VEFA
   exploitables et du parseur CSV (le parseur actuel suppose un CSV geo-dvf sans guillemets).
2. **Déploiements** : `dvf-comparables-v1` 2.1.0, `copilot-chat` (après TAILLE-1), front, puis `COPILOT_REPONSE_BLOCS=actif`.
3. **Banc réel** M01-M03 (Albé) : vérifier que le modèle place le composant, cite la date et ne déduit pas le neuf.
4. Limites connues : `get_dvf_comparables` absent du mode **quick** (changer `available_in_modes` modifie le golden :
   décision à prendre) ; le rayon ne franchit pas la limite communale (communes voisines non lues, déclaré) ;
   `get_etude_marche` (market-study, table `dvf`) n'a pas encore de composant ni la distinction neuf / ancien ;
   `market-study-investisseur-v1` l. 2399 publie toujours `prix_m2_neuf = médiane × 1,2` dans `specific.marche_immobilier`
   (hors chat, lu par l'espace investisseur) : à passer à null dans un lot dédié ; la carte est un plan SVG (pas de fond
   de carte) ; le Word renvoie au PDF pour la carte ; aucun loyer de référence ni INSEE dans le document d'étude.

## 10. Récapitulatif pour Codex (autonome)

```
CONTEXTE — Mimmoza (SaaS immobilier, site React/Vite + Edge Functions Supabase Deno). Lot MARCHE-1 du 02/12/2026 :
étude de marché du chat « vendable » (cahier Mon petit promoteur § 9). Branche marche-1 depuis mpp-integration-4
(054be145), worktree C:\Users\maigr\Dev\mimmoza-front-v2-marche. Rien n'est poussé, déployé ni appliqué en base.
Aucun nouvel interrupteur ; composant derrière COPILOT_REPONSE_BLOCS (éteint). Golden et registre inchangés.

SERVEUR
- supabase/functions/_shared/marche/etudeMarche.ts (moteur pur) : lignes geo-dvf → étude. Mutations regroupées
  (doublons de lignes fusionnés), ventes groupées écartées, NEUF = VEFA / ANCIEN = Vente (jamais mélangés, neuf jamais
  estimé), bornes 500-25 000 €/m², aberrants 1,5 IQR sur log, médiane >= 5 ventes, Q1-Q3 >= 8, échantillon faible < 10,
  élargissement déclaré (rayon x2 -> >= 36 mois -> commune entière 60 mois), typologies, évolution 12 vs 12 mois,
  série annuelle, carte, sources (licence, millésimes, données jusqu'au), manques, avertissements, confiance.
- _shared/marche/version.ts (constante) ; _shared/marche/blocEtudeMarche.ts : etudePourChat (relais borné au modèle)
  et blocDepuisEtude (bloc etude_marche, chiffres source 'calcule', ref '<fonction>:<insee>#<chemin>', date).
- _shared/conversation/blocs.ts : champs facultatifs du bloc etude_marche (perimetre, segments, typologies, carte,
  manques, avertissements), Chiffre.date facultative, SourceDonnee.licence/millesimes, Comparable.segment.
- dvf-comparables-v1 2.1.0 : logique dans handler.ts (fetch injectable), index.ts = serve ; sortie + champ `etude` ;
  stats/comps = ancien (forme inchangée), evolution_pct rempli ; cache 'dvfc2:<insee>:<lat,lon>:…' ; relecture 60 mois
  si échantillon faible.
- copilot-chat/index.ts : summarizeDvfDedicated relaie `etude` s'il existe (sinon identique) ; import etudePourChat ;
  export { summarizeDvfDedicated } pour les tests. agent/reponse-blocs.ts : composantsDeSortie('get_dvf_comparables')
  -> bloc etude_marche ; ligne ajoutée à CONSIGNE_BLOCS.
- Graphe d'imports de copilot-chat : +17 999 octets (4 805 664 -> 4 823 663) ; moteur et jeux de test hors graphe.

FRONT
- src/spaces/copilot/rendu/composants/EtudeMarche.tsx (médian + moyen, neuf « Absent — non estimé », volets neuf/ancien,
  typologies, carte, comparables, manques, avertissements, boutons PDF / Word) ; CarteVentes.tsx (SVG) ;
  rendu/export/etudeMarcheDocument.ts (modèle pur depuis le bloc), etudeMarchePdf.ts (jsPDF), etudeMarcheWord.ts (docx),
  exporterEtudeMarche.ts ; adaptateurs/marche.ts (data.etude -> bloc complet) ; rendu.css.

BANC : evals/copilot/bim17/banc-agent.ts + M01 (grande ville), M02 (rural), M03 (neuf absent) avec ventes FICTIVES.

TESTS AJOUTÉS : _shared/marche/etudeMarche.test.ts (14), dvf-comparables-v1/handler.test.ts (3),
copilot-chat/agent/marche1-chat.test.ts (6), src/spaces/copilot/rendu/export/etudeMarche.test.ts (7),
evals/copilot/bim17/marche1-banc.test.ts (3). Aucun test existant modifié.
RÉSULTATS (VM) : Deno 146 fichiers 1 204 / 11 (anciens PGlite/unpdf) ; golden 17/17 sans régénération ; npm test
1 447 / 0 ; bancs 15/15 ; banc à blanc 26 joués ; tsc index.ts 0, serveur 0, front 0 ; ESLint 0 nouvelle erreur.
DONNÉES : jeux FICTIFS seulement (data.gouv.fr refusé par le réseau) — validation réelle à faire
(supabase/functions/_shared/marche/__outils__/essai-reel.ts sur des CSV geo-dvf téléchargés).

À FAIRE PAR ALBÉ : jonction node_modules + git worktree unlock ; essai réel (3 communes) ; deploy dvf-comparables-v1 ;
copilot-chat après TAILLE-1 ; COPILOT_REPONSE_BLOCS=actif avec le front ; banc réel M01-M03.
```
