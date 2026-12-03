-- IMAGES-1 — scénarios SQL de 20261203120000_images1_rendu_commandes.sql (PostgreSQL 16 JETABLE, jamais Supabase).
-- Socle : bouchon MC-0b (supabase/scripts/mc0b_bouchon/stub.sql + stub_fonctions.sql : copilot_reserve/settle/refund
-- recopiées de la production le 01/12/2026). Lancement : supabase/tests/rendu_commandes_lancer.sh.
-- Chaque contrôle lève une exception en cas d'écart ; la dernière ligne affichée est « IMAGES1 SQL : OK ».
\set ON_ERROR_STOP on
insert into auth.users (id) values ('00000000-0000-4000-8000-00000000000a'), ('00000000-0000-4000-8000-00000000000b');
insert into public.credit_accounts (user_id, current_credits) values
  ('00000000-0000-4000-8000-00000000000a', 10000), ('00000000-0000-4000-8000-00000000000b', 1000)
  on conflict (user_id) do update set current_credits = excluded.current_credits;

create or replace function pg_temp.verifier(p bool, msg text) returns void language plpgsql as $$
begin if not coalesce(p, false) then raise exception 'ECHEC : %', msg; end if; end $$;
create or replace function pg_temp.solde(u text) returns int language sql as $$
  select current_credits from public.credit_accounts where user_id = u::uuid $$;
create or replace function pg_temp.reserver(u text, cle text, jetons int) returns jsonb language sql as $$
  select public.rendu_commande_reserver(u::uuid, 'conv-texte', '10000000-0000-4000-8000-000000000001', 'pc_albe',
    '["face","aerienne","terrasse"]', 'jour', '{"qualite":"finale"}', '{"v":1}', cle, jetons, 0.45) $$;

-- 1. Réservation : solde débité de la réserve, commande créée, idempotente par clé.
do $$
declare r jsonb; r2 jsonb;
begin
  r := pg_temp.reserver('00000000-0000-4000-8000-00000000000a', 'img-cle-0001', 4470);
  perform pg_temp.verifier((r->>'ok')::bool and not (r->>'deja')::bool, 'réservation 1');
  perform pg_temp.verifier(pg_temp.solde('00000000-0000-4000-8000-00000000000a') = 10000 - 4470, 'solde après réserve');
  r2 := pg_temp.reserver('00000000-0000-4000-8000-00000000000a', 'img-cle-0001', 4470);
  perform pg_temp.verifier((r2->>'deja')::bool and r2->>'commande_id' = r->>'commande_id', 'idempotence');
  perform pg_temp.verifier(pg_temp.solde('00000000-0000-4000-8000-00000000000a') = 10000 - 4470, 'pas de double réserve');
  perform pg_temp.verifier((select count(*) from public.copilot_reservations) = 1, 'une seule réservation');
  perform pg_temp.verifier((select reason from public.copilot_reservations) = 'rendu:' || (r->>'commande_id'), 'raison de la réservation');
end $$;

-- 2. Solde insuffisant : rien créé, rien débité.
do $$
declare r jsonb;
begin
  r := pg_temp.reserver('00000000-0000-4000-8000-00000000000b', 'img-cle-b001', 1490);
  perform pg_temp.verifier(r->>'raison' = 'solde_insuffisant', 'solde insuffisant');
  perform pg_temp.verifier(pg_temp.solde('00000000-0000-4000-8000-00000000000b') = 1000, 'solde B intact');
  perform pg_temp.verifier(not exists (select 1 from public.rendu_commandes where user_id = '00000000-0000-4000-8000-00000000000b'), 'aucune commande B');
end $$;

-- 3. Plafond : 2 commandes actives.
do $$
declare r jsonb;
begin
  perform pg_temp.verifier((pg_temp.reserver('00000000-0000-4000-8000-00000000000a', 'img-cle-0002', 1490)->>'ok')::bool, 'réservation 2');
  r := pg_temp.reserver('00000000-0000-4000-8000-00000000000a', 'img-cle-0003', 1490);
  perform pg_temp.verifier(r->>'raison' = 'plafond', 'plafond de 2');
  perform pg_temp.verifier(pg_temp.solde('00000000-0000-4000-8000-00000000000a') = 10000 - 4470 - 1490, 'solde après plafond');
end $$;

