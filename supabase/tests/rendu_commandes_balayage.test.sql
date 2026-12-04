-- IMAGES-2 — scénarios SQL de 20261203130000_images2_balayage_commandes_orphelines.sql (PostgreSQL 16 JETABLE,
-- jamais Supabase). Socle : bouchon MC-0b + 20261203120000_images1_rendu_commandes.sql. Lancement :
-- supabase/tests/rendu_commandes_balayage_lancer.sh. Chaque contrôle lève une exception en cas d'écart ;
-- la dernière ligne affichée est « IMAGES2 SQL : OK ».
\set ON_ERROR_STOP on
insert into auth.users (id) values ('00000000-0000-4000-8000-0000000000a1'), ('00000000-0000-4000-8000-0000000000a2'),
  ('00000000-0000-4000-8000-0000000000a3'), ('00000000-0000-4000-8000-0000000000a4') on conflict do nothing;
insert into public.credit_accounts (user_id, current_credits) values
  ('00000000-0000-4000-8000-0000000000a1', 5000), ('00000000-0000-4000-8000-0000000000a2', 5000),
  ('00000000-0000-4000-8000-0000000000a3', 5000), ('00000000-0000-4000-8000-0000000000a4', 5000)
  on conflict (user_id) do update set current_credits = excluded.current_credits;

create or replace function pg_temp.verifier(p bool, msg text) returns void language plpgsql as $$
begin if not coalesce(p, false) then raise exception 'ECHEC : %', msg; end if; end $$;
create or replace function pg_temp.solde(u text) returns int language sql as $$
  select current_credits from public.credit_accounts where user_id = u::uuid $$;
create or replace function pg_temp.reserver(u text, cle text) returns uuid language sql as $$
  select (public.rendu_commande_reserver(u::uuid, null, '10000000-0000-4000-8000-000000000001', 'pc_albe',
    '["face"]', 'jour', '{"qualite":"finale"}', '{"v":1}', cle, 1490, 0.15)->>'commande_id')::uuid $$;

-- Quatre commandes : A1 orpheline (11 min), A2 récente (2 min), A3 soumise ancienne (11 min), A4 orpheline (11 min)
-- qu'une autre session tiendra verrouillée (« skip locked », lanceur).
do $$
declare a1 uuid; a2 uuid; a3 uuid; a4 uuid;
begin
  a1 := pg_temp.reserver('00000000-0000-4000-8000-0000000000a1', 'bal-cle-a1');
  a2 := pg_temp.reserver('00000000-0000-4000-8000-0000000000a2', 'bal-cle-a2');
  a3 := pg_temp.reserver('00000000-0000-4000-8000-0000000000a3', 'bal-cle-a3');
  a4 := pg_temp.reserver('00000000-0000-4000-8000-0000000000a4', 'bal-cle-a4');
  perform pg_temp.verifier(public.rendu_commande_soumise(a3, 'job-a3'), 'A3 soumise');
  update public.rendu_commandes set cree_le = now() - interval '11 minutes' where id in (a1, a3, a4);
  update public.rendu_commandes set cree_le = now() - interval '2 minutes' where id = a2;
  perform pg_temp.verifier(pg_temp.solde('00000000-0000-4000-8000-0000000000a1') = 5000 - 1490, 'A1 réservé');
end $$;
