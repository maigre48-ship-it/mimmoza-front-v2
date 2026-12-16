# CHIFFRAGE-2 — journal (16/12/2026)

Agent CHIFFRAGE-2. Branche `chiffrage-2` depuis la production `a5519e92` (MEP 46, qui contient CHIFFRAGE-1).
Suite du § 9 de `CHIFFRAGE-1.md`. Trois lots, **aucun changement visible ni de montant tant que les interrupteurs
sont éteints** (sauf le lot 2, correctif de bug proposé SANS interrupteur — voir § 2 et décision D-CH2-1).

`supabase/functions/copilot-chat/` : **non modifié**.

| Lot | Interrupteur | Effet allumé |
|---|---|---|
| 1. Encart site « Contrôle du coût des travaux » | **`VITE_CHIFFRAGE_CONTROLE`** (site, Vercel) — éteint | La carte du bilan du tchat affiche `data.controle_cout` ; exports Word / Excel / PowerPoint enrichis |
| 2. Zone A bis dans `couts-construction-v1` | **aucun** (correctif) | Le coefficient 1,30 est enfin appliqué aux communes en zone A bis |
| 3. Sous-sol compté au bilan | **`COPILOT_CHIFFRAGE_SOUS_SOL`** (serveur) — éteint | Poste « Stationnements » = places × 25 000 € HT [H] ajouté au bilan programme du chat |

---

## 1. Lot 1 — encart site « Contrôle du coût des travaux »

### Ce qui est fait
- `src/spaces/copilot/rendu/controleCoutBilan.ts` (**nouveau**, module pur) : lit `data.controle_cout` SANS confiance
  (verdict inconnu, fourchette incohérente, nombre illisible → `null`, carte d'avant) et le met en forme, **aucun calcul**.
  Lit aussi `data.sous_sol_compte` (lot 3) pour dire « compté au bilan » au lieu de « NON compté ».
- `src/spaces/copilot/rendu/composants/ControleCoutBilan.tsx` (**nouveau**) : l'encart.
  - **Verdict en tête** ; sous la fourchette : « ATTENTION — coût des travaux SOUS la fourchette de référence : la marge
    est probablement surestimée », en **rouge** (`rgb(220 38 38)`, bordure et fond rosé) ET écrit (`role="alert"`) ;
  - phrase détaillée du moteur (recopiée) ;
  - coût bâtiment retenu, fourchette **bas / centre / haut** (€/m² SDP HT) et cadre (typologie, gamme, zone) ;
  - hypothèses du contrôle (gamme supposée, zone non connue…) ;
  - **marge** actuelle, au centre, en haut de la fourchette, avec le sous-sol (quand le moteur les a rejouées) ;
  - **stationnement en sous-sol** : « NON compté au bilan » (en rouge, ordre de grandeur et fourchette) ou « compté au bilan » ;
  - **ventilation** repliée (gros œuvre / clos-couvert / second œuvre / lots techniques [répartition type estimée] + postes
    du bilan, total « coût de construction complet ») ;
  - mention « … Estimation — à valider par un économiste de la construction. » (celle du moteur, toujours affichée).
- Placé **juste avant** l'encart « Coût des travaux — hypothèses », sous « Dépenses par poste ».
- **Exports** (Word / Excel / PowerPoint, `responseExportModel.ts`) : 2 tableaux « Contrôle du coût des travaux » et
  « … — ventilation » + une note (verdict + mention). **PDF : non fait** — l'export PDF de la réponse
  (`utils/exportCopilotPdf.ts`) n'exporte aucun tableau du bilan (pas même l'encart « Coût des travaux » existant) : à
  traiter avec le reste du bilan dans un lot PDF.

### Interrupteur du site
`VITE_CHIFFRAGE_CONTROLE=actif` (même mécanisme que `VITE_MISSION_SUIVI_MODULES` : `import.meta.env`, valeur exacte
« actif »). Éteint, ou `controle_cout` absent (serveur `COPILOT_CHIFFRAGE_CONTROLE` éteint) : **carte et export identiques
à l'octet** (testé). Les DEUX doivent être allumés pour voir l'encart.

### AVANT / APRÈS

`CopilotFinancialCard.tsx` — imports

