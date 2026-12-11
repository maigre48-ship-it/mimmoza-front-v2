# BILAN-BASE-2 — correctif ESLint de `hydraterSaisiePrix` + prix du foncier copié en base (préparé, RIEN appliqué)

Branche `bilan-base-2`, partie de `bilan-base-1` (52eeff94). Commit de code : `9658f5cf`. Non poussée, non déployée,
aucune migration appliquée, aucune requête vers la base, aucun appel à l'API Anthropic ni au chat de production.
`supabase/` non touché (pas de nouvelle migration).

## 0. Ce qui est livré
| Fichier | Changement |
|---|---|
| `src/spaces/promoteur/bilan-promoteur/basePrixEtude.ts` | correctif ESLint (4 × `no-unused-vars`), sortie identique |
| `src/spaces/promoteur/bilan-promoteur/etudesBilanBase.ts` | prix du foncier : lecture, écriture, envoi initial, conflits, sauvegarde |
| `src/spaces/promoteur/bilan-promoteur/useEtudeBilanEnBase.ts` | clé du prix du foncier protégée de la purge (interrupteur allumé seulement) |
| `src/spaces/promoteur/bilan-promoteur/BilanPromoteurPage.tsx` | 1 commentaire ESLint en fin de ligne (aucun code changé) |
| `src/spaces/promoteur/bilan-promoteur/bilanBase2.test.ts` | **nouveau**, 11 tests |

Interrupteur : le même `VITE_BILAN_ETUDES_EN_BASE` (seule la valeur `1` l'allume ; éteint par défaut).

## 1. Correctif ESLint de `hydraterSaisiePrix` (basePrixEtude.ts)
AVANT :
```ts
export function hydraterSaisiePrix<A extends object>(merged: A, saved: object | null): A & SaisiePrixEtude {
  const { base_prix: _b, base_prix_a_confirmer: _c, base_prix_confirmee_le: _d, tva_lots: _t, ...reste } = merged as A & SaisiePrixEtude;
  const sortie: Record<string, unknown> = { ...reste };
```
APRÈS :
```ts
/** Clés de la saisie du prix retirées de `merged` avant d'être reposées depuis l'objet relu. */
const CLES_SAISIE_PRIX = ['base_prix', 'base_prix_a_confirmer', 'base_prix_confirmee_le', 'tva_lots'] as const;

export function hydraterSaisiePrix<A extends object>(merged: A, saved: object | null): A & SaisiePrixEtude {
  // Copie puis retrait des 4 clés de la saisie du prix (BILAN-BASE-2 : remplace une déstructuration à variables inutilisées).
  const sortie: Record<string, unknown> = { ...(merged as Record<string, unknown>) };
  for (const cle of CLES_SAISIE_PRIX) delete sortie[cle];
```
Le reste de la fonction est inchangé. Preuve d'identité : test `hydraterSaisiePrix : même sortie qu'avant le correctif`
— l'ancienne version (copie conforme) et la nouvelle comparées sur **70 cas** (5 objets `merged` × 14 objets `saved`
: null, vide, HT, TTC, base illisible, à confirmer, date de confirmation, TVA 5,5 / 10 / 7 (refusée), étude confirmée…) :
même `JSON.stringify` au caractère près, même ordre des clés, objet d'entrée intact. Et `bilanBascule3` 8/8,
`etudesBilanBase` 17/17 restent verts sans modification.

## 2. `BilanPromoteurPage.tsx` : l'avertissement de l'hydratation (`react-hooks/exhaustive-deps`)
La ligne `}, [studyId, etudesEnBase.rechargement]);` (retouchée par BILAN-BASE-1) déclenchait « missing dependency:
'modeBilan' ». Ajouter `modeBilan` aux dépendances aurait cassé une assertion existante d'`etudesBilanBase.test.ts`
(elle exige cette ligne exacte) ; d'où un commentaire en fin de ligne, sans changer le code :

AVANT :
```ts
  }, [studyId, etudesEnBase.rechargement]);
