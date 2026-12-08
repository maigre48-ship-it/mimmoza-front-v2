# BANQUE-MARCHE-NEUF-1 (agent BANQUE-007) : prix du neuf et écart du prix de sortie au marché. Journal

Lot du 08/12/2026. Branche `banque-marche-neuf-1`, partie de `mpp-integration-15` (a61e9c5b). Travail fait dans une copie `git clone --shared`
avec une extraction partielle (`/tmp/banque-007`). La branche a été rapatriée dans le dépôt par `git fetch`. Je n'ai fait aucun checkout dans le dossier
principal, aucun push, aucun déploiement, aucune migration. Je n'ai appelé aucune API payante ni modifié aucun test existant.

Point de départ : l'audit `AUDIT-BANQUE-1.md`, R13, bloc B. L'étude de marché ne donne que l'ancien, le neuf est « absent des données — non estimé »,
et l'écart entre le prix de sortie retenu et le marché n'est jamais calculé. Exemple de l'audit : 5 200 €/m² TTC retenus contre 2 514 €/m² dans l'ancien (maisons), sans alerte.

## 1. Constat dans le code : le neuf DVF est déjà lu, il manque l'indicateur et l'écart

- `supabase/functions/_shared/marche/etudeMarche.ts` (MARCHE-2) sépare déjà le **neuf**, c'est-à-dire la nature de mutation
  « Vente en l'état futur d'achèvement » (`NATURE_VEFA`), de l'**ancien** (« Vente »). Il lit les VEFA sans surface bâtie par la surface Carrez du lot
  unique. Il écarte les VEFA groupées (plusieurs lots Carrez pour une seule valeur foncière) et les VEFA sans aucune surface. Il calcule aussi `parType.neuf.Appartement|Maison`.
- `dvf-comparables-v1` lit le CSV geo-dvf **toutes natures** et passe par ce moteur. Le neuf n'est donc **pas filtré en amont**.
- Le neuf est absent pour trois raisons :
  1. **Effectif.** Le moteur ne publie aucune médiane sous 5 ventes (`SEUILS.mediane`). Dans un rayon de 1 km sur 24 mois, les VEFA exploitables sont souvent moins de 5.
  2. **Type de bien.** Les maisons neuves se vendent rarement en VEFA. Les VEFA lues par la surface Carrez sont réputées appartements. Pour un projet de
     **maisons**, le neuf du type de référence est donc presque toujours absent : c'est le cas de l'exemple de l'audit.
  3. **Qualité DVF.** Certaines VEFA n'ont ni surface bâtie ni surface Carrez, d'autres sont groupées. Elles sont écartées et comptées.
- **Défaut trouvé et corrigé dans le document.** AVANT, `etudeMarcheDocument.ts` prenait, à défaut de ligne neuf du type de référence, la ligne neuf
  « tous types ». Pour un projet de maisons, il pouvait ainsi afficher la médiane des **appartements** neufs comme « Prix médian au m² — neuf (VEFA) ».
  APRÈS : il ne prend que le neuf du type de référence. Le neuf de l'autre type est cité pour information et n'est jamais substitué.
- **Défaut annexe corrigé.** La méthode du document annonçait « 1,5 écart interquartile, à partir de 8 ventes » : c'est la règle de MARCHE-1, abandonnée.
  Le moteur applique 3 écarts interquartiles, à partir de 10 ventes, par segment × type.

## 2. Sources publiques d'un prix du neuf (consultées le 08/12/2026)

