# M13B-TRESORERIE-1 — M13b « Trésorerie et TRI » livrable dans une mission à la carte (18/12/2026)

Branche `m13b-tresorerie-1`, partie de `gh/main` = ba209ba4 (production, MEP 57). Seul agent à modifier `copilot-chat`.
Suite de : M17-RESERVE-1 (lot 2, « M13b préparé »), BANQUE-MOTEUR-1, BANQUE-REPRISE-1, BILAN-DUREES-1.

## 1. État des lieux (avant ce lot)

| Élément | État trouvé |
|---|---|
| Grille (`catalogue.ts`) | M13b « Trésorerie et TRI », 29 € HT, **« bientôt »**, exécutant `edge`, dépend de **M13 (obligatoire)** ; M17 le cite en **« conseillé »** |
| Interrupteur `COPILOT_MISSION_M13B_TRESORERIE` | existe (`_shared/mission-carte/sans-amont.ts`), éteint ; allumé : M13 garde `entrees_tresorerie`, exécutant et préalable M13b branchés |
| `copilot-chat/agent/mission-m13b.ts` | exécutant préparé : bilan de M13 rejoué **à l’euro** (sinon panne), plan mensuel, besoin maximal, encours du crédit, TRI opération / fonds propres, contrôle R261-14, postes bancaires à chiffrer, réserve « programme non vérifié » |
| Pré-vol | grille « disponible » + interrupteur éteint → « impossible ici » (jamais vendu pour rien) |
| Moteur (`_shared/finance/bilan/`) | calendrier (`calendrier.ts`, durées 3/6/3/18/24 mois [H]), VEFA à l’avancement plafonné à 95 %, jalons R261-14 seulement si avancements donnés (`JALONS_VEFA_A_VALIDER` = null, à fixer par Albé), `van()` dans `tri.ts` |
| `COPILOT_BILAN_TRESORERIE` | interrupteur de l’OUTIL `calculer_bilan_financier` (champs trésorerie de sa sortie et classeur du site) — **indépendant de M13b** |

**Manquait** pour la demande : VAN (opération et fonds propres), calendrier par phase avec sa source, dépenses/recettes
par période, plan de financement (fonds propres, crédit, VEFA, GFA), frais financiers expliqués, lecture des fonds propres
quand aucun apport n’est saisi (TRI FP « non calculable » sinon), et la citation de M13b dans le dossier banque M17.

## 2. Ce que fait M13b maintenant (même interrupteur, même moteur, bilan de M13 intact)

1. Indicateurs : durée, besoin maximal, encours maximal du crédit, fonds propres, tirages, intérêts, frais financiers,
   **TRI et VAN de l’opération**, **TRI et VAN des fonds propres**.
2. **VAN** : flux mensuels, mois 0 non actualisé, taux mensuel = (1 + a)^(1/12) − 1 (même convention que le TRI annualisé).
   Taux : saisie `taux_actualisation_projet_pct` sinon **taux du crédit du bilan** ([H] s’il est par défaut) ; saisie
   `taux_actualisation_fonds_propres_pct` sinon **`TAUX_ACTUALISATION_FP_A_VALIDER` = 15 % [H]** (à fixer par Albé).
3. **Plan de financement** : fonds propres, crédit (encours max, taux), appels de fonds VEFA encaissés avant livraison,
   GFA (montant saisi, sinon « à chiffrer », jamais supposée).
4. **Calendrier** calé sur les durées du bilan de M13 (mêmes règles que le moteur) : promesse, permis, purge, travaux,
   commercialisation — période, durée, source (« donnée de l’utilisateur » ou [H]) ; mois de l’acte et de la livraison.
5. **Dépenses et recettes par période** (avant l’acte / acte → livraison / après) : foncier, travaux, honoraires, taxes,
   commercialisation, structure, frais financiers, recettes VEFA.
6. **Frais financiers expliqués** (portage du foncier, coût d’un mois de permis) — sans saisies banque seulement.
7. **Variante indicative** quand AUCUN apport n’est saisi : apport = **`PART_FONDS_PROPRES_A_VALIDER` = 10 % du coût
   total [H]** → encours, frais financiers, résultat, TRI et VAN des fonds propres ; titrée « ce n’est PAS le bilan de M13 ».
