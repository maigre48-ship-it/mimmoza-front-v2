# SECU-ADMIN-1 — admin_users en lecture seule pour le site, factures / devis à règle unique, doublons RLS (17/12/2026)

Branche `secu-admin-1` (depuis `main` = `69fb9fd2`, MEP 51). **Préparation uniquement : aucune migration appliquée.**
Base de production (`fwvrqngbafqdaekbdfnm`) lue en **lecture seule** (SELECT et conseillers) le 17/12/2026 vers 15 h 15.
`supabase/functions/copilot-chat` : non touché.

## 0. Décisions d'Albé (17/12/2026, 15 h 07)
1. Un administrateur **ne doit pas** pouvoir ajouter, modifier ni supprimer un autre administrateur depuis le site ;
   seul le serveur (`service_role` : fonctions serveur, éditeur SQL) le fait.
2. Factures et devis : garder la règle administrateur **la plus stricte** (`is_active = true`, comme `is_current_user_admin()`).
3. Nettoyer les doublons exacts de politiques.

## 1. Lot 1 — RLS-PERF-1 marquée appliquée, retour arrière réécrit
- `20261217140000_rls_perf_1_initplan.sql` : marquage `[APPLIQUÉE EN PRODUCTION]` (3 lignes, format du registre),
  ajoutée au registre `MIGRATIONS-APPLIQUEES.md` (« Mise en production n° 51 »), avec l'incident.
- **Incident** : dans l'éditeur SQL, la migration a renvoyé `relation "rls_perf_1_attendu" does not exist` : la table
  temporaire « on commit drop » créée par une instruction n'était plus visible dans l'instruction suivante. L'état final
  relu est bien « réécrite | 125 » (325 politiques). Le **retour arrière** avait la même forme : il aurait échoué pareil.
