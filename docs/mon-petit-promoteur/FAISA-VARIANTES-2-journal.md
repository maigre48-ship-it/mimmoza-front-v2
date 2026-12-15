# FAISA-VARIANTES-2 — sources conservées pour la conversation, valeurs déclarées rattachées à un champ, D-A

**Date :** 11/12/2026. **Branche :** `faisa-variantes-2`, créée sur `parcours-integration-6` (710fe03b).
**Commits :**
- 428b8bd3 : code et tests ;
- ce journal.

Aucun golden n'a changé : il n'y a donc pas de commit « GOLDEN À VALIDER PAR ALBÉ ».

> **FAISA-VARIANTES-3 (15/12/2026, INTEG-35).** Cet apport a été refait sur la production MEP 34 (d0dd463d) dans la branche
> `faisa-variantes-3` : TOUT le comportement nouveau décrit ci-dessous (sources des tours précédents, programme M06 repris,
> valeur déclarée rattachée à un champ, refus expliqué) est derrière un second interrupteur serveur,
> **`COPILOT_FAISA_VARIANTES_2=actif`** (éteint par défaut), en plus de `COPILOT_VARIANTES_PROGRAMME=actif`. Éteint, la
> règle d'avant s'applique (une valeur écrite dans les messages avec son unité est « déclarée ») et aucune lecture de
> `copilot_tool_calls` n'a lieu : les tests existants de main (NE1, ER1 « défaut 3 », MEP 27 « mixité + garde (Ascain) »)
> restent verts sans modification. Les tests de ce lot allument l'interrupteur (champ `faisa_variantes_2` posé par le serveur).
**Demande annexe (AUDIT-MODULES-2, coordinateur) :** branche séparée `grille-bim-v3` (commit 14569765), créée sur `main` (b82db0de). Voir le § 8.

Rien n'a été poussé ni déployé. Aucune migration n'a été appliquée. Aucun appel à l'API Anthropic, au chat de production, à la base ni aux outils MCP Supabase.
Aucun fichier interdit n'a été touché (`_shared/mission-file/**`, composants de rendu de mission, `_shared/billing/**`, `_shared/urbanisme/**`). `mission-carte-saisie.ts` est seulement **importé**.

## 1. Ce qui change

| Limite de FAISA-VARIANTES-1 | Avant | Après |
|---|---|---|
| 1. Sources du seul tour | Au tour 2, sans nouvel appel de `synthese_urbanisme`, refus « Surface du terrain non lue ». | Les sorties **écrites par le serveur** aux tours précédents (`copilot_tool_calls`) servent de sources si elles ont **moins de 24 h** et portent sur la **même parcelle**. Chacune est citée avec sa date. |
| 3. Valeur déclarée sans champ | Tout nombre écrit avec son unité, n'importe où, pouvait servir à n'importe quel champ de même unité (« 40 % de LLS » → emprise). | La valeur doit être **rattachée à un champ** : par la question structurée de M06 (ou de M13 pour le prix) en attente, ou par le libellé écrit au contact de la valeur. Sinon, elle est **refusée, avec une explication**. |
| D-A | Défaut `chat` dans le code, décision « non tranchée ». | Décision **tranchée** (validée par Albé le 11/12) : `OFFRE_VARIANTES_PAR_DEFAUT = 'chat'`. Le comportement est inchangé. |
| 2. Preuve textuelle (600 caractères) | — | Inchangée : hors lot. |
| 4. Tolérance de 0,1 % | — | Inchangée (stricte), comme Albé l'a décidé. Un test le vérifie. |

## 2. Changements (AVANT / APRÈS)

### 2.1 Nouveau module `supabase/functions/copilot-chat/agent/variantes-conversation.ts`

**AVANT :** absent.

**APRÈS :** quatre fonctions.

