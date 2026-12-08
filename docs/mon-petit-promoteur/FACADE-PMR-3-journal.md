# FACADE-PMR-3 — Le site envoie au Studio l'usage de la maison (vente ou location / usage propre) avec le dessin — journal site (07/12/2026)

Branche **`facade-pmr-3`** du site, créée depuis **6a57e29d** (tête de `facade-pmr-2` du site) :
- **a1269c09** — usage de la maison choisi dans la carte « Habiller le projet » et envoyé au Studio avec le dessin ;
- puis ce journal.

Le volet Studio est sur la branche **`facade-pmr-3` du Studio** (journal du même nom dans `mimmozia-studio`, § 10) :
- lecture du champ `usageMaison` ;
- MI-4 selon l'usage ;
- L-4 sur la porte de la maison.

Rien n'a été poussé, déployé ni migré ; aucun paquet n'a été installé ; aucun test existant n'a été modifié.
**`supabase/functions/copilot-chat` n'est pas touché**, et aucun golden n'a été régénéré. Le travail a été fait dans un
clone de la VM (`/tmp/fp3-site`, sans `public/textures`), supprimé à la fin. La copie de travail montée du site n'a pas
été touchée : la branche y a été apportée par `git fetch` seulement.

## 1. Décision d'Albé (07/12/2026)
« Usage de la maison : OUI, ajoute le champ « vente ou location » / « usage propre » / inconnu. »
- Côté site, ajouter le choix au brief du projet, là où le style de façade est choisi.
- L'envoyer au Studio dans `voirEn3D`, à côté de `styleFacadeBrief`.
- Par défaut, pour un projet de promoteur, proposer « vente ou location ».
- Ne pas toucher `copilot-chat`.

## 2. Ce qui est fait
- **Nouveau module pur, front seulement** : `src/spaces/copilot/studio3d/usageMaisonStudio.ts`.
  - Valeurs `vente-location` et `propre-usage`. Le champ envoyé est `usageMaison`. Une valeur inconnue n'est pas
    envoyée, et le Studio dit alors « à vérifier selon l'usage (vente/location : obligatoire) ».
  - **Mémoire du choix** : une trace `copilot_action_runs`, comme les choix de la carte. Ses paramètres sont
    `{ origine: 'mimmoza-usage-maison', usage, le }`.
    - Aucun jeton n'est consommé et aucun message n'est ajouté au chat.
    - La trace revient quand la conversation est rechargée.
    - Le serveur ne lit que ses propres origines (`mimmoza-habillage`, `studio`) : il ignore celle-ci.
    - Le schéma de la table est inchangé (`action_kind = 'run_step'`, `params` libre) : aucune migration n'est
      nécessaire.
  - **Usage retenu** (`usageMaisonRetenu`), dans cet ordre :
    1. l'usage CHOISI (dernière trace) ;
    2. sinon, pour un **projet de promoteur**, « vente ou location » par défaut ;
    3. sinon rien.
  - **Projet de promoteur** (`estProjetPromoteur`) : une étude promoteur est rattachée à la conversation (même clé
    locale que `etudeDuChat`, vérifiée par test), ou une étude promoteur est active (`getActiveStudyId`). C'est le
    signal « promoteur » dont dispose le chat. Rien n'est rattaché ici : c'est une lecture seule. En mission de
    préparation, l'étude active n'est pas prise en compte, comme dans `chargeVoirEn3D`.
- **Carte « Habiller le projet »** (`CarteHabillageProjet.tsx`) : nouveau groupe **« Usage de la maison »** sous les
  thèmes, avec deux boutons, « Vente ou location » et « Usage propre ».
  - Le défaut pour un promoteur est affiché : « Vente ou location (par défaut : projet de promoteur) ».
  - La note explique l'effet : contrôle d'accessibilité d'une maison, sans changement du dessin. Si l'usage n'est pas
    indiqué, elle dit « à vérifier selon l'usage (vente/location : obligatoire) ».
  - Mêmes classes CSS que le style de façade ; le CSS n'a pas changé.