8. Contrôle R261-14, postes à chiffrer, puis le tableau **mois par mois en dernier**, coupé (et la coupure dite) s’il
   dépasse le bloc de 19 000 caractères (avant : la mention finale pouvait être coupée).
9. **M17** : si M13b est LIVRÉ dans la mission, ligne « Trésorerie et TRI » (besoin max, crédit, FP, durée, TRI, VAN),
   source « Trésorerie et TRI — calcul Mimmoza ». M13b non livré (toujours aujourd’hui) : dossier identique.

Ordre d’exécution : M13 → M13b → M17 (niveau topologique, puis rang du catalogue ; testé).

## 3. AVANT / APRÈS

### `copilot-chat/agent/mission-m13b.ts` — imports
AVANT
```ts
import { lireEntreesBanque, type EntreesBanqueLues } from '../../_shared/finance/bilan/tresorerieProgramme.ts';
import { texteReserveProgramme } from './mission-carte-documents.ts';
```
APRÈS
```ts
import { lireEntreesBanque, type EntreesBanqueLues } from '../../_shared/finance/bilan/tresorerieProgramme.ts';
import { calendrierEtFraisFinanciers } from '../../_shared/finance/bilan/calendrier.ts';
import { van } from '../../_shared/finance/bilan/tri.ts';
import { texteReserveProgramme } from './mission-carte-documents.ts';
```

### `mission-m13b.ts` — constantes (ajout après `CLE_FONDS_PROPRES`)
APRÈS
```ts
export const CLE_TAUX_ACTUALISATION_PROJET = 'taux_actualisation_projet_pct';
export const CLE_TAUX_ACTUALISATION_FP = 'taux_actualisation_fonds_propres_pct';
export const TAUX_ACTUALISATION_FP_A_VALIDER = 15;   // [H] à fixer par Albé
export const PART_FONDS_PROPRES_A_VALIDER = 10;      // [H] % du coût total, variante indicative, à fixer par Albé
```

### `mission-m13b.ts` — préalable
AVANT
```ts
  const fp = num(CLE_FONDS_PROPRES, 1e12);
  const out: Obj = {
    ...
    ...(fp !== undefined ? { fondsPropresEur: fp } : {}),
```
APRÈS
```ts
  const fp = num(CLE_FONDS_PROPRES, 1e12);
  const tap = num(CLE_TAUX_ACTUALISATION_PROJET, 100);
  const taf = num(CLE_TAUX_ACTUALISATION_FP, 100);
  const out: Obj = {
    ...
    ...(fp !== undefined ? { fondsPropresEur: fp } : {}),
    ...(tap !== undefined ? { tauxActualisationProjetPct: tap } : {}),
    ...(taf !== undefined ? { tauxActualisationFpPct: taf } : {}),
```

