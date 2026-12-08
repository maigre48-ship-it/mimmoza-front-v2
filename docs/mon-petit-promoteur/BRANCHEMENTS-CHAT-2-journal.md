# BRANCHEMENTS-CHAT-2 — Décisions d'Albé du 08/12 appliquées : plan de visite (D1), DPGF envoyée par la page (D3), film préparé avant la carte (D2), secret au nom d'adresse e-mail (vérification) — journal

Branches neuves :
- **Site** `mimmoza-front-v2` : **`branchements-chat-2`** partie de **`branchements-chat-1` (`1a2999d9`)**.
- **Studio** `mimmozia-studio` : **`branchements-chat-2`** partie de **`mpp-integration-15` (`2ba262a`)** = **`a3ea7b7`**
  (reprise de PONT-VISITE-1 `e6fe146`, sans conflit ; seul changement du Studio).

Travail dans des clones `--shared` de la VM (`/tmp/bc2-site`, `/tmp/bc2-studio` en sparse-checkout), supprimés à la fin ;
branches renvoyées par `git fetch`. Aucun push, aucun déploiement, aucune migration, aucun secret posé ni lu, aucun paquet
installé, aucun golden régénéré (`MAJ_GOLDEN` non défini). Copies de travail Windows non touchées. `copilot-chat` : seul
agent. Fichiers de BILAN-INDICES-2 (`_shared/finance/marchand/travaux/`, `couts-renovation-v1`) : **non croisés**.

