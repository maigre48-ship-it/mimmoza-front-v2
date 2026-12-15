# FAISA-ASSIETTE-1 — faisabilité sur une assiette choisie dans le chat (constat du 15/12/2026, copilot-chat v389)

Branche `faisa-assiette-1`, partie de `origin/main` = `3376bee8` (MEP 33, en production). Rien n'est poussé, déployé ni migré.

## Constat (production, 15/12)

« Fais-moi une faisabilité sur un terrain à Ascain » → le chat propose AI0002 seule ou l'assiette AI0001 + AI0002 (2 349 m²) ;
l'utilisateur choisit l'**assiette**, garde 12 logements R+2 (7 LLS + 5 libres, 60 % LLS) et donne un prix foncier de 100 000 €.
La mission de faisabilité (moteur `agent/mission.ts`, type `faisabilite`, devis `agent/devis.ts`) produit :

1. un comparatif #1 AI0002 (2 283 m², −672 569 €) / #2 AI0001 (66 m², « — ») et un Excel à deux colonnes de terrain portant
   chacune 12 logements / 595 m² SHAB / 700 m² SDP ;
2. une ligne « Prix d'acquisition négocié (si connu) » vide ;
3. la carte « Votre parcours · Images — 0 sur 8 étapes » sous le devis ;
4. un devis « entre 56 et 140 jetons » pour un coût réel de 24 ;
5. un prix de vente libre de 3 500 €/m² SHAB pour du neuf à Ascain.

## Causes

| # | Cause dans le code |
|---|---|
| 1 | Le rapport v2 est assemblé par `assemblerRapportV2` (`agent/rapport.ts`) à partir des fiches déposées par le modèle (`rapport_terrain`, une par idu) et des bilans `calculer_charge_fonciere` (un par idu). **Rien ne savait qu'une mission de faisabilité portait sur une assiette** : l'assiette n'est connue que de la mission `conception` (VIS-15, `recuperer_parcelle`). Le modèle a déposé une fiche par parcelle ; chaque colonne de l'Excel reprend les hypothèses COMMUNES (le programme entier), d'où 12 logements deux fois. |
| 2 | Aucun champ « prix d'acquisition » dans le rapport ni dans les critères : l'Excel (`bilanExcel.ts`) laissait la ligne `LIGNE_NEGOCIE` vide « à saisir » ; `resultatsBilan` appelait `entreesDepuisJeu(…, surface)` sans prix négocié. Le prix dit dans le chat ne dépassait pas l'objectif/critères de la mission. |
| 3 | `parcoursEcran.ts` (CHAT-COHERENCE-1) : `RE_OUTILS_PARCOURS = /^(studio_|proposer_mission$|etat_mission$)/` — **tout** appel `proposer_mission` rendait la réponse « pertinente » pour le parcours visuel, quel que soit le type de mission (faisabilité comprise). C'est le cas qui passait encore. |
| 4 | `calculerDevis` : `jetons_min = max(pire, ceil(jetons_max × 0,4))` ; faisabilité = 20 étapes × 7 (pire cas d'une étape au plafond d'entrée de 60 000 tokens) = 140, d'où 56. Les étapes réelles n'atteignent presque jamais le plafond et une mission courte en fait peu (24 jetons réels). |
| 5 | **Aucune valeur par défaut 3 500 dans le code** (recherche faite : seul `bareme.ts` des travaux marchand contient 3500, sans rapport). Le prix vient du **modèle**, qui le remplit dans `rapport_hypotheses` à partir d'un outil de marché : `get_etude_marche` (bloc `marche_dvf` : médiane DVF communale **neuf et ancien mélangés, maisons et appartements** — l'outil le dit lui-même) ou `get_dvf_comparables`. Rien ne qualifiait cette source : elle passait pour un prix du neuf. Je n'ai pas pu relire la mission du 15/12 en base (lecture Supabase refusée par le mode automatique) : la source exacte écrite par le modèle reste à confirmer (requête ci-dessous). |

## Corrections

Interrupteur **`COPILOT_FAISA_ASSIETTE`** (seule la valeur exacte `actif` allume ; lu comme les autres `COPILOT_*`) pour tout ce qui
change le rapport ou le devis côté serveur (points 1, 2, 4, 5). Le point 3 (écran) est corrigé directement. Le site lit les nouveaux
champs du rapport seulement s'ils sont présents : rapports existants inchangés.

