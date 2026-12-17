-- =============================================================================
-- SECU-AUDIT-2 (17/12/2026) — migration 1/4 : public.spatial_ref_sys en LECTURE SEULE pour anon et authenticated.
-- Gravité : CRITIQUE (voir docs/mon-petit-promoteur/SECU-AUDIT-2.md, point C1).
--
-- Constat (production relue le 17/12/2026, lecture seule) :
--   · public.spatial_ref_sys (table des systèmes de coordonnées de PostGIS, 8 500 lignes, dont 2154 = Lambert-93,
--     4326 = GPS, 3857) n'a PAS de RLS et appartient à supabase_admin : on ne peut ni activer la RLS ni retirer
--     les droits (accordés par supabase_admin, sans option de transmission pour postgres) ;
--   · anon ET authenticated y ont INSERT, UPDATE, DELETE, TRUNCATE (relacl : anon=arwdDxtm/supabase_admin) ;
--   · la table est dans le schéma public, donc exposée par l'API REST : n'importe qui, avec la clé publique du site,
--     peut envoyer `DELETE /rest/v1/spatial_ref_sys?srid=eq.2154` ou réécrire `proj4text` → 10 fonctions SQL qui
--     appellent ST_Transform (dont get_parcelle_for_point, get_plu_engine_parcelle, get_plu_rules_for_geom_v1)
--     cassent ou, pire, calculent FAUX sans erreur.
-- Correction : postgres a le droit TRIGGER sur la table (relacl : postgres=arwdDxtm) → on pose deux déclencheurs
--   (ligne : INSERT / UPDATE / DELETE ; instruction : TRUNCATE) qui REFUSENT (42501) toute écriture quand le rôle
--   courant est anon ou authenticated. La lecture n'est pas touchée ; postgres, service_role et supabase_admin
--   (mises à jour de PostGIS) écrivent comme avant.
-- Ce qui ne change pas : l'alerte « rls_disabled_in_public » restera affichée par le conseiller (il ne voit pas les
--   déclencheurs) ; c'est attendu.
-- Forme : UN SEUL bloc DO (gardes, changements, contrôle final et sonde dans la même transaction : la moindre
--   exception annule TOUT). lock_timeout 5 s (CREATE TRIGGER prend un verrou bref sur la table).
-- Vérification : 20261218090000_secu_audit_2_spatial_ref_sys.verification.sql (AVANT puis APRÈS).
-- Retour arrière : 20261218090000_secu_audit_2_spatial_ref_sys_rollback.sql. ATTENTION : postgres peut CRÉER un
--   déclencheur sur cette table (droit TRIGGER) mais PAS le SUPPRIMER (réservé au propriétaire supabase_admin, vérifié
--   au banc) : le retour arrière NEUTRALISE la fonction (elle laisse tout passer) ; les 2 déclencheurs restent, inertes.
--   Cette migration peut ensuite être rejouée : elle réactive la fonction.
-- Application : éditeur SQL de Supabase, UNE fois (jamais `supabase db push`).
-- =============================================================================

do $do$
declare
  v_err   text := '';
  v_n     int;
  v_depart text;