## 0. En bref
| Décision | Fait | Interrupteur |
|---|---|---|
| **D1 — plan de visite** | Partie site de PONT-VISITE-1 intégrée (mémoire du plan, trace, feuille Visite 360°, `creerTravail(…, { planVisite })`) ; Studio : PONT-VISITE-1 repris sur la n° 15 ; copies du pont et du catalogue resynchronisées (`montrer-plan-visite` au catalogue du chat, `chat: true`). **Réconciliation** : `CHAINE_RENDUS_OPTIONS_ACTIVES` reste **`false`** ; `chaineRendusOptionsActives()` (FILM-VISITE-2, essai local DEV + `VITE_CHAINE_RENDUS_ESSAI_LOCAL=1`) décide seul côté site. | Chat : la commande `montrer-plan-visite` n'existe pour le modèle que si `COPILOT_CHAINE_RENDUS=actif` |
| **D3 — DPGF envoyée par le site** | `EcranBimCout` pousse `travauxDpgf = { lots, totalLotsHT, source, aleasTaux, lignesARenseigner, complet }` dans le contexte de page (même DPGF que l'écran, saisies comprises) et le retire en partant ; `copilotClient` l'envoie ; module pur `src/lib/bim/dpgfContexteChat.ts` + tests | Serveur : utilisé seulement si `COPILOT_CHAINE_RENDUS=actif` (BRANCHEMENTS-CHAT-1) |
| **D2 — film préparé avant la carte** | Allumé : chaque scénario de la carte passe par FILM-1 `preparerFilm` sur le bâtiment dessiné AVANT d'être montré (préparation idempotente, mesurée) ; « Valider et lancer le film » joint alors la séquence VALIDÉE (`options.sequence_film`, même empreinte de scénario) | `COPILOT_CHAINE_RENDUS=actif` seulement : **éteint, cartes d'avant à l'octet** → **aucun test existant ne fige les anciennes propositions dans le mode allumé** ; aucun arrêt nécessaire |
| **Secret au nom `maigre48@gmail.com`** | **NON UTILISÉ** par le code (§ 6) | — |

Interrupteur `COPILOT_CHAINE_RENDUS` éteint : **comportement identique** — outils, prompt, registre = goldens (17/11/11/4/10
sans régénération), cartes de film identiques (test), refus de `studio_commander` identiques à l'octet (test).

## 1. D1 — plan de visite

### 1.1 Studio (`branchements-chat-2` = `a3ea7b7`)
`git cherry-pick -x e6fe146` sur `2ba262a` : sans conflit (le parent de `e6fe146` est un ancêtre de `2ba262a`). Fichiers
(détail AVANT/APRÈS : `docs/mon-petit-promoteur/PONT-VISITE-1-journal.md` § 3.1, inchangé) :
`src/core/echange/pontCommandesStudio.ts` (entrée `montrer-plan-visite` dans `CATALOGUE_COMMANDES_CHAT`, `NOM_FICHIER_PLAN_VISITE`),
`src/core/echange/catalogueCommandesStudio.json` (`chat: true`, `contrat: "VISITE-3"`), `src/ui/preparation/pontCommandesEcoute.ts`,
`src/ui/visite360/fichierPlanVisite.ts`, `tests/pontVisite1.test.ts`, journal. Message du commit complété (origine, attribution).

### 1.2 Site — reprise de `74111249c` (cherry-pick sans commit, puis résolution)
Repris tels quels : `memoirePlanVisite.ts`, `usePlanVisite.ts`, `index.ts` (réexport), `pontCommandesSite.ts`, journal PONT-VISITE-1.
**Non repris** (décision d'Albé) : `optionsChaine.ts` (`CHAINE_RENDUS_OPTIONS_ACTIVES = true`) et les adaptations de
`siteChaine1.test.ts` / `siteChaine2.test.ts` (ils affirment `false` : inchangés, verts). Copies du pont et du catalogue :
**regénérées par `synchroniser-copies-site.mjs` depuis le Studio `a3ea7b7`** (la n° 15 avait des copies plus récentes que
celles de `74111249c`) ; `docs/copies-studio/EMPREINTES.json` mis à jour par le script (commitStudio `a3ea7b7`, 2 empreintes).

**`src/spaces/copilot/studio3d/FilmVisitePanel.tsx`** — conflit résolu (les deux côtés gardés) :
a) AVANT (n° 15) :
```tsx
  const habillage = useHabillageProjet();
  // UX-IMAGES-1 (défaut n° 1) : thème non choisi = « Mimmo choisit » par défaut, jamais bloquant.
  const deleguerParDefaut = useDeleguerParDefaut(`local-espace3d-habillage-${conversationId}`);
  const phraseParDefaut = phraseHabillageParDefaut(habillageAvecDefauts(habillage, '').parDefaut);
```
APRÈS :
```tsx
  const habillage = useHabillageProjet();
  // UX-IMAGES-1 (défaut n° 1) : thème non choisi = « Mimmo choisit » par défaut, jamais bloquant.
  const deleguerParDefaut = useDeleguerParDefaut(`local-espace3d-habillage-${conversationId}`);
  const phraseParDefaut = phraseHabillageParDefaut(habillageAvecDefauts(habillage, '').parDefaut);
  // PONT-VISITE-1 : plan de visite validé dans le Studio, relu dans les traces de la conversation.
  const planVisite = usePlanVisite(conversationId);
```
b) AVANT (n° 15) :
```tsx
      const r = await creerTravail({ ...avecDessin.travail, fiche: ficheAvecHabillage(avecDessin.travail.fiche, habillageLance) });
```
APRÈS :
```tsx
      // PONT-VISITE-1 : visite 360° → plan de visite validé dans le Studio (le plus récent reçu), relu sans confiance par creerTravail
      // (joint seulement si les options de la chaîne sont actives : chaineRendusOptionsActives, essai local de FILM-VISITE-2).
      const r = await creerTravail({ ...avecDessin.travail, fiche: ficheAvecHabillage(avecDessin.travail.fiche, habillageLance) },
        type === 'visite360' ? { planVisite: planVisiteRetenu(planVisiteMemorise(conversationId), planVisite) } : {});
```
(`habillageLance` de la n° 15 gardé — PONT-VISITE-1 passait encore `habillage`.) Imports et ligne de la feuille Visite 360°
(`lignePlanVisite(planVisite)`) : repris de PONT-VISITE-1 sans conflit.

**`src/lib/studio/chaineRendus/pontVisite1.test.ts`** (fichier NOUVEAU apporté par PONT-VISITE-1, adapté à la réconciliation) — test 5 :
AVANT (PONT-VISITE-1) :
```ts
test('5. création de la visite 360° : interrupteur ALLUMÉ, plan gardé joint ; autre version refusée ; jamais au film', () => {
  assert.equal(CHAINE_RENDUS_OPTIONS_ACTIVES, true);
  …optionsDuTravailChaine('visite360', 'conv-v', options, { planVisite: planVisiteMemorise('conv-v'), versionPlans: A });
```
APRÈS :
```ts
test('5. création de la visite 360° : interrupteur allumé EXPLICITEMENT, plan gardé joint ; autre version refusée ; jamais au film ; éteint : rien', () => {
  // BRANCHEMENTS-CHAT-2 (décision d'Albé du 08/12) : la constante reste ÉTEINTE (allumage d'essai local de FILM-VISITE-2 seulement).
  assert.equal(CHAINE_RENDUS_OPTIONS_ACTIVES, false);
  …optionsDuTravailChaine('visite360', 'conv-v', options, { planVisite: planVisiteMemorise('conv-v'), versionPlans: A }, true);
  // (les 4 appels passent `actif = true` explicitement) + nouvel appel éteint :
  const eteint = optionsDuTravailChaine('visite360', 'conv-v', options, { planVisite: planVisiteMemorise('conv-v'), versionPlans: A }, false);
  assert.ok(eteint.ok && eteint.options === options && eteint.repli === null, 'éteint : options d’avant, même objet');
```
Raison : c'est la réconciliation demandée (aucun test de la n° 15 n'est modifié).

