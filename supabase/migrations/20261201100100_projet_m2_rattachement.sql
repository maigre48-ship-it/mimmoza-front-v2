-- =============================================================================
-- M2 — Rattachement de l'existant au projet : colonnes `projet_id` (T1.1, équipe A)
-- -----------------------------------------------------------------------------
-- Voir audit/CANDIDATS-PROJECT-CORE.md (M2) et ARCHITECTURE_CIBLE.md § 3.8.
--
-- Schéma réel lu le 01/12/2026 :
--   • agent_missions.projet_id     : existe déjà (uuid, FK projects ON DELETE SET NULL), NULL partout ;
--   • agent_memoire_projet.projet_id : existe déjà (uuid, FK projects ON DELETE CASCADE), NULL partout ;
--   • studio_temoins.projet_id     : existe déjà mais en TEXTE (identifiant local du Studio, 3 lignes,
--     aucune n'est un uuid). On NE la touche PAS : la clé du Project Core s'y appelle `projet_core_id`.
--   • conversation_id est en TEXTE dans studio_jobs, studio_preparations, studio_temoins : on ne le
--     convertit pas (risque pour le worker). Une colonne GÉNÉRÉE `conversation_uuid` en donne la forme
--     uuid quand le texte en est un, sinon NULL.
--
-- AJOUTS SEULEMENT : colonnes NULLABLES, sans valeur par défaut, aucune donnée modifiée (la reprise des
-- données est la tâche T1.10, exécutée en production seulement sur accord [D-6]). Rejouable.
--
-- Contrôle d'appartenance : un trigger refuse de rattacher une ligne à un projet qui n'appartient pas au
-- propriétaire de la ligne (sinon un utilisateur pourrait accrocher ses lignes au projet d'un autre et
-- polluer ses vues). Il ne s'exécute que si la colonne change (INSERT avec valeur, ou UPDATE de la
-- colonne) : les écritures actuelles, qui ne la renseignent pas, ne paient rien.
-- =============================================================================

-- ── 1. Fonction de contrôle (générique, nom de colonne en argument) ──────────
create or replace function public._projet_rattachement_controle()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_col    text := coalesce(tg_argv[0], 'projet_id');
  v_projet uuid;
  v_ancien uuid;
  v_user   uuid;
begin
  v_projet := nullif(to_jsonb(new) ->> v_col, '')::uuid;
  if v_projet is null then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    v_ancien := nullif(to_jsonb(old) ->> v_col, '')::uuid;
    if v_ancien is not distinct from v_projet then
      return new;
    end if;
  end if;
  v_user := nullif(to_jsonb(new) ->> 'user_id', '')::uuid;
  if v_user is null
     or not exists (select 1 from public.projects p where p.id = v_projet and p.user_id = v_user) then
    raise exception 'Projet introuvable pour ce propriétaire.'
      using errcode = '42501', hint = 'projet_rattachement_refuse';
  end if;
  return new;
end;
$$;

revoke all on function public._projet_rattachement_controle() from public, anon, authenticated;

-- ── 2. Colonnes, index et triggers ──────────────────────────────────────────
do $$
declare
  t record;
begin
  for t in
    select * from (values
      ('copilot_conversations',   'projet_id'),
      ('agent_conceptions',       'projet_id'),
      ('studio_preparations',     'projet_id'),
      ('studio_jobs',             'projet_id'),
      ('studio_temoins',          'projet_core_id'),
      ('copilot_studio3d_drafts', 'projet_id'),
      ('vente_grilles',           'projet_id'),
      ('vente_lots',              'projet_id'),
      ('promoteur_studies',       'projet_id'),
      ('agent_memoire_projet',    'projet_id'),   -- existe déjà : seulement index + trigger
      ('agent_missions',          'projet_id')    -- existe déjà : seulement index + trigger
    ) as v(tbl, col)
  loop
    if to_regclass('public.' || t.tbl) is null then
      raise notice 'M2 : table % absente, ignorée', t.tbl;
      continue;
    end if;
    if not exists (select 1 from information_schema.columns
                    where table_schema = 'public' and table_name = t.tbl and column_name = t.col) then
      execute format('alter table public.%I add column %I uuid references public.projects(id) on delete set null',
                     t.tbl, t.col);
    end if;
    execute format('create index if not exists %I on public.%I (%I) where %I is not null',
                   t.tbl || '_' || t.col || '_idx', t.tbl, t.col, t.col);
    if not exists (select 1 from pg_trigger where tgname = t.tbl || '_projet_controle'
                     and tgrelid = ('public.' || t.tbl)::regclass) then
      execute format('create trigger %I before insert or update of %I on public.%I '
                     'for each row execute function public._projet_rattachement_controle(%L)',
                     t.tbl || '_projet_controle', t.col, t.tbl, t.col);
    end if;
  end loop;
end $$;

-- ── 3. conversation_uuid générée (tables où conversation_id est du texte) ───
do $$
declare
  t text;
begin
  foreach t in array array['studio_jobs', 'studio_preparations', 'studio_temoins'] loop
    if to_regclass('public.' || t) is null then continue; end if;
    if not exists (select 1 from information_schema.columns
                    where table_schema = 'public' and table_name = t and column_name = 'conversation_uuid') then
      execute format(
        'alter table public.%I add column conversation_uuid uuid generated always as ('
        'case when conversation_id ~* ''^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'' '
        'then conversation_id::uuid end) stored', t);
    end if;
    execute format('create index if not exists %I on public.%I (conversation_uuid) where conversation_uuid is not null',
                   t || '_conversation_uuid_idx', t);
  end loop;
end $$;

comment on column public.studio_temoins.projet_core_id is
  'Projet du Project Core (M2). Ne pas confondre avec projet_id (texte, identifiant local du Studio).';
