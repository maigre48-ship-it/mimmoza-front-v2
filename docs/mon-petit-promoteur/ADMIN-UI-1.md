# ADMIN-UI-1 — écran Utilisateurs sans « Bloquer / Débloquer », admin_users jamais écrite par le site (17/12/2026)

Branche `admin-ui-1` (depuis `secu-admin-1` = `d371e2f4`, elle-même depuis `main` = `69fb9fd2`, MEP 51).
Lot **site uniquement** : `supabase/functions/` non touché, aucune migration appliquée, aucun déploiement.

## 0. Contexte
- La migration **SECU-ADMIN-1** est **appliquée en production** (17/12/2026 vers 15 h 30, avec FACTURES-ADMIN-1 et
  RLS-PERF-2) : `admin_users` n'a plus qu'une politique (lecture de sa ligne OU administrateur actif) ; anon et
  authenticated n'ont plus INSERT / UPDATE / DELETE.
- Décision d'Albé (17/12/2026) : **un administrateur ne peut ni ajouter, ni modifier, ni supprimer un autre
  administrateur depuis le site.** Seul le serveur (`service_role` : éditeur SQL, fonctions serveur) le fait.
- Conséquence : le bouton « Bloquer / Débloquer » de l'écran Utilisateurs (update direct de `admin_users` avec le JWT
  de l'administrateur connecté) aurait affiché « permission denied for table admin_users ». Il est retiré.

## 1. `src/spaces/admin/pages/Utilisateurs.tsx`
Retirés : `toggleUserBlock()`, la modale `ConfirmBlockModal`, l'état `blockTarget`, `handleBlockConfirm`, les boutons
« Bloquer » / « Débloquer » et les icônes `Ban`, `CheckCircle`. **Gardés sans changement** : le statut actif / inactif
(colonne Statut, badge « actif » / « inactif » et ligne grisée si administrateur inactif, en lecture seule), les
soldes de jetons MC-0b (3 RPC journalisées), l'historique, les filtres, la RPC `admin_users_list`.

