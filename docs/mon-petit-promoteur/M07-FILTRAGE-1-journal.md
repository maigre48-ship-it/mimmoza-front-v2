# M07-FILTRAGE-1 — Les sorties du moteur ne vont au client que pour les modules achetés

Agent M07-FILTRAGE-1, 11/12/2026. Branche `m07-filtrage-1`, créée depuis `film-l5-1` (b43edaec).
Rien n'est poussé, déployé ni appliqué en base. Aucune dépense, aucun appel au modèle, à la production ni à la base.
**Aucun prix changé** ; aucun golden ni aucune assertion existante modifiés.
Fichiers interdits non touchés : `filmMission.ts`, `mission-film.ts`, `dossierMoteur.ts`, exécutant M14, `_shared/billing/**`, `_shared/urbanisme/**`, choix du scénario et de la maquette au devis.

| Commit | Contenu |
|---|---|
| `c5c5100d` | instantané « interrupteur éteint » écrit sur b43edaec **avant** tout changement : `__fixtures__/m07-filtrage-1/eteint-avant.json` + son outil |
| `f185aa1a` | code : `livrablesM07.ts` (nouveau), `mission-fond.ts`, `fileMoteur.ts`, `index.ts` (3 lignes) + 9 tests |
| `3275c41e` | filtre aussi la méthode facultative `recalculer` (second bilan recalculé de SECOND-BILAN-RECALC-1) + 1 test |
| (ce commit) | ce journal |

Pas de commit « GOLDEN À VALIDER PAR ALBÉ » : aucun golden n'a bougé (registre 17/17, mission-carte 11/11, urbanisme 11/11).

## 0. Synthèse

- Nouvel interrupteur **`COPILOT_M07_LIVRABLES_ACHETES=actif`**, éteint par défaut. Seule la valeur exacte « actif » l'allume.
- **Éteint** : l'exécutant M07 est rendu tel quel (même objet). La sortie est identique à l'octet près à `eteint-avant.json` (testé, ainsi qu'avec les valeurs « oui », « 1 », « ACTIF », « true »).
- **Allumé**, la sortie de M07 est filtrée **à la sortie de l'exécutant**, selon les lignes du devis de la mission :
  - M08 non acheté : aucune planche (plans PDF / DXF), ni mention ni lien ;
  - M09 non acheté : aucune IFC ;
  - M12b non acheté : pas de DPGF détaillée. Le second bilan reste **calculé** sur la DPGF (mêmes chiffres, même charge foncière), mais seul le **total** est montré, avec la mention « Détail par lot disponible avec le module DPGF (M12b). ».
- À la place de chaque livrable retiré : un bloc de **proposition d'achat** (texte + code du module). Le prix est **lu dans la grille active** (`grilleActive()`), jamais écrit dans le code. Le pack qui ne contient que M07, M08, M09 et M12b (« Dossier projet » d'OFFRE-GRILLE-1) n'est cité que s'il existe dans la grille lue. Aujourd'hui (2026-12-b), il n'existe pas.
- **Constat bloquant avant d'allumer (D-MF-1)** : dans la grille 2026-12-c (`grille-m07.ts`, fichier interdit ici), le libellé de M07 est « Conception 3D, plans, IFC et DPGF par le moteur ». Il est affiché au devis et au récapitulatif. Il contredit l'option A.

## 1. Repérage : où les sorties du moteur vont au client

