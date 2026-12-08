# FILM-TITRE-1 — titres, durées et formats des cartes de film = scénario réellement montré ; avis sur le test « À VALIDER PAR ALBÉ » — journal (08/12/2026, nuit)

Branche **site** `film-titre-1`, partie de **`mpp-integration-16` = `a56cb6fc`**. Studio : non touché.
Travail dans un clone `--shared` de la VM (`/tmp/ft1-site`, sparse-checkout sans `public/`), supprimé à la fin ; branche
renvoyée par `git fetch`. Aucun push, aucun déploiement, aucune migration, aucun paquet installé, aucun golden régénéré
(`MAJ_GOLDEN` non défini). Copies de travail Windows non touchées. Facturation : rien touché. Fichiers du marchand
(`marchandSnapshot.store.ts`, `dealUnlock.ts`, `useCopilotContext.ts`) : non touchés. **Aucun test existant modifié.**

Fichiers : `supabase/functions/copilot-chat/agent/studio-films.ts` (modifié), `supabase/functions/copilot-chat/agent/film-titre-1.test.ts`
(nouveau, 9 tests), ce journal.

## 0. En bref
| Point | Constat | Fait |
|---|---|---|
| Titre « Format réseaux 9:16 de 20 s », **allumé** | la préparation FILM-1 porte le film à 30 s (règle 30 s–2 min), le titre garde « 20 s » | titre accordé **après** la préparation : « Format réseaux 9:16 de 30 s » ; changement dit dans les notes de préparation |
| Message au modèle (3 propositions), **allumé** | annonçait « 3. Format réseaux 9:16 de 20 s (20 s, 9:16) » : titre ET durée du scénario AVANT préparation, alors que la carte montrait 30 s | message écrit sur les scénarios montrés : « 3. Format réseaux 9:16 de 30 s (30 s, 9:16) » |
| Différences surlignées, **allumé** (modification par phrase, carte modifiée, réécriture) | calculées entre la version précédente et le scénario modifié AVANT préparation → surlignage faux (ex. durée réellement 30 s non surlignée, plans retirés par l'alternance non signalés) | recalculées sur les scénarios montrés |
| Intention du 1ᵉʳ scénario, **allumé** | « …s’approche de l’entrée et entre dans le séjour… » alors que l'alternance retire le plan « entrée » (Ascain : 6 → 5 plans) | seules les phrases générées sur un plan retiré sont retouchées → « …entre dans le séjour… » |
| Titre, **éteint** | propositions d'origine : titres JUSTES (4 plans × 5 s = 20 s, 9:16). **Mais** faux après « raccourcis à 30 s » (« …de 20 s » à 30 s), « en paysage » (« 9:16 » en 16:9), ou une carte modifiée à la main (durées changées) | corrigé aussi éteint : **aucun golden ni test existant ne change** (vérifié, § 3). Propositions d'origine éteint : identiques à l'octet (test) |
| Nombre de plans, format | `resumes` (carte) et `empreintes` étaient déjà calculés sur les scénarios montrés : justes ; aucun texte n'annonce un nombre de plans en dur (le « 4 plans de 5 s » n'est que dans un commentaire de `filmsChat.ts`) | rien à changer (vérifié par test) |
| Test 1 de `branchements-chat-1-allume.test.ts` « À VALIDER PAR ALBÉ » | — | **Recommandation : GARDER la modification** (§ 4) ; mention non changée ; test complémentaire NOUVEAU ajouté |

