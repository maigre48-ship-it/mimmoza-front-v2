# TRI-SIGNIFICATIF-1 — TRI « non significatif » dans M13b et dans le dossier banque (M17)

Date : 19/12/2026 — agent TRI-SIGNIFICATIF-1 — branche `tri-significatif-1` (base `mep-60` = main 470519e8).

## Constat de production

Mission `5cadb14d` (19/12, Ascain, 12 logements, prix de vente saisi 5 200 € HT/m² SHAB, foncier saisi 100 000 €,
travaux M12a par lot 1 614 843 € HT, aucun apport saisi) : M13b « Trésorerie et TRI » affiche
« TRI de l’opération 282,28 % » et, dans la variante d’apport de 10 % [H], « TRI des fonds propres 161,05 % ».
Le dossier banque (M17) reprend la ligne « TRI de l’opération 282,28 % ».

Les chiffres sont justes (le moteur n’est pas en cause) : besoin maximal 409 381 € pour un résultat de 1 498 665 €
(3,66 fois), le crédit et les appels de fonds VEFA portent l’opération. Mais un TRI de cet ordre n’est pas lisible
pour un banquier ou un promoteur.

Entrée reproduite À L’EURO dans le test (lots M12a de la DPGF de la mission, programme souhaité 875,29 m² SDP / 744 m²
SHAB) : CA 3 868 800 € HT, coût 2 370 135 € HT, résultat 1 498 665 €, besoin maximal 409 381 €, frais financiers
18 931 €, TRI 282,28 % ; variante 10 % : apport 237 014 €, résultat 1 508 061 €, TRI FP 161,05 %.

## Règle (hypothèse [H], PAS une convention professionnelle publiée)

Aucune norme publique (ni texte réglementaire, ni référentiel bancaire public) ne fixe de seuil au-delà duquel un TRI
de promotion serait « non significatif ». L’usage du métier est de juger une opération d’abord sur sa marge (sur CA HT
et sur prix de revient) et son besoin en fonds propres ; le TRI n’a de sens que rapporté à un capital réellement engagé.
Les deux seuils ci-dessous sont donc des **hypothèses Mimmoza [H] à valider par Albé** (constantes exportées) :

Un TRI déjà calculé par le moteur est dit **non significatif** quand :
1. il dépasse `SEUIL_TRI_SIGNIFICATIF_PCT` = **100 % par an** ; ou
2. le résultat est positif et le capital engagé (besoin maximal de trésorerie pour le TRI de l’opération, apport pour le
   TRI des fonds propres) est **nul ou inférieur à `PART_CAPITAL_MIN_DU_RESULTAT_PCT` = 10 % du résultat** (multiple > 10).

Bornes : 100 % exactement et 10 % exactement restent affichés (seuils stricts). Un TRI négatif (perte) ou faible reste
toujours affiché. Un TRI non calculable reste « non calculable (motif) » comme avant.

Justification des valeurs : 100 % par an = le capital doublerait chaque année, ordre de grandeur où le TRI ne mesure plus
la rentabilité mais la faiblesse du capital engagé ; 10 % du résultat = capital engagé insignifiant devant ce qu’il
rapporte (même 30 mois de portage donneraient un TRI qui n’est plus une rentabilité).

Indicateurs robustes (affichés avant le TRI quand l’interrupteur est allumé, calculés sur le bilan et la trésorerie DÉJÀ
produits, aucun appel nouveau au moteur) : marge sur CA HT, marge sur prix de revient HT, résultat / besoin maximal de
trésorerie (multiple), durée de portage (mois où la trésorerie cumulée de l’opération, hors financement, est négative),
pic de crédit (encours maximal).

## Interrupteur