| Source | Niveau géographique | Fraîcheur | Licence | Accès | Limites |
|---|---|---|---|---|---|
| **DVF, mutations en VEFA** (DGFiP), version géolocalisée Etalab `geo-dvf` | Mutation (parcelle, coordonnées), donc rayon, commune ou plus large | Semestrielle (avril et octobre). Fiche data.gouv.fr : période « juillet 2021 à juin 2026 », mise à jour du 12/10/2026 | **Licence Ouverte 2.0** | Fichier CSV par commune, **déjà lu par `dvf-comparables-v1`** et table `dvf_mutations` (DVF-IMPORT-1) | Retard de publication de plusieurs mois. Surface souvent non déclarée avant achèvement (repli sur la surface Carrez). VEFA groupées non ventilables. Peu de maisons en VEFA. Prix de la mutation entière, parking compris. Hors Alsace-Moselle et Mayotte |
| **ECLN** (SDES), enquête sur la commercialisation des logements neufs | Diffusion SDES : **national, région, département, zonage A/B/C**. Les DREAL peuvent produire la commune ou l'EPCI, avec un **secret statistique fréquent** (« nd ») | Trimestrielle (publication du 2e trimestre 2026 le 20/08/2026) | Non indiquée sur la page consultée : **à confirmer** avant tout import | Fichiers téléchargeables (séries nationales, régionales, départementales, zonage ABC) et application DiDo | Prix **TTC à la réservation, hors parking, hors frais de notaire**. Seulement les programmes de **5 logements et plus** destinés à la vente. Pas de niveau communal en diffusion nationale |
| **DVF+ open-data** (Cerema) et API « Données foncières » | Mutation, commune, emprise | Jeu mis à jour le 07/12/2026 (fiche data.gouv.fr) | Licence Ouverte 2.0 (jeu) ; API « en accès libre » | Dump SQL et CSV ; API par commune ou emprise | Mêmes données sources que DVF, restructurées. Rien de plus pour le prix du neuf que ce que lit déjà le moteur. **DV3F** est réservé aux ayants droit publics |
| **Notaires de France** (bases Perval et BIEN) | Commune, EPCI, département | — | **Payant** et réservé (seuls des organismes publics obtiennent le fichier brut) ; statistiques diffusées à partir de 20 mutations | Non téléchargeable | Exclu : payant, non réutilisable |
| Observatoires locaux (exemple : jeu « Prix de vente des appartements en construction (VEFA) » de SIG-GR, datagrandest.fr) | Commune (moyenne annuelle) | Mis à jour le 16/10/2026 | « License Not Specified » sur la fiche | Fichier | Couverture régionale seulement, licence non précisée. Exclu |

Sources (consultées le 08/12/2026) :
- DVF, fiche data.gouv.fr (licence, fréquence, période) : https://www.data.gouv.fr/datasets/demandes-de-valeurs-foncieres/informations
- Base des prix DVF. Le Cerema écrit : « Le prix indiqué correspond à tout ce qui est taxable, soit le prix net vendeur et inclut la TVA. Ce prix n'inclut
  ni les frais de notaire ni la vente des biens meubles » : https://doc-datafoncier.cerema.fr/doc/export/14
- ECLN, présentation : https://www.statistiques.developpement-durable.gouv.fr/enquete-sur-la-commercialisation-des-logements-neufs-ecln
- ECLN, 2e trimestre 2026 (publiée le 20/08/2026 ; données nationales, régionales, départementales et par zonage ABC) :
  https://www.statistiques.developpement-durable.gouv.fr/commercialisation-des-logements-neufs-vente-aux-particuliers-au-2e-trimestre-2026
- ECLN, notice méthodologique SDES (mise à jour de février 2023). Elle dit « Prix à la réservation TTC du logement, hors frais de notaire et frais divers » et
  « Si le lot contient un parking, il n'est pas pris en compte dans le prix » : https://www.dre.paca.developpement-durable.gouv.fr/IMG/pdf/notice_methodologique_sdes_ecln-vdef.pdf
- Comparatif DREAL Auvergne-Rhône-Alpes des bases de prix (DVF, DV3F, ECLN, Perval/BIEN), daté du 28/06/2022 :
  https://www.auvergne-rhone-alpes.developpement-durable.gouv.fr/IMG/pdf/20220628-tab-basesdonnees_prix_def.pdf