- `lireSourcesConversation(db, conversationId, userId, maintenant)` lit en base, en **lecture seule**. Elle lit `copilot_tool_calls` (le mécanisme existant de rappel des données de la conversation), avec ces filtres :
  - `conversation_id` **et** `user_id` ;
  - les outils de lecture de FV1 et `mission_carte` ;
  - les appels réussis ;
  - les 40 plus récents.

  En cas d'échec, ou sans conversation, elle ne renvoie rien. Le comportement est alors celui de FV1.
- `trierSourcesConversation(...)` est **pure**. Elle garde une sortie seulement si :
  - elle est « ok » ;
  - elle a ≤ 24 h ;
  - elle porte sur la parcelle courante.

  La **parcelle courante** se détermine dans cet ordre :
  1. une lecture du tour ;
  2. sinon, l'identifiant écrit dans le dernier message (14 caractères, ou « parcelle AP 350 ») ;
  3. sinon, la dernière parcelle lue.

  Un message qui donne une **adresse** sans lecture au tour ne reprend rien (« parcelle non confirmée »).
  Une étude de marché est rattachée à la parcelle étudiée au moment de l'appel. Les sorties de calcul (`calculer_capacite`, `comparer_trois_programmes`…) ne sont **jamais** relues.
  La fonction tire aussi de `mission_carte` deux éléments :
  - le **programme M06** (`projet_mission`), avec la parcelle, la contenance et la SDP ;
  - la **question structurée en attente** (`saisie.module` / `saisie.champ`), prise sur la dernière mission de moins de 24 h. Une mission reprise efface la question.
- `valeursParLibelle(texte)` est **pure**. Elle rattache chaque nombre écrit avec son unité au champ dont le libellé est le plus proche :
  - d'abord juste après la valeur (« 40 % d’emprise », « 2 places par logement », « 5 500 €/m² en vente ») ;
  - sinon juste avant, dans la même proposition et sans autre nombre entre les deux (« emprise au sol : 40 % », « le terrain est proposé à 400 000 € »).

  « R+2 » et « 3 niveaux » se rattachent aux niveaux. Sans libellé, le nombre n'est rattaché à rien.
- `valeursRattachees(textes, question)` réunit trois origines :
  - la réponse du dernier message à une question **en attente** : M06 hauteur et emprise (`lireReglesDeclarees`), M06 hauteur seule (`lireHauteurSaisie`) ou prix HT M13 (`lirePrixSaisi`) ;
  - la carte « répondre » (`reponseDeLaCarte`) ;
  - les libellés.

### 2.2 `agent/variantes-sources.ts`

**AVANT :**
```ts
export interface SortieDuTour { readonly name: string; readonly output: unknown }
export interface SourcesDuTour { readonly sorties: readonly SortieDuTour[]; readonly textes_utilisateur: readonly string[]; readonly offre?: OffreVariantes }
```
**APRÈS :**
```ts
export interface SortieDuTour { readonly name: string; readonly output: unknown; readonly date?: string; readonly parcelle?: string | null }
export interface SourcesDuTour {
  readonly sorties: readonly SortieDuTour[]; readonly textes_utilisateur: readonly string[]; readonly offre?: OffreVariantes;
  readonly conversation?: SourcesConversation;
}
```

**AVANT** (début de `resoudreEntrees`) :
```ts
  const lectures = s.sorties.filter((x) => OUTILS_DE_LECTURE.has(x.name) && obj(x.output).status !== 'error');
  const parSortie = lectures.map((x) => ({ name: x.name, nombres: nombresDeSortie(x.output), … }));
```
**APRÈS :**
```ts
  const conv = s.conversation ? trierSourcesConversation(s.conversation, s.sorties, s.textes_utilisateur) : null;
  const sorties: readonly SortieDuTour[] = conv ? [...conv.retenues, ...s.sorties] : s.sorties;
  const lectures = sorties.filter((x) => OUTILS_DE_LECTURE.has(x.name) && obj(x.output).status !== 'error');
  const parSortie = lectures.map((x) => ({ name: x.name + mentionTour(x), nombres: nombresDeSortie(x.output), … }));
```
Les sorties du tour passent **après** les sorties reprises : une synthèse du tour l'emporte sur une synthèse reprise.
Les références des valeurs lues portent la date et la parcelle, par exemple « Article UC 10, p. 28 — synthèse d’urbanisme du 11/12/2026 à 15 h 48 (tour précédent, parcelle 64065000AP0350) ».

