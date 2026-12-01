-- RETOUR ARRIÈRE de 20261130230300_securite_p0_admin_sans_email.sql — NE PAS APPLIQUER sauf incident.
-- L'adresse n'est volontairement pas recopiée ici : remplacer :ADMIN_EMAIL par l'adresse de
-- l'administrateur (celle de public.admin_users) avant exécution. Idempotent.
begin;

drop policy if exists "admin only" on public.admin_users;
create policy "admin only" on public.admin_users
  for all to public using (auth.email() = ':ADMIN_EMAIL');

drop policy if exists admin_credit_accounts on public.credit_accounts;
create policy admin_credit_accounts on public.credit_accounts
  for all to public using (auth.email() = ':ADMIN_EMAIL') with check (auth.email() = ':ADMIN_EMAIL');

commit;
