-- SECU-ADMIN-1 — complément du socle RLS-PERF-1 (PostgreSQL JETABLE, jamais la production).
-- À charger APRÈS rls-perf-1-socle.sql et la migration RLS-PERF-1 (état de la production au 17/12/2026, 15 h 15).
-- 1) admin_users comme en production : is_active NOT NULL DEFAULT true ; anon / authenticated sans TRUNCATE.
alter table public.admin_users alter column is_active set default true;
alter table public.admin_users alter column is_active set not null;
revoke truncate on public.admin_users from anon, authenticated;
-- 2) Les 3 tables touchées par RLS-PERF-2 absentes du socle RLS-PERF-1 (elles n'appellent pas auth.uid()) :
--    colonnes réduites, politiques recréées à l'identique depuis pg_policies (17/12/2026).
create table public.logements_sociaux_sne (code_insee text, commune text);
alter table public.logements_sociaux_sne enable row level security;
grant all on public.logements_sociaux_sne to anon, authenticated, service_role;
create policy "read_authenticated" on public.logements_sociaux_sne as permissive for select to authenticated using (true);
create policy "sne_select_anon" on public.logements_sociaux_sne as permissive for select to anon using (true);
create policy "sne_select_authenticated" on public.logements_sociaux_sne as permissive for select to authenticated using (true);
create table public.logements_sociaux_sru (code_insee text, commune text);
alter table public.logements_sociaux_sru enable row level security;
grant all on public.logements_sociaux_sru to anon, authenticated, service_role;
create policy "read logements sociaux sru" on public.logements_sociaux_sru as permissive for select to authenticated using (true);
create policy "sru_select_anon" on public.logements_sociaux_sru as permissive for select to anon using (true);
create policy "sru_select_authenticated" on public.logements_sociaux_sru as permissive for select to authenticated using (true);
create table public.sources_donnees_reference (cle text, libelle text);
alter table public.sources_donnees_reference enable row level security;
grant all on public.sources_donnees_reference to anon, authenticated, service_role;
create policy "sources_donnees_ecriture_admin" on public.sources_donnees_reference as permissive for all to authenticated
  using (is_current_user_admin()) with check (is_current_user_admin());
create policy "sources_donnees_lecture_admin" on public.sources_donnees_reference as permissive for select to authenticated
  using (is_current_user_admin());