### Serveur — nouveau module pur `supabase/functions/copilot-chat/agent/faisa-assiette.ts`

- `assietteDeLaMission(m, idusDeposes)` : assiette (≥ 2 parcelles) si la DEMANDE la désigne — critères `assiette`, ou critères
  `parcel_ids` / `idus` / `parcelles` AVEC le mot « assiette » / « unité foncière » / « parcelles réunies » dans l'objectif ou les
  critères, ou objectif « assiette » citant ≥ 2 parcelles déposées (IDU entier ou référence courte « AI0001 »). Sans ce mot :
  terrains à comparer, comportement inchangé.
- `consoliderAssiette(r, idus, brouillon)` : UNE fiche (idu principal = parcelle du bilan), `surface_m2` = somme des surfaces
  cadastrales déposées (une surface manquante → `null`, dit dans les limites, jamais deviné), `assiette { idus, libelle, parcelles,
  surface_m2, source }`, propriétaire(s), contraintes / points / sources réunis, **bilan recalculé** par `calculerChargeFonciere` sur la
  surface de l'assiette (hypothèses propres de la parcelle principale gardées), classement en une ligne, limite explicative.
- `prixAcquisitionDeLaDemande(criteres, objectif)` : clés `prix_acquisition_eur`, `prix_negocie_eur`, `prix_foncier(_eur)`,
  `prix_terrain(_eur)`, `prix_achat(_eur)`, `cout_foncier_eur`, `foncier_eur` ; sinon phrase de l'objectif (« prix foncier 100 000 € »,
  « 350 k€ pour le terrain ») ; à défaut `budget_charge_fonciere_eur`, **marqué « budget foncier »**. Aucun prix inventé.
