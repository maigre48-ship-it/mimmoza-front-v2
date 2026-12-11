# GRILLE-FILM-149 — journal (11/12/2026)

Branche `grille-film-149`, partie de `parcours-integration-6` (710fe03b). Rien n'est poussé, déployé ni appliqué. Aucun
prix actif n'a changé : la grille active de la branche reste 2026-12-b (empreinte `99a1fa79`, test n° 1 de
`grille-2026-12-h.test.ts`). **La grille unique 2026-12-h reste INACTIVE** (`GRILLE_2026_12_H_ACTIVE = false`).

| # | Commit | Contenu |
|---|---|---|
| 1 | `197336fb` | `grille-2026-12-h.ts` : M15 à 149 € ; prix des packs qui contiennent M15 ; migration h régénérée (empreinte `a9921d1e`) |
| 2 | `b8def23c` | **DÉCISION ALBÉ 11/12 : film 149 €** — `grille-2026-12-h.test.ts` : valeurs qui figeaient M15 à 1 490 €, l'empreinte et les prix de P2 / P3 / Commercialisation, plus de nouvelles assertions |
| 3 | (ce commit) | ce journal |

Objet : décision d'Albé du 11/12 à 18 h 30, « Film à 149 €. Je pourrai ajuster plus tard. » La grille h (préparée avec
un film à 1 490 €) est alignée sur la production, puis ses packs contenant M15 sont recalculés.

## 0. Comment la production fixe le film à 149 € (constaté sur `main`, b82db0de)

- **Code** : `supabase/functions/_shared/billing/catalogue.ts` de `main` porte `export let VERSION_GRILLE = '2026-12-c'`,
  avec `M15` à `prixHT: 149`, l'acte `film_60s` à 149 €, `film_sup` à 99 €, `pack_lancement` à 2 049 € et le pack de
  mission Commercialisation à 2 129 € (somme 2 278 €, même remise d'environ −6,5 % qu'avant). `grille-2026-12-b.ts`
  garde les anciens prix figés (`PRIX_FIGES_B_MODULES = { M15: 1490 }`) pour relire les devis b.
- **Base** : migration `supabase/migrations_a_decider/20261211150000_grille_2026_12_c_film_149.sql`, **appliquée en
  production le 11/12** par l'éditeur SQL (registre `MIGRATIONS-APPLIQUEES.md` : version `2026-12-c` ACTIVE, empreinte
  `a52c885a`, 63 lignes, dont 12 abonnements et paramètres). Elle suppose `20261211145000_tarifs_admin.sql` appliquée avant.
- **Admin › Tarifs** : `grilleDynamique.ts` (`appliquerGrilleServeur()`) recopie au démarrage la version **active en
  base** dans le catalogue en mémoire (prix, libellés, statuts, packs, abonnements). `VERSION_GRILLE` devient la version
  active (`definirVersionGrille`). Un prix modifié depuis Administration › Tarifs (`admin-tarifs-v1`, fonction
  `billing_publier_grille`) publie une **nouvelle version**. Le film à 149 € vient donc de la **grille c du code + sa
  migration appliquée**. Il **pourra** ensuite être changé par l'admin (« ajuster plus tard ») sans code.

**⚠️ Collision de nom (à trancher avant toute fusion, D-F149-5)** : sur `main`, « 2026-12-c » est la grille **film 149 € +
tarifs admin** (`a52c885a`, en production). Sur `parcours-integration-6`, « 2026-12-c » est la grille **M07** figée
(MISSION-M07-1, `08e6c3cc`, devis calculés côté serveur, aucune ligne en base). Ce sont deux contenus sous un même numéro.
La procédure MC-0 l'interdit, et `grilleDuBloc` relirait un devis de production « 2026-12-c » dans la mauvaise grille.

## 1. Prix AVANT / APRÈS (grille 2026-12-h, HT, 1 jeton = 0,10 €)

### 1.1 Module

| Module | AVANT (h, 11/12 9 h 24) | APRÈS | Production (main, c) |
|---|---|---|---|
| M15 Film 60 s | 1 490 € = 14 900 j. | **149 € = 1 490 j.** | 149 € |