AVANT
```tsx
import { CoutTravauxBilan } from '../rendu/composants/CoutTravauxBilan';
```
APRÈS
```tsx
import { CoutTravauxBilan } from '../rendu/composants/CoutTravauxBilan';
// CHIFFRAGE-2 : contrôle du coût des travaux (interrupteur du site VITE_CHIFFRAGE_CONTROLE, éteint par défaut).
import { controleCoutSiteActif, lireControleCoutBilan } from '../rendu/controleCoutBilan';
import { ControleCoutBilan } from '../rendu/composants/ControleCoutBilan';
```

`CopilotFinancialCard.tsx` — interrupteur, signature, lecture, rendu

AVANT
```tsx
const euros = (v: number) => …
export function CopilotFinancialCard({ call, onSend }: { call: ActiveToolCall; onSend?: (text: string) => void }) {
…
  const coutTravaux = lireCoutTravauxBilan(data);
  const cell = …
…
    {coutTravaux && <CoutTravauxBilan affiche={coutTravaux} />}
```
APRÈS
```tsx
const CONTROLE_COUT_SITE_ACTIF = controleCoutSiteActif((import.meta as { env?: Record<string, unknown> }).env);
const euros = (v: number) => …
export function CopilotFinancialCard({ call, onSend, controleCoutActif = CONTROLE_COUT_SITE_ACTIF }: { call: ActiveToolCall; onSend?: (text: string) => void; controleCoutActif?: boolean }) {
…
  const coutTravaux = lireCoutTravauxBilan(data);
  // CHIFFRAGE-2 : contrôle du coût (data.controle_cout, COPILOT_CHIFFRAGE_CONTROLE côté serveur) ; site éteint ou absent → null.
  const controleCout = controleCoutActif ? lireControleCoutBilan(data) : null;
  const cell = …
…
    {controleCout && <ControleCoutBilan affiche={controleCout} />}
    {coutTravaux && <CoutTravauxBilan affiche={coutTravaux} />}
```

`responseExportModel.ts`

AVANT
```ts
import { lireCoutTravauxBilan, tableauCoutTravauxBilan } from '../rendu/coutTravauxBilan.ts';
…
export function buildResponseReport(params: { response: ChatMessage; question?: string | null }, exportedAt = …): ResponseReport {
…
      const coutTravaux = lireCoutTravauxBilan(d);
      if (coutTravaux) { … }
```
APRÈS
```ts
import { lireCoutTravauxBilan, tableauCoutTravauxBilan } from '../rendu/coutTravauxBilan.ts';
import { controleCoutSiteActif, lireControleCoutBilan, tableauxControleCoutBilan } from '../rendu/controleCoutBilan.ts';
…
/** CHIFFRAGE-2 : interrupteur du site VITE_CHIFFRAGE_CONTROLE (éteint par défaut ; hors Vite, ex. tests Node : éteint). */
const CONTROLE_COUT_SITE_ACTIF = controleCoutSiteActif((import.meta as { env?: Record<string, unknown> }).env);

export function buildResponseReport(params: { response: ChatMessage; question?: string | null; controleCout?: boolean }, exportedAt = …): ResponseReport {
…
      // CHIFFRAGE-2 : contrôle du coût des travaux (site allumé ET data.controle_cout présent) ; sinon rien d'ajouté.
      const controleCout = (params.controleCout ?? CONTROLE_COUT_SITE_ACTIF) ? lireControleCoutBilan(d) : null;
      if (controleCout) { section.tables.push(...tableauxControleCoutBilan(controleCout)); section.notes.push(`Contrôle du coût des travaux : ${controleCout.titreVerdict}. ${controleCout.mention}`); }
      const coutTravaux = lireCoutTravauxBilan(d);
      if (coutTravaux) { … }
```

---

## 2. Lot 2 — zone A bis dans `couts-construction-v1`

