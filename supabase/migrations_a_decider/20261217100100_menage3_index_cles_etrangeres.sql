-- [APPLIQUÉE EN PRODUCTION] le 17/12/2026 (MENAGE-3, MEP 50, par l'éditeur SQL). NE PAS RÉAPPLIQUER.
-- Absente de supabase_migrations.schema_migrations ; laissée volontairement hors de supabase/migrations.
-- Registre : docs/mon-petit-promoteur/MIGRATIONS-APPLIQUEES.md (MEP 50). Jamais de db push.
-- =============================================================================
-- MENAGE-3 (17/12/2026) — À DÉCIDER PAR ALBÉ. NON APPLIQUÉE.
-- 3 index sur des clés étrangères non indexées (conseiller Supabase « Unindexed foreign keys », 61 alertes INFO).
-- -----------------------------------------------------------------------------
-- Application : éditeur SQL de Supabase uniquement, UNE fois (jamais `supabase db push`).
-- Vérification : 20261217100100_menage3_index_cles_etrangeres.verification.sql (AVANT puis APRÈS).
-- Retour arrière : 20261217100100_menage3_index_cles_etrangeres_rollback.sql (supprime les 3 index).
--
-- Pourquoi ces 3 seulement (relevé du 17/12/2026, lecture seule) : la base est petite ; sur les 61 clés étrangères sans
-- index, 55 portent sur des tables de moins de 50 lignes (aucun gain mesurable). Restent celles où un index sert :
--   · mobility_stops(dataset_id)       59 511 lignes, 29 Mo, 276 000 écritures (ingestion GTFS du lundi, 3 h UTC) :
--     l'index unique existant (stop_id, dataset_id) ne sert pas à chercher « tous les arrêts d'un jeu de données » ;
--   · copilot_tool_calls(message_id)   852 lignes, 217 suppressions de copilot_messages : chaque suppression d'un
--     message parcourt toute la table pour vérifier la clé étrangère ;
--   · copilot_tool_calls(user_id)      même table ; sert à la suppression d'un compte (delete-account-v1).
-- Aucun changement de données ni de droits : le site ne voit rien. Construction : < 1 s (verrou SHARE bref sur
-- mobility_stops : les écritures attendent au plus ce temps ; la lecture n'est pas bloquée).
-- Pas de CREATE INDEX CONCURRENTLY : l'éditeur SQL exécute le fichier dans une transaction.
-- =============================================================================

begin;

set local lock_timeout = '5s';
set local statement_timeout = '120s';

-- ── 0. Gardes ────────────────────────────────────────────────────────────────────────────────────────
do $$
declare
  r record;
begin
  for r in
    select * from (values
      ('public.mobility_stops',     'mobility_stops_dataset_id_fkey',     'dataset_id', 'mobility_stops_dataset_id_idx'),
      ('public.copilot_tool_calls', 'copilot_tool_calls_message_id_fkey', 'message_id', 'copilot_tool_calls_message_id_idx'),
      ('public.copilot_tool_calls', 'copilot_tool_calls_user_id_fkey',    'user_id',    'copilot_tool_calls_user_id_idx')
    ) as t(tbl, fk, col, idx)
  loop
    if to_regclass(r.tbl) is null then
      raise exception 'MENAGE-3 : table % absente : rien n''est fait.', r.tbl;
    end if;
    if not exists (select 1 from pg_constraint c
                     join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
                    where c.conrelid = r.tbl::regclass and c.conname = r.fk and c.contype = 'f'
                      and array_length(c.conkey, 1) = 1 and a.attname = r.col) then
      raise exception 'MENAGE-3 : clé étrangère % (%) absente ou différente : rien n''est fait.', r.fk, r.col;
    end if;
    if to_regclass('public.' || r.idx) is not null then
      raise exception 'MENAGE-3 : l''index % existe déjà (migration déjà appliquée ?) : rien n''est fait.', r.idx;
    end if;
    if exists (select 1 from pg_index i
                 join pg_attribute a on a.attrelid = i.indrelid and a.attnum = i.indkey[0]
                where i.indrelid = r.tbl::regclass and a.attname = r.col) then
      raise exception 'MENAGE-3 : un index commençant par %.% existe déjà : rien n''est fait (alerte déjà corrigée ?).', r.tbl, r.col;
    end if;
  end loop;
end;
$$;

-- ── 1. Index ─────────────────────────────────────────────────────────────────────────────────────────
create index mobility_stops_dataset_id_idx     on public.mobility_stops     (dataset_id);
create index copilot_tool_calls_message_id_idx on public.copilot_tool_calls (message_id);
create index copilot_tool_calls_user_id_idx    on public.copilot_tool_calls (user_id);

-- ── 2. Contrôle final : sinon tout est annulé ───────────────────────────────────────────────────────
do $$
begin
  if (select count(*) from pg_index i join pg_class c on c.oid = i.indexrelid
       where c.relname in ('mobility_stops_dataset_id_idx', 'copilot_tool_calls_message_id_idx', 'copilot_tool_calls_user_id_idx')
         and c.relnamespace = 'public'::regnamespace and i.indisvalid) <> 3 then
    raise exception 'MENAGE-3 : les 3 index ne sont pas tous présents et valides : tout est annulé.';
  end if;
end;
$$;

commit;