- DVF+ open-data (Cerema) : https://www.data.gouv.fr/datasets/dvf-open-data ; API Données foncières : https://www.data.gouv.fr/fr/dataservices/api-donnees-foncieres/
- Observatoire SIG-GR : https://www.data.gouv.fr/datasets/bbb36662-64ba-4d2e-a9a4-7ab00d0bb264-uuid

**Recommandation : DVF (mutations en VEFA) comme source principale.** Raisons :
1. C'est la seule source gratuite et sous licence ouverte qui descend sous la commune : rayon autour de la parcelle, ventes réelles listées et datées.
2. Elle est **déjà lue** par Mimmoza. Il ne faut ni import, ni fonction serveur, ni coût.
3. Elle est en **TTC** (TVA incluse, d'après le Cerema), comme un prix de sortie exprimé TTC.

L'ECLN reste un **complément utile** quand DVF n'a pas assez de VEFA (petites communes, maisons). Elle n'existe qu'au département ou au zonage ABC
et seulement pour les programmes de 5 logements et plus. Elle doit donc être citée comme « référence départementale », jamais comme le prix de la commune.
Ce complément demande un import : voir le § 6, lot à faire.

## 3. Ce qui est livré

### 3.1 `supabase/functions/_shared/marche/prixNeuf.ts` (nouveau, pur)

Le module n'importe pas le moteur, pour qu'il puisse entrer dans le graphe du chat sans l'alourdir. Ses fonctions :

- `MIN_VENTES_NEUF = 5`. C'est le **minimum déjà codé** `SEUILS.mediane` du moteur ; un test vérifie que les deux restent égaux. Aucun réglage nouveau :
  `MIN_VENTES_NEUF_A_VALIDER` n'a pas été nécessaire. Ensuite, `VENTES_NEUF_ROBUSTE = 10` (`SEUILS.robuste`) : en dessous, la valeur est dite « indicative ».
- `indicateurNeufDepuisEtude(etude)` lit l'étude complète ou compacte (`etudePourChat`), et `indicateurNeufDepuisBloc(bloc)` lit le bloc `etude_marche`.
  Les deux renvoient `{ statut: 'disponible' | 'echantillon_insuffisant' | 'absent' | 'non_lisible', type, valeurEurM2, base: 'TTC', ventes, minimumVentes,
  indicatif, fourchette, perimetre, elargi, donneesJusquau, surfaceCarrez, autreType, source, texte }`.
  - La lecture porte sur le neuf du **type de référence** de l'étude. Le neuf de l'autre type est donné pour information, jamais substitué.
  - Sous 5 ventes : « échantillon insuffisant », `valeurEurM2 = null`.
  - Si le moteur a **proposé** un périmètre élargi qui atteint le minimum, cette valeur est retenue et déclarée (« périmètre élargi »).
- `referenceAncienDepuisEtude` et `referenceAncienDepuisBloc` donnent la médiane de l'ancien du type de référence (publiée à partir de 5 ventes).
- `ecartPrixSortie(prixRetenu, base, { neuf, ancien }, { tauxTvaPct? })` renvoie `{ statut: 'calcule' | 'bases_differentes' | 'sans_reference' |
  'prix_absent', ecartPct, sens, referenceUtilisee, valeurReferenceEurM2, baseRetenue, baseReference: 'TTC', conversion, donneesJusquau, texte, limites }`.
  - La référence est le **neuf** s'il est « disponible ». Sinon c'est l'**ancien**, et le texte le dit (« cet écart ne remplace pas une comparaison au neuf »).
  - Écart = (prix retenu − référence) / référence × 100, arrondi à une décimale.
  - **Base** : les prix DVF sont TTC.
    - Prix retenu **TTC** : comparé tel quel.
    - Prix retenu **HT** : **non calculé** (« bases différentes ») tant qu'aucun taux de TVA n'est transmis explicitement. Avec un taux transmis,
      la conversion est faite **et écrite**.
    - Base **inconnue** : l'écart est calculé tel quel, marqué « base non précisée : TTC ou HT ? comparé tel quel, sans conversion ».
  - `limites` donne les surfaces non homogènes (DVF : surface bâtie ou Carrez ; bilan : SHAB), le parking compris dans la valeur foncière, la comparaison à
    l'ancien et une référence indicative.
  - Aucun **seuil d'alerte** n'est fixé ici. Il appartient au lot BANQUE-003 (seuils bancaires, « à fixer par Albé »).

### 3.2 `src/spaces/copilot/rendu/adaptateurs/marche.ts`

AVANT : `etudeMarcheDepuisDvf(appel, zone?)`.

APRÈS :
- `etudeMarcheDepuisDvf(appel, zone?, o = { prixSortie? })` :
  - sans prix de sortie, le bloc est **identique** à celui d'avant (vérifié par test) ;
  - avec un prix de sortie, l'écart est ajouté **en tête** des avertissements (contrat UI-2 : 20 lignes au plus, 400 caractères au plus) ;
  - si le neuf du type de référence est absent alors que l'autre type en a, c'est écrit dans les données manquantes.
- Nouveau `confrontationMarcheDepuisDvf(appel, prixSortie?)` renvoie `{ neuf, ancien, ecart }`, pour l'interface et le lot de raccordement.

Le contrat du bloc (`_shared/conversation/blocs.ts`, clés fermées) n'est **pas** modifié : l'indicateur passe par les lignes `segments`, les manques et les avertissements, qui existent déjà.

### 3.3 `src/spaces/copilot/rendu/export/etudeMarcheDocument.ts` (document d'étude de marché, PDF et Word)

AVANT :
```ts
export function documentDepuisBloc(bloc: BlocEtudeMarche, editeLe: string): DocumentEtudeMarche {
  const neuf = segs.find((s) => s.segment === 'neuf' && !!ref && s.typeBien === ref) ?? segs.find((s) => s.segment === 'neuf' && !s.typeBien) ?? null;
  if (neuf) ajouter(`Prix médian au m² — neuf (VEFA)…`, neuf.mediane ? eurM2(neuf.mediane) : 'absent des données — non estimé', neuf.mediane);
```
APRÈS :
```ts
export function documentDepuisBloc(bloc: BlocEtudeMarche, editeLe: string, options: OptionsDocumentMarche = {}): DocumentEtudeMarche {
  const neufType = ref ? segs.find((s) => s.segment === 'neuf' && s.typeBien === ref) ?? null : null;   // type de référence SEULEMENT
  const neufTotal = segs.find((s) => s.segment === 'neuf' && !s.typeBien) ?? null;
  const neuf = ref ? neufType : neufTotal;                                                               // bloc sans type : comme avant
  // valeur : « 5 672 €/m² » (+ « (indicatif : N ventes) » sous 10) | « échantillon insuffisant (N vente(s), minimum 5) — non publié » | « absent des données — non estimé »
  // + ligne « Écart du prix de sortie retenu au marché » si options.prixSortie : « +4,0 % par rapport au neuf (VEFA) »,
  //   « … par rapport à l’ancien (neuf non disponible) », « non calculé : prix retenu HT, prix DVF TTC (aucune conversion implicite) »…
  // + avertissements : texte complet de l'écart et ses limites ; manques : neuf du type de référence absent quand l'autre type en a.
  // + champ `confrontation: { neuf, ecart }` ; méthode : règle des aberrants corrigée, base TTC des prix DVF.
```
Les libellés et valeurs que lit `dossierBanque.ts` sont conservés : `^Prix médian au m² — neuf`, `absent|non publié`. Le PDF et le Word reprennent
`indicateurs`, sans changement de leur code.

## 4. Tests (lancés le 08/12/2026 sur la VM, Node 22.23.5)

Les tests existants sont lancés **sans modification**.

```
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/marche/*.test.ts
  → avant le lot : 28 tests, 28 réussis ; après : 39 tests, 39 réussis (28 existants + 11 nouveaux dans prixNeuf.test.ts)
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/etudeMarche.test.ts src/spaces/copilot/rendu/export/etudeMarcheNeuf.test.ts
  → 13 tests, 13 réussis (7 existants + 6 nouveaux)
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/dossierBanque.test.ts   → 8 / 8
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/brochure.test.ts        → 10 / 10
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/couverture.test.ts      → 9 / 9
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/integration11Couverture.test.ts → 6 / 6
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/missionCarte3.test.ts   → 4 / 4
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/rendu.test.ts                 → 19 / 19
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/configurateur.test.ts         → 6 / 6
tsc (strict, bundler, allowImportingTsExtensions) sur prixNeuf.ts, prixNeuf.test.ts, adaptateurs/marche.ts, etudeMarcheDocument.ts, etudeMarcheNeuf.test.ts → 0 erreur
```

Les échecs vus en cours de route venaient de fichiers absents de l'extraction partielle (`DocumentsProjet.tsx`, image de couverture…). Après ajout de ces
fichiers en lecture seule, tout passe. Sur la VM, `esbuild` est le binaire Windows de `node_modules` : les tests front ont tourné avec
`ESBUILD_BINARY_PATH` pointant vers un binaire Linux de la même version (0.28.2). Sous Windows, rien à faire.

**Fixtures réelles, constat franc.** Aucune ne permet de publier un prix du neuf :
- **Ascain** : 6 lignes VEFA, mais aucune vente neuve exploitable dans le périmètre (2 VEFA sans surface). Le neuf est « absent ». L'écart de 5 200 €/m²
  TTC est donc calculé sur l'**ancien**, et le texte le dit : +9,2 % contre la médiane des maisons (4 760 €/m², 26 ventes), +16,6 % contre celle des
  appartements (4 458 €/m², 17 ventes). Données jusqu'au 22/12/2025.
- **Bayonne** et **Lyon 3e** : 3 VEFA exploitables chacun, d'où « échantillon insuffisant », sans valeur. Ces extraits ont été choisis par MARCHE-2 pour les cas
  de surface, pas pour l'effectif ; les communes entières en comptent sans doute davantage, mais ce n'est pas vérifié ici.
- Le cas « disponible » est testé sur le **jeu fictif** Grande-Ville (`dvf-fictif.ts`, VEFA générées pour les tests) : médiane du neuf identique par l'étude,
  l'étude compacte et le bloc.
- Exemple de l'audit (chiffres de l'audit, test pur) : 5 200 €/m² TTC contre 2 514 €/m² dans l'ancien des maisons, neuf absent, donne **+106,8 %** contre l'ancien, dit comme tel.

