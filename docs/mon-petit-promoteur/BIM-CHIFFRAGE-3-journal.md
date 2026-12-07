# BIM-CHIFFRAGE-3 — le quantitatif du Studio arrive avec le chiffrage ; la DPGF n'oblige plus à saisir quantité et unité (03/12/2026)

Branche site : `c2-bim-chiffrage-3`, depuis `c2-bim-chiffrage-2` (9fd57cc6). Branche Studio associée : `c2-bim-chiffrage-3`
(depuis `c2-chaine-1`, ca0ed6c) — voir son journal du même nom.
Copie de travail : `/tmp/c2-bim3/front` dans la VM (clone `--shared`), supprimée à la fin. Aucune migration, aucune table,
aucun paquet ajouté, rien dans `supabase/functions/copilot-chat/**` ni dans les autres fichiers interdits
(import-plans, relire-plan, _shared/plans, _shared/mission-carte, rendu/export, pieces-jointes, CopilotMessage,
CartePlanReconnu, DocumentsProjet, docs/copies-studio, config.toml, rendus).

## 1. État des lieux (avant ce lot)
| Sujet | Où | Constat |
|---|---|---|
| Message chiffrage Studio → site | Studio `src/core/bim/canalChiffrage.ts` ; site `src/lib/bim/canalChiffrage.ts` | Canal `mimmoza-metre-v2` `{ canal, type: 'chiffrage', format: 'mimmoza-chiffrage', version: 1, etudeId, architectureId, chiffrage }` + valeur stockée (même objet sans `canal`/`type`) sous `mimmoza.chiffrage.v1.{etude,modele,dernier}`, écrite par le Studio AVANT la diffusion. **Pas de quantitatif.** |
| Chaîne côté site | `useBimConversation` → `useChiffrageModele` → `canalChiffrage` (`lireEnveloppeChiffrage`, `enregistrerChiffrage`, `ecouterChiffrage`) | Lecture sans confiance du chiffrage seul (`lectureChiffrage.ts`). |
| Quantitatif côté Studio | `src/ui/bim/commandesBim.ts` `preparer()` → `quantitatifDuProjet` | Unité, quantité, source (mesure/estime/saisi) et règle par ouvrage ; même `empreinteModele` que le chiffrage. Les non-chiffrés partent dans `nonChiffre` avec « — ligne <id> : prix à saisir ». |
| DPGF du site | `src/lib/bim/dpgf.ts` `construireDpgf(c, { quantitatif? })` | **Sait déjà lire un quantitatif** (même empreinte de modèle exigée) : lignes du quantitatif sans prix → « prix à renseigner » avec quantité/unité/source ; mais `dpgfAvecSaisies` (écran) ne lui en passait aucun → lignes « quantité et prix à renseigner », l'utilisateur saisissait quantité ET unité. |
| Nom du fichier CSV | `dpgfPresentation.nomFichierDpgf(nomProjet, date)` | Toujours appelé avec `null` → `dpgf-projet-AAAA-MM-JJ.csv`. |

## 2. Lot réalisé
### Choix du transport (pourquoi la valeur stockée et pas le message)
Le test Studio `tests/bimCommandes.test.ts` compare le message du Studio à `messageChiffrage()` du site présent à côté,
quelle que soit sa branche (`toEqual`) ; il ne peut pas être modifié. Le quantitatif voyage donc dans la **valeur stockée**
(champ additif `quantitatif`, contrat `mimmoza-quantitatif` v1 avec `format`/`version`, + `nomProjet`) ; le **message du
canal reste identique**. Le site récent :
- lit le champ quand il relit le stockage (ouverture, événement `storage`) ;
- à la réception d'un message du canal, le complète par le quantitatif rangé avec LE MÊME chiffrage (même modèle, même
  empreinte) — `completerEnveloppeDepuisStockage` ;
- un site ancien ignore le champ (il ne garde que les champs connus) : rien ne change pour lui.

### Site
1. **Lecture sans confiance** (`src/lib/bim/lectureQuantitatif.ts`, nouveau) : format/version/empreinte/listes vérifiés
   (sinon quantitatif refusé, chiffrage seul comme avant) ; par ligne : identifiant, lot connu, ouvrage, désignation,
   **unité connue**, **quantité finie ≥ 0** (≤ 1e9), **source obligatoire et connue**, règle ; ligne invalide **écartée**
   (comptée, jamais corrigée : son ouvrage reste « quantité et prix à renseigner ») ; copie nettoyée.
