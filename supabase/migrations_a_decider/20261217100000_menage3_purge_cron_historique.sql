-- [APPLIQUÉE EN PRODUCTION] le 17/12/2026 (MENAGE-3, MEP 50, par l'éditeur SQL). NE PAS RÉAPPLIQUER.
-- Absente de supabase_migrations.schema_migrations ; laissée volontairement hors de supabase/migrations.
-- Registre : docs/mon-petit-promoteur/MIGRATIONS-APPLIQUEES.md (MEP 50). Jamais de db push.
-- =============================================================================
-- MENAGE-3 (17/12/2026) — À DÉCIDER PAR ALBÉ. NON APPLIQUÉE.
-- Purge quotidienne de l'historique des tâches planifiées (cron.job_run_details) + purge initiale.
-- -----------------------------------------------------------------------------
-- Application : éditeur SQL de Supabase uniquement, UNE fois (jamais `supabase db push`).
-- Vérification : 20261217100000_menage3_purge_cron_historique.verification.sql (AVANT puis APRÈS).
-- Retour arrière : 20261217100000_menage3_purge_cron_historique_rollback.sql (retire la tâche ; les lignes
--   supprimées ne reviennent pas : ce n'est qu'un journal d'exécution, aucune donnée client).
--
-- Constat (lecture seule, 17/12/2026 vers 9 h 25 UTC, pg_cron 1.6.4) :
--   · cron.job_run_details = 74 257 lignes, 47 Mo, depuis le 20/02/2026 ; AUCUNE purge (9 tâches dans cron.job,
--     aucune ne touche job_run_details) ; 61 460 lignes terminées depuis plus de 7 jours ;
--   · ≈ 1 830 exécutions par jour, dont ≈ 1 440 pour « agent-missions-tick » (chaque minute) :
--     garder 7 jours ≈ 13 000 lignes (≈ 8 Mo).
--   · colonnes : jobid, runid, job_pid, database, username, command, status, return_message, start_time, end_time.
--
-- Effet :
--   1. tâche « menage3-purge-historique-cron », chaque jour à 4 h 23 UTC (5 h 23 à Paris en hiver, heure creuse :
--      aucune autre tâche entre 3 h 00 le lundi et 6 h 00), qui supprime les lignes dont la fin (ou à défaut le début)
--      date de plus de 7 jours. Une exécution encore sans heure du tout n'est jamais supprimée.
--   2. purge initiale, même règle (≈ 61 000 lignes ; quelques secondes au plus).
-- Le site, les Edge Functions et les autres tâches ne lisent pas cette table : aucun effet visible.
-- La place n'est rendue au disque qu'au fil des réutilisations (autovacuum) ; voir le journal MENAGE-3.md.
-- =============================================================================

begin;

set local lock_timeout = '5s';

-- ── 0. Gardes : l'état doit être celui relevé le 17/12/2026 ─────────────────────────────────────────
do $$
declare
  v_n int;
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then
    raise exception 'MENAGE-3 : extension pg_cron absente : rien n''est fait.';
  end if;

  select count(*) into v_n
    from information_schema.columns
   where table_schema = 'cron' and table_name = 'job_run_details'
     and column_name in ('start_time', 'end_time') and data_type = 'timestamp with time zone';
  if v_n <> 2 then
    raise exception 'MENAGE-3 : cron.job_run_details n''a plus les colonnes start_time / end_time attendues : rien n''est fait.';
  end if;

  if exists (select 1 from cron.job where jobname = 'menage3-purge-historique-cron') then
    raise exception 'MENAGE-3 : la tâche menage3-purge-historique-cron existe déjà (migration déjà appliquée ?) : rien n''est fait.';
  end if;

  select count(*) into v_n from cron.job where command ilike '%job_run_details%';
  if v_n > 0 then
    raise exception 'MENAGE-3 : % tâche(s) purgent déjà cron.job_run_details (voir cron.job) : rien n''est fait, pour ne pas doubler la purge.', v_n;
  end if;
end;
$$;

-- ── 1. Tâche quotidienne ─────────────────────────────────────────────────────────────────────────────
select cron.schedule(
  'menage3-purge-historique-cron',
  '23 4 * * *',
  $$delete from cron.job_run_details where coalesce(end_time, start_time) < now() - interval '7 days'$$
);

-- ── 2. Purge initiale ────────────────────────────────────────────────────────────────────────────────
do $$
declare
  v_n bigint;
begin
  delete from cron.job_run_details where coalesce(end_time, start_time) < now() - interval '7 days';
  get diagnostics v_n = row_count;
  raise notice 'MENAGE-3 : purge initiale : % ligne(s) supprimée(s).', v_n;
end;
$$;

-- ── 3. Contrôle final : sinon tout est annulé ───────────────────────────────────────────────────────
do $$
begin
  if (select count(*) from cron.job
       where jobname = 'menage3-purge-historique-cron' and schedule = '23 4 * * *' and active) <> 1 then
    raise exception 'MENAGE-3 : tâche menage3-purge-historique-cron absente ou inactive après création : tout est annulé.';
  end if;
  if exists (select 1 from cron.job_run_details where coalesce(end_time, start_time) < now() - interval '7 days') then
    raise exception 'MENAGE-3 : il reste des lignes de plus de 7 jours après la purge initiale : tout est annulé.';
  end if;
end;
$$;

commit;
