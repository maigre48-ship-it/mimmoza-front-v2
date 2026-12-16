# CHIFFRAGE-1 — journal (16/12/2026)

Agent CHIFFRAGE-1. Branche `chiffrage-1` depuis la production `d499e9aa`. Lot livré : **contrôle du coût des travaux**
(lot « CHIFFRAGE-CONTROLE-1 »), derrière l'interrupteur **`COPILOT_CHIFFRAGE_CONTROLE`**, **éteint par défaut**.

> Note de nommage : un lot de code du 12/12 porte déjà l'étiquette « CHIFFRAGE-1 » dans les commentaires
> (`hypothesesCout.ts`, `mission-m13-chiffrage.ts`). Pour ne pas les confondre, le code de cette session est étiqueté
> **CHIFFRAGE-CONTROLE-1** ; ce journal garde le nom demandé (`CHIFFRAGE-1.md`).

---

## 1. État des lieux du chiffrage

### 1.1 En production (interrupteurs actifs)

| Brique | Où | Ce qu'elle fait |
|---|---|---|
| Barème de coût de construction | `supabase/functions/couts-construction-v1/index.ts` + tables `couts_construction_reference` (12 lignes : maison, collectif R+2, collectif R+4, tertiaire × éco/standard/premium, millésime 2026), `couts_zone_coefficient` (A bis 1,30 · A 1,20 · B1 1,10 · B2 1,00 · C 0,95), `indices_construction` (BT01) | Outil chat `get_couts_construction` : €/m² SDP = barème × zone ABC × BT01 ; fourchette min/max ; avertissement « hypothèse interne, à confirmer par devis ». |
| Hypothèses de coût du bilan du chat | `_shared/finance/hypothesesCout.ts` (**COPILOT_BILAN_HYPOTHESES_COUT**) + encart site `src/spaces/copilot/rendu/coutTravauxBilan.ts` / `CoutTravauxBilan.tsx` | `calculer_bilan_financier` (mode programme) dit d'où vient le coût (défaut 1 850, ratio donné, montant, DPGF), le €/m² SDP, le coefficient régional, les aléas, l'écart DPGF / ratio. **Ne juge pas** si le coût est plausible. |
| Bilan M13 de la mission à la carte au barème | `copilot-chat/agent/mission-coherence-1.ts` (**COPILOT_MISSION_COHERENCE_1**, B6) | M13 appelle `get_couts_construction` (collectif R+2 si ≤ 3 niveaux, sinon R+4 ; zone de la commune ; BT01) au lieu du défaut 1 850 €. Barème en panne / niveaux inconnus : défaut 1 850 € (dit). |
| Agent BIM / DPGF de la maquette | `agent-bim17.ts`, `bim-travaux.ts` (**COPILOT_MIMMO_BIM17**), site `studio3d/bim/*` (TableauDpgf, EditeurPrixBim, EcranBimCout) | Chiffrage par corps d'état depuis la maquette (lots 01 à 18), édition des prix. |
| Second bilan M13 | **COPILOT_SECOND_BILAN_PRIX_M13** | Rejoue le bilan avec le prix de M13. |
| Moteur de bilan unique | `_shared/finance/bilan/moteur.ts`, `programme.ts`, `defauts.ts` | Travaux = SDP × ratio (défaut **1 850 €/m² SDP**, « forfait tout compris », `constructionCostRefs.ts`) ou lots ; + VRD 6 %, extérieurs 3 %, aléas 3 %, MOE 10 %, BET 3 %, DO 2 % ; postes directs possibles (terrassement, stationnements, ascenseurs, sous-sol) **jamais alimentés par le chat ni par M13**. |

### 1.2 Codé mais éteint (absent de la liste des actifs)

- **COPILOT_MISSION_M13_CHIFFRAGE** (`mission-m13-chiffrage.ts`) : DPGF de M12a/M12b à la place du ratio dans M13, écart dit.
- **COPILOT_CHAINE_RENDUS** (`chaine-rendus.ts`) : DPGF de la maquette (contexte de la page) → poste travaux du bilan du chat.
- **COPILOT_MISSION_M08 / M09 / M12** (`livrablesMoteur.ts`) : livrables du service moteur (dont M12a = DPGF) — à confirmer.
- Site : `src/spaces/promoteur/lib/constructionCostModel.ts` — modèle paramétrique complet (typologie, gamme, région,
  complexité, parking, ascenseurs, balcons, fourchette ±10 à 25 %) utilisé par `PromoteurSimulationTravauxPage.tsx`,
  **jamais par le chat ni la mission**.