### 1.3 Chat — la commande n'existe que si l'interrupteur est allumé
Le pont du Studio met `montrer-plan-visite` dans `CATALOGUE_COMMANDES_CHAT` ; la copie identique changerait la déclaration
de `studio_commander` (énumération + description) → les goldens tomberaient (mesuré : registre-golden 6 échecs, urbanisme 3,
mission-carte 3, faisabilité 3). Donc :

**`supabase/functions/copilot-chat/agent/studio-commandes.ts`**
a) AVANT :
```ts
const listeCommandes = CATALOGUE_COMMANDES_CHAT.map((e) => {
  …
}).join('\n');

export const OUTIL_STUDIO_COMMANDER_DEF: OutilDef = {
  name: OUTIL_STUDIO_COMMANDER,
  …
    `Catalogue :\n${listeCommandes}`,
  input_schema: { … commande: { type: 'string', enum: CATALOGUE_COMMANDES_CHAT.map((e) => e.id), … } … },
  available_in_modes: ['quick', 'advanced', 'report'],
};
```
APRÈS :
```ts
export const COMMANDES_CHAINE_RENDUS: readonly string[] = ['montrer-plan-visite'];
type EntreeChat = typeof CATALOGUE_COMMANDES_CHAT[number];
const HORS_CHAINE: readonly EntreeChat[] = CATALOGUE_COMMANDES_CHAT.filter((e) => !COMMANDES_CHAINE_RENDUS.includes(e.id));
const listeDe = (catalogue: readonly EntreeChat[]): string => catalogue.map((e) => { … même texte … }).join('\n');
function definition(catalogue: readonly EntreeChat[]): OutilDef { return { name: OUTIL_STUDIO_COMMANDER, …
    `Catalogue :\n${listeDe(catalogue)}`, … enum: catalogue.map((e) => e.id) … }; }
export const OUTIL_STUDIO_COMMANDER_DEF: OutilDef = definition(CATALOGUE_COMMANDES_CHAT);        // complet
export const OUTIL_STUDIO_COMMANDER_HORS_CHAINE_DEF: OutilDef = definition(HORS_CHAINE);          // = déclaration d'avant
export function outilStudioCommander(lire: (k: string) => string | undefined): OutilDef {
  return lire('COPILOT_CHAINE_RENDUS') === 'actif' ? OUTIL_STUDIO_COMMANDER_DEF : OUTIL_STUDIO_COMMANDER_HORS_CHAINE_DEF;
}
```
b) `EnvCommander` : `chaineRendus?: boolean` ajouté. c) `executerOutilStudioCommander`, AVANT :
```ts
  if (id) {
    const v = validerCommandeChat(id, input.params ?? {});
```
APRÈS :
```ts
  if (id) {
    // BRANCHEMENTS-CHAT-2 : interrupteur éteint → une commande de la chaîne est INCONNUE ; tout refus « inconnue » cite la
    // liste d'avant (sans elle) : refus identique à l'octet.
    if (!env.chaineRendus && (COMMANDES_CHAINE_RENDUS.includes(id) || !entreeCatalogue(id))) {
      return err(`Commande refusée : commande « ${id} » inconnue (commandes : ${HORS_CHAINE.map((x) => x.id).join(', ')}). Rien n’a été envoyé au Studio.`);
    }
    const v = validerCommandeChat(id, input.params ?? {});
```
**`supabase/functions/copilot-chat/index.ts`** — `TOOLS`, AVANT : `  OUTIL_STUDIO_COMMANDER_DEF,` → APRÈS :
`  outilStudioCommander((k) => Deno.env.get(k)),` (avec commentaire) ; import de `outilStudioCommander` ajouté ; exécution, AVANT :
```ts
      return executerOutilStudioCommander(input, { texteRecu: typeof brut.message_utilisateur === 'string' ? brut.message_utilisateur : '' }) as ToolResult;
```
APRÈS :
```ts
      // BRANCHEMENTS-CHAT-2 : « montrer-plan-visite » (PONT-VISITE-1) admise seulement si COPILOT_CHAINE_RENDUS=actif.
      return executerOutilStudioCommander(input, { texteRecu: typeof brut.message_utilisateur === 'string' ? brut.message_utilisateur : '',
        ...(chaineRendusActif((k) => Deno.env.get(k)) ? { chaineRendus: true } : {}) }) as ToolResult;
```
Effet de bord connu (copie identique du catalogue, indépendant de l'interrupteur) : `montrer-plan-visite` est `chat: true`
dans le catalogue complet → dans la recherche `studio_catalogue` de BIM-17 (secret `COPILOT_MIMMO_BIM17`), elle gagne le
bonus de rang des commandes du pont. Aucun golden ni test touché ; lecture seule.

## 2. D3 — DPGF envoyée par la page (site)
Nouveaux : `src/lib/bim/dpgfContexteChat.ts` (`travauxDpgfPourChat(dpgf)` : lots de `lotsTravauxDepuisDpgf`, `totalLotsHT` =
somme, `sourceDpgf`, `aleas.taux`, lignes à renseigner, complet ; null sans lot chiffré) et `dpgfContexteChat.test.ts` (2 tests).

**`src/spaces/copilot/studio3d/bim/EcranBimCout.tsx`** — imports ajoutés (`travauxDpgfPourChat`, `useActiveCopilotContext`) ; AVANT :
```tsx
  const chiffrageMaquette = useMemo(() => (dpgf && chiffrage ? chiffragePourMaquette(dpgf, chiffrage) : chiffrage), [dpgf, chiffrage]);
```
APRÈS :
```tsx
  // BRANCHEMENTS-CHAT-2 : même DPGF que l'écran → contexte du chat ; retirée quand l'écran se ferme (le serveur garde
  // celle de la conversation dans son contexte enregistré).
  useEffect(() => {
    useActiveCopilotContext.getState().setActiveCopilotContext({ travauxDpgf: travauxDpgfPourChat(dpgf) ?? undefined });
  }, [dpgf]);
  useEffect(() => {
    return () => useActiveCopilotContext.getState().setActiveCopilotContext({ travauxDpgf: undefined });
  }, []);
  const chiffrageMaquette = useMemo(() => (dpgf && chiffrage ? chiffragePourMaquette(dpgf, chiffrage) : chiffrage), [dpgf, chiffrage]);
```
**`src/spaces/copilot/store/activeCopilotContext.store.ts`** — import type `TravauxDpgfChat` ; dans `ActiveCopilotSnapshot`,
AVANT `  risk_study?: Record<string, unknown>;\n}` → APRÈS ajout de `  travauxDpgf?: TravauxDpgfChat;` ; dans `INITIAL_STATE`,
après `risk_study: undefined,` ajout de `travauxDpgf: undefined,`.
**`src/spaces/copilot/lib/copilotClient.ts`** — après `const riskStudy = active.risk_study ?? null;` ajout de
`const travauxDpgf = active.travauxDpgf ?? null;` ; dans le contexte enrichi, après `...(riskStudy ? { risk_study: riskStudy } : {}),`
ajout de `...(travauxDpgf ? { travauxDpgf } : {}),`.
**`src/spaces/copilot/types/copilot.types.ts`** — import type `TravauxDpgfChat` ; dans `MimmozaContext`, après
`risk_study?: Record<string, unknown> | null;` ajout de `travauxDpgf?: TravauxDpgfChat;` (commenté).
Le serveur relit sans confiance (`travauxDpgfDuContexte`, BRANCHEMENTS-CHAT-1) : test croisé « forme envoyée par la page =
forme acceptée par le serveur → poste travaux du bilan en provenance outil, PARTIEL dit ». Interrupteur éteint : le serveur
ignore le champ (le contexte n'est qu'enregistré avec la conversation, comme tout contexte de page).

## 3. D2 — film préparé avant la carte (chat, derrière l'interrupteur)
**Mesure** : sur la maison hexagonale d'Ascain, les 3 propositions changent à la préparation (ex. « Visite intérieure
lumineuse » 7 → 5 plans ; « Format réseaux 9:16 de 20 s » 20 s → 30 s, le titre garde « 20 s ») ; une 2ᵉ préparation ne change
plus rien (idempotence vérifiée pour les 3) → la séquence du scénario validé part au lancement.

