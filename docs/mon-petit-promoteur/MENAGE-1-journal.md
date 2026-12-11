# MENAGE-1 — Ménage après l'audit AUDIT-PROD-2 (packs de jetons, devis de novembre, registre des migrations, revenu 5 ans)

Branche `menage-1`, partie de `mpp-integration-17` = **ab40fb50**. 09/12/2026.
Lecture seule de la production (`fwvrqngbafqdaekbdfnm`, SELECT uniquement). Rien poussé, déployé, migré ni écrit en
base ; aucun paquet installé ; **aucun test existant modifié** ; `supabase/functions/copilot-chat` **non touché**.
Aucune donnée personnelle dans ce journal (ni identifiant d'utilisateur, ni e-mail, ni identifiant de mission).

## 1. Constats

### 1.1 Packs de JETONS (achat de crédits) — étiquette `2026-12-a`
- Table : `public.credit_packs`, colonne `version_grille` (text, nullable), clé étrangère vers
  `billing_catalogue_versions(version_grille)`. Ajoutée par MC-0 (`supabase/migrations/20261201120000_mc0_catalogue_facturation.sql`).
- 4 packs actifs `tokens_200 / 1000 / 2500 / 5000` en `2026-12-a` ; 6 anciens packs inactifs, sans code ni version.
  Grille active : `2026-12-b`.
- Jetons et prix HT identiques dans les deux grilles : 200/20 €, 1 000/95 €, 2 500/225 €, 5 000/425 €.
- **Qui lit l'étiquette ? Personne pour un prix ou une facture.**
  - `purchase_credit_pack(p_user_id, p_pack_id)` (SECURITY DEFINER, service_role seul) : lit `credits` et `name`,
    filtre `id` et `is_active`. Pas `version_grille`, pas `price_eur`.
  - `admin_dashboard_metrics` : lit `credit_packs` sans `version_grille`.
  - Aucune vue, aucun cron, aucun déclencheur sur `credit_packs`. Politique RLS : lecture des packs actifs.
  - Dépôt : aucune fonction Edge ni aucun fichier du site ne lit `credit_packs` (seul un commentaire dans
    `src/lib/billing/grille.ts`). Les tarifs affichés viennent de `PACKS_JETONS_CATALOGUE` (code).
  - Seul lecteur de l'étiquette : le **retour arrière de MC3** (`20261207120000_mc3_grille_2026_12_b_rollback.sql`), qui
    ne supprime la version `2026-12-b` que si aucun pack de jetons ni aucun module de mission n'y renvoie. 8 modules
    de mission y renvoient déjà : la grille serait conservée de toute façon. Pour un retour arrière MC3 complet,
    appliquer d'abord le retour arrière de MENAGE-1.
- **Conclusion** : réétiqueter n'a **aucun effet** sur le prix ni sur la facturation → migration À DÉCIDER préparée (§ 2.1).
- Les packs de MISSION (`billing_catalogue` genre `pack_mission`, `agent_mission_modules.pack_code`) ne sont pas touchés.

### 1.2 Les 5 devis ouverts de novembre
- Table `public.agent_missions`, statut exact `'devis'`. 5 lignes créées les 03/11 (3), 05/11 (1) et 23/11 (1),
  **2 utilisateurs**. Types : `prospection_fonciere` ×3, `faisabilite` ×1, `conception` ×1, origine `chat`.
- Pour les 5 : `reservation_id` null ; `jetons_reserves = jetons_consommes = jetons_perte_absorbee = 0` ; `regle_le`,
  `demarre_le`, `termine_le` null ; pas de version de grille dans le devis ; **0 module**, **0 débit**
  (`agent_mission_debits`), **0 réservation copilote** et **0 transaction de crédit** qui les cite, 0 journal,
  0 événement, 0 pièce liée (actions externes, conceptions, briefings, mémoire).
- Il **n'existe pas** de statut « expiré » : la contrainte `agent_missions_statut_check` admet `devis, en_attente,
  en_cours, attente_utilisateur, terminee, budget_atteint, echec, annulee`. L'équivalent existant est **`annulee`** :
  c'est déjà le statut final d'un devis clos sans être lancé (`mission_carte_cloturer` : devis → annulee ; veille
  proactive désactivée : devis → annulee).
- Déclencheurs de `agent_missions` : `a_proteger` (autorise devis → annulee, interdit ensuite tout changement de
  statut), `b_plafond` et `c_carte_devis` (sans effet vers `annulee`), `d_evenements` (ajoute une ligne d'historique
  `job_evenements` devis → annulee). Aucun ne touche aux jetons.
- L'interface n'affiche `erreur` que pour une mission en `echec` : le message posé n'est pas montré.

### 1.3 Migrations du 08/12 (mise en production n° 14)
- Le plan n° 14 (étape 5) applique **7** fichiers, pas 8 : `20261207120000_mc3_grille_2026_12_b`, `20261207160000_securite1_copilot_parcel_dossiers`,
  `20261207150000` / `150100` / `150200` / `150300_audit1_*`, `20261207170000_integ14_revoquer_truncate`. Les autres
  fichiers du 07/12 sont des retours arrière et des vérifications. Les 7 sont bien en base (preuves dans
  `MIGRATIONS-APPLIQUEES.md`).
- `supabase_migrations.schema_migrations` : 89 lignes, la dernière `20261204070459 c2_options_chaine_rendus`.
  **Constat plus large** : les versions y sont l'horodatage du jour d'application (outil MCP), pas celui du nom de
  fichier. Sur les 83 fichiers `.sql` de `supabase/migrations/`, **82 ont un horodatage absent** de cette table. Un
  `db push` essaierait donc déjà de rejouer presque tout le dossier.

### 1.4 `evolution_revenu_5y`
- Colonne `insee_socioeco_communes.evolution_revenu_5y`, `numeric(6,2)`, **vide** (0 / 34 930), sans commentaire.
  Jumelle de `evolution_population_5y` (même table, même suffixe, même type), qui est une évolution **totale sur
  5 ans, en %** (MARCHE-EVOPOP-1, INSEE-POP-1 D3).
- Lectures (`git grep`, hors `copilot-chat` ; `copilot-chat` et `evals` n'ont aucune occurrence) :

| Endroit | Usage | Correct ? |
|---|---|---|
| `MarchePage.tsx` l. 219 | type `InseeData` | — |
| `MarchePage.tsx` `getEconomicMomentumV2` | seuils **annuels** (> 2 %/an : +2 ; > 0 : +1 ; < 0 : −1), note « revenus +x%/an » | **NON → corrigé** |
| `market-study-promoteur-v1/index.ts` | lit la colonne et la renvoie telle quelle | oui |
| `market-study-investisseur-v1/index.ts` | lit la colonne ; drapeaux `evolution_data`, `revenu_evolution_found` ; aucun score ni affichage | oui |
| `_shared/insee/evolutionPopulation.ts` | nom de colonne dans une liste | oui |

- Signalé, non modifié : `evolution_chomage_5y` n'existe **pas** dans la table (toujours null) ; hors mission.

## 2. Migrations À DÉCIDER (dans `supabase/migrations_a_decider/`, jamais `db push`)

### 2.1 `20261209090000_menage1_packs_jetons_2026_12_b.sql`
Contrôles (grille active = `2026-12-b` ; 4 packs identiques à la grille `2026-12-b`), puis UPDATE de la seule colonne
`version_grille` des 4 packs actifs encore en `2026-12-a`. Rejouable.
- Vérification : `….verification.sql`. AVANT (relevé le 09/12) : 4 lignes `2026-12-a`, `identique_grille_b = true` ;
  6 anciens packs sans version. APRÈS : 4 lignes `2026-12-b`, crédits et prix inchangés.
- Retour arrière : `….rollback.sql` (remet `2026-12-a`). À passer AVANT le retour arrière MC3 si on en fait un.

### 2.2 `20261209090100_menage1_devis_novembre_expires.sql`
Contrôles (exactement 5 devis de novembre ; aucun avec réservation, jeton, module, débit, règlement ou démarrage),
puis `statut = 'annulee'`, `erreur = 'Ce devis a expiré (plus de 24 h) sans être lancé : clos par le nettoyage
MENAGE-1 du 09/12/2026.'`, `termine_le = now()`. **Aucun mouvement de jetons** : pas d'appel à
`agent_mission_cloturer`, `agent_mission_regler` ni à une fonction de crédit. Effets : 5 lignes d'historique
`job_evenements` (devis → annulee) et une notification temps réel (la table est publiée dans `supabase_realtime`).
Rejouable.
- Vérification : `….verification.sql`. AVANT (relevé le 09/12) : `devis_novembre 5, marques 0, avec_resa 0, jetons 0,
  modules 0, debits 0, evenements_menage1 0`. APRÈS : `0, 5, 0, 0, 0, 0, 5`. Second contrôle (nombre de transactions,
  somme des soldes, nombre de réservations) : relever juste avant et juste après, les valeurs doivent être identiques.
- Retour arrière : `….rollback.sql`. Le déclencheur `agent_missions_a_proteger` refuse de rouvrir une mission close :
  il est suspendu (avec `agent_missions_d_evenements`) le temps de la transaction, puis réactivé ; les 5 lignes
  d'historique sont supprimées (permis au rôle postgres). Effet résiduel : `maj_le` garde la date du nettoyage.

Non rejoué sur une base jetable : pas de PostgreSQL dans la VM, et l'installation de paquets est interdite. Les
vérifications AVANT ont été exécutées en lecture sur la production. **Relire avant d'appliquer.**

### 2.3 Commandes pour l'éditeur SQL (dans l'ordre, une par une)
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git checkout menage-1
# 1. Packs de jetons : AVANT
Get-Content -Raw -Encoding UTF8 supabase\migrations_a_decider\20261209090000_menage1_packs_jetons_2026_12_b.verification.sql | Set-Clipboard
# -> coller dans l'éditeur SQL, exécuter, noter. Puis la migration :
Get-Content -Raw -Encoding UTF8 supabase\migrations_a_decider\20261209090000_menage1_packs_jetons_2026_12_b.sql | Set-Clipboard
# -> exécuter ; puis recopier la vérification (APRÈS)
Get-Content -Raw -Encoding UTF8 supabase\migrations_a_decider\20261209090000_menage1_packs_jetons_2026_12_b.verification.sql | Set-Clipboard
# 2. Devis de novembre : AVANT, migration, APRÈS
Get-Content -Raw -Encoding UTF8 supabase\migrations_a_decider\20261209090100_menage1_devis_novembre_expires.verification.sql | Set-Clipboard
Get-Content -Raw -Encoding UTF8 supabase\migrations_a_decider\20261209090100_menage1_devis_novembre_expires.sql | Set-Clipboard
Get-Content -Raw -Encoding UTF8 supabase\migrations_a_decider\20261209090100_menage1_devis_novembre_expires.verification.sql | Set-Clipboard
# Retours arrière si besoin :
Get-Content -Raw -Encoding UTF8 supabase\migrations_a_decider\20261209090100_menage1_devis_novembre_expires.rollback.sql | Set-Clipboard
Get-Content -Raw -Encoding UTF8 supabase\migrations_a_decider\20261209090000_menage1_packs_jetons_2026_12_b.rollback.sql | Set-Clipboard
```
Après application : inscrire les deux migrations dans `docs/mon-petit-promoteur/MIGRATIONS-APPLIQUEES.md` et ajouter
les 3 lignes de marquage en tête des deux fichiers.

## 3. Registre des migrations du 08/12 (choix et raisons)

**Option A — déplacer les 7 fichiers vers `supabase/migrations/`** (avec leur horodatage) :
- risque : un fichier dans `supabase/migrations/` sans ligne dans `schema_migrations` serait **rejoué** par un
  `db push` ou une branche Supabase ; pour l'éviter, il faudrait écrire dans `schema_migrations` (écriture en base) ;
- elle n'apporte rien tant que 82 fichiers sur 83 sont déjà désalignés ;
- elle **casse des tests existants** : `grille-2026-12-b.test.ts` (aucun `mc3` dans `supabase/migrations/` ;
  chemin du retour arrière), `catalogue-table.test.ts` (chemin de `mc3` ; aucun fichier de `supabase/migrations/` ne
  cite `'2026-12-b'`), et les fichiers `rollback` sont refusés dans ce dossier par `securiteP0`, `siteChaine2`,
  `modificationSolde`.

**Option B — registre `docs/mon-petit-promoteur/MIGRATIONS-APPLIQUEES.md` + marquage de chaque fichier** (retenue) :
- risque : un registre manuel peut être oublié. Atténuation : règle écrite dans le registre, marquage visible en tête
  de chaque fichier appliqué, empreinte SHA-256 d'origine notée pour prouver que le SQL n'a pas changé ;
- aucun fichier ne change de dossier, aucun test ne change, rien n'est écrit en base, et un `db push` éventuel ne
  verrait rien de nouveau.

Marquage ajouté (3 lignes de commentaire en tête, même fin de ligne que le fichier ; `securite1` est en CRLF) :

AVANT (1re ligne de chacun des 7 fichiers, par ex. `20261207150200_audit1_bucket_visites_limite.sql`)
```sql
-- (en-tête d'origine du fichier)
```
APRÈS
```sql
-- [APPLIQUÉE EN PRODUCTION] le 08/12/2026 (mise en production n° 14, étape 5.5, par l'éditeur SQL). NE PAS RÉAPPLIQUER.
-- Absente de supabase_migrations.schema_migrations ; laissée volontairement hors de supabase/migrations.
-- Registre : docs/mon-petit-promoteur/MIGRATIONS-APPLIQUEES.md (MENAGE-1). Jamais de db push.
-- (en-tête d'origine du fichier)
```
Étapes : 5.1 `mc3`, 5.2 `securite1`, 5.3 `audit1_balayage`, 5.4 `audit1_index_doublons`, 5.5 `audit1_bucket`,
5.6 `audit1_maires_rne`, 5.7 `integ14`. Le SQL exécutable n'a pas changé.

## 4. Changement de code : `evolution_revenu_5y` (AVANT / APRÈS)

Même correctif que MARCHE-EVOPOP-1 pour la population : conversion du total sur 5 ans en équivalent annuel composé,
`((1 + t/100)^(1/5) − 1) × 100`, avec la **fonction partagée** `evolutionAnnuelleDepuisTotal5ans`
(`utils/evolutionPopulation5ans.ts`, inchangé), puis les seuils annuels existants, tels quels.
Équivalences : > 2 %/an ⇔ **> +10,41 % sur 5 ans** ; > 0 ⇔ > 0 ; < 0 ⇔ < 0 (le signe ne change pas).

`src/spaces/promoteur/etudes/marche/MarchePage.tsx` (UTF-8 avec BOM, LF : conservés) — import :
AVANT
```ts
import { signalEvolutionPopulation } from "./utils/evolutionPopulation5ans";
```
APRÈS
```ts
import { signalEvolutionPopulation } from "./utils/evolutionPopulation5ans";
import { signalEvolutionRevenu } from "./utils/evolutionRevenu5ans";
```
`getEconomicMomentumV2` :
AVANT
```ts
  if (evoRev != null) {
    if (evoRev > 2)      { score += 2; notes.push(`revenus +${evoRev.toFixed(1)}%/an`); }
    else if (evoRev > 0)  { score += 1; }
    else if (evoRev < 0)  { score -= 1; notes.push(`revenus en baisse`); }
  }
```
APRÈS
```ts
  // MENAGE-1 : evoRev est, comme evoPop, une évolution TOTALE sur 5 ans (en %) ; seuils annuels inchangés,
  // appliqués à l'équivalent annuel composé (utils/evolutionRevenu5ans.ts).
  const signalRev = signalEvolutionRevenu(evoRev);
  if (signalRev) {
    score += signalRev.points;
    if (signalRev.note) notes.push(signalRev.note);
  }
```
Nouveau `src/spaces/promoteur/etudes/marche/utils/evolutionRevenu5ans.ts` (UTF-8 sans BOM, LF) :
`signalEvolutionRevenu(total5ans)` → `{ points: 2 | 1 | 0 | -1, note }` ou `null` ; note haute
« revenus +2.0%/an (+10.5% sur 5 ans) », note basse inchangée « revenus en baisse ».

| `evolution_revenu_5y` | AVANT | APRÈS |
|---|---|---|
| +12,0 | +2, « revenus +12.0%/an » | +2, « revenus +2.3%/an (+12.0% sur 5 ans) » |
| +6,0 | +2, « revenus +6.0%/an » | **+1**, pas de note (≈ +1,17 %/an) |
| +0,1 | +1 | +1 |
| 0 | 0 | 0 |
| −3,0 | −1, « revenus en baisse » | −1, « revenus en baisse » |
| null / NaN | rien | rien |

Effet visible aujourd'hui : **aucun** (colonne vide). Le correctif s'appliquera dès qu'une source la remplira — à
condition que cette source garde l'unité « total sur 5 ans, en % » (décision D-M3).

## 5. Tests
- Nouveau `src/spaces/promoteur/etudes/marche/utils/menage1-evorev.test.ts` — **4/4** (VM, Node 22.23.5) : valeurs
  non calculables, paliers (seuil exact +10,408 %), défaut corrigé (+6 % et +2,5 % sur 5 ans → +1), câblage dans
  `MarchePage.tsx` (import, `signalEvolutionRevenu(evoRev)`, plus de comparaison directe `evoRev < / >`, `hasData`
  inchangé). Le test 4 échoue sur l'ancien code (garde-fou).
- Existants, non modifiés : `marche-evopop.test.ts` **6/6** ; `grille-2026-12-b.test.ts` + `catalogue-table.test.ts`
  + `integration14-packs.test.ts` : **20 réussis, 0 échec, 4 ignorés** (tests conditionnels, comme avant), après le
  marquage des fichiers `mc3`.
- Tests qui lisent `supabase/migrations/` ou le parcours devis, non modifiés : `securiteP0`, `siteChaine2`,
  `modificationSolde`, `agentLogique` + les deux tests du dossier marché : **51/51**.
- `npm test` complet (257 fichiers) : non abouti dans la VM (chaque commande y est coupée à 3 min) → à lancer sous
  Windows (`npm test`).
- tsc ciblé (module + test, `--strict`) : **0 erreur**. ESLint : non abouti dans la VM (> 2 min) → à lancer sous Windows.

## 6. Commandes PowerShell (Albé)
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -3 menage-1
git diff --stat mpp-integration-17 menage-1
git -c core.autocrlf=false worktree add ..\mimmoza-front-v2-menage1 menage-1
New-Item -ItemType Junction -Path ..\mimmoza-front-v2-menage1\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
cd ..\mimmoza-front-v2-menage1
node --import ./scripts/crochets-tests.mjs --test src/spaces/promoteur/etudes/marche/utils/menage1-evorev.test.ts src/spaces/promoteur/etudes/marche/utils/marche-evopop.test.ts
node --experimental-transform-types --no-warnings --test supabase/functions/_shared/billing/grille-2026-12-b.test.ts supabase/functions/_shared/billing/catalogue-table.test.ts
npx eslint src/spaces/promoteur/etudes/marche/MarchePage.tsx src/spaces/promoteur/etudes/marche/utils/evolutionRevenu5ans.ts src/spaces/promoteur/etudes/marche/utils/menage1-evorev.test.ts
cd ..\mimmoza-front-v2
cmd /c rmdir ..\mimmoza-front-v2-menage1\node_modules
git worktree remove ..\mimmoza-front-v2-menage1
```
Attendu : 10/10 ; 20 réussis, 4 ignorés ; ESLint sans erreur nouvelle. Déploiement : site seul (Vercel), aucune
fonction Edge touchée. Les deux migrations : § 2.3.

## 7. Décisions
Prises seul (réversibles) :
- **D-M1** : statut `annulee` pour les devis expirés (aucun statut « expiré » n'existe ; ne pas en créer un).
- **D-M2** : registre + marquage plutôt que déplacement (§ 3).
- **D-M3** : `evolution_revenu_5y` lue comme un total sur 5 ans (convention du suffixe `_5y`, comme la population).
À prendre par Albé :
1. Appliquer ou non `20261209090000_menage1_packs_jetons_2026_12_b.sql` (cosmétique, sans effet sur prix ni facture).
2. Appliquer ou non `20261209090100_menage1_devis_novembre_expires.sql` (5 devis → `annulee`, aucun jeton).
3. Valider le registre `MIGRATIONS-APPLIQUEES.md` comme règle (et y inscrire les prochaines migrations).
4. Plus tard, décider s'il faut réaligner `schema_migrations` avec le dépôt (82 écarts) — tant que ce n'est pas
   fait, `db push` est dangereux sur la production.
5. Choisir une source pour `evolution_revenu_5y` en gardant l'unité « total sur 5 ans, en % » (sinon revenir sur D-M3).

## 8. Récapitulatif pour Codex (autonome)
```
MENAGE-1 — dépôt mimmoza-front-v2, branche menage-1 (depuis mpp-integration-17 = ab40fb50). Aucun déploiement, aucune
écriture en base ; copilot-chat non touché ; aucun test existant modifié.
1) Packs de jetons : public.credit_packs.version_grille (4 packs actifs tokens_200/1000/2500/5000) = '2026-12-a', grille
   active '2026-12-b', jetons et prix identiques dans les deux grilles. Personne ne lit cette colonne pour un prix :
   purchase_credit_pack lit credits+name ; aucun site/fonction Edge ne lit credit_packs ; seul le rollback MC3 la
   consulte (suppression de 2026-12-b seulement si rien n'y renvoie). Migration à décider :
   supabase/migrations_a_decider/20261209090000_menage1_packs_jetons_2026_12_b(.sql/.verification.sql/.rollback.sql).
2) Devis : 5 lignes public.agent_missions statut 'devis' créées en novembre (2 utilisateurs), sans réservation, jeton,
   module, débit. Pas de statut « expiré » : 'annulee' (comme mission_carte_cloturer). Migration à décider :
   20261209090100_menage1_devis_novembre_expires(.sql/.verification.sql/.rollback.sql) — UPDATE statut/erreur/termine_le,
   aucun appel de fonction de crédit ; rollback suspend agent_missions_a_proteger et _d_evenements le temps de la
   transaction et supprime les 5 lignes job_evenements ajoutées.
3) MEP 14 (08/12) : 7 migrations (mc3, securite1, audit1 x4, integ14) appliquées par l'éditeur SQL, absentes de
   supabase_migrations.schema_migrations. Laissées dans migrations_a_decider (des tests existants imposent ce chemin),
   marquées par 3 lignes « [APPLIQUÉE EN PRODUCTION] … NE PAS RÉAPPLIQUER » et inscrites dans
   docs/mon-petit-promoteur/MIGRATIONS-APPLIQUEES.md (empreintes d'origine). Constat : 82 des 83 fichiers de
   supabase/migrations ont un horodatage absent de schema_migrations → ne jamais lancer db push.
4) evolution_revenu_5y (total sur 5 ans, colonne vide) était lue en %/an dans MarchePage.tsx getEconomicMomentumV2.
   Nouveau src/spaces/promoteur/etudes/marche/utils/evolutionRevenu5ans.ts : signalEvolutionRevenu(t) réutilise
   evolutionAnnuelleDepuisTotal5ans (evolutionPopulation5ans.ts) ; seuils annuels inchangés (> 2 %/an ⇔ > +10,41 %
   sur 5 ans : +2 ; > 0 : +1 ; < 0 : -1 « revenus en baisse »). MarchePage : import + bloc evoRev remplacé.
Tests : utils/menage1-evorev.test.ts 4/4 ; marche-evopop 6/6 ; billing grille/catalogue 20 ok, 4 ignorés ; tsc ciblé 0.
Journal : docs/mon-petit-promoteur/MENAGE-1-journal.md.
```