```
APRÈS :
```ts
  }, [studyId, etudesEnBase.rechargement]); // eslint-disable-line react-hooks/exhaustive-deps -- modeBilan : useMemo([]) constant pendant la vie de la page
```
Justification : `const modeBilan = useMemo(() => modeBilanMoteurUnique(), [])` ne change jamais pendant la vie de la page.

## 3. Prix du foncier en base (etudesBilanBase.ts)
### Le problème
La page écrit, en plus des hypothèses, une clé à part `mimmoza.bilan.land_price_eur.<étude>` (dernier foncier > 0),
relue à l'hydratation quand `landPriceEur` des hypothèses est vide (`NaN` → `null` en JSON) ; la page Synthèse la relit
aussi. BILAN-BASE-1 ne la copiait pas : sur un autre appareil, une étude au foncier « de secours » perdait son foncier.

### Le choix
- **Colonne `hypotheses` (jsonb), clé dédiée `prix_foncier_eur_navigateur`** (nombre > 0). Pas de migration : la table
  accepte tout objet ≤ 256 Ko ; la colonne générée `base_prix` n'est pas concernée.
- À l'envoi (saisie, reprise, « garder ce navigateur ») : la clé est **ajoutée en dernier** à l'objet envoyé, seulement si
  la clé à part du navigateur est lisible (même règle que la page : `Number(texte)` fini et > 0). Sinon rien n'est ajouté :
  **ligne envoyée identique à BILAN-BASE-1 au caractère près** (testé).
- À la recopie dans le navigateur (lecture, « garder la base ») : la clé dédiée est **retirée** des hypothèses avant
  écriture de `mimmoza.bilan.assumptions.<étude>` (la page ne la voit jamais), et la clé à part est reposée.
- Empreintes (détection des changements et des conflits) : `pf` n'y entre que s'il existe → empreintes BILAN-BASE-1
  inchangées sans prix du foncier ; une ligne BILAN-BASE-1 (sans clé dédiée) et un navigateur inchangé depuis → envoi
  normal au chargement, pas de faux conflit.
- Base sans prix du foncier qui fait foi (même règle que les fonds propres) : la clé à part est retirée du navigateur,
  **l'ancienne valeur est gardée dans la sauvegarde** `mimmoza.bilan.etudes_base.sauvegarde.<étude>` (champ `prix_foncier`).
- Une valeur illisible en base (texte, ≤ 0) est ignorée, jamais recopiée ni inventée.

### AVANT / APRÈS
Constantes — AVANT :
```ts
export const PREFIXE_SAUVEGARDE = 'mimmoza.bilan.etudes_base.sauvegarde.';
...
export const cleSauvegarde = (etude: string): string => `${PREFIXE_SAUVEGARDE}${etude}`;
```
APRÈS :
```ts
export const PREFIXE_SAUVEGARDE = 'mimmoza.bilan.etudes_base.sauvegarde.';
/** BILAN-BASE-2 — clé à part du prix du foncier (même chaîne que bilanLandPriceKey de BilanPromoteurPage.tsx). */
export const PREFIXE_PRIX_FONCIER = 'mimmoza.bilan.land_price_eur.';
/** BILAN-BASE-2 — clé dédiée, dans la colonne `hypotheses` (jsonb), qui porte la clé à part du prix du foncier. */
export const CLE_HYPOTHESES_PRIX_FONCIER = 'prix_foncier_eur_navigateur';
...
export const cleSauvegarde = (etude: string): string => `${PREFIXE_SAUVEGARDE}${etude}`;
export const clePrixFoncierEtude = (etude: string): string => `${PREFIXE_PRIX_FONCIER}${etude}`;
```
Type — AVANT :
```ts
export type EtudeLocale = { hypotheses: string | null; fondsPropres: string | null };
```
APRÈS :
```ts
export type EtudeLocale = {
  hypotheses: string | null;
  fondsPropres: string | null;
  /** BILAN-BASE-2 — clé à part du prix du foncier (présente seulement si le navigateur l'a). */
  prixFoncier?: string | null;
};
```
Empreintes et lecture — AVANT :
```ts
export function empreinteLocale(l: EtudeLocale): string {
  return jsonStable({ h: hypothesesDepuisTexte(l.hypotheses), fp: fondsPropresDepuisTexte(l.fondsPropres) });
}

