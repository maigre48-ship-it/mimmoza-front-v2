-- MENAGE-3 (17/12/2026) — retour arrière de 20261217100000_menage3_purge_cron_historique.sql.
-- Retire la tâche quotidienne. Les lignes déjà purgées ne reviennent pas (journal d'exécution seulement).
begin;

do $$
begin
  if not exists (select 1 from cron.job where jobname = 'menage3-purge-historique-cron') then
    raise exception 'MENAGE-3 retour arrière : tâche menage3-purge-historique-cron absente (migration non appliquée ou déjà retirée) : rien n''est fait.';
  end if;
end;
$$;

select cron.unschedule('menage3-purge-historique-cron');

do $$
begin
  if exists (select 1 from cron.job where jobname = 'menage3-purge-historique-cron') then
    raise exception 'MENAGE-3 retour arrière : la tâche est toujours là : tout est annulé.';
  end if;
end;
$$;

commit;
