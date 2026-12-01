-- Retour arrière de 20261201100500_projet_d3_formules.sql (à lancer AVANT les retours de M7…M1).
-- Ne rétablit pas les formules changées par la RPC : le journal (exporté avant) garde ancienne_formule.
-- Supprime le journal des attributions : l'exporter d'abord si des lignes existent.
begin;
revoke execute on function public.admin_attribuer_formule(uuid, text, text) from authenticated;
drop function if exists public.admin_attribuer_formule(uuid, text, text);
drop trigger if exists admin_formules_journal_figer on public.admin_formules_journal;
drop table if exists public.admin_formules_journal;
drop function if exists public._admin_formules_journal_figer();
alter table public.billing_profiles alter column plan_code set default 'free';
commit;