Aucun autre prix de module ne change.

### 1.2 Packs qui contiennent M15 — **NOUVEAUX PRIX À VALIDER PAR ALBÉ**

Règle appliquée : remise d'environ −21,5 %, comme P1 (−21,1 %) et l'ancien P2 (−21,9 %). Le prix se termine par 9, comme
celui de chaque pack existant (29, 119, 359, 390, 790, 2 129…). P3 passe de −16,6 % à −22,1 % : c'est la consigne
« −21 à −22 % ». Pour Commercialisation, on reprend le **prix déjà en production** (2 129 €, décidé par Albé dans la
grille c), plutôt que d'inventer un troisième prix.

| Pack | Composition | AVANT : somme → prix (remise) | APRÈS : somme → prix (remise) | Jetons APRÈS | Statut |
|---|---|---|---|---|---|
| **P2** `dossier_complet` ⚠️ à valider | 14 calculs + M14 × 5 + M15 | 2 932 € → 2 290 € (−21,9 %) | **1 591 € → 1 249 € (−21,5 %)** | 12 490 | bientot |
| **P3** `dossier_complet_lancement` ⚠️ à valider | P2 + M16 | 4 422 € → 3 690 € (−16,6 %) | **3 081 € → 2 399 € (−22,1 %)** | 23 990 | bientot |
| `commercialisation` ⚠️ à valider | M07, M14 × 5, M15, M16 | 3 619 € → 3 390 € (−6,3 %) | **2 278 € → 2 129 € (−6,5 %)** = prix de production | 21 290 | bientot |

Packs sans M15, inchangés : express 29 € (somme 33), Faisabilité 119 € (150), Dossier banque 359 € (456), P1
`dossier_etude` 790 € (1 001), Dossier projet 390 € (496).

Contrôles de cohérence de l'échelle (testés) :
- P1 790 < P2 1 249 < P1 + 4 vues + film (790 + 596 + 149 = 1 535) ;
- P2 1 249 < P3 2 399 < P2 + M16 (1 249 + 1 490 = 2 739) ;
- Commercialisation + Faisabilité + modules restants = 2 901 € > P3 2 399 € ;
- quand on commande sa composition (tout ouvert), le devis choisit bien **chaque** pack : P2 12 490 j., P3 23 990 j.,
  Commercialisation 21 290 j. (+ préalables hors pack).

Variantes, si Albé préfère :
- prix « en 90 » (comme 790 / 2 290 / 3 690) : P2 1 290 € (−18,9 %) ou 1 190 € (−25,2 %), P3 2 390 € (−22,4 %) ;
- Commercialisation avec la même logique −21 % : 1 790 € (−21,4 %) au lieu de 2 129 €.

Changer un de ces prix revient à modifier une ligne de `PRIX_PACKS_FILM_149_H`, puis à régénérer la migration et la
nouvelle empreinte. Les tests signalent les valeurs à mettre à jour.

### 1.3 Empreinte

2026-12-h : `dee883f6` → **`a9921d1e`**. La grille active (2026-12-b, `99a1fa79`) ne change pas. c (`08e6c3cc`), f
(`0dbc9c63`) et g images (`b64a6d32`) restent figées, sans changement (tests 3 et 10).

## 2. Changements (AVANT / APRÈS)

### 2.1 `supabase/functions/_shared/billing/grille-2026-12-h.ts`

