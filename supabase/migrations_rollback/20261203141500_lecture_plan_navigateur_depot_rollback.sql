-- Retour arrière de 20261203141500_lecture_plan_navigateur_depot.sql : règle de dépôt de
-- 20261201120500_import_plans_pieces_jointes.sql (sans les résultats de lecture du navigateur). Les résultats déjà
-- déposés restent lisibles par leur propriétaire (aucune suppression) ; les nouveaux dépôts échouent (voie d'avant).
begin;
drop policy if exists copilot_pj_depot_proprietaire on storage.objects;
create policy copilot_pj_depot_proprietaire on storage.objects
  for insert to authenticated
  with check (bucket_id = 'copilot-pieces-jointes'
              and array_length(storage.foldername(name), 1) = 2
              and (storage.foldername(name))[1] = (select auth.uid())::text
              and ((storage.foldername(name))[2] ~ '^brouillon-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                   or exists (select 1 from public.copilot_conversations c
                               where c.id::text = (storage.foldername(name))[2]
                                 and c.user_id = (select auth.uid())))
              and storage.filename(name) ~ '^[0-9]{8}-[0-9]{6}-[a-z0-9._-]{1,120}(\.(png|jpe?g|gif|webp|dxf|dwg)|\.pdf(\.texte\.json)?)$'
              and position('..' in name) = 0);
commit;