export function empreinteDistante(r: Pick<LigneEtudeLue, 'hypotheses' | 'fonds_propres_eur'>): string {
  return jsonStable({ h: r.hypotheses ?? null, fp: nombreOuNull(r.fonds_propres_eur) });
}

export function lireEtudeLocale(stockage: StockageEtudes, etude: string): EtudeLocale {
  return { hypotheses: stockage.getItem(cleHypotheses(etude)), fondsPropres: stockage.getItem(cleFondsPropresEtude(etude)) };
}
```
APRÈS :
```ts
export function prixFoncierDepuisTexte(texte: string | null | undefined): number | null {
  if (!texte) return null;
  const x = Number(texte);
  return Number.isFinite(x) && x > 0 ? x : null;
}

export function separerPrixFoncier(h: Record<string, unknown> | null): { hypotheses: Record<string, unknown> | null; prixFoncier: number | null } {
  if (!h || !Object.prototype.hasOwnProperty.call(h, CLE_HYPOTHESES_PRIX_FONCIER)) return { hypotheses: h, prixFoncier: null };
  const reste: Record<string, unknown> = { ...h };
  delete reste[CLE_HYPOTHESES_PRIX_FONCIER];
  const pf = nombreOuNull(h[CLE_HYPOTHESES_PRIX_FONCIER]);
  return { hypotheses: reste, prixFoncier: pf !== null && pf > 0 ? pf : null };
}

const empreinte = (h: Record<string, unknown> | null, fp: number | null, pf: number | null): string =>
  jsonStable(pf === null ? { h, fp } : { h, fp, pf });

export function empreinteLocale(l: EtudeLocale): string {
  return empreinte(separerPrixFoncier(hypothesesDepuisTexte(l.hypotheses)).hypotheses, fondsPropresDepuisTexte(l.fondsPropres), prixFoncierDepuisTexte(l.prixFoncier));
}

export function empreinteDistante(r: Pick<LigneEtudeLue, 'hypotheses' | 'fonds_propres_eur'>): string {
  const { hypotheses, prixFoncier } = separerPrixFoncier(r.hypotheses ?? null);
  return empreinte(hypotheses, nombreOuNull(r.fonds_propres_eur), prixFoncier);
}

