# SECOND-BILAN-RECALC-1 — journal (11/12/2026)

Agent SECOND-BILAN-RECALC-1. Branche `second-bilan-recalc-1`, créée depuis `bilan-second-prix-1` (bd497909). C'est une
PROPOSITION : pas de push, aucun déploiement, aucune migration, aucune dépense, aucun appel à l'API Anthropic, au chat de
production ni à la base, aucun outil MCP Supabase. Dossier principal du site laissé sur `main`. Aucun fichier interdit
touché (configurateur, `RapportMission`, `filmMission.ts`, `mission-film.ts`, sélection du devis, `_shared/urbanisme/**`,
`_shared/billing/**`). Fichiers de production modifiés : **`_shared/mission-file/dossierMoteur.ts`, `tranche.ts`,
`point.ts`** seulement.

Décision appliquée : **D-BSP-3** (BILAN-SECOND-PRIX-1), option recommandée — quand M13 est livré APRÈS M07 (M13 attendait
une réponse de l'utilisateur), le second bilan, refusé faute de prix à la finalisation de M07, est **recalculé
automatiquement, une seule fois**, sans nouveau débit, sans remplacer le bilan de M13. Nouveau bloc « Second bilan
(recalculé) » avec la date et la source du prix ; bouton « Retenir ce bilan » toujours offert. Même interrupteur
**`COPILOT_SECOND_BILAN_PRIX_M13=actif`** (éteint par défaut).

| Commit | Contenu |
|---|---|
| `ced611a2` | code (`dossierMoteur.ts`, `tranche.ts`, `point.ts`) + 6 tests (`secondBilanRecalc.test.ts`) |
| (ce commit) | ce journal |

Aucun golden modifié (registre-golden 17/17, mission-carte-golden 11/11, urbanisme-golden 11/11 sans régénération) ;
`eteint-avant.json` (film-mission-1 et mission-m06-1) passent SANS modification : pas de commit « GOLDEN À VALIDER PAR
ALBÉ ». Aucune assertion existante modifiée.

## 1. Le cas traité

Tranche 1 (chat) : M01 à M06 livrés, M07 déposé dans la file du moteur, **M13 pose une question** (prix de vente ; ou
terrain déjà bâti) → mission « en attente de votre réponse ». Le moteur finit pendant l'attente. Tranche 2 (réponse) :
dans l'ordre du devis, **M07 est finalisé AVANT M13** → second bilan refusé (« aucun prix de vente du neuf … ») ; puis M13
est livré avec son prix. Avant ce lot : rien de plus, le second bilan restait refusé.

## 2. Changements (AVANT / APRÈS)

### 2.1 `supabase/functions/_shared/mission-file/point.ts` — marque de recalcul (`SuiviModuleFile`)

AVANT
```ts
  resultat?: ResultatModule | null;
}
```
APRÈS
```ts
  resultat?: ResultatModule | null;
  /**
   * SECOND-BILAN-RECALC-1 (interrupteur COPILOT_SECOND_BILAN_PRIX_M13 ; éteint : jamais posé) : complément recalculé
   * APRÈS la livraison du module (second bilan de M07 à l'arrivée de M13). Posé une seule fois : sa présence interdit
   * tout nouveau recalcul, même après une coupure et une reprise.
   */
  recalcul?: { readonly le: string; readonly declencheur: string } | null;
}
```

### 2.2 `supabase/functions/_shared/mission-file/tranche.ts`

**Import**

AVANT
```ts
import type { CodeModule } from '../billing/catalogue.ts';
import type { ValidationMission } from '../mission-carte/configurateur.ts';
```
APRÈS
```ts
import type { CodeModule } from '../billing/catalogue.ts';
import type { Bloc } from '../conversation/blocs.ts';
import type { ValidationMission } from '../mission-carte/configurateur.ts';
```

**`ExecuteurLong` : méthode facultative `recalculer` + type `ComplementRecalcule`**

AVANT
```ts
  abandonner?(travailId: string, raison: string): Promise<boolean>;
}
```
APRÈS
```ts
  abandonner?(travailId: string, raison: string): Promise<boolean>;
  /** SECOND-BILAN-RECALC-1 — facultatif (absent : rien ne change). Appelé en fin de tranche pour un module LONG déjà
   *  LIVRÉ, tant que le point ne porte pas sa marque `recalcul`. Rend null s'il n'y a rien à recalculer. Ne touche
   *  jamais à la facturation. */
  recalculer?(r: { readonly resultat: ResultatModule; readonly travailId: string | null; readonly livres: ReadonlyMap<CodeModule, ResultatModule> }): Promise<ComplementRecalcule | null>;
}

export interface ComplementRecalcule {
  readonly blocs: Bloc[];
  readonly donnees: Readonly<Record<string, unknown>>;   // ajoutées aux données du module (clés nouvelles)
  readonly le: string;
  readonly declencheur: CodeModule;                       // M13
  readonly journal: string;
}
```

**Nouvelle fonction `recalculsApresLivraison` (avant `const heures = …`)**

AVANT : rien.

APRÈS
```ts
async function recalculsApresLivraison(p: ParametresTranche): Promise<void> {
  for (const l of p.point.devis.lignes) {
    const long = p.longs?.[l.code];
    if (!long?.recalculer || !estLivre(p.port, l.code)) continue;
    const s = p.point.modules[l.code];
    if (!s?.resultat || s.recalcul) continue;                        // marque posée : jamais deux fois
    const livres = new Map<CodeModule, ResultatModule>();
    for (const x of p.point.devis.lignes) {
      const r = p.point.modules[x.code]?.resultat;
      if (r && estLivre(p.port, x.code)) livres.set(x.code, r);
    }
    try {
      const c = await long.recalculer({ resultat: s.resultat, travailId: s.travail?.id ?? null, livres });
      if (!c) continue;
      s.resultat = { ...s.resultat, donnees: { ...(s.resultat.donnees ?? {}), ...c.donnees } };
      s.recalcul = { le: c.le, declencheur: c.declencheur };
      p.point.emissions.push({ code: l.code, blocs: c.blocs, partiel: false });
      noter(p.point, [c.journal]);
    } catch (e) {
      noter(p.point, [`${l.code} : recalcul impossible (…) ; résultat livré inchangé`]);
    }
  }
}
```

**Fin de `avancerTranche`**

AVANT
```ts
  noter(p.point, [`tranche ${p.point.tranches} (${new Date(debut).toISOString()})`, ...rapport.journal]);
  await sauver();
```
APRÈS
```ts
  noter(p.point, [`tranche ${p.point.tranches} (${new Date(debut).toISOString()})`, ...rapport.journal]);
  await recalculsApresLivraison(p);
  await sauver();
```
Émission, données et marque sont écrites par LA MÊME sauvegarde de fin de tranche : coupure avant elle → la tranche
suivante refait le même calcul (rien n'avait été écrit dans le point) → une seule émission ; après elle → la marque
interdit tout nouveau calcul. Aucune opération du port de facturation n'est appelée.

### 2.3 `supabase/functions/_shared/mission-file/dossierMoteur.ts`

**Imports**

AVANT
```ts
import { PanneModule, type ContexteExecution, type ResultatModule } from '../mission-carte/execution.ts';
…
import type { EtatTravail, ExecuteurLong } from './tranche.ts';
```
APRÈS
```ts
import { PanneModule, type ContexteExecution, type ResultatModule } from '../mission-carte/execution.ts';
import type { CodeModule } from '../billing/catalogue.ts';
…
import type { ComplementRecalcule, EtatTravail, ExecuteurLong } from './tranche.ts';
```

**Nouveau, après `const eur = …`** : `RecalculSecondBilan { le, declencheur: 'M13' }` et `dateRecalcul(iso)` →
« 10/12/2026 à 14:02 UTC » (UTC, jamais l'heure locale du serveur ; date illisible → « date non transmise »).

**`blocsSecondBilan` — option facultative `recalcul`** (absente : chaînes d'avant, à l'octet près)

AVANT
```ts
export function blocsSecondBilan(b, o: { …; prixVente?: PrixRetenuM13 | null }): Bloc[] {
    titre: 'Second bilan — travaux chiffrés par la DPGF du moteur (à retenir d’un clic)',
    avertissements: [
      `Charge foncière admissible : …`,
      'Le bilan de M13 reste celui de la mission tant que vous ne retenez pas celui-ci.',
  …
    '### Second bilan : avec la DPGF du service moteur',
    o.resume ? `Dossier projet du moteur : ${o.resume}` : '',
  …
    { type: 'texte', markdown: md.slice(0, 12_000), resume: `Second bilan avec la DPGF du moteur : charge foncière …` },
```
APRÈS
```ts
export function blocsSecondBilan(b, o: { …; prixVente?: PrixRetenuM13 | null; recalcul?: RecalculSecondBilan | null }): Bloc[] {
    titre: o.recalcul ? 'Second bilan (recalculé) — travaux chiffrés par la DPGF du moteur (à retenir d’un clic)' : 'Second bilan — travaux chiffrés par la DPGF du moteur (à retenir d’un clic)',
    avertissements: [
      `Charge foncière admissible : …`,
      ...(o.recalcul ? [`Recalculé le ${dateRecalcul(o.recalcul.le)}, à la livraison du bilan de M13 (prix de vente connu après la DPGF) ; aucun nouveau débit.`] : []),
      'Le bilan de M13 reste celui de la mission tant que vous ne retenez pas celui-ci.',
  …
    o.recalcul ? '### Second bilan (recalculé) : avec la DPGF du service moteur' : '### Second bilan : avec la DPGF du service moteur',
    o.recalcul ? `_Recalculé le ${dateRecalcul(o.recalcul.le)}, à la livraison du bilan de M13 : le premier calcul, fait à la livraison de la DPGF, avait été refusé faute de prix de vente. Même DPGF du moteur, aucun nouveau débit._` : '',
    o.resume ? `Dossier projet du moteur : ${o.resume}` : '',
  …
    { type: 'texte', markdown: md.slice(0, 12_000), resume: `Second bilan${o.recalcul ? ' (recalculé)' : ''} avec la DPGF du moteur : charge foncière …` },
```
Le bloc `action` (bouton « Retenir ce bilan », `retenir_bilan: 'dpgf_moteur'`) est inchangé : il reste offert.

**`executeurDossierProjet` — `recalculer`, présent SEULEMENT interrupteur allumé**

AVANT
```ts
  let dernierTravail: string | null = null;
  return {
    async enfiler(c: ContexteExecution) {
```
APRÈS
```ts
  let dernierTravail: string | null = null;
  const recalculer = async (x): Promise<ComplementRecalcule | null> => {
    if (!secondBilanPrixM13Actif(a.lire)) return null;
    const d = (x.resultat.donnees ?? {}) as Record<string, unknown>;
    // Seulement un second bilan REFUSÉ, jamais déjà recalculé (double garde avec la marque du point).
    if (d.second_bilan !== null || !Array.isArray(d.second_bilan_refus) || 'second_bilan_recalcule' in d || !x.travailId) return null;
    const sorties = sortiesDepuisLivres(x.livres);
    const prixM13 = prixRetenuParM13(sorties);
    if (!prixM13) return null;          // M13 non livré (attente, « je ne sais pas », remboursé) ou sans prix : refus d'avant
    const t = await port.lire(x.travailId);                     // même travail du moteur, relu (propriétaire seulement)
    if (!t || t.statut !== 'termine' || !t.resultat) return null;
    const r = retourMoteurDossierProjet(t.resultat, `moteur:${x.travailId}#chiffrage.totalHT`);
    if ('erreur' in r) return null;
    const b = bilanAvecDpgfMoteur(sortiesAvecPrixM13(sorties, prixM13), r.retour);
    if (!b.applique) return null;
    const le = new Date(a.horloge()).toISOString();
    const cg = urbaChiffresActifFond(a.lire) ? controleGabaritMoteur(sorties, t.resultat) : null;
    const blocs = blocsSecondBilan(b, { …mêmes options que finaliser…, prixVente: prixM13, recalcul: { le, declencheur: 'M13' } });
    // Le clic « Retenir ce bilan » lit le pont : il retient le second bilan recalculé (jamais automatiquement).
    const pont = await lirePont(a.db, a.identite);
    await ecrirePont(a.db, a.identite, { ...pont, secondBilan: { travailId: x.travailId, resultatEur: b.apres.resultatEur, chargeFonciereEur: b.apres.chargeFonciereEur, le } });
    return {
      blocs, le, declencheur: 'M13',
      donnees: { second_bilan_recalcule: { charge_fonciere_eur, resultat_eur, retenu: false, recalcule_le: le, declencheur: 'M13',
                                           prix_vente: { eur_m2, base, origine, millesime, source } } },
      journal: `M07 : second bilan recalculé à la livraison de M13 (prix ${prixM13.origine}), sans débit`,
    };
  };
  return {
    ...(secondBilanPrixM13Actif(a.lire) ? { recalculer } : {}),
    async enfiler(c: ContexteExecution) {
```
Les données d'origine de M07 (`second_bilan: null`, `second_bilan_refus`) sont gardées ; `second_bilan_recalcule` s'y
ajoute. Interrupteur éteint : l'objet rendu est celui d'avant (pas de `recalculer`), la boucle de fin de tranche ne fait
rien, le point de reprise est identique à l'octet près.

## 3. Résultat sur Ascain AP0350 (interrupteur allumé, tâche de fond, moteur SIMULÉ)

| Réponse à la question de M13 | Second bilan à M07 | Après la livraison de M13 |
|---|---|---|
| repli ECLN 64 (4 804 €/m² TTC, millésime du fichier SDES) | refusé (motif d'avant) | **recalculé** : charge foncière 167 076 € (M13) → **315 773 €** (DPGF) |
| prix saisi 5 200 €/m² HT (valeur SIMULÉE) | refusé (motif d'avant) | **recalculé** : → **1 214 937 €** |
| « je ne sais pas » / M13 remboursé (SIMULÉ) | refusé (motif d'avant) | **aucun recalcul**, refus inchangé |

Chiffres identiques à ceux de BILAN-SECOND-PRIX-1 (où M13 était livré avant M07). Bloc affiché : « Second bilan
(recalculé) — … », avertissement « Recalculé le 10/12/2026 à 14:02 UTC, à la livraison du bilan de M13 (prix de vente
connu après la DPGF) ; aucun nouveau débit. », source du prix, table, bouton « Retenir ce bilan ».

## 4. Tests

Lancés dans une copie (`git clone --shared` + sparse-checkout, `node_modules` en lien), un fichier par appel :
`node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test <fichier>`.

**Nouveau** `_shared/mission-file/secondBilanRecalc.test.ts` — **6/6**. Chaîne de BILAN-SECOND-PRIX-1 (M01, M03, M04, M06
réels figés ; M05 réel SANS vente neuve ; M13 VRAI exécutant ; M07 VRAI exécutant + moteur SIMULÉ). M13 pose une question
à la tranche 1 ; le moteur finit ; tranche 2 = réponse ; puis une tranche DE PLUS sur le point final.
1. **ECLN** (question SIMULÉE : champ et texte réels de la question « terrain déjà bâti », puis VRAI préalable avec repli
   ECLN) : éteint = refus, 1 émission de M07, aucune marque, pont sans second bilan ; allumé = refus identique à M07 puis
   **une** émission « Second bilan (recalculé) » (blocs valides : synthèse, texte, action), marque `{ le, declencheur: 'M13' }`,
   315 773 €, pont `secondBilan` à jour, `bilanRetenu` absent ; tranche de plus : rien ne change ; **opérations de
   facturation identiques allumé / éteint** (un débit par module, solde identique).
2. **Prix saisi** (VRAIE question du prix, réponse 5 200 € HT simulée) : mêmes vérifications, 1 214 937 €, source
   « saisi par l’utilisateur, non vérifié ».
3. **Coupure** : la sauvegarde qui porte la marque échoue (coupure simulée), reprise par une nouvelle tranche : recalcul
   refait une seule fois (2 émissions de M07 au total, 1 ligne de journal), mêmes chiffres, opérations de facturation
   identiques au cas sans coupure.
4. **« je ne sais pas »** (SIMULÉ) et 5. **M13 remboursé** (panne SIMULÉE) : aucun recalcul ; M07, émissions et opérations
   identiques allumé / éteint ; refus motivé gardé.
6. `recalculer` : rien si second bilan déjà calculé, déjà recalculé, sans travail, M13 non livré, travail introuvable ;
   `dateRecalcul` d'une date illisible.

Contrôle : avec l'appel `recalculsApresLivraison` retiré, 3 de ces tests échouent (les tests voient le recalcul).

**Existants, SANS modification, tous verts** : mission-file `bilanSecondPrix` 6, `filmMissionEteint` 2
(**`eteint-avant.json` à l'octet près**), `filmMission` 11, `missionM07` 6, `parcoursIntegration` 5, `parcoursIntegration2` 4,
`tranche` 6, `fond` 3, `identite` 3 ; projet `pontMission` 8 ; moteur `fileMoteur` 4, `fileMoteurServeur` 3 ; rendu
`tests/fileStudioServeur` 7 ; billing `catalogue-table` 10, `grille-2026-12-b` 7 (+4 sautés), `grille-film` 2,
`grille-m07` 3, `integration14-packs` 3, `mission` 21, `tarifsFonctionnalites` 4 ; mission-carte `configurateur` 7,
`execution` 8, `parcelleCadastrale` 10, `port-supabase` 10 ; agent `mission` 48, `mission-carte` 5, `-documents` 9 (+4
sautés), `-interrupteur` 3, `-reel` 8, `-tick` 2, `mission-fond` 6, `mission-film` 6, `mission-m06-1` 11
(**`eteint-avant.json` de mission-m06-1**), `mission-m07` 5, `parcours-integration-1` 4, `-2` 6, `-3` 4,
`parcours-mission-1` 14, `banque-declenchement-1` 14, `-phase2` 13, `-phase3` 10, `branchements-chat-1-chaine` 12,
`branchements-chat-2` 6 ; front `rendu/configurateur` 6, `rendu/configurateurPrix` 3 ; **goldens** `registre-golden` 17,
`mission-carte-golden` 11, `urbanisme-golden` 11.

**`taille-deploiement` 5/5** : copie déployée de copilot-chat **3 591 268 → 3 594 911 octets** (+3 643 ; 253 fichiers),
sous 4 000 000.

**tsc `--strict --noEmit`** (options de `copilot-chat/__outils__/tsc/tsconfig.index.json`) : ciblé sur `dossierMoteur.ts`,
`tranche.ts`, `point.ts`, `secondBilanRecalc.test.ts`, `bilanSecondPrix.test.ts` et tout ce qu'ils importent : **0 erreur**
(configuration temporaire, non commitée) ; `tsconfig.index.json` (copilot-chat/index.ts entier) : **0 erreur**.

Non lancés dans la VM (sans lien avec ce lot) : `rendu/parcoursAffichage1.test.ts`, `rendu/configM07Front1.test.ts`
(chargeur `.tsx`, esbuild installé pour Windows) et le banc PARCOURS-BANC-5 (le banc rejoue M07 de façon synchrone, sans
question de M13 : ce lot n'y change rien). À relancer sur le PC (§ 7).

## 5. Limites

1. **Seulement un second bilan REFUSÉ** : si, à la finalisation de M07, le second bilan a été calculé avec la médiane
   de M05 (M13 pas encore livré) et que M13 arrive ensuite avec un autre prix, il n'est PAS recalculé (choix prudent : le
   bouton « Retenir ce bilan » a pu être cliqué sur le premier ; voir D-SBR-2).
2. **Travail du moteur relu** : le recalcul relit le résultat du travail dans la file du moteur (`moteur_jobs`, même
   identité). S'il n'y est plus (purge), rien n'est recalculé et le refus d'avant reste ; un nouvel essai a lieu à
   chaque tranche tant que la mission avance (lecture seule, sans effet).
3. **Mission close** : le recalcul a lieu dans la tranche où M13 est livré (ou à la reprise qui suit une coupure). La
   route planifiée ne reprend plus une mission close ; si la fonction est coupée APRÈS la clôture et AVANT la sauvegarde
   finale, le recalcul n'est refait qu'à une nouvelle tranche de cette mission (le test le vérifie par une tranche
   explicite ; en production, voir D-SBR-3).
4. Le pont (`secondBilan`) peut être écrit deux fois en cas de coupure (même valeur, horodatage de la reprise) : sans
   effet sur la facturation ; `bilanRetenu` n'est jamais écrit automatiquement.
5. **Questions simulées** dans les tests : la question « terrain déjà bâti » (Ascain AP0350 n'est pas bâti) et les
   réponses « je ne sais pas » / panne de M13 sont SIMULÉES et marquées comme telles ; la question du prix et la réponse
   5 200 € HT reprennent le vrai préalable de M13.
6. Bloc de synthèse : une ligne d'avertissement de plus (9 sur 10 à Ascain) ; au-delà de 10, la dernière note est coupée
   (règle d'avant).
7. Date affichée en UTC (« 14:02 UTC »), jamais l'heure de Paris : le serveur ne connaît pas le fuseau de l'utilisateur.

## 6. Décisions (Albé)

- **D-SBR-1 — allumer** avec `COPILOT_SECOND_BILAN_PRIX_M13` (D-BSP-1) : le recalcul suit le même interrupteur, rien de
  plus à allumer. Recommandé.
- **D-SBR-2 — second bilan déjà calculé avec M05** puis M13 livré avec un autre prix : laisser tel quel (appliqué) ou
  recalculer aussi (il faudrait alors invalider un `bilanRetenu` éventuel). Recommandé : laisser tel quel.
- **D-SBR-3 — coupure entre la clôture et la sauvegarde finale** : faire reprendre par la route planifiée une mission
  close dont le point n'est pas `terminee` (petit changement de `missionsDeFond`), ou accepter la limite 3 (cas très
  rare : la fenêtre est d'une écriture). Recommandé : accepter.
- **D-SBR-4 — heure affichée** : UTC (appliqué) ou heure de Paris (Europe/Paris, fixe pour un produit français).
- Restent ouvertes : D-BSP-1, D-BSP-2 (banc), D-B5-1, D-B5-2, D-B5-4, D-B5-5.

## 7. Commandes PowerShell (worktree `C:\Users\maigr\Dev\_wt-recalc-1` ; le dossier principal reste sur `main`)

```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -3 second-bilan-recalc-1
git diff --stat bilan-second-prix-1 second-bilan-recalc-1
git -c core.autocrlf=false worktree add --detach C:\Users\maigr\Dev\_wt-recalc-1 second-bilan-recalc-1
New-Item -ItemType Junction -Path C:\Users\maigr\Dev\_wt-recalc-1\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
cd C:\Users\maigr\Dev\_wt-recalc-1
$S = "./supabase/functions/copilot-chat/__outils__/deno-node.mjs"
# 1) Tests (attendu : # fail 0 partout ; secondBilanRecalc 6/6, bilanSecondPrix 6/6, filmMissionEteint 2/2, goldens 17/11/11, taille 5/5)
$L = @(
  "supabase/functions/_shared/mission-file/secondBilanRecalc.test.ts",
  "supabase/functions/_shared/mission-file/bilanSecondPrix.test.ts",
  "supabase/functions/_shared/mission-file/filmMissionEteint.test.ts",
  "supabase/functions/_shared/mission-file/filmMission.test.ts",
  "supabase/functions/_shared/mission-file/missionM07.test.ts",
  "supabase/functions/_shared/mission-file/parcoursIntegration.test.ts",
  "supabase/functions/_shared/mission-file/parcoursIntegration2.test.ts",
  "supabase/functions/_shared/mission-file/tranche.test.ts",
  "supabase/functions/_shared/mission-file/fond.test.ts",
  "supabase/functions/_shared/projet/pontMission.test.ts",
  "supabase/functions/_shared/billing/mission.test.ts",
  "supabase/functions/_shared/billing/grille-m07.test.ts",
  "supabase/functions/_shared/billing/catalogue-table.test.ts",
  "supabase/functions/copilot-chat/agent/mission-m06-1.test.ts",
  "supabase/functions/copilot-chat/agent/mission-m07.test.ts",
  "supabase/functions/copilot-chat/agent/mission-fond.test.ts",
  "supabase/functions/copilot-chat/agent/mission.test.ts",
  "supabase/functions/copilot-chat/agent/parcours-mission-1.test.ts",
  "src/spaces/copilot/rendu/parcoursAffichage1.test.ts",
  "src/spaces/copilot/rendu/configM07Front1.test.ts",
  "supabase/functions/copilot-chat/registre-golden.test.ts",
  "supabase/functions/copilot-chat/mission-carte-golden.test.ts",
  "supabase/functions/copilot-chat/urbanisme-golden.test.ts",
  "supabase/functions/copilot-chat/taille-deploiement.test.ts"
)
foreach ($t in $L) { Write-Host "== $t"; node --experimental-transform-types --no-warnings --import $S --import ./scripts/crochets-tests.mjs --test $t 2>&1 | Select-String -Pattern "^# (pass|fail)" }
# 2) tsc --strict (attendu : aucune ligne d'erreur)
node node_modules/typescript/bin/tsc -p supabase/functions/copilot-chat/__outils__/tsc/tsconfig.index.json
# 3) Retrait : la jonction d'abord (rmdir ne supprime QUE le lien), puis le dossier de travail
cd C:\Users\maigr\Dev\mimmoza-front-v2
cmd /c rmdir C:\Users\maigr\Dev\_wt-recalc-1\node_modules
git worktree remove C:\Users\maigr\Dev\_wt-recalc-1
```

## 8. Récapitulatif pour Codex

```text
CONTEXTE — Mimmoza (SaaS PropTech, dépôt C:\Users\maigr\Dev\mimmoza-front-v2). Mission à la carte du chat exécutée EN
TÂCHE DE FOND par tranches (supabase/functions/_shared/mission-file/tranche.ts, avancerTranche ; point de reprise
point.ts). M07 (maquette, plans, IFC, DPGF du service moteur) est un exécutant LONG (dossierMoteur.ts,
executeurDossierProjet) : à sa finalisation, un SECOND bilan remplace le coût des travaux au ratio par la DPGF
(bilanAvecDpgfMoteur, _shared/projet/pontMission.ts), sans remplacer le bilan de M13 (bouton « Retenir ce bilan », lu
dans le pont : pontProjet.ts secondBilan / bilanRetenu). Branche précédente bilan-second-prix-1 (bd497909) : derrière
COPILOT_SECOND_BILAN_PRIX_M13=actif (éteint par défaut), ce second bilan reprend le prix de vente RETENU PAR M13
(prixRetenuParM13 : ECLN départemental, DVF neuf ou saisi par l'utilisateur).

DÉFAUT TRAITÉ (D-BSP-3) : quand M13 pose une question (prix, terrain bâti), la tranche de la réponse finalise M07 AVANT
M13 (ordre du devis) → second bilan refusé faute de prix ; M13 livré ensuite → rien n'était recalculé.

FAIT (branche second-bilan-recalc-1, depuis bilan-second-prix-1 bd497909 ; non poussée) :
1. ced611a2 —
   · tranche.ts : ExecuteurLong.recalculer?(…) facultatif + type ComplementRecalcule ; recalculsApresLivraison(p) appelé
     en fin d'avancerTranche (après le journal, avant la sauvegarde finale) : pour un module long LIVRÉ sans marque
     `recalcul` → complément montré (UNE émission partiel:false), données ajoutées au résultat du module, marque posée ;
     tout écrit par la même sauvegarde ; aucune opération de facturation ; erreur notée au journal, jamais bloquante.
   · point.ts : SuiviModuleFile.recalcul?: { le, declencheur } (jamais posé interrupteur éteint).
   · dossierMoteur.ts : `recalculer` exposé SEULEMENT si COPILOT_SECOND_BILAN_PRIX_M13=actif ; agit si
     donnees.second_bilan === null + second_bilan_refus + pas de second_bilan_recalcule + M13 livré avec prix retenu :
     relit le travail du moteur (port.lire), bilanAvecDpgfMoteur avec le prix de M13, blocsSecondBilan option
     `recalcul` (titre « Second bilan (recalculé) — … », avertissement « Recalculé le JJ/MM/AAAA à HH:MM UTC, à la
     livraison du bilan de M13 … ; aucun nouveau débit. », source du prix, bouton « Retenir ce bilan »), pont.secondBilan
     mis à jour (jamais bilanRetenu), donnees.second_bilan_recalcule { charge_fonciere_eur, resultat_eur, retenu:false,
     recalcule_le, declencheur:'M13', prix_vente }. Le refus d'origine reste dans les données. dateRecalcul(iso) en UTC.
   · Test secondBilanRecalc.test.ts (6/6) : Ascain AP0350, M13 en question à la tranche 1, moteur SIMULÉ fini, réponse :
     ECLN → 315 773 €, prix saisi 5 200 € HT (simulé) → 1 214 937 € ; recalcul une seule fois (tranche de plus) ;
     coupure avant la sauvegarde puis reprise → une seule émission ; « je ne sais pas » / M13 remboursé (simulés) →
     aucun recalcul, allumé = éteint ; opérations de facturation identiques allumé / éteint.
2. (commit suivant) — journal docs/mon-petit-promoteur/SECOND-BILAN-RECALC-1-journal.md.

VÉRIFIÉ : tests mission-file / billing / mission-carte / agent / goldens existants verts sans modification
(eteint-avant.json de film-mission-1 et mission-m06-1 à l'octet près ; goldens 17/11/11) ; taille-deploiement 5/5,
copie copilot-chat 3 594 911 octets (< 4 000 000) ; tsc --strict 0 erreur (ciblé et tsconfig.index.json).

LIMITES : second bilan déjà calculé avec la médiane de M05 puis M13 livré → pas de recalcul ; travail du moteur purgé →
pas de recalcul ; coupure entre clôture et sauvegarde finale → recalcul à la prochaine tranche de la mission seulement ;
heure en UTC ; questions « terrain bâti » / « je ne sais pas » / panne de M13 SIMULÉES dans les tests ; tests .tsx et
banc non lancés dans la VM.

RESTE (décisions d'Albé) : D-SBR-1 allumer avec COPILOT_SECOND_BILAN_PRIX_M13 ; D-SBR-2 recalculer aussi un second bilan
déjà calculé avec M05 (déconseillé) ; D-SBR-3 reprise d'une mission close coupée avant la sauvegarde (accepter la limite
recommandé) ; D-SBR-4 heure UTC ou Paris ; D-BSP-1, D-BSP-2 toujours ouvertes.
FICHIERS NON TOUCHÉS : configurateur, RapportMission, filmMission.ts, mission-film.ts, sélection du devis,
_shared/urbanisme/**, _shared/billing/**, pontMission.ts, scripts/parcours, tests/parcours.
```
