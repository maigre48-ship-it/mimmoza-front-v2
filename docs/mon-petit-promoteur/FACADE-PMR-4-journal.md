# FACADE-PMR-4 — Le choix « Usage de la maison » n'apparaît que pour une maison — journal site (08/12/2026)

Branche **`facade-pmr-4`** du site, créée depuis **763b5475** (tête de `facade-pmr-3` du site) :
- **3e11f297** — choix masqué si le dessin n'est pas une maison (ou s'il n'y a pas de dessin) ; `usageMaison` alors non
  envoyé ; 4 cas de test ajoutés dans un nouveau fichier ;
- puis ce journal.

Le volet Studio (correction d'un commentaire de test) est sur la branche **`facade-pmr-4` du Studio** (journal du même nom).

Rien n'a été poussé, déployé ni migré ; aucun paquet n'a été installé ; **aucun test existant n'a été modifié**
(`usageMaisonStudio.test.ts` est inchangé). **`supabase/functions/copilot-chat` n'est pas touché** (aucun fichier sous
`supabase/` ne change). Le travail a été fait dans un clone de la VM (`/tmp/fp4-site`), supprimé à la fin. La copie de
travail montée du site n'a pas été touchée : la branche y a été apportée par `git fetch` seulement.

## 1. Décision d'Albé (07/12/2026, réponse à la question du § 7 de FACADE-PMR-3)
« Le choix de l'usage s'affiche pour tout projet, y compris un collectif, où il n'a pas d'effet. Faut-il le masquer quand
le dessin n'est pas une maison ? » → **Oui.**
- Le masquer aussi quand aucun dessin n'est connu (type de bâtiment indéterminable).
- Choix masqué : `usageMaison` n'est pas envoyé au Studio.

## 2. Règle retenue pour reconnaître une maison
**Une maison = le dessin en vigueur de la conversation a un modèle validé dont `type` vaut `'maison'`.**
- Le dessin est lu exactement comme dans `voirEn3D` : `projetDeLaConversation` (`chargeVoirEn3D.ts`). On prend d'abord le
  projet en vigueur enregistré en base (`studio_preparations.entree.projet_en_vigueur`). À défaut, on prend le dernier
  « Reproduire en 3D » du chat. C'est donc le MÊME dessin que celui envoyé au Studio.
- Le `type` vient du contrat `ModeleBatiment` v1 (`TYPES_BATIMENT = maison | collectif | autre`). Il a été revalidé par
  `validerModele` : un type inconnu devient « autre ».
- Sont considérés comme **non-maisons** : `collectif`, `autre`, un modèle sans type lisible, et **aucun dessin connu**.
  Dans ces cas, le choix est masqué et rien n'est envoyé.
- Effet côté Studio : il ne reçoit pas `usageMaison`. Pour un collectif, MI-4 n'est de toute façon pas posé. Pour un
  bâtiment « autre » que le Studio traiterait comme une maison (aucune partie commune, aucun lot), MI-4 dira « à vérifier
  selon l'usage (vente/location : obligatoire) », comme quand l'usage est inconnu. C'est la position prudente.
- Choix de lecture : le site ne connaît pas les pièces du Studio (parties communes, lots). Le seul signal fiable dont il
  dispose avant l'envoi est le `type` du modèle dessiné. Une trace d'usage déjà enregistrée n'est pas effacée : elle
  resservira si le dessin redevient une maison.