### Constat vérifié en base (LECTURE SEULE, 16/12/2026)
- `couts_zone_coefficient` (périmètre `zone_abc`, millésime 2026) : clés exactes `A` 1,200 · **`Abis` 1,300** · `B1` 1,100 · `B2` 1,000 · `C` 0,950.
- `zonage_abc.zone` : `A` 870 communes · **`Abis` 134** · `B1` 2 383 · `B2` 3 162 · `C` 28 326.
- La fonction faisait `normStr(zone)?.toUpperCase()` (→ `ABIS`) pour la zone reçue, et `String(z.zone).toUpperCase()`
  pour la zone lue dans `zonage_abc` (→ `ABIS`), puis `.eq('cle', zone)` : **aucune ligne** → coefficient 1,00 et
  avertissement « Aucune zone ABC appliquée ». Les 134 communes A bis étaient chiffrées au tarif B2 (−23 %).

### Correctif
Nouveau module pur `couts-construction-v1/zone.ts` : `cleZoneAbc()` rend la clé EXACTE de la table quelle que soit
l'écriture (« A bis », « ABIS », « abis », « a_bis » → `Abis`). Pour A, B1, B2, C : **même clé qu'avant** (testé :
identique à l'ancien `toUpperCase()`). Valeur inconnue : majuscules comme avant (la recherche échoue comme avant).

**Pas d'interrupteur** : seuls les montants des communes en A bis changent (de ×1,00 à ×1,30, ce qui est la valeur voulue
par la table) ; aucun autre montant ne bouge. Proposition : livrer sans interrupteur (décision D-CH2-1).

Autres endroits vérifiés : `controleCoutTravaux.ts` (`normaliserZone`, déjà insensible à la casse : OK) ;
`chiffrage-controle-m13.ts` (regex `/i` : OK) ; `etude-parcelle-v1` (met tout en majuscules puis compare à `ABIS` : cohérent,
OK). Hors périmètre, à noter : `copilot-chat/index.ts` l. 8368 (`zone` de l'outil Loc'Avantages comparée sensible à la casse
à `'Abis'`) — le schéma de l'outil impose l'énumération `Abis|A|B1|B2|C`, donc sans effet en pratique ; non touché
(copilot-chat interdit).

### AVANT / APRÈS (`couts-construction-v1/index.ts`)

AVANT
```ts
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
…
  let zone = normStr(body.zone_abc)?.toUpperCase();
…
      if (z?.zone) { zone = String(z.zone).toUpperCase(); zoneSource = 'zonage_abc'; }
```
APRÈS
```ts
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
// CHIFFRAGE-2 : clé de zone ABC écrite comme dans la table (« Abis » et non « ABIS »).
import { cleZoneAbc } from './zone.ts';
…
  // CHIFFRAGE-2 : avant, `normStr(body.zone_abc)?.toUpperCase()` donnait « ABIS », absent de la table (clé « Abis »).
  let zone = cleZoneAbc(body.zone_abc);
…
      // CHIFFRAGE-2 : la table zonage_abc écrit « Abis » ; l'ancien toUpperCase() le rendait introuvable ensuite.
      if (z?.zone) { zone = cleZoneAbc(String(z.zone)); zoneSource = 'zonage_abc'; }
```
Effet visible : pour une commune A bis, `stats.calcul.zone_abc` vaut `Abis` (avant : `null`), `coefficient_zone` 1,3,
le résumé dit « × coefficient zone Abis 1.30 » et l'avertissement « Aucune zone ABC appliquée » disparaît.

**Fonction : `couts-construction-v1`, verify_jwt = TRUE** (`supabase/config.toml`) → déployer SANS `--no-verify-jwt`.

---

## 3. Lot 3 — stationnement en sous-sol compté au bilan

### Ce qui est fait (module partagé seulement)
- `_shared/finance/sousSolBilan.ts` (**nouveau**, pur) : interrupteur `COPILOT_CHIFFRAGE_SOUS_SOL` (lu par `valeurInterrupteur`,
  secret individuel ou liste `COPILOT_INTERRUPTEURS`, valeur exacte « actif ») ; `sousSolACompter(places, avecDpgf)` →
  places × `COUT_PLACE_SOUS_SOL.central` (25 000 € HT, constante UNIQUE déjà dans `controleCoutTravaux.ts`), fourchette
  18 000 – 38 000 €/place, source « [H] … hypothèse Mimmoza à valider », phrase prête à dire.
- `_shared/finance/bilan/programme.ts` : champ facultatif `EntreesProgramme.stationnementsEur` → poste direct du moteur
  `construction.stationnementsEur` (« Stationnements ») + hypothèse « Stationnements (forfait) ». **Absent : entrées du moteur
  strictement identiques** (testé).
