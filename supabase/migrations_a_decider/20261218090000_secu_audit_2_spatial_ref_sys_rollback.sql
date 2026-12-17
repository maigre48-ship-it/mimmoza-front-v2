-- =============================================================================
-- SECU-AUDIT-2 — RETOUR ARRIÈRE de la migration 1/4 (spatial_ref_sys en lecture seule).
-- postgres NE PEUT PAS supprimer un déclencheur de spatial_ref_sys (« must be owner of relation spatial_ref_sys » :
-- la table appartient à supabase_admin ; vérifié au banc avec un rôle non superutilisateur). Le retour arrière
-- NEUTRALISE donc la fonction : elle laisse passer toutes les écritures, comme avant la migration. Les 2 déclencheurs
-- restent (inertes, coût négligeable). Pour les supprimer vraiment : support Supabase (propriétaire de la table).
-- La migration peut être rejouée ensuite (elle réactive la fonction).
-- UN SEUL bloc DO ; gardes : les 2 déclencheurs et la fonction ACTIVE doivent être là, sinon rien n'est fait.
-- =============================================================================

do $do$
declare
  v_n int;
begin
  perform set_config('lock_timeout', '5s', true);
  perform set_config('statement_timeout', '60s', true);

  if to_regprocedure('public._spatial_ref_sys_lecture_seule()') is null
     or (select prosrc from pg_proc where oid = to_regprocedure('public._spatial_ref_sys_lecture_seule()')) not like '%SECU-AUDIT-2 : ACTIF%' then
    raise exception 'SECU-AUDIT-2/1 retour : fonction _spatial_ref_sys_lecture_seule absente ou déjà neutralisée (migration non appliquée ?). Rien n''est fait.';
  end if;
  select count(*) into v_n from pg_trigger
   where tgrelid = 'public.spatial_ref_sys'::regclass and not tgisinternal
     and tgname in ('spatial_ref_sys_lecture_seule_ligne', 'spatial_ref_sys_lecture_seule_truncate');
  if v_n <> 2 then
    raise exception 'SECU-AUDIT-2/1 retour : % déclencheur(s) au lieu de 2 (pas dans l''état « après migration »). Rien n''est fait.', v_n;
  end if;

  create or replace function public._spatial_ref_sys_lecture_seule()
    returns trigger
    language plpgsql
    set search_path = ''
  as $f$
  begin
    -- SECU-AUDIT-2 : NEUTRE — retour arrière : laisse tout passer (état d'avant la migration).
    if tg_level = 'STATEMENT' then return null; end if;
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end;
  $f$;
  revoke all on function public._spatial_ref_sys_lecture_seule() from public, anon, authenticated;

  if (select prosrc from pg_proc where oid = to_regprocedure('public._spatial_ref_sys_lecture_seule()')) not like '%SECU-AUDIT-2 : NEUTRE%' then
    raise exception 'SECU-AUDIT-2/1 retour : la fonction n''est pas neutralisée. Tout est annulé.';
  end if;
  raise notice 'SECU-AUDIT-2/1 retour : fonction neutralisée (les 2 déclencheurs restent, inertes) : anon / authenticated peuvent de nouveau écrire dans spatial_ref_sys.';
end;
$do$;
