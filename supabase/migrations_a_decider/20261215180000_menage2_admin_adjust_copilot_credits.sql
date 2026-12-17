-- [APPLIQUÉE EN PRODUCTION] entre le 16 et le 17/12/2026, date exacte non tracée (MENAGE-2 lot 1 ; constatée par MENAGE-3 le 17/12/2026 : corps identique en base). NE PAS RÉAPPLIQUER.
-- Absente de supabase_migrations.schema_migrations ; laissée volontairement hors de supabase/migrations.
-- Registre : docs/mon-petit-promoteur/MIGRATIONS-APPLIQUEES.md (constats MENAGE-3 du 17/12/2026). Jamais de db push.
-- MENAGE-2 (15/12/2026) — admin_adjust_copilot_credits crédite le VRAI solde.
--
-- AVANT : admin_adjust_copilot_credits (LANGUAGE sql) = garde admin + appel de
--   admin_adjust_copilot_credits__origine, qui écrit dans l'ANCIENNE table
--   copilot_credits_balance (vide en production au 15/12 : 0 ligne). Le solde lu
--   partout (copilot_get_balance, Mon compte, débit du copilot) est
--   credit_accounts.current_credits ; un ajustement fait depuis l'écran
--   Admin › Copilot n'avait donc AUCUN effet visible, et aucune trace dans
--   credit_transactions. Le remboursement de 492 jetons du 15/12 a dû être fait
--   à la main (type 'mission_refund').
--
-- APRÈS : même signature, même type de retour (json, clé new_balance lue par
--   src/spaces/admin/services/adminCopilot.ts), mais :
--   • crédit/débit de credit_accounts.current_credits (ligne créée si crédit) ;
--   • une ligne credit_transactions type 'admin_adjustment', feature_key 'admin',
--     admin_id = auth.uid() (nul depuis l'éditeur SQL), motif, solde_avant/après ;
--   • plancher à 0 conservé (comme l'ancienne fonction et l'aperçu de l'écran :
--     Math.max(0, solde + delta)) : le montant inscrit est le mouvement RÉEL ;
--   • garde : _garde_admin_uniquement() (admin actif ou service_role), OU appel
--     direct depuis l'éditeur SQL Supabase : session_user postgres/supabase_admin
--     ET aucun JWT PostgREST (request.jwt.claims vide). Une requête de l'API
--     passe toujours par le rôle de connexion « authenticator » (session_user),
--     et SECURITY DEFINER ne change pas session_user : un client ne peut pas
--     emprunter cette porte.
--   • bornes : delta non nul, |delta| <= 100 000 (comme _admin_mouvement_jetons).
--
-- admin_adjust_copilot_credits__origine n'est plus appelée ; elle est laissée en
-- place (fermée à anon/authenticated) pour le rollback. copilot_credits_balance
-- n'est pas touchée.
--
-- Rollback : 20261215180000_menage2_admin_adjust_copilot_credits_rollback.sql
-- Vérification : 20261215180000_menage2_admin_adjust_copilot_credits.verification.sql

begin;

create or replace function public.admin_adjust_copilot_credits(
  p_user_id uuid,
  p_delta   integer,
  p_reason  text default 'admin_adjustment'
)
returns json
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_editeur_sql boolean :=
        session_user in ('postgres', 'supabase_admin')
    and coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}') = '{}';
  v_motif  text := left(coalesce(nullif(btrim(p_reason), ''), 'admin_adjustment'), 500);
  v_avant  integer;
  v_apres  integer;
  v_delta  integer;
  v_tx     uuid;
begin
  if not v_editeur_sql then
    perform public._garde_admin_uniquement();     -- FORBIDDEN_ADMIN_ONLY sinon
  end if;
  if p_user_id is null then raise exception 'INVALID_USER'; end if;
  if p_delta is null or p_delta = 0 or abs(p_delta) > 100000 then
    raise exception 'INVALID_AMOUNT';
  end if;

  if p_delta > 0 then
    insert into public.credit_accounts (user_id, current_credits) values (p_user_id, 0)
    on conflict (user_id) do nothing;
  end if;

  select current_credits into v_avant
    from public.credit_accounts where user_id = p_user_id for update;
  if v_avant is null then raise exception 'NO_ACCOUNT'; end if;

  v_apres := greatest(0, v_avant + p_delta);
  v_delta := v_apres - v_avant;

  if v_delta = 0 then
    -- Retrait sur un solde déjà nul : rien à écrire.
    return json_build_object('new_balance', v_avant, 'old_balance', v_avant,
                             'delta', 0, 'transaction_id', null);
  end if;

  update public.credit_accounts
     set current_credits = v_apres, updated_at = now()
   where user_id = p_user_id;

  insert into public.credit_transactions
    (user_id, type, amount, feature_key, description, admin_id, motif, solde_avant, solde_apres)
  values
    (p_user_id, 'admin_adjustment', v_delta, 'admin',
     left(case when v_delta > 0 then 'Ajustement admin (+) : ' else 'Ajustement admin (−) : ' end || v_motif, 600),
     auth.uid(), v_motif, v_avant, v_apres)
  returning id into v_tx;

  return json_build_object('new_balance', v_apres, 'old_balance', v_avant,
                           'delta', v_delta, 'transaction_id', v_tx);
end;
$function$;

revoke all on function public.admin_adjust_copilot_credits(uuid, integer, text) from public, anon;
grant execute on function public.admin_adjust_copilot_credits(uuid, integer, text) to authenticated, service_role;

commit;

-- Usage depuis l'éditeur SQL (exemple, à adapter) :
--   select public.admin_adjust_copilot_credits('<uuid utilisateur>', 492, 'Remboursement mission xxxx');
