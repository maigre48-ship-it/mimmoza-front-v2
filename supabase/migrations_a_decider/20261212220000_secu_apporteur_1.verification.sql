-- =============================================================================
-- SECU-APPORTEUR-1 — VÉRIFICATIONS (lecture seule + simulation annulée). À lancer dans l'éditeur SQL
-- de Supabase, une requête à la fois (sélectionner le bloc puis « Run »), AVANT l'étape 1, APRÈS l'étape 1,
-- puis APRÈS l'étape 2.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- V1. Politiques (empreintes).
--   AVANT        : apporteur_deals_select 5bd62a3a8ee6d159b2be5145f7336de4 (contient status = 'depose')
--                  apporteur_deals_update 0ed66a1d329f8d94cd0af47373a2be6c (contient status = 'depose')
--                  own_unlocks_insert présente (2c7f900abd70a246e4fe36e8ce69bc85)
--   APRÈS ét. 1  : select et update = ((auth.uid() = user_id) OR (auth.uid() = transmis_a)) ; plus de 'depose' ;
--                  own_unlocks_insert ABSENTE
--   APRÈS ét. 2  : update = (auth.uid() = user_id) en USING et en WITH CHECK
-- -----------------------------------------------------------------------------
select tablename, policyname, cmd, roles, qual, with_check,
       md5(coalesce(qual, '') || '|' || coalesce(with_check, '')) as empreinte,
       coalesce(qual, '') || coalesce(with_check, '') like '%depose%' as contient_depose
  from pg_policies
 where schemaname = 'public' and tablename in ('apporteur_deals', 'project_unlocks', 'deal_unlocks')
 order by tablename, policyname;

-- -----------------------------------------------------------------------------
-- V2. Vue du pool : options et privilèges.
--   AVANT : reloptions {security_invoker=true} ; relacl … anon=arwdxtm … authenticated=arwdxtm …
--   APRÈS : reloptions {security_invoker=false,security_barrier=true} ; anon ABSENT ; authenticated=r
-- -----------------------------------------------------------------------------
select c.relname, c.reloptions, pg_get_userbyid(c.relowner) as proprietaire, c.relacl,
       md5(pg_get_viewdef(c.oid, true)) as empreinte_definition  -- inchangée : e5c5b04a39cb7144e89266e917202c2d
  from pg_class c
 where c.oid = 'public.v_apporteur_deals_pool'::regclass;

-- -----------------------------------------------------------------------------
-- V3. Fonctions.
--   AVANT : seules debloquer_apporteur_deal (7716c791…) existe.
--   APRÈS : + rattacher_etude_apporteur_deal et refuser_apporteur_deal, prosecdef = true,
--           proconfig = {search_path=""}, proacl sans anon ni PUBLIC (=X absent).
-- -----------------------------------------------------------------------------
select p.oid::regprocedure as fonction, p.prosecdef, p.proconfig, p.proacl,
       md5(pg_get_functiondef(p.oid)) as empreinte
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and p.proname in ('debloquer_apporteur_deal', 'rattacher_etude_apporteur_deal', 'refuser_apporteur_deal')
 order by 1;

