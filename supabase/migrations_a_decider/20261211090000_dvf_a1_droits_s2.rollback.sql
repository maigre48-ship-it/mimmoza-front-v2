-- =============================================================================
-- DVF-IMPORT-A / M1 — RETOUR ARRIÈRE de 20261211090000_dvf_a1_droits_s2.sql (À DÉCIDER).
-- Rétablit l'état du 10/12/2026 : dvf_2025_s2 sans politique ; anon et authenticated avec INSERT, UPDATE, DELETE sur
-- dvf_2025_s1 et dvf_2025_s2 (TRUNCATE n'est PAS rendu : il avait été retiré par l'intégration 14).
-- Attention : rendre la politique absente rend dvf_2025_s2 illisible pour authenticated (donc la vue dvf ne montre
-- plus le 2e semestre 2025 aux utilisateurs connectés). Les données ne sont pas touchées.
-- =============================================================================
begin;
set local lock_timeout = '5s';

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'dvf_2025_s2' and policyname = 'dvf_2025_s2_read_auth') then
    raise exception 'retour M1 : politique dvf_2025_s2_read_auth absente (M1 non appliquée ?)';
  end if;
end $$;

drop policy dvf_2025_s2_read_auth on public.dvf_2025_s2;
grant insert, update, delete on table public.dvf_2025_s1, public.dvf_2025_s2 to anon, authenticated;

do $$
begin
  if exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'dvf_2025_s2') then
    raise exception 'retour M1 : dvf_2025_s2 a encore une politique';
  end if;
  if not has_table_privilege('anon', 'public.dvf_2025_s1', 'INSERT,UPDATE,DELETE')
     or not has_table_privilege('authenticated', 'public.dvf_2025_s2', 'INSERT') then
    raise exception 'retour M1 : droits non rétablis';
  end if;
  raise notice 'retour M1 OK : état du 10/12/2026 rétabli';
end $$;

commit;
