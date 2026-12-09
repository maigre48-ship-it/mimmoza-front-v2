# BANQUE-MARCHE-RACCORD-1 : raccordement du repère départemental ECLN dans le chat, l'étude de marché et le dossier banque. Journal

Lot du 09/12/2026. Branche `banque-marche-raccord-1`, créée depuis `banque-integration-3` (b0d5fe4d), puis fusion de `banque-ecln-1`
(80a95099) **sans avance rapide** (commit de fusion, aucun conflit). Travail fait dans une copie `git clone --shared` avec extraction partielle
(`/tmp/banque-marche-raccord-1`), branche rapatriée dans le dépôt par `git fetch`. Aucun checkout dans le dossier principal, aucun push, aucun
déploiement, aucune migration, aucune dépense, **aucune assertion de test existante modifiée**.

Point de départ : § 7 de `BANQUE-ECLN-1-journal.md`. Ordre de la référence de l'écart du prix de sortie (code de `banque-ecln-1`, inchangé) :
neuf DVF autour du projet > moyenne départementale ECLN du MÊME type > ancien DVF. L'ECLN compte comme « neuf » : seuil **+15 %** (décision d'Albé).

## 1. Fichiers modifiés

| Fichier | Changement |
|---|---|
| `src/spaces/copilot/rendu/adaptateurs/marche.ts` | `ecln: referenceEclnDepuisEtude(etude)` passé à `ecartPrixSortie` ; `ConfrontationMarche.ecln` |
| `src/spaces/copilot/rendu/export/etudeMarcheDocument.ts` | option `ecln` ; `libelleReferenceEcart`, `nomRepereEcln` (exportés) ; ligne du repère, libellé de l'écart, source SDES |
| `src/spaces/copilot/rendu/export/dossierBanque.ts` | option `repereEcln` ; code INSEE lu dans la parcelle ; alerte (section 11) et sources (section 5) selon `origineReference` |
| `src/spaces/copilot/rendu/export/ficheComite.ts` | libellé de la ligne « Prix de sortie / marché » selon `origineReference` ; entrée facultative `ecln` |
| `src/spaces/copilot/rendu/export/banqueMarcheRaccord1.test.ts` | nouveau, 8 tests |
| `supabase/functions/_shared/marche/**` | uniquement par la fusion de `banque-ecln-1` |

Non touchés : `dossierBanqueFinancement.ts`, `donneesProjet.ts`, `bilanTresorerieExcel.ts` (lot BANQUE-MOTEUR-FRONT-1 en parallèle), `exporterDossierProjet.ts`,
`package*.json`, migrations, `copilot-chat`.

## 2. D'où vient le code INSEE (le bloc `etude_marche` ne le porte pas)

- **Chat** (`adaptateurs/marche.ts`) : l'étude DVF complète est disponible (`data.etude`) : `perimetre.commune.insee` de l'étude, lu par
  `referenceEclnDepuisEtude` (code de `banque-ecln-1`).
- **Dossier banque** : `DonneesProjet.parcelle.insee` (déjà rempli par `donneesProjet.ts` depuis `synthese_urbanisme` → `parcelle.code_insee`,
  ou depuis `mission_carte` → `projet_mission.parcelle.insee`). À défaut, les 5 premiers caractères de l'IDU cadastral (code département + code
  commune, seulement si la forme est lisible : `^\d{5}` ou `^2[AB]\d{3}`). Aucun des deux : pas de repère, sortie identique à avant.
  Seul le **département** sert (moyenne départementale).
- **Type** : `typeReference` du bloc (type du projet, sinon le plus vendu). `ecartPrixSortie` refuse un ECLN d'un autre type (code ECLN-1).

## 3. AVANT → APRÈS

### a) `adaptateurs/marche.ts`
AVANT :
```ts
export interface ConfrontationMarche { readonly neuf: IndicateurNeuf; readonly ancien: ReferenceAncien; readonly ecart: EcartPrixSortie | null }
  const ecart = prixSortie ? ecartPrixSortie(prixSortie.valeurEurM2, prixSortie.base, { neuf, ancien }, { tauxTvaPct: prixSortie.tauxTvaPct ?? null }) : null;
  return { neuf, ancien, ecart };
```
APRÈS :
```ts
import { referenceEclnDepuisEtude } from '../../../../../supabase/functions/_shared/marche/ecln.ts';
export interface ConfrontationMarche { readonly neuf: IndicateurNeuf; readonly ancien: ReferenceAncien; readonly ecln: ReferenceEcln; readonly ecart: EcartPrixSortie | null }
  const ecln = referenceEclnDepuisEtude(out.data.etude);
  const ecart = prixSortie ? ecartPrixSortie(prixSortie.valeurEurM2, prixSortie.base, { neuf, ancien, ecln }, { tauxTvaPct: prixSortie.tauxTvaPct ?? null }) : null;
  return { neuf, ancien, ecln, ecart };
```
`etudeMarcheDepuisDvf` passe par `confrontationMarcheDepuisDvf` : l'avertissement du bloc dans le chat dit le repère ECLN quand il sert.