### 1.3 Ce qui manque (constat)

1. **Aucun garde-fou** : un coût de 1 850 €/m² sur un R+4 en zone A (fourchette barème 2 280 – 2 880 €) passe sans un mot.
   C'est le mécanisme de l'incident du 15/12 (38 % de marge) : le coût était sourcé « défaut » mais jamais **comparé**.
2. **Le chat dépend du modèle** : si le LLM n'appelle pas `get_couts_construction`, le bilan prend 1 850 € (collectif
   standard **sans zone**), alors que le barème en base donne 1 950 € (R+2 B2) à 2 520 € (R+4 A).
3. **Stationnement en sous-sol jamais chiffré** ni dans le chat ni dans M13 (le moteur sait le faire, personne ne
   l'alimente) — sur une opération urbaine, c'est souvent 15 à 25 % du coût bâtiment.
4. **Pas de ventilation** lisible hors DPGF (gros œuvre / clos-couvert / second œuvre / lots techniques / VRD / honoraires).
5. **Pas de sensibilité ciblée** : les scénarios « travaux +10 % » existent, mais rien ne dit « au coût central de la
   fourchette, votre marge est de X % » ni « votre charge foncière admissible baisse de Y € ».
6. **Deux barèmes divergents** : base (maison standard 1 600 €) contre modèle du site (maison standard 1 950 €,
   individuel groupé 1 650 €) ; défaut du moteur 1 850 € ≠ barème collectif R+2 standard 1 950 €.
7. **Défaut repéré** dans `couts-construction-v1` : la zone est mise en MAJUSCULES (`ABIS`) alors que la table stocke
   `Abis` → **le coefficient A bis (1,30) n'est jamais appliqué** (coefficient neutre 1,00 et avertissement « aucune zone »).
   Non corrigé ici (hors lot, fonction à part) — voir décisions.

### 1.4 Comment le chiffrage alimente le bilan et la mission

- **Chat** : `calculer_bilan_financier` → `calculerBilanProgramme` (`chatBilan.ts`) → moteur unique. Coût = `cout_travaux_eur_m2_sdp`
  (utilisateur ou `get_couts_construction` si le modèle l'a appelé) sinon défaut 1 850. COPILOT_BILAN_HYPOTHESES_COUT
  ajoute `data.cout_travaux` (provenance) ; aucun contrôle de plausibilité.
- **Mission à la carte** : M13 (`mission-carte-reels.ts`, `m13()`) → préalable `avecCoutBaremeM13` (COHERENCE_1) → barème
  → bilan à rebours (charge foncière admissible, marge cible 18 % [H]) ou bilan au prix saisi (CARTE-FONCIER-1).

---

## 2. Lot choisi et pourquoi

**Contrôle du coût des travaux** (chat + M13), parce que c'est ce qui aurait évité l'incident du 15/12 et que c'est le
réflexe n° 1 d'un promoteur ou d'un banquier devant un bilan : « votre coût travaux est-il dans le marché ? et si non,
que devient la marge ? ». Les autres pistes (ventilation seule, reprise des surfaces de la maquette) sont utiles mais
ne protègent pas d'une marge gonflée. Le lot inclut une ventilation et le stationnement en sous-sol, à faible coût.

Ce que fait le contrôle (module pur, **aucun montant du bilan modifié**) :

1. **Fourchette de référence** €/m² SDP : typologie (collectif ≤ R+2 / collectif R+3 et plus / maison ; individuel groupé →
   ligne « maison », dit), gamme, zone ABC. Zone inconnue → fourchette élargie (bas × 0,95 zone C, haut × 1,30 zone A bis).
   Niveaux inconnus → R+2 et R+4 réunis (centre prudent = le plus haut). Chaque supposition est **dite**.
2. **Verdict** : `sous_fourchette` (ATTENTION, dit en premier), `bas_de_fourchette`, `dans_fourchette`, `au_dessus`
   (vérifier les doubles comptes). Base comparée = coût bâtiment du bilan (ratio, montant ou lots DPGF **hors lots 01
   VRD et 18 extérieurs**), puisque le barème exclut VRD, extérieurs, aléas et honoraires.
3. **Marge rejouée par le même moteur** au centre et au haut de la fourchette (seulement si le coût vient d'un ratio au
   m² ; une DPGF ou un montant donné font foi et ne sont pas rejoués).
4. **Ventilation** : bâtiment réparti gros œuvre 32 % / clos-couvert 24 % / second œuvre 24 % / lots techniques 20 %
   (marqué « répartition type [H] »), puis les postes réels du bilan (VRD, extérieurs, aléas, MOE, BET, DO…) ;
   total = « coût de construction complet » € HT et €/m² SDP.
5. **Stationnement en sous-sol** (chat : champ `places_sous_sol`) : s'il n'y a aucun poste au bilan, l'ordre de grandeur
   est dit (25 000 € HT par place, fourchette 18 000 – 38 000 €), avec la marge rejouée sous-sol compris ; alerte de
   double compte quand le barème suppose déjà un parking partiellement enterré (R+4 standard).
6. **M13 (bilan à rebours)** : en plus, **charge foncière admissible recalculée au centre de la fourchette** — « votre
   terrain vaut X € de moins si le coût des travaux est au centre ».

Ratios : **tous des hypothèses internes Mimmoza à valider par Albé**, aucune source extérieure inventée. Leur origine
dans le dépôt est écrite dans le code : copie des tables `couts_construction_reference` / `couts_zone_coefficient`
(lues en lecture seule le 16/12/2026), répartition et coût par place repris de `constructionCostModel.ts`.
Un test de garde fige ces valeurs : si la base change, le test oblige à recopier.

---

## 3. Interrupteur

**`COPILOT_CHIFFRAGE_CONTROLE`** — seule la valeur exacte `actif` allume ; lu par `valeurInterrupteur` (secret individuel,
sinon la liste `COPILOT_INTERRUPTEURS`). Éteint :
- schéma de `calculer_bilan_financier` = **le même objet** qu'avant (CHAT_BILAN_SCHEMA ou CHAT_BILAN_SCHEMA_DUREES) ;
- sortie de `calculer_bilan_financier` identique (aucune clé `controle_cout`, message d'avant) ;
- M13 strictement identique (test `deepEqual` sur le résultat complet).

---

## 4. Fichiers

| Fichier | Nature |
|---|---|
| `supabase/functions/_shared/finance/controleCoutTravaux.ts` | **nouveau** — module pur du contrôle (barème copié, fourchette, verdict, ventilation, sous-sol, phrases) |
| `supabase/functions/_shared/finance/controleCoutTravaux.test.ts` | **nouveau** — 11 tests |
| `supabase/functions/copilot-chat/agent/chiffrage-controle-m13.ts` | **nouveau** — contrôle appliqué à M13 (zone lue dans la source du barème, charge foncière au centre, markdown) |
| `supabase/functions/copilot-chat/agent/chiffrage-controle-m13.test.ts` | **nouveau** — 5 tests |
| `supabase/functions/_shared/finance/chatBilan.ts` | modifié — champs du schéma, option `controleCout`, `data.controle_cout` |
| `supabase/functions/copilot-chat/agent/bilan-durees.ts` | modifié — nouvelle fonction `schemaBilanFinancierAvecControle` (schemaBilanFinancier inchangé) |
| `supabase/functions/copilot-chat/index.ts` | modifié — 1 import et 1 ligne : `input_schema` de `calculer_bilan_financier` lu par `schemaBilanFinancierAvecControle` |
| `supabase/functions/copilot-chat/agent/mission-carte-reels.ts` | modifié — M13 : avertissement, section markdown, `donnees.controle_cout` |

`copilot-chat/index.ts` : seule la ligne du schéma change (l'exécution lit l'interrupteur dans l'environnement, dans `chatBilan.ts`).
Première version : l'enrichissement était dans `schemaBilanFinancier` lui-même ; le test existant `bilan-durees-eteint.test.ts`
appelle `schemaBilanFinancier(() => 'actif')` (lecteur qui répond « actif » à TOUT nom) et attend `CHAT_BILAN_SCHEMA_DUREES`
— il est passé au rouge. Le test n'a pas été touché : l'enrichissement a été déplacé dans une fonction à part.

---

## 5. AVANT / APRÈS

### 5.1 `chatBilan.ts` — imports

AVANT
```ts
import { bilanHypothesesCoutActif, hypothesesCout, type ContexteDpgf } from './hypothesesCout.ts';
```
APRÈS
```ts
import { bilanHypothesesCoutActif, hypothesesCout, type ContexteDpgf } from './hypothesesCout.ts';
import { chiffrageControleActif, controlerCoutTravaux, type GammeControle, type TypologieControle } from './controleCoutTravaux.ts';
```

### 5.2 `chatBilan.ts` — champs du contrôle (ajout après CHAT_BILAN_SCHEMA_DUREES)

AVANT
```ts
export const CHAT_BILAN_SCHEMA_DUREES = {
  ...CHAT_BILAN_SCHEMA,
  properties: { ...CHAT_BILAN_SCHEMA.properties, ...CHAMPS_DUREES },
};
```
APRÈS
```ts
export const CHAT_BILAN_SCHEMA_DUREES = {
  ...CHAT_BILAN_SCHEMA,
  properties: { ...CHAT_BILAN_SCHEMA.properties, ...CHAMPS_DUREES },
};
/** CHIFFRAGE-CONTROLE-1 — champs ajoutés au schéma SEULEMENT interrupteur allumé (bilan-durees.ts). Tous facultatifs. */
export const CHAMPS_CONTROLE_COUT = {
  typologie_construction: { type: 'string', enum: ['collectif', 'individuel_groupe', 'maison_individuelle'], description: '…' },
  niveaux: { type: 'integer', minimum: 1, maximum: 60, description: 'Mode programme : nombre de niveaux, rez-de-chaussée compris (R+2 = 3), si connu.' },
  gamme_prestations: { type: 'string', enum: ['economique', 'standard', 'premium'], description: '…SEULEMENT si l’utilisateur l’a dit.' },
  zone_abc: { type: 'string', enum: ['A bis', 'A', 'B1', 'B2', 'C'], description: '…' },
  places_sous_sol: { type: 'integer', minimum: 0, maximum: 10000, description: '…' },
} as const;
```

### 5.3 `chatBilan.ts` — options

AVANT
```ts
export interface OptionsBilan { readonly durees?: boolean; readonly hypothesesCout?: boolean }
…
export const optionsBilanChat = (lire: (k: string) => string | undefined): OptionsBilanChat => (bilanHypothesesCoutActif(lire) ? { hypothesesCout: true } : {});
```
APRÈS
```ts
export interface OptionsBilan { readonly durees?: boolean; readonly hypothesesCout?: boolean; readonly controleCout?: boolean }
…
export const optionsBilanChat = (lire: (k: string) => string | undefined): OptionsBilanChat => ({
  ...(bilanHypothesesCoutActif(lire) ? { hypothesesCout: true } : {}),
  // CHIFFRAGE-CONTROLE-1 (COPILOT_CHIFFRAGE_CONTROLE, éteint par défaut : clé absente, sortie d'avant).
  ...(chiffrageControleActif(lire) ? { controleCout: true } : {}),
});
```

### 5.4 `chatBilan.ts` — sortie du mode programme

AVANT
```ts
  return {
    status: 'ok' as const, source: SOURCE_PROGRAMME,
    message: (cout ? 'COÛT DES TRAVAUX : … ' : '') + 'BILAN PROGRAMME calculé par le moteur unique. …' + messageDurees,
    data: {
      …
      ...(cout ? { cout_travaux: cout } : {}),
    },
  };
}
```
APRÈS
```ts
  const controle = (options.controleCout ?? optionsDeLEnvironnement().controleCout) ? controleDuBilan(input, p, b) : null;
  return {
    status: 'ok' as const, source: SOURCE_PROGRAMME,
    message: (controle ? 'CONTRÔLE DU COÛT DES TRAVAUX : dis d’abord les phrases de « controle_cout.phrases » telles quelles (…) ; un verdict « sous_fourchette » se dit en premier, avant la marge. ' : '') + (cout ? 'COÛT DES TRAVAUX : … ' : '') + 'BILAN PROGRAMME …' + messageDurees,
    data: {
      …
      ...(cout ? { cout_travaux: cout } : {}),
      ...(controle ? { controle_cout: controle } : {}),
    },
  };
}

/** Lecture sans confiance des champs (illisible : non connu) ; rejeu du moteur seulement pour un coût au ratio. */
function controleDuBilan(input, p, b) {
  …
  const ratio = !(p.travauxParLot?.lots.length) && !(typeof p.travauxEur === 'number' && p.travauxEur > 0);
  return controlerCoutTravaux({ sdpM2: p.sdpM2, bilan: b, typologie, niveaux, gamme, zoneAbc, placesSousSol,
    rejouer: ratio ? (c) => { const r = bilanProgramme({ ...p, coutTravauxEurM2Sdp: c }); return r.statut === 'ok' && r.bilan ? { resultat_eur: r.bilan.resultat_eur, marge_sur_ca_pct: r.bilan.marge_sur_ca_pct } : null; } : null });
}
```

### 5.5 `bilan-durees.ts` et `index.ts` — schéma

AVANT (`bilan-durees.ts`)
```ts
import { CHAT_BILAN_SCHEMA, CHAT_BILAN_SCHEMA_DUREES } from '../../_shared/finance/chatBilan.ts';
…
export function schemaBilanFinancier(lire: (k: string) => string | undefined): typeof CHAT_BILAN_SCHEMA | typeof CHAT_BILAN_SCHEMA_DUREES {
  return bilanDureesActif(lire) ? CHAT_BILAN_SCHEMA_DUREES : CHAT_BILAN_SCHEMA;
}
```
APRÈS (`bilan-durees.ts`)
```ts
import { CHAMPS_CONTROLE_COUT, CHAT_BILAN_SCHEMA, CHAT_BILAN_SCHEMA_DUREES } from '../../_shared/finance/chatBilan.ts';
import { chiffrageControleActif } from '../../_shared/finance/controleCoutTravaux.ts';
…
export function schemaBilanFinancier(lire: (k: string) => string | undefined): typeof CHAT_BILAN_SCHEMA | typeof CHAT_BILAN_SCHEMA_DUREES {
  return bilanDureesActif(lire) ? CHAT_BILAN_SCHEMA_DUREES : CHAT_BILAN_SCHEMA;
}

export type SchemaBilanControle = { readonly type: 'object'; readonly properties: typeof CHAT_BILAN_SCHEMA.properties & Partial<typeof CHAT_BILAN_SCHEMA_DUREES.properties> & typeof CHAMPS_CONTROLE_COUT };
export function schemaBilanFinancierAvecControle(lire: (k: string) => string | undefined): typeof CHAT_BILAN_SCHEMA | typeof CHAT_BILAN_SCHEMA_DUREES | SchemaBilanControle {
  const base = schemaBilanFinancier(lire);
  if (!chiffrageControleActif(lire)) return base;
  return { ...base, properties: { ...base.properties, ...CHAMPS_CONTROLE_COUT } };
}
```
AVANT (`index.ts`)
```ts
import { bilanDureesActif, schemaBilanFinancier } from './agent/bilan-durees.ts';
…
    // BILAN-DUREES-1 (interrupteur COPILOT_BILAN_DUREES) : éteint, CHAT_BILAN_SCHEMA d'avant (même objet).
    input_schema: schemaBilanFinancier((k) => Deno.env.get(k)),
```
APRÈS (`index.ts`)
```ts
import { bilanDureesActif, schemaBilanFinancierAvecControle } from './agent/bilan-durees.ts';
…
    // BILAN-DUREES-1 (interrupteur COPILOT_BILAN_DUREES) : éteint, CHAT_BILAN_SCHEMA d'avant (même objet).
    // CHIFFRAGE-CONTROLE-1 (COPILOT_CHIFFRAGE_CONTROLE) : éteint, le même objet ; allumé, + champs du contrôle du coût.
    input_schema: schemaBilanFinancierAvecControle((k) => Deno.env.get(k)),
```

### 5.6 `mission-carte-reels.ts` — M13

AVANT
```ts
function m13(chiffrage = false, mixite = false, coherence = false): Executeur {
…
    const ajout = cout ? ajoutsM13(cout, ecartAvecRatio(entreesProgramme, cout, x)) : null;
…
        ...(cb ? [`Coût des travaux : ${String(Math.round(cb.valeur))} €/m² SDP HT — ${cb.source}.`] : []),
…
      ...(ajout ? [`\n${ajout.markdown}`] : []),
    ].join('\n');
…
        ...(ajout ? ajout.donnees : {}),
…
M13: m13(o.m13Chiffrage ?? m13ChiffrageActif(o.lire), o.urbaMixite ?? urbaMixiteActif(o.lire), o.coherence ?? coherence1Active(o.lire)) };
```
APRÈS
```ts
function m13(chiffrage = false, mixite = false, coherence = false, controleCout = false): Executeur {
…
    const ajout = cout ? ajoutsM13(cout, ecartAvecRatio(entreesProgramme, cout, x)) : null;
    const ctrl = controleCout && !inatteignable ? controleCoutM13({
      entrees: entreesMx, bilan: bb, foncierEur: bPa ? pa!.valeur_eur : x, rebours: !bPa,
      niveaux: niveauxDuProgramme(c.livres as never), sourceCout: cb?.source ?? null, chiffrageParLot: !!cout,
    }) : null;
…
        ...(cb ? [`Coût des travaux : ${String(Math.round(cb.valeur))} €/m² SDP HT — ${cb.source}.`] : []),
        ...(ctrl ? [ctrl.avertissement] : []),
…
      ...(ajout ? [`\n${ajout.markdown}`] : []),
      ...(ctrl ? [`\n${ctrl.markdown}`] : []),
    ].join('\n');
…
        ...(ajout ? ajout.donnees : {}),
        ...(ctrl ? { controle_cout: ctrl.controle, ...(ctrl.charge_fonciere_au_central_eur !== undefined ? { charge_fonciere_au_centre_fourchette_eur: ctrl.charge_fonciere_au_central_eur } : {}) } : {}),
…
M13: m13(…, o.coherence ?? coherence1Active(o.lire), o.chiffrageControle ?? chiffrageControleM13Actif(o.lire)) };
```
(+ import `chiffrageControleM13Actif, controleCoutM13` ; `niveauxDuProgramme` ajouté à l'import de `mission-coherence-1.ts` ;
option `chiffrageControle?: boolean` dans `OptionsExecuteursReels`.)

---

## 6. Vérifications (conteneur 2 cœurs, contre d499e9aa)

| Contrôle | d499e9aa (référence) | chiffrage-1 |
|---|---|---|
| `npx tsc -b` (site) | 0 | **0** |
| tsc `copilot-chat/index.ts` (`__outils__/tsc/tsconfig.index.json`) | 0 | **0** (même configuration + les 2 tests nouveaux, fichier temporaire non commité : 0) |
| `npm test` | 2 545 / 2 529 / 0 | **2 545 / 2 529 / 0** (aucun fichier src/ touché) |
| tests fonctions (452 fichiers, un processus par fichier, `deno-node.mjs`) | 3 113 verts / 16 rouges connus | **3 129 verts** (+16 : `controleCoutTravaux.test.ts` 11, `chiffrage-controle-m13.test.ts` 5) / **16 rouges, les mêmes** (Deno-only / PGlite : extractionPdf, agent-action-envoyer, C9, contrat-sql, extension-sql, studio-sql, studio, vis04/10/14/18b/19-sql, interior-architect ×4), 10 todo, 9 ignorés |
| taille copilot-chat (copie de déploiement) | 3 807 184 o | **3 825 966 o** (319 fichiers ; plafond 4 000 000) |

Aucun test existant ni golden modifié.

---

## 7. Ce que verra Albé (interrupteur allumé)

**Dans le chat**, bilan programme « 1 190 m² SDP, 4 804 €/m², foncier 400 000 €, R+4, zone A, 16 places en sous-sol », coût non
donné (défaut 1 850 €) — le copilote commence par :

> ATTENTION — coût des travaux SOUS la fourchette de référence. Coût bâtiment retenu : 1 850 €/m² SDP HT. Fourchette de
> référence Mimmoza (collectif R+3 et plus, gamme standard, zone A (×1,2)) : 2 280 € – 2 880 €/m² SDP (centre 2 520 €).
> La marge affichée est probablement surestimée : justifiez ce coût (devis, chiffrage par corps d’état) ou retenez au
> moins le centre de la fourchette.
> Hypothèses du contrôle : gamme standard supposée ; logement collectif supposé. Précisez-les pour resserrer la fourchette.
> Ce que couvre la fourchette : collectif urbain courant, parking partiellement enterré ; hors VRD, aménagements
> extérieurs, aléas et honoraires, que le bilan compte à part. Coût de construction complet du bilan : 2 795 905 € HT, soit 2 350 €/m² SDP.
> Marge actuelle : 12,0 % du CA HT. Même bilan, seul le coût des travaux change — au centre de la fourchette
> (2 520 €/m²) : −13,8 % (résultat −557 492 €) ; en haut de la fourchette (2 880 €/m²) : −27,7 % (résultat −1 120 546 €).
> Stationnement en sous-sol : 16 place(s) déclarée(s) mais AUCUN poste dans le bilan. Ordre de grandeur : 400 000 € HT
> (25 000 € par place ; fourchette 288 000 € – 608 000 €), soit 336 €/m² SDP en plus ; marge avec ce sous-sol : −0,9 %.
> Le barème de cette typologie suppose déjà un parking partiellement enterré : ne comptez pas deux fois le même sous-sol.
> Fourchettes : barème interne Mimmoza 2026 (…), valeur avril 2026 non réindexée. Estimation — à valider par un économiste de la construction.

(Chiffres FICTIFS d'essai, calculés par le moteur réel.) Les montants du bilan, eux, ne changent pas.

**Dans la mission à la carte (M13)** : un avertissement court dans la synthèse financière
(« ATTENTION — coût des travaux SOUS la fourchette de référence Mimmoza : 1 700 €/m² SDP retenu, fourchette 1 925 – 2 420 €/m²
(centre 2 145) ; la marge est probablement surestimée… »), et sous « Hypothèses du bilan » une section **Contrôle du coût
des travaux** : phrases, tableau bas / centre / haut, tableau de ventilation (poste, montant HT, part, nature) et la
**charge foncière admissible au centre de la fourchette**.

Le site (encart « Coût des travaux — hypothèses ») n'affiche pas encore `controle_cout` en carte : c'est le texte du
copilote qui le porte (voir suite).

---

## 8. Décisions à prendre par Albé

1. **D-CH1-1 — Valider (ou corriger) les fourchettes du barème 2026** (`couts_construction_reference`) : ce sont des
   hypothèses internes. En particulier collectif R+2 standard 1 750 – 2 200 € et R+4 standard 1 900 – 2 400 € (zone B2,
   avril 2026, hors VRD / honoraires / aléas). Toute correction se fait en base ET dans `BAREME_2026` (test de garde).
2. **D-CH1-2 — Coût d'une place en sous-sol** : 25 000 € HT (18 000 semi-enterré – 38 000 complexe), repris du modèle du
   site. À valider.
3. **D-CH1-3 — Répartition type** 32 / 24 / 24 / 20 % (gros œuvre / clos-couvert / second œuvre / lots techniques) : à valider.
4. **D-CH1-4 — Individuel groupé** : le barème en base n'a pas de ligne ; le contrôle prend « maison individuelle »
   (1 400 – 1 850 € standard) alors que le modèle du site dit 1 650 € central. Créer une ligne `individuel_groupe` ?
5. **D-CH1-5 — Défaut du moteur 1 850 €/m²** : le remplacer par le barème collectif R+2 standard B2 (1 950 €) pour que le
   défaut soit au moins au centre d'une fourchette ? (changerait des montants : lot séparé, goldens à revoir).
6. **D-CH1-6 — Défaut `couts-construction-v1` (zone A bis jamais appliquée)** : corriger la casse (`ABIS` vs `Abis`).
   Petit correctif de la fonction, lot séparé, redéploiement de `couts-construction-v1` seulement.
7. **D-CH1-7 — Allumer `COPILOT_CHIFFRAGE_CONTROLE`** après relecture de ces valeurs.

---

## 9. Suite proposée pour atteindre 100

| Étape | Gain | Taille |
|---|---|---|
| Allumage de ce lot + décisions D-CH1-1 à 4 | garde-fou en production | allumage seul |
| Encart site « Contrôle du coût » (lecture de `data.controle_cout` dans `coutTravauxBilan.ts` / `CoutTravauxBilan.tsx` + exports Word/Excel) | lisible sans relire le texte du copilote | 1 lot |
| Reprise des surfaces de la maquette 3D / faisabilité (niveaux, sous-sol, places, SHAB) dans le bilan — plus besoin que le modèle les recopie | cohérence entre modules | 1 lot |
| Poste « stationnement en sous-sol » **compté** dans le bilan quand les places sont connues (moteur : `stationnementsEur`) | marge juste sur les opérations urbaines | 1 lot (change des montants : goldens) |
| Défaut du moteur aligné sur le barème (D-CH1-5) et correctif A bis (D-CH1-6) | plus de 1 850 € « nu » | 2 petits lots |
| Allumer COPILOT_MISSION_M13_CHIFFRAGE / CHAINE_RENDUS quand la DPGF de la maquette est fiable | DPGF au lieu du ratio | allumages |
| Fusion des deux barèmes (base ↔ `constructionCostModel.ts`), complexité de site, fondations spéciales, démolition | un seul référentiel | 1–2 lots |
| Retour d'expérience : coûts réels de chantiers d'Albé pour recaler le barème | crédibilité banque | données |

---

## 10. Bascule (PowerShell, Albé)

Fonction à redéployer : **copilot-chat** seulement (verify_jwt false). Les autres fonctions qui importent `chatBilan.ts`
indirectement (`emails-cycle-vie`, `export-report-v1`) : non requises, à la prochaine MEP.

```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
$ProjectRef = 'fwvrqngbafqdaekbdfnm'
git fetch "$HOME\Downloads\chiffrage-1.bundle" chiffrage-1:chiffrage-1
git checkout main; git merge --ff-only chiffrage-1
# 1. copilot-chat (verify_jwt = false) — inerte tant que l'interrupteur est éteint
node scripts/preparer-deploiement.mjs copilot-chat
if ($LASTEXITCODE -eq 0) { node scripts/taille-fonction.mjs copilot-chat --max 4000000 }
if ($LASTEXITCODE -eq 0) { npx supabase functions deploy copilot-chat --project-ref $ProjectRef --no-verify-jwt --yes }
# 2. site : rien à déployer pour ce lot (aucun fichier src/ modifié) ; git push origin main pour garder le dépôt à jour
git push origin main
# 3. interrupteur, APRÈS les décisions D-CH1-1 à 4 (liste actuelle + 1 nom ; partir de la VRAIE valeur en production)
$Actuels = '<valeur actuelle de COPILOT_INTERRUPTEURS, recopiée du tableau de bord Supabase>'
$Liste = $Actuels + ',COPILOT_CHIFFRAGE_CONTROLE'
npx supabase secrets set "COPILOT_INTERRUPTEURS=$Liste" --project-ref $ProjectRef
```
Retour : `npx supabase secrets set "COPILOT_INTERRUPTEURS=$Actuels" --project-ref $ProjectRef` (effet immédiat, sans redéploiement).
Code : `git checkout d499e9aa -- supabase/functions` puis redéployer copilot-chat.

Essai : dans le chat, « Bilan promoteur : 1 190 m² de SDP en R+4, zone A, 4 804 €/m² TTC, terrain 400 000 €, 16 places en sous-sol »
→ le copilote doit commencer par « ATTENTION — coût des travaux SOUS la fourchette de référence… ». Puis une mission à la
carte avec M13 : section « Contrôle du coût des travaux » sous les hypothèses du bilan.
