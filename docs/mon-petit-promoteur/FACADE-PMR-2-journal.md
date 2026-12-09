# FACADE-PMR-2 — Le site envoie au Studio le style de façade du brief avec le dessin (D1) — journal site (07/12/2026)

Branche **`facade-pmr-2`** du site, créée depuis **43563849** (tête de `mpp-integration-14`, prochaine mise en production ;
PAS depuis `main` 3a1bc1c5) :
- **cc8e8590** — D1 : `styleFacadeBrief` envoyé au Studio à côté du dessin ;
- puis ce journal.

Le volet Studio (D2 machine de rendu, D3 PMR consolidé, D4 maisons individuelles) est sur la branche **`facade-pmr-2` du
Studio** (journal du même nom dans `mimmozia-studio`). Rien n'a été poussé, déployé ni migré, et aucun paquet n'a été
installé. Aucun test existant n'a été modifié. **`supabase/functions/copilot-chat` n'est pas touché** et aucun golden
(registre, urbanisme, mission-carte) n'a été régénéré ni modifié. Travail fait dans un clone de la VM (`/tmp/fp2-site`,
sans `public/textures`). La copie de travail montée du site n'a pas été touchée : la branche y a été apportée par
`git fetch` seulement.

## 1. Où le dessin part vers le Studio
`src/spaces/copilot/MimmozIAPage.tsx::voirEn3D` (l. 432 et suivantes) ajoute aux compléments du message le dessin de la
conversation (`complementsDessin` : `modeleBatiment`, `portee`, `empreinteModele`). `StudioIntegre` les passe à
`transportStudio.ts` (l. 114), qui les met **au premier niveau** du message : `{ ...complements, ...m }`. C'est là que le
Studio lit `styleFacadeBrief` (FACADE-PMR-1, D6 : `examinerMessageMimmoza` → `styleFacadeDuMessage`).

## 2. Ce qui est branché
- Nouveau module pur, front seulement : `src/spaces/copilot/studio3d/styleFacadeStudio.ts`.
  - `styleFacadeBriefDuChat(actionRuns, messages)` applique **la même règle que le serveur**
    (`copilot-chat/agent/studio.ts::styleFacadeDuProjet`, qui alimente `habillage_batiments.details.style_facade` pour
    la machine de rendu). Elle retient le plus RÉCENT de deux choix : la carte « Habiller le projet », thème Matières
    (traces relues : `habillageDesTraces`), et une phrase du chat de l'utilisateur (`styleDuChat`). Le tri final se fait
    par `styleFacadeRetenu`.
  - Si aucun style n'est choisi (« Laisser Mimmo choisir », ou rien), le champ n'est pas envoyé : le Studio garde le
    style du dessin.
  - `complementStyleFacade(id)` renvoie `{ styleFacadeBrief: id }` ou `{}`.
- `voirEn3D` lit le style **seulement s'il y a un dessin** et seulement pour la conversation courante du magasin du chat.
  Pour une autre conversation (cas limite), le style n'est pas envoyé et le Studio garde celui du dessin.
- Valeur envoyée : l'**identifiant du kit** (`contemporain_bois_zinc`, `neo_basque`, …), le même que celui que reçoit
  la machine de rendu. Le Studio le relit sans confiance. S'il ne sait pas produire ce style, il le dit
  (« style « X » non disponible en 3D, rendu en « Y » »).
- `src/lib/studio/styleFacade.ts` et `habillageProjet.ts` ne sont PAS modifiés. Ces deux fichiers entrent dans
  `copilot-chat`, et c'est pour cela que le nouveau code est dans un module à part.

## 3. Copie compacte de `copilot-chat`
`copilot-chat` n'est pas touché ; mesure faite quand même dans le clone :
- `node scripts/preparer-deploiement.mjs copilot-chat` : sources de 228 fichiers (5 457 846 o) → copie de 228 fichiers,
  **3 967 831 o** ;
- `node scripts/taille-fonction.mjs copilot-chat --max 4000000` : **sous le plafond, inchangée** par rapport à
  INTEGRATION-14 (marge de 32 169 o).

## 4. Changements de code — AVANT / APRÈS (43563849 → cc8e8590)

#### `src/spaces/copilot/MimmozIAPage.tsx`

AVANT (l. 86) :
```ts
import { complementsDessin } from '@/lib/studio/projetEnVigueur';
import { empreinteProjet } from '@/spaces/promoteur/shared/echangeStudio/mimmozaProjetV2';
```
APRÈS :
```ts
import { complementsDessin } from '@/lib/studio/projetEnVigueur';
import { complementStyleFacade, styleFacadeBriefDuChat } from './studio3d/styleFacadeStudio';
import { empreinteProjet } from '@/spaces/promoteur/shared/echangeStudio/mimmozaProjetV2';
```