- `_shared/finance/chatBilan.ts` (`calculerBilanProgramme`) : interrupteur allumé, `places_sous_sol` > 0 et **pas de DPGF**
  de la maquette (double compte possible) → poste ajouté ; `data.sous_sol_compte` ; consigne en tête du message
  (« STATIONNEMENT EN SOUS-SOL : dis « sous_sol_compte.phrase » telle quelle »). Le contrôle du coût (CHIFFRAGE-1) voit
  alors le poste : « un poste stationnement / sous-sol est compté dans le bilan », plus de marge « avec sous-sol » à part,
  ligne « Stationnements » dans la ventilation.
- Le poste suit le scénario « Travaux +10 % » (rejoué par le moteur). Il **n'entraîne pas** de VRD / aléas / MOE / BET / DO
  en % (poste direct du moteur, comme terrassement ou ascenseurs) → la marge comptée est un peu moins sévère que
  l'estimation « avec sous-sol » de CHIFFRAGE-1 (qui ajoutait le sous-sol au ratio). Exemple FICTIF (1 190 m² SDP,
  4 804 €/m², foncier 400 000 €, 16 places) : marge 12,0 % → **1,9 %** comptée (estimation CHIFFRAGE-1 : −0,9 %). Voir D-CH2-3.

### Ce qui reste à brancher (copilot-chat, non touché)
1. **Le champ `places_sous_sol` n'est montré au modèle que si `COPILOT_CHIFFRAGE_CONTROLE` est allumé**
   (`schemaBilanFinancierAvecControle`, `copilot-chat/agent/bilan-durees.ts`). Donc `COPILOT_CHIFFRAGE_SOUS_SOL` n'a d'effet
   dans le chat **qu'avec `COPILOT_CHIFFRAGE_CONTROLE` allumé** (ou après un petit lot qui ajoute ce seul champ au schéma
   quand le sous-sol est allumé).
2. **M13 (mission à la carte)** appelle le moteur par `mission-carte-reels.ts` / `chiffrage-controle-m13.ts`, pas par
   `calculerBilanProgramme` : le sous-sol n'y est pas compté. Il faudrait lire les places de M06 / de la maquette et passer
   `stationnementsEur` aux entrées du programme de M13 — lot copilot-chat à part.
3. Pas de re-déploiement nécessaire d'une autre fonction que `copilot-chat` (le code partagé est embarqué dans sa copie).

### AVANT / APRÈS

`chatBilan.ts` — import, options, interrupteur

AVANT
```ts
import { chiffrageControleActif, controlerCoutTravaux, type GammeControle, type TypologieControle } from './controleCoutTravaux.ts';
…
export interface OptionsBilan { readonly durees?: boolean; readonly hypothesesCout?: boolean; readonly controleCout?: boolean }
…
  ...(chiffrageControleActif(lire) ? { controleCout: true } : {}),
});
```
APRÈS
```ts
import { chiffrageControleActif, controlerCoutTravaux, type GammeControle, type TypologieControle } from './controleCoutTravaux.ts';
import { chiffrageSousSolActif, sousSolACompter } from './sousSolBilan.ts';
…
export interface OptionsBilan { readonly durees?: boolean; readonly hypothesesCout?: boolean; readonly controleCout?: boolean; readonly sousSol?: boolean }
…
  ...(chiffrageControleActif(lire) ? { controleCout: true } : {}),
  // CHIFFRAGE-2 (COPILOT_CHIFFRAGE_SOUS_SOL, éteint par défaut : clé absente, sortie d'avant).
  ...(chiffrageSousSolActif(lire) ? { sousSol: true } : {}),
});
```

`chatBilan.ts` — entrées du programme

