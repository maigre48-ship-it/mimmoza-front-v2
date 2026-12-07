-- AUDIT-PROD-1 — retour arrière de 20261207150200_audit1_bucket_visites_limite.sql
update storage.buckets set file_size_limit = null where id = 'visites';