AVANT :
```ts
    if (m.code === 'M15') return { ...n, statutOffre: 'disponible' as const };
…
export function packsGrilleH(modules: readonly ModuleMission[], base: readonly PackMission[]): PackMission[] {
  return packsGrilleD(modules, base, 'A').map((p) => (p.code === 'commercialisation'
    ? { ...p, modules: p.modules.filter((l) => !RETIRES_DE_COMMERCIALISATION_H.includes(l.code)) }
    : p));
}
```
APRÈS :
```ts
export const PRIX_M15_H = 149;
export const PRIX_PACKS_FILM_149_H: Readonly<Record<string, number>> = {
  commercialisation: 2129,
  dossier_complet: 1249,
  dossier_complet_lancement: 2399,
};
…
    if (m.code === 'M15') return { ...n, prixHT: PRIX_M15_H, statutOffre: 'disponible' as const }; // GRILLE-FILM-149
…
export function packsGrilleH(modules: readonly ModuleMission[], base: readonly PackMission[]): PackMission[] {
  return packsGrilleD(modules, base, 'A')
    .map((p) => (p.code === 'commercialisation'
      ? { ...p, modules: p.modules.filter((l) => !RETIRES_DE_COMMERCIALISATION_H.includes(l.code)) }
      : p))
    // GRILLE-FILM-149 : prix des packs qui contiennent M15 (film à 149 €).
    .map((p) => (p.code in PRIX_PACKS_FILM_149_H ? { ...p, prixHT: PRIX_PACKS_FILM_149_H[p.code] } : p));
}
```
Les commentaires d'en-tête sont mis à jour. `grille-2026-12-d.ts` (candidate remplacée) n'est **pas** touché : son
`PRIX_D` garde 2 290 / 3 690, et h surcharge ces prix.

### 2.2 Migration `supabase/migrations_a_decider/20261211120000_grille_unique_2026_12_h.sql` (NON appliquée)

Le bloc est régénéré par `catalogueEnSql(grilleH())`, identique à l'octet près (test 12). AVANT / APRÈS des lignes qui
changent :
```sql
-- AVANT
values ('2026-12-h', 'dee883f6', 0.1)
  ('2026-12-h', 'module_mission', 'M15', 'Film 60 s', 1490, 14900, null, 'disponible', …),
  ('2026-12-h', 'pack_mission', 'commercialisation', 'Pack Commercialisation', 3390, 33900, null, 'bientot', {… "somme_modules_ht_eur":3619}),
  ('2026-12-h', 'pack_mission', 'dossier_complet', 'Pack Dossier complet', 2290, 22900, null, 'bientot', {… "somme_modules_ht_eur":2932}),
  ('2026-12-h', 'pack_mission', 'dossier_complet_lancement', 'Pack Dossier complet + lancement', 3690, 36900, null, 'bientot', {… 4422}),
  … is distinct from 'dee883f6' …
-- APRÈS
values ('2026-12-h', 'a9921d1e', 0.1)
  ('2026-12-h', 'module_mission', 'M15', 'Film 60 s', 149, 1490, null, 'disponible', …),
  ('2026-12-h', 'pack_mission', 'commercialisation', 'Pack Commercialisation', 2129, 21290, null, 'bientot', {… "somme_modules_ht_eur":2278}),
  ('2026-12-h', 'pack_mission', 'dossier_complet', 'Pack Dossier complet', 1249, 12490, null, 'bientot', {… "somme_modules_ht_eur":1591}),
  ('2026-12-h', 'pack_mission', 'dossier_complet_lancement', 'Pack Dossier complet + lancement', 2399, 23990, null, 'bientot', {… 3081}),
  … is distinct from 'a9921d1e' …
```
L'en-tête (liste des changements) est aussi mis à jour.
**Retour arrière** : `supabase/migrations_a_decider/20261211120000_grille_unique_2026_12_h_rollback.sql`, **inchangé**. Il
réactive 2026-12-b, puis supprime h si aucune mission ni aucun pack n'y renvoie (sinon il la garde inactive). Aucun
solde n'est touché.

## 3. Tests (VM Linux, Node 22.23.5, copie `/tmp`, aucun appel réseau, modèle ni base)

Commande : `node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test <f>`