## 1. Mesure (maison hexagonale d'Ascain, fixture `vis34-ascain-ai0002.json`)
| Scénario | Avant préparation | Après préparation FILM-1 (allumé) |
|---|---|---|
| 1. Arrivée par la rue au coucher du soleil | 45 s, 16:9, 6 plans (rue, façade, jardin, entrée, séjour, aérien) | 45 s, 16:9, **5 plans** (rue, façade, séjour, jardin, aérien) — « entrée » retirée (plus de deux extérieurs de suite), ordre alterné |
| 2. Visite intérieure lumineuse | 55 s, 16:9, 7 plans | 55 s, 16:9, **5 plans** (chambre et salle de bain retirées faute d'extérieurs pour alterner) |
| 3. Format réseaux 9:16 de 20 s | 20 s, 9:16, 4 plans de 5 s | **30 s**, 9:16, 4 plans de 7,5 s — titre resté « 20 s » ⟶ **corrigé en « 30 s »** |

Les `resumes` et `empreintes` de la carte suivaient déjà la préparation ; le titre, le message au modèle, les différences
et l'intention du scénario 1 ne la suivaient pas.

## 2. AVANT / APRÈS — `supabase/functions/copilot-chat/agent/studio-films.ts`

a) Import. AVANT :
```ts
import { empreinteScenario, resumerScenario, validerScenario, type ScenarioFilm } from '../../../../src/lib/studio/scenarioFilm.ts';
```
APRÈS :
```ts
import { empreinteScenario, resumerScenario, TITRE_MAX, validerScenario, type ScenarioFilm } from '../../../../src/lib/studio/scenarioFilm.ts';
```

b) Nouvelles fonctions pures exportées, insérées juste avant `const COUT = …` (AVANT : rien à cet endroit) :
```ts
/* ─── FILM-TITRE-1 : ce que la carte ANNONCE = le scénario réellement montré ─── */
const secondes = (x: number): string => `${String(x).replace('.', ',')} s`;
const RE_DUREE_TITRE = /(?<![\d:.,])(\d+(?:[.,]\d+)?)\s*(secondes?|sec|s|minutes?|min)(?![\p{L}\d])/u;
const RE_FORMAT_TITRE = /(?<![\d:])(16:9|9:16|1:1)(?![\d:])/;
export function titreAccorde(s: ScenarioFilm): ScenarioFilm { … }       // durée / format ÉCRITS dans le titre → ceux du scénario ; titre juste = même objet
export function intentionAccordee(s: ScenarioFilm): ScenarioFilm { … }  // « s’approche de l’entrée » / « entre dans le séjour » retirés si le plan n'existe plus
export function accorderCarte(propositions, o: { intention?: boolean } = {}): { propositions; notes } { … } // notes « titre « A » → « B » (durée ou format réels) »
const annoncePropositions = (nom: string, ps: readonly ScenarioFilm[]): string =>
  `3 scénarios proposés pour « ${nom} » : ${ps.map((p, i) => `${i + 1}. ${p.titre} (${p.duree_s} s, ${p.format})`).join(' ; ')}. `;
```
Règles de `titreAccorde` : seul le PREMIER nombre suivi d'une unité de durée (s, sec, seconde(s), min, minute(s)) et le
format (9:16, 16:9, 1:1) écrits dans le titre sont remplacés ; « 1 min » reste en minutes si la durée est un nombre entier
de minutes, sinon « 90 s » ; « 3 sites » n'est pas une durée ; un titre sans chiffre ne change jamais ; un résultat de
plus de 80 caractères (`TITRE_MAX`) garde le titre d'origine.

