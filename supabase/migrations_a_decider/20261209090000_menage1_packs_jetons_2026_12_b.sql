-- [APPLIQUÉE EN PRODUCTION] le 10/12/2026 (MENAGE-1, après la mise en production n° 18, par l'éditeur SQL). NE PAS RÉAPPLIQUER.
-- Absente de supabase_migrations.schema_migrations ; laissée volontairement hors de supabase/migrations.
-- Registre : docs/mon-petit-promoteur/MIGRATIONS-APPLIQUEES.md (MENAGE-1). Jamais de db push.
-- =============================================================================
-- MENAGE-1 — Packs de JETONS (achat de crédits) : étiquette de grille 2026-12-a → 2026-12-b (À DÉCIDER).
-- -----------------------------------------------------------------------------
-- Hors de supabase/migrations : à appliquer UNE FOIS par l'éditeur SQL de Supabase (jamais db push).
-- Vérification AVANT / APRÈS : 20261209090000_menage1_packs_jetons_2026_12_b.verification.sql.
-- Retour arrière : 20261209090000_menage1_packs_jetons_2026_12_b.rollback.sql.
--
-- Ne concerne QUE public.credit_packs (packs de jetons tokens_200 / 1000 / 2500 / 5000), PAS les packs de MISSION
-- (billing_catalogue genre pack_mission, agent_mission_modules.pack_code), qui ne sont pas touchés.
--
-- Constat (lecture seule de la production, 09/12/2026) : les 4 packs actifs portent version_grille = '2026-12-a' alors
-- que la grille active est '2026-12-b'. Les 4 packs ont, dans les deux grilles, exactement les mêmes jetons et le même
-- prix HT (200/20, 1000/95, 2500/225, 5000/425) : seule l'étiquette change.
-- Personne ne lit cette étiquette pour fixer un prix ou facturer :
--   · purchase_credit_pack(p_user_id, p_pack_id) lit seulement credits et name (where id = … and is_active) ;
--   · admin_dashboard_metrics lit credit_packs sans version_grille ;
--   · aucune vue, aucun cron, aucune fonction Edge ni aucun fichier du site ne lit credit_packs.version_grille ;
--   · aucun déclencheur sur credit_packs ; la clé étrangère vers billing_catalogue_versions accepte '2026-12-b'.
-- Effet de bord connu (sans conséquence aujourd'hui) : le retour arrière de MC3
-- (20261207120000_mc3_grille_2026_12_b_rollback.sql) ne supprime la version 2026-12-b que si aucun pack de jetons
-- n'y renvoie. Des modules de mission y renvoient déjà (8 au 09/12), donc elle serait de toute façon conservée.
-- Pour un retour arrière MC3 complet, appliquer d'abord le .rollback.sql de ce fichier.
--
-- Ce que fait la migration : contrôles (grille 2026-12-b active, 4 packs identiques à la grille 2026-12-b), puis
-- UPDATE de la seule colonne version_grille des 4 packs actifs encore en 2026-12-a. Ni prix, ni crédits, ni solde,
-- ni transaction ne changent. Rejouable : un second passage ne change rien (0 ligne).
-- =============================================================================
begin;
set local lock_timeout = '5s';

do $$
declare
  n_ecarts integer;
  n_maj    integer;
begin
  if (select version_grille from public.billing_catalogue_versions where active) is distinct from '2026-12-b' then
    raise exception 'MENAGE-1 : la grille active n''est pas 2026-12-b, rien n''est changé.';
  end if;

  -- Les packs actifs doivent être identiques (jetons et prix HT) à leur ligne pack_jetons de la grille 2026-12-b.
  select count(*) into n_ecarts
    from public.credit_packs p
    left join public.billing_catalogue c
      on c.version_grille = '2026-12-b' and c.genre = 'pack_jetons' and c.code = p.code
   where p.is_active and p.code in ('tokens_200', 'tokens_1000', 'tokens_2500', 'tokens_5000')
     and (c.code is null or c.jetons_credites is distinct from p.credits or c.prix_ht_eur is distinct from p.price_eur);
  if n_ecarts > 0 then
    raise exception 'MENAGE-1 : % pack(s) diffèrent de la grille 2026-12-b (jetons ou prix) : décision tarifaire, pas un réétiquetage.', n_ecarts;
  end if;

  update public.credit_packs
     set version_grille = '2026-12-b'
   where is_active
     and code in ('tokens_200', 'tokens_1000', 'tokens_2500', 'tokens_5000')
     and version_grille = '2026-12-a';
  get diagnostics n_maj = row_count;
  raise notice 'MENAGE-1 : % pack(s) de jetons réétiqueté(s) en 2026-12-b.', n_maj;

  if exists (select 1 from public.credit_packs where is_active and version_grille is distinct from '2026-12-b') then
    raise exception 'MENAGE-1 : un pack actif ne porte toujours pas 2026-12-b, rien n''est gardé.';
  end if;
end $$;

commit;
