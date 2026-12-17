-- MENAGE-3 (17/12/2026) — vérification de 20261217100100_menage3_index_cles_etrangeres.sql. LECTURE SEULE.
-- AVANT : 0 ligne. APRÈS : 3 lignes, valide = true.
select c.relname as index, i.indrelid::regclass as table_, i.indisvalid as valide,
       pg_size_pretty(pg_relation_size(c.oid)) as taille
  from pg_index i join pg_class c on c.oid = i.indexrelid
 where c.relnamespace = 'public'::regnamespace
   and c.relname in ('mobility_stops_dataset_id_idx', 'copilot_tool_calls_message_id_idx', 'copilot_tool_calls_user_id_idx')
 order by 1;

-- Les clés étrangères concernées (toujours 3 lignes, avant comme après).
select conname, conrelid::regclass as table_ from pg_constraint
 where conname in ('mobility_stops_dataset_id_fkey', 'copilot_tool_calls_message_id_fkey', 'copilot_tool_calls_user_id_fkey')
 order by 1;