AVANT
```ts
  const p0: EntreesProgramme = {
    titre: …
  };
  // BRANCHEMENTS-CHAT-1 : sans complément, `p` EST `p0` (même objet).
  const p = avecComplementProgramme(p0, complement);
```
APRÈS
```ts
  const pSaisi: EntreesProgramme = {
    titre: …
  };
  // CHIFFRAGE-2 (COPILOT_CHIFFRAGE_SOUS_SOL, éteint : `sousSol` est null et `p0` EST `pSaisi`, même objet) : places en
  // sous-sol déclarées et aucun poste de stationnement → poste « Stationnements » = places × coût par place [H].
  // Jamais avec une DPGF de la maquette (le sous-sol peut déjà y être chiffré). Ajouté AVANT le complément : `p !== p0`
  // continue de signifier « DPGF du contexte appliquée ».
  const sousSol = (options.sousSol ?? optionsDeLEnvironnement().sousSol) ? sousSolACompter(input.places_sous_sol, !!complement?.travauxParLot.lots.length) : null;
  const p0: EntreesProgramme = sousSol ? {
    ...pSaisi, stationnementsEur: sousSol.montant_eur,
    provenances: { ...pSaisi.provenances, stationnementsEur: 'defaut' }, sources: { ...pSaisi.sources, stationnementsEur: sousSol.source },
  } : pSaisi;
  // BRANCHEMENTS-CHAT-1 : sans complément, `p` EST `p0` (même objet).
  const p = avecComplementProgramme(p0, complement);
```

`chatBilan.ts` — sortie

AVANT
```ts
    message: (controle ? 'CONTRÔLE DU COÛT DES TRAVAUX : … ' : '') + …,
…
      ...(controle ? { controle_cout: controle } : {}),
    },
```
APRÈS
```ts
    message: (sousSol ? `STATIONNEMENT EN SOUS-SOL : dis « sous_sol_compte.phrase » telle quelle (poste ajouté au bilan, hypothèse à valider). ` : '') + (controle ? 'CONTRÔLE DU COÛT DES TRAVAUX : … ' : '') + …,
…
      ...(controle ? { controle_cout: controle } : {}),
      ...(sousSol ? { sous_sol_compte: sousSol } : {}),
    },
```

`bilan/programme.ts`

AVANT
```ts
  readonly travauxParLot?: { readonly lots: readonly LotTravaux[]; readonly source: string };
…
    hyps.push({ cle: 'coutTravauxEurM2Sdp', … '[H] défaut du moteur …' });
  }
…
    construction: { base, ...(fini(tx.aleasPct) ? { aleasPct: tx.aleasPct } : {}) },
```
APRÈS
```ts
  readonly travauxParLot?: { readonly lots: readonly LotTravaux[]; readonly source: string };
  /**
   * CHIFFRAGE-2 — poste direct « Stationnements » (forfait € HT, ex. places en sous-sol × coût par place). Absent :
   * entrées du moteur STRICTEMENT identiques à avant (aucune clé ajoutée).
   */
  readonly stationnementsEur?: number;
…
    hyps.push({ cle: 'coutTravauxEurM2Sdp', … '[H] défaut du moteur …' });
  }
  // CHIFFRAGE-2 : stationnements (forfait) seulement s'ils sont fournis ; absents → aucune hypothèse ni clé ajoutée.
  const stationnements = fini(p.stationnementsEur) && p.stationnementsEur > 0 ? p.stationnementsEur : null;
  if (stationnements !== null) fournie('stationnementsEur', 'Stationnements (forfait)', stationnements, '€ HT');
…
    construction: { base, ...(fini(tx.aleasPct) ? { aleasPct: tx.aleasPct } : {}), ...(stationnements !== null ? { stationnementsEur: stationnements } : {}) },
```

---

## 4. Fichiers

| Fichier | Nature |
|---|---|
| `src/spaces/copilot/rendu/controleCoutBilan.ts` | nouveau — lecture / mise en forme, interrupteur du site |
| `src/spaces/copilot/rendu/composants/ControleCoutBilan.tsx` | nouveau — encart |
| `src/spaces/copilot/rendu/controleCoutBilan.test.ts` | nouveau — 9 tests (npm test) |
| `src/spaces/copilot/components/CopilotFinancialCard.tsx` | modifié — encart branché |
| `src/spaces/copilot/exports/responseExportModel.ts` | modifié — tableaux et note d'export |
| `supabase/functions/couts-construction-v1/zone.ts` | nouveau — clé de zone |
| `supabase/functions/couts-construction-v1/zone.test.ts` | nouveau — 4 tests |
| `supabase/functions/couts-construction-v1/index.ts` | modifié — 2 lignes + import |
| `supabase/functions/_shared/finance/sousSolBilan.ts` | nouveau — interrupteur et poste sous-sol |
| `supabase/functions/_shared/finance/sousSolBilan.test.ts` | nouveau — 7 tests |
| `supabase/functions/_shared/finance/bilan/programme.ts` | modifié — champ `stationnementsEur` |
| `supabase/functions/_shared/finance/chatBilan.ts` | modifié — option `sousSol`, poste, `data.sous_sol_compte` |