**`supabase/functions/copilot-chat/agent/studio-films.ts`**
a) Import ajouté : `import { preparerFilm } from '../../../../src/lib/studio/film/filmDepuisChat.ts';`
b) `EnvFilms` : `chaineRendus?: boolean` ajouté ; nouvelles fonctions `modeleFilme` (bâtiment dessiné du projet en vigueur,
même lecture que `projetFilme`) et `preparerScenariosCarte(propositions, modele)` (pure, exportée : un scénario refusé par
FILM-1 reste tel quel, dit ; changements dits sans la ligne « certification photoréaliste non fournie »).
c) Nouvelle fonction `finir(env, etat, plus)` placée avant `CONSIGNE_CARTE` : éteint, ou projet du brief, ou sans dessin →
`sortie(etat, plus)` tel quel ; allumé → scénarios préparés, message complété (« PRÉPARATION DU FILM : … »), `data.preparation_film`.
d) Les 4 retours de `proposerFilm`, AVANT : `return sortie(etat, {` (×4) → APRÈS : `return await finir(env, etat, {` (×4).
**`supabase/functions/copilot-chat/index.ts`** — appel de `executerOutilProposerFilm`, AVANT :
```ts
        scenarioCarte: e.scenarioCarte ?? null, texteRecu: typeof brut.message_utilisateur === 'string' ? brut.message_utilisateur : '',
      })) as ToolResult;
```
APRÈS :
```ts
        scenarioCarte: e.scenarioCarte ?? null, texteRecu: typeof brut.message_utilisateur === 'string' ? brut.message_utilisateur : '',
        // BRANCHEMENTS-CHAT-2 : scénarios préparés par FILM-1 avant la carte (COPILOT_CHAINE_RENDUS=actif seulement).
        ...(e.chaineRendus ? { chaineRendus: true } : {}),
      })) as ToolResult;
```
Le lancement (`lancerRendu`, BRANCHEMENTS-CHAT-1) est inchangé : le scénario du clic est déjà préparé → même empreinte →
séquence jointe. Un scénario modifié à la main dans la carte puis lancé directement, s'il casse l'alternance, part sans
séquence (dit, règle de BRANCHEMENTS-CHAT-1) ; la carte suivante montre sa version préparée.
**Tests existants qui figent les propositions de films** : ils tournent interrupteur éteint → inchangés et verts ; **aucun
arrêt nécessaire**.