- **`MimmozIAPage.tsx::voirEn3D`** : si un dessin part et que la conversation est la conversation courante, l'usage
  retenu est ajouté aux compléments (`...complementUsageMaison(usage)`).
  - Il arrive au premier niveau du message (`transportStudio.ts` : `{ ...complements, ...m }`), là où le Studio le lit.
  - La ligne du style (vérifiée par FP2-6) est inchangée : l'ajout est une instruction à part.
- Le choix est aujourd'hui proposé pour tout projet, maison ou non. Le Studio ne s'en sert que pour une maison
  individuelle ; pour un collectif, il ne pose pas MI-4.

## 3. Copie compacte de `copilot-chat`
`copilot-chat` n'est pas touché :
- `node scripts/preparer-deploiement.mjs copilot-chat` : sources de 228 fichiers (5 457 846 o) → copie de 228 fichiers,
  **3 967 831 o**, inchangée ;
- marge sous le plafond de 4 000 000 : **32 169 o**, inchangée.

## 4. Changements de code — AVANT / APRÈS (6a57e29d → a1269c09)
Nouveaux fichiers, non recopiés ici :
- `src/spaces/copilot/studio3d/usageMaisonStudio.ts` (module décrit au § 2) ;
- `src/spaces/copilot/studio3d/usageMaisonStudio.test.ts` (6 cas).

#### `src/spaces/copilot/MimmozIAPage.tsx`

AVANT (l. 86) :
```tsx
import { complementsDessin } from '@/lib/studio/projetEnVigueur';
import { complementStyleFacade, styleFacadeBriefDuChat } from './studio3d/styleFacadeStudio';
import { empreinteProjet } from '@/spaces/promoteur/shared/echangeStudio/mimmozaProjetV2';
import { urlStudio } from '@/lib/studioConfig';
```
APRÈS :
```tsx
import { complementsDessin } from '@/lib/studio/projetEnVigueur';
import { complementStyleFacade, styleFacadeBriefDuChat } from './studio3d/styleFacadeStudio';
import { complementUsageMaison, estProjetPromoteur, usageChoisiDesTraces, usageMaisonRetenu } from './studio3d/usageMaisonStudio';
import { getActiveStudyId } from '@/spaces/promoteur/shared/promoteurSnapshot.store';
import { empreinteProjet } from '@/spaces/promoteur/shared/echangeStudio/mimmozaProjetV2';
import { urlStudio } from '@/lib/studioConfig';
```

AVANT (l. 443) :
```tsx
      const style = dessin && st.currentConversationId === conversationId ? styleFacadeBriefDuChat(st.actionRuns, st.messages) : null;
      if (dessin) options = { ...(options ?? {}), complements: { ...(options?.complements ?? {}), ...complementsDessin(dessin), ...complementStyleFacade(style) } };
    }
    const verifierContexteMission = () => { if (options?.mission && (useCopilotStore.getState().currentConversationId !== conversationId || !options.estCourante?.())) throw new Error('La préparation de mission ou la conversation a changé. Aucun projet ne sera ouvert.'); };
```
APRÈS :
```tsx
      const style = dessin && st.currentConversationId === conversationId ? styleFacadeBriefDuChat(st.actionRuns, st.messages) : null;
      if (dessin) options = { ...(options ?? {}), complements: { ...(options?.complements ?? {}), ...complementsDessin(dessin), ...complementStyleFacade(style) } };
      // FACADE-PMR-3 : usage de la maison envoyé avec le dessin (`usageMaison`) : choisi dans la carte « Habiller le
      // projet », sinon « vente ou location » pour un projet de promoteur, sinon rien (le Studio dira « à vérifier »).
      if (dessin && st.currentConversationId === conversationId) {
        let stockage: Storage | null = null;
        try { stockage = localStorage; } catch { stockage = null; }
        const usage = usageMaisonRetenu(usageChoisiDesTraces(st.actionRuns), estProjetPromoteur(conversationId, options?.mission ? null : getActiveStudyId(), stockage)).usage;
        options = { ...(options ?? {}), complements: { ...(options?.complements ?? {}), ...complementUsageMaison(usage) } };
      }
    }
    const verifierContexteMission = () => { if (options?.mission && (useCopilotStore.getState().currentConversationId !== conversationId || !options.estCourante?.())) throw new Error('La préparation de mission ou la conversation a changé. Aucun projet ne sera ouvert.'); };
```