| # | Endroit | Fichier | Avant | Après (allumé) |
|---|---|---|---|---|
| 1 | Blocs de mission de M07 (synthèse du second bilan, texte, bouton « Retenir ce bilan », contrôle du gabarit) | `dossierMoteur.ts` `finaliser` → `tranche.ts` (émission) | résumé du moteur « IFC 4 relu valide, plans PDF + DXF, DPGF 18 lots » ; 18 postes « Lot NN — … » ; détail des lots dans « Pourquoi l'écart » ; note VRD (lots 01 / 18) ; « Σ des 18 lots » | filtré par l'enveloppe `livrablesM07Filtres` (mission-fond.ts), sans toucher à `dossierMoteur.ts` |
| 2 | Rapport / récapitulatif de fin, publication dans la conversation | `fond.ts` `blocsDeLIssue`, `mission-fond.ts` `publierDansConversation` | reprend les émissions | filtré (vient du n° 1) ; **libellé de M07 de la grille non filtré** (D-MF-1) |
| 3 | Données du module (`donnees.dossier_projet` : résumé, hypothèses, `lots`) → point de reprise (`agent_missions.etat`), `donneesLivrees`, pont du projet | `dossierMoteur.ts`, `point.ts`, `pontProjet.ts` | tout | textes filtrés ; `lots` retiré sans M12b ; `total_ht`, `aleas_ht`, `second_bilan` gardés ; `livrables_m07` ajouté (compris / non compris, offres lues) |
| 4 | Liens de téléchargement | — | **aucun lien** vers les planches ou l'IFC du moteur dans le code actuel (artefact `moteur:<id>` converti en uuid, jamais affiché) | le filtre retire quand même `apercu_plan`, `apercu_bim`, cartes `plans` / `bim` de `grille_livrables`, documents IFC / DXF / plans / DPGF de `liste_documents` s'ils apparaissent un jour |
| 5 | Contexte du modèle : « CALCULS DU SERVICE MOTEUR » | `fileMoteur.ts` `blocSuiviMoteur`, `index.ts` | « dossier projet (maquette, plans, IFC, DPGF) » | intitulé neutre `INTITULE_DOSSIER_PROJET_FILTRE` |
| 6 | Contexte du modèle : messages de la conversation, « ÉTAT RÉEL DES MISSIONS » | blocs publiés ; `ligneAvancementPoint` | blocs ; codes seulement | filtrés (n° 1) ; codes seulement, inchangé |
| 7 | Second bilan **recalculé** à la livraison de M13 (branche `second-bilan-recalc-1`, non fusionnée) | `ExecuteurLong.recalculer` | relit le résultat brut du moteur → détail par lot | `recalculer` enveloppé s'il existe (testé après fusion d'essai) |
| 8 | Dossier client (VIS-60), export, documents M17 / M18 | `dossier-client.ts` (lit `studio_jobs`), `mission-carte-documents.ts` (lit les données de M17 / M18) | aucune sortie de M07 | rien à filtrer (vérifié) |
| 9 | Site : livrables BIM (`bim-livrables`, `adaptateurs/livrables.ts`) | copies faites par le Studio 3D dans le navigateur | pas des sorties de M07 | non touché ; aucun affichage propre à M07 dans `src/` (vérifié par recherche) |
| 10 | `moteur_jobs.resultat` brut (lisible par le propriétaire, RLS) et fichiers éventuels du moteur | base, PC moteur | tout | **non filtré** (limite L2, décision D-MF-3) |
| 11 | « Retenir ce bilan » | `mission-fond.ts` `retenirBilanMoteur` | n'enregistre que des totaux | inchangé |

## 2. Changements (AVANT / APRÈS)

### 2.1 `supabase/functions/copilot-chat/agent/mission-fond.ts`

AVANT (imports)
```ts
import { prealablesFilm } from './mission-film.ts';
import { lireBatiParcelle } from './mission-carte-saisie.ts';
```
APRÈS
```ts
import { prealablesFilm } from './mission-film.ts';
// M07-FILTRAGE-1 (interrupteur COPILOT_M07_LIVRABLES_ACHETES, éteint : exécutant M07 rendu tel quel) : sortie de M07
// filtrée selon les modules achetés (M08 planches, M09 IFC, M12b DPGF détaillée).
import { acheteDansDevis, acheteSurPort, livrablesM07Filtres } from '../../_shared/mission-file/livrablesM07.ts';
import { lireBatiParcelle } from './mission-carte-saisie.ts';
```

AVANT (route planifiée, `construireMissionDeFond`)
```ts
      ...(moteurDossierActif(d.lire) ? { [MODULE_DOSSIER_PROJET]: executeurDossierProjet({ db: d.db, identite: id, lire: d.lire, horloge: h }) } : {}),
```
APRÈS
```ts
      ...(moteurDossierActif(d.lire) ? { [MODULE_DOSSIER_PROJET]: livrablesM07Filtres(executeurDossierProjet({ db: d.db, identite: id, lire: d.lire, horloge: h }), d.lire, acheteDansDevis(m.point)) } : {}),
```

