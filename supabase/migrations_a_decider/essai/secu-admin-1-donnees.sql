-- SECU-ADMIN-1 — données du banc (aucune donnée réelle). Profils :
--   A = aaaaaaaa-…0a (utilisateur), B = bbbbbbbb-…0b (utilisateur), C = cccccccc-…0c (administrateur ACTIF),
--   D = dddddddd-…0d (administrateur INACTIF), anonyme.
-- essai_src : copie sans RLS des 11 tables touchées, source des essais d'insertion de la sonde (rls-perf-1-sonde.sql).
create schema essai_src; grant usage on schema essai_src to anon, authenticated;
insert into public.admin_users (user_id, email, is_active, created_at) values
  ('cccccccc-0000-0000-0000-00000000000c', 'c@essai', true,  now() - interval '2 days'),
  ('dddddddd-0000-0000-0000-00000000000d', 'd@essai', false, now() - interval '1 day');
insert into public.invoices (id, invoice_number, recipient_user_id, status) values
  ('10000000-0000-0000-0000-000000000001', 'F-1', 'aaaaaaaa-0000-0000-0000-00000000000a', 'sent'),
  ('10000000-0000-0000-0000-000000000002', 'F-2', 'bbbbbbbb-0000-0000-0000-00000000000b', 'sent'),
  ('10000000-0000-0000-0000-000000000003', 'F-3', null, 'draft'),
  ('10000000-0000-0000-0000-000000000004', 'F-4', 'dddddddd-0000-0000-0000-00000000000d', 'sent');
insert into public.invoice_lines (id, invoice_id, label) values
  ('11000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'l1'),
  ('11000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000002', 'l2'),
  ('11000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003', 'l3'),
  ('11000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000004', 'l4');
insert into public.quotes (id, quote_number, recipient_user_id, status) values
  ('20000000-0000-0000-0000-000000000001', 'D-1', 'aaaaaaaa-0000-0000-0000-00000000000a', 'sent'),
  ('20000000-0000-0000-0000-000000000002', 'D-2', 'aaaaaaaa-0000-0000-0000-00000000000a', 'draft'),
  ('20000000-0000-0000-0000-000000000003', 'D-3', 'bbbbbbbb-0000-0000-0000-00000000000b', 'sent'),
  ('20000000-0000-0000-0000-000000000004', 'D-4', 'dddddddd-0000-0000-0000-00000000000d', 'sent');
insert into public.quote_lines (id, quote_id, label) values
  ('21000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'l1'),
  ('21000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000002', 'l2'),
  ('21000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000003', 'l3'),
  ('21000000-0000-0000-0000-000000000004', '20000000-0000-0000-0000-000000000004', 'l4');
insert into public.credit_accounts (id, user_id, current_credits) values
  ('30000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-00000000000a', 10),
  ('30000000-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-00000000000b', 20),
  ('30000000-0000-0000-0000-000000000003', 'cccccccc-0000-0000-0000-00000000000c', 30),
  ('30000000-0000-0000-0000-000000000004', 'dddddddd-0000-0000-0000-00000000000d', 40);
insert into public.credit_transactions (id, user_id, type, amount) values
  ('31000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-00000000000a', 'achat', 10),
  ('31000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-00000000000a', 'debit', -1),
  ('31000000-0000-0000-0000-000000000003', 'bbbbbbbb-0000-0000-0000-00000000000b', 'achat', 20),
  ('31000000-0000-0000-0000-000000000004', 'dddddddd-0000-0000-0000-00000000000d', 'achat', 40);
insert into public.promoteur_studies (id, user_id, title) values
  ('40000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-00000000000a', 'étude A'),
  ('40000000-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-00000000000b', 'étude B'),
  ('40000000-0000-0000-0000-000000000003', 'cccccccc-0000-0000-0000-00000000000c', 'étude C');
insert into public.logements_sociaux_sne values ('75056', 'Paris'), ('69123', 'Lyon');
insert into public.logements_sociaux_sru values ('75056', 'Paris'), ('13055', 'Marseille');
insert into public.sources_donnees_reference values ('dvf', 'DVF'), ('insee', 'INSEE');
do $$
declare t text;
begin
  foreach t in array array['admin_users','invoices','invoice_lines','quotes','quote_lines','credit_accounts','credit_transactions',
                           'promoteur_studies','logements_sociaux_sne','logements_sociaux_sru','sources_donnees_reference'] loop
    execute format('create table essai_src.%I as select * from public.%I', t, t);
    execute format('grant select on essai_src.%I to anon, authenticated', t);
  end loop;
end $$;