## 4. Test existant de BRANCHEMENTS-CHAT-1 modifié (lot précédent du même agent, non intégré) — À VALIDER PAR ALBÉ
`supabase/functions/copilot-chat/branchements-chat-1-allume.test.ts`, test 1. D1 change, par construction, la déclaration
de `studio_commander` quand l'interrupteur est allumé : l'assertion « allumé = golden + studio_etat_chaine, rien d'autre »
ne peut plus tenir. AVANT :
```ts
test('ALLUMÉ — outils des 3 modes = golden éteint + studio_etat_chaine (…), rien d’autre', () => {
  …
    assert.deepEqual(on.slice(0, -1), off, mode);
```
APRÈS :
```ts
test('ALLUMÉ — outils des 3 modes = golden éteint + studio_etat_chaine (…) ; studio_commander avec « montrer-plan-visite » (BRANCHEMENTS-CHAT-2) ; rien d’autre', () => {
  …
    const k = off.findIndex((t: { name: string }) => t.name === 'studio_commander');
    assert.ok(k >= 0, mode);
    assert.deepEqual(off[k], JSON.parse(JSON.stringify(charge([OUTIL_STUDIO_COMMANDER_HORS_CHAINE_DEF])[0])), mode);
    const attendu = off.map((t: unknown, i: number) => (i === k ? JSON.parse(JSON.stringify(charge([OUTIL_STUDIO_COMMANDER_DEF])[0])) : t));
    assert.deepEqual(JSON.parse(JSON.stringify(on.slice(0, -1))), attendu, mode);
    assert.ok(on[k].input_schema.properties.commande.enum.includes('montrer-plan-visite'));
```
(+ import de `OUTIL_STUDIO_COMMANDER_DEF`, `OUTIL_STUDIO_COMMANDER_HORS_CHAINE_DEF`.) Toujours aussi strict : la seule autre
différence admise est celle demandée par D1, et le golden est vérifié égal à la déclaration « hors chaîne ».

