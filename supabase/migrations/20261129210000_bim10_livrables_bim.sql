-- BIM-10 (29/11/2026) — LIVRABLES BIM CONSERVÉS : maquette IFC, DPGF / chiffrage Excel, dossier de plans (PDF, DXF)
-- reçus du Studio dans le chat Mimmoza, gardés par projet / conversation et re-téléchargeables (liens signés à la demande).
-- Bucket PRIVÉ, 100 Mo par fichier ; chemins `<auth.uid()>/bim/<conversation>/<version>/<fichier>` ;
-- mêmes règles que `studio-transfert` : chacun ne voit, n'ajoute, ne remplace et ne supprime que <auth.uid()>/…
-- NON APPLIQUÉE par l'agent BIM-10. Rejouable.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('bim-livrables', 'bim-livrables', false, 104857600, array[
  'application/x-step', 'model/ifc', 'application/octet-stream',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.ms-excel',
  'application/pdf', 'application/dxf', 'image/vnd.dxf', 'image/svg+xml'
])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "bim_livrables_select_proprietaire" on storage.objects;
create policy "bim_livrables_select_proprietaire" on storage.objects for select to authenticated
  using (bucket_id = 'bim-livrables' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "bim_livrables_insert_proprietaire" on storage.objects;
create policy "bim_livrables_insert_proprietaire" on storage.objects for insert to authenticated
  with check (bucket_id = 'bim-livrables' and (storage.foldername(name))[1] = auth.uid()::text);

-- upsert (même version déposée deux fois) : mise à jour de SES objets seulement.
drop policy if exists "bim_livrables_update_proprietaire" on storage.objects;
create policy "bim_livrables_update_proprietaire" on storage.objects for update to authenticated
  using (bucket_id = 'bim-livrables' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'bim-livrables' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "bim_livrables_delete_proprietaire" on storage.objects;
create policy "bim_livrables_delete_proprietaire" on storage.objects for delete to authenticated
  using (bucket_id = 'bim-livrables' and (storage.foldername(name))[1] = auth.uid()::text);