## 3. Ce qui est fait
- **`usageMaisonStudio.ts`** (module pur) : ajout de `TYPE_BATIMENT_MAISON`, `estDessinMaison(modele)` et
  `usageMaisonPourDessin(modele, usage)` (l'usage pour une maison, sinon `null`). Rien n'est modifié dans l'existant.
- **`MimmozIAPage.tsx::voirEn3D`** : l'usage retenu passe par `usageMaisonPourDessin(dessin.modele, …)`. Pour une
  non-maison, `complementUsageMaison(null)` ne renvoie rien, donc `usageMaison` n'est pas envoyé. Les lignes vérifiées par
  FP3-5 et FP2-6 restent identiques.
- **`CarteHabillageProjet.tsx`** : nouveau petit crochet local `useDessinDeLaConversation`.
  - Il lit le dessin avec `projetDeLaConversation` et relit la base une fois par conversation (`chargerProjetEnVigueur`).
  - L'écran se remet à jour au retour de la base et à chaque événement `EVENEMENT_PREPARATION_BASE`. Les messages du chat,
    déjà lus par la carte, le remettent aussi à jour (repli « mémoire du chat »).
  - Le groupe « Usage de la maison » n'est rendu que si `estDessinMaison(dessin?.modele)`. Le reste de la carte est
    inchangé, et le CSS aussi.
  - Coût : une lecture `studio_preparations` par carte montée et par conversation. Elle est faite sous RLS et c'est la
    même que celle que fait déjà `voirEn3D`.

## 4. Changements de code — AVANT / APRÈS (763b5475 → 3e11f297)
Nouveau fichier, non recopié ici : `src/spaces/copilot/studio3d/usageMaisonDessinMaison.test.ts` (4 cas, § 5).

#### `src/spaces/copilot/studio3d/usageMaisonStudio.ts`
AVANT (fin du fichier) :
```ts
/** Complément du message vers le Studio : `{ usageMaison }`, ou rien (inconnu : le Studio dira « à vérifier »). Pur. */
export function complementUsageMaison(usage: UsageMaison | null): { readonly usageMaison?: UsageMaison } {
  return usage ? { [CHAMP_USAGE_MAISON]: usage } : {};
}
```
APRÈS :
```ts
/** Complément du message vers le Studio : `{ usageMaison }`, ou rien (inconnu : le Studio dira « à vérifier »). Pur. */
export function complementUsageMaison(usage: UsageMaison | null): { readonly usageMaison?: UsageMaison } {
  return usage ? { [CHAMP_USAGE_MAISON]: usage } : {};
}

// -----------------------------------------------------------------------------
// FACADE-PMR-4 (décision d'Albé du 07/12/2026) — le choix « Usage de la maison » ne vaut que pour une MAISON.
// Règle retenue : le dessin en vigueur de la conversation (celui que `voirEn3D` envoie au Studio, relu par
// `projetDeLaConversation`) est une maison si son modèle VALIDÉ dit `type: 'maison'` (contrat ModeleBatiment v1,
// TYPES_BATIMENT = maison | collectif | autre). Collectif, « autre », ou aucun dessin connu : ce n'est pas (ou on ne
// sait pas si c'est) une maison → le choix est MASQUÉ dans la carte et `usageMaison` n'est PAS envoyé.
// -----------------------------------------------------------------------------

/** Type de bâtiment du dessin qui rend le choix de l'usage pertinent (ModeleBatiment.type). */
export const TYPE_BATIMENT_MAISON = 'maison';

/** Le dessin est-il une maison ? Vrai seulement si un modèle est connu ET que son type est « maison ». Pur. */
export function estDessinMaison(modele: { readonly type?: unknown } | null | undefined): boolean {
  return !!modele && typeof modele === 'object' && modele.type === TYPE_BATIMENT_MAISON;
}

/** Usage à envoyer avec le dessin : l'usage retenu pour une maison, sinon rien (null). Pur. */
export function usageMaisonPourDessin(modele: { readonly type?: unknown } | null | undefined, usage: UsageMaison | null): UsageMaison | null {
  return estDessinMaison(modele) ? usage : null;
}
```

#### `src/spaces/copilot/MimmozIAPage.tsx`
AVANT (l. 88) :
```tsx
import { complementUsageMaison, estProjetPromoteur, usageChoisiDesTraces, usageMaisonRetenu } from './studio3d/usageMaisonStudio';
```
APRÈS :
```tsx
import { complementUsageMaison, estProjetPromoteur, usageChoisiDesTraces, usageMaisonPourDessin, usageMaisonRetenu } from './studio3d/usageMaisonStudio';
```
AVANT (l. 448) :
```tsx
      // projet », sinon « vente ou location » pour un projet de promoteur, sinon rien (le Studio dira « à vérifier »).
      if (dessin && st.currentConversationId === conversationId) {
        let stockage: Storage | null = null;
        try { stockage = localStorage; } catch { stockage = null; }
        const usage = usageMaisonRetenu(usageChoisiDesTraces(st.actionRuns), estProjetPromoteur(conversationId, options?.mission ? null : getActiveStudyId(), stockage)).usage;
```
APRÈS :
```tsx
      // projet », sinon « vente ou location » pour un projet de promoteur, sinon rien (le Studio dira « à vérifier »).
      // FACADE-PMR-4 : seulement si le dessin est une MAISON (modèle `type: 'maison'`) ; sinon rien n'est envoyé.
      if (dessin && st.currentConversationId === conversationId) {
        let stockage: Storage | null = null;
        try { stockage = localStorage; } catch { stockage = null; }
        const usage = usageMaisonPourDessin(dessin.modele, usageMaisonRetenu(usageChoisiDesTraces(st.actionRuns), estProjetPromoteur(conversationId, options?.mission ? null : getActiveStudyId(), stockage)).usage);
```

#### `src/spaces/copilot/studio3d/CarteHabillageProjet.tsx`
AVANT (l. 15) :
```tsx
import { useMemo, useState } from 'react';
```
APRÈS :
```tsx
import { useEffect, useMemo, useState } from 'react';
```
AVANT (l. 28) :
```tsx
import { estProjetPromoteur, paramsTraceUsageMaison, USAGES_MAISON, usageChoisiDesTraces, usageMaisonRetenu, type UsageMaison } from './usageMaisonStudio';
import './CarteHabillageProjet.css';

/** Habillage de la conversation courante, d'après les traces relues (rechargement compris). */
```
APRÈS :
```tsx
import { estDessinMaison, estProjetPromoteur, paramsTraceUsageMaison, USAGES_MAISON, usageChoisiDesTraces, usageMaisonRetenu, type UsageMaison } from './usageMaisonStudio';
import { projetDeLaConversation, type DessinEnVigueur } from './chargeVoirEn3D';
import { chargerProjetEnVigueur, EVENEMENT_PREPARATION_BASE } from './preparationBase';
import './CarteHabillageProjet.css';

/**
 * FACADE-PMR-4 — dessin en vigueur de la conversation, lu comme `voirEn3D` (`projetDeLaConversation` : base, sinon
 * mémoire du chat). La base est relue une fois par conversation ; l'écran se remet à jour à son retour et à chaque
 * événement de préparation (les messages du chat, lus par la carte, la remettent aussi à jour).
 */
function useDessinDeLaConversation(conversationId: string | null): DessinEnVigueur | null {
  const [, setTic] = useState(0);
  useEffect(() => {
    if (!conversationId) return;
    let vivant = true;
    void chargerProjetEnVigueur(conversationId).then(() => { if (vivant) setTic((t) => t + 1); }).catch(() => undefined);
    const maj = (e: Event) => { if ((e as CustomEvent<string>).detail === conversationId) setTic((t) => t + 1); };
    window.addEventListener(EVENEMENT_PREPARATION_BASE, maj);
    return () => { vivant = false; window.removeEventListener(EVENEMENT_PREPARATION_BASE, maj); };
  }, [conversationId]);
  try { return conversationId ? projetDeLaConversation(conversationId) : null; } catch { return null; }
}

/** Habillage de la conversation courante, d'après les traces relues (rechargement compris). */
```
AVANT (l. 89) :
```tsx
  const usage = usageMaisonRetenu(usageChoisi, estProjetPromoteur(conversationId, getActiveStudyId(), stockage));
  const [ouverts, setOuverts] = useState<Partial<Record<ThemeHabillage, boolean>>>({});
```
APRÈS :
```tsx
  const usage = usageMaisonRetenu(usageChoisi, estProjetPromoteur(conversationId, getActiveStudyId(), stockage));
  // FACADE-PMR-4 (décision d'Albé du 07/12/2026) — le choix n'est montré que si le dessin est une MAISON (modèle
  // `type: 'maison'`) ; collectif, autre bâtiment ou aucun dessin connu : masqué (et rien n'est envoyé au Studio).
  const dessin = useDessinDeLaConversation(conversationId);
  const choixUsageVisible = estDessinMaison(dessin?.modele);
  const [ouverts, setOuverts] = useState<Partial<Record<ThemeHabillage, boolean>>>({});
```
AVANT (l. 220) :
```tsx
      <div className="mz-hab__styles" role="group" aria-label="Usage de la maison">
```
APRÈS :
```tsx
      {choixUsageVisible && <div className="mz-hab__styles" role="group" aria-label="Usage de la maison">
```
AVANT (l. 232) :
```tsx
          : 'Sert au contrôle d’accessibilité d’une maison (unité de vie au niveau d’accès) ; le dessin ne change pas.'}</span>
      </div>
      {note && <p className="mz-hab__note" role="status">{note}</p>}
```
APRÈS :
```tsx
          : 'Sert au contrôle d’accessibilité d’une maison (unité de vie au niveau d’accès) ; le dessin ne change pas.'}</span>
      </div>}
      {note && <p className="mz-hab__note" role="status">{note}</p>}
```

## 5. Tests
Front : `ESBUILD_MODULE=<esbuild Linux du node_modules du Studio> node --import ./scripts/crochets-tests.mjs --test <f>`.
C'est la méthode de FACADE-PMR-2/3 : l'esbuild du `node_modules` du site est le binaire Windows. Le `node_modules` du site
monté est relié au clone par un lien non suivi.

| Fichier | Résultat (3e11f297) |
|---|---|
| `usageMaisonDessinMaison.test.ts` (**nouveau**, 4 cas) | **4/4** |
| `usageMaisonStudio.test.ts` (FACADE-PMR-3, **inchangé**) | **6/6** |
| `styleFacadeStudio.test.ts` (FP2-6, lit MimmozIAPage.tsx) | **6/6** |
| `accueil`, `missionPreparation3D`, `vis45ChatUnique`, `vis30InterieurParcours` (lisent MimmozIAPage.tsx) | **4/4, 21/21, 6/6, 5/5** |
| `vis57HabillageProjet`, `integration10FusionPanneau` (lisent la carte) | **9/9, 4/4** |
| `vis71StyleFacade`, `vis85Integration`, `projetChatR2`, `modeleBatimentChat` | **7/7, 6/6, 10/10, 7/7** |
| tsc (`tsconfig.app.json` étendu hors dépôt, programme limité aux 4 fichiers touchés et à leurs imports, `skipLibCheck`, types `node` + `vite/client`) | **0 erreur** |
| `copilot-chat` : `preparer-deploiement.mjs` | 228 fichiers, **3 967 831 o** (inchangé), marge **32 169 o** |

Nouveaux cas :
- FP4-1 : maison reconnue sur les modèles d'exemple validés. La maison basque est une maison. Le collectif en U, le type
  « autre », l'absence de dessin (`null`, `undefined`, `{}`) et `'Maison'` (casse fausse) ne le sont pas.
- FP4-2 : `usageMaison` n'est envoyé que pour une maison. Il n'est pas envoyé pour un collectif, un type « autre » ou en
  l'absence de dessin, même avec le défaut promoteur ou un usage choisi.
- FP4-3 : `voirEn3D` fait passer l'usage retenu par `usageMaisonPourDessin(dessin.modele, …)`.
- FP4-4 : la carte rend le groupe « Usage de la maison » seulement si `choixUsageVisible`. Il est lu par
  `projetDeLaConversation` et le groupe n'apparaît qu'une fois.

Copies Studio ↔ site : depuis le clone Studio `facade-pmr-4`, `node scripts/synchroniser-copies-site.mjs /tmp/fp4-site
--verifier` donne **41 fichiers suivis (20 entrées), 0 écart**.

## 6. Commandes PowerShell pour Albé (Windows)
La copie de travail du site est sur une autre branche : utilisez un dossier à part (worktree).
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git -c core.autocrlf=false worktree add C:\Users\maigr\Dev\_wt-site-facade-pmr-4 facade-pmr-4
cd C:\Users\maigr\Dev\_wt-site-facade-pmr-4
cmd /c mklink /J node_modules C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/studio3d/usageMaisonDessinMaison.test.ts src/spaces/copilot/studio3d/usageMaisonStudio.test.ts src/spaces/copilot/studio3d/styleFacadeStudio.test.ts
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/accueil/accueil.test.ts src/spaces/copilot/studio3d/missionPreparation3D.test.ts src/spaces/copilot/studio3d/vis45ChatUnique.test.ts src/spaces/copilot/studio3d/vis30InterieurParcours.test.ts
node --import ./scripts/crochets-tests.mjs --test src/lib/studio/vis57HabillageProjet.test.ts src/spaces/copilot/studio3d/integration10FusionPanneau.test.ts src/lib/studio/vis71StyleFacade.test.ts src/spaces/copilot/studio3d/vis85Integration.test.ts src/spaces/copilot/studio3d/projetChatR2.test.ts
node scripts/preparer-deploiement.mjs copilot-chat
node scripts/taille-fonction.mjs copilot-chat --max 4000000
```
Pour retirer ce dossier ensuite :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
cmd /c rmdir C:\Users\maigr\Dev\_wt-site-facade-pmr-4\node_modules
git worktree remove --force C:\Users\maigr\Dev\_wt-site-facade-pmr-4
```
(`--force` parce que `preparer-deploiement` écrit la copie ignorée `supabase/.deploiement/` dans le worktree.)

Essai manuel conseillé (non fait ici) :
1. Dessiner une maison dans le chat, puis faire « Reproduire en 3D » et ouvrir « Habiller le projet » : le groupe
   « Usage de la maison » doit être présent.
2. Dans une conversation dont le dessin est un immeuble (collectif), ou sans aucun dessin : le groupe doit être absent.
3. Avec un immeuble, faire « Voir en 3D ». Le message reçu par le Studio ne doit pas contenir `usageMaison`.

## Récapitulatif pour Codex

```
FACADE-PMR-4 — site (mimmoza-front-v2), branche facade-pmr-4 depuis facade-pmr-3 = 763b5475 :
3e11f297, puis ce journal. Rien poussé/déployé/migré ; aucun paquet ; aucun test existant modifié ; copilot-chat NON touché.

Décision Albé 07/12 : MASQUER le choix « Usage de la maison » (carte « Habiller le projet ») quand le dessin n'est pas une
maison, et aussi quand aucun dessin n'est connu ; dans ces cas `usageMaison` n'est PAS envoyé au Studio.
Règle « maison » : dessin en vigueur de la conversation (projetDeLaConversation, chargeVoirEn3D.ts : base
studio_preparations.entree.projet_en_vigueur, sinon dernier « Reproduire en 3D » du chat — le même que voirEn3D envoie)
dont le modèle validé a type === 'maison' (ModeleBatiment v1 : maison | collectif | autre). collectif / autre / aucun
dessin → non-maison.
- usageMaisonStudio.ts : + TYPE_BATIMENT_MAISON, estDessinMaison(modele), usageMaisonPourDessin(modele, usage).
- MimmozIAPage.tsx::voirEn3D : usage = usageMaisonPourDessin(dessin.modele, usageMaisonRetenu(...).usage) → rien envoyé
  pour une non-maison (complementUsageMaison(null) = {}).
- CarteHabillageProjet.tsx : crochet local useDessinDeLaConversation (projetDeLaConversation + chargerProjetEnVigueur une
  fois + EVENEMENT_PREPARATION_BASE) ; groupe rendu seulement si estDessinMaison(dessin?.modele). CSS inchangé.
TESTS — nouveau usageMaisonDessinMaison.test.ts 4/4 ; usageMaisonStudio.test.ts 6/6 (inchangé) ; styleFacadeStudio,
accueil, missionPreparation3D, vis45, vis30, vis57, integration10, vis71, vis85, projetChatR2, modeleBatimentChat verts ;
tsc 0 erreur (4 fichiers) ; copilot-chat 3 967 831 o (inchangé) ; copies Studio↔site 41 suivis, 0 écart.
Volet Studio : branche facade-pmr-4 de mimmozia-studio (commentaire d'en-tête de tests/facadePmr2Pmr.test.ts seulement).
```