### b) `etudeMarcheDocument.ts`
AVANT :
```ts
export interface OptionsDocumentMarche { readonly prixSortie?: PrixSortieDocument | null }
    ? ecartPrixSortie(prixSortie.valeurEurM2, prixSortie.base, { neuf: indNeuf, ancien: referenceAncienDepuisBloc(bloc) }, …)
      ? `… % par rapport ${ecart.referenceUtilisee === 'neuf' ? 'au neuf (VEFA)' : 'à l’ancien (neuf non disponible)'}…`
    indicateurs.push({ libelle: 'Écart du prix de sortie retenu au marché', valeur, source: `${sourceDe(bloc, null)} ; prix de sortie : bilan du projet` });
    confrontation: { neuf: indNeuf, ecart },
```
APRÈS :
```ts
export interface OptionsDocumentMarche { readonly prixSortie?: PrixSortieDocument | null; readonly ecln?: ReferenceEcln | null }
export function libelleReferenceEcart(ec, ecln?) // « à la moyenne départementale ECLN 2026-T3, appartements neufs réservés — repère moins
                                                 //   précis que des ventes autour de la parcelle » | « au neuf (VEFA) » | « à l’ancien (neuf non disponible) »
export function nomRepereEcln(ecln?)
  const refs = ecln ? { neuf, ancien, ecln } : { neuf, ancien };          // sans option : arguments identiques à avant
  // ECLN retenu : ligne « Prix moyen au m² — neuf, moyenne départementale ECLN 2026-T3, appartements neufs réservés — repère … »
  //   valeur « 4 804 €/m² TTC hors parking — Pyrénées-Atlantiques (64), 170 réservation(s) au trimestre », source SDES
      ? `… % par rapport ${libelleReferenceEcart(ecart, ecln)}…`
  // source de la ligne d'écart : SDES (ECLN) au lieu de DVF quand l'ECLN sert ; source SDES ajoutée à `sources`
    confrontation: ecln ? { neuf: indNeuf, ecart, ecln } : { neuf: indNeuf, ecart },
```

### c) `dossierBanque.ts`
AVANT :
```ts
export type OptionsDossierBanque = OptionsFinancement;
export function alerteEcartPrixSortie(ec) …
  return `Marché : prix de sortie retenu au bilan supérieur de ${…} % à la médiane ${neuf ? 'du neuf (VEFA) du type du projet' : 'de l’ancien (neuf non disponible)'}, au-delà …`;
  const marche = d.marche ? documentDepuisBloc(d.marche, editeLe, { prixSortie: … }) : null;
```
APRÈS :
```ts
export type OptionsDossierBanque = OptionsFinancement & { readonly repereEcln?: boolean };
export function alerteEcartPrixSortie(ec, ecln?) …
  const nomRef = ec.origineReference === 'ecln_departemental' ? `à la ${nomRepereEcln(ecln)}`
    : `à la médiane ${neuf ? 'du neuf (VEFA) du type du projet' : 'de l’ancien (neuf non disponible)'}`;   // inchangé hors ECLN
  const codeCommune = d.parcelle?.insee ?? (IDU lisible ? idu.slice(0, 5) : null);
  const eclnM = options.repereEcln === true && d.marche && codeCommune && d.marche.typeReference ? referenceEcln(codeCommune, d.marche.typeReference) : null;
  const marche = d.marche ? documentDepuisBloc(d.marche, editeLe, { ...(eclnM ? { ecln: eclnM } : {}), prixSortie: … }) : null;
  // section 5 : source « SDES, enquête ECLN, données départementales 2026-T3 (…), licence ouverte » ajoutée aux puces si l'ECLN sert
  // fiche : ficheComite({ …, ecln })
```
Synthèse (section 1) : la ligne « Écart prix de sortie / marché » reprend la valeur de la section 5, donc le nouveau libellé (aucune ligne ajoutée).
Encadré de la section 5 : ton « info » sous le seuil, « alerte » au-dessus (inchangé : `referenceUtilisee === 'neuf'`).

### d) `ficheComite.ts`
AVANT : `` `${…} % ${neuf ? 'par rapport au neuf (VEFA)' : 'par rapport à l’ancien (neuf non disponible)'}…` ``
APRÈS : `` `${…} % par rapport ${libelleReferenceEcart(ec, e.ecln)}…` `` (même texte qu'avant pour le neuf DVF et l'ancien). Colonne seuil : « +15 % maximum (neuf) ».

