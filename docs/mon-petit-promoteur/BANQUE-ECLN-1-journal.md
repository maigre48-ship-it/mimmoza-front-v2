# BANQUE-ECLN-1 : repère départemental du NEUF (SDES, enquête ECLN). Journal

Lot de la nuit du 08/12/2026. Branche `banque-ecln-1`, créée depuis `banque-marche-neuf-1` (457d292f). Travail fait dans une copie
`git clone --shared` avec extraction partielle (`/tmp/banque-ecln-1`), branche rapatriée dans le dépôt par `git fetch`. Aucun checkout
dans le dossier principal, aucun push, aucun déploiement, aucune migration, aucune dépense, aucun test existant modifié.

Point de départ : `BANQUE-MARCHE-NEUF-1-journal.md`, § 6. Quand DVF n'a pas assez de ventes en VEFA autour du projet (Ascain, Bayonne,
Lyon 3e dans les extraits réels), l'écart du prix de sortie était calculé contre l'ANCIEN, ou pas du tout (Bayonne, Lyon 3e : « sans référence »).

## 1. Source retenue (consultée le 08/12/2026)

| Élément | Valeur |
|---|---|
| Producteur | SDES (CGDD/SDES/SDSLC/BSOLL, bureau des statistiques de l'offre de logement) |
| Enquête | ECLN, enquête sur la commercialisation des logements neufs (trimestrielle) |
| Jeu | « Données départementales sur la commercialisation des logements neufs », DiDo `63ecafe2c23793f3638edf24` |
| Fichier | « Ventes aux particuliers - Données trimestrielles brutes », rid `95e4190c-4d70-403f-9537-5b71fd005b1c` |
| Millésime | DiDo `2026-11`, diffusé le **24/11/2026** ; trimestre le plus récent : **2026-T3** (01/07 au 30/09/2026) ; couverture 2005-T1 à 2026-T3 |
| Couverture | France métropolitaine, 96 départements (2A et 2B compris), DOM non diffusés |
| Colonne utilisée | `PRIX_M2` : « Prix TTC moyen au m² des logements neufs réservés par des particuliers, en euros » ; `RESA` : logements réservés au trimestre ; `PRIX_MOY_IND` (maisons, € par logement) conservé pour information |
| Types | `Collectif` → Appartement ; `Individuel` → Maison ; `Tous logements` jamais utilisé comme repère d'un type |
| Unité | €/m², prix **moyen**, **TTC**, à la réservation, **hors frais de notaire et frais divers**, **parking non compris** (« Si le lot contient un parking, il n'est pas pris en compte dans le prix », notice SDES février 2023). Surface de référence du m² non précisée dans les pages consultées |
| Champ | Permis de 5 logements et plus destinés à la vente ; ventes aux particuliers (ventes en bloc exclues) |
| Secret | Valeurs secrètes publiées « secret » ; 0 quand aucune réservation. Dans le fichier : `prixM2: null`, valeur publiée dans `prixM2Publie` |
| Révisions | « les chiffres des trimestres précédents sont susceptibles d'avoir été révisés » (notice) : la régénération trimestrielle reprend le dernier trimestre publié |
| **Licence** | Métadonnée DiDo : `license: "fr-lo"`. Mentions légales du SDES : données téléchargeables « sous licence ouverte telle que décrite dans le décret n°2017-638 » ; réutilisation sans altération, en citant la source et la date de dernière mise à jour ; réutilisation commerciale sans redevance. **Licence Ouverte confirmée** (version non précisée par la métadonnée) |

Sources :
- Publication « vente aux particuliers au 3e trimestre 2026 » (publiée le 24/11/2026) : https://www.statistiques.developpement-durable.gouv.fr/commercialisation-des-logements-neufs-vente-aux-particuliers-au-3e-trimestre-2026
- Jeu départemental : https://www.statistiques.developpement-durable.gouv.fr/catalogue?page=dataset&datasetId=63ecafe2c23793f3638edf24
- Métadonnées DiDo (licence, colonnes, millésime) : https://data.statistiques.developpement-durable.gouv.fr/dido/api/v1/datasets/63ecafe2c23793f3638edf24
- Lignes : https://data.statistiques.developpement-durable.gouv.fr/dido/api/v1/datafiles/95e4190c-4d70-403f-9537-5b71fd005b1c/rows?millesime=2026-11&TRIMESTRE=eq:2026-T3 (6 pages de 50)
- Mentions légales (licence) : https://www.statistiques.developpement-durable.gouv.fr/mentions-legales
- Présentation de l'enquête (champ) : https://www.statistiques.developpement-durable.gouv.fr/enquete-sur-la-commercialisation-des-logements-neufs-ecln
- Notice méthodologique SDES (février 2023 ; TTC, parking, révisions) : https://www.dre.paca.developpement-durable.gouv.fr/IMG/pdf/notice_methodologique_sdes_ecln-vdef.pdf
  (la méthodologie de novembre 2026, https://www.statistiques.developpement-durable.gouv.fr/media/9685/download?inline, n'a pas pu être lue : PDF sans texte exploitable par l'outil)

### Comment les valeurs ont été obtenues (à lire)

La VM et le conteneur n'ont **aucun accès** aux domaines du SDES ni à data.gouv.fr (proxy : `blocked-by-allowlist`). Les 288 lignes du
trimestre 2026-T3 ont été lues par l'outil de lecture web (WebFetch) sur l'API DiDo, **deux fois** (deux requêtes différentes, avec et sans
sélection de colonnes), puis comparées : **0 écart sur 288 lignes**. Contrôles automatiques : 96 départements × 3 types, aucune ligne en double,
réservations Collectif + Individuel = Tous logements pour les 96 départements, prix « tous logements » toujours compris entre le prix collectif et
le prix individuel. Pyrénées-Atlantiques, Rhône et Savoie ont été relus une troisième fois, département par département : identiques.
**Reste à faire par Albé (1 commande, voir § 6)** : lancer le script de régénération en mode `--verifier` depuis un poste qui a accès au SDES ;
il télécharge les lignes et dit « Identique au fichier versionné » ou « DIFFÉRENT ».

## 2. Fichiers livrés

- `supabase/functions/_shared/marche/donnees/ecln-prix-departements.json` (nouveau, 49 Ko) : bloc `source` (producteur, jeu, rid, millésime,
  trimestre, période, date de publication, date de consultation, URL, licence et mention obligatoire, unité, champ, types, secret, méthodologie)
  et `departements` (96 entrées) : `{ libelle, collectif: { reservations, prixM2, prixM2Publie }, individuel: { …, prixMoyenLogement,
  prixMoyenLogementPublie }, tousLogements: { … } }`. Exemples (valeurs publiées) :
  - 64 Pyrénées-Atlantiques : collectif 4 804 €/m² (170 réservations) ; individuel 4 019 €/m² (6 réservations ; 446 833 € par maison) ; tous 4 753 €/m² (176).
  - 69 Rhône : collectif 4 441 €/m² (511) ; individuel 4 892 €/m² (12 ; 494 492 €) ; tous 4 459 €/m² (523).
  - 10 Aube : collectif « secret » (6 réservations) ; individuel 0 réservation → `null`.
- `supabase/functions/_shared/marche/__outils__/regenerer-ecln.mjs` (nouveau) : script Node 22 sans dépendance. Télécharge les lignes du
  trimestre (ou lit `--depuis-fichier`), refuse d'écrire si une ligne manque ou si les réservations sont incohérentes, écrit le JSON trié,
  ou compare (`--verifier`). La version livrée a été produite par ce script à partir des lignes lues (`--depuis-fichier`).
- `supabase/functions/_shared/marche/ecln.ts` (nouveau, pur, importe le JSON) : `departementDepuisInsee`, `referenceEcln(codeDepOuInsee, type)`,
  `referenceEclnDepuisEtude(etude)`, `DONNEES_ECLN`. Statuts : `disponible | secret | sans_reservation | departement_absent | non_lisible`.
  Moins de 10 réservations (`VENTES_NEUF_ROBUSTE`, seuil existant) : « indicatif ». Aucun seuil nouveau : le secret statistique du SDES décide de la publication.
- `supabase/functions/_shared/marche/prixNeuf.ts` (modifié) : type `ReferenceEcln`, option `ecln` de `ecartPrixSortie`, champ `origineReference`.
- `supabase/functions/_shared/marche/ecln.test.ts` (nouveau, 8 tests).

## 3. AVANT → APRÈS (`prixNeuf.ts`)

AVANT :
```ts
export interface ReferencesMarche {
  readonly neuf?: IndicateurNeuf | null;
  readonly ancien?: ReferenceAncien | null;
}
  // référence : le neuf (VEFA) s'il est « disponible », sinon la médiane de l'ancien
  const ref = neufOk ? { k: 'neuf', … } : ancienOk ? { k: 'ancien', … } : null;
```
APRÈS :
```ts
export interface ReferencesMarche {
  readonly neuf?: IndicateurNeuf | null;
  readonly ancien?: ReferenceAncien | null;
  readonly ecln?: ReferenceEcln | null;   // facultatif : absent = comportement identique à avant
}
  // Ordre : neuf DVF local > ECLN départemental du MÊME type (type du neuf DVF, sinon de l'ancien) > ancien DVF.
  const typeProjet = neuf?.type ?? ancien?.type ?? null;
  const eclnOk = !neufOk && ecln?.statut === 'disponible' && ecln.valeurEurM2 > 0 && ecln.type === typeProjet;
  const ref = neufOk ? { k: 'neuf', o: 'dvf_neuf', … }
    : eclnOk ? { k: 'neuf', o: 'ecln_departemental', … }      // compte comme « neuf » (seuil +15 %)
    : ancienOk ? { k: 'ancien', o: 'dvf_ancien', … } : null;
// Résultat : nouveau champ `origineReference: 'dvf_neuf' | 'ecln_departemental' | 'dvf_ancien' | null`.
```
Texte produit (Ascain, projet de maisons, 5 200 €/m² TTC) :
« Écart prix de sortie / marché : prix retenu 5 200 €/m² TTC, +29,4 % (au-dessus) par rapport au repère départemental ECLN 2026-T3, maisons neuves
réservées — moins précis que des ventes autour de la parcelle : prix moyen 4 019 €/m² TTC hors parking, Pyrénées-Atlantiques (64), 6 réservation(s)
au trimestre, SDES, publié le 24/11/2026. Neuf DVF autour du projet : absent des données. » (≤ 400 caractères, contrat UI-2). Limites jointes :
moyenne de tout le département, programmes de 5 logements et plus, TTC hors parking, surface de référence non précisée, et « Référence indicative :
moins de 10 réservations » le cas échéant.

ECLN non retenu (secret, sans réservation, département absent, autre type) : la référence reste l'ancien, et le texte le dit (« Repère départemental
ECLN : … » ou « Repère départemental ECLN non retenu : il porte sur les appartements, le projet sur les maisons (aucun autre type substitué) »).
Neuf DVF suffisant : résultat **strictement identique** avec ou sans ECLN (test `deepEqual`).

## 4. Tests (08/12/2026, VM, Node 22.23.5)

```
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/marche/*.test.ts
  → 47 tests, 47 réussis (39 existants, sans modification + 8 nouveaux dans ecln.test.ts)
tsc 5.9.3 (strict, bundler, allowImportingTsExtensions, resolveJsonModule) sur ecln.ts, ecln.test.ts, prixNeuf.ts, prixNeuf.test.ts → 0 erreur
node supabase/functions/_shared/marche/__outils__/regenerer-ecln.mjs … --depuis-fichier <lignes lues> --verifier → « Identique au fichier versionné (96 départements). »
```
Extraction partielle nécessaire pour lancer les tests existants (lecture seule) : `_shared/dvf`, `_shared/conversation`,
`market-study-investisseur-v1/index.ts`, `market-study-promoteur-v1/index.ts`, `copilot-chat/index.ts`.

Nouveaux tests (valeurs réelles du fichier) :
| Cas | Résultat |
|---|---|
| Ascain (64065), maisons, 5 200 €/m² TTC | neuf DVF absent → ECLN maisons 64 : 4 019 €/m², **+29,4 %** (avant : +9,2 % contre l'ancien) ; indicatif (6 réservations) |
| Ascain, projet collectif | ECLN appartements 64 : 4 804 €/m², **+8,2 %** (avant : +16,6 % contre l'ancien) |
| Bayonne (64102), collectif | 3 VEFA → ECLN 64 : 4 804 €/m², **+8,2 %** (avant : sans référence) |
| Lyon 3e (69383), collectif | 3 VEFA → ECLN 69 : 4 441 €/m², **+17,1 %** (avant : sans référence) — au-delà du seuil +15 % du neuf |
| Département absent (974, 99) | `departement_absent`, retour à l'ancien, dit |
| Type non publié | Aube appartements « secret », Aube maisons 0 réservation, Calvados maisons « secret » ; ECLN appartements pour un projet de maisons → non retenu |
| DVF neuf suffisant (Grande-Ville fictive) | résultat identique avec ou sans ECLN |

## 5. Limites

- Moyenne du **département** sur **un trimestre** : Pyrénées-Atlantiques mêle Côte basque et Béarn ; Rhône mêle Lyon et le reste du département.
  C'est un repère, pas le prix de la commune ; le texte le dit toujours.
- Un trimestre peut reposer sur peu de réservations (maisons 64 : 6) : marqué « indicatif » sous 10 réservations. Une moyenne sur 4 trimestres
  serait un calcul Mimmoza (non publié par le SDES) : non fait (décision 3).
- Programmes de 5 logements et plus uniquement ; les « maisons » ECLN sont des maisons de programmes (individuel groupé), pas le diffus.
- Prix hors parking (ECLN) contre valeur foncière parking compris (DVF) : les deux repères du neuf ne sont pas strictement comparables entre eux.
- Surface du m² ECLN non précisée dans les pages lues ; le bilan raisonne en SHAB.
- DOM non couverts. Valeurs transcrites par lecture web (voir § 1) : vérification par le script à faire une fois depuis un poste ouvert.
- `ecln.ts` importe un JSON de 49 Ko (`with { type: 'json' }`, Node 22 et Deno) ; `prixNeuf.ts` n'importe rien : le graphe du chat et du front ne grossit que si l'appelant importe `ecln.ts`.

## 6. Décisions pour Albé

1. **Vérifier une fois les valeurs** (aucune dépense, aucun déploiement), PowerShell, depuis `C:\Users\maigr\Dev\mimmoza-front-v2` sur la branche `banque-ecln-1` :
   `node supabase/functions/_shared/marche/__outils__/regenerer-ecln.mjs --millesime 2026-11 --trimestre 2026-T3 --date-publication 2026-11-24 --consulte-le 2026-12-08 --verifier`
   Attendu : « Identique au fichier versionné (96 départements). » Si « DIFFÉRENT » : relancer sans `--verifier` (réécrit le fichier) et regarder le diff.
   (Si la ligne secrète est servie par l'API autrement que « secret », par exemple `null`, seul `prixM2Publie` changera : les valeurs restent nulles.)
2. **Mise à jour trimestrielle** : même commande sans `--verifier`, avec le nouveau millésime (prochain : T4 2026, vers fin février 2027).
3. **Un trimestre ou quatre ?** Le repère est le dernier trimestre publié. Une moyenne glissante sur 4 trimestres (pondérée par les réservations) lisserait
   les petits départements, mais ce serait un calcul Mimmoza, à dire comme tel. À décider.
4. **Libellé de l'alerte** du dossier banque quand la référence est l'ECLN (voir § 7).

## 7. À raccorder dans le dossier banque (lot de raccordement ; je n'ai PAS touché `src/**`)

Réf. `banque-integration-2` (7e0e9727).

a) `src/spaces/copilot/rendu/adaptateurs/marche.ts`, `confrontationMarcheDepuisDvf` :
AVANT :
```ts
  const ecart = prixSortie ? ecartPrixSortie(prixSortie.valeurEurM2, prixSortie.base, { neuf, ancien }, { tauxTvaPct: prixSortie.tauxTvaPct ?? null }) : null;
```
APRÈS :
```ts
import { referenceEclnDepuisEtude } from '../../../../../supabase/functions/_shared/marche/ecln.ts';
  const ecln = referenceEclnDepuisEtude(out.data.etude);   // département de perimetre.commune.insee, type de référence de l'étude
  const ecart = prixSortie ? ecartPrixSortie(prixSortie.valeurEurM2, prixSortie.base, { neuf, ancien, ecln }, { tauxTvaPct: prixSortie.tauxTvaPct ?? null }) : null;
  return { neuf, ancien, ecln, ecart };
```
(même ajout dans `etudeMarcheDepuisDvf` s'il appelle `ecartPrixSortie`).

b) `src/spaces/copilot/rendu/export/etudeMarcheDocument.ts` : le bloc `etude_marche` ne porte pas le code INSEE. Ajouter `ecln?: ReferenceEcln | null`
à `OptionsDocumentMarche` (fourni par l'appelant depuis l'étude) et le passer : `{ neuf: indNeuf, ancien: referenceAncienDepuisBloc(bloc), ecln: options.ecln ?? null }`.
Libellé AVANT : `ecart.referenceUtilisee === 'neuf' ? 'au neuf (VEFA)' : 'à l’ancien (neuf non disponible)'`
APRÈS : `ecart.origineReference === 'ecln_departemental' ? 'au repère départemental du neuf (ECLN, moins précis que des ventes autour de la parcelle)' : ecart.referenceUtilisee === 'neuf' ? 'au neuf (VEFA)' : 'à l’ancien (neuf non disponible)'`.

c) `src/spaces/copilot/rendu/export/dossierBanque.ts`, `alerteEcartPrixSortie` : le seuil s'applique déjà (+15 %, `referenceUtilisee === 'neuf'`). Seul le libellé :
AVANT : `` `… à la médiane ${neuf ? 'du neuf (VEFA) du type du projet' : 'de l’ancien (neuf non disponible)'}` ``
APRÈS : `` `… ${ec.origineReference === 'ecln_departemental' ? 'au prix moyen départemental du neuf (ECLN) du type du projet' : `à la médiane ${neuf ? 'du neuf (VEFA) du type du projet' : 'de l’ancien (neuf non disponible)'}`}` ``
Ton de l'encadré : `'info'` comme pour le neuf DVF (déjà le cas, `referenceUtilisee === 'neuf'`).

d) Sources du dossier : citer « SDES, enquête ECLN, données départementales 2026-T3 (publié le 24/11/2026), licence ouverte » (`DONNEES_ECLN.source.licence.mention`).

## 8. Récapitulatif pour Codex

> Lot BANQUE-ECLN-1 (branche `banque-ecln-1`, base `banque-marche-neuf-1` 457d292f, dépôt `mimmoza-front-v2`). But : quand DVF n'a pas assez de
> ventes en VEFA autour du projet, comparer le prix de sortie à un repère public du NEUF au niveau du département plutôt qu'à l'ancien.
> Source : SDES, enquête ECLN, jeu DiDo « Données départementales sur la commercialisation des logements neufs » (id 63ecafe2c23793f3638edf24,
> rid 95e4190c-4d70-403f-9537-5b71fd005b1c), millésime 2026-11 publié le 24/11/2026, trimestre 2026-T3. Licence ouverte (DiDo « fr-lo », décret 2017-638).
> Colonne PRIX_M2 = prix TTC moyen au m² des logements neufs réservés par des particuliers, hors parking, hors frais de notaire ; programmes de 5 logements et plus ;
> France métropolitaine. Collectif → Appartement, Individuel → Maison ; « Tous logements » jamais utilisé. Secret ou 0 réservation → null, jamais estimé.
> Fichiers : `supabase/functions/_shared/marche/donnees/ecln-prix-departements.json` (96 départements, généré par
> `supabase/functions/_shared/marche/__outils__/regenerer-ecln.mjs`, options --millesime --trimestre --date-publication --consulte-le [--verifier] [--depuis-fichier]) ;
> `supabase/functions/_shared/marche/ecln.ts` (pur, importe le JSON) : `referenceEcln(codeDepOuInsee, 'Appartement'|'Maison')`,
> `referenceEclnDepuisEtude(etude)`, `departementDepuisInsee`. `prixNeuf.ts` : `ecartPrixSortie(prix, base, { neuf, ancien, ecln? })` ; ordre
> neuf DVF > ECLN du même type que le projet > ancien ; l'ECLN donne `referenceUtilisee: 'neuf'` (seuil +15 %) et `origineReference: 'ecln_departemental'`,
> texte « repère départemental ECLN 2026-T3, appartements neufs réservés — moins précis que des ventes autour de la parcelle ». Sans `ecln` : identique à avant.
> Tests : `ecln.test.ts` (8) ; tous les tests de `_shared/marche` passent sans modification (47/47). tsc : 0 erreur. Valeurs réelles : 64 collectif 4 804 €/m²
> (170 résa), individuel 4 019 (6) ; 69 collectif 4 441 (511). Écarts à 5 200 €/m² TTC : Ascain maisons +29,4 %, Bayonne +8,2 %, Lyon 3e +17,1 %.
> À raccorder (src, non fait) : passer `ecln: referenceEclnDepuisEtude(etude)` dans `adaptateurs/marche.ts`, option `ecln` dans `etudeMarcheDocument.ts`,
> libellés selon `origineReference` dans `etudeMarcheDocument.ts` et `dossierBanque.ts` (`alerteEcartPrixSortie`). Voir § 7 du journal
> `docs/mon-petit-promoteur/BANQUE-ECLN-1-journal.md`. Valeurs lues par lecture web (pas d'accès réseau direct) et contrôlées deux fois :
> lancer une fois le script avec `--verifier` depuis un poste ouvert. Aucun push, aucun déploiement, aucune migration.