#### `src/spaces/copilot/studio3d/CarteHabillageProjet.tsx`

AVANT (l. 25) :
```tsx
import { briefCourant, recapitulatif } from './briefCreatif';
import { libelleStyleFacade, STYLES_FACADE_KIT, styleFacadeKit } from '@/lib/studio/styleFacade';
import './CarteHabillageProjet.css';

```
APRÈS :
```tsx
import { briefCourant, recapitulatif } from './briefCreatif';
import { libelleStyleFacade, STYLES_FACADE_KIT, styleFacadeKit } from '@/lib/studio/styleFacade';
import { getActiveStudyId } from '@/spaces/promoteur/shared/promoteurSnapshot.store';
import { estProjetPromoteur, paramsTraceUsageMaison, USAGES_MAISON, usageChoisiDesTraces, usageMaisonRetenu, type UsageMaison } from './usageMaisonStudio';
import './CarteHabillageProjet.css';

```

AVANT (l. 79) :
```tsx
  const remember = useCopilotStore((s) => s.rememberActionRun);
  const h = useHabillageProjet();
  const [ouverts, setOuverts] = useState<Partial<Record<ThemeHabillage, boolean>>>({});
  const [modifie, setModifie] = useState<Partial<Record<ThemeHabillage, boolean>>>({});
```
APRÈS :
```tsx
  const remember = useCopilotStore((s) => s.rememberActionRun);
  const h = useHabillageProjet();
  // FACADE-PMR-3 (décision d'Albé du 07/12/2026) — usage de la maison : choisi (trace), sinon « vente ou location » par
  // défaut pour un projet de promoteur, sinon inconnu. Envoyé au Studio avec le dessin (MimmozIAPage › voirEn3D).
  const runs = useCopilotStore((s) => s.actionRuns);
  const usageChoisi = useMemo(() => usageChoisiDesTraces(runs), [runs]);
  let stockage: Storage | null = null;
  try { stockage = localStorage; } catch { stockage = null; }
  const usage = usageMaisonRetenu(usageChoisi, estProjetPromoteur(conversationId, getActiveStudyId(), stockage));
  const [ouverts, setOuverts] = useState<Partial<Record<ThemeHabillage, boolean>>>({});
  const [modifie, setModifie] = useState<Partial<Record<ThemeHabillage, boolean>>>({});
```

AVANT (l. 134) :
```tsx
  };

  const deleguer = (theme: ThemeHabillage) => {
    if (!tracer(theme, 'delegue', null)) return;
```
APRÈS :
```tsx
  };

  /** FACADE-PMR-3 — un clic sur un usage = trace de la conversation (rien n'est lancé ni débité ; le serveur l'ignore). */
  const choisirUsage = (u: UsageMaison) => {
    if (!attache) { setNote('Envoyez d’abord un message à Mimmo : le choix se range dans la conversation.'); return; }
    const le = new Date().toISOString();
    remember({
      messageId: attache, actionKind: 'run_step', outcome: 'done', decidedBy: 'user', createdAt: le,
      message: `Usage de la maison : ${USAGES_MAISON.find((x) => x.id === u)!.libelle.toLowerCase()}`,
      params: paramsTraceUsageMaison(u, le),
    });
  };

  const deleguer = (theme: ThemeHabillage) => {
    if (!tracer(theme, 'delegue', null)) return;
```