## 5. Raccordement au dossier banque (à faire par le lot de raccordement : je n'ai PAS touché `dossierBanque.ts`)

AVANT (`src/spaces/copilot/rendu/export/dossierBanque.ts`, l. 82) :
```ts
  const marche = d.marche ? documentDepuisBloc(d.marche, editeLe) : null;
```
APRÈS :
```ts
  // BANQUE-007 : prix de sortie retenu et sa base ; base par défaut [H] = base non précisée (aucune conversion implicite).
  const hPrixM = hyp(b, 'prixVenteEurM2'), hBaseM = hyp(b, 'basePrixVente');
  const baseM = hBaseM && !estDefaut(hBaseM) && (hBaseM.valeur === 'TTC' || hBaseM.valeur === 'HT') ? hBaseM.valeur : null;
  const marche = d.marche ? documentDepuisBloc(d.marche, editeLe, {
    prixSortie: hPrixM && typeof hPrixM.valeur === 'number' ? { valeurEurM2: hPrixM.valeur, base: baseM } : null,
  }) : null;
```
AVANT (l. 114, synthèse) :
```ts
  cle('Prix de marché — neuf (VEFA)', neuf?.valeur ?? NON_RENSEIGNE, neuf ? sourceLisible(neuf.source) : '—');
```
APRÈS :
```ts
  cle('Prix de marché — neuf (VEFA)', neuf?.valeur ?? NON_RENSEIGNE, neuf ? sourceLisible(neuf.source) : '—');
  const ecartM = ind(/^Écart du prix de sortie retenu au marché$/);
  cle('Écart prix de sortie / marché', ecartM?.valeur ?? NON_RENSEIGNE, ecartM ? sourceLisible(ecartM.source) : '—');
```
AVANT (l. 195) :
```ts
    if (hPrix) mar.push({ type: 'paragraphe', texte: `Prix de vente retenu au bilan : … — ${provenance(hPrix)}. À rapprocher des prix du neuf ci-dessus.` });
```
APRÈS :
```ts
    if (hPrix) mar.push({ type: 'paragraphe', texte: `Prix de vente retenu au bilan : … — ${provenance(hPrix)}.` });
    const ec = marche.confrontation.ecart;
    if (ec) mar.push({ type: 'encadre', ton: ec.statut === 'calcule' && ec.referenceUtilisee === 'neuf' ? 'info' : 'alerte', lignes: [ec.texte] });
    if (ec && (ec.statut !== 'calcule' || ec.referenceUtilisee === 'ancien')) vigilance.push(`Marché : ${ec.texte}`);
    // Seuil d'alerte sur l'écart (ex. « au-delà de X % ») : lot BANQUE-003, valeur à fixer par Albé.
```
Le ton `'info'` existe dans `documentExport.ts` (`'alerte' | 'info'`, vérifié). Avec la base HT, l'hypothèse `tvaVentePct` du bilan peut être passée
**explicitement** en `tauxTvaPct`. C'est une source datée, celle du bilan, et non une conversion implicite. Le texte l'écrira.
Les tests de `dossierBanque.test.ts` restent valides : les libellés conservés sont lus par expressions régulières.