### `mission-m13b.ts` — exécutant (extraits)
AVANT
```ts
    const LIB_JALON = { fondations: 'achèvement des fondations', hors_eau: 'mise hors d’eau', achevement: 'achèvement' } as const;
    ...
      `| TRI de l’opération | ${tri(t.tri_operation)} |`,
      `| TRI des fonds propres | ${tri(t.tri_fonds_propres)} |`,
      '\n**Mois par mois** …', …, ...mois.slice(0, 120).map(ligneMois),
      ...(av ? [ … `- Plafond ${x.plafond_pct} % à l’${LIB_JALON[x.jalon]} : …` ] : []),
      …
      `\nCalendrier, taux du crédit et rythme des ventes : valeurs [H] du moteur sauf saisie. _${MENTION_PROFESSIONNEL}_`,
    ].join('\n');
    const bloc: Bloc = { type: 'texte', markdown: md.slice(0, 19_000), resume: `Trésorerie : besoin maximal …, TRI fonds propres …` };
    …
      donnees: { tresorerie: t, mois: mois.length, …appels_fonds_vefa, postes_a_chiffrer: postes, saisies_banque: saisie, …programme_non_verifie },
```
APRÈS
```ts
    const LIB_JALON = { fondations: 'à l’achèvement des fondations', hors_eau: 'à la mise hors d’eau', achevement: 'à l’achèvement' } as const;
    const cf = calendrierEtFraisFinanciers(base);           // calendrier du bilan de M13 (mêmes règles que le moteur)
    const periodes = depensesParPeriode(mois, moisActe, livraison);
    const vanOp = { taux_pct: tap ?? tauxCredit, provenance: …, valeur_eur: vanAnnuelle(fluxOperation(mois), tap ?? tauxCredit) };
    const vanFp = aDesApports(mois) ? { taux_pct: tauxFp, …, valeur_eur: vanAnnuelle(fluxFondsPropres(mois), tauxFp) } : null;
    const rv = sansApportSaisi && fpH > 0 ? bilanProgramme({ ...entreesT, fondsPropresEur: fpH }, { tresorerieMensuelle: true }) : null;
    …
      `| TRI de l’opération | … |`, `| VAN de l’opération (à … par an, …) | … |`,
      `| TRI des fonds propres | … |`, `| VAN des fonds propres | … |`,
      '**Plan de financement**' …, '**Calendrier**' …, '**Dépenses et recettes par période**' …,
      '**Frais financiers expliqués**' (sans saisie), '**Variante indicative — apport … [H]**' (sans apport saisi),
      appels de fonds VEFA, postes à chiffrer, puis '**Mois par mois**' (coupé si besoin, coupure dite), pied.
    const bloc: Bloc = { type: 'texte', markdown, resume: `Trésorerie : besoin maximal …, TRI opération …, TRI fonds propres …` };
      donnees: { …avant…, van, calendrier, depenses_par_periode, financement, variante_fonds_propres? },
```
Nouvelles fonctions pures exportées : `vanAnnuelle(flux, tauxAnnuelPct)`, `depensesParPeriode(mois, moisActe, livraison)`.
Artefact (`tresorerie:<idu>:<empreinte>`) inchangé.

### `copilot-chat/agent/mission-carte-documents.ts` (M17)
AVANT
```ts
      ] : [['Bilan à rebours', … , `${nomModule('M13')} — calcul Mimmoza`]]),
    ];
```
APRÈS
```ts
      ] : [['Bilan à rebours', … , `${nomModule('M13')} — calcul Mimmoza`]]),
      // M13B-TRESORERIE-1 : M13b (conseillé) LIVRÉ dans la mission → cité (sinon, toujours aujourd'hui : ligne absente).
      ...ligneTresorerieM13b(c),
    ];
```
+ `export function ligneTresorerieM13b(c)` (pure ; `[]` si M13b non livré).

Aucun autre fichier de code modifié ; aucun registre commun touché (catalogue, exécuteurs, `sans-amont.ts` inchangés).

## 4. Cas Ascain (ff752070 : 12 logements, 875 m² SDP, CA 2 978 480 € HT, coût 2 792 871 € HT, foncier saisi 100 000 €)

| Indicateur | Valeur |
|---|---|
| Durée | 30 mois (acte au mois 13, livraison fin du mois 30, solde au mois 31) |
| Besoin maximal / encours max du crédit | 510 261 € / 510 261 € |
| Frais financiers (dont intérêts) | 27 976 € (19 976 €, dont 3 929 € de portage du foncier ; taux 4 % [H]) |
| TRI de l’opération | 37,2 % |
| VAN de l’opération (4 % [H]) | 177 489 € |
| TRI / VAN des fonds propres | non calculables (aucun apport) |
| Variante [H] apport 10 % du coût = 279 287 € | crédit max 223 264 €, frais financiers 12 998 €, résultat 200 587 € (M13 : 185 609 €), **TRI FP 32,01 %**, **VAN FP (15 % [H]) 80 135 €** |
| VEFA encaissées avant livraison | 2 829 556 € (95 %) |
| Avant l’acte | 124 766 € honoraires, 74 462 € commercialisation, 4 181 € frais financiers, 0 € recette |

