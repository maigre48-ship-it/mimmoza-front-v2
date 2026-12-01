-- =============================================================================
-- 20261201150000_moteur_analyse_plans.sql — Intégration MPP 3 (LECTURE-PLANS-2 § 7) : lecture des planches PDF LOURDES
-- par le service moteur (travail « analyser-plan » de la file moteur_jobs).
-- -----------------------------------------------------------------------------
-- ÉCRITE, NON APPLIQUÉE. Prérequis : 20261201130000_moteur_t15_file.sql (file moteur_jobs, comptes exécutants, bail)
-- et 20261201120500_import_plans_pieces_jointes.sql (seau copilot-pieces-jointes ouvert aux plans). Rejouable.
-- Retour arrière : supabase/migrations_rollback/20261201150000_moteur_analyse_plans_rollback.sql.
--
-- Ce qu'elle ajoute : le compte EXÉCUTANT du moteur (jamais la clé service_role) peut LIRE une pièce jointe du chat
-- seulement si TOUT est vrai :
--   · il tient le bail vivant d'un travail « analyser-plan » (statut en_cours, bail non expiré) ;
--   · le chemin figure dans params.pieces_jointes de CE travail ;
--   · le chemin est dans le dossier du propriétaire du travail (<user_id>/…), sans « .. ».
-- Aucune écriture dans ce seau, aucun autre seau, aucune table modifiée. Le travail est créé par l'utilisateur
-- (import-plans-v1 sous son JWT, RPC moteur_job_demander de T1.5) ; le résultat est relu par lui (RLS « propriétaire »).
-- =============================================================================

do $$
begin
  if to_regclass('public.moteur_jobs') is null or to_regprocedure('public.moteur_est_executant()') is null then
    raise exception 'Migration T1.5 (20261201130000_moteur_t15_file.sql) requise avant 20261201150000_moteur_analyse_plans.sql';
  end if;
end $$;

create or replace function public.moteur_bail_piece_jointe(p_nom text)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select public.moteur_est_executant()
     and p_nom is not null and position('..' in p_nom) = 0
     and exists (
       select 1 from public.moteur_jobs j
        where j.statut = 'en_cours'
          and j.executant = auth.uid()
          and j.bail_jusqu_a > now()
          and j.operation = 'analyser-plan'
          and split_part(p_nom, '/', 1) = j.user_id::text
          and jsonb_typeof(j.params -> 'pieces_jointes') = 'array'
          and (j.params -> 'pieces_jointes') ? p_nom);
$$;
revoke all on function public.moteur_bail_piece_jointe(text) from public, anon;
grant execute on function public.moteur_bail_piece_jointe(text) to authenticated;

do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'moteur_lecture_pieces_jointes_bail') then
    create policy moteur_lecture_pieces_jointes_bail on storage.objects for select to authenticated
      using (bucket_id = 'copilot-pieces-jointes' and public.moteur_bail_piece_jointe(name));
  end if;
end $$;

comment on function public.moteur_bail_piece_jointe(text) is
  'MPP intégration 3 : vrai si l''exécutant connecté tient le bail d''un travail analyser-plan dont params.pieces_jointes contient ce chemin (dossier du propriétaire).';