c) `finir`. AVANT :
```ts
async function finir(env: EnvFilms, etat: EtatCarteFilm, plus: Parameters<typeof sortie>[1]): Promise<ResultatOutil> {
  if (!env.chaineRendus || plus.projet.source !== 'dessin' || !env.userId || !env.conversationId) return sortie(etat, plus);
  const modele = await modeleFilme(env.depot, env.userId, env.conversationId);
  if (!modele) return sortie(etat, plus);
  const p = preparerScenariosCarte(etat.propositions, modele);
  const r = sortie({ ...etat, propositions: p.propositions }, {
    ...plus,
    message: `${plus.message} PRÉPARATION DU FILM : les scénarios de la carte sont ceux qui seront rendus (alternance intérieur / extérieur, durée de 30 s à 2 min)${p.notes.length ? ` — dis-le en une phrase : ${p.notes.join(' ')}` : '.'}`,
  });
  return { ...r, data: { ...r.data, preparation_film: { prepares: p.prepares, notes: p.notes } } };
}
```
APRÈS :
```ts
type PlusFinir = Omit<Parameters<typeof sortie>[1], 'message'> & {
  message: string | ((propositions: readonly ScenarioFilm[]) => string);
  avant?: readonly (ScenarioFilm | null)[];
};
function sortieMontree(etat: EtatCarteFilm, plus: PlusFinir): ResultatOutil {
  const { avant, message, ...reste } = plus;
  const props = etat.propositions;
  return sortie(etat, {
    ...reste,
    ...(avant ? { differences: props.map((p, i) => differencesScenarios(avant[i] ?? null, p)) } : {}),
    message: typeof message === 'function' ? message(props) : message,
  });
}
async function finir(env: EnvFilms, etat: EtatCarteFilm, plus: PlusFinir): Promise<ResultatOutil> {
  if (!env.chaineRendus || plus.projet.source !== 'dessin' || !env.userId || !env.conversationId) {
    return sortieMontree({ ...etat, propositions: accorderCarte(etat.propositions).propositions }, plus);
  }
  const modele = await modeleFilme(env.depot, env.userId, env.conversationId);
  if (!modele) return sortieMontree({ ...etat, propositions: accorderCarte(etat.propositions).propositions }, plus);
  const p = preparerScenariosCarte(etat.propositions, modele);
  // Titre et intention accordés APRÈS la préparation : FILM-1 ne touche ni l'un ni l'autre, la préparation reste donc
  // idempotente sur le scénario montré (même empreinte) et la séquence validée part au lancement.
  const a = accorderCarte(p.propositions, { intention: true });
  const notes = [...p.notes, ...a.notes];
  const r = sortieMontree({ ...etat, propositions: a.propositions }, {
    ...plus,
    message: (props) => `${typeof plus.message === 'function' ? plus.message(props) : plus.message} PRÉPARATION DU FILM : … ${notes…}`,
  });
  return { ...r, data: { ...r.data, preparation_film: { prepares: p.prepares, notes } } };
}
```
(`preparerScenariosCarte` est INCHANGÉE.)

d) Les 4 appels de `finir` dans `proposerFilm`.
- Carte modifiée à la main. AVANT :
```ts
      differences: propositions.map((p, i) => differencesScenarios(base[i] ?? null, p)),
      message: `Scénario « ${nettoye.scenario.titre} » enregistré (version ${etat.version}).…${CONSIGNE_CARTE}`,
```
  APRÈS :
```ts
      avant: propositions.map((_, i) => base[i] ?? null),
      message: (ps) => `Scénario « ${ps[etat.choisi ?? 0]?.titre ?? nettoye.scenario.titre} » enregistré (version ${etat.version}).…${CONSIGNE_CARTE}`,
```
- Réécriture par le modèle. AVANT : `differences: propositions.map((p, i) => differencesScenarios(precedente.propositions[i] ?? null, p)),`
  APRÈS : `avant: precedente.propositions,`
- Modification par phrase. AVANT : `differences: propositions.map((p, i) => differencesScenarios(precedente.propositions[i], p)),`
  APRÈS : `avant: precedente.propositions,`
- Trois propositions. AVANT :
```ts
    message: `3 scénarios proposés pour « ${cap.nom} » : ${propositions.map((p, i) => `${i + 1}. ${p.titre} (${p.duree_s} s, ${p.format})`).join(' ; ')}. ` +
```
  APRÈS :
```ts
    message: (ps) => annoncePropositions(cap.nom, ps) +
```

### 2.1 Pourquoi le lancement reste juste
`sequenceDuFilm` (BRANCHEMENTS-CHAT-1) re-prépare le scénario cliqué et ne joint la séquence que si l'empreinte ne change
pas. L'empreinte inclut le titre et l'intention ; `preparerFilm` ne touche ni l'un ni l'autre et les plans montrés sont déjà
préparés → préparation idempotente sur le scénario montré (titre accordé compris) → séquence jointe. Vérifié par test sur
les 3 scénarios et par un lancement réel (en mémoire) du format réseaux à 30 s.