AVANT (l. 438) :
```ts
      const dessin = options?.complements?.projetExtension ? null : await projetDeLaConversationRelu(conversationId);
      if (dessin) options = { ...(options ?? {}), complements: { ...(options?.complements ?? {}), ...complementsDessin(dessin) } };
    }
```
APRÈS :
```ts
      const dessin = options?.complements?.projetExtension ? null : await projetDeLaConversationRelu(conversationId);
      // FACADE-PMR-2 : style de façade du brief envoyé avec le dessin (`styleFacadeBrief`), lu dans la conversation
      // courante (carte « Habiller le projet » ou phrase du chat, le plus récent) ; aucun style : rien n'est ajouté.
      const st = useCopilotStore.getState();
      const style = dessin && st.currentConversationId === conversationId ? styleFacadeBriefDuChat(st.actionRuns, st.messages) : null;
      if (dessin) options = { ...(options ?? {}), complements: { ...(options?.complements ?? {}), ...complementsDessin(dessin), ...complementStyleFacade(style) } };
    }
```

#### `src/spaces/copilot/studio3d/styleFacadeStudio.ts`

AVANT : fichier inexistant.

APRÈS (fichier nouveau) :
```ts
// src/spaces/copilot/studio3d/styleFacadeStudio.ts
// =============================================================================
// FACADE-PMR-2 (décision d'Albé du 07/12/2026) — le site envoie au Studio, À CÔTÉ DU DESSIN, le style de façade du brief
// (`styleFacadeBrief`), pour que la vue 3D du Studio prenne le MÊME style que les images, le film et la visite.
//
// Source : la même règle que le serveur (copilot-chat/agent/studio.ts › styleFacadeDuProjet) — le plus RÉCENT de la carte
// « Habiller le projet », thème Matières (traces copilot_action_runs, relues dans le magasin du chat), et d'une phrase du
// chat (« passe la façade en … », messages de l'utilisateur). Aucun style (« Laisser Mimmo choisir ») : rien n'est envoyé,
// le Studio garde le style du dessin.
// Valeur envoyée : l'IDENTIFIANT du kit (« contemporain_bois_zinc »), celui que le worker reçoit dans
// `fiche.habillage_batiments.details.style_facade`. Le Studio le relit sans confiance (mimmozia-studio ›
// src/core/kitFacade/langage.ts › styleFacadeDuMessage, champ `styleFacadeBrief`) ; un style qu'il ne sait pas produire
// est remplacé par celui du dessin, et c'est DIT (« style « X » non disponible en 3D, rendu en « Y » »).
// Module PUR, front seulement (n'entre pas dans copilot-chat).
// =============================================================================
import { habillageDesTraces } from '../../../lib/studio/habillageProjet';
import { styleDuChat, styleFacadeRetenu } from '../../../lib/studio/styleFacade';

/** Nom du champ lu par le Studio à côté du dessin (FACADE-PMR-1, D6). */
export const CHAMP_STYLE_FACADE_BRIEF = 'styleFacadeBrief';

/** Identifiant du style de façade retenu pour la conversation, ou null (aucun style choisi). Pur. */
export function styleFacadeBriefDuChat(
  actionRuns: readonly { readonly params: unknown }[],
  messages: readonly { readonly role: string; readonly text: string; readonly createdAt?: string | null }[],
): string | null {
  const carte = habillageDesTraces(actionRuns.map((r) => r.params)).styleFacade ?? null;
  const chat = styleDuChat(messages
    .filter((m) => m.role === 'user' && typeof m.text === 'string' && typeof m.createdAt === 'string')
    .map((m) => ({ texte: m.text, cree_le: m.createdAt as string })));
  return styleFacadeRetenu(carte, chat)?.id ?? null;
}

/** Complément du message vers le Studio : `{ styleFacadeBrief }`, ou rien. Pur. */
export function complementStyleFacade(id: string | null): { readonly styleFacadeBrief?: string } {
  return id ? { [CHAMP_STYLE_FACADE_BRIEF]: id } : {};
}
```

#### `src/spaces/copilot/studio3d/styleFacadeStudio.test.ts`

AVANT : fichier inexistant.

