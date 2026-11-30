-- RETOUR ARRIÈRE de 20261130230000_securite_p0_credit_transactions.sql — NE PAS APPLIQUER sauf incident.
-- Rétablit l'état du 30/11/2026 (y compris la faille : insertion libre par l'utilisateur).
-- Idempotent.
begin;

grant select, insert, update, delete, truncate, references, trigger on public.credit_transactions to anon, authenticated;

drop policy if exists credit_transactions_insert_own on public.credit_transactions;
create policy credit_transactions_insert_own on public.credit_transactions
  for insert to public with check (auth.uid() = user_id);

drop policy if exists credit_transactions_insert_admin on public.credit_transactions;
create policy credit_transactions_insert_admin on public.credit_transactions
  for insert to public with check (exists (select 1 from public.admin_users where admin_users.user_id = auth.uid() and admin_users.is_active = true));

-- La RPC est laissée en place si le front déployé l'appelle déjà ; sinon :
-- drop function if exists public.admin_attribuer_jetons(uuid, integer, text);

commit;