## 5. Tests (VM Linux, Node 22.23.5 ; `MAJ_GOLDEN` non défini ; `TMPDIR` dans `/tmp/bc2-outils`)
| Suite | Résultat |
|---|---|
| Serveur : **250** fichiers `supabase/functions/**/*.test.ts` | **1 786 réussis, 16 échecs** = les 16 d'environnement connus (1 786 = 1 780 + 6 nouveaux) |
| Goldens SANS régénération | registre-golden **17/17**, urbanisme **11/11**, mission-carte **11/11**, registre-integration **4/4**, faisabilité allumée **10/10** |
| Nouveaux / lot | `agent/branchements-chat-2` **6/6** ; branchements-chat-1 : chaine 12/12, allume 5/5, eteint 2/2 ; vis45-studio-commandes 8/8 |
| Banc de fiabilité | « **67 cas — 63 vert(s), 1 rouge(s), 3 non testable(s)** », seul rouge FIA-A06, « 0 régression(s) » ; `fiabilite.test.ts` 5/5 |
| tsc copilot-chat | **0 erreur** |
| Front, 22 fichiers touchés ou qui les lisent (`node --import ./scripts/crochets-tests.mjs --test`) | **127/127** : dpgfContexteChat 2, pontVisite1 6, siteChaine1 8, siteChaine2 7, filmVisite2EssaiLocal 5, copiesStudio 3, bim16Chat 4, outilBimAgent 8, vis85Revue 7, briefProjet 8, livraisonCommerciale 6, vis57HabillageProjet 9, vis71StyleFacade 7, varianteFacade 6, bim17Agent 3, images4VenteFermee 7, integration10FusionPanneau 4, integration9LancementChat 4, modeleTravail 5, vis28EcranParcours 6, vis45ChatUnique 6, vis85Integration 6 |
| tsc front ciblé (`tsconfig.app.json`, fichiers touchés et leurs imports, 3 passes) | **0 erreur** (`tsc -b` entier : non mesurable dans la VM) |
| Copies Studio → site | `synchroniser-copies-site.mjs --verifier` : **41 fichiers suivis (20 entrées), 0 écart** |
| Studio | `generer-catalogue-commandes --verifier` « Catalogue à jour » ; vitest `pontVisite1` **5/5 + 1 sauté** (le test qui compare au site posé à côté sous le nom `mimmoza-front-v2` : remplacé par le `--verifier` ci-dessus) ; vis45ChatUnique, visite3Commande, bim17Catalogue, bimCommandesRegistre, vis54CommandesExterieur **25/25** ; vis83Configurateur, vis83Variantes, vis88PlaquetteCommande, studioVariantes1ProgrammeImpose **26/26** ; `vis89Finitions` : « COMMANDES_CONFIGURATEUR is not iterable » **aussi sur `2ba262a` seul** (lancé isolé, sans rapport avec ce lot) |
| Non exécutés | `npm test` et `tsc -b` complets (site, Studio), worker, Deno réel, navigateur |

## 6. Vérification : secret Supabase au nom `maigre48@gmail.com` — **NON UTILISÉ**
Recherches (lecture seule, aucun secret lu ni modifié), site et Studio, branches `main` et `mpp-integration-2` à `-15` :
- `git grep -E "env\.get\(\s*['\"\`][^'\"\`)]*@|env\[\s*['\"][^'\"]*@|maigre48@gmail"` (site : `supabase`, `scripts`, `src` ;
  Studio : tout) : **aucune lecture de variable d'environnement dont le nom contient « @ »**. Seules occurrences de l'adresse :
  site `src/spaces/admin/data/adminMock.ts:13` (`email: "maigre48@gmail.com"`, donnée fictive d'un écran d'administration),
  Studio `docs/consolidation-*.md` (auteur des commits). Le reste (`maigre48-ship-it`) est le nom du compte GitHub.
- Accès dynamiques à l'environnement côté fonctions : `Deno.env.get(k)` avec des noms fixes (`COPILOT_*`…) ; seul parcours de
  tout l'environnement : `supabase/scripts/import_grille_densite.ts:50` (`Object.keys(process.env)`, script local Node, pas une
  fonction déployée).
Conclusion : aucun code ne lit ce secret ; il peut être retiré par Albé (`npx supabase secrets unset "maigre48@gmail.com" --project-ref fwvrqngbafqdaekbdfnm`)
— **non fait ici** (interdit), à décider.

## 7. Taille de la copie compacte
`preparer-deploiement.mjs copilot-chat` : sources 241 fichiers, 5 647 925 o → **copie 222 fichiers, 3 246 619 o**
(BRANCHEMENTS-CHAT-1 : 3 243 310 o ; **+3 309 o**) ; types effacés 236, gardés 3, resserrés 238, **0 repli** ; `--verifier`
« 0 écart » ; `taille-fonction --max 4000000` code 0 ; **marge 753 381 o**.

