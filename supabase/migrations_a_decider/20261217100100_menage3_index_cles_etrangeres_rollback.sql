-- MENAGE-3 (17/12/2026) — retour arrière de 20261217100100_menage3_index_cles_etrangeres.sql : supprime les 3 index.
-- Sans effet sur les données ni sur les droits.
begin;
set local lock_timeout = '5s';
drop index if exists public.mobility_stops_dataset_id_idx;
drop index if exists public.copilot_tool_calls_message_id_idx;
drop index if exists public.copilot_tool_calls_user_id_idx;
do $$
begin
  if to_regclass('public.mobility_stops_dataset_id_idx') is not null
     or to_regclass('public.copilot_tool_calls_message_id_idx') is not null
     or to_regclass('public.copilot_tool_calls_user_id_idx') is not null then
    raise exception 'MENAGE-3 retour arrière : un index est encore présent : tout est annulé.';
  end if;
end;
$$;
commit;