## 5. Tests

Nouveau : `supabase/functions/copilot-chat/agent/m13b-tresorerie-1.test.ts` (**5 tests**) : Ascain (montants exacts),
saisies (apport, taux, GFA, valeur illisible), convention VAN, **mission réelle après ouverture de M13b dans une nouvelle
grille** (M13 → M13b → M17 livrés, M17 cite M13b), grille ouverte + interrupteur éteint → « impossible ici ».
Aucun test existant ni golden modifié ; `m17-reserve-1.test.ts` (14) vert.

| Contrôle | Référence (MEP 57) | m13b-tresorerie-1 |
|---|---|---|
| `npm test` | 2 747 / 2 731 / 0 | **2 747 / 2 731 / 0** (16 ignorés) |
| `npx tsc -b` | 0 | **0** |
| tsc `copilot-chat/index.ts` (`__outils__/tsc/tsconfig.index.json`) + nouveau test | 0 | **0** |
| tests des fonctions (477 fichiers, un processus par fichier) | 16 + MM5 rouges connus | **3 345 verts ; 17 fichiers rouges = les 16 connus + marche-melanges-5 (MM5)** |
| `node scripts/preparer-deploiement.mjs copilot-chat` | 3 927 557 o | **copie 332 fichiers, 3937065 octets** (+9 508 ; marge 62 935) |
| `npx vite build` | — | non lancé (site inchangé, disque saturé) |

## 6. Interrupteurs et grille — ce qu’Albé fait

1. Déployer `copilot-chat` (rien ne change tant que l’interrupteur est éteint).
2. Allumer **`COPILOT_MISSION_M13B_TRESORERIE=actif`** (secret ou liste `COPILOT_INTERRUPTEURS`). Seul, sans effet visible.
3. **Administration › Tarifs › Prix modifiables** : ligne **M13b « Trésorerie et TRI »**, colonne Statut **« Bientôt » →
   « Ouvert »** (prix : 29 € HT tel quel, ou à décider), puis **Publier** (nouvelle grille, active aussitôt). Dans cet ordre :
   grille ouverte avant l’interrupteur = M13b « impossible ici » (jamais vendu).
4. **`COPILOT_BILAN_TRESORERIE` n’est PAS nécessaire** pour M13b (il ne règle que la sortie de l’outil du chat
   `calculer_bilan_financier` et le classeur du site). L’allumer reste une décision séparée (BANQUE-REPRISE-1).
5. Recommandé avec : `COPILOT_MISSION_M17_SOUS_RESERVE` (déjà décrit) — sans effet sur M13b hors cas « M13 sans M06 ».

## 7. Décisions pour Albé

- **D-M13B-1** — Taux d’actualisation des fonds propres par défaut : 15 % [H] (`TAUX_ACTUALISATION_FP_A_VALIDER`).
- **D-M13B-2** — Apport de la variante indicative : 10 % du coût total [H] (`PART_FONDS_PROPRES_A_VALIDER`).
- **D-M13B-3** — Appels de fonds VEFA : le moteur appelle à l’avancement linéaire plafonné à 95 % ; les paliers 35 % /
  70 % de l’art. R261-14 restent « non vérifiables » tant que `JALONS_VEFA_A_VALIDER` (avancement des travaux à
  l’achèvement des fondations et à la mise hors d’eau, en % de la durée des travaux) n’est pas fixé. Proposition à
  valider : fondations ≈ 20 %, hors d’eau ≈ 55 % de la durée des travaux (ordre de grandeur, aucune source publique).
  Les saisies `appels_fonds_vefa: "jalons"` + avancements sont déjà lues par le préalable de M13b.
- **D-M13B-4** — Prix de M13b dans la grille (29 € HT aujourd’hui).
- **D-M13B-5** — Le PDF « Dossier banque » du site ne reprend pas encore la ligne M13b (seul le texte M17 du chat la porte).

## 8. Bascule (PowerShell, Albé)

Fonction à redéployer : **copilot-chat** seulement (`verify_jwt = false`, `--no-verify-jwt`). Aucune migration.