**AVANT** (valeur déclarée) :
```ts
  const declaree = (v: number, champ: string) => dansListe(v, nombresUtilisateur(GENRES[champ] ?? 'pct'));
```
**APRÈS :**
```ts
  const rattachees: ValeurRattachee[] = valeursRattachees(s.textes_utilisateur, conv?.question_en_attente ?? null);
  const rattachee = (v: number, champ: string) => rattachees.find((r) => r.champ === champ && memeValeur(r.valeur, v));
  // ecarter(...) : si la valeur était écrite avec son unité mais SANS champ, la raison reçoit EXPLICATION_SANS_CHAMP.
  const declaree = (v: number, champ: string) => rattachee(v, champ) !== undefined;
```
`EXPLICATION_SANS_CHAMP` : « valeur écrite par l’utilisateur, mais rattachée à aucun champ explicite : elle n’est pas devinée. Écrivez-la avec le nom du champ (…) ou répondez à la question de la mission (M06) ».
La référence d'une valeur déclarée devient « message de l’utilisateur — <libellé ou question structurée qui la rattache> ». La mention « déclarée par l’utilisateur, non vérifiée » ne change pas.

**APRÈS** (ajouts sans AVANT) :
- **Programme M06** (même parcelle, < 24 h) :
  - sa contenance (lue par M01) sert de surface si rien d'autre ne la donne ;
  - sans enveloppe de synthèse, sa SDP **plafonne** la capacité. Ce plafond ne s'applique que si la hauteur et l'emprise sont résolues : il ne crée jamais de plafond seul et ne relève jamais la capacité.
- `Resolution.sources_conversation` et `provenance.sources_conversation` (présents seulement si le serveur a fourni la conversation) : parcelle courante, sources reprises, sources non reprises avec leur raison, programme M06, question en attente.
- `provenance_markdown` gagne une section « **Sources des tours précédents (moins de 24 h, même parcelle…)** ».
- Un refus (« Surface du terrain non lue ») dit aussi pourquoi les données des tours précédents n'ont pas été reprises : « données périmées (plus de 24 h) » ou « autre parcelle (…) ».
- `sourcesDeLEntree` lit `conversation` (lecture sans confiance).

**D-A, AVANT :**
```ts
/** Offre des variantes (décision D-A, non tranchée) : variable COPILOT_VARIANTES_PROGRAMME_OFFRE. */
…  return lire(INTERRUPTEUR_OFFRE_VARIANTES) === 'mission' ? 'mission' : 'chat';
```
**APRÈS :**
```ts
/** … Décision D-A TRANCHÉE par Albé le 11/12/2026 (FAISA-VARIANTES-2) : variantes GRATUITES dans le chat — défaut « chat » … */
export const OFFRE_VARIANTES_PAR_DEFAUT: OffreVariantes = 'chat';
…  return lire(INTERRUPTEUR_OFFRE_VARIANTES) === 'mission' ? 'mission' : OFFRE_VARIANTES_PAR_DEFAUT;
```

### 2.3 `supabase/functions/copilot-chat/index.ts` (2 ajouts, tout derrière `COPILOT_VARIANTES_PROGRAMME`)