## 6. Lot à faire (non fait ici) : référence départementale ECLN en complément

- Objet : quand DVF n'a pas assez de VEFA du type de référence, citer en complément le prix moyen ECLN du **département** ou de la **zone ABC**.
  Il est TTC, hors parking, pour les programmes de 5 logements et plus. Il est étiqueté « référence départementale, pas le prix de la commune ».
- Fichiers à créer : script d'import `scripts/ecln/importer-ecln.mjs` (séries départementales et zonage ABC, quelques centaines de lignes par trimestre,
  moins de 1 Mo) ; table `ecln_prix_departement` (**migration**) ou fichier JSON versionné dans `_shared/marche/` (pas de migration, mise à jour à la main
  chaque trimestre) ; lecture dans `dvf-comparables-v1` ou dans une petite fonction dédiée.
- Coût : **nul** (données publiques gratuites, quelques Ko en base).
- Préalable : **confirmer la licence** des fichiers SDES (non affichée sur la page consultée).

## 7. Limites

- Surfaces non homogènes : DVF donne la surface bâtie ou la surface Carrez de la VEFA, le bilan la SHAB. L'écart est un ordre de grandeur, pas une équivalence.
- La valeur foncière d'une VEFA inclut le parking ou la cave vendus avec le logement : le prix au m² du neuf DVF est un peu surévalué par rapport à un prix
  « logement seul » (ECLN, lui, exclut le parking).