Aucun test existant ni golden modifié. `copilot-chat/` non modifié.

---

## 5. Vérifications (conteneur 2 cœurs, contre a5519e92)

| Contrôle | a5519e92 (référence) | chiffrage-2 |
|---|---|---|
| `npx tsc -b` (site) | 0 | **0** |
| tsc `copilot-chat/index.ts` (`__outils__/tsc/tsconfig.index.json`) | 0 | **0** (+ configuration temporaire non commitée ajoutant `couts-construction-v1/index.ts` et les 2 tests de fonctions : 0) |
| `npm test` | 2 545 / 2 529 / 0 échec | **2 554 / 2 538 / 0 échec** (+9 : `controleCoutBilan.test.ts`), 16 ignorés (inchangé) |
| tests fonctions (455 fichiers, un processus par fichier, `deno-node.mjs`) | 3 141 verts / 16 rouges connus | **3 152 verts** (+11 : `sousSolBilan.test.ts` 7, `zone.test.ts` 4) / **16 rouges, les mêmes fichiers** (extractionPdf, agent-action-envoyer, C9, contrat-sql, extension-sql, studio-sql, studio, vis04/10/14/18b/19-sql, interior-architect ×4) |
| taille copilot-chat (copie de déploiement) | 3 830 516 o | **3 832 960 o** (321 fichiers ; plafond 4 000 000) |

---

## 6. Ce que verra Albé

- **Tout éteint (après déploiement)** : rien ne change, sauf la **zone A bis** (lot 2) : pour une commune A bis (ex. Paris
  et petite couronne), `get_couts_construction` donne maintenant barème × **1,30** (au lieu de ×1,00) — par ex. collectif R+4
  standard 2 100 € → 2 730 €/m² SDP (avant indexation BT01) — et ne dit plus « aucune zone ABC appliquée ». Cela se
  répercute sur le coût au barème de M13 (COHERENCE_1) et du chat pour ces communes seulement.
- **`COPILOT_CHIFFRAGE_CONTROLE` + `VITE_CHIFFRAGE_CONTROLE` allumés** : sous « Dépenses par poste » de la carte du bilan,
  l'encart « Contrôle du coût des travaux » : en rouge « ATTENTION — coût des travaux SOUS la fourchette de référence : la
  marge est probablement surestimée », la fourchette bas/centre/haut, les marges rejouées (ex. FICTIF : 12,0 % → 2,5 % au
  centre, −36,9 % en haut), « Stationnement en sous-sol (16 places) — NON compté au bilan ≈ 400 000 € HT », la ventilation
  repliée et la mention « à valider par un économiste de la construction ». Les exports Word / Excel / PowerPoint de la
  réponse portent les mêmes tableaux.
- **+ `COPILOT_CHIFFRAGE_SOUS_SOL`** : le bilan compte le poste « Stationnements 400 000 € » (marge FICTIVE 12,0 % → 1,9 %),
  le copilote le dit en premier, et l'encart affiche « … — compté au bilan ».

---

## 7. Décisions pour Albé

1. **D-CH2-1 — Lot 2 sans interrupteur** : livrer le correctif A bis directement (seules les 134 communes A bis changent,
   vers la valeur que la table prévoit déjà) ? Recommandé : oui.
2. **D-CH2-2 — Allumer `COPILOT_CHIFFRAGE_SOUS_SOL`** : change des montants de bilan (poste ajouté) ; à faire avec
   `COPILOT_CHIFFRAGE_CONTROLE` (sinon le modèle ne voit pas le champ `places_sous_sol`) et après validation du coût par
   place (D-CH1-2 : 25 000 € HT).