`COPILOT_TRI_SIGNIFICATIF=actif` (ÉTEINT par défaut ; secret individuel ou liste `COPILOT_INTERRUPTEURS`, seule la valeur
« actif » allume). Lu par M13b à l’exécution. Éteint : blocs, résumé, données et artefact de M13b identiques à l’octet
(test `deepEqual`), ligne M17 d’avant. M17 ne lit pas l’interrupteur : il suit les données de M13b (clé
`tri_significatif` présente ou non).

## AVANT / APRÈS

### `supabase/functions/copilot-chat/agent/mission-m13b.ts`

AVANT
```ts
export function executeurM13b(): Executeur {
  return (c: ContexteExecution) => Promise.resolve().then((): ResultatModule => {
```
APRÈS
```ts
export function executeurM13b(o: { readonly triSignificatif?: boolean; readonly lire?: (k: string) => string | undefined } = {}): Executeur {
  return (c: ContexteExecution) => Promise.resolve().then((): ResultatModule => {
    // TRI-SIGNIFICATIF-1 : lu à l'exécution (éteint : sortie d'avant à l'octet).
    const triSig = o.triSignificatif ?? triSignificatifActif(o.lire);
```

AVANT
```ts
    const moisDe = (de: number, a: number) => (a > de ? `mois ${de + 1} à ${a}` : '—');
```
APRÈS
```ts
    const moisDe = (de: number, a: number) => (a > de ? `mois ${de + 1} à ${a}` : '—');
    // TRI-SIGNIFICATIF-1 (interrupteur allumé seulement) : jugements des TRI DÉJÀ calculés et indicateurs robustes.
    const js = triSig ? {
      regle: { seuil_tri_pct: SEUIL_TRI_SIGNIFICATIF_PCT, part_capital_min_du_resultat_pct: PART_CAPITAL_MIN_DU_RESULTAT_PCT, statut: 'hypothese_a_valider' as const },
      operation: jugerTri(t.tri_operation, t.besoin_max_tresorerie_eur, r.bilan.resultat_eur, 'besoin maximal de trésorerie', sansApportSaisi ? ' (aucun apport saisi : saisissez votre apport réel)' : ''),
      fonds_propres: jugerTri(t.tri_fonds_propres, t.fonds_propres_apportes_eur, r.bilan.resultat_eur, 'apport de fonds propres'),
      ...(variante ? { variante_fonds_propres: jugerTri(variante.tri_fonds_propres, variante.fonds_propres_apportes_eur, variante.resultat_eur, 'apport de fonds propres') } : {}),
    } : null;
    const robustes = triSig ? indicateursRobustes(r.bilan, t, mois) : null;
```

AVANT
```ts
      `| TRI de l’opération | ${tri(t.tri_operation)} |`,
      …
      `| TRI des fonds propres | ${tri(t.tri_fonds_propres)} |`,
      …
      '\n**Plan de financement** (€ HT, au besoin maximal de l’opération)',
      …
        `| TRI des fonds propres | ${tri(variante.tri_fonds_propres)} |`,
```
APRÈS
```ts
      `| TRI de l’opération | ${js ? js.operation.affichage : tri(t.tri_operation)} |`,
      …
      `| TRI des fonds propres | ${js ? js.fonds_propres.affichage : tri(t.tri_fonds_propres)} |`,
      …
      ...(robustes ? lignesIndicateursRobustes(robustes) : []),
      '\n**Plan de financement** (€ HT, au besoin maximal de l’opération)',
      …
        `| TRI des fonds propres | ${js?.variante_fonds_propres ? js.variante_fonds_propres.affichage : tri(variante.tri_fonds_propres)} |`,
```

AVANT (résumé du bloc)
```ts
resume: `Trésorerie : besoin maximal …, TRI opération ${tri(t.tri_operation)}, TRI fonds propres ${tri(t.tri_fonds_propres)}…`.slice(0, 280)
```
APRÈS
```ts
resume: (js && robustes
  ? `Trésorerie : besoin maximal …, marge … du CA, TRI opération ${js.operation.significatif === false ? 'non significatif' : tri(…)}, TRI fonds propres …`
  : /* texte d'avant, inchangé */).slice(0, 280)
```