2. **Enveloppe** (`canalChiffrage.ts`) : `quantitatif` gardé seulement pour un chiffrage « dpgf » du même état du modèle
   (`empreinteModele` identique) ; `quantitatifEcartees` (si > 0) ; `nomProjet` (texte ≤ 120). Rangement : le
   quantitatif est gardé avec le chiffrage s'il tient sous la limite de lecture (3 Mo), sinon chiffrage seul.
   `doitRemplacerEnveloppe` : le même chiffrage qui arrive avec son quantitatif (ou le nom du projet) remplace l'actuel.
3. **DPGF** : `dpgfAvecSaisies(c, { grille, saisies, quantitatif })` passe le quantitatif à `construireDpgf` (inchangé).
4. **Écran DPGF** : sur une ligne à renseigner, la quantité et l'unité du métré s'affichent avec leur **source** et leur
   **règle** (« mesurée sur la maquette — règle : … ») et **n'ont plus de case** : seul le prix reste à saisir. Une
   quantité estimée par le métré n'est plus modifiable non plus (refus expliqué : corriger le modèle dans le Studio puis
   rechiffrer). Note en tête : « Quantités et unités des lignes à renseigner : métré de la maquette, avec leur source —
   seul le prix reste à saisir. » (+ lignes écartées s'il y en a). Sans quantitatif : écran inchangé.
5. **CSV** : `dpgf-<nom-du-projet>-AAAA-MM-JJ.csv` quand le Studio donne le nom, sinon `dpgf-projet-AAAA-MM-JJ.csv`.

## 3. Fichiers
### Nouveaux
| Fichier | Rôle |
|---|---|
| `src/lib/bim/lectureQuantitatif.ts` | `lireQuantitatifDetaille` / `lireQuantitatif` / `lireLigneQuantitatif` (lecture sans confiance, lignes invalides écartées) |
| `src/lib/bim/quantitatifChiffrage.test.ts` | 5 tests (lecture, enveloppe, transport + remplacement + taille, DPGF avec quantitatif et saisies, DPGF identique sans quantitatif) |
| `src/spaces/copilot/studio3d/bim/tableauDpgfQuantitatif.test.ts` | 3 tests (présentation, rendu react-dom/server, note et nom du CSV) |
| `docs/mon-petit-promoteur/BIM-CHIFFRAGE-3-journal.md` | ce journal |

### Modifiés — AVANT → APRÈS

**`src/lib/bim/canalChiffrage.ts`**

AVANT :
```ts
import type { Chiffrage } from './contratChiffrage.ts';
import { doitRemplacerChiffrage, lireChiffrage } from './lectureChiffrage.ts';
…
export interface EnveloppeChiffrage {
  readonly etudeId: string | null;
  readonly architectureId: string;
  readonly chiffrage: Chiffrage;
}
…
  const chiffrage = lireChiffrage(o.chiffrage);
  return chiffrage ? { etudeId: (o.etudeId as string | null | undefined) ?? null, architectureId: o.architectureId, chiffrage } : null;
…
  const actuel = lireChiffragePersistant(c, s);
  if (actuel && !doitRemplacerChiffrage(actuel.chiffrage, e.chiffrage)) return false;
  const valeur = JSON.stringify({ format: 'mimmoza-chiffrage', version: 1, etudeId: e.etudeId ?? c.etudeId, architectureId: e.architectureId, chiffrage: e.chiffrage });
…
  const traiter = (data: unknown): void => { const e = lireMessageChiffrage(data); if (e) surChiffrage(e); };
```
APRÈS :
```ts
import type { Chiffrage, Quantitatif } from './contratChiffrage.ts';
import { doitRemplacerChiffrage, lireChiffrage } from './lectureChiffrage.ts';
import { lireQuantitatifDetaille } from './lectureQuantitatif.ts';
…
export interface EnveloppeChiffrage {
  readonly etudeId: string | null;
  readonly architectureId: string;
  readonly chiffrage: Chiffrage;
  readonly quantitatif?: Quantitatif;          // C2-BIM-CHIFFRAGE-3
  readonly quantitatifEcartees?: number;       // C2-BIM-CHIFFRAGE-3 (> 0 seulement)
  readonly nomProjet?: string;                 // C2-BIM-CHIFFRAGE-3
}
function lireComplements(o, chiffrage) { … quantitatif si chiffrage.niveau === 'dpgf' et lecture OK et même empreinteModele ; nomProjet texte 1-120 … }
…
  const chiffrage = lireChiffrage(o.chiffrage);
  return chiffrage ? { etudeId: …, architectureId: o.architectureId, chiffrage, ...lireComplements(o, chiffrage) } : null;
…
export function completerEnveloppeDepuisStockage(e, s) { … quantitatif rangé avec le MÊME chiffrage (modèle, étude, dernier ; même empreinte) … }
export function doitRemplacerEnveloppe(actuel, recu): boolean { … nouveau chiffrage, ou même empreinte qui apporte quantitatif / nomProjet … }
…
  const actuel = lireChiffragePersistant(c, s);
  if (actuel && !doitRemplacerEnveloppe(actuel, e)) return false;
  const base = { format: 'mimmoza-chiffrage', version: 1, etudeId: e.etudeId ?? c.etudeId, architectureId: e.architectureId, chiffrage: e.chiffrage, ...(e.nomProjet ? { nomProjet: e.nomProjet } : {}) };
  const avecQ = e.quantitatif ? JSON.stringify({ ...base, quantitatif: e.quantitatif }) : null;
  const valeur = avecQ && avecQ.length < MAX_OCTETS ? avecQ : JSON.stringify(base);
…
  const traiter = (data: unknown): void => { const e = lireMessageChiffrage(data); if (e) surChiffrage(completerEnveloppeDepuisStockage(e, env.stockage)); };
```
(`messageChiffrage` inchangé. + 4 lignes d'en-tête.)

**`src/lib/bim/useChiffrageModele.ts`**

AVANT :
```ts
  EVENEMENT_MODE_TRAVAUX, lireChiffragePersistant, lireModeTravaux, type EnveloppeChiffrage, type SourceTravauxChoisie,
} from './canalChiffrage.ts';
import { coutTravauxDepuisChiffrage, type CoutTravauxModele } from './chiffrageVersBilan.ts';
import { doitRemplacerChiffrage } from './lectureChiffrage.ts';
…
      setEtat((prev) => (prev.cle !== cle || (prev.enveloppe && !doitRemplacerChiffrage(prev.enveloppe.chiffrage, e.chiffrage)) ? prev : { ...prev, enveloppe: e }));
```
APRÈS :
```ts
  EVENEMENT_MODE_TRAVAUX, lireChiffragePersistant, lireModeTravaux, type EnveloppeChiffrage, type SourceTravauxChoisie,
  doitRemplacerEnveloppe,
} from './canalChiffrage.ts';
import { coutTravauxDepuisChiffrage, type CoutTravauxModele } from './chiffrageVersBilan.ts';
…
      // C2-BIM-CHIFFRAGE-3 : le même chiffrage qui arrive avec son quantitatif remplace aussi l'actuel.
      setEtat((prev) => (prev.cle !== cle || (prev.enveloppe && !doitRemplacerEnveloppe(prev.enveloppe, e)) ? prev : { ...prev, enveloppe: e }));
```

**`src/lib/bim/saisiesDpgf.ts`**

AVANT :
```ts
import type { Chiffrage, Unite } from './contratChiffrage.ts';
…
    if (champ === 'quantite' && ligne.sourceQuantite === 'mesure' && ligne.quantite !== null) {
      return { ok: false, erreur: `la quantité de la ligne ${nom} est mesurée sur la maquette : elle ne se change pas ici` };
    }
…
export function dpgfAvecSaisies(c: Chiffrage, o: { grille?: readonly PrixGrilleSource[] | null; saisies?: SaisiesDpgf | null } = {}): DpgfAvecSaisies {
  const base = construireDpgf(c, { grille: o.grille ?? null });
…
  return { dpgf: construireDpgf(c, { grille: o.grille ?? null, saisies: appliquees }), orphelines };
```
APRÈS :
```ts
import type { Chiffrage, Quantitatif, Unite } from './contratChiffrage.ts';
…
    if (champ === 'quantite' && ligne.sourceQuantite === 'mesure' && ligne.quantite !== null) { … inchangé … }
    // C2-BIM-CHIFFRAGE-3 : une quantité ESTIMÉE par le métré de la maquette ne se change pas ici non plus.
    if (champ === 'quantite' && ligne.sourceQuantite === 'estime' && ligne.quantite !== null && saisies[ligne.id]?.quantite === undefined) {
      return { ok: false, erreur: `la quantité de la ligne ${nom} vient du métré de la maquette (estimée, règle dite) : elle ne se change pas ici — corrigez le modèle dans le Studio puis rechiffrez` };
    }
…
export function dpgfAvecSaisies(c: Chiffrage, o: { grille?: …; saisies?: …; quantitatif?: Quantitatif | null } = {}): DpgfAvecSaisies {
  const q = o.quantitatif ?? null;
  const base = construireDpgf(c, { grille: o.grille ?? null, quantitatif: q });
…
  return { dpgf: construireDpgf(c, { grille: o.grille ?? null, saisies: appliquees, quantitatif: q }), orphelines };
```

**`src/spaces/copilot/studio3d/bim/dpgfPresentation.ts`**

AVANT :
```ts
  readonly champs: { readonly prix: boolean; readonly quantite: boolean; readonly unite: boolean };
}
…
      quantite: saisissable && !(l.sourceQuantite === 'mesure' && l.quantite !== null && s?.quantite === undefined),
      unite: saisissable && (l.unite === null || s?.unite !== undefined),
    },
  };
```
APRÈS :
```ts
  readonly champs: { readonly prix: boolean; readonly quantite: boolean; readonly unite: boolean };
  /** C2-BIM-CHIFFRAGE-3 : règle de calcul de la quantité venue du métré, sur une ligne à renseigner (sinon null). */
  readonly regleQuantite: string | null;
}
const quantiteDuModele = (l, s) => (l.sourceQuantite === 'mesure' || l.sourceQuantite === 'estime') && l.quantite !== null && s?.quantite === undefined;
…
      quantite: saisissable && !quantiteDuModele(l, s),
      unite: saisissable && (l.unite === null || s?.unite !== undefined),
    },
    regleQuantite: l.statut !== 'chiffree' && quantiteDuModele(l, s) && l.regle ? l.regle : null,
  };
…
export function noteQuantitatif(recu: boolean, ecartees = 0): string | null { … }   // nouveau
```

**`src/spaces/copilot/studio3d/bim/TableauDpgf.tsx`**

AVANT :
```tsx
  readonly onVoirLot?: (code: VueLotDpgf['code']) => void;
}
export function TableauDpgf({ dpgf, saisies, orphelines = 0, onSaisir, onTelecharger, lotsOuverts, onVoirLot }: TableauDpgfProps) {
…
    {orphelines > 0 && <p className="mzbim__note">…
…
        <br /><span className="mzbim__sous">{l.origineQuantite}</span>
```
APRÈS :
```tsx
  readonly onVoirLot?: (code: VueLotDpgf['code']) => void;
  readonly noteQuantitatif?: string | null;
}
export function TableauDpgf({ dpgf, saisies, orphelines = 0, onSaisir, onTelecharger, lotsOuverts, onVoirLot, noteQuantitatif = null }: TableauDpgfProps) {
…
    {noteQuantitatif && <p className="mzbim__note">{noteQuantitatif}</p>}
    {orphelines > 0 && <p className="mzbim__note">…
…
        <br /><span className="mzbim__sous">{l.origineQuantite}{l.regleQuantite ? ` — règle : ${l.regleQuantite}` : ''}</span>
```

**`src/spaces/copilot/studio3d/bim/EcranBimCout.tsx`**

AVANT :
```tsx
import { dateDuJour, nomFichierDpgf, selectionDpgf } from './dpgfPresentation';
…
  const dpgfEtat = useMemo(() => (chiffrage ? dpgfAvecSaisies(chiffrage, { grille: grille?.grille ?? null, saisies }) : null), [chiffrage, grille, saisies]);
…
    const a = document.createElement('a'); a.href = url; a.download = nomFichierDpgf(null, dateDuJour()); a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }, [dpgf]);
…
        {dpgf && <TableauDpgf … onVoirLot={(code) => ouvrirMaquette([code])} />}
```
APRÈS :
```tsx
import { dateDuJour, nomFichierDpgf, noteQuantitatif, selectionDpgf } from './dpgfPresentation';
…
  const quantitatif = bim.enveloppe?.quantitatif ?? null;
  const nomProjet = bim.enveloppe?.nomProjet ?? null;
  const dpgfEtat = useMemo(() => (chiffrage ? dpgfAvecSaisies(chiffrage, { grille: grille?.grille ?? null, saisies, quantitatif }) : null), [chiffrage, grille, saisies, quantitatif]);
…
    const a = document.createElement('a'); a.href = url; a.download = nomFichierDpgf(nomProjet, dateDuJour()); a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }, [dpgf, nomProjet]);
…
        {dpgf && <TableauDpgf … onVoirLot={(code) => ouvrirMaquette([code])} noteQuantitatif={noteQuantitatif(!!quantitatif, bim.enveloppe?.quantitatifEcartees ?? 0)} />}
```

## 4. Tests (VM Linux, Node 22.23 ; node_modules du dépôt par lien hors dépôt ; esbuild Linux hors dépôt via `ESBUILD_MODULE`)
- `node --test src/lib/bim/quantitatifChiffrage.test.ts` → **5/5**
- `node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/studio3d/bim/tableauDpgfQuantitatif.test.ts` → **3/3**
- `src/lib/bim/*.test.ts` + `studio3d/bim/*.test.ts` + `visionneuseIfc/*.test.ts` → **102/102**
- **Suite `npm test`** (205 fichiers, lancés un par un faute de durée d'appel suffisante dans la VM) : **198 fichiers
  exécutés, 1 432 tests : 1 425 réussis, 0 échec, 7 ignorés**. **7 fichiers non exécutés dans la VM** (chacun > 15 s à
  cause du chargement de node_modules par le dossier monté) : `agent/conception/conceptionLogique`,
  `agent/rapport/chiffrageBilanChat`, `agent/rapport/rapportExport`, `exports/responseExport`, `rendu/export/etudeMarche`,
  `studio3d/implantationLimite`, `studio3d/vis18bParcours`. Leur graphe d'imports (esbuild) ne contient **aucun** fichier
  modifié par ce lot ; ils passaient sur `c2-bim-chiffrage-2`. À relancer sous Windows avec `npm test` (§ 5).
- Typage `tsc --strict` (configuration de l'app) : **0 erreur** sur `lectureQuantitatif.ts`, `canalChiffrage.ts`,
  `useChiffrageModele.ts`, `saisiesDpgf.ts`, `dpgfPresentation.ts`, `TableauDpgf.tsx` et les deux tests.
  `EcranBimCout.tsx` n'a pas pu être typé dans le temps d'un appel (il tire tout le chat) : changement de 6 lignes, à
  vérifier par `npx tsc -p tsconfig.app.json` sous Windows.
- Côté Studio, le test `bimCommandes` « chiffrage réel du Studio lu et accepté par le site » passe contre le site
  `c2-bim-chiffrage-2` (site SANS ce lot) : un site ancien continue de fonctionner.
- Aucun test existant modifié.

Ce que prouvent les tests : lignes invalides écartées une à une (unité « pouce », quantité texte, négative, infinie,
source absente ou inconnue, lot 99, doublon) et comptées ; champs hors contrat retirés ; quantitatif ignoré pour un autre
état du modèle, un chiffrage « par lot » ou un quantitatif abîmé (chiffrage seul, comme avant) ; ancienne enveloppe :
mêmes clés qu'avant ; message du canal : mêmes clés ; message reçu complété par la valeur rangée par le Studio (pas pour
une autre empreinte) ; remplacement à empreinte égale quand le quantitatif arrive ; quantitatif trop gros → chiffrage
rangé seul et lisible ; DPGF : robinet 12 U « mesurée », gazon 37,5 m² « estimée », prix et montant vides, total
600 000 € (aucun prix inventé) ; ascenseur absent du métré → « quantité et prix à renseigner » ; quantité/unité du métré
refusées à la saisie, prix accepté et daté → 1 026 € et 450 €, total 601 476 € (calculé à la main) ; CSV sans 0 ;
sans quantitatif → DPGF strictement identique ; rendu : une seule case (prix) sur la ligne du métré, « mesurée sur la
maquette — règle : un par radiateur compté », note affichée ; sans quantitatif, cases quantité/unité comme avant ;
CSV `dpgf-residence-les-erables-2026-12-03.csv` ; jamais « conforme ».

## 5. Vérifier sous Windows (PowerShell)
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -2 c2-bim-chiffrage-3
git diff --stat c2-bim-chiffrage-2 c2-bim-chiffrage-3

# Tests dans un worktree temporaire (le dossier du dépôt n'est pas touché)
git worktree add $env:TEMP\wt-bim3-site c2-bim-chiffrage-3
cmd /c mklink /J $env:TEMP\wt-bim3-site\node_modules C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
cd $env:TEMP\wt-bim3-site
node --import ./scripts/crochets-tests.mjs --test src/lib/bim/quantitatifChiffrage.test.ts src/spaces/copilot/studio3d/bim/tableauDpgfQuantitatif.test.ts src/lib/bim/saisiesDpgf.test.ts src/spaces/copilot/studio3d/bim/tableauDpgf.test.ts src/lib/bim/lectureChiffrage.test.ts src/lib/bim/dpgf.test.ts
npm test
npx tsc --noEmit -p tsconfig.app.json

# Voir l'écran (même worktree) : copier les variables d'environnement puis lancer
Copy-Item C:\Users\maigr\Dev\mimmoza-front-v2\.env* . -ErrorAction SilentlyContinue
npm run dev
# → Studio (branche c2-bim-chiffrage-3) : chiffrer en DPGF ; site : Espace 3D → « BIM & coût des travaux » → « DPGF détaillée ».
#   Les lignes sans prix montrent quantité, unité et « mesurée sur la maquette — règle : … », avec une seule case : le prix.

# Retrait (après Ctrl+C)
cd C:\Users\maigr\Dev\mimmoza-front-v2
cmd /c rmdir $env:TEMP\wt-bim3-site\node_modules
git worktree remove --force $env:TEMP\wt-bim3-site
git worktree prune
```
(`rmdir` sur la jonction retire seulement le lien, pas le node_modules d'origine.)

## 6. Branchement du contexte bilan dans le chat (copilot-chat — NON modifié, décrit seulement)
Inchangé depuis BIM-CHIFFRAGE-1/2, mais la DPGF transmise est désormais plus complète :
1. Côté front (au moment d'envoyer une requête au chat) : calculer la MÊME DPGF que l'écran —
   `dpgfAvecSaisies(chiffrage, { grille, saisies: lireSaisiesDpgf(localStorage, architectureId), quantitatif: enveloppe.quantitatif ?? null })`
   (l'enveloppe vient de `useBimConversation(conversationId).enveloppe`) — puis `lotsTravauxDepuisDpgf(dpgf)`,
   `sourceDpgf(dpgf)` et `dpgf.aleas.taux` (`src/lib/bim/dpgfVersBilan.ts`), et les joindre au contexte de la requête
   (par exemple `contexte.travauxDpgf = { lots, source, aleasTaux, lignesARenseigner: dpgf.lignesARenseigner, complet: dpgf.complet }`).
2. Côté fonction (`supabase/functions/copilot-chat/agent/projet-contexte.ts`, appel `bilanProgramme`, et
   `supabase/functions/_shared/finance/chatBilan.ts`) : passer `travauxParLot: { lots, source }` et `taux.aleasPct`
   **depuis ce contexte**, jamais depuis l'entrée d'outil du modèle ; `provenances.travauxParLot = 'outil'`.
3. La carte du chat dit « n ligne(s) à renseigner dans la DPGF : total partiel » tant que `complet` est faux, et propose
   « Ouvrir la DPGF » (`demanderOuvertureBim(…, 'maquette')`). Grâce à ce lot, ces lignes n'attendent plus que leur PRIX.

## 7. Ce qui reste
1. Les 7 fichiers de test lents à relancer sous Windows (`npm test`), et `tsc` sur `EcranBimCout.tsx`.
2. Branchement du chat (§ 6), dans copilot-chat (fichiers d'un autre périmètre).
3. Les saisies de prix restent dans le navigateur (pas de partage entre postes) — un stockage serveur demanderait une
   table : hors de ce lot.
4. Le nom du projet est celui du modèle du Studio (« Projet architectural » s'il n'a pas été renommé).

## 8. Récapitulatif pour Codex
```
Projet Mimmoza — site mimmoza-front-v2. Branche c2-bim-chiffrage-3 créée depuis c2-bim-chiffrage-2 (9fd57cc6).
Studio associé : mimmozia-studio, branche c2-bim-chiffrage-3 depuis c2-chaine-1 (ca0ed6c).
Objet : le quantitatif (ouvrage, unité, quantité, source de la quantité, règle) arrive du Studio avec le chiffrage ; dans
la DPGF du site, les lignes sans prix ont leur quantité et leur unité du métré, affichées avec leur source et sans case :
seul le prix reste à saisir. Sans quantitatif : comportement inchangé. Jamais de prix inventé, jamais « conforme ».

Transport : le Studio range dans la valeur stockée mimmoza.chiffrage.v1.{modele,etude,dernier} un champ additif
`quantitatif` (contrat mimmoza-quantitatif v1) + `nomProjet`, AVANT de diffuser le message du canal mimmoza-metre-v2,
qui reste identique (test Studio bimCommandes « format EXACT du site »). Un site ancien ignore le champ.

Nouveau : src/lib/bim/lectureQuantitatif.ts — lireQuantitatifDetaille(v) → { ok, quantitatif, ecartees[] } | { ok:false,
motif } : format/version/empreinte vérifiés ; par ligne lot connu, unité connue, quantité finie ≥ 0, source obligatoire
et connue ; lignes invalides écartées et comptées ; copie nettoyée.
Modifiés :
- src/lib/bim/canalChiffrage.ts : EnveloppeChiffrage + quantitatif?, quantitatifEcartees?, nomProjet? ;
  lireEnveloppeChiffrage garde le quantitatif seulement si chiffrage.niveau === 'dpgf' et même empreinteModele ;
  completerEnveloppeDepuisStockage(e, s) (message du canal complété par la valeur rangée, même empreinte) appelé dans
  ecouterChiffrage ; doitRemplacerEnveloppe(actuel, recu) ; enregistrerChiffrage range le quantitatif s'il tient
  (< 3 Mo), sinon chiffrage seul. messageChiffrage inchangé.
- src/lib/bim/useChiffrageModele.ts : remplacement par doitRemplacerEnveloppe.
- src/lib/bim/saisiesDpgf.ts : dpgfAvecSaisies(c, { grille, saisies, quantitatif }) → construireDpgf(…, { quantitatif }) ;
  saisirDpgf refuse aussi la quantité ESTIMÉE par le métré (en plus de la mesurée).
- src/spaces/copilot/studio3d/bim/dpgfPresentation.ts : champs.quantite faux si la quantité vient du métré (mesure ou
  estime) ; regleQuantite ; noteQuantitatif(recu, ecartees).
- src/spaces/copilot/studio3d/bim/TableauDpgf.tsx : prop noteQuantitatif ; règle affichée sous l'origine de la quantité.
- src/spaces/copilot/studio3d/bim/EcranBimCout.tsx : passe bim.enveloppe.quantitatif à dpgfAvecSaisies, note,
  nomFichierDpgf(bim.enveloppe.nomProjet, date).
Tests : src/lib/bim/quantitatifChiffrage.test.ts (5/5), src/spaces/copilot/studio3d/bim/tableauDpgfQuantitatif.test.ts
(3/3) ; npm test : 198 fichiers exécutés dans la VM, 1 425 réussis, 0 échec, 7 ignorés ; 7 fichiers lents non exécutés
(aucun n'importe un fichier modifié) → relancer npm test sous Windows. Aucun test existant modifié, aucune migration,
rien dans copilot-chat (branchement décrit § 6 du journal). Pas de push.
```