APRÈS (fichier nouveau) :
```ts
// FACADE-PMR-2 (décision d'Albé du 07/12/2026) — le site envoie au Studio, avec le dessin, le style de façade du brief
// (`styleFacadeBrief`). Même règle que le serveur (styleFacadeRetenu : le plus récent de la carte et du chat) ; aucun
// style : rien d'envoyé. Le champ arrive AU PREMIER NIVEAU du message (transportStudio : { ...complements, ...m }), là où
// le Studio le lit (mimmozia-studio › kitFacade/langage.ts › styleFacadeDuMessage, même alphabet vérifié ici).
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { paramsTraceHabillage } from '../../../lib/studio/habillageProjet';
import { STYLES_FACADE_KIT } from '../../../lib/studio/styleFacade';
import { CHAMP_STYLE_FACADE_BRIEF, complementStyleFacade, styleFacadeBriefDuChat } from './styleFacadeStudio';

const run = (mode: 'choisi' | 'delegue', le: string, styleFacade: string | null = null) => ({ params: paramsTraceHabillage('matieres', mode, { resume: null, le, styleFacade }) });
const msg = (text: string, createdAt: string, role = 'user') => ({ role, text, createdAt });

test('FP2-1 · carte « Habiller le projet » (thème Matières, style choisi) → identifiant du kit', () => {
  assert.equal(styleFacadeBriefDuChat([run('choisi', '2026-12-07T10:00:00.000Z', 'neo_basque')], []), 'neo_basque');
});

test('FP2-2 · phrase du chat de l’utilisateur ; une réponse de Mimmo ne compte pas', () => {
  assert.equal(styleFacadeBriefDuChat([], [msg('passe la façade en contemporain bois et zinc', '2026-12-07T10:00:00.000Z')]), 'contemporain_bois_zinc');
  assert.equal(styleFacadeBriefDuChat([], [msg('passe la façade en contemporain bois et zinc', '2026-12-07T10:00:00.000Z', 'assistant')]), null);
});

test('FP2-3 · le plus récent l’emporte (comme styleFacadeDuProjet côté serveur)', () => {
  const runs = [run('choisi', '2026-12-07T10:00:00.000Z', 'neo_basque')];
  assert.equal(styleFacadeBriefDuChat(runs, [msg('passe la façade en méditerranéen', '2026-12-07T11:00:00.000Z')]), 'mediterraneen');
  assert.equal(styleFacadeBriefDuChat(runs, [msg('passe la façade en méditerranéen', '2026-12-07T09:00:00.000Z')]), 'neo_basque');
});

test('FP2-4 · « Laisser Mimmo choisir » ou rien : aucun champ ajouté (le Studio garde le style du dessin)', () => {
  assert.equal(styleFacadeBriefDuChat([run('choisi', '2026-12-07T10:00:00.000Z', 'neo_basque'), run('delegue', '2026-12-07T11:00:00.000Z')], []), null);
  assert.equal(styleFacadeBriefDuChat([], []), null);
  assert.deepEqual(complementStyleFacade(null), {});
});

test('FP2-5 · le champ arrive au premier niveau du message, lisible par le Studio', () => {
  assert.equal(CHAMP_STYLE_FACADE_BRIEF, 'styleFacadeBrief');
  const complements = { modeleBatiment: { v: 1 }, portee: 'projet', empreinteModele: 'mb1-x', ...complementStyleFacade('beton_brut') };
  const m = { type: 'projet', version: 1 };
  const envoye = { ...complements, ...m } as Record<string, unknown>; // transportStudio.ts l. 114
  assert.equal(envoye.styleFacadeBrief, 'beton_brut');
  // Alphabet de styleFacadeDuMessage (Studio) : 80 caractères au plus, lettres, espaces, apostrophes, « & », « _ », « - ».
  for (const s of STYLES_FACADE_KIT) assert.match(s.id, /^[\p{L} '’&_-]{1,80}$/u, s.id);
});

test('FP2-6 · MimmozIAPage branche le style À CÔTÉ du dessin, et seulement avec un dessin', () => {
  const src = readFileSync(new URL('../MimmozIAPage.tsx', import.meta.url), 'utf8');
  assert.match(src, /const style = dessin && st\.currentConversationId === conversationId \? styleFacadeBriefDuChat\(st\.actionRuns, st\.messages\) : null;/);
  assert.match(src, /\.\.\.complementsDessin\(dessin\), \.\.\.complementStyleFacade\(style\) \}/);
});
```