AVANT (chat, `avecMissionDeFond`)
```ts
      ex = executeurDossierProjet({ db: o.admin(), identite, lire: o.lire, horloge: h });
```
APRÈS
```ts
      ex = livrablesM07Filtres(executeurDossierProjet({ db: o.admin(), identite, lire: o.lire, horloge: h }), o.lire, acheteSurPort(port));
```

### 2.2 `supabase/functions/_shared/moteur/fileMoteur.ts`

AVANT
```ts
/** Nom lisible d'un travail pour le chat. */
export function intituleTravail(t: Pick<TravailMoteurLu, 'operation' | 'params'>): string {
  …
  if (t.operation === OPERATION_DOSSIER_PROJET) return 'dossier projet (maquette, plans, IFC, DPGF)';
…
export function blocSuiviMoteur(travaux: readonly TravailMoteurLu[]): string {
  if (!travaux.length) return '';
  const lignes = travaux.slice(0, 8).map((t) => { const s = suiviTravail(t); return `- ${intituleTravail(t)} : ${s.libelle.toUpperCase()} — ${s.phrase}`; });
```
APRÈS
```ts
export const INTITULE_DOSSIER_PROJET_FILTRE = 'dossier projet du moteur (maquette 3D ; plans, IFC et DPGF seulement si leurs modules sont commandés)';
export interface OptionsSuiviMoteur { readonly livrablesAchetes?: boolean }

/** Nom lisible d'un travail pour le chat. */
export function intituleTravail(t: Pick<TravailMoteurLu, 'operation' | 'params'>, o: OptionsSuiviMoteur = {}): string {
  …
  if (t.operation === OPERATION_DOSSIER_PROJET) return o.livrablesAchetes ? INTITULE_DOSSIER_PROJET_FILTRE : 'dossier projet (maquette, plans, IFC, DPGF)';
…
export function blocSuiviMoteur(travaux: readonly TravailMoteurLu[], o: OptionsSuiviMoteur = {}): string {
  if (!travaux.length) return '';
  const lignes = travaux.slice(0, 8).map((t) => { const s = suiviTravail(t); return `- ${intituleTravail(t, o)} : ${s.libelle.toUpperCase()} — ${s.phrase}`; });
```

### 2.3 `supabase/functions/copilot-chat/index.ts` (3 lignes)

AVANT
```ts
import { blocSuiviMoteur, type ClientMoteur, portMoteurSupabase } from '../_shared/moteur/fileMoteur.ts';
…
    return blocSuiviMoteur(travaux);
```
APRÈS
```ts
import { blocSuiviMoteur, type ClientMoteur, portMoteurSupabase } from '../_shared/moteur/fileMoteur.ts';
// M07-FILTRAGE-1 (COPILOT_M07_LIVRABLES_ACHETES, éteint : bloc inchangé) : intitulé neutre du travail « dossier projet ».
import { m07LivrablesAchetesActif } from '../_shared/mission-file/livrablesM07.ts';
…
    return m07LivrablesAchetesActif((k) => Deno.env.get(k)) ? blocSuiviMoteur(travaux, { livrablesAchetes: true }) : blocSuiviMoteur(travaux);
```

### 2.4 Nouveaux fichiers