## 8. Décisions à prendre par Albé
- **Valider la modification du test 1 de `branchements-chat-1-allume.test.ts`** (§ 4).
- Secret `maigre48@gmail.com` : le retirer (§ 6) ?
- Titre « Format réseaux 9:16 de 20 s » gardé alors que la préparation porte le film à 30 s (règle 30 s–2 min de FILM-1) :
  ajuster le titre côté `filmsChat.ts` (site, hors chat) ?
- Ordre de mise en production : Studio `branchements-chat-2` et site ensemble (copies identiques), puis `copilot-chat`, puis
  seulement `COPILOT_CHAINE_RENDUS=actif`. Les options de rendu côté site restent éteintes hors essai local (FILM-VISITE-2).
- Aucune facturation ouverte ni modifiée (rendus à 0 jeton, IMAGES-4 inchangé).

## 9. Commandes PowerShell (Albé)
9.1 Site :
```powershell
node --version
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -1 branchements-chat-2
git -c core.autocrlf=false worktree add ..\mimmoza-front-v2-bc2 branchements-chat-2
New-Item -ItemType Junction -Path ..\mimmoza-front-v2-bc2\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
cd C:\Users\maigr\Dev\mimmoza-front-v2-bc2
if ($env:MAJ_GOLDEN) { Remove-Item Env:MAJ_GOLDEN }
$S = "./supabase/functions/copilot-chat/__outils__/deno-node.mjs"
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/copilot-chat/registre-golden.test.ts supabase/functions/copilot-chat/urbanisme-golden.test.ts supabase/functions/copilot-chat/mission-carte-golden.test.ts supabase/functions/copilot-chat/registre-integration.test.ts supabase/functions/copilot-chat/faisabilite-variantes-allume.test.ts
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/copilot-chat/agent/branchements-chat-2.test.ts supabase/functions/copilot-chat/agent/branchements-chat-1-chaine.test.ts supabase/functions/copilot-chat/agent/vis45-studio-commandes.test.ts
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/copilot-chat/branchements-chat-1-allume.test.ts
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/copilot-chat/branchements-chat-1-eteint.test.ts
node --import ./scripts/crochets-tests.mjs --test src/lib/bim/dpgfContexteChat.test.ts src/lib/studio/chaineRendus/pontVisite1.test.ts src/lib/studio/chaineRendus/siteChaine1.test.ts src/lib/studio/chaineRendus/siteChaine2.test.ts src/lib/studio/chaineRendus/filmVisite2EssaiLocal.test.ts src/lib/copiesStudio/copiesStudio.test.ts src/spaces/copilot/studio3d/vis45ChatUnique.test.ts
node --experimental-transform-types --no-warnings --import $S --import ./evals/copilot/fiabilite/__outils__/capture-serve.mjs --import ./scripts/crochets-tests.mjs evals/copilot/fiabilite/banc-fiabilite.ts
node node_modules/typescript/bin/tsc -p supabase/functions/copilot-chat/__outils__/tsc/tsconfig.index.json
npm test *> C:\Users\maigr\Dev\_mimmoza-agents\tests-bc2.txt
"npm test : code $LASTEXITCODE"
npx tsc -b
"tsc -b : code $LASTEXITCODE"
node scripts/preparer-deploiement.mjs copilot-chat
node scripts/taille-fonction.mjs copilot-chat --max 4000000
node scripts/preparer-deploiement.mjs copilot-chat --verifier
git status --short
```
Attendu : goldens **17, 11, 11, 4, 10** ; **6 + 12 + 8** ; **5** ; **2** ; front **2 + 6 + 8 + 7 + 5 + 3 + 6** ; banc 63 verts, seul
rouge FIA-A06, 0 régression ; tsc chat sans sortie ; `npm test` code 0 et `tsc -b` code 0 (NON faits dans la VM) ; copie
« **222 fichiers, ≈ 3 246 619 octets** », `--verifier` 0 écart ; `git status` vide.