**AVANT :**
```ts
} from './agent/variantes-sources.ts';
import { chercherContourParcelle } from './agent/conception.ts';
```
**APRÈS :**
```ts
} from './agent/variantes-sources.ts';
// FAISA-VARIANTES-2 : sorties VÉRIFIÉES des tours précédents (…), relues seulement quand comparer_trois_programmes est appelé, interrupteur allumé (éteint : aucune lecture).
import { lireSourcesConversation } from './agent/variantes-conversation.ts';
import { chercherContourParcelle } from './agent/conception.ts';
```
**AVANT :**
```ts
            textes_utilisateur: params.messages.filter((m) => m.role === 'user').map((m) => extractText(m.content)),
          } }
```
**APRÈS :**
```ts
            textes_utilisateur: params.messages.filter((m) => m.role === 'user').map((m) => extractText(m.content)),
            // FAISA-VARIANTES-2 : sorties écrites par le serveur aux tours précédents, avec leur date (jamais le texte du modèle).
            conversation: await lireSourcesConversation(getAdmin(), conversationIdTour, auth?.userId ?? null, new Date()),
          } }
```
La lecture n'a lieu que dans la branche « `comparer_trois_programmes` **et** interrupteur allumé ». Interrupteur éteint, il n'y a ni lecture ni changement. Les sources posées par le serveur écrasent toujours un champ homonyme venu du modèle. Elles ne sont ni journalisées ni renvoyées au modèle (comme FV1).

## 3. Tests (VM, Node 22, aucun appel au modèle, au réseau ni à la base)