AVANT : absent → APRÈS : `supabase/functions/_shared/mission-file/livrablesM07.ts` (pur, sauf la lecture du catalogue). Il contient :
- `INTERRUPTEUR_M07_LIVRABLES_ACHETES`, `m07LivrablesAchetesActif(lire)` ;
- `MODULE_DU_LIVRABLE` (plans → M08, ifc → M09, dpgf → M12b), `achatsM07(achete)` ;
- `acheteDansDevis(point)` (route planifiée : ligne au devis du point de reprise) et `acheteSurPort(port)` (chat : ligne réservée, ni retirée ni annulée) ;
- `offreLivrable(l, grille = grilleActive())` : module, libellé, `prixModuleHT`, `jetonsDepuisEur`, statut, packs « dossier projet » **lus** ;
- `blocPropositionAchat`, `filtrerTexteM07`, `filtrerResultatM07`, `filtrerComplementM07` ;
- `livrablesM07Filtres(ex, lire, achete)` : éteint, même objet ; allumé, `finaliser` (et `recalculer` s'il existe) enveloppés.

Règles du filtre :

| Non acheté | Blocs texte, résumés, avertissements, données (textes) | Blocs structurés | Données |
|---|---|---|---|
| M08 | segment (séparé par « , » ou « ; » hors parenthèses) contenant « plans », « planche(s) », « DXF », « plan(s) d'architecte » : retiré | `apercu_plan`, carte `plans`, documents DXF / plans : retirés | clés `plan(s)_…`, `planche(s)`, `dxf` retirées |
| M09 | segment contenant « IFC » ou « maquette BIM » : retiré | `apercu_bim`, carte `bim`, documents IFC : retirés | clés contenant `ifc` retirées |
| M12b | segment contenant « Lot NN », « lot(s) NN », « corps d'état », « Σ des N lots » : retiré (le préfixe « … : » est gardé) ; « 18 lots » → supprimé | 18 postes « Lot NN — … » de la synthèse fusionnés en 1 poste « Travaux — DPGF du moteur (total HT ; détail par lot : module DPGF) » au total exact ; mention ajoutée aux avertissements (3ᵉ) et au texte | `dossier_projet.lots`, `par_lot`, `detail_par_lot` retirés |

La phrase par défaut du dossier « Maquette, plans, IFC et DPGF produits par le service moteur. » est réécrite selon les achats (ex. « Maquette, IFC et total de la DPGF produits par le service moteur. »).

Exemple réel (Ascain AP0350, sortie figée de PARCOURS-MOTEUR-1, M07 seul) :

AVANT
```
Dossier projet du moteur : Ascain AP0350 : R+1 « collectif » 42,5 × 14 m, SDP 1 190 m², SHAB 944,95 m², hauteur mesurée 7,44 m, 16 logements estimés (15 dessinés), IFC 4 relu valide, plans PDF + DXF, DPGF 18 lots (2 048 570 € HT hors aléas + 102 429 € d'aléas, 1 721 € HT/m² SDP).
```
APRÈS
```
Dossier projet du moteur : Ascain AP0350 : R+1 « collectif » 42,5 × 14 m, SDP 1 190 m², SHAB 944,95 m², hauteur mesurée 7,44 m, 16 logements estimés (15 dessinés), DPGF (2 048 570 € HT hors aléas + 102 429 € d'aléas, 1 721 € HT/m² SDP).
…
_Détail par lot disponible avec le module DPGF (M12b)._
**Planches (plans PDF et DXF) : non compris dans votre commande** (module M08 non acheté). Disponible avec le module M08 « Plans d'architecte » : 149 € HT (1 490 jetons) — bientôt disponible.
**Maquette IFC : non compris dans votre commande** (module M09 non acheté). Disponible avec le module M09 « Maquette BIM (IFC) » : 149 € HT (1 490 jetons) — bientôt disponible.
**DPGF détaillée par lot : non compris dans votre commande** (module M12b non acheté). Le second bilan ci-dessus est calculé sur la DPGF du moteur, mais seul son total vous est montré. Disponible avec le module M12b « DPGF » : 149 € HT (1 490 jetons) — bientôt disponible.
```
(149 € et 1 490 jetons sont lus dans `catalogue.ts` à l'exécution ; « bientôt disponible » vient du statut lu.)

AVANT : absent → APRÈS : `supabase/functions/_shared/mission-file/__outils__/instantaneM07Filtrage.ts`. C'est l'outil de l'instantané, écrit et lancé sur b43edaec **avant** le changement. Il fait passer la chaîne M07 par `construireMissionDeFond`, avec le moteur simulé, et produit :
- la sortie figée ;
- la même sortie avec un détail par lot **synthétique** (le total réel réparti au prorata 1..18, libellés « SYNTHÉTIQUE, test », même procédé que `parcoursIntegration.test.ts`) ;
- le bloc de contexte du moteur.

AVANT : absent → APRÈS : `supabase/functions/_shared/mission-file/__fixtures__/m07-filtrage-1/eteint-avant.json` (103 098 octets).

AVANT : absent → APRÈS : `supabase/functions/_shared/mission-file/m07Filtrage.test.ts` (10 tests, § 3).

## 3. Tests

Lancés dans la copie `/tmp`, un fichier par appel. Commande : `node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <f>`.

Nouveaux — `m07Filtrage.test.ts` **10/10** :
1. éteint (variable absente, « oui », « 1 », « ACTIF », « true ») : instantané identique à l'octet près à `eteint-avant.json` ;
2. éteint : même objet ; allumé : seul `finaliser` enveloppé ;
3. **M07 seul** (sortie figée ET lots synthétiques) :
   - ni IFC, ni plans / DXF, ni détail par lot, dans les blocs, les données et le récapitulatif ;
   - total DPGF 2 048 570 € et second bilan identiques à l'éteint ;
   - facturation et devis identiques ;
   - 3 propositions, prix égaux à `prixModuleHT(moduleMission(code))` ;
4. **M07 + M08** : planches montrées ; IFC et détail retirés ; 2 propositions (M09, M12b) ;
5. **pack complet** M07 + M08 + M09 + M12b : sortie **identique** à l'éteint (JSON égal), aucune proposition ;
6. **second bilan avec DPGF non achetée** (M07 + M08 + M09, lots synthétiques) :
   - même second bilan (charge foncière à rebours 494 046 €) ;
   - 18 postes → 1 poste de 2 048 570 € ; coût total égal ;
   - mention présente ; plans et IFC gardés ; 1 proposition (M12b) ;
7. pack « dossier projet » lu dans la grille (prix du pack de la grille d'essai = somme des modules, calculée) ; le pack Dossier banque n'est jamais proposé ;
8. texte : phrase par défaut, `lots` retiré, prédicats `acheteDansDevis` et `acheteSurPort` ;
9. contexte du modèle : intitulé neutre allumé, inchangé éteint ; appel d'`index.ts` vérifié ;
10. `recalculer` (SECOND-BILAN-RECALC-1) filtré, sans nouvelle proposition ni `livrables_m07`.

Pour les cas avec M08 / M09 / M12b (aujourd'hui « bientôt »), une **grille d'essai** est construite dans le test seulement : la grille 2026-12-c avec ces 3 modules mis à « disponible ». **Aucun prix n'y change.**

Existants, sans modification :

| Fichier | Résultat |
|---|---|
| `filmMission` | 11/11 |
| `filmMissionEteint` (`film-mission-1/eteint-avant.json`) | 2/2 |
| `fond` | 3/3 |
| `identite` | 3/3 |
| `missionM07` | 6/6 |
| `parcoursIntegration` | 5/5 |
| `parcoursIntegration2` | 4/4 |
| `tranche` | 6/6 |
| `fileMoteur` | 4/4 |
| `fileMoteurServeur` | 3/3 |
| `film-l5-1` | 10/10 |
| `film-titre-1` | 9/9 |
| `mission-carte-documents` | 9/9 (+4 sautés) |
| `mission-carte-interrupteur` | 3/3 |
| `mission-carte-reel` | 8/8 |
| `mission-carte-tick` | 2/2 |
| `mission-carte` | 5/5 |
| `mission-fond` | 6/6 |
| `mission-m06-1` | 11/11 |
| `mission-m07` | 5/5 |
| `mission` | 48/48 |
| goldens `registre-golden` | 17/17 |
| goldens `mission-carte-golden` | 11/11 |
| goldens `urbanisme-golden` | 11/11 |
| `mission-film` | **4/6** |

`mission-film` : les 2 échecs (« M15 … impossible ici tant que le scénario au devis (L5) manque », « raisons dans l'ordre … ») sont **déjà présents sur b43edaec**. Vérifié en relançant sans mes changements. Ce sont les 2 assertions L5 « à valider par Albé » de FILM-L5-1. Fichier interdit, non touché.

Front (`ESBUILD_MODULE=/opt/cowork-node-tools/node_modules/esbuild/lib/main.js node --import ./scripts/crochets-tests.mjs --test <f>`) :

| Fichier | Résultat |
|---|---|
| `configM07Front1` | 6/6 |
| `parcoursAffichage1` | 7/7 |
| `filmL51Front` | 7/7 |

`taille-deploiement` **5/5** : copie de copilot-chat **3 596 155 → 3 606 216 octets** (+10 061 ; 254 → 255 fichiers), sous 4 000 000.

tsc `--strict --noEmit` (`tsconfig.index.json` : `copilot-chat/index.ts` entier, plus le test et l'outil de l'instantané) : **0 erreur**.

ESLint (configuration du dépôt, paquets copiés hors du montage) :
- `livrablesM07.ts`, `m07Filtrage.test.ts`, `instantaneM07Filtrage.ts`, `fileMoteur.ts`, `mission-fond.ts` : **0 problème** ;
- `index.ts` : 1 problème **déjà présent** sur la base (`OUTIL_STUDIO_COMMANDER_DEF` inutilisé), inchangé.

Fusions d'essai dans la copie (annulées ensuite) :
- avec `second-bilan-recalc-1`, `film-pont-atelier-1` et `offre-grille-1` : **aucun conflit** ;
- après fusion avec `second-bilan-recalc-1` : `m07Filtrage` 10/10, `secondBilanRecalc` 6/6, `bilanSecondPrix` 6/6, `missionM07` 6/6.

## 4. Limites

- **L1 — libellé de M07 (D-MF-1)**. Le devis, le configurateur et le récapitulatif affichent « Conception 3D, plans, IFC et DPGF par le moteur » (grille 2026-12-c, `grille-m07.ts`, interdit ici). Le test 3 le constate explicitement.
- **L2 — filtrage à la sortie seulement**. Le moteur produit toujours plans, IFC et DPGF, car la demande `dossier-projet` n'est pas changée. Deux sources restent donc non filtrées :
  - le résultat brut dans `moteur_jobs.resultat`, lisible par le propriétaire par l'API (RLS). Le site ne l'affiche nulle part (vérifié) ;
  - les fichiers éventuels écrits par le moteur sur le PC ou en stockage (dépôt du Studio, hors de ce dépôt).
- **L3 — filtre par motifs** sur les textes du moteur (résumé, hypothèses, contrôles). Il est éprouvé sur la vraie sortie figée d'Ascain. Une formulation différente du moteur (ex. « maquette numérique », « vue en plan ») pourrait passer. Un contrat structuré (champs `livrables` séparés du résumé) serait plus sûr.
- **L4 — sans M12b**, deux éléments qui citent des lots disparaissent avec le détail :
  - la note VRD / aménagements extérieurs (lots 01 et 18 : « plus de double compte ») ;
  - la ligne « Σ des 18 lots ».

  Le poste fusionné et la mention les remplacent.
- **L5 — M08, M09 et M12b n'ont pas d'exécutant**. Commandés dans la même mission, ils passent en échec après M07 et sont remboursés, alors que M07 a déjà montré planches, IFC ou DPGF. Ils sont aujourd'hui « bientôt », donc **non commandables** : il faut des exécutants qui « livrent » ces sorties de M07 avant de les ouvrir.
- **L6 — chemin du chat**. `avecMissionDeFond` avec `acheteSurPort` est vérifié par test unitaire du prédicat, pas par la chaîne complète. La route planifiée, elle, est testée de bout en bout via `construireMissionDeFond`.
- **L7 — proposition sans bouton**. Le contrat de blocs n'a pas d'action « commander un module ».
- **L8 — données synthétiques**. Le détail par lot des tests est synthétique (le vrai détail n'a pas été conservé par PARCOURS-MOTEUR-1) et marqué comme tel. Aucune valeur de prix ni de bilan n'est inventée.
- **L9 — conflit fonctionnel probable avec SECOND-BILAN-RECALC-1**. Il n'y a **aucun conflit textuel** (fusion d'essai propre), et `recalculer` est déjà enveloppé. Mais le filtre dépend de la **forme** des sorties de `blocsSecondBilan` : libellés « Lot NN — … », titre `### Second bilan`, clé `dossier_projet.lots`. Si cet agent ou un autre change ces formes, il faut relancer `m07Filtrage.test.ts`.

## 5. Décisions à prendre (Albé)

- **D-MF-1 (bloquant avant d'allumer)** : remettre le libellé de M07 de la grille 2026-12-c à « Maquette 3D et volumétrie », pour coller à l'option A. Change une ligne de `grille-m07.ts` (`LIBELLE_M07_MOTEUR`) et l'assertion correspondante de `missionM07.test.ts`, ainsi que l'empreinte 2026-12-c. Cela relève de l'agent facturation.
- **D-MF-2** : la proposition d'achat doit-elle devenir un bouton ? Il faudrait une nouvelle action au contrat de blocs (`commander_module`) et son traitement dans le configurateur. Proposé : oui, dans une mission séparée.
- **D-MF-3** : faut-il aussi ne plus **demander** plans et IFC au moteur quand M08 / M09 ne sont pas achetés ? Cela modifie `demandeDossierProjetDepuisMission` dans `pontMission.ts` et le contrat du moteur. C'est plus sûr (L2) et moins coûteux en calcul. En revanche, un achat ultérieur de M08 ou M09 demanderait de relancer le moteur. La DPGF reste toujours demandée (second bilan).
- **D-MF-4** : quand on ouvre M08, M09 et M12b, faut-il des exécutants qui « livrent » les sorties de M07 (au lieu d'un remboursement, L5) ?
- **D-MF-5** : sans M12b, garder une phrase générique sur VRD et extérieurs, sans numéro de lot (L4) ?

## 6. Commande PowerShell (PC d'Albé)

```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git worktree add C:\Users\maigr\Dev\_wt-m07-filtrage m07-filtrage-1
cmd /c mklink /J C:\Users\maigr\Dev\_wt-m07-filtrage\node_modules C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
cd C:\Users\maigr\Dev\_wt-m07-filtrage
$tests = @(
  'supabase/functions/_shared/mission-file/m07Filtrage.test.ts',
  'supabase/functions/_shared/mission-file/missionM07.test.ts',
  'supabase/functions/_shared/mission-file/filmMissionEteint.test.ts',
  'supabase/functions/_shared/mission-file/filmMission.test.ts',
  'supabase/functions/_shared/mission-file/tranche.test.ts',
  'supabase/functions/_shared/mission-file/fond.test.ts',
  'supabase/functions/_shared/mission-file/parcoursIntegration.test.ts',
  'supabase/functions/_shared/mission-file/parcoursIntegration2.test.ts',
  'supabase/functions/_shared/moteur/fileMoteur.test.ts',
  'supabase/functions/copilot-chat/agent/mission-fond.test.ts',
  'supabase/functions/copilot-chat/agent/mission-m07.test.ts',
  'supabase/functions/copilot-chat/agent/mission-film.test.ts',
  'supabase/functions/copilot-chat/agent/film-l5-1.test.ts',
  'supabase/functions/copilot-chat/agent/mission-carte.test.ts',
  'supabase/functions/copilot-chat/agent/mission.test.ts',
  'supabase/functions/copilot-chat/registre-golden.test.ts',
  'supabase/functions/copilot-chat/mission-carte-golden.test.ts',
  'supabase/functions/copilot-chat/urbanisme-golden.test.ts',
  'supabase/functions/copilot-chat/taille-deploiement.test.ts'
)
foreach ($f in $tests) { node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test $f }
foreach ($f in @('configM07Front1', 'parcoursAffichage1', 'filmL51Front')) { node --import ./scripts/crochets-tests.mjs --test "src/spaces/copilot/rendu/$f.test.ts" }
node node_modules/typescript/bin/tsc -p supabase/functions/copilot-chat/__outils__/tsc/tsconfig.index.json
npx eslint supabase/functions/_shared/mission-file/livrablesM07.ts supabase/functions/_shared/mission-file/m07Filtrage.test.ts supabase/functions/_shared/mission-file/__outils__/instantaneM07Filtrage.ts supabase/functions/_shared/moteur/fileMoteur.ts supabase/functions/copilot-chat/agent/mission-fond.ts
cd C:\Users\maigr\Dev\mimmoza-front-v2
cmd /c rmdir C:\Users\maigr\Dev\_wt-m07-filtrage\node_modules
git worktree remove --force C:\Users\maigr\Dev\_wt-m07-filtrage
```

Ce qui est attendu :
- tout est vert, sauf `mission-film` à **4/6** (2 échecs déjà présents, § 3) ;
- tsc : 0 erreur ;
- ESLint : 0 problème.

La jonction `node_modules` est retirée par `rmdir` **avant** `git worktree remove`, pour ne jamais toucher au `node_modules` du dépôt.

Pour allumer, plus tard et après D-MF-1, en production (autre conversation) : `supabase secrets set COPILOT_M07_LIVRABLES_ACHETES=actif`.

## 7. Récapitulatif pour Codex

```
Projet : Mimmoza (site mimmoza-front-v2, Supabase Edge Functions en Deno/TypeScript, front Vite/React).
Branche : m07-filtrage-1 (depuis film-l5-1, b43edaec). Commits : c5c5100d (instantané éteint), f185aa1a (code + 9 tests),
3275c41e (recalculer + 1 test), puis le journal docs/mon-petit-promoteur/M07-FILTRAGE-1-journal.md. Rien de poussé.

But : option A de la grille OFFRE-GRILLE-1 (M07 seul 49 € = maquette ; pack « Dossier projet » M07+M08+M09+M12b). Le
travail moteur `dossier-projet` de M07 produit maquette + plans + IFC + DPGF ; le client ne doit voir plans (M08), IFC
(M09) et DPGF détaillée (M12b) que s'il a acheté le module.

Interrupteur : COPILOT_M07_LIVRABLES_ACHETES=actif (éteint par défaut ; seule « actif » allume). Éteint : exécutant M07
rendu tel quel → sortie identique à l'octet près à
supabase/functions/_shared/mission-file/__fixtures__/m07-filtrage-1/eteint-avant.json (écrit sur la base avant tout
changement par __outils__/instantaneM07Filtrage.ts).

Code :
- NOUVEAU supabase/functions/_shared/mission-file/livrablesM07.ts : livrablesM07Filtres(ex, lire, achete) enveloppe
  finaliser (et recalculer s'il existe) de l'exécutant long M07 ; filtrerResultatM07 retire des blocs / données :
  segments de texte « plans / planches / DXF » (sans M08), « IFC / maquette BIM » (sans M09), « Lot NN / lots NN /
  corps d'état / Σ des N lots / N lots » (sans M12b) ; fusionne les postes « Lot NN — … » de la synthèse en 1 poste
  total ; ajoute « Détail par lot disponible avec le module DPGF (M12b). » ; retire apercu_plan / apercu_bim / cartes et
  documents correspondants ; ajoute 1 bloc texte de proposition d'achat par livrable retiré (prix LUS via
  grilleActive() / prixModuleHT / jetonsDepuisEur ; pack cité seulement s'il ne contient que M07/M08/M09/M12b et existe
  dans la grille) et donnees.livrables_m07. Achat = ligne au devis (acheteDansDevis(point), route planifiée) ou au port
  (acheteSurPort(port), chat ; ni « retire » ni « annule »).
- supabase/functions/copilot-chat/agent/mission-fond.ts : les 2 constructions de executeurDossierProjet enveloppées.
- supabase/functions/_shared/moteur/fileMoteur.ts : intituleTravail / blocSuiviMoteur(travaux, { livrablesAchetes })
  → intitulé neutre INTITULE_DOSSIER_PROJET_FILTRE ; index.ts l'appelle avec l'interrupteur.
- dossierMoteur.ts, _shared/billing/**, filmMission.ts, mission-film.ts NON modifiés ; aucun prix changé.

Tests : m07Filtrage.test.ts 10/10 (éteint octet près ; M07 seul ; M07+M08 ; pack complet = éteint ; second bilan sans
DPGF : même bilan, 18 postes → 1 total ; pack lu ; texte ; contexte ; recalculer). Existants verts (missionM07 6,
filmMissionEteint 2, tranche 6, mission-fond 6, goldens 17/11/11, front configM07Front1 6, parcoursAffichage1 7,
filmL51Front 7, taille 3 606 216 octets < 4 000 000), sauf mission-film 4/6 = 2 échecs déjà présents sur la base.
tsc 0 erreur ; ESLint 0 problème nouveau. Fusion d'essai sans conflit avec second-bilan-recalc-1, film-pont-atelier-1,
offre-grille-1.

À faire avant d'allumer : D-MF-1 libellé M07 de grille-m07.ts (« Conception 3D, plans, IFC et DPGF par le moteur ») →
« Maquette 3D et volumétrie » (agent facturation). Limites : résultat brut moteur_jobs.resultat (RLS) et fichiers du
moteur non filtrés (D-MF-3 : ne plus demander plans/IFC au moteur ?) ; filtre par motifs de texte ; M08/M09/M12b sans
exécutant (remboursés après coup s'ils étaient commandables) ; proposition sans bouton (pas d'action au contrat).
```