AVANT (données)
```ts
        ...(variante ? { variante_fonds_propres: variante } : {}),
```
APRÈS
```ts
        ...(variante ? { variante_fonds_propres: variante } : {}),
        // TRI-SIGNIFICATIF-1 (allumé seulement ; éteint : clés absentes) : lecture des TRI et indicateurs robustes (lus par M17).
        ...(js && robustes ? { tri_significatif: js, indicateurs_robustes: robustes } : {}),
```
`donnees.tresorerie` (dont `tri_operation`, `tri_fonds_propres`) est inchangé ; le TRI brut est aussi dans
`tri_significatif.{operation,fonds_propres,variante_fonds_propres}.tri_brut`.

Ajouts (exports purs) : `INTERRUPTEUR_TRI_SIGNIFICATIF`, `triSignificatifActif(lire?)`, `SEUIL_TRI_SIGNIFICATIF_PCT`,
`PART_CAPITAL_MIN_DU_RESULTAT_PCT`, `JugementTri`, `jugerTri(tri, capital, résultat, libellé, complément?)`,
`IndicateursRobustes`, `indicateursRobustes(bilan, trésorerie, mois)`, `lignesIndicateursRobustes(x)`.

### `supabase/functions/copilot-chat/agent/mission-carte-documents.ts` (M17, `ligneTresorerieM13b`)

AVANT
```ts
  const vop = obj(obj(d.van).operation);
  return [['Trésorerie et TRI', `besoin maximal …, encours maximal du crédit …, fonds propres …, durée … mois ; TRI de l’opération ${tri(t.tri_operation)}, TRI des fonds propres ${tri(t.tri_fonds_propres)}…`, …]];
```
APRÈS
```ts
  const vop = obj(obj(d.van).operation);
  // TRI-SIGNIFICATIF-1 : M13b livré avec sa lecture des TRI → le dossier la suit ; sans elle : ligne d'avant à l'octet.
  const js = obj(d.tri_significatif);
  const ir = obj(d.indicateurs_robustes);
  if (js.operation && nb(ir.pic_credit_eur) !== null) {
    … return [['Trésorerie et TRI', `besoin maximal …, pic de crédit …, fonds propres …, durée … mois dont … mois de portage ; marge …% du CA HT et …% du prix de revient, résultat … fois le besoin maximal ; TRI de l’opération ${triJ(js.operation)}, TRI des fonds propres ${triJ(js.fonds_propres)} ; VAN … (plan mensuel, calendrier, règle de lecture du TRI et hypothèses [H] dans le module)`, …]];
  }
  return [[ /* ligne d'avant, inchangée */ ]];
```

## Ce que verra Albé (interrupteur allumé, mission 5cadb14d)

Module M13b :
```
| TRI de l’opération | non significatif (282,28 % calculé : au-delà de 100 % par an [H]) — besoin maximal de trésorerie 409 381 € pour un résultat de 1 498 665 € (3,66 fois) ; le crédit et les appels de fonds VEFA portent l’essentiel de l’opération, lisez plutôt les indicateurs robustes (aucun apport saisi : saisissez votre apport réel) |

**Indicateurs robustes** (à lire avant le TRI : ils ne dépendent ni de l’apport ni du rythme des appels de fonds)
| Marge sur chiffre d’affaires HT | 38,74 % |
| Marge sur prix de revient HT | 63,23 % |
| Résultat / besoin maximal de trésorerie | 3,66 fois (besoin maximal 409 381 €) |
| Durée de portage (mois où l’opération doit être financée) | 18 mois (mois 1 à 18) sur 30 |
| Pic de crédit (encours maximal) | 409 381 € |

Lecture du TRI [H] : « non significatif » au-delà de 100 % par an, ou quand le capital engagé est nul ou inférieur à 10 % du résultat (seuils Mimmoza à valider, aucune norme publique) ; la valeur calculée reste rappelée.

Variante 10 % : | TRI des fonds propres | non significatif (161,05 % calculé : au-delà de 100 % par an [H]) — apport de fonds propres 237 014 € pour un résultat de 1 508 061 € (6,36 fois) ; … |
```
Dossier banque (M17), ligne « Trésorerie et TRI » :
```
besoin maximal 409 381 €, pic de crédit 409 381 €, fonds propres 0 €, durée 30 mois dont 18 mois de portage ; marge 38,74 % du CA HT et 63,23 % du prix de revient, résultat 3,66 fois le besoin maximal ; TRI de l’opération non significatif (282,28 % calculé : au-delà de 100 % par an [H]), TRI des fonds propres non calculable ; VAN de l’opération 1 394 811 € à 4 % par an (…)
```
Cas Ascain du 18/12 (ff752070) : « TRI de l’opération | 37,2 % » et variante « TRI des fonds propres | 32,01 % »
inchangés (besoin maximal 510 261 € pour un résultat de 185 609 € : 0,36 fois), indicateurs robustes ajoutés
(marge 6,23 % du CA).