### 2.2 Choix prudents (Albé absent)
- Correction **côté serveur seulement** (`studio-films.ts`) : `src/lib/studio/filmsChat.ts` (générateur des propositions,
  utilisé aussi par le site) n'est PAS modifié — les propositions d'origine sont justes, c'est la préparation ou une
  modification qui rend le titre faux.
- Éteint : le titre est aussi corrigé (le bug existe éteint après une modification), car **aucun golden ni test existant
  ne change** ; les propositions d'origine éteint sortent identiques à l'octet (test `FT1 ÉTEINT — 3 propositions`).
- Intention : retouchée **seulement allumé** et seulement sur les deux phrases générées par `proposerScenarios`
  (« s’approche de l’entrée », « entre dans le séjour ») ; une intention écrite à la main n'est jamais réécrite.
- Le titre accordé est une simple substitution du nombre et du format ; si l'utilisateur a lui-même écrit une durée dans
  un titre de la carte, elle est réalignée sur la durée réelle (dit dans les notes, surligné dans les différences).

### 2.3 Restant, hors de ce lot (à décider)
- Côté **site**, l'éditeur de la carte (durées modifiées à la main) affiche l'ancien titre tant que la carte n'est pas
  renvoyée au serveur ; dès le renvoi, le serveur l'accorde. Un accord en direct dans la carte demanderait de toucher au
  front (`filmsChat.ts` / composant de carte) : non fait.
- Le commentaire de `filmsChat.ts` (« 4 plans de 5 s ») décrit la proposition d'origine (juste éteint) : laissé tel quel.
- Allumé, la note de préparation dit « titre « Format réseaux 9:16 de 20 s » → « … de 30 s » » : c'est voulu (le modèle
  le dit en une phrase).

## 3. Tests (VM Linux, Node 22 ; `MAJ_GOLDEN` non défini ; `TMPDIR=/tmp/ft1-tmp`)
| Suite | Résultat |
|---|---|
| Nouveau `agent/film-titre-1.test.ts` | **9/9** (2 purs, 3 éteint, 3 allumé, 1 complément § 4) |
| Goldens SANS régénération | registre-golden **17/17**, urbanisme **11/11**, mission-carte **11/11**, registre-integration **4/4**, faisabilité allumée **10/10** |
| Films (existants, inchangés) | branchements-chat-2, branchements-chat-1-chaine, vis46-films-chat, branchements-chat-1-allume, -eteint : **34/34** ; integration9-habillage-defaut, vis50-dessin-du-fil, vis57-habillage, vis71-integration (+ film-titre-1) : **39/39** |
| Serveur : **257** fichiers `supabase/functions/**/*.test.ts` (11 lots) | **1 823 réussis, 16 échecs** = les 16 d'environnement connus (PGlite ×10 : contrat-sql, extension-sql, studio-sql, studio, vis04/10/14/18b/19-temoins-sql, conception-c9 ; extractionPdf ; agent-action-envoyer-v1 ; interior-architect-v1 ×4). 1 823 = 1 814 (INTEGRATION-16) + 9 nouveaux |
| Banc de fiabilité | « **67 cas — 63 vert(s), 1 rouge(s), 3 non testable(s) hors ligne** », seul rouge FIA-A06, « 0 régression(s), 0 amélioration(s) » |
| tsc copilot-chat (`tsconfig.index.json`) | **0 erreur** ; tsc du nouveau test (même configuration) : 0 erreur |
| Copie compacte | `preparer-deploiement.mjs copilot-chat` : sources 243 fichiers, 5 693 574 o → **copie 224 fichiers, 3 267 816 o** (avant : 3 265 696 o ; **+2 120 o**) ; `--verifier` « 0 écart » ; `taille-fonction --max 4000000` code 0 ; marge **732 184 o** |
| Non exécutés | `npm test`, `tsc -b` complets, Deno réel, navigateur |

