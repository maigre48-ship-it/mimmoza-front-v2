-- =============================================================================
-- 20261203141500_lecture_plan_navigateur_depot.sql — LECTURE-REPONSES-1 (03/12/2026)
-- -----------------------------------------------------------------------------
-- CALCULS-NAVIGATEUR-1 dépose le RÉSULTAT d'un plan lu dans le navigateur à côté de la pièce jointe :
--     <uid>/<conversation>/<horodatage>-<nom>.pdf.lecture-plan.json   (ou .dxf.lecture-plan.json)
-- La règle de dépôt du bucket (20261201120500_import_plans_pieces_jointes.sql) n'accepte que .png/.jpg/.gif/.webp/
-- .dxf/.dwg/.pdf/.pdf.texte.json : ce dépôt était REFUSÉ (le site disait « résultat non envoyé » et le plan partait au
-- service moteur). Cette migration ajoute SEULEMENT ces deux suffixes ; le reste de la règle est IDENTIQUE (dossier =
-- uid, 2e segment = brouillon ou conversation de l'utilisateur, horodatage, pas de « .. »). Type application/json déjà
-- accepté par le bucket. Le remplacement d'un résultat (relecture avec les réponses) se fait par suppression (règle
-- copilot_pj_suppression_proprietaire, existante) puis dépôt : aucune règle UPDATE n'est ajoutée.
-- Le résultat n'est jamais cru sur parole : import-plans-v1 le revalide (contrat _shared/plansNavigateur/contrat.ts).
-- Idempotent. Retour arrière : supabase/migrations_rollback/20261203141500_lecture_plan_navigateur_depot_rollback.sql.
-- À appliquer (éditeur SQL) AVANT d'allumer VITE_MPP_LECTURE_REPONSES ; sans elle rien ne casse (voie d'avant).
-- =============================================================================
begin;

drop policy if exists copilot_pj_depot_proprietaire on storage.objects;
create policy copilot_pj_depot_proprietaire on storage.objects
  for insert to authenticated
  with check (bucket_id = 'copilot-pieces-jointes'
              and array_length(storage.foldername(name), 1) = 2
              and (storage.foldername(name))[1] = (select auth.uid())::text
              -- 2e segment : brouillon (conversation pas encore créée) ou conversation DE l'utilisateur.
              and ((storage.foldername(name))[2] ~ '^brouillon-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                   or exists (select 1 from public.copilot_conversations c
                               where c.id::text = (storage.foldername(name))[2]
                                 and c.user_id = (select auth.uid())))
              and storage.filename(name) ~ '^[0-9]{8}-[0-9]{6}-[a-z0-9._-]{1,120}(\.(png|jpe?g|gif|webp|dxf|dwg)|\.pdf(\.texte\.json)?|\.(pdf|dxf)\.lecture-plan\.json)$'
              and position('..' in name) = 0);

commit;