begin
  perform set_config('lock_timeout', '5s', true);
  perform set_config('statement_timeout', '60s', true);

  -- ── 0. Gardes ─────────────────────────────────────────────────────────────────────────────────────
  if to_regclass('public.spatial_ref_sys') is null then
    raise exception 'SECU-AUDIT-2/1 : public.spatial_ref_sys absente. Rien n''est fait.';
  end if;
  -- Deux départs possibles : (a) aucun déclencheur (première fois) ; (b) les 2 déclencheurs posés par une première
  -- application puis « neutralisés » par le retour arrière (postgres ne peut PAS supprimer un déclencheur d'une table
  -- dont il n'est pas propriétaire : le retour arrière rend la fonction inopérante, voir _rollback.sql).
  select count(*) into v_n from pg_trigger where tgrelid = 'public.spatial_ref_sys'::regclass and not tgisinternal;
  if v_n = 0 then
    if to_regprocedure('public._spatial_ref_sys_lecture_seule()') is not null then
      raise exception 'SECU-AUDIT-2/1 : la fonction _spatial_ref_sys_lecture_seule existe sans déclencheur (état inconnu). Rien n''est fait.';
    end if;
    v_depart := 'neuf';
  elsif v_n = 2
        and (select count(*) from pg_trigger where tgrelid = 'public.spatial_ref_sys'::regclass and not tgisinternal
              and tgname in ('spatial_ref_sys_lecture_seule_ligne', 'spatial_ref_sys_lecture_seule_truncate')) = 2
        and to_regprocedure('public._spatial_ref_sys_lecture_seule()') is not null
        and (select prosrc from pg_proc where oid = to_regprocedure('public._spatial_ref_sys_lecture_seule()')) like '%SECU-AUDIT-2 : NEUTRE%' then
    v_depart := 'neutralisee';
  else
    raise exception 'SECU-AUDIT-2/1 : spatial_ref_sys a déjà % déclencheur(s) et la fonction n''est pas « neutralisée » (déjà appliquée ?). Rien n''est fait.', v_n;
  end if;
  if not has_table_privilege(current_user, 'public.spatial_ref_sys', 'TRIGGER') then
    raise exception 'SECU-AUDIT-2/1 : le rôle courant (%) n''a pas le droit TRIGGER sur spatial_ref_sys. Rien n''est fait.', current_user;
  end if;
  if not (has_table_privilege('anon', 'public.spatial_ref_sys', 'DELETE')
          or has_table_privilege('authenticated', 'public.spatial_ref_sys', 'DELETE')) then
    raise notice 'SECU-AUDIT-2/1 : anon / authenticated n''ont plus DELETE (corrigé ailleurs ?) ; les déclencheurs sont posés quand même.';
  end if;

  -- ── 1. Changements ──────────────────────────────────────────────────────────────────────────────
  create or replace function public._spatial_ref_sys_lecture_seule()
    returns trigger
    language plpgsql
    set search_path = ''
  as $f$
  begin
    -- SECU-AUDIT-2 : ACTIF — l'API (rôles anon / authenticated) ne doit jamais écrire dans la table des projections.
    if current_user in ('anon', 'authenticated') then
      raise exception 'spatial_ref_sys est en lecture seule pour %', current_user using errcode = '42501';
    end if;
    if tg_level = 'STATEMENT' then return null; end if;
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end;
  $f$;
  comment on function public._spatial_ref_sys_lecture_seule() is
    'SECU-AUDIT-2 (17/12/2026) : refuse toute écriture dans public.spatial_ref_sys pour anon et authenticated.';
  -- Une fonction de déclencheur ne s'appelle pas directement ; on retire quand même EXECUTE (droits par défaut).
  revoke all on function public._spatial_ref_sys_lecture_seule() from public, anon, authenticated;

  if v_depart = 'neuf' then
    create trigger spatial_ref_sys_lecture_seule_ligne
      before insert or update or delete on public.spatial_ref_sys
      for each row execute function public._spatial_ref_sys_lecture_seule();
    create trigger spatial_ref_sys_lecture_seule_truncate
      before truncate on public.spatial_ref_sys
      for each statement execute function public._spatial_ref_sys_lecture_seule();
  end if;

  -- ── 2. Contrôle final ───────────────────────────────────────────────────────────────────────────
  select count(*) into v_n from pg_trigger
   where tgrelid = 'public.spatial_ref_sys'::regclass and not tgisinternal and tgenabled = 'O'
     and tgfoid = 'public._spatial_ref_sys_lecture_seule()'::regprocedure;
  if v_n <> 2 then
    raise exception 'SECU-AUDIT-2/1 : % déclencheur(s) actif(s) au lieu de 2. Tout est annulé.', v_n;
  end if;

  -- Sonde (rôles simulés comme PostgREST) : une écriture inoffensive doit être REFUSÉE. Si elle passait, l'exception
  -- finale annulerait tout (y compris l'écriture). Aucune ligne n'est supprimée, même en cas d'échec.
  if pg_has_role(current_user, 'anon', 'MEMBER') and pg_has_role(current_user, 'authenticated', 'MEMBER') then
    perform set_config('role', 'anon', true);
    begin
      update public.spatial_ref_sys set srid = srid where srid = 4326;
      v_err := v_err || 'anon peut MODIFIER ; ';
    exception when insufficient_privilege then null;
    end;
    begin
      insert into public.spatial_ref_sys (srid, auth_name, auth_srid, srtext, proj4text)
      values (998997, 'SONDE', 998997, null, null);
      v_err := v_err || 'anon peut AJOUTER ; ';
    exception when insufficient_privilege then null;
    end;
    select count(*) into v_n from public.spatial_ref_sys where srid in (2154, 4326);
    if v_n <> 2 then v_err := v_err || format('anon lit %s ligne(s) sur 2 ; ', v_n); end if;
    perform set_config('role', 'authenticated', true);
    begin
      update public.spatial_ref_sys set srid = srid where srid = 2154;
      v_err := v_err || 'authenticated peut MODIFIER ; ';
    exception when insufficient_privilege then null;
    end;
    perform set_config('role', 'none', true);
  else
    raise notice 'SECU-AUDIT-2/1 : sonde sautée (le rôle courant ne peut pas prendre anon / authenticated).';
  end if;
  if v_err <> '' then
    raise exception 'SECU-AUDIT-2/1 : droits effectifs inattendus : %. Tout est annulé.', v_err;
  end if;

  raise notice 'SECU-AUDIT-2/1 : spatial_ref_sys en lecture seule pour anon et authenticated (2 déclencheurs, départ : %). Lecture inchangée.', v_depart;
end;
$do$;