AVANT (fonction d'écriture) :
```tsx
async function toggleUserBlock(userId: string, currentlyActive: boolean): Promise<void> {
  const { error } = await supabase
    .from("admin_users")
    .update({ is_active: !currentlyActive })
    .eq("user_id", userId);
  if (error) throw new Error(error.message);
}
```
APRÈS : supprimée (ainsi que `ConfirmBlockModal`, ~80 lignes, et `handleBlockConfirm`).

AVANT (cellule Actions, ligne d'administrateur) :
```tsx
{user.isAdmin && (
  user.adminIsActive ? (
    <button type="button" onClick={() => setBlockTarget(user)} className="… border-rose-200 bg-rose-50 …">
      <Ban className="h-3.5 w-3.5" />
      Bloquer
    </button>
  ) : (
    <button type="button" onClick={() => setBlockTarget(user)} className="… border-emerald-200 bg-emerald-50 …">
      <CheckCircle className="h-3.5 w-3.5" />
      Débloquer
    </button>
  )
)}
```
APRÈS :
```tsx
{user.isAdmin && (
  <span
    className="text-xs text-slate-400"
    title="Ajout, modification ou retrait d'un administrateur : uniquement côté serveur"
  >
    La gestion des administrateurs se fait côté serveur
  </span>
)}
```

AVANT (fin de page) :
```tsx
{blockTarget && (
  <ConfirmBlockModal
    user={blockTarget}
    isBlocking={blockTarget.adminIsActive}
    onClose={() => setBlockTarget(null)}
    onConfirm={() => handleBlockConfirm(blockTarget)}
  />
)}
```
APRÈS : supprimé.

AVANT (imports) : `import { Ban, CheckCircle, Coins, History, Loader2, RefreshCw, Search, X } from "lucide-react";`
APRÈS : `import { Coins, History, Loader2, RefreshCw, Search, X } from "lucide-react";`
Changelog en tête du fichier : entrée « ADMIN-UI-1 (17/12/2026) ». Fin de ligne CRLF conservée.

## 2. `src/spaces/admin/services/adminStorage.ts` (code mort d'une ancienne maquette)
Vérification par `grep` dans `src/` : seuls `Entreprises.tsx` (`getAdminCompanies`, `initAdminStorage`,
`updateAdminCompanyStatus`) et `Parametres.tsx` (`getAdminSettings`, `initAdminStorage`, `saveAdminSettings`,
type `AdminSettings`) importent ce fichier ; aucun autre import.

AVANT : 7 fonctions exportées écrivaient dans `admin_users` (colonnes `id, full_name, role, status, plan,
tokens_remaining…` qui n'existent même pas dans la table) :
`resetAdminStorage` (delete), `saveAdminUsers` (upsert), `updateAdminUserStatus` (update), `addAdminUserTokens`
(update), `consumeAdminUserTokens` (appelait `addAdminUserTokens`), `updateAdminUserPlan` (update),
`convertQuoteToClient` (insert) ; plus leurs aides devenues inutiles `getPlanMeta`, `nextRenewalDate`,
`roleFromPlan`, `companyPlanFromSegment`.
APRÈS : ces 11 fonctions sont supprimées (−354 lignes) ; en-tête « ADMIN-UI-1 » ajouté. Restent : réglages, sociétés,
devis, abonnements, registre de jetons, `getAdminUsers` (lecture seule), `getAdminMetrics`. Fin de ligne CRLF conservée.

## 3. Migrations marquées appliquées + registre
- En tête de `supabase/migrations_a_decider/20261217150000_secu_admin_1_admin_users.sql`,
  `20261217150100_factures_admin_1_regle_stricte.sql`, `20261217150200_rls_perf_2_doublons.sql` : les 3 lignes de
  marquage du registre (`-- [APPLIQUÉE EN PRODUCTION] le 17/12/2026 vers 15 h 30 (…). NE PAS RÉAPPLIQUER.`,
  « Absente de schema_migrations… », « Registre : … »), fin de ligne LF ; la ligne « — À DÉCIDER PAR ALBÉ. NON
  APPLIQUÉE. » devient « — texte de la migration telle que relue et appliquée par Albé. » (comme RLS-PERF-1).
  Le SQL (hors commentaires) est **inchangé**.

  AVANT (ligne 1–2) :
  ```sql
  -- =============================================================================
  -- SECU-ADMIN-1 (17/12/2026) — À DÉCIDER PAR ALBÉ. NON APPLIQUÉE.
  ```
  APRÈS (lignes 1–5) :
  ```sql
  -- [APPLIQUÉE EN PRODUCTION] le 17/12/2026 vers 15 h 30 (SECU-ADMIN-1, lot SECU-ADMIN-1, par l'éditeur SQL ; vérifiée à 15 h 33 : admin_users : 1 politique, authenticated sans UPDATE). NE PAS RÉAPPLIQUER.
  -- Absente de supabase_migrations.schema_migrations ; laissée volontairement hors de supabase/migrations.
  -- Registre : docs/mon-petit-promoteur/MIGRATIONS-APPLIQUEES.md (SECU-ADMIN-1, 17/12/2026). Jamais de db push. Retour arrière : _rollback.sql.
  -- =============================================================================
  -- SECU-ADMIN-1 (17/12/2026) — texte de la migration telle que relue et appliquée par Albé.
  ```
  (même forme pour FACTURES-ADMIN-1 et RLS-PERF-2, avec leur propre preuve.)
- `docs/mon-petit-promoteur/MIGRATIONS-APPLIQUEES.md` : nouvelle section « SECU-ADMIN-1, FACTURES-ADMIN-1,
  RLS-PERF-2 — 17/12/2026 vers 15 h 30 » (empreintes SHA-256 avant marquage `d56fda697746`, `2252b1133d45`,
  `3c0d3505e42e`) avec la preuve relevée par l'orchestrateur à 15 h 33 : `admin_users` 1 politique,
  authenticated sans UPDATE, 0 politique « admin full », 8 politiques factures / devis, 0 doublon, **303 politiques**
  dans `public`, conseiller `multiple_permissive_policies` **24**, `auth_rls_initplan` **0**. La ligne « à décider,
  non appliquées » de la liste « pour mémoire » renvoie désormais à cette section.

## 4. Tests
- **Nouveau** `src/spaces/admin/lib/adminUsersLectureSeule.test.ts` (4 tests, lecture de fichiers seulement) :
  1. le détecteur repère `.from("admin_users")` (guillemets simples, doubles ou obliques, retours à la ligne)
     suivi, dans la même instruction, de `.insert(` / `.update(` / `.delete(` / `.upsert(` ; ignore les lectures et la
     RPC `admin_users_list` ;
  2. **aucun fichier `.ts/.tsx/.js/.jsx/.mjs` de `src/` (hors tests) n'écrit dans `admin_users`** — contre-épreuve
     faite : sur l'ancien `adminStorage.ts`, le test échoue et liste « delete, upsert, update, update, update, insert » ;
  3. écran Utilisateurs : plus de `toggleUserBlock` / `ConfirmBlockModal` / `blockTarget` / bouton « Bloquer »,
     mention « côté serveur » présente, RPC `admin_users_list` et `admin_attribuer_jetons` toujours là ;
  4. `adminStorage.ts` : les 7 fonctions mortes absentes, les 5 fonctions utilisées par Entreprises / Paramètres présentes.
- **Modifié — À VALIDER PAR ALBÉ** : `src/spaces/admin/lib/secuAdmin1Migrations.test.ts`. Il exigeait
  « À DÉCIDER PAR ALBÉ. NON APPLIQUÉE. » et l'absence de `[APPLIQUÉE EN PRODUCTION]` dans les trois migrations, ce qui
  est faux depuis 15 h 30. Les 2 assertions sont remplacées par celles du test RLS-PERF-1 du même fichier : ligne 1 =
  marquage « … NE PAS RÉAPPLIQUER. », ligne 3 = « Registre : … », pas de « NON APPLIQUÉE » dans les 8 premières lignes,
  fichier cité au registre. Toutes les autres assertions (un seul bloc DO, gardes, contrôle final, contenu SQL) sont
  inchangées.
- `npm test` (node --test) : **2648 tests / 2632 réussis / 0 échec** / 16 ignorés (base 2644 / 2628 / 0 ; +4 nouveaux).
- `npx tsc -b` : 0 erreur. `npx vite build` : OK.
- Aucun golden régénéré.

## 5. Pour bloquer / débloquer un administrateur désormais
Dans l'éditeur SQL de Supabase (rôle `service_role`) :
```sql
update public.admin_users set is_active = false where email = 'adresse@exemple.fr';
```
Si un jour il faut le faire depuis le site : fonction serveur dédiée (`service_role`, réservée à un
« super-administrateur » désigné, journalisée), **pas** dans `copilot-chat`.

## 6. Commits
1. ADMIN-UI-1 : écran Utilisateurs, `adminStorage.ts`, nouveau test.
2. ADMIN-UI-1 : marquage des 3 migrations + registre — **À VALIDER PAR ALBÉ** (test `secuAdmin1Migrations` ajusté).
3. ADMIN-UI-1 : ce journal.