- `appliquerPrixAcquisition` : `r.prix_acquisition = { valeur_eur, source, idu, charge_fonciere_admissible_ht, ecart_eur }`
  (écart = charge foncière admissible − prix ; seulement si UN terrain ou l'assiette ; sinon prix reporté sans écart) + limite lisible.
- `sourcePrixQualifiee` / `qualifierPrixDeVente` : la VALEUR du prix de vente n'est pas changée ; sa source est complétée par
  « prix de l'ancien ou tous biens confondus (DVF), à confirmer pour du neuf » quand elle cite DVF / médiane / comparables /
  marché / l'ancien sans parler du neuf (ou VEFA), ou quand elle manque ; une limite le dit.

`agent/mission.ts` — AVANT :

```ts
  const r = assemblerRapportV2(brouillon, brut, { … });
  if (m?.type === 'prospection_fonciere' || m?.type === 'faisabilite') {
    const suite = suiteProposee(…);
    if (suite) r.suite_proposee = suite;
  }
…
        const devis = calculerDevis({ type, tier, pireCasEtape: pire });
```

APRÈS :

```ts
  const r = assemblerRapportV2(brouillon, brut, { … });
  // FAISA-ASSIETTE-1 (interrupteur COPILOT_FAISA_ASSIETTE, éteint par défaut) …
  if (m && faisaAssietteActif()) appliquerFaisaAssiette(r, m, brouillon);
  if (m?.type === 'prospection_fonciere' || m?.type === 'faisabilite') {
    const suite = suiteProposee(…);
    if (suite) r.suite_proposee = suite;
    // la suite « Concevoir » de l'assiette porte toutes ses parcelles
    const as = r.assiette as { idus?: string[]; idu_principal?: string } | undefined;
    if (suite && as?.idus?.length) for (const t of suite.terrains as Array<Record<string, unknown>>) if (t.idu === as.idu_principal) t.parcel_ids = as.idus;
  }
…
        const devis = calculerDevis({ type, tier, pireCasEtape: pire, ...(faisaAssietteActif() ? { minimumRealiste: true } : {}) });
```

`agent/devis.ts` — AVANT :

```ts
  const jetons_min = Math.min(jetons_max, Math.max(pire, Math.ceil(jetons_max * PART_MIN)));
```

APRÈS :

```ts
  const jetons_min = e.minimumRealiste
    ? Math.min(jetons_max, pire)
    : Math.min(jetons_max, Math.max(pire, Math.ceil(jetons_max * PART_MIN)));
```

(+ une phrase dans l'explication du devis quand `minimumRealiste`). Faisabilité : « entre 7 et 140 jetons » au lieu de « entre 56 et
140 » ; le maximum réservé ne change pas.

### Site

`src/spaces/copilot/studio3d/parcoursEcran.ts` — AVANT :

```ts
      || (derniere.toolCalls ?? []).some((t) => RE_OUTILS_PARCOURS.test(t.name));
```

APRÈS :

```ts
export function appelTouchantLeParcours(t: { name: string; input?: unknown; output?: unknown }): boolean {
  if (!RE_OUTILS_PARCOURS.test(t.name)) return false;
  if (t.name.startsWith('studio_')) return true;
  const type = o(o(t.output)?.data)?.type ?? o(t.input)?.type;
  return typeof type !== 'string' || !type.trim() || type === 'conception';
}
…
      || (derniere.toolCalls ?? []).some(appelTouchantLeParcours);
```

(même changement dans `ancreCarteParcours`). Devis de faisabilité / prospection : ni carte ni bouton ; devis de conception ou type
illisible (ancien fil) : comportement d'avant.

`src/spaces/copilot/agent/rapport/rapportModele.ts` : `TerrainModele.assiette?`, `proprietaires?`, `libelle?` ;
`ModeleRapport.prixAcquisition?` ; `libelleTerrain(t)` (« AI0001 + AI0002 », sinon les 6 derniers caractères comme avant) ;
`prixAcquisitionDuTerrain(m, t)`.

`bilanExcel.ts` — AVANT :

```ts
  return terrains.map((t) => calculerBilan(entreesDepuisJeu(hypothesesTerrain(m, t), t.surface_m2)));
…
    saisie(c); c.numFmt = FORMATS.eur;
    c.note = 'Saisissez le prix discuté avec le vendeur : l’onglet « Bilan » calcule alors la marge réelle.';
```

APRÈS :

```ts
  return terrains.map((t) => calculerBilan(entreesDepuisJeu(hypothesesTerrain(m, t), t.surface_m2, prixAcquisitionDuTerrain(m, t))));
…
    saisie(c); c.numFmt = FORMATS.eur;
    const prix = prixAcquisitionDuTerrain(m, terrains[i]);
    if (prix != null) c.value = prix;
    c.note = prix != null
      ? `Source : ${m.prixAcquisition?.source ?? 'indiqué par l’utilisateur'}. Modifiable : l’onglet « Bilan » recalcule la marge réelle.`
      : 'Saisissez le prix discuté avec le vendeur : l’onglet « Bilan » calcule alors la marge réelle.';
```

Aussi : en-tête de colonne et note « Assiette de 2 parcelles (un seul terrain) : … », surface notée « somme des parcelles de
l'assiette » ; onglets du moteur unique (`bilanExcelMoteurUnique.ts`) avec le prix négocié ; comparatif / fiches / classement de
l'écran (`RapportMission.tsx`), PDF, Word et Excel du rapport avec le libellé de l'assiette ; `proprietaireTexte` cite tous les
propriétaires d'une assiette ; phrase « Prix d'acquisition indiqué … · écart … » sous le comparatif (`textePrixAcquisition`) ;
`lireSuiteProposee` / `messageLancerConception` / `SuiteConception.tsx` : la suite « Concevoir » lance une conception sur
`parcel_ids` de toute l'assiette.

## Tests (nouveaux, aucun test existant ni golden modifié — pas de commit « À VALIDER PAR ALBÉ »)

- `supabase/functions/copilot-chat/agent/faisa-assiette-1.test.ts` (11) : interrupteur ; ÉTEINT = rapport du 15/12 inchangé
  (deux terrains) ; ALLUMÉ = un terrain AI0001 + AI0002, 2 349 m², bilan recalculé, classement une ligne, suite avec `parcel_ids` ;
  prix 100 000 € + écart ; source du prix qualifiée, valeur inchangée ; `parcel_ids` sans « assiette » = comparaison ; surface
  inconnue jamais devinée ; lecture du prix (critères, phrases, budget, rien) ; prix sans assiette ni terrain unique = sans écart ;
  devis 7 → 140 au lieu de 56 → 140, défaut inchangé.
- `src/spaces/copilot/studio3d/faisaAssiette1Parcours.test.ts` (6) : devis de faisabilité → ni carte ni bouton ; type lu dans
  l'entrée ; conception → carte ; type illisible → carte (avant) ; faisabilité après conception terminée → bouton ; outils.
- `src/spaces/copilot/agent/rapport/faisaAssiette1Rapport.test.ts` (6) : chaîne moteur → écran → Excel : un terrain, propriétaires,
  prix et écart, Excel une seule colonne avec 100 000 € et marge réelle, rapport existant inchangé, suite de conception.

## Vérifications (cloud, 15/12)

| Vérification | Résultat |
|---|---|
| `npx tsc -b` | 0 erreur |
| `npx vite build` | construit (1 min 48 s) |
| `npm test` | 2 396 tests, 2 381 verts, 0 échec, 15 sautés (MEP 33 : 2 384 / 2 369 / 0 / 15 ; +12 nouveaux) |
| tsc copilot-chat (`__outils__/tsc/tsconfig.index.json`) | aucune ligne |
| Tests des fonctions (427 fichiers + 1 nouveau) | 2 938 tests, 2 902 verts, 17 échecs, 9 sautés, 10 à faire (MEP 33 : 2 927 / 2 891 / 17) ; **liste des échecs identique** à MEP 33 (16 fichiers Deno-only + mep-28 « tous éteints » daté) |
| Taille copilot-chat | 301 fichiers, 3 655 867 octets (MEP 33 : 3 644 112) < 4 000 000 |
| Fermeture d'imports | seule **copilot-chat** change (`agent/mission.ts`, `agent/devis.ts`, `agent/faisa-assiette.ts`, `src/spaces/promoteur/shared/echangeStudio/conception.ts` via `_shared/mission-file/pontAtelier.ts`) |

## Déploiement

- Fonction à redéployer : **copilot-chat** seule (aucune migration). Interrupteur éteint : comportement inchangé côté serveur.
- Site (Vercel) : la correction de la carte « Votre parcours » s'applique dès le déploiement du site ; la lecture de l'assiette et
  du prix dans le rapport et l'Excel n'a d'effet que sur les rapports produits avec l'interrupteur allumé.
- Pour allumer : secret `COPILOT_FAISA_ASSIETTE=actif` sur copilot-chat.

## Décisions pour Albé

1. **Allumer `COPILOT_FAISA_ASSIETTE`** après relecture (assiette, prix d'acquisition, source du prix, devis).
2. **Bas du devis** : choisi = pire cas d'UNE étape (7 jetons pour la faisabilité). Honnête mais large (« entre 7 et 140 »).
   Alternative : calibrer sur la consommation réelle par type (requête de lecture ci-dessous) et annoncer le 10ᵉ centile.
   `agent-proactif-v1/logique.ts` garde la même formule à 40 % (non touché : hors périmètre).
3. **Prix de vente libre** : la valeur par défaut n'est PAS changée (il n'y en a pas dans le code : c'est le modèle qui choisit une
   médiane DVF). Faut-il imposer à la mission de faisabilité un prix du NEUF (segment neuf de `get_dvf_comparables`, ou question à
   l'utilisateur comme M13 de la mission à la carte) et refuser la médiane tous biens ? Changement de consigne = goldens : décision.
4. **Critères de `proposer_mission`** : ajouter `parcel_ids` + `assiette: true` et `prix_acquisition_eur` à la description des
   critères pour la faisabilité rendrait la détection certaine (aujourd'hui : mot « assiette » dans l'objectif). Modifie la
   description d'un outil → golden T0.4 à régénérer : non fait, à décider.
5. **Contiguïté** : en faisabilité l'assiette est prise telle que choisie par l'utilisateur (le chat l'a proposée) ; la contiguïté
   n'est pas recontrôlée par la mission (elle l'est par la conception).
6. Vérifier en base la mission du 15/12 (lecture seule) : `select id, objectif, criteres, devis, jetons_consommes,
   rapport->'hypotheses_communes'->>'source_prix' from agent_missions where type = 'faisabilite' and cree_le >= '2026-12-15'
   order by cree_le desc limit 5;` — pour confirmer que l'objectif dit « assiette » et contient le prix, et la source du 3 500 €/m².