## 5. Tests
Front : `ESBUILD_MODULE=<esbuild Linux du node_modules du Studio> node --import ./scripts/crochets-tests.mjs --test <f>`
(l'esbuild du `node_modules` du site est le binaire Windows ; même méthode que les lots précédents).

| Fichier | Avant (43563849) | Après (cc8e8590) |
|---|---|---|
| `src/spaces/copilot/studio3d/styleFacadeStudio.test.ts` (nouveau, 6 cas) | n'existait pas | **6/6** |
| `src/spaces/copilot/accueil/accueil.test.ts` (lit MimmozIAPage.tsx) | 4/4 | **4/4** |
| `src/spaces/copilot/studio3d/missionPreparation3D.test.ts` (lit MimmozIAPage.tsx) | 21/21 | **21/21** |
| `src/spaces/copilot/studio3d/vis45ChatUnique.test.ts` (lit MimmozIAPage.tsx) | 6/6 | **6/6** |
| `src/spaces/copilot/studio3d/vis30InterieurParcours.test.ts` (lit MimmozIAPage.tsx) | 5/5 | **5/5** |
| `src/lib/studio/vis71StyleFacade.test.ts` | 7/7 | **7/7** |
| `src/lib/studio/vis57HabillageProjet.test.ts` | — | **9/9** |
| Serveur (`copilot-chat`) | non relancé : aucun fichier de son graphe d'import n'a changé (copie compacte identique, § 3) | — |

Nouveau test : `FP2-1` carte ; `FP2-2` phrase du chat (une réponse de Mimmo ne compte pas) ; `FP2-3` le plus récent
l'emporte ; `FP2-4` « Laisser Mimmo choisir » ou rien → aucun champ ; `FP2-5` champ au premier niveau du message
(fusion de `transportStudio.ts`), identifiants compatibles avec l'alphabet du Studio ; `FP2-6` branchement dans
`MimmozIAPage.tsx`, à côté du dessin seulement.

Copies Studio → site : `node scripts/synchroniser-copies-site.mjs <ce clone> --verifier` (depuis le Studio
`facade-pmr-2`) : **41 fichiers suivis, 0 écart**. Aucune copie à mettre à jour.

## 6. Commandes PowerShell pour Albé (Windows)
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git -c core.autocrlf=false worktree add C:\Users\maigr\Dev\_wt-site-facade-pmr-2 facade-pmr-2
cd C:\Users\maigr\Dev\_wt-site-facade-pmr-2
cmd /c mklink /J node_modules C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/studio3d/styleFacadeStudio.test.ts src/spaces/copilot/studio3d/vis45ChatUnique.test.ts src/spaces/copilot/studio3d/missionPreparation3D.test.ts src/spaces/copilot/accueil/accueil.test.ts src/lib/studio/vis71StyleFacade.test.ts
node scripts/preparer-deploiement.mjs copilot-chat
node scripts/taille-fonction.mjs copilot-chat --max 4000000
```
Pour retirer ce dossier ensuite :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
cmd /c rmdir C:\Users\maigr\Dev\_wt-site-facade-pmr-2\node_modules
git worktree remove --force C:\Users\maigr\Dev\_wt-site-facade-pmr-2
```
(`--force` parce que `preparer-deploiement` écrit la copie ignorée `supabase/.deploiement/` dans le worktree.)

Essai manuel conseillé (non fait ici) : dans le chat, choisir « béton brut » dans « Habiller le projet » (thème Matières),
puis « Voir en 3D » sur un projet dessiné. Le message du Studio doit dire « Façade : style « béton brut » du brief… ».

## 7. Questions pour Albé
Aucune question propre au site. Les questions du lot sont dans le journal Studio (§ 8).

## Récapitulatif pour Codex

```
FACADE-PMR-2 — site (mimmoza-front-v2), branche facade-pmr-2 depuis mpp-integration-14 = 43563849 (PAS main) :
cc8e8590 (D1), puis ce journal. Rien poussé/déployé/migré ; aucun test existant modifié ; aucun golden touché.

D1 (Albé 07/12 : OUI) — le site envoie au Studio, à côté du dessin, le style de façade du brief : champ de premier niveau
`styleFacadeBrief` = identifiant du kit (ex. « neo_basque »), lu par le Studio (FACADE-PMR-1 D6, styleFacadeDuMessage).
- Nouveau src/spaces/copilot/studio3d/styleFacadeStudio.ts (pur, front seul) : styleFacadeBriefDuChat(actionRuns,
  messages) = même règle que copilot-chat::styleFacadeDuProjet (le plus récent de la carte « Habiller le projet » thème
  Matières et de la phrase du chat ; aucun style → rien) ; complementStyleFacade(id).
- src/spaces/copilot/MimmozIAPage.tsx::voirEn3D : si un dessin part (complementsDessin), ajoute complementStyleFacade(
  styleFacadeBriefDuChat(store.actionRuns, store.messages)) pour la conversation courante.
- copilot-chat NON touché : copie compacte 3 967 831 o (inchangée, plafond 4 000 000).
TESTS — nouveau styleFacadeStudio.test.ts 6/6 ; accueil, missionPreparation3D, vis45ChatUnique, vis30, vis71, vis57 verts.
Copies Studio → site : 0 écart. Volet Studio (D2/D3/D4) : branche facade-pmr-2 de mimmozia-studio.
```