AVANT (l. 198) :
```tsx
        })}
      </ul>
      {note && <p className="mz-hab__note" role="status">{note}</p>}
      {!integree && onSend && (
```
APRÈS :
```tsx
        })}
      </ul>
      <div className="mz-hab__styles" role="group" aria-label="Usage de la maison">
        <span className="mz-hab__styles-titre">Usage de la maison</span>
        <div className="mz-hab__actions">
          {USAGES_MAISON.map((u) => (
            <button key={u.id} type="button" title={u.description} aria-pressed={usage.usage === u.id}
              className={`mz-hab__btn${usage.usage === u.id ? ' is-actif' : ''}`} onClick={() => choisirUsage(u.id)}>
              {u.libelle}{usage.usage === u.id && usage.source === 'defaut-promoteur' ? ' (par défaut : projet de promoteur)' : ''}
            </button>
          ))}
        </div>
        <span className="mz-hab__styles-note">{usage.source === 'inconnu'
          ? 'Usage non indiqué : le contrôle d’accessibilité d’une maison dira « à vérifier selon l’usage (vente/location : obligatoire) ».'
          : 'Sert au contrôle d’accessibilité d’une maison (unité de vie au niveau d’accès) ; le dessin ne change pas.'}</span>
      </div>
      {note && <p className="mz-hab__note" role="status">{note}</p>}
      {!integree && onSend && (
```


## 5. Tests
Front : `ESBUILD_MODULE=<esbuild Linux du node_modules du Studio> node --import ./scripts/crochets-tests.mjs --test <f>`.
C'est la même méthode que FACADE-PMR-2 : l'esbuild du `node_modules` du site est le binaire Windows.

| Fichier | Résultat (a1269c09) |
|---|---|
| `src/spaces/copilot/studio3d/usageMaisonStudio.test.ts` (nouveau) | **6/6** |
| `styleFacadeStudio.test.ts` (lit MimmozIAPage.tsx, FP2-6) | **6/6** |
| `accueil.test.ts`, `missionPreparation3D.test.ts`, `vis45ChatUnique.test.ts`, `vis30InterieurParcours.test.ts` (lisent MimmozIAPage.tsx) | **4/4, 21/21, 6/6, 5/5** |
| `vis57HabillageProjet.test.ts`, `integration10FusionPanneau.test.ts` (lisent la carte) | **9/9, 4/4** |
| `vis71StyleFacade.test.ts`, `vis85Integration.test.ts`, `projetChatR2.test.ts` | **7/7, 6/6, 10/10** |
| tsc (`tsconfig.app.json`, programme limité aux 4 fichiers touchés et à leurs imports) | **0 erreur** |
| Serveur (`copilot-chat`) | non relancé : aucun fichier de son graphe d'import n'a changé (copie identique, § 3) |

Nouveaux cas :
- FP3-1 : le dernier choix l'emporte, les autres traces sont ignorées ;
- FP3-2 : un projet de promoteur est reconnu (même clé que `etudeDuChat`, ou étude active) ;
- FP3-3 : choisi, puis défaut promoteur, puis inconnu ;
- FP3-4 : champ `usageMaison` au premier niveau, deux valeurs seulement, rien si l'usage est inconnu ;
- FP3-5 : branchement dans `voirEn3D` à côté du dessin seulement, ligne du style intacte ;
- FP3-6 : groupe « Usage de la maison » dans la carte, défaut promoteur affiché.

Copies Studio ↔ site : `node scripts/synchroniser-copies-site.mjs /tmp/fp3-site --verifier`, lancé depuis le Studio
`facade-pmr-3` : **41 fichiers suivis, 0 écart**.