3. **D-CH2-3 — Le sous-sol doit-il porter des honoraires / aléas en % ?** Aujourd'hui poste direct (forfait sans MOE, BET,
   DO, aléas, VRD induits), comme terrassement et ascenseurs. Un économiste appliquerait souvent MOE et aléas dessus
   (≈ +15 à 20 % du poste). Option : compter places × 25 000 € comme forfait « tout compris » (actuel) ou ajouter les %.
4. **D-CH2-4 — Sous-sol avec DPGF** : non ajouté quand le coût vient de la DPGF de la maquette (risque de double compte).
   À revoir quand la DPGF dira explicitement si le sous-sol est chiffré.
5. **D-CH2-5 — Allumer `VITE_CHIFFRAGE_CONTROLE`** (Vercel) en même temps que `COPILOT_CHIFFRAGE_CONTROLE`.
6. **D-CH2-6 — Lots suivants** : champ `places_sous_sol` au schéma quand seul le sous-sol est allumé ; sous-sol dans M13 ;
   export PDF du bilan (tous encarts).

---

## 8. Bascule (PowerShell, Albé)

Fonctions à déployer :
- **`couts-construction-v1`** (verify_jwt **true** → SANS `--no-verify-jwt`) — lot 2, effet immédiat sur A bis ;
- **`copilot-chat`** (verify_jwt **false**) — lot 3, inerte tant que `COPILOT_CHIFFRAGE_SOUS_SOL` est éteint ;
- **site** (Vercel, par `git push`) — lot 1, inerte tant que `VITE_CHIFFRAGE_CONTROLE` n'est pas « actif ».
`emails-cycle-vie` / `export-report-v1` (qui embarquent `chatBilan.ts` indirectement) : non requis, à la prochaine MEP.

```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
$ProjectRef = 'fwvrqngbafqdaekbdfnm'
git fetch "$HOME\Downloads\chiffrage-2.bundle" chiffrage-2:chiffrage-2
git checkout main; git merge --ff-only chiffrage-2
# 1. couts-construction-v1 (verify_jwt = true) — correctif A bis
npx supabase functions deploy couts-construction-v1 --project-ref $ProjectRef --yes
# 2. copilot-chat (verify_jwt = false) — inerte tant que COPILOT_CHIFFRAGE_SOUS_SOL est éteint
node scripts/preparer-deploiement.mjs copilot-chat
if ($LASTEXITCODE -eq 0) { node scripts/taille-fonction.mjs copilot-chat --max 4000000 }
if ($LASTEXITCODE -eq 0) { npx supabase functions deploy copilot-chat --project-ref $ProjectRef --no-verify-jwt --yes }
# 3. site
git push origin main
```
Allumages (APRÈS les décisions) :
```powershell
# serveur : partir de la VRAIE valeur actuelle de COPILOT_INTERRUPTEURS (tableau de bord Supabase)
$Actuels = '<valeur actuelle de COPILOT_INTERRUPTEURS>'
$Liste = $Actuels + ',COPILOT_CHIFFRAGE_CONTROLE,COPILOT_CHIFFRAGE_SOUS_SOL'
npx supabase secrets set "COPILOT_INTERRUPTEURS=$Liste" --project-ref $ProjectRef
# site : variable Vercel VITE_CHIFFRAGE_CONTROLE = actif (Production) — tableau de bord Vercel > Settings > Environment
# Variables, puis « Redeploy » (variable lue à la construction). Avec la CLI Vercel, si elle est installée :
npx vercel env add VITE_CHIFFRAGE_CONTROLE production
npx vercel --prod
```
Retour : `npx supabase secrets set "COPILOT_INTERRUPTEURS=$Actuels" --project-ref $ProjectRef` ; retirer la variable Vercel
(`npx vercel env rm VITE_CHIFFRAGE_CONTROLE production`) et redéployer. Correctif A bis : `git checkout a5519e92 -- supabase/functions/couts-construction-v1`
puis redéployer `couts-construction-v1`.

Essais : (1) chat « Coût de construction d'un collectif R+4 standard à Paris » → « × coefficient zone Abis 1.30 » ;
(2) chat « Bilan promoteur : 1 190 m² de SDP en R+4, zone A, 4 804 €/m² TTC, terrain 400 000 €, 16 places en sous-sol » →
encart rouge « ATTENTION… » sur la carte, puis poste « Stationnements » au bilan si le sous-sol est allumé.
