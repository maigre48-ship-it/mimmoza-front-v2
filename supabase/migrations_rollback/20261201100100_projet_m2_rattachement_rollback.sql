-- Retour arrière de 20261201100100_projet_m2_rattachement.sql (APRÈS ceux de M7, M6, M3).
-- Retire les colonnes projet_id AJOUTÉES par M2 (les rattachements faits depuis sont perdus : c'est le
-- « remise à NULL » prévu). agent_memoire_projet.projet_id et agent_missions.projet_id existaient avant :
-- seuls leur index et leur trigger M2 sont retirés. studio_temoins.projet_id (texte) n'est pas touchée.
begin;
do $$
declare t record;
begin
  for t in
    select * from (values
      ('copilot_conversations', 'projet_id', true), ('agent_conceptions', 'projet_id', true),
      ('studio_preparations', 'projet_id', true), ('studio_jobs', 'projet_id', true),
      ('studio_temoins', 'projet_core_id', true), ('copilot_studio3d_drafts', 'projet_id', true),
      ('vente_grilles', 'projet_id', true), ('vente_lots', 'projet_id', true),
      ('promoteur_studies', 'projet_id', true),
      ('agent_memoire_projet', 'projet_id', false), ('agent_missions', 'projet_id', false)
    ) as v(tbl, col, ajoutee)
  loop
    if to_regclass('public.' || t.tbl) is null then continue; end if;
    execute format('drop trigger if exists %I on public.%I', t.tbl || '_projet_controle', t.tbl);
    execute format('drop index if exists public.%I', t.tbl || '_' || t.col || '_idx');
    if t.ajoutee then
      execute format('alter table public.%I drop column if exists %I', t.tbl, t.col);
    end if;
  end loop;
end $$;
do $$
declare t text;
begin
  foreach t in array array['studio_jobs', 'studio_preparations', 'studio_temoins'] loop
    if to_regclass('public.' || t) is null then continue; end if;
    execute format('drop index if exists public.%I', t || '_conversation_uuid_idx');
    execute format('alter table public.%I drop column if exists conversation_uuid', t);
  end loop;
end $$;
drop function if exists public._projet_rattachement_controle();
commit;