9.2 Studio :
```powershell
cd C:\Users\maigr\Dev\mimmozia-studio
git log --oneline -1 branchements-chat-2
git -c core.autocrlf=false worktree add ..\mimmozia-studio-bc2 branchements-chat-2
New-Item -ItemType Junction -Path ..\mimmozia-studio-bc2\node_modules -Target C:\Users\maigr\Dev\mimmozia-studio\node_modules
cd C:\Users\maigr\Dev\mimmozia-studio-bc2
npx vitest run tests/pontVisite1.test.ts tests/vis45ChatUnique.test.ts tests/visite3Commande.test.ts tests/bim17Catalogue.test.ts tests/bimCommandesRegistre.test.ts
node scripts\generer-catalogue-commandes.mjs --verifier
node scripts/synchroniser-copies-site.mjs C:\Users\maigr\Dev\mimmoza-front-v2-bc2 --verifier
```
Attendu : `a3ea7b7` ; pontVisite1 : 5 tests verts ; le 6ᵉ compare le Studio à `C:\Users\maigr\Dev\mimmoza-front-v2` (la
copie de travail du site, qui n'est PAS sur `branchements-chat-2`) : il échouera tant que le site n'est pas sur cette
branche — c'est la dernière commande (`--verifier` vers le worktree `mimmoza-front-v2-bc2`) qui fait foi ; les 4 autres
fichiers verts ; « Catalogue à jour » ; **0 écart**.

9.3 Retrait des worktrees :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
cmd /c rmdir ..\mimmoza-front-v2-bc2\node_modules
git worktree remove ..\mimmoza-front-v2-bc2
cd C:\Users\maigr\Dev\mimmozia-studio
cmd /c rmdir ..\mimmozia-studio-bc2\node_modules
git worktree remove ..\mimmozia-studio-bc2
```

9.4 Interrupteur (après le déploiement de `copilot-chat` contenant cette branche, avec ton accord) :
```powershell
npx supabase secrets set "COPILOT_CHAINE_RENDUS=actif" --project-ref fwvrqngbafqdaekbdfnm
```
Retrait : `npx supabase secrets unset COPILOT_CHAINE_RENDUS --project-ref fwvrqngbafqdaekbdfnm`.

## 10. Récapitulatif pour Codex
Lot BRANCHEMENTS-CHAT-2 (08/12/2026), décisions d'Albé D1, D2, D3. Site mimmoza-front-v2 branche branchements-chat-2
(depuis branchements-chat-1 1a2999d9) ; Studio mimmozia-studio branche branchements-chat-2 = a3ea7b7 (2ba262a +
reprise de PONT-VISITE-1 e6fe146). Rien poussé, déployé ni migré ; aucun golden régénéré ; aucun test de la n° 15 modifié.
D1 : partie site de PONT-VISITE-1 (74111249c) intégrée SANS mettre CHAINE_RENDUS_OPTIONS_ACTIVES à true (la constante reste
false ; chaineRendusOptionsActives() de FILM-VISITE-2 décide : essai local DEV seulement) ; conflit FilmVisitePanel résolu
(habillageLance gardé + planVisite) ; test 5 du nouveau pontVisite1.test.ts adapté (false + actif explicite) ; copies du pont
et du catalogue resynchronisées depuis le Studio (montrer-plan-visite au catalogue du chat, chat: true), EMPREINTES.json
mis à jour. Chat : studio_commander garde sa déclaration d'avant si COPILOT_CHAINE_RENDUS est éteint
(OUTIL_STUDIO_COMMANDER_HORS_CHAINE_DEF ; refus « inconnue » identiques) ; allumé, montrer-plan-visite admise.
D3 : src/lib/bim/dpgfContexteChat.ts (travauxDpgfPourChat) ; EcranBimCout pousse travauxDpgf dans useActiveCopilotContext
et le retire en partant ; copilotClient l'envoie ; types et store étendus ; le serveur (BRANCHEMENTS-CHAT-1) l'utilise si
l'interrupteur est allumé.
D2 : studio-films.ts : si COPILOT_CHAINE_RENDUS=actif et bâtiment dessiné, les scénarios de la carte passent par preparerFilm
(FILM-1) avant d'être montrés (preparerScenariosCarte, finir) ; préparation idempotente → au lancement, la séquence du
scénario validé est jointe (options.sequence_film). Éteint : cartes identiques.
Test modifié À VALIDER : branchements-chat-1-allume.test.ts test 1 (studio_commander complet quand allumé).
Secret « maigre48@gmail.com » : non utilisé par le code (aucune lecture d'environnement avec « @ » sur main et
mpp-integration-2..15, site et Studio).
Résultats : serveur 250 fichiers 1 786 / 16 échecs connus ; goldens 17/11/11/4/10 ; banc 63/1 (FIA-A06), 0 régression ;
tsc chat 0 ; front 127/127 (22 fichiers), tsc front ciblé 0 ; copies 0 écart ; Studio catalogue à jour, tests verts
(vis89Finitions en échec aussi sur 2ba262a, hors lot) ; copie compacte 222 fichiers 3 246 619 o, marge 753 381 o.