### Textes produits (valeurs réelles ECLN, prix de sortie 5 200 €/m², base non précisée)
- Ascain collectif, synthèse : « +8,2 % par rapport à la moyenne départementale ECLN 2026-T3, appartements neufs réservés — repère moins précis
  que des ventes autour de la parcelle — base du prix retenu non précisée » (avant : « +16,6 % par rapport à l’ancien (neuf non disponible) … »). Pas d'alerte.
- Lyon 3e, section 11 et encadré de la section 5 : « Marché : prix de sortie retenu au bilan supérieur de 17,1 % à la moyenne départementale ECLN
  2026-T3, appartements neufs réservés — repère moins précis que des ventes autour de la parcelle, au-delà du seuil de vigilance Mimmoza de +15 %
  (base du prix retenu non précisée : TTC ou HT ? comparé tel quel) — prix de sortie à justifier. » (avant : écart non renseigné, aucune référence).
  Fiche : « +17,1 % par rapport à la moyenne départementale ECLN 2026-T3, appartements neufs réservés — repère … , base du prix non précisée » ·
  « +15 % maximum (neuf) » · « au-dessus du seuil de vigilance Mimmoza ».

## 4. Pourquoi une option `repereEcln` dans le dossier banque (à décider par Albé)

Activé par défaut, le repère change le résultat de 3 assertions EXISTANTES (fixture FICTIVE « Ville-Moyenne », parcelle `64999` → département 64,
projet de maisons) : `banqueFiche1.test.ts` tests 1 et 4 (« +106,8 % par rapport à l’ancien » devient « +29,4 % par rapport à la moyenne
départementale ECLN 2026-T3, maisons neuves réservées … ») et `dossierBanque.test.ts` test 3 (source SDES ajoutée à la section 5). La règle du lot
interdit de modifier une assertion existante : le comportement par défaut est donc **gardé** et le repère s'active par `{ repereEcln: true }`.
- Le chat (adaptateur) et le document d'étude (option `ecln`) l'utilisent dès qu'il est transmis.
- **Pour l'activer dans l'export réel** (hors de mon périmètre), une ligne dans `src/spaces/copilot/rendu/export/exporterDossierProjet.ts` (l. 107-108) :
  AVANT : `dossierBanqueDepuisProjet(donnees, edite, { pieces, dateDemarrage: pieces.dateDemarrage ?? null })` (et la variante avec `annexesJointes`)
  APRÈS : `dossierBanqueDepuisProjet(donnees, edite, { pieces, dateDemarrage: pieces.dateDemarrage ?? null, repereEcln: true })`
  Alternative : rendre le repère actif par défaut ET mettre à jour les 3 assertions citées (décision d'Albé, les valeurs nouvelles sont réelles).

## 5. Tests (09/12/2026, VM Linux, Node 22.23.5)

```
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/marche/*.test.ts
  → 47 / 47
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/banqueMarcheRaccord1.test.ts   → 8 / 8 (nouveau)
  … banqueIntegration3.test.ts → 8 / 8 ; banqueIntegration2.test.ts → 12 / 12 ; banqueFiche1.test.ts → 7 / 7 ; dossierBanque.test.ts → 8 / 8
  … etudeMarche.test.ts → 7 / 7 ; etudeMarcheNeuf.test.ts → 6 / 6 ; src/spaces/copilot/rendu/rendu.test.ts → 19 / 19 ; missionCarte3.test.ts → 4 / 4
tsc 5.9.3 (tsconfig.app.json, types node) sur marche.ts, etudeMarcheDocument.ts, dossierBanque.ts, ficheComite.ts, banqueMarcheRaccord1.test.ts → 0 erreur
esbuild (bundle navigateur de dossierBanque.ts, import JSON `with { type: 'json' }`) → OK
```
Environnement de la VM : `ESBUILD_MODULE=/opt/cowork-node-tools/node_modules/esbuild/lib/main.js` ; `exceljs` remplacé, dans la copie `/tmp`
seulement, par son paquet `dist/exceljs.min.js` (le chargement des 544 fichiers d'exceljs depuis le disque monté dépassait 160 s). Sous Windows,
lancer normalement (voir § 7).

Nouveaux tests (`banqueMarcheRaccord1.test.ts`) :
| Cas | Résultat |
|---|---|
| Libellés | ECLN « moyenne départementale ECLN 2026-T3, appartements neufs réservés / maisons neuves réservées — repère moins précis que des ventes autour de la parcelle » ; neuf DVF « au neuf (VEFA) » et ancien inchangés ; aucun mot interdit |
| Chat, Ascain collectif | ECLN 64 appartements 4 804 €/m², +8,2 %, `origineReference: 'ecln_departemental'`, avertissement du bloc |
| Document, Ascain collectif | sans option : +16,6 % à l'ancien (inchangé) ; avec : ligne du repère, +8,2 %, source SDES |
| Maisons, Calvados « secret » | ancien (+9,2 %), libellé inchangé, ECLN dit non retenu ; dossier (parcelle FICTIVE 14118, ventes d'Ascain) : idem |
| Dossier, Ascain collectif | synthèse, section 5, fiche avec le libellé ECLN ; encadré « info », aucune alerte |
| Dossier, Lyon 3e | +17,1 % : alerte section 11, encadré « alerte », fiche « au-dessus du seuil » ; sans option : pas d'écart (comme avant) |
| Alerte sans repère transmis | libellé ECLN sans trimestre ni type (rien d'inventé) |
| Neuf DVF suffisant (Grande-Ville fictive, parcelle FICTIVE 69383) | dossier et document strictement identiques avec ou sans ECLN (`deepEqual`) |

## 6. Limites

- Toutes celles de `BANQUE-ECLN-1-journal.md` § 5 (moyenne de tout le département, un trimestre, programmes de 5 logements et plus, prix hors
  parking contre DVF parking compris, DOM non couverts, valeurs à vérifier une fois avec `--verifier`).
- Dossier banque : le département est celui de la PARCELLE ; l'étude DVF peut avoir été lancée sur une autre commune (le bloc ne le dit pas).
  Les deux viennent normalement de la même parcelle.
- La vigilance « prix du neuf (VEFA) non disponible dans les données — le prix de sortie n’est pas confronté à des ventes neuves » reste écrite quand
  l'ECLN sert : c'est exact (l'ECLN compte des réservations, pas des ventes DVF), non modifié.
- Le repère ajoute le fichier JSON (≈ 49 Ko) au graphe du front (via `marche.ts` et `dossierBanque.ts`).
- Activation dans l'export réel : voir § 4.

## 7. Récapitulatif pour Codex

> Lot BANQUE-MARCHE-RACCORD-1 (branche `banque-marche-raccord-1`, base `banque-integration-3` b0d5fe4d + fusion sans avance rapide de `banque-ecln-1`
> 80a95099, dépôt `mimmoza-front-v2`). But : utiliser le repère départemental du neuf (SDES, enquête ECLN, 2026-T3, fichier versionné
> `supabase/functions/_shared/marche/donnees/ecln-prix-departements.json`, module `ecln.ts`) quand DVF n'a pas assez de ventes en VEFA, dans le chat,
> le document d'étude de marché et le dossier banque. Ordre (code `prixNeuf.ts`, inchangé) : neuf DVF > ECLN du même type > ancien ; l'ECLN compte
> comme « neuf » (seuil de vigilance +15 %). Fichiers : `src/spaces/copilot/rendu/adaptateurs/marche.ts` (`ecln: referenceEclnDepuisEtude(etude)`
> passé à `ecartPrixSortie`, `ConfrontationMarche.ecln`) ; `src/spaces/copilot/rendu/export/etudeMarcheDocument.ts` (option `ecln`, fonctions exportées
> `libelleReferenceEcart(ec, ecln)` et `nomRepereEcln(ecln)`, ligne « Prix moyen au m² — neuf, moyenne départementale ECLN … », source SDES) ;
> `src/spaces/copilot/rendu/export/dossierBanque.ts` (option `repereEcln?: boolean` de `OptionsDossierBanque` ; code INSEE = `parcelle.insee`, sinon
> 5 premiers caractères de l'IDU ; `alerteEcartPrixSortie(ec, ecln?)` ; source SDES en section 5 ; `ecln` transmis à la fiche) ;
> `src/spaces/copilot/rendu/export/ficheComite.ts` (libellé de la ligne « Prix de sortie / marché » via `libelleReferenceEcart`, entrée facultative `ecln`).
> Libellé ECLN : « moyenne départementale ECLN 2026-T3, appartements neufs réservés — repère moins précis que des ventes autour de la parcelle ».
> Libellés du neuf DVF et de l'ancien inchangés (assertions existantes). Sans option `repereEcln`, le dossier banque est identique à avant : l'activer
> par défaut changerait 3 assertions existantes (banqueFiche1 tests 1 et 4, dossierBanque test 3) ; pour l'export réel, ajouter `repereEcln: true`
> aux deux appels de `dossierBanqueDepuisProjet` dans `exporterDossierProjet.ts` (non fait, hors périmètre). Tests : nouveau
> `src/spaces/copilot/rendu/export/banqueMarcheRaccord1.test.ts` (8) ; `_shared/marche` 47/47 ; banqueIntegration3, banqueIntegration2, banqueFiche1,
> dossierBanque, etudeMarche, etudeMarcheNeuf, rendu, missionCarte3 : tous verts sans modification ; tsc 0 erreur. Exemples réels : Ascain collectif
> +8,2 % (ECLN 64, 4 804 €/m²), Lyon 3e +17,1 % (ECLN 69, 4 441 €/m², alerte). Aucun push, aucun déploiement, aucune migration.