-- 4. Soumise puis livrée (2 vues sur 3 : 2980) : la différence est rendue ; règlement idempotent.
do $$
declare c uuid; r jsonb; r2 jsonb;
begin
  select id into c from public.rendu_commandes where cle_idempotence = 'img-cle-0001';
  perform pg_temp.verifier(public.rendu_commande_soumise(c, 'job-123'), 'soumise');
  perform pg_temp.verifier(not public.rendu_commande_soumise(c, 'job-456'), 'soumise une seule fois');
  r := public.rendu_commande_regler(c, 'livree', 2980, '{"images":[]}', null, 0.30);
  perform pg_temp.verifier((r->>'jetons_factures')::int = 2980 and (r->>'jetons_rembourses')::int = 1490, 'règlement 2 vues');
  perform pg_temp.verifier(pg_temp.solde('00000000-0000-4000-8000-00000000000a') = 10000 - 2980 - 1490, 'solde après règlement');
  perform pg_temp.verifier((select status from public.copilot_reservations where id = (select reservation_id from public.rendu_commandes where id = c)) = 'settled', 'réservation réglée');
  r2 := public.rendu_commande_regler(c, 'livree', 4470, '{}', null, null);
  perform pg_temp.verifier((r2->>'deja_regle')::bool and (r2->>'jetons_factures')::int = 2980, 'idempotence du règlement');
  perform pg_temp.verifier(pg_temp.solde('00000000-0000-4000-8000-00000000000a') = 10000 - 2980 - 1490, 'pas de second débit');
  perform pg_temp.verifier((select statut from public.rendu_commandes where id = c) = 'livree', 'statut livrée');
end $$;

-- 5. Échec : remboursement intégral ; « livrée » à 0 jeton devient un échec ; facturation bornée au devis.
do $$
declare c uuid; r jsonb; r3 jsonb;
begin
  select id into c from public.rendu_commandes where cle_idempotence = 'img-cle-0002';
  r := public.rendu_commande_regler(c, 'livree', 0, '{"images":[]}', 'aucune image', null);
  perform pg_temp.verifier(r->>'statut' = 'echec' and (r->>'jetons_factures')::int = 0, 'livrée sans image = échec');
  perform pg_temp.verifier((select status from public.copilot_reservations where id = (select reservation_id from public.rendu_commandes where id = c)) = 'refunded', 'réservation remboursée');
  perform pg_temp.verifier(pg_temp.solde('00000000-0000-4000-8000-00000000000a') = 10000 - 2980, 'solde après remboursement');
  r3 := pg_temp.reserver('00000000-0000-4000-8000-00000000000a', 'img-cle-0004', 1490);
  r := public.rendu_commande_regler((r3->>'commande_id')::uuid, 'livree', 999999, '{}', null, null);
  perform pg_temp.verifier((r->>'jetons_factures')::int = 1490, 'borné au devis');
  perform pg_temp.verifier(pg_temp.solde('00000000-0000-4000-8000-00000000000a') = 10000 - 2980 - 1490, 'solde final');
  perform pg_temp.verifier((public.rendu_commande_regler((r3->>'commande_id')::uuid, 'perdue', 0, '{}', null, null))->>'raison' = 'statut_invalide', 'statut invalide');
end $$;

-- 6. Droits : le client lit SES commandes, n'écrit rien, n'appelle aucune fonction.
grant usage on schema public to authenticated;
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000b","role":"authenticated"}', false);
do $$ begin perform pg_temp.verifier((select count(*) from public.rendu_commandes) = 0, 'B ne voit rien de A'); end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated"}', false);
do $$ begin perform pg_temp.verifier((select count(*) from public.rendu_commandes) = 3, 'A voit ses 3 commandes'); end $$;
do $$
begin
  begin
    update public.rendu_commandes set jetons_factures = 0;
    raise exception 'ECHEC : mise à jour client acceptée';
  exception when insufficient_privilege then null; end;
  begin
    perform public.rendu_commande_regler(gen_random_uuid(), 'echec', 0, '{}', null, null);
    raise exception 'ECHEC : règlement appelable par le client';
  exception when insufficient_privilege then null; end;
  begin
    perform public.rendu_commande_reserver('00000000-0000-4000-8000-00000000000a', null, gen_random_uuid(), 'pc_albe', '["face"]', 'jour', '{}', '{}', 'img-pirate-01', 1, 0);
    raise exception 'ECHEC : réservation appelable par le client';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
select 'IMAGES1 SQL : OK';
