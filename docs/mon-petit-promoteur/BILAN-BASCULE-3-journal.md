# BILAN-BASCULE-3 — base du prix enregistrée avec l'étude, TVA par lot, encadré d'écart complété

Agent BILAN-BASCULE-3, 10/12/2026. Branche `bilan-bascule-3`, partie de `bilan-bascule-2` (929b23cf). **Proposition** :
pas de push, pas de déploiement, pas de migration, aucune dépense. Moteur unique `supabase/functions/_shared/finance/bilan`
**lu sans modification** ; `copilot-chat/**` non touché (lu seulement pour relancer les tests existants).

## 0. En bref
- Tout ne vaut qu'avec `VITE_BILAN_MOTEUR_UNIQUE=parallele` ou `unique`. **Interrupteur non posé : identique à aujourd'hui**
  (rien n'est lu ni écrit en plus ; `bilanBascule.test.ts` 15/15 et `bilanBascule2.test.ts` 11/11 sans modification).
- **Base du prix enregistrée** : chaque étude porte `base_prix: 'HT' | 'TTC'` dans son stockage existant
  (`mimmoza.bilan.assumptions.<étude>`, objet des hypothèses de la page). Étude **ancienne** (sans ce champ) : lue **HT**,
  prix **jamais converti**, bandeau « Prix saisi avant le 10/12/2026 : lu comme HT. Confirmer HT ou TTC » avec deux boutons ;
  le choix est enregistré (avec sa date). Le moteur unique reçoit la **base réelle**.
- **TVA par lot** : la page « Bilan promoteur » ne sépare pas libre / social — elle n'a **qu'un lot de recettes, « Logements »**.
  Le choix du taux est donc offert sur ce lot : 20 % (CGI art. 278), 10 % (CGI art. 279-0 bis A), 5,5 % (CGI art. 278 sexies,
  I-7° et III-2°) ; défaut 20 %.
- **Encadré d'écart (`parallele`)** : nouvelle ligne « Base de prix et TVA retenues par le moteur unique : … ».
- **Ascain** : étude ancienne non confirmée → marge −41 960 € (5 500 lu HT, comme BILAN-BASCULE-1) au lieu de −308 292 € ;
  confirmée TTC → 1 363 542 € HT = chat ; confirmée HT → 1 636 250 € HT = chat avec « HT ».

## 1. Où est stockée l'étude (retrouvé)
`BilanPromoteurPage.tsx` enregistre déjà, par étude, l'objet `ass` (hypothèses) en JSON dans le navigateur :
`userStorage.setItem(bilanAssumptionsKey(studyId), JSON.stringify(ass))`, clé `mimmoza.bilan.assumptions.<étude>`.
Les nouveaux champs **voyagent dans cet objet** : aucune nouvelle clé, aucune ligne d'écriture modifiée, aucune migration.
| Champ | Valeurs | Sens |
|---|---|---|
| `base_prix` | `'HT'` / `'TTC'` | base dans laquelle le prix /m² a été saisi |
| `base_prix_a_confirmer` | `true` / `false` | étude ancienne lue HT, en attente du choix |
| `base_prix_confirmee_le` | `'AAAA-MM-JJ'` | date du choix (bandeau ou sélecteur) |
| `tva_lots` | `{ logements: 20 \| 10 \| 5.5 }` | taux du lot ; absent ou non admis = 20 % |
`patchBilan` (base Supabase) ne reçoit que des montants, inchangé. **Pas de migration** : la base du prix n'a de sens qu'avec
le prix /m², qui n'est lui-même stocké que dans le navigateur ; une colonne seule n'apporterait rien (décision D-3).

## 2. Ce qui a été fait (AVANT → APRÈS)

Nouveaux fichiers :
- `src/spaces/promoteur/bilan-promoteur/basePrixEtude.ts` — fonctions pures : `hydraterSaisiePrix`, `confirmerBasePrix`,
  `choisirTvaLot`, `basePrixEtude`, `baseAConfirmer`, `tvaLotEtude`, `baseDeclaree`, `tvaDeclaree`, `tvaAdmise`, `TAUX_TVA_LOTS`
  (taux, cas, article, vérification), `TEXTE_BANDEAU_BASE_PRIX`, `indicationPrixTtcDepuisHt`, `indicationCaLogementsEtude`, `texteBaseEtTaux`.
- `src/spaces/promoteur/bilan-promoteur/bilanBascule3.test.ts` — 8 tests.

### 2.1 Hydratation de l'étude (`BilanPromoteurPage.tsx`)
AVANT
```tsx
        } else if (!Number.isFinite(merged.landPriceEur)) { merged.landPriceEur = NaN; }
        setAss(merged);
      } else {
        const rawPrice = userStorage.getItem(bilanLandPriceKey(studyId));
        const price = rawPrice ? Number(rawPrice) : NaN;
        setAss(Number.isFinite(price) && price > 0 ? { ...DEFAULT_ASSUMPTIONS, landPriceEur: price } : DEFAULT_ASSUMPTIONS);
      }
```
APRÈS
```tsx
        } else if (!Number.isFinite(merged.landPriceEur)) { merged.landPriceEur = NaN; }
        // BILAN-BASCULE-3 — base du prix enregistrée avec l'étude (étude ancienne sans base : lue HT, bandeau).
        setAss(saisiesTtcActives(modeBilan) ? hydraterSaisiePrix(merged, saved) : merged);
      } else {
        const rawPrice = userStorage.getItem(bilanLandPriceKey(studyId));
        const price = rawPrice ? Number(rawPrice) : NaN;
        const neuves = Number.isFinite(price) && price > 0 ? { ...DEFAULT_ASSUMPTIONS, landPriceEur: price } : DEFAULT_ASSUMPTIONS;
        setAss(saisiesTtcActives(modeBilan) ? hydraterSaisiePrix(neuves, null) : neuves);
      }
```
Règle de `hydraterSaisiePrix` : hypothèses enregistrées **sans** `base_prix` → `base_prix: 'HT'`, `base_prix_a_confirmer: true` ;
**avec** → reprise telle quelle ; **rien d'enregistré** (étude nouvelle) → `'TTC'` (décision q. 3 du 09/12). Taux de TVA relu
seulement s'il est dans la liste sourcée. L'écriture (`JSON.stringify(ass)`) est inchangée : la base est donc enregistrée au premier
passage, et le bandeau reste tant qu'Albé n'a pas choisi.

### 2.2 Prix HT de l'ancien calcul (`saisiesPageBilanUnique.ts`)
AVANT
```ts
  if (!saisiesTtcActives(mode)) return ass;
  return { ...ass, salePriceEurM2Hab: prixHtDepuisTtc(ass.salePriceEurM2Hab) };
```
APRÈS
```ts
  if (!saisiesTtcActives(mode)) return ass;
  if (basePrixEtude(ass) === 'HT') return ass;
  return { ...ass, salePriceEurM2Hab: prixHtDepuisTtc(ass.salePriceEurM2Hab, tvaLotEtude(ass)) };
```
(objet sans `base_prix` → TTC à 20 %, exactement BILAN-BASCULE-2.) `indicationPrixHt(prixTtc, tvaPct = 20)` : second paramètre
optionnel, texte « TVA 5,5 %, calculée » quand le taux change.

### 2.3 Base réelle transmise au moteur unique (`bilanMoteurUnique.ts`)
AVANT
```ts
  const e = entreesDepuisPage(x, { encours: true, parkingDansCout: true, ...extra });
  if (!o.prixVenteTtc) return e;
  return { ...e, recettes: e.recettes.map((l) => ({ ...l, basePrix: 'TTC' as const, tvaPct: TVA_VENTE_PCT_MOTEUR })) };
…
    prixVenteBase: o.prixVenteTtc ? 'TTC' : 'HT',
    tvaVentePct: o.prixVenteTtc ? TVA_VENTE_PCT_MOTEUR : null,
```
APRÈS
```ts
  const e = entreesDepuisPage(x, { encours: true, parkingDansCout: true, ...extra });
  const { base, tva } = regleTvaPage(x, o);
  if (base === 'TTC') return { ...e, recettes: e.recettes.map((l) => ({ ...l, basePrix: 'TTC' as const, tvaPct: tva as number })) };
  if (tva === null) return e;
  // Base HT avec un taux choisi : le HT ne change pas, seul le CA TTC suit le taux.
  return { ...e, recettes: e.recettes.map((l) => ({ ...l, tvaPct: tva })) };
…
    prixVenteBase: regleTvaPage(x, o).base,
    tvaVentePct: regleTvaPage(x, o).tva,
```
`regleTvaPage` : base = option `basePrix`, sinon `base_prix` enregistré (porté par `x.ass`, que la page passe déjà au moteur),
sinon `prixVenteTtc` ; TVA = option `tvaVentePct`, sinon `tva_lots.logements` enregistré, sinon 20 % en TTC / règle du moteur en HT.
Ainsi l'appel de la page `{ prixVenteTtc: true, fondsPropresSaisisEur: fondsPropresSaisis }` reste tel quel, et une étude ancienne
est lue HT par le moteur unique. Sans options ni champs : calcul de BILAN-BASCULE-1 (test BB2 `deepEqual` vert).

### 2.4 Écran (`BilanPromoteurPage.tsx`, carte « Hypothèses », modes `parallele` / `unique` seulement)
AVANT
```tsx
{saisiesTtcActives(modeBilan)
  ? <div><div style={labelStyle}>Prix de vente TTC /m²</div><input … /><div …>{indicationPrixHt(ass.salePriceEurM2Hab)}</div></div>
  : <div><div style={labelStyle}>Prix vente (€/m² vend.)</div>…
```
APRÈS
```tsx
{saisiesTtcActives(modeBilan) && baseAConfirmer(ass) && (
  <div … orange …>⚠️ {TEXTE_BANDEAU_BASE_PRIX}
    <button onClick={() => setAss((p) => confirmerBasePrix(p, "HT"))}>Confirmer HT</button>
    <button onClick={() => setAss((p) => confirmerBasePrix(p, "TTC"))}>Confirmer TTC</button></div>
)}
{saisiesTtcActives(modeBilan)
  ? (basePrixEtude(ass) === "TTC"
    ? <div><div style={labelStyle}>Prix de vente TTC /m²</div><input … /><div …>{tva === 20 ? <span>{indicationPrixHt(ass.salePriceEurM2Hab)}</span> : <span>{indicationPrixHt(ass.salePriceEurM2Hab, tvaLotEtude(ass))}</span>}</div></div>
    : <div><div style={labelStyle}>Prix de vente HT /m²</div><input … /><div …>{indicationPrixTtcDepuisHt(…)}</div></div>)
  : <div><div style={labelStyle}>Prix vente (€/m² vend.)</div>…   (inchangé)
```
(le cas 20 % garde l'appel exact de BILAN-BASCULE-2, vérifié par une assertion existante.) Nouveau champ après « Fonds propres (€) » :
« Base du prix · TVA lot « Logements » » — sélecteur HT / TTC (change la base enregistrée, **ne convertit pas** le montant) et
sélecteur du taux (20 / 10 / 5,5 %), avec sous le champ l'article et le cas d'application du taux choisi.
Ligne « CA logements » : `indicationCaLogements(…, ass.salePriceEurM2Hab)` → `indicationCaLogementsEtude(…, ass)`
(« 297,5 m² × 5 213 €/m² HT (5 500 €/m² TTC saisis, TVA 5,5 %) » ou « … × 5 500 €/m² HT (base HT à confirmer ; TVA 20 % pour le CA TTC) »).

### 2.5 Encadré d'écart (`parallele`)
AVANT : `<EncadreEcartMoteurUnique postes={…} indicateurs={…} />`
APRÈS : `<EncadreEcartMoteurUnique postes={…} indicateurs={…} baseEtTaux={ecartsMoteurUnique.baseEtTaux} />`, avec
`baseEtTaux: texteBaseEtTaux(bilanUnique, baseAConfirmer(ass))`, affiché sous le titre : « Base de prix et TVA retenues par le
moteur unique : Prix de vente lu TTC, HT = TTC ÷ (1 + 20 %) · TVA logements 20 % (CGI, art. 278) » ou « Prix de vente lu HT
(étude ancienne, base à confirmer) ; la TVA ne sert qu'au CA TTC · TVA 20 % [H] défaut du moteur ».

## 3. Taux de TVA proposés et sources (vérifiées le 10/12/2026)
| Taux | Cas | Article | Vérifié sur |
|---|---|---|---|
| 20 % | vente de logements neufs, cas général | CGI, art. 278 | BOFiP BOI-TVA-LIQ-20 : « Il est fixé à 20 % pour la France métropolitaine et la Corse » |
| 10 % | livraison à une personne morale de logements intermédiaires loués en résidence principale, plafonds de ressources et de loyers, communes / ensembles à plus de 25 % de logements sociaux | CGI, art. 279-0 bis A | BOFiP BOI-TVA-IMM-30 (version du 08/07/2026), § 10 |
| 5,5 % | accession sociale, résidence principale, plafonds de prix et de ressources, quartier ANRU / QPV ou à moins de 300 m (ensemble à moins de 500 m) | CGI, art. 278 sexies, I-7° et III-2° | BOFiP BOI-TVA-IMM-20-20-20 (en vigueur au 21/10/2026), I, § 1 |
Sources consultées : doctrine administrative publiée sur bofip.impots.gouv.fr (qui cite le CGI) ; **Légifrance et service-public
n'ont pas été lus directement** dans cette mission. Non proposés faute de source vérifiée ici : PSLA, ventes en bloc de logements
sociaux à un organisme HLM (5,5 % / 10 % selon le financement) — la page n'a d'ailleurs pas de lot social.

## 4. Chiffres Ascain (défauts de la page, SDP 350 m², SHAB 297,5 m², 5 500 €/m², foncier 500 100 €, 2 145 €/m² SDP)
| Étude | Base / TVA lues | CA HT page | CA TTC | Marge page | Chat (même base / taux) |
|---|---|---:|---:|---:|---:|
| Ancienne, non confirmée | HT (bandeau) / 20 % [H] | 1 636 250 | 1 963 500 | −41 959,90 | 1 636 250 (chat « HT ») |
| Confirmée TTC (ou nouvelle) | TTC / 20 % | 1 363 541,67 | 1 636 250 | −308 292,41 | 1 363 542 / 1 636 250 |
| Confirmée HT | HT / 20 % | 1 636 250 | 1 963 500 | −41 959,90 | 1 636 250 |
| TTC, TVA 5,5 % | TTC / 5,5 % | 1 550 947,87 | 1 636 250 | — | 1 550 948 |
| HT, TVA 10 % | HT / 10 % | 1 636 250 | 1 799 875 | — | — |
En `parallele`, l'ancien calcul affiché part du même CA HT que le moteur unique dans chaque cas (testé).

## 5. Tests exacts (VM Linux, Node 22.23, `node --import ./scripts/crochets-tests.mjs --test …`)
Nouveaux : `src/spaces/promoteur/bilan-promoteur/bilanBascule3.test.ts` **8/8** — étude ancienne → HT + bandeau (2 modes) ;
étude nouvelle → TTC, enregistrée dans la clé existante ; confirmation TTC (relue après stockage, Ascain = chat 1 363 542 €) ;
confirmation HT (= chat « HT ») ; TVA par lot (liste sourcée, taux non sourcé refusé, relecture tolérante) ; TVA 5,5 % TTC
(page = chat) et 10 % HT ; encadré d'écart ; mode éteint.
Existants, **non modifiés** : `bilanBascule` 15/15, `bilanBascule2` 11/11, `syntheseBilan.caracterisation` 5/5,
`chiffrageBilan` 5/5, `metreStudio` 7/7, `rapport/chiffrageBilanChat` 3/3, `rapport/rapportExport` 10/10,
`_shared/finance/bilan/ombre` 14/14, `moteur` 30/30, `programme` 14/14, `tri` 6/6, `bilanReference.caracterisation` 25/25,
`services/massing/massingEconomics.caracterisation` 6/6.
tsc ciblé (options de tsconfig.app.json, TypeScript 7.0.2 de la VM — le projet est en 5.9.3) : `basePrixEtude.ts`,
`saisiesPageBilanUnique.ts`, `bilanMoteurUnique.ts`, `EncadreEcartMoteurUnique.tsx` : **0 erreur** ; `BilanPromoteurPage.tsx` :
erreurs seulement d'environnement ou antérieures (lignes 23, 33, 226-227, 420-423, 729, 1015, 1240 : `@turf/turf` absent, types
`exceljs`, magasins zustand non typés, « expression toujours nulle » de TS 7) ; **aucune dans les lignes modifiées**.
Note VM : copie locale minimale des bundles `exceljs`, `jspdf`, `jspdf-autotable`, `fast-png`, `iobuffer`, `fflate`, `jszip`,
`docx`, `pako`, types React / GeoJSON (non commités).

## 6. Décisions prises dans cette mission
- D-1 Étude « ancienne » = hypothèses enregistrées **sans** `base_prix` (y compris celles saisies pendant un essai
  BILAN-BASCULE-2 : elles passent par le bandeau, c'est voulu). Étude sans hypothèses enregistrées = nouvelle = TTC.
- D-2 Le montant saisi n'est **jamais** converti : ni au chargement, ni à la confirmation, ni au changement de base.
- D-3 Pas de migration (voir § 1).
- D-4 Le sélecteur HT / TTC reste disponible après confirmation (corriger un mauvais clic) ; il enregistre la base et la date.
- D-5 Base HT + taux choisi : le taux est transmis au moteur (CA TTC exact), le HT ne bouge pas.

## 7. Limites
- Un seul lot de recettes sur la page : le « choix par lot » porte sur « Logements » ; il n'y a ni lot social, ni commerces.
- La page « Bilan » (`pages/Bilan.tsx`, bilan saisi) ne saisit pas de prix /m² : rien à changer.
- La base et la TVA sont, comme toutes les hypothèses de la page, stockées **dans le navigateur** (par utilisateur, par étude) :
  un autre navigateur reverra le bandeau.
- L'export Excel propre à la page (bouton « Excel » de Bilan promoteur) et le rapport du chat ne lisent pas encore `base_prix` /
  `tva_lots` (hors périmètre ; inchangés).
- `evaluation.prixVenteM2` de la synthèse garde le prix saisi, quelle que soit sa base.
- Aucun rendu navigateur effectué (pas d'essai visuel) : à faire pendant l'essai `parallele`.

## 8. Commandes PowerShell (essai local, dossier à part, `main` non touché)
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -3 bilan-bascule-3
git worktree add ..\_wt-bilan-bascule-3 bilan-bascule-3
cd ..\_wt-bilan-bascule-3
npm install
node --import ./scripts/crochets-tests.mjs --test src/spaces/promoteur/bilan-promoteur/bilanBascule3.test.ts
$env:VITE_BILAN_MOTEUR_UNIQUE = "parallele"; npm run dev
```
Ouvrir http://localhost:5173 → Promoteur → Bilan promoteur → une étude existante (Ascain) : le bandeau orange doit s'afficher,
le prix lu HT ; cliquer « Confirmer TTC », recharger la page (F5) : plus de bandeau, libellé « Prix de vente TTC /m² ». Ouvrir
l'encadré « Écart avec le moteur unique » : ligne « Base de prix et TVA retenues… ». Choisir 5,5 % : HT recalculé. Fin :
```powershell
Remove-Item Env:VITE_BILAN_MOTEUR_UNIQUE
cd C:\Users\maigr\Dev\mimmoza-front-v2
git worktree remove ..\_wt-bilan-bascule-3
```

## Récapitulatif pour Codex
```
Mimmoza — branche bilan-bascule-3 (depuis bilan-bascule-2, 929b23cf), proposition non poussée, non déployée, sans migration.
But : la page « Bilan promoteur » (src/spaces/promoteur/bilan-promoteur/BilanPromoteurPage.tsx), quand
VITE_BILAN_MOTEUR_UNIQUE vaut « parallele » ou « unique », enregistre la base du prix de vente avec l'étude et le taux de TVA.
Interrupteur non posé : page identique à aujourd'hui.
Stockage : objet des hypothèses déjà enregistré dans le navigateur, clé mimmoza.bilan.assumptions.<étude> (userStorage).
Champs ajoutés dans cet objet : base_prix 'HT'|'TTC', base_prix_a_confirmer bool, base_prix_confirmee_le 'AAAA-MM-JJ',
tva_lots { logements: 20|10|5.5 }.
Règles : hypothèses enregistrées sans base_prix = étude ancienne → lue HT, prix jamais converti, bandeau
« Prix saisi avant le 10/12/2026 : lu comme HT. Confirmer HT ou TTC » + boutons « Confirmer HT » / « Confirmer TTC » (choix
enregistré). Rien d'enregistré = étude nouvelle = TTC. Le moteur unique reçoit la base réelle (bilanMoteurUnique.ts,
regleTvaPage : option basePrix > base_prix de l'étude > prixVenteTtc ; TVA : option > tva_lots.logements > 20 %).
TVA : la page n'a qu'un lot « Logements » ; choix 20 % (CGI art. 278), 10 % (CGI art. 279-0 bis A, logement intermédiaire
livré à une personne morale), 5,5 % (CGI art. 278 sexies I-7° et III-2°, accession sociale ANRU/QPV) ; sources : BOFiP
BOI-TVA-LIQ-20, BOI-TVA-IMM-30, BOI-TVA-IMM-20-20-20. Taux hors liste refusé.
Encadré d'écart (parallele) : affiche « Base de prix et TVA retenues par le moteur unique : … ».
Fichiers : basePrixEtude.ts (nouveau), saisiesPageBilanUnique.ts, bilanMoteurUnique.ts, EncadreEcartMoteurUnique.tsx,
BilanPromoteurPage.tsx, bilanBascule3.test.ts (8 tests).
Ascain (SDP 350, 5 500 €/m², foncier 500 100 €) : ancienne non confirmée → CA HT 1 636 250, marge −41 959,90 ;
confirmée TTC → CA HT 1 363 541,67 = chat 1 363 542, marge −308 292,41 ; TVA 5,5 % TTC → 1 550 947,87 = chat.
Tests : node --import ./scripts/crochets-tests.mjs --test <fichier> ; bilanBascule3 8/8 ; bilanBascule 15/15 et
bilanBascule2 11/11 et autres tests du bilan verts sans modification.
Reste à faire : essai visuel en parallele puis unique ; export Excel de la page et rapport du chat ne lisent pas base_prix.
```
