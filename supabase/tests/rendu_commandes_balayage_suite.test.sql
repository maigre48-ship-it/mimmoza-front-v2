-- IMAGES-2 — suite des scénarios (exécutée PENDANT qu'une autre session verrouille la commande A4 ; voir le lanceur).
\set ON_ERROR_STOP on
create or replace function pg_temp.verifier(p bool, msg text) returns void language plpgsql as $$
begin if not coalesce(p, false) then raise exception 'ECHEC : %', msg; end if; end $$;
create or replace function pg_temp.solde(u text) returns int language sql as $$
  select current_credits from public.credit_accounts where user_id = u::uuid $$;
create or replace function pg_temp.cmd(cle text) returns public.rendu_commandes language sql as $$
  select * from public.rendu_commandes where cle_idempotence = cle $$;

-- 1. Balayage : seule A1 est remboursée (A2 trop récente, A3 soumise, A4 verrouillée par une confirmation en cours).
do $$
declare n int; a1 public.rendu_commandes;
begin
  n := public.rendu_commandes_balayer_orphelines();
  perform pg_temp.verifier(n = 1, format('une commande remboursée (obtenu %s)', n));
  a1 := pg_temp.cmd('bal-cle-a1');
  perform pg_temp.verifier(a1.statut = 'echec' and a1.jetons_factures = 0 and a1.jetons_rembourses = 1490 and a1.regle_le is not null, 'A1 réglée en échec, remboursée');
  perform pg_temp.verifier(a1.erreur = 'Commande jamais transmise à la machine de rendu.', 'A1 : raison dite');
  perform pg_temp.verifier(pg_temp.solde('00000000-0000-4000-8000-0000000000a1') = 5000, 'A1 : solde rendu');
  perform pg_temp.verifier((select status from public.copilot_reservations where id = a1.reservation_id) <> 'reserved', 'A1 : réservation close');
  perform pg_temp.verifier((pg_temp.cmd('bal-cle-a2')).statut = 'reservee' and pg_temp.solde('00000000-0000-4000-8000-0000000000a2') = 3510, 'A2 récente intacte');
  perform pg_temp.verifier((pg_temp.cmd('bal-cle-a3')).statut = 'soumise' and pg_temp.solde('00000000-0000-4000-8000-0000000000a3') = 3510, 'A3 soumise intacte');
  perform pg_temp.verifier((pg_temp.cmd('bal-cle-a4')).statut = 'reservee', 'A4 verrouillée : sautée');
end $$;

-- 2. Rejoué : rien de plus (idempotent) ; une soumission tardive de A1 est refusée (la fonction Edge arrête alors le travail).
do $$
begin
  perform pg_temp.verifier(public.rendu_commandes_balayer_orphelines() = 0, 'rejeu : 0');
  perform pg_temp.verifier(pg_temp.solde('00000000-0000-4000-8000-0000000000a1') = 5000, 'pas de double remboursement');
  perform pg_temp.verifier(not public.rendu_commande_soumise((pg_temp.cmd('bal-cle-a1')).id, 'job-tardif'), 'soumission tardive refusée');
end $$;

-- 3. Délai plancher : 1 minute demandée = 5 minutes appliquées ; A2 (2 min) reste, puis part à 6 min.
do $$
begin
  perform pg_temp.verifier(public.rendu_commandes_balayer_orphelines(interval '1 minute') = 0, 'plancher de 5 min');
  update public.rendu_commandes set cree_le = now() - interval '6 minutes' where cle_idempotence = 'bal-cle-a2';
  perform pg_temp.verifier(public.rendu_commandes_balayer_orphelines(interval '1 minute') = 1, 'A2 à 6 min avec délai court');
  perform pg_temp.verifier(public.rendu_commandes_balayer_orphelines() = 0, 'délai par défaut ensuite : rien');
  perform pg_temp.verifier(pg_temp.solde('00000000-0000-4000-8000-0000000000a2') = 5000, 'A2 : solde rendu');
end $$;

-- 4. Droits : fermée aux clients, ouverte au service_role.
do $$
begin
  perform pg_temp.verifier(not has_function_privilege('authenticated', 'public.rendu_commandes_balayer_orphelines(interval, integer)', 'execute'), 'authenticated refusé');
  perform pg_temp.verifier(not has_function_privilege('anon', 'public.rendu_commandes_balayer_orphelines(interval, integer)', 'execute'), 'anon refusé');
  perform pg_temp.verifier(has_function_privilege('service_role', 'public.rendu_commandes_balayer_orphelines(interval, integer)', 'execute'), 'service_role autorisé');
end $$;
select 'IMAGES2 SQL (suite) : OK';