-- -----------------------------------------------------------------------------
-- V4. SIMULATION (rien n'est conservé : le bloc se termine TOUJOURS par une erreur volontaire
--     « SIMULATION TERMINÉE (tout est annulé) : … » qui annule la transaction ; le résultat est DANS
--     ce message d'erreur). Ne lit que des COMPTES, aucune donnée personnelle.
--
--   Utilisateur fictif X (00000000-0000-4000-8000-00000000abcd, sans deal ni déblocage) :
--     table_X        AVANT = nombre de deals 'depose' (LA FAILLE)   APRÈS = 0
--     pool_X         = nombre de deals déposés libres, identique AVANT/APRÈS
--     pool_coord_X   = 0 (coordonnées masquées tant que non débloqué) AVANT et APRÈS
--     maj_X          AVANT = « ERREUR 42501 » ou nombre > 0           APRÈS = 0 (aucune ligne modifiable)
--     prise_X        AVANT = erreur 23503 (clé étrangère : l'écriture était AUTORISÉE par la politique) ou > 0
--                    APRÈS = 0
--     refuser_X / rattacher_X : APRÈS = NON_PRIS_EN_CHARGE (AVANT : fonction absente → 42883)
--     unlock_X       AVANT = OK ou 23503 (insertion autorisée)          APRÈS = 42501 (refusée par RLS)
--     anon_pool      AVANT = 0                                         APRÈS = 42501 (plus de droit)
--   Promoteur réel P (le premier qui a débloqué un deal ; seul son identifiant interne est utilisé) :
--     pool_P, pool_coord_P, table_P : IDENTIQUES AVANT et APRÈS (non-régression du parcours promoteur),
--     sauf table_P qui baisse si P voyait aussi des deals 'depose' d'autrui (la faille).
-- -----------------------------------------------------------------------------
do $sim$
declare
  x        constant uuid := '00000000-0000-4000-8000-00000000abcd';
  p        uuid;
  d_libre  uuid;
  r        text := '';
  n        bigint;
begin
  -- Choix (en tant que postgres) d'un deal déposé libre et d'un promoteur réel ayant débloqué.
  select id into d_libre from public.apporteur_deals
   where status = 'depose' and transmis_a is null and reserve_par is null limit 1;
  select user_id into p from public.deal_unlocks where source = 'apporteur' order by unlocked_at limit 1;

  -- ---- Utilisateur fictif X ----
  perform set_config('request.jwt.claims', json_build_object('sub', x, 'role', 'authenticated')::text, true);
  set local role authenticated;

  select count(*) into n from public.apporteur_deals;                     r := r || 'table_X=' || n;
  select count(*) into n from public.v_apporteur_deals_pool;              r := r || ' pool_X=' || n;
  select count(*) into n from public.v_apporteur_deals_pool
   where adresse is not null or commentaire is not null or apporteur_name is not null
      or apporteur_email is not null or apporteur_phone is not null;      r := r || ' pool_coord_X=' || n;

  begin
    update public.apporteur_deals set commission_pct = commission_pct where user_id <> x;
    get diagnostics n = row_count;                                        r := r || ' maj_X=' || n;
  exception when others then                                              r := r || ' maj_X=ERREUR ' || sqlstate;
  end;

  begin
    update public.apporteur_deals set transmis_a = x where status = 'depose';
    get diagnostics n = row_count;                                        r := r || ' prise_X=' || n;
  exception when others then                                              r := r || ' prise_X=ERREUR ' || sqlstate;
  end;

  begin
    execute 'select public.refuser_apporteur_deal($1)' using d_libre;     r := r || ' refuser_X=OK(!)';
  exception when others then                                              r := r || ' refuser_X=' || sqlerrm;
  end;

  begin
    execute 'select public.rattacher_etude_apporteur_deal($1, $2, true)' using d_libre, gen_random_uuid()::text;
                                                                          r := r || ' rattacher_X=OK(!)';
  exception when others then                                              r := r || ' rattacher_X=' || sqlerrm;
  end;

  begin
    insert into public.project_unlocks (user_id, space, project_id) values (x, 'promoteur', 'simulation');
                                                                          r := r || ' unlock_X=OK';
  exception when others then                                              r := r || ' unlock_X=ERREUR ' || sqlstate;
  end;

  -- ---- anon ----
  reset role;
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  set local role anon;
  begin
    select count(*) into n from public.v_apporteur_deals_pool;            r := r || ' anon_pool=' || n;
  exception when others then                                              r := r || ' anon_pool=ERREUR ' || sqlstate;
  end;

  -- ---- Promoteur réel P ----
  reset role;
  if p is not null then
    perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select count(*) into n from public.apporteur_deals;                   r := r || ' | table_P=' || n;
    select count(*) into n from public.v_apporteur_deals_pool;            r := r || ' pool_P=' || n;
    select count(*) into n from public.v_apporteur_deals_pool where est_debloque; r := r || ' pool_debloques_P=' || n;
    select count(*) into n from public.v_apporteur_deals_pool where adresse is not null; r := r || ' pool_coord_P=' || n;
    reset role;
  else
    r := r || ' | aucun promoteur n''a encore débloqué de deal';
  end if;

  raise exception 'SIMULATION TERMINÉE (tout est annulé) : %', r;
end
$sim$;