## Tests

Nouveau : `supabase/functions/copilot-chat/agent/tri-significatif-1.test.ts` (4 tests) :
1. 5cadb14d, éteint : montants de production à l’euro ; défaut (environnement) = éteint = lecteur vide (`deepEqual`) ;
   « 282,28 % » et « 161,05 % » affichés comme avant ; ligne M17 d’avant.
2. 5cadb14d, allumé (lecteur, liste `COPILOT_INTERRUPTEURS`, valeur « oui » refusée) : trésorerie, VAN, variante et
   artefact identiques à l’éteint ; `tri_brut` = 282,28 / 161,05 ; non significatif avec motifs ; indicateurs robustes
   (38,74 % / 63,23 % / 3,66 fois / 18 mois, mois 1 à 18 / 409 381 €) ; textes du module, résumé et ligne M17.
3. Ascain 18/12 allumé : 37,2 % et 32,01 % affichés normalement, aucune cellule « non significatif ».
4. `jugerTri` : bornes 100 % et 10 % (strictes), capital nul, capital < 10 % sous le seuil, perte, non calculable.

Aucun test existant ni golden modifié (pas de commit « À VALIDER PAR ALBÉ »).

| Contrôle | Base mep-60 | tri-significatif-1 |
|---|---|---|
| `npm test` | 2790 / 2774 / 0 | **2790 / 2774 / 0** (16 ignorés) |
| `npx tsc -b` | 0 | **0** |
| tsc `copilot-chat/index.ts` (`__outils__/tsc/tsconfig.index.json`) + nouveau test | 0 | **0** |
| Tests ciblés (tri-significatif-1, m13b-tresorerie-1, m13b-foncier-1, m17-reserve-1, mission-carte-documents, integration7-documents, ordre-m12-m13-1, grille-h-1) | verts | **57 / 57 verts** |
| `node scripts/preparer-deploiement.mjs copilot-chat --noms-courts --fusion-declarations --max 3900000` | 3 602 772 o | **copie 334 fichiers, 3608802 octets** (+6 030) |
| `npx vite build` | — | non lancé (site inchangé) |

## Décisions pour Albé

1. Valider ou changer les deux seuils [H] : 100 % par an et 10 % du résultat (constantes dans `mission-m13b.ts`).
2. Allumer `COPILOT_TRI_SIGNIFICATIF=actif` après déploiement de `copilot-chat`.
3. Hors périmètre, à décider : l’export PDF/Word du dossier banque côté site
   (`src/spaces/copilot/rendu/export/dossierBanqueFinancement.ts`) et l’export du bilan (`exportBilanPdf.ts`) affichent
   encore le TRI de l’outil `calculer_bilan_financier` sans cette règle ; la même lecture pourrait y être appliquée
   (lot séparé, constante site éteinte).