Note de comptage : le dernier lot (qui contient le nouveau fichier) a été relancé après l'ajout du 9ᵉ test : 45/45.

## 4. Test « À VALIDER PAR ALBÉ » — `branchements-chat-1-allume.test.ts`, test 1 : **recommandation : GARDER la modification**
Rappel : BRANCHEMENTS-CHAT-1 avait écrit « allumé = golden éteint + `studio_etat_chaine`, rien d'autre »
(`assert.deepEqual(on.slice(0, -1), off)`). BRANCHEMENTS-CHAT-2 l'a remplacé par : « … ; `studio_commander` avec
« montrer-plan-visite » ; rien d'autre » (détail AVANT/APRÈS : `BRANCHEMENTS-CHAT-2-journal.md` § 4). Mention non changée.

Raisons :
1. **Revenir à l'original est impossible sans défaire ta décision D1.** Mesuré cette nuit : l'original, lancé sur
   `a56cb6fc`, échoue au test 1 (`not ok 1`), les 4 autres passent. La seule différence est la commande
   `montrer-plan-visite`, ajoutée VOLONTAIREMENT au catalogue du chat allumé (D1, plan de visite).
2. **La modification ne relâche pas la garde.** Elle vérifie toujours : même nombre d'outils + 1 ; `studio_etat_chaine`
   en dernier ; le golden éteint contient exactement la déclaration « hors chaîne » (donc éteint = avant, à l'octet) ;
   tous les autres outils identiques au golden ; `studio_commander` allumé = la déclaration complète ; `montrer-plan-visite`
   présente dans l'énumération.
3. **Sa seule faiblesse** : elle compare l'outil allumé à `OUTIL_STUDIO_COMMANDER_DEF` lui-même, sans dire en quoi cette
   déclaration diffère de celle d'avant. J'ai donc AJOUTÉ un test NOUVEAU (sans toucher l'existant) dans
   `film-titre-1.test.ts` : « allumé = déclaration d'avant + la SEULE commande `montrer-plan-visite` » — énumération :
   exactement un id de plus, même ordre pour les autres ; description : exactement une ligne de plus (celle de la
   commande) ; tout le reste de la déclaration identique. Vert.

Conclusion : **valider la modification** (retirer la mention « À VALIDER PAR ALBÉ » quand tu l'auras relue). Revenir à
l'original n'aurait de sens que si tu renonçais à exposer `montrer-plan-visite` au chat.

## 5. Commandes PowerShell (Albé)
```powershell
node --version
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -1 film-titre-1
git -c core.autocrlf=false worktree add ..\mimmoza-front-v2-ft1 film-titre-1
New-Item -ItemType Junction -Path ..\mimmoza-front-v2-ft1\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
cd C:\Users\maigr\Dev\mimmoza-front-v2-ft1
if ($env:MAJ_GOLDEN) { Remove-Item Env:MAJ_GOLDEN }
$S = "./supabase/functions/copilot-chat/__outils__/deno-node.mjs"
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/copilot-chat/agent/film-titre-1.test.ts
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/copilot-chat/registre-golden.test.ts supabase/functions/copilot-chat/urbanisme-golden.test.ts supabase/functions/copilot-chat/mission-carte-golden.test.ts supabase/functions/copilot-chat/registre-integration.test.ts supabase/functions/copilot-chat/faisabilite-variantes-allume.test.ts
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/copilot-chat/agent/branchements-chat-2.test.ts supabase/functions/copilot-chat/agent/branchements-chat-1-chaine.test.ts supabase/functions/copilot-chat/agent/vis46-films-chat.test.ts supabase/functions/copilot-chat/branchements-chat-1-allume.test.ts supabase/functions/copilot-chat/branchements-chat-1-eteint.test.ts
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/copilot-chat/agent/integration9-habillage-defaut.test.ts supabase/functions/copilot-chat/agent/vis50-dessin-du-fil.test.ts supabase/functions/copilot-chat/agent/vis57-habillage.test.ts supabase/functions/copilot-chat/agent/vis71-integration.test.ts
node --experimental-transform-types --no-warnings --import $S --import ./evals/copilot/fiabilite/__outils__/capture-serve.mjs --import ./scripts/crochets-tests.mjs evals/copilot/fiabilite/banc-fiabilite.ts
node node_modules/typescript/bin/tsc -p supabase/functions/copilot-chat/__outils__/tsc/tsconfig.index.json
node scripts/preparer-deploiement.mjs copilot-chat
node scripts/preparer-deploiement.mjs copilot-chat --verifier
node scripts/taille-fonction.mjs copilot-chat --max 4000000
git status --short
```
Attendu : **9** ; goldens **17, 11, 11, 4, 10** ; **34** ; **31** (4 fichiers, sans film-titre-1) ; banc 63 verts, seul rouge FIA-A06,
0 régression ; tsc sans sortie ; copie « **224 fichiers, 3 267 816 octets** », 0 écart, code 0 ; `git status` vide.

Retrait du worktree :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
cmd /c rmdir ..\mimmoza-front-v2-ft1\node_modules
git worktree remove ..\mimmoza-front-v2-ft1
```

## 6. Décisions à prendre par Albé
- Valider le test 1 de `branchements-chat-1-allume.test.ts` (recommandation : **garder**, § 4).
- Intégrer `film-titre-1` dans la prochaine intégration (un seul fichier de code serveur : `studio-films.ts`).
- Accorder aussi le titre EN DIRECT dans l'éditeur de la carte côté site (§ 2.3) ? Non fait (front).

## 7. Récapitulatif pour Codex
Lot FILM-TITRE-1 (08/12/2026, nuit). Site mimmoza-front-v2, branche film-titre-1 depuis mpp-integration-16 (a56cb6fc).
Rien poussé, déployé ni migré ; aucun golden régénéré ; aucun test existant modifié ; Studio, facturation et fichiers du
marchand non touchés. Problème : sous COPILOT_CHAINE_RENDUS=actif, les scénarios de la carte « Scénario du film » passent
par preparerFilm (FILM-1) avant d'être montrés ; le format réseaux passait de 20 s à 30 s mais gardait le titre « Format
réseaux 9:16 de 20 s », le message au modèle annonçait encore « (20 s, 9:16) », les différences surlignées étaient
calculées sur les scénarios non préparés et l'intention du scénario 1 promettait l'entrée retirée par l'alternance.
Éteint, les propositions d'origine étaient justes, mais le titre devenait faux après « raccourcis à 30 s », « en paysage »
ou une carte modifiée à la main.
Correctif (supabase/functions/copilot-chat/agent/studio-films.ts seulement) : fonctions pures exportées titreAccorde
(durée et format écrits dans le titre remplacés par ceux du scénario ; titre juste = même objet), intentionAccordee
(retire « s’approche de l’entrée » / « entre dans le séjour » si le plan n'existe plus ; allumé seulement), accorderCarte ;
finir accorde les titres (les deux modes) et, allumé, titres + intentions APRÈS la préparation (préparation toujours
idempotente → séquence validée jointe au lancement) ; message et différences calculés sur les scénarios montrés (champ
avant + message fonction des propositions) ; preparerScenariosCarte et filmsChat.ts inchangés.
Tests : nouveau agent/film-titre-1.test.ts 9/9 (dont un complément au test « À VALIDER » : studio_commander allumé =
déclaration d'avant + seule la commande montrer-plan-visite). Goldens 17/11/11/4/10 ; serveur 257 fichiers 1 823 OK +
16 échecs d'environnement connus ; banc 67 cas, 63 verts, 1 rouge FIA-A06, 0 régression ; tsc copilot-chat 0 ; copie
compacte 224 fichiers 3 267 816 o (+2 120 o), 0 écart, sous 4 000 000.
Recommandation : garder la modification du test 1 de branchements-chat-1-allume.test.ts (l'original échoue tant que D1
expose montrer-plan-visite ; la version modifiée reste stricte) ; mention « À VALIDER PAR ALBÉ » laissée pour Albé.