export function lireEtudeLocale(stockage: StockageEtudes, etude: string): EtudeLocale {
  const l: EtudeLocale = { hypotheses: stockage.getItem(cleHypotheses(etude)), fondsPropres: stockage.getItem(cleFondsPropresEtude(etude)) };
  const pf = stockage.getItem(clePrixFoncierEtude(etude));
  if (pf !== null) l.prixFoncier = pf;
  return l;
}
```
Ligne envoyée (saisie, reprise, conflit) — AVANT :
```ts
  const h = hypothesesDepuisTexte(l.hypotheses);
  if (!h) return null;
  return {
    user_id: userId,
    client_etude_id: etude,
    hypotheses: h,
```
APRÈS :
```ts
  const lu = hypothesesDepuisTexte(l.hypotheses);
  if (!lu) return null;
  const h = separerPrixFoncier(lu).hypotheses!;
  const pf = prixFoncierDepuisTexte(l.prixFoncier);
  return {
    user_id: userId,
    client_etude_id: etude,
    hypotheses: pf === null ? h : { ...h, [CLE_HYPOTHESES_PRIX_FONCIER]: pf },
```
Sauvegarde — AVANT :
```ts
    if (l.hypotheses === null && l.fondsPropres === null) return;
    stockage.setItem(cleSauvegarde(etude), JSON.stringify({ le: maintenant(), hypotheses: l.hypotheses, fonds_propres: l.fondsPropres }));
```
APRÈS :
```ts
    const prixFoncier = l.prixFoncier ?? null;
    if (l.hypotheses === null && l.fondsPropres === null && prixFoncier === null) return;
    const sauvegarde: Record<string, unknown> = { le: maintenant(), hypotheses: l.hypotheses, fonds_propres: l.fondsPropres };
    if (prixFoncier !== null) sauvegarde.prix_foncier = prixFoncier;
    stockage.setItem(cleSauvegarde(etude), JSON.stringify(sauvegarde));
```
Recopie de la base dans le navigateur — AVANT :
```ts
    sauvegarder(etude, avant);
    stockage.setItem(cleHypotheses(etude), JSON.stringify(r.hypotheses));
    const fp = nombreOuNull(r.fonds_propres_eur);
    if (fp !== null && fp > 0) stockage.setItem(cleFondsPropresEtude(etude), String(fp));
    else if (avant.fondsPropres !== null) stockage.removeItem(cleFondsPropresEtude(etude));
    ecrireRepere(etude, r.revision, empreinteDistante(r));
```
APRÈS :
```ts
    sauvegarder(etude, avant);
    const { hypotheses, prixFoncier } = separerPrixFoncier(r.hypotheses);
    stockage.setItem(cleHypotheses(etude), JSON.stringify(hypotheses));
    const fp = nombreOuNull(r.fonds_propres_eur);
    if (fp !== null && fp > 0) stockage.setItem(cleFondsPropresEtude(etude), String(fp));
    else if (avant.fondsPropres !== null) stockage.removeItem(cleFondsPropresEtude(etude));
    // BILAN-BASE-2 — même règle que les fonds propres : la base fait foi, l'ancienne valeur reste dans la sauvegarde.
    if (prixFoncier !== null) stockage.setItem(clePrixFoncierEtude(etude), String(prixFoncier));
    else if ((avant.prixFoncier ?? null) !== null) stockage.removeItem(clePrixFoncierEtude(etude));
    ecrireRepere(etude, r.revision, empreinteDistante(r));
```
(+ 6 lignes de commentaire d'en-tête « BILAN-BASE-2 ».)

### useEtudeBilanEnBase.ts — AVANT :
```ts
  DELAI_ENVOI_BASE_MS, PREFIXE_FONDS_PROPRES, PREFIXE_HYPOTHESES, PREFIXE_REPERE, PREFIXE_SAUVEGARDE,
...
/** Interrupteur allumé : les études du bilan ne sont plus effacées du navigateur à la déconnexion. */
const protegerEtudesBilan = (cle: string): boolean =>
  cle.startsWith(PREFIXE_HYPOTHESES) || cle.startsWith(PREFIXE_FONDS_PROPRES) || cle.startsWith(PREFIXE_REPERE) || cle.startsWith(PREFIXE_SAUVEGARDE);
```
APRÈS :
```ts
  DELAI_ENVOI_BASE_MS, PREFIXE_FONDS_PROPRES, PREFIXE_HYPOTHESES, PREFIXE_PRIX_FONCIER, PREFIXE_REPERE, PREFIXE_SAUVEGARDE,
...
/** Interrupteur allumé : les études du bilan (prix du foncier compris, BILAN-BASE-2) ne sont plus effacées du navigateur à la déconnexion. */
const protegerEtudesBilan = (cle: string): boolean =>
  cle.startsWith(PREFIXE_HYPOTHESES) || cle.startsWith(PREFIXE_FONDS_PROPRES) || cle.startsWith(PREFIXE_PRIX_FONCIER)
  || cle.startsWith(PREFIXE_REPERE) || cle.startsWith(PREFIXE_SAUVEGARDE);
```
La protection n'est enregistrée que dans l'effet qui sort par `if (!synchro) return;` : éteint, rien ne change.
Aucun changement d'envoi dans le crochet : la page écrit la clé à part dans le même effet que les hypothèses, déjà
déclenché par `ass` ; l'envoi en base 1,5 s plus tard relit les deux.

## 4. Tests (VM Linux, Node 22.23, `node --import ./scripts/crochets-tests.mjs --test …`)
Nouveau `bilanBase2.test.ts` **11/11** :
1. `hydraterSaisiePrix` : ancienne et nouvelle version identiques au caractère près sur 70 cas, source corrigée ;
2. clé du foncier = même chaîne que la page ; règle de lecture (`''`, `abc`, `0`, `-5`, `NaN` → rien ; `500100` → 500 100) ;
3. **éteint : séance de page simulée avec et sans la couche (avec clé à part 500 100), journal du navigateur et contenu
   identiques au caractère près, 0 requête** (y compris `VITE_BILAN_ETUDES_EN_BASE: 'true'`) ;
4. foncier absent ou illisible : ligne envoyée = BILAN-BASE-1 au caractère près, empreintes inchangées, même objet ;
5. envoi initial (reprise) : clé dédiée = 500 100, reste des hypothèses identique, valeur illisible non envoyée, prix sans
   hypothèses non proposé (`illisibles`), navigateur intact, rechargement sans faux conflit ;
6. lecture sur un autre navigateur : hypothèses recopiées au caractère près sans la clé dédiée, clé à part reposée, la
   page simulée relit 500 100 ;
7. écriture : nouvelle valeur 480 000 envoyée (révision 2), même valeur → aucune requête ;
8. ligne BILAN-BASE-1 sans clé dédiée + navigateur inchangé : envoyée au chargement (révision 2), sans conflit ;
9. deux appareils : conflit sur le seul foncier (470 000 en base, 520 000 ici), rien écrasé ; « garder la base » →
   470 000 ici, 520 000 dans la sauvegarde ; « garder ce navigateur » → 520 000 en base (révision 3) ;
10. base sans prix qui fait foi : clé à part retirée, 500 100 gardé dans la sauvegarde ;
11. valeur illisible en base ignorée ; crochet protège le préfixe ; aucune migration `bilanbase2` ; colonnes inchangées.

Existants, **non modifiés**, tous verts : `etudesBilanBase` 17/17, `bilanBascule` 15/15, `bilanBascule2` 11/11,
`bilanBascule3` 8/8, `syntheseBilan.caracterisation` 5/5, `chiffrageBilan` 5/5, `metreStudio` 7/7,
`rapport/chiffrageBilanChat` 3/3, `rapport/rapportExport` 10/10, `_shared/finance/bilan/ombre` 14/14, `moteur` 30/30,
`programme` 14/14, `tri` 6/6, `bilanReference.caracterisation` 25/25, `massingEconomics.caracterisation` 6/6
(159 + 11 = **170/170**).

tsc 5.9.3 (options de `tsconfig.app.json`) sur `basePrixEtude.ts`, `etudesBilanBase.ts` : 0 erreur ; sur les fichiers de
test : seulement l'absence des types `node:test` dans la copie de la VM (environnement).

## 5. ESLint (9.39.5, configuration du dépôt) sur les fichiers `bilan-promoteur` de bilan-bascule-3 et bilan-base-1
| Fichier | Avant (52eeff94) | Après |
|---|---|---|
| `basePrixEtude.ts` | 4 erreurs `no-unused-vars` | **0** |
| `bilanBascule3.test.ts`, `bilanMoteurUnique.ts`, `saisiesPageBilanUnique.ts`, `EncadreEcartMoteurUnique.tsx` | 0 | **0** |
| `BandeauEtudesEnBase.tsx`, `etudesBilanBase.ts`, `etudesBilanBase.test.ts`, `useEtudeBilanEnBase.ts` | 0 | **0** |
| `bilanBase2.test.ts` (nouveau) | — | **0** |
| `BilanPromoteurPage.tsx` | 31 | **30** |

`BilanPromoteurPage.tsx` : **objectif « 0 » non atteint pour ce fichier**. Le seul problème venant de bilan-bascule-3 /
bilan-base-1 (hydratation, § 2) est traité. Les 30 restants sont **antérieurs** : 28 existent déjà sur `main`
(19 `no-explicit-any`, 7 `set-state-in-effect`, 2 `exhaustive-deps`), 2 `exhaustive-deps` viennent de bilan-bascule-1
(lignes 710, 990) et 1 de bilan-bascule-2 (ligne 975) — contrôle fait en passant ESLint sur la page à `main` (28) et à
`929b23cf` (31). Les corriger change le rendu (dépendances de `useMemo`/`useEffect`, `setState` déplacés hors des effets)
ou demande de typer `study` sur ~15 lignes : hors de ce lot, décision D-3.

## 6. Limites
- Aucun rendu navigateur ni essai contre une vraie base (migration non appliquée) ; tout est vérifié avec le faux client.
- Un prix du foncier **sans hypothèses** dans le navigateur n'est ni proposé ni envoyé (rien n'est inventé ; il faut
  ouvrir l'étude une fois pour qu'elle ait des hypothèses).
- La clé dédiée est un nombre en base ; la clé à part est reposée avec `String(n)` (ex. `"500100"`, comme la page l'écrit).
- Deux appareils qui changent le foncier en même temps : conflit, comme pour les autres champs (rien n'est écrasé).
- `version_schema` reste à 1 (ajout d'une clé facultative, lisible par le code BILAN-BASE-1 qui la recopierait telle quelle
  dans les hypothèses de la page — sans effet sur les calculs, la page ne la lit pas).
- Environnement de la VM : `node_modules` du dépôt trop lent via le montage ; ESLint, TypeScript, `exceljs`, `docx`,
  `jspdf`, `jspdf-autotable` installés à part aux versions du dépôt (non commités).

## 7. Décisions pour Albé
- D-1 Nom de la clé dédiée : `prix_foncier_eur_navigateur` (proposé) — ou un autre nom avant toute mise en base.
- D-2 Base sans prix du foncier : la clé à part est retirée du navigateur (comme les fonds propres, valeur gardée dans la
  sauvegarde) — ou on la garde toujours.
- D-3 Les 30 problèmes ESLint antérieurs de `BilanPromoteurPage.tsx` : lot dédié (typage de `study`, effets) ou laisser.
- D-4 (rappel BILAN-BASE-1) appliquer la migration, puis allumer l'interrupteur.

## 8. Commandes PowerShell (dossier à part, `main` non touché)
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -3 bilan-base-2
git worktree add ..\_wt-bilan-base-2 bilan-base-2
cd ..\_wt-bilan-base-2
cmd /c mklink /J node_modules ..\mimmoza-front-v2\node_modules
node --import ./scripts/crochets-tests.mjs --test src/spaces/promoteur/bilan-promoteur/bilanBase2.test.ts src/spaces/promoteur/bilan-promoteur/etudesBilanBase.test.ts src/spaces/promoteur/bilan-promoteur/bilanBascule.test.ts src/spaces/promoteur/bilan-promoteur/bilanBascule2.test.ts src/spaces/promoteur/bilan-promoteur/bilanBascule3.test.ts
npx eslint src/spaces/promoteur/bilan-promoteur/basePrixEtude.ts src/spaces/promoteur/bilan-promoteur/bilanBascule3.test.ts src/spaces/promoteur/bilan-promoteur/bilanMoteurUnique.ts src/spaces/promoteur/bilan-promoteur/saisiesPageBilanUnique.ts src/spaces/promoteur/bilan-promoteur/EncadreEcartMoteurUnique.tsx src/spaces/promoteur/bilan-promoteur/BandeauEtudesEnBase.tsx src/spaces/promoteur/bilan-promoteur/etudesBilanBase.ts src/spaces/promoteur/bilan-promoteur/etudesBilanBase.test.ts src/spaces/promoteur/bilan-promoteur/useEtudeBilanEnBase.ts src/spaces/promoteur/bilan-promoteur/bilanBase2.test.ts
npx eslint src/spaces/promoteur/bilan-promoteur/BilanPromoteurPage.tsx
npx tsc -p tsconfig.app.json --noEmit
cd C:\Users\maigr\Dev\mimmoza-front-v2
cmd /c rmdir ..\_wt-bilan-base-2\node_modules
git worktree remove ..\_wt-bilan-base-2
```
Attendu : tests tous « pass » (11 + 17 + 15 + 11 + 8 = 62) ; premier `npx eslint` sans aucune ligne ; second : 30 problèmes
(antérieurs, § 5). `cmd /c rmdir` retire la jonction sans toucher au `node_modules` du dépôt principal.

## Récapitulatif pour Codex
```
Mimmoza — branche bilan-base-2 (depuis bilan-base-1, 52eeff94 ; code 9658f5cf), non poussée, non déployée, aucune migration.
1) Correctif ESLint src/spaces/promoteur/bilan-promoteur/basePrixEtude.ts, hydraterSaisiePrix : la déstructuration
   { base_prix: _b, base_prix_a_confirmer: _c, base_prix_confirmee_le: _d, tva_lots: _t, ...reste } (4 no-unused-vars)
   est remplacée par une copie { ...merged } puis delete des 4 clés (constante CLES_SAISIE_PRIX). Sortie identique au
   caractère près (ordre des clés compris), prouvée sur 70 cas contre une copie de l'ancienne version.
2) Prix du foncier en base : la clé localStorage (userStorage) mimmoza.bilan.land_price_eur.<étude>, écrite par
   BilanPromoteurPage.tsx et relue quand ass.landPriceEur est vide, voyage dans la colonne jsonb hypotheses de
   public.promoteur_bilan_etudes sous la clé dédiée 'prix_foncier_eur_navigateur' (nombre > 0), derrière le même
   interrupteur VITE_BILAN_ETUDES_EN_BASE ("1" seulement ; éteint = identique au caractère près, testé, 0 requête).
   etudesBilanBase.ts : PREFIXE_PRIX_FONCIER, CLE_HYPOTHESES_PRIX_FONCIER, clePrixFoncierEtude, prixFoncierDepuisTexte,
   separerPrixFoncier ; EtudeLocale.prixFoncier facultatif ; ligneDepuisLocal ajoute la clé si lisible ; appliquer la
   retire des hypothèses recopiées et repose la clé à part (base sans prix → clé retirée, valeur gardée dans
   mimmoza.bilan.etudes_base.sauvegarde.<étude>.prix_foncier) ; empreintes : pf seulement s'il existe (BILAN-BASE-1
   inchangé sans foncier). useEtudeBilanEnBase.ts : préfixe protégé de la purge (allumé seulement). Pas de migration.
3) ESLint : 0 problème sur basePrixEtude.ts, bilanBascule3.test.ts, bilanMoteurUnique.ts, saisiesPageBilanUnique.ts,
   EncadreEcartMoteurUnique.tsx, BandeauEtudesEnBase.tsx, etudesBilanBase.ts, etudesBilanBase.test.ts,
   useEtudeBilanEnBase.ts, bilanBase2.test.ts. BilanPromoteurPage.tsx : 31 → 30 (l'avertissement de l'hydratation,
   modeBilan constant, traité par eslint-disable-line, la ligne exacte étant figée par un test existant) ; les 30 restants
   sont antérieurs (28 sur main, 3 de bilan-bascule-1/2) et non traités.
Tests : node --import ./scripts/crochets-tests.mjs --test src/spaces/promoteur/bilan-promoteur/bilanBase2.test.ts → 11/11 ;
15 fichiers existants non modifiés, 159/159 verts (170 au total).
Décisions ouvertes : nom de la clé dédiée, retrait de la clé à part quand la base n'a pas de foncier, lot ESLint de la page,
migration BILAN-BASE-1 puis interrupteur.
```
