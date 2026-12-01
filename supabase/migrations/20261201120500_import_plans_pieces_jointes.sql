-- =============================================================================
-- 20261201120500_import_plans_pieces_jointes.sql (renommée à l’intégration 3 : 20261201120000 était aussi pris par mc0_catalogue_facturation) — Intégration MPP 2 (import de plans)
-- -----------------------------------------------------------------------------
-- Les plans de CAO joints au chat (DXF, DWG) sont déposés dans le bucket privé copilot-pieces-jointes, puis lus par
-- l'Edge import-plans-v1 (outil analyser_plan) sous le JWT de l'utilisateur. Jamais transmis au modèle de langage.
--   1. bucket : types image/vnd.dxf et image/vnd.dwg acceptés (taille par fichier inchangée : 50 Mo) ;
--   2. politique de dépôt : extensions .dxf et .dwg acceptées dans le nom ; le reste de la règle est IDENTIQUE
--      (dossier = uid, 2e segment = brouillon ou conversation de l'utilisateur, horodatage, pas de « .. »).
-- La table copilot_pieces_jointes n'est pas modifiée : un plan de CAO n'y est pas enregistré (ce n'est pas un
-- document lu par le modèle). Idempotent. Retour arrière : migrations_rollback/20261201120000_…_rollback.sql.
-- À appliquer AVANT de déployer le front qui dépose les plans (sans elle, le dépôt échoue et le DXF reste lu
-- dans l'onglet seulement, comme avant).
-- =============================================================================
begin;

update storage.buckets
   set allowed_mime_types = array['application/pdf', 'image/png', 'image/jpeg', 'image/gif', 'image/webp', 'application/json',
                                  'image/vnd.dxf', 'image/vnd.dwg']
 where id = 'copilot-pieces-jointes';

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
              and storage.filename(name) ~ '^[0-9]{8}-[0-9]{6}-[a-z0-9._-]{1,120}(\.(png|jpe?g|gif|webp|dxf|dwg)|\.pdf(\.texte\.json)?)$'
              and position('..' in name) = 0);

commit;