| Commande / fichier | Résultat |
|---|---|
| `agent/faisa-variantes-2.test.ts` (nouveau, 9 tests) | **9/9** |
| `agent/faisa-variantes-1.test.ts` (FV1, non modifié) | **10/10** |
| `faisabilite-variantes-1`, `faisabilite-variantes-allume`, `taille-deploiement`, `allegement-deploiement`, `registre-golden` | **48/48** |
| Goldens : `mission-carte-golden`, `urbanisme-golden`, `branchements-chat-1-eteint` / `-allume`, `integration14-marchand` | **34/34** |
| Missions (11 fichiers, mêmes qu'en FV1) | **116 verts, 0 rouge, 4 sautés** (comme FV1) |
| 47 fichiers qui lisent `index.ts` | tous verts sauf **3 rouges, identiques sur la base 710fe03b** (vérifié en remettant l'`index.ts` de la base) : `lecture-reponses` n° 7, `securite-p0-bilan` n° 7, `integration3-facturation` n° 3 |
| Banc fiabilité, interrupteur éteint (69 cas) | 65 verts, 1 rouge (FIA-A06, attendu), 3 n/t ; **0 régression** |
| Banc fiabilité, `COPILOT_VARIANTES_PROGRAMME=actif` | **66 verts, 0 rouge**, 3 n/t ; 0 régression (FIA-A06 vert) |
| `taille-deploiement` : copie déployée | **3 736 458 octets** (base 3 719 475, soit +16 983 ; plafond 4 000 000) |
| tsc `--strict --noUnusedLocals --noUnusedParameters` ciblé (`variantes-conversation.ts`, `variantes-sources.ts`, `variantes-programme.ts`, le test, `deno-globals.d.ts`) | **0 erreur** |
| tsc strict avec `index.ts` | 12 erreurs, **les mêmes qu'en FV1**, aucune sur les lignes du lot |
| ESLint (deux modules et le test) | aucun message |

Les 9 tests de `faisa-variantes-2.test.ts` :
1. **Ascain AP0350 sur deux tours.** Au tour 2, sans synthèse au tour : FV1 refuse ; FV2 donne 714 / 952 / 1 190 m², comme au tour 1. La hauteur vaut 7 m (Article UC 10, p. 28), citée « synthèse d’urbanisme du 11/12/2026 à 15 h 48 (tour précédent, parcelle 64065000AP0350) ». Le prix « 5 500 €/m² » (« si je vends à ») est déclaré et rattaché. Les 12 m inventés sont toujours écartés.
2. **Jamais une valeur réécrite par le modèle.** Des lignes `calculer_capacite` et `comparer_trois_programmes` contenant 12 m et 2 000 m² ne sont pas relues : refus. Les outils relus sont ceux de FV1, plus `mission_carte`.
3. **Changement de parcelle :**
   - lecture de Castelnau au tour : Ascain n'est pas reprise (« autre parcelle (64065000AP0350, parcelle courante 34057000CM0412) ») ;
   - identifiant écrit sans lecture : refus motivé ;
   - « parcelle AP 350 » : reprise ; « parcelle AB 12 » : non reprise ;
   - adresse sans lecture : rien n'est repris.
4. **Données périmées :**
   - à 25 h, refus « … données périmées (plus de 24 h) » ;
   - 23 h 59 : reprise ; 24 h 01 : non reprise ;
   - date future : non reprise ; sortie en erreur : non reprise.
5. **Valeur déclarée sans champ :**
   - « Hauteur 9 m, et 40 % de LLS » : l'emprise de 40 % passée par le modèle est **écartée avec l'explication**, et les variantes sont non chiffrables ;
   - « Mettons 9 m et 40 % » : deux refus expliqués ;
   - avec « emprise au sol 40 % » : retenue.
   - 10 cas de lecture des libellés sont aussi vérifiés : emprise et pleine terre, LLS, prix et foncier, coût, stationnement, surface du terrain contre surface de plancher, R+2, « 3 programmes ».
6. **Question structurée de M06 en attente :**
   - « R+2, 40 % » donne niveaux 3 et emprise 40 %, rattachés « réponse à la question structurée de M06 » ;
   - sans question en attente, les 40 % sont refusés ;
   - une mission reprise efface la question ;
   - la carte « répondre » donne la hauteur et l'emprise.
7. **Programme M06 repris :** contenance de 601 m², plafond de 600 m² au lieu de 903 m². Sans hauteur ni emprise, aucun plafond.
8. **Lecture en base (port fictif) :** les filtres sont vérifiés (conversation, propriétaire, outils, succès, ordre, 40 lignes). Une erreur ou une exception donne une liste vide. Sans conversation, aucune requête.
9. **Interrupteur éteint :**
   - aucun outil ;
   - un seul appel de `lireSourcesConversation`, dans la branche allumée ;
   - D-A : `chat` par défaut ;
   - 5 512 ≠ 5 500 (tolérance stricte) ;
   - sans conversation, la sortie de FV1 n'a aucun champ nouveau.

## 4. Limites

- **Parcelle courante.** Elle est déduite d'une lecture au tour, d'un identifiant écrit ou de la dernière parcelle lue. Un changement de **commune ou de projet sans identifiant ni adresse** (« et à Biarritz ? ») n'est pas détecté si le modèle n'appelle aucun outil. La consigne du prompt (`REGLE_AUTRE_LIEU`) reste le seul filet. Une adresse sans lecture au tour bloque prudemment la reprise, même si c'est la même adresse.
- **Texte du règlement.** `get_parcel_plu` n'est conservé en base que **sans** le texte du règlement (`sortiePublique`). La preuve textuelle des 600 caractères ne vaut donc qu'au tour où le règlement est lu. Les règles des tours précédents passent par la **synthèse** (et ses `chiffres`), qui est conservée entière.
- **Programme M06.** Il n'est repris que s'il figure dans la sortie de `mission_carte` (`projet_mission`). Avec la grille active, ce n'est le cas que si M17 ou M18 a été livré. Sinon, il reste en mission et n'est pas relu ; le plafond identique de la synthèse suffit.
  - `projet_mission` ne dit pas si M06 reposait sur des règles **déclarées**. D'où la règle : il ne fait que **plafonner**, et seulement si la hauteur et l'emprise sont résolues.
- **Rattachement par libellé.** Il est volontairement étroit : même proposition, libellé au contact, sans autre nombre entre les deux. Des tournures libres (« pour la hauteur je dirais plutôt 9 m ») seront refusées avec l'explication : prudent, mais plus exigeant pour l'utilisateur.
  - Ambiguïté résiduelle : « social » rattache un pourcentage à la mixité, et « vente » un prix au m² au prix du neuf.
- **Question structurée.** Seul le **dernier** message répond à une question en attente (la carte « répondre » vaut pour tout message). Une réponse donnée deux messages plus tard passe par les libellés.
- **Coût de la lecture.** Elle n'a lieu qu'à l'appel de l'outil, interrupteur allumé : une requête de 40 lignes au plus. Les sorties de synthèse peuvent peser plusieurs centaines de ko.

## 5. Décisions

- **D-A (tranchée le 11/12) :** variantes **gratuites dans le chat**. `COPILOT_VARIANTES_PROGRAMME_OFFRE` n'a pas besoin d'être posé (défaut `chat`) ; `=mission` reste possible sans code.
- **D-F2-1 — rattachement des valeurs sans question structurée.** La consigne était : « question structurée de M06 quand elle existe ; sinon, refuse et explique ». Les tests FV1 (non modifiables) exigent pourtant que « Je vise 5 500 €/m² en vente, le terrain est proposé à 400 000 € » et « 9 m de hauteur et 50 % d’emprise » soient retenus.
  - J'ai donc admis aussi le **libellé écrit au contact de la valeur** comme champ explicite. Tout le reste est refusé et expliqué.
  - Si Albé veut plus strict (seulement la question structurée), il faut accepter de modifier deux assertions de FV1 (n° 3 et n° 5). **À trancher.**
- **D-F2-2 — allumer `COPILOT_VARIANTES_PROGRAMME`** (inchangé depuis D-F1) : après un essai sur compte de test.
  1. « propose trois programmes » sur Ascain AP0350 ;
  2. au message suivant, « et à 5 500 €/m² ? » : les règles doivent rester chiffrées, avec la date de la synthèse ;
  3. une parcelle d'une autre commune.
- `etat-reference.json` n'est pas modifié (aucun golden).

## 6. Rejouer (PowerShell, depuis un worktree séparé)

```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git worktree add C:\Users\maigr\Dev\_wt-faisa-2 faisa-variantes-2
cd C:\Users\maigr\Dev\_wt-faisa-2
New-Item -ItemType Junction -Path node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
$S = "./supabase/functions/copilot-chat/__outils__/deno-node.mjs"
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/copilot-chat/agent/faisa-variantes-2.test.ts supabase/functions/copilot-chat/agent/faisa-variantes-1.test.ts supabase/functions/copilot-chat/agent/faisabilite-variantes-1.test.ts supabase/functions/copilot-chat/faisabilite-variantes-allume.test.ts supabase/functions/copilot-chat/taille-deploiement.test.ts supabase/functions/copilot-chat/mission-carte-golden.test.ts supabase/functions/copilot-chat/urbanisme-golden.test.ts supabase/functions/copilot-chat/agent/mission-m06-1.test.ts
node --experimental-transform-types --no-warnings --import $S --import ./evals/copilot/fiabilite/__outils__/capture-serve.mjs --import ./scripts/crochets-tests.mjs evals/copilot/fiabilite/banc-fiabilite.ts
$env:COPILOT_VARIANTES_PROGRAMME = "actif"
node --experimental-transform-types --no-warnings --import $S --import ./evals/copilot/fiabilite/__outils__/capture-serve.mjs --import ./scripts/crochets-tests.mjs evals/copilot/fiabilite/banc-fiabilite.ts
Remove-Item Env:COPILOT_VARIANTES_PROGRAMME
cd C:\Users\maigr\Dev\mimmoza-front-v2
git worktree remove C:\Users\maigr\Dev\_wt-faisa-2
```

## 7. Récapitulatif pour Codex

```
FAISA-VARIANTES-2 — branche faisa-variantes-2 (base parcours-integration-6, 710fe03b) ; code 428b8bd3 ; rien poussé.
Contexte : l'outil comparer_trois_programmes (interrupteur COPILOT_VARIANTES_PROGRAMME=actif, éteint par défaut) calcule
trois variantes de programme à partir d'entrées dont la provenance est vérifiée (agent/variantes-sources.ts, FV1).
Ce lot :
1) agent/variantes-conversation.ts (nouveau) :
   - lireSourcesConversation(db, conversationId, userId, maintenant) : lit copilot_tool_calls (conversation + user,
     outils synthese_urbanisme, get_parcel_plu, get_parcel_summary, get_parcelle_depuis_adresse, get_etude_marche,
     get_dvf_comparables, get_couts_construction, mission_carte ; status success ; 40 plus récents) ; jamais bloquant.
   - trierSourcesConversation (pur) : garde les sorties « ok » de moins de 24 h de la parcelle courante (lecture du tour >
     identifiant écrit > dernière parcelle lue ; adresse sans lecture → rien) ; extrait le programme M06
     (data.projet_mission) et la question structurée en attente (data.en_attente + data.saisie).
   - valeursParLibelle / valeursRattachees (purs) : une valeur déclarée doit être rattachée à un champ (réponse à la
     question M06/M13 en attente via lireReglesDeclarees / lireHauteurSaisie / lirePrixSaisi, carte repondre_mission,
     ou libellé au contact de la valeur dans la même proposition).
2) agent/variantes-sources.ts : SourcesDuTour.conversation ; sorties reprises AVANT celles du tour ; références datées
   (« … — synthèse d’urbanisme du JJ/MM/AAAA à HH h MM (tour précédent, parcelle X) ») ; valeur écrite sans champ →
   écartée avec EXPLICATION_SANS_CHAMP ; programme M06 : contenance + plafond (seulement si hauteur ET emprise résolues) ;
   provenance.sources_conversation et section markdown ; OFFRE_VARIANTES_PAR_DEFAUT = 'chat' (D-A tranchée le 11/12).
3) index.ts : dans l'objet CHAMP_SOURCES_TOUR (branche OUTIL_VARIANTES_PROGRAMME && variantesSourcees seulement) :
   conversation: await lireSourcesConversation(getAdmin(), conversationIdTour, auth?.userId ?? null, new Date()).
   Interrupteur éteint : aucune lecture, comportement identique.
Tests : agent/faisa-variantes-2.test.ts 9/9 ; FV1 10/10 (non modifié) ; goldens 34/34 ; taille 3 736 458 octets ;
banc éteint 65/1 rouge attendu (FIA-A06) 0 régression ; allumé 66/0 ; tsc strict ciblé 0 erreur.
Limites : changement de commune sans identifiant non détecté sans appel d'outil ; texte du règlement non conservé
(preuve à 600 caractères au seul tour de lecture) ; programme M06 relu seulement via projet_mission (M17/M18 livrés).
À trancher (Albé) : D-F2-1 (libellé au contact accepté comme champ explicite, sinon modifier 2 assertions FV1).
Annexe : branche grille-bim-v3 (base main b82db0de, commit 14569765) : src/lib/maquette3d-bim/grilleReferenceStudio.ts
régénérée depuis mimmozia-studio main e35724c1 (grille-mimmoza-2026-09-v3) ; mêmes 154 ouvrages et mêmes prix que la
v2 (seules version, date et mention changent) ; total démo inchangé 238 011,68 € HT.
```

## 8. Annexe — grille BIM 2026-09-v3 (demande AUDIT-MODULES-2)

**Source exacte.** `mimmozia-studio`, branche **`main`**, commit **e35724c1**, fichiers `src/core/bim/prix/bibliotheque.ts` et `prix/sources.ts`.
- La v3 y est arrivée avec 84e32e70 (BILAN-INDICES-2, décision d'Albé du 08/12), qui est un ancêtre de `main`.
- `c2-chaine-18` est encore en **v2** (`grille-mimmoza-2026-08-v2`) : la v3 **n'est pas** propre à une branche c2.

**Méthode.**
1. `git archive main src/core/bim` du Studio vers une copie temporaire.
2. `_mimmoza-agents\maquette-bim-1\gen-grille.mjs` (avec `scripts/crochets-tests.mjs`), qui sort le JSON.
3. Le JSON est mis en forme au format exact du fichier.

Le générateur a été **vérifié à l'octet** : lancé sur le commit Studio 345026ef, il redonne la copie v2 de `main` à l'identique.

**Branche.** `grille-bim-v3`, créée sur `main` du site (b82db0de), commit 14569765. Elle est séparée de `faisa-variantes-2` : `src/lib/maquette3d-bim/` n'existe pas dans `parcours-integration-6`, et l'ajouter seul créerait un conflit à la fusion.

**AVANT :**
```ts
export const GRILLE_STUDIO_VERSION = "grille-mimmoza-2026-08-v2";
export const GRILLE_STUDIO_DATE_VALEUR = "2026-08";
// … mention et 4 sources « valeur 2026-08 » ; en-tête « commit Studio 345026ef »
```
**APRÈS :**
```ts
export const GRILLE_STUDIO_VERSION = "grille-mimmoza-2026-09-v3";
export const GRILLE_STUDIO_DATE_VALEUR = "2026-09";
// … mention et 4 sources « valeur 2026-09 » ; en-tête « commit Studio e35724c1 »
```

**Constat.** La v3 a **les mêmes 154 ouvrages, les mêmes lots, les mêmes unités, les mêmes prix et les mêmes fourchettes** que la v2. BILAN-INDICES-2 : « prix unitaires inchangés », 139,1 / 139,4 = −0,2 %.
Seules changent 8 lignes : la version, la date de valeur et la mention des sources.

**Total de la démo** (`public/visite-demo/maquette-3d.json`, `quantifierMaquette` puis `chiffrerMaquette`, barème) :

| Calcul | Grille | Total HT |
|---|---|---|
| MAQUETTE-BIM-1 (commit 2ec69da4) | v2 | 205 888,68 € (le « 205 889 € ») |
| `main` actuel (b82db0de) | v2 | **238 011,68 €** |
| `main` + `grille-bim-v3` | v3 | **238 011,68 €** (+0 €) |

L'écart de 205 889 € à 238 012 € vient des commits de la maquette de démo postérieurs à 2ec69da4 (3c9e9692, 9b34745b, b82db0de : pose sur parcelle, jardin, toit-terrasse, vue BIM avec meubles). **Il ne vient pas de la grille.**

**Écart restant.** Si la vue BIM et le Studio donnent encore deux coûts pour le même bâtiment, la cause n'est **pas** la grille : leurs prix unitaires sont identiques. Il faut chercher dans les **quantités** ou dans le **coefficient régional** et l'actualisation BT01, que le Studio applique et que la vue BIM du site n'applique pas (barème « hors coefficient régional »). À instruire par AUDIT-MODULES-2.

**Tests.** `src/lib/maquette3d-bim/correspondance.test.ts` et `recoloration.test.ts` importent `vitest`, qui n'est pas installé. Je les ai lancés avec un adaptateur local non commité : 12 verts, 2 rouges, **identiques avec la v2 et la v3**. Le rouge est déjà présent sur `main` : le poste `18.terrasse-rdc.RDC` attendu par le test n'existe plus dans la démo actuelle. Ce n'est pas lié à la grille.

```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git diff main grille-bim-v3 --stat
git diff main grille-bim-v3 -- src/lib/maquette3d-bim/grilleReferenceStudio.ts
```