- `…_rollback.sql` **réécrit en UN seul bloc `do $do$ … $do$;`** : les 125 politiques en VALUES dans le bloc (agrégées en
  jsonb), mêmes gardes (chaque politique dans l'état « après migration », sinon rien), même `ALTER POLICY`, même contrôle
  final (texte d'origine + nombre de politiques par table inchangé). Banc : retour appliqué (LF et CRLF), rejoué → refusé.
- `.verification.sql` : **une seule requête** ; le total `politiques_public` est devenu une colonne.
- **Règle pour toutes les migrations de ce lot** : aucune table temporaire ; chaque migration et chaque retour arrière =
  UN bloc DO (`set_config('lock_timeout','5s', true)` au début, gardes, changements, contrôle final dans le même bloc,
  donc atomique) ; chaque vérification = UNE requête SELECT. Un test (`secuAdmin1Migrations.test.ts`) l'impose.

## 2. État en base relu (17/12/2026, ~15 h 15, lecture seule)
- `admin_users` : colonnes `user_id`, `email`, `is_active boolean NOT NULL DEFAULT true`, `created_at`, `updated_at` ;
  **1 ligne (1 administrateur, actif)** ; RLS activée (non forcée) ; droits de table : anon et authenticated ont
  `SELECT, INSERT, UPDATE, DELETE, REFERENCES, TRIGGER` (pas TRUNCATE), service_role tout.
- **13 politiques** sur `admin_users` (toutes PERMISSIVES) :

| Politique | Commande | Rôles | Condition |
|---|---|---|---|
| `admin_users_insert_admin_only` / `_update_admin_only` / `_delete_admin_only` | INSERT / UPDATE / DELETE | authenticated | `is_current_user_admin()` → **un administrateur actif écrit n'importe quelle ligne** |
| `admin_users_insert_service_only` / `_update_service_only` / `_delete_service_only` | idem | authenticated | `false` |
| `admin_users_no_insert` / `_no_update` / `_no_delete` | idem | authenticated | `false` |
| `admin_users_select_own_row` | SELECT | authenticated | `( SELECT auth.uid() AS uid) = user_id` |
| `user can read own admin row`, `users can read own admin row` | SELECT | public | idem (doublons) |
| `admin_users_select_self_or_admin` | SELECT | authenticated | `is_current_user_admin()` |

  Les 6 politiques `false` sont **permissives** : entre permissives, Postgres fait un OU → elles n'interdisent rien.
- `is_current_user_admin()` : `SECURITY DEFINER`, propriétaire `postgres`, `search_path=public`, corps
  `exists (select 1 from public.admin_users a where a.user_id = auth.uid() and a.is_active = true)`.
- Factures / devis (`invoices`, `invoice_lines`, `quotes`, `quote_lines`, 1 ligne chacune) : 3 politiques chacune :
  `admin full …` (ALL, `is_active IS NOT FALSE`), `…_admin_all` (ALL, `is_current_user_admin()`), `client reads own …`.
  **Comme `is_active` est NOT NULL, les deux règles administrateur sont aujourd'hui strictement équivalentes** (un
  administrateur inactif n'avait accès ni par l'une ni par l'autre) ; la stricte reste juste si NOT NULL disparaissait.
- Conseiller `multiple_permissive_policies` : **72** alertes WARN au total (rôles anon, authenticated, authenticator,
  cli_login_postgres, dashboard_user, supabase_privileged_role), dont 64 sur les 11 tables traitées ici.
- Empreintes md5 des politiques des 11 tables : **identiques** entre la production et le banc (vérifié table par table).

## 3. Qui écrit dans `admin_users` (recherche dans `src/` et `supabase/functions/`)

| Endroit | Clé | Ce qu'il fait | Après SECU-ADMIN-1 |
|---|---|---|---|
| `src/spaces/admin/pages/Utilisateurs.tsx` → `toggleUserBlock()` (bouton « Bloquer / Débloquer », affiché seulement pour une ligne d'administrateur) | **JWT utilisateur** | `update admin_users set is_active = … where user_id = …` | **CASSERA (voulu)** : l'administrateur verra « permission denied for table admin_users » dans la fenêtre de confirmation. Aujourd'hui ce bouton permet à un administrateur de bloquer / débloquer un autre administrateur : exactement ce qu'Albé interdit. |
| `src/spaces/admin/services/adminStorage.ts` : `resetAdminStorage`, `saveAdminUsers`, `updateAdminUserStatus`, `addAdminUserTokens`, `updateAdminUserPlan`, `convertQuoteToClient` | JWT utilisateur | insert / upsert / update / delete sur `admin_users` avec des colonnes `id, full_name, role, status, plan, tokens_remaining…` **qui n'existent pas** dans la table | **Déjà hors service** (code mort d'une ancienne maquette) : aucune page ne les importe (`Entreprises.tsx` et `Parametres.tsx` n'importent que les fonctions sociétés / réglages). Rien ne change. |
| `supabase/functions/delete-account-v1` | service_role (`adminClient`) | supprime la ligne du compte supprimé | inchangé (service_role garde tous ses droits) |
| Lectures seules : `src/lib/admin.ts`, `ComptePage.tsx` (sa propre ligne), `featureBilling.ts`, `emails-cycle-vie`, `send-mails`, `studio-ai` | JWT ou service_role | lisent la ligne de l'utilisateur courant | inchangé (lecture de sa propre ligne conservée) |
| Fonctions SQL (`admin_users_list`, `admin_dashboard_*`, `_garde_admin_uniquement`, `spend_credits`, `unlock_project`…) | SECURITY DEFINER | **lisent** seulement `admin_users` | inchangé |

Aucune fonction SQL et aucune fonction serveur n'écrit dans `admin_users` avec le JWT d'un utilisateur, à part le bouton ci-dessus.

**Proposition pour le bouton (non faite, décision d'Albé)** : (a) le **retirer** de l'écran (ou le remplacer par la mention
« géré par le serveur ») — cohérent avec la décision ; (b) si un jour il faut bloquer un administrateur depuis le site,
passer par une fonction serveur dédiée (`service_role`, réservée à un « super-administrateur » désigné, journalisée),
**pas** dans `copilot-chat`. En attendant : `update public.admin_users set is_active = false where email = '…';` dans
l'éditeur SQL.

## 4. Les trois migrations (dans `supabase/migrations_a_decider/`, chacune = UN bloc DO)

| # | Fichier | Ce qui change | Gardes | Contrôle final (sinon TOUT est annulé) |
|---|---|---|---|---|
| 1 | `20261217150000_secu_admin_1_admin_users.sql` | supprime les 9 politiques d'écriture (3 `…_admin_only`, 6 `false`) ; `revoke insert, update, delete on admin_users from anon, authenticated` ; fusionne les 4 politiques de lecture en **une** : `admin_users_select_self_or_admin` = `(( SELECT auth.uid() AS uid) = user_id) OR is_current_user_admin()` (13 → 1) | texte exact des 13 politiques relu le 17/12 ; droits INSERT/UPDATE/DELETE d'anon et authenticated présents | 1 seule politique au texte attendu ; aucun droit d'écriture pour anon / authenticated, SELECT conservé, service_role intact ; `public` − 12 politiques ; alertes (anon + authenticated) 5 → 0 ; **sonde** : l'administrateur actif réel lit toute la table mais ne peut ni ajouter, ni modifier, ni supprimer (42501) ; un utilisateur quelconque lit 0 ligne et ne peut pas modifier ; anonyme lit 0 ligne et ne peut pas ajouter |
| 2 | `20261217150100_factures_admin_1_regle_stricte.sql` | supprime les 4 `admin full …` ; restent `…_admin_all` (`is_current_user_admin()`) et `client reads own …` | texte exact des 12 politiques ; `is_active` toujours NOT NULL ; `is_current_user_admin()` toujours `a.is_active = true` | 8 politiques au texte attendu ; `public` − 4 ; alertes 16 → 4 ; **sonde** : l'administrateur actif lit toutes les lignes des 4 tables, un utilisateur quelconque et l'anonyme 0, un client destinataire lit ses factures |
| 3 | `20261217150200_rls_perf_2_doublons.sql` | supprime 6 doublons exacts : `User can read own credit account` (garde `credit_accounts_select_own`), `User can read own credit transactions` (garde `credit_transactions_select_own`), `users_own_studies` (garde `promoteur_studies_owner`), `read_authenticated` (garde `sne_select_authenticated`), `read logements sociaux sru` (garde `sru_select_authenticated`), `sources_donnees_lecture_admin` (incluse dans `sources_donnees_ecriture_admin`, ALL) | texte exact des 16 politiques des 6 tables | 10 politiques ; `public` − 6 ; alertes 15 → 4 ; **sonde** : propriétaire lit ses lignes, administrateur lit tout (crédits, sources), tout le monde lit les logements sociaux, inconnu / anonyme 0 |

Noms gardés : la forme `table_commande_qui` (cohérente avec les autres politiques de la table) plutôt que les phrases
anglaises ajoutées à la main. Non touchées : `projects`, `projet_versions`, `revue_commentaires`, `usage_couts` (droits
différents, voulus). `admin_users` est entièrement traitée par le lot 1 (les 3 « sa ligne » y sont fusionnées).

**Pourquoi supprimer les `…_no_*` plutôt que les rendre RESTRICTIVES** : sans aucune politique d'écriture, la RLS refuse
déjà toute écriture ; en plus, le `REVOKE` retire le droit de table lui-même — c'est la barrière la plus simple et la plus
sûre : une politique permissive ajoutée par erreur plus tard ne rouvrirait rien, et le site reçoit un refus explicite
(42501) au lieu d'un « 0 ligne modifiée » silencieux (le bouton « Bloquer » aurait sinon affiché un faux succès).
Trois politiques RESTRICTIVES `false` n'auraient rien ajouté au REVOKE et auraient gardé du bruit.

La sonde intégrée simule PostgREST (`set_config('role', 'authenticated' | 'anon', true)` + `request.jwt.claim.sub`), comme
l'éditeur SQL le permet (`postgres` est membre d'authenticated et d'anon : vérifié) ; les essais d'écriture se font dans
des sous-blocs qui échouent par droit refusé avant de toucher une ligne. Si le rôle courant ne peut pas prendre
authenticated / anon, la sonde est sautée (notice) et seuls les contrôles de structure restent.

## 5. Droits AVANT / APRÈS (banc, 5 profils × 11 tables × lire / modifier / effacer / ajouter = 220 relevés)

Profils : A, B = utilisateurs ; C = administrateur **actif** ; D = administrateur **inactif** ; anonyme. Données : 2 lignes
`admin_users` (C actif, D inactif), 4 factures / devis (A, B, sans destinataire ou brouillon, D comme client)…

**`admin_users`** (seules cases qui changent sur les 220) :

| Profil | lire | modifier | effacer | ajouter |
|---|---|---|---|---|
| A, B (utilisateurs) | 0 → 0 | 0 ligne → **refus 42501** | 0 ligne → **refus 42501** | 0 → 0 |
| **C (admin actif)** | 2 (tout) → 2 (tout) | **2 lignes → refus 42501** | **2 lignes → refus 42501** | **2 lignes acceptées → 0** |
| D (admin inactif) | 1 (sa ligne) → 1 | 0 → refus 42501 | 0 → refus 42501 | 0 → 0 |
| anonyme | 0 → 0 | 0 → refus 42501 | 0 → refus 42501 | 0 → 0 |

Pour A, B, D et l'anonyme, « 0 ligne » et « refus » veulent dire la même chose (aucune écriture) ; seul C perd un droit.

**Factures / devis** (`invoices`, `invoice_lines`, `quotes`, `quote_lines`) : **aucune case ne change**. C lit / modifie /
efface / ajoute les 4 lignes ; A, B, D lisent seulement leur facture / devis de client (1) et n'écrivent rien ; un
administrateur inactif (D) **n'avait déjà aucun accès administrateur** ; anonyme 0.

**Doublons** (`credit_accounts`, `credit_transactions`, `promoteur_studies`, `logements_sociaux_sne/sru`,
`sources_donnees_reference`) : **aucune case ne change** (propriétaires : leurs lignes ; C : tous les crédits et sources ;
logements : tout le monde lit ; anonyme : rien d'autre).

## 6. Banc (`supabase/migrations_a_decider/essai/essai-secu-admin-1.sh`, PostgreSQL 16 jetable)
Socle RLS-PERF-1 (68 tables, politiques d'origine) + `secu-admin-1-socle.sql` (logements, sources, `is_active NOT NULL`)
+ `secu-admin-1-donnees.sql` + sonde `rls-perf-1-sonde.sql`. Tout est passé :
- RLS-PERF-1 : appliquée → **nouveau retour arrière (1 bloc DO)** → « origine | 125 » → rejoué refusé → CRLF OK → réappliquée.
- Gardes : les 3 retours arrière refusés avant migration ; politique modifiée → SECU-ADMIN-1 refusée, rien fait ;
  droits de table différents → refusée ; `is_current_user_admin()` changée → FACTURES refusée ; **sonde** : avec une
  fonction admin cassée, SECU-ADMIN-1 est annulée en entier (politiques et droits intacts).
- SECU-ADMIN-1 : vérification « APRÈS | 1 | 0 | false », alertes 5 → 0, rejouée refusée, seules les cases
  `admin_users` modifier / effacer / ajouter changent, lecture identique pour les 5 profils.
- FACTURES-ADMIN-1 : « APRÈS | 8 | 4 », alertes 16 → 4, **220 relevés identiques**.
- RLS-PERF-2 : « APRÈS | 10 | 4 », alertes 15 → 4, **220 relevés identiques** ; banc 159 → 137 politiques (− 22).
- Retours dans l'ordre inverse : relevés **identiques à AVANT** (220), 159 politiques, droits `admin_users` revenus
  (`DELETE, INSERT, REFERENCES, SELECT, TRIGGER, UPDATE`), puis le retour RLS-PERF-1 repasse aussi.
- Fichiers en CRLF (Windows) : les 3 migrations, vérifications et retours passent, mêmes droits.

## 7. Ordre d'application pour Albé (éditeur SQL de Supabase, UN fichier à la fois, jamais `supabase db push`)

Les fichiers sont dans `C:\Users\maigr\Dev\mimmoza-front-v2\supabase\migrations_a_decider\` une fois la branche intégrée.
Pour chaque étape : lancer la commande PowerShell, coller dans l'éditeur SQL, Run.

```powershell
# 1. SECU-ADMIN-1 — vérification AVANT. Attendu : AVANT (non appliquée) | 13 | 5 | true | 325 | (vide) | <12 noms>
Get-Content -Raw -Encoding UTF8 'C:\Users\maigr\Dev\mimmoza-front-v2\supabase\migrations_a_decider\20261217150000_secu_admin_1_admin_users.verification.sql' | Set-Clipboard
# 2. SECU-ADMIN-1 — migration. Attendu : Success (notice « admin_users : 13 politiques → 1 … Alertes … 5 → 0 »)
Get-Content -Raw -Encoding UTF8 'C:\Users\maigr\Dev\mimmoza-front-v2\supabase\migrations_a_decider\20261217150000_secu_admin_1_admin_users.sql' | Set-Clipboard
# 3. SECU-ADMIN-1 — vérification APRÈS. Attendu : APRÈS (appliquée) | 1 | 0 | false | 313 | <12 noms> | (vide)
Get-Content -Raw -Encoding UTF8 'C:\Users\maigr\Dev\mimmoza-front-v2\supabase\migrations_a_decider\20261217150000_secu_admin_1_admin_users.verification.sql' | Set-Clipboard

# 4. FACTURES-ADMIN-1 — vérification AVANT. Attendu : AVANT (non appliquée) | 12 | 16 | 313 | (vide) | <4 « admin full »>
Get-Content -Raw -Encoding UTF8 'C:\Users\maigr\Dev\mimmoza-front-v2\supabase\migrations_a_decider\20261217150100_factures_admin_1_regle_stricte.verification.sql' | Set-Clipboard
# 5. FACTURES-ADMIN-1 — migration. Attendu : Success (notice « 4 politiques « admin full … » supprimées … 16 → 4 »)
Get-Content -Raw -Encoding UTF8 'C:\Users\maigr\Dev\mimmoza-front-v2\supabase\migrations_a_decider\20261217150100_factures_admin_1_regle_stricte.sql' | Set-Clipboard
# 6. FACTURES-ADMIN-1 — vérification APRÈS. Attendu : APRÈS (appliquée) | 8 | 4 | 309 | … | (vide)
Get-Content -Raw -Encoding UTF8 'C:\Users\maigr\Dev\mimmoza-front-v2\supabase\migrations_a_decider\20261217150100_factures_admin_1_regle_stricte.verification.sql' | Set-Clipboard

# 7. RLS-PERF-2 — vérification AVANT. Attendu : AVANT (non appliquée) | 16 | 15 | 309 | (vide) | <6 noms>
Get-Content -Raw -Encoding UTF8 'C:\Users\maigr\Dev\mimmoza-front-v2\supabase\migrations_a_decider\20261217150200_rls_perf_2_doublons.verification.sql' | Set-Clipboard
# 8. RLS-PERF-2 — migration. Attendu : Success (notice « 6 politiques en double supprimées … 15 → 4 »)
Get-Content -Raw -Encoding UTF8 'C:\Users\maigr\Dev\mimmoza-front-v2\supabase\migrations_a_decider\20261217150200_rls_perf_2_doublons.sql' | Set-Clipboard
# 9. RLS-PERF-2 — vérification APRÈS. Attendu : APRÈS (appliquée) | 10 | 4 | 303 | … | (vide)
Get-Content -Raw -Encoding UTF8 'C:\Users\maigr\Dev\mimmoza-front-v2\supabase\migrations_a_decider\20261217150200_rls_perf_2_doublons.verification.sql' | Set-Clipboard
```
(Les totaux 325 / 313 / 309 / 303 supposent qu'aucune autre politique n'a été ajoutée entre-temps ; seul l'écart compte : − 12, − 4, − 6.)

- Les trois sont indépendantes ; commencer par SECU-ADMIN-1 (sécurité). Si une vérification AVANT dit « AUTRE » :
  **ne pas appliquer**, me donner la ligne. Si une migration renvoie une erreur : **rien n'a été fait** (bloc atomique) ;
  « lock timeout » → relancer ; tout autre message → me le donner.
- Ensuite Advisors › Performance : `multiple_permissive_policies` doit passer de **72 à 24** (restent : crédits ×12, le
  SELECT client + admin des 4 tables factures / devis ×4, projects / projet_versions / revue_commentaires / usage_couts ×8).
- Essai sur le site : Administration › Utilisateurs s'ouvre ; **le bouton « Bloquer » d'un administrateur affiche
  « permission denied for table admin_users » (voulu)** ; Factures / devis de l'administration s'ouvrent ; le solde de
  jetons et une étude promoteur s'affichent pour un utilisateur.
- Vérification RLS-PERF-1 après les trois (facultatif) : « absente | 10 » et « réécrite | 115 » (les 10 « absentes » sont
  les politiques supprimées ici, c'est normal).

**Retour arrière** (ordre INVERSE, un à la fois) : `…150200_rls_perf_2_doublons_rollback.sql`,
`…150100_factures_admin_1_regle_stricte_rollback.sql`, `…150000_secu_admin_1_admin_users_rollback.sql` (même commande
`Get-Content … | Set-Clipboard`). Chaque retour refuse de tourner si sa migration n'est pas passée ; la vérification
redonne alors « AVANT (non appliquée) ». Le retour de RLS-PERF-1 ne peut tourner qu'après ces trois retours (il exige
les 125 politiques).

## 8. Décisions restantes pour Albé
1. **Bouton « Bloquer / Débloquer » d'un administrateur** (`Utilisateurs.tsx`, `toggleUserBlock`) : le retirer (proposé)
   ou le faire passer par une fonction serveur réservée (pas `copilot-chat`). Tant qu'il reste, il affiche le refus.
2. **Code mort `adminStorage.ts`** (fonctions qui écrivent dans `admin_users` des colonnes inexistantes) : à supprimer
   dans un lot de ménage.
3. **Crédits** (`credit_accounts`, `credit_transactions`) : fusionner « sa ligne » et « administrateur actif » en une
   politique `… OR …` ferait tomber 12 alertes de plus (même droit). Non fait : hors « doublons exacts ».
4. `sources_donnees_ecriture_admin` couvre désormais aussi la lecture : la renommer (`sources_donnees_admin`) est
   possible plus tard (purement cosmétique).
5. Appliquer les trois migrations (section 7) et inscrire la preuve au registre `MIGRATIONS-APPLIQUEES.md`.