## 6. Commandes PowerShell pour Albé (Windows)
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git -c core.autocrlf=false worktree add C:\Users\maigr\Dev\_wt-site-facade-pmr-3 facade-pmr-3
cd C:\Users\maigr\Dev\_wt-site-facade-pmr-3
cmd /c mklink /J node_modules C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/studio3d/usageMaisonStudio.test.ts src/spaces/copilot/studio3d/styleFacadeStudio.test.ts src/spaces/copilot/studio3d/vis45ChatUnique.test.ts src/spaces/copilot/studio3d/missionPreparation3D.test.ts src/spaces/copilot/accueil/accueil.test.ts
node --import ./scripts/crochets-tests.mjs --test src/lib/studio/vis57HabillageProjet.test.ts src/spaces/copilot/studio3d/integration10FusionPanneau.test.ts src/spaces/copilot/studio3d/projetChatR2.test.ts
node scripts/preparer-deploiement.mjs copilot-chat
node scripts/taille-fonction.mjs copilot-chat --max 4000000
```
Pour retirer ce dossier ensuite :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
cmd /c rmdir C:\Users\maigr\Dev\_wt-site-facade-pmr-3\node_modules
git worktree remove --force C:\Users\maigr\Dev\_wt-site-facade-pmr-3
```
(`--force` parce que `preparer-deploiement` écrit la copie ignorée `supabase/.deploiement/` dans le worktree.)

Essai manuel conseillé (non fait ici) :
1. Dans un projet rattaché à une étude promoteur, ouvrir « Habiller le projet ». « Vente ou location (par défaut : projet
   de promoteur) » doit être actif.
2. Faire « Voir en 3D » sur une maison dessinée, puis générer le dossier de plans avec repères PMR.
3. La planche A-PMR doit montrer la section MI-4 avec « maison vendue ou louée ». Si l'on choisit « Usage propre », elle
   doit dire « exemptée ».

## 7. Questions pour Albé
- Le choix de l'usage s'affiche pour tout projet, y compris un collectif, où il n'a pas d'effet. Faut-il le masquer quand
  le dessin n'est pas une maison ? **Oui / Non (laisser)**

## Récapitulatif pour Codex

```
FACADE-PMR-3 — site (mimmoza-front-v2), branche facade-pmr-3 depuis facade-pmr-2 = 6a57e29d :
a1269c09, puis ce journal. Rien poussé/déployé/migré ; aucun test existant modifié ; copilot-chat NON touché.

Usage de la maison (Albé 07/12 : OUI) — envoyé au Studio à côté du dessin : champ de premier niveau `usageMaison` =
'vente-location' | 'propre-usage' (inconnu : rien d'envoyé ; le Studio dit « à vérifier selon l'usage »).
- Nouveau src/spaces/copilot/studio3d/usageMaisonStudio.ts (pur) : trace copilot_action_runs
  { origine: 'mimmoza-usage-maison', usage, le } (ignorée par le serveur) ; usageChoisiDesTraces ; estProjetPromoteur
  (étude rattachée « mzia.studio.etude.<conv> » ou getActiveStudyId) ; usageMaisonRetenu (choisi > 'vente-location' par
  défaut si promoteur > null) ; complementUsageMaison.
- CarteHabillageProjet.tsx : groupe « Usage de la maison » (Vente ou location / Usage propre), défaut promoteur affiché.
- MimmozIAPage.tsx::voirEn3D : si dessin + conversation courante → complements += complementUsageMaison(usage)
  (mission : étude active ignorée). Ligne du style FP2-6 inchangée.
TESTS — usageMaisonStudio.test.ts 6/6 ; styleFacadeStudio, accueil, missionPreparation3D, vis45, vis30, vis57,
integration10, vis71, vis85, projetChatR2 verts ; tsc 0 erreur ; copilot-chat 3 967 831 o (inchangé) ; copies 0 écart.
Volet Studio : branche facade-pmr-3 de mimmozia-studio (usageMaison lu, MI-4 selon l'usage, hors pd1).
```