- Retard de publication DVF de 6 à 12 mois (dit par le moteur).
- Le neuf est mesuré sur le même périmètre que l'étude : rayon et période, élargissement déclaré. Les communes voisines ne sont pas lues.
- Le compact relayé au modèle (`etudePourChat`) ne porte pas encore l'indicateur `prixNeuf`. L'ajouter changerait la sortie de copilot-chat : c'est à
  décider (§ 8).

## 8. Décisions pour Albé

1. **Seuil d'alerte** sur l'écart entre le prix de sortie et le neuf (exemple : au-delà de +10 %) : à fixer dans BANQUE-003. Rien n'est figé ici.
2. **Base par défaut** : quand la base du prix est la valeur par défaut [H] (TTC), le raccordement proposé la traite comme « non précisée ». Faut-il plutôt la tenir pour TTC ?
3. **ECLN départementale en complément** (§ 6) : oui ou non ? Si oui, en table (migration) ou en fichier JSON versionné ?
4. **Relayer l'indicateur neuf au modèle** dans `etudePourChat`, au prochain lot copilot-chat ?

## 9. Récapitulatif pour Codex

> Lot BANQUE-MARCHE-NEUF-1 (branche `banque-marche-neuf-1`, base `mpp-integration-15` a61e9c5b, dépôt `mimmoza-front-v2`). But : confronter le prix de
> sortie du bilan au prix du NEUF. Source retenue : DVF, mutations « Vente en l'état futur d'achèvement », déjà lues par le moteur
> `supabase/functions/_shared/marche/etudeMarche.ts`. Licence Ouverte 2.0. Prix TTC : valeur foncière TVA incluse, hors frais de notaire, d'après le Cerema.
> Nouveau module pur `supabase/functions/_shared/marche/prixNeuf.ts` :
> - `indicateurNeufDepuisEtude(etude)` et `indicateurNeufDepuisBloc(bloc)` donnent la médiane du neuf du TYPE DE RÉFÉRENCE, datée, avec le nombre de ventes.
>   Sous `MIN_VENTES_NEUF` = 5 (= `SEUILS.mediane` du moteur, test d'égalité) : statut « echantillon_insuffisant », sans valeur. Le neuf d'un autre type n'est jamais substitué.
> - `ecartPrixSortie(prixRetenu, base, { neuf, ancien }, { tauxTvaPct? })` donne l'écart en % au neuf, sinon à l'ancien (dit dans le texte).
>   Le prix HT n'est pas comparé sans taux de TVA transmis ; une base inconnue donne « base non précisée », sans conversion.
> - `referenceAncienDepuisEtude` et `referenceAncienDepuisBloc` donnent la médiane de l'ancien du type de référence.
> Front :
> - `src/spaces/copilot/rendu/adaptateurs/marche.ts` : `etudeMarcheDepuisDvf(appel, zone?, { prixSortie? })` met l'écart en tête des avertissements
>   (bloc inchangé sans prix) ; nouveau `confrontationMarcheDepuisDvf`.
> - `src/spaces/copilot/rendu/export/etudeMarcheDocument.ts` : `documentDepuisBloc(bloc, editeLe, { prixSortie? })`. Le neuf vient du type de référence
>   seulement (corrige l'affichage de la médiane des appartements neufs pour un projet de maisons). Ligne « Écart du prix de sortie retenu au marché ».
>   Champ `confrontation`. Méthode corrigée : 3 écarts interquartiles dès 10 ventes ; base TTC.
> `dossierBanque.ts` n'est PAS modifié. Le correctif AVANT → APRÈS est au § 5 du journal `docs/mon-petit-promoteur/BANQUE-MARCHE-NEUF-1-journal.md` :
> passer `{ prixSortie: { valeurEurM2: hyp prixVenteEurM2, base: basePrixVente sauf défaut [H] } }` à `documentDepuisBloc`, ajouter la ligne d'écart à la synthèse et un encadré.
> Tests nouveaux : `supabase/functions/_shared/marche/prixNeuf.test.ts` (11) et `src/spaces/copilot/rendu/export/etudeMarcheNeuf.test.ts` (6). Les tests
> existants passent sans modification (marche 28/28, etudeMarche 7/7, dossierBanque 8/8, brochure 10/10, couverture 9/9, rendu 19/19). tsc : 0 erreur.
> Fixtures réelles : Ascain (neuf absent, écart à l'ancien +9,2 % maisons) ; Bayonne et Lyon 3e (3 VEFA chacun : échantillon insuffisant). Aucune ne publie de neuf.
> À faire : seuil d'alerte (BANQUE-003) ; complément ECLN départemental (import, licence à confirmer) ; relais au modèle dans `etudePourChat`.
> Aucun push, aucun déploiement, aucune migration.