| Groupe | Résultat |
|---|---|
| `grille-2026-12-h.test.ts` (après le commit 2) | **12/12** ; entre les commits 1 et 2, 7 échecs attendus (valeurs figées) |
| Nouveaux contrôles dans ce fichier | M15 = 149 € / 1 490 j. (seuls prix, statut et mention changent) ; `PRIX_PACKS_FILM_149_H` ; tous les packs avec M15 et eux seuls ; sommes 2 278 / 1 591 / 3 081 ; remises 21,5 / 22,1 / 6,5 % ; échelle P1 < P2 < P3 ; devis M15 seul 2 750 j., M14 × 5 + M15 **8 650 j.** (avant 22 060) ; chaque pack choisi pour sa composition |
| Billing : `catalogue-table` 10, `grille-2026-12-b` 7, `grille-2026-12-d` 10, `grille-film` 2, `grille-images` 2, `grille-m07` 3, `integration14-packs` 3, `mission` 21, `tarifsFonctionnalites` 4 | **0 échec** |
| Mission : `agent/mission` 48, `mission-m07` 5, `mission-fond` 6, `mission-film` 6, `mission-images` 7, `mission-m06-1` 11, `parcours-mission-1` 14, `mission-carte` 5, `mission-carte-reel` 8, `mission-carte-interrupteur` 3, `mission-file/pi6VersionM07` 6 | **0 échec** |
| Goldens : `mission-carte-golden` 11, `registre-golden` 17, `urbanisme-golden` 11 | **0 échec, aucun golden changé** |
| `taille-deploiement` | **5/5** |
| tsc `--strict` `tsconfig.index.json` (copilot-chat/index.ts et ses imports) | **0 erreur** |
| tsc `--strict` ciblé (configuration temporaire, non commitée) : `grille-2026-12-h.ts` + test, `catalogue.ts`, `grille-2026-12-d.ts`, `catalogue-sql.ts` | **0 erreur** |

## 4. Décisions à valider (Albé)

| Décision | Proposition | Alternatives |
|---|---|---|
| **D-F149-1** Prix de P2 « Dossier complet » | **1 249 € HT = 12 490 jetons** (somme 1 591 €, −21,5 %) — **À VALIDER PAR ALBÉ** | 1 290 € (−18,9 %) ; 1 190 € (−25,2 %) |
| **D-F149-2** Prix de P3 « Dossier complet + lancement » | **2 399 € HT = 23 990 jetons** (somme 3 081 €, −22,1 %) — **À VALIDER PAR ALBÉ** | 2 390 € (−22,4 %) ; 2 590 € (−15,9 %, ancienne remise de P3) |
| **D-F149-3** Pack Commercialisation dans h | **2 129 €** (prix déjà en production, −6,5 %) — **À VALIDER PAR ALBÉ** | 1 790 € (−21,4 %, même logique que les packs « dossier ») |
| **D-F149-4** Actes du Studio dans h | Non changés ici (hors mission) : h hérite de 2026-12-b, soit `film_60s` 1 490 €, `film_sup` 990 € et `pack_lancement` 3 290 €. **Si h était activée telle quelle, ces trois prix remonteraient** au-dessus de la production (149 / 99 / 2 049 €). À aligner avant l'activation : les actes ne dépendent pas de `GrilleMission`, le changement relève donc de `catalogue.ts` lors de la fusion avec `main`. | — |
| **D-F149-5** Fusion avec `main` | Avant toute activation de h : (a) renommer la grille M07 figée de la branche (« 2026-12-c » est pris en production par la grille film 149) ; (b) refonder h sur la grille de production (c `a52c885a` + abonnements et paramètres TARIFS-ADMIN), et non plus sur 2026-12-b ; (c) adapter les contrôles préalables de la migration h (elle vérifie 2026-12-b, alors que la version active en base est 2026-12-c, ou une version publiée depuis l'admin). | — |

D-OG-4 (P1 à P3 « bientot » jusqu'à Stripe) ne change pas. P2, à 1 249 €, dépasse toujours le seuil de 500 € : le
paiement direct y reste obligatoire.

## 5. PowerShell (vérifier sur le PC, sans toucher au dossier principal)

```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git worktree add C:\Users\maigr\Dev\_wt-film-149 grille-film-149
cd C:\Users\maigr\Dev\_wt-film-149
cmd /c mklink /J node_modules C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
$F = @(
  "supabase/functions/_shared/billing/grille-2026-12-h.test.ts",
  "supabase/functions/_shared/billing/catalogue-table.test.ts",
  "supabase/functions/_shared/billing/mission.test.ts",
  "supabase/functions/copilot-chat/agent/mission.test.ts",
  "supabase/functions/copilot-chat/mission-carte-golden.test.ts",
  "supabase/functions/copilot-chat/registre-golden.test.ts",
  "supabase/functions/copilot-chat/taille-deploiement.test.ts"
)
foreach ($t in $F) { Write-Host "== $t"; node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test $t 2>&1 | Select-String -Pattern "^# (pass|fail)" }
node node_modules/typescript/bin/tsc -p supabase/functions/copilot-chat/__outils__/tsc/tsconfig.index.json
# Nettoyage : retirer d'abord la jonction (sinon on risque d'effacer le vrai node_modules), puis le worktree
cd C:\Users\maigr\Dev\mimmoza-front-v2
cmd /c rmdir C:\Users\maigr\Dev\_wt-film-149\node_modules
git worktree remove C:\Users\maigr\Dev\_wt-film-149
```
Résultat attendu : `# fail 0` partout ; tsc n'affiche aucune ligne.

## 6. Récapitulatif pour Codex

```
Contexte : Mimmoza (SaaS PropTech), dépôt mimmoza-front-v2. Branche grille-film-149, partie de parcours-integration-6
(710fe03b). Commits : 197336fb (code + migration), b8def23c (« DÉCISION ALBÉ 11/12 : film 149 € », tests), puis le
journal docs/mon-petit-promoteur/GRILLE-FILM-149-journal.md. Rien n'est poussé, déployé ni appliqué.
Décision d'Albé du 11/12 à 18 h 30 : film M15 à 149 € HT (comme la production : grille 2026-12-c de main, migration
20261211150000_grille_2026_12_c_film_149.sql appliquée, prix ensuite modifiables dans Administration › Tarifs via
grilleDynamique.ts).
Fait dans la grille unique candidate 2026-12-h (INACTIVE, GRILLE_2026_12_H_ACTIVE = false ; grille active de la branche
toujours 2026-12-b, 99a1fa79) :
 - supabase/functions/_shared/billing/grille-2026-12-h.ts : PRIX_M15_H = 149 (M15 = 1 490 jetons) ;
   PRIX_PACKS_FILM_149_H = { commercialisation: 2129, dossier_complet: 1249, dossier_complet_lancement: 2399 },
   appliqué dans packsGrilleH après packsGrilleD(…, 'A').
 - Sommes des modules : P2 1 591 € (−21,5 %), P3 3 081 € (−22,1 %), Commercialisation 2 278 € (−6,5 %, prix de prod).
   P1 790 €, Dossier banque 359 €, Dossier projet 390 €, Faisabilité 119 €, express 29 € : inchangés.
 - Migration supabase/migrations_a_decider/20261211120000_grille_unique_2026_12_h.sql régénérée par
   catalogueEnSql(grilleH()) ; empreinte dee883f6 → a9921d1e. Retour arrière …_rollback.sql inchangé.
 - Tests : grille-2026-12-h 12/12 ; billing, mission, goldens (aucun changé), taille-deploiement 5/5, tsc --strict
   0 erreur.
À VALIDER PAR ALBÉ : P2 1 249 €, P3 2 399 €, Commercialisation 2 129 € (variantes 1 290 / 2 390 / 1 790 €).
Points ouverts avant activation de h : actes film_60s / film_sup / pack_lancement encore aux prix de 2026-12-b dans h
(1 490 / 990 / 3 290 € au lieu de 149 / 99 / 2 049 €) ; collision de nom « 2026-12-c » (grille M07 figée de la branche
contre grille film 149 de production) ; h à refonder sur la grille de production (TARIFS-ADMIN) au moment de la fusion
avec main ; contrôles préalables de la migration h à adapter (ils attendent 2026-12-b).
Interdits respectés : aucun push, déploiement, migration appliquée, Stripe, appel API ou base.
```
