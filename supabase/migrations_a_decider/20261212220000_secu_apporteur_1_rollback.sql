-- =============================================================================
-- SECU-APPORTEUR-1 — RETOUR ARRIÈRE COMPLET (étapes 1 et 2) — remet EXACTEMENT l'état relevé le 12/12/2026.
-- ⚠️ Ceci ROUVRE la faille (lecture des coordonnées des deals déposés, prise en charge gratuite,
--    déverrouillage de projet gratuit). À n'utiliser qu'en cas de panne des parcours apporteur/promoteur.
--
-- ORDRE : si le site de la branche secu-apporteur-1 est en ligne, REMETTRE D'ABORD le site 1333ad25
-- (il n'appelle pas les fonctions supprimées ci-dessous), PUIS lancer ce fichier.
-- Variante douce (site nouveau gardé en ligne, seule l'étape 2 annulée) : exécuter uniquement
--   alter policy apporteur_deals_update on public.apporteur_deals
--     using ((auth.uid() = user_id) or (auth.uid() = transmis_a))
--     with check ((auth.uid() = user_id) or (auth.uid() = transmis_a));
--
-- Rejouable : fonctionne que l'étape 2 ait été appliquée ou non. Transaction : tout ou rien.
-- =============================================================================

begin;

-- Politiques de apporteur_deals (définitions d'origine).
alter policy apporteur_deals_select on public.apporteur_deals
  using ((auth.uid() = user_id) or (auth.uid() = transmis_a) or (status = 'depose'::text));

alter policy apporteur_deals_update on public.apporteur_deals
  using ((auth.uid() = user_id) or (auth.uid() = transmis_a) or (status = 'depose'::text))
  with check ((auth.uid() = user_id) or (auth.uid() = transmis_a));

-- Vue du pool : retour à security_invoker=true, sans security_barrier, privilèges d'origine
-- (anon et authenticated : tout sauf TRUNCATE, comme relevé : arwdxtm).
alter view public.v_apporteur_deals_pool set (security_invoker = true);
alter view public.v_apporteur_deals_pool reset (security_barrier);
grant all on public.v_apporteur_deals_pool to anon, authenticated;
revoke truncate on public.v_apporteur_deals_pool from anon, authenticated;

-- project_unlocks : politique d'insertion d'origine.
do $p$
begin
  if not exists (select 1 from pg_policies
                  where schemaname = 'public' and tablename = 'project_unlocks' and policyname = 'own_unlocks_insert') then
    create policy own_unlocks_insert on public.project_unlocks
      for insert to public with check (auth.uid() = user_id);
  end if;
end
$p$;

-- Fonctions ajoutées par l'étape 1.
drop function if exists public.rattacher_etude_apporteur_deal(uuid, text, boolean);
drop function if exists public.refuser_apporteur_deal(uuid);

-- Contrôle : mêmes empreintes que le 12/12/2026, sinon tout est annulé.
do $ctl$
declare v_h text;
begin
  select md5(coalesce(qual, '') || '|' || coalesce(with_check, '')) into v_h from pg_policies
   where schemaname = 'public' and tablename = 'apporteur_deals' and policyname = 'apporteur_deals_select';
  if v_h is distinct from '5bd62a3a8ee6d159b2be5145f7336de4' then raise exception 'Retour arrière : select %', v_h; end if;
  select md5(coalesce(qual, '') || '|' || coalesce(with_check, '')) into v_h from pg_policies
   where schemaname = 'public' and tablename = 'apporteur_deals' and policyname = 'apporteur_deals_update';
  if v_h is distinct from '0ed66a1d329f8d94cd0af47373a2be6c' then raise exception 'Retour arrière : update %', v_h; end if;
  select md5(coalesce(qual, '') || '|' || coalesce(with_check, '')) into v_h from pg_policies
   where schemaname = 'public' and tablename = 'project_unlocks' and policyname = 'own_unlocks_insert';
  if v_h is distinct from '2c7f900abd70a246e4fe36e8ce69bc85' then raise exception 'Retour arrière : own_unlocks_insert %', v_h; end if;
  if (select reloptions from pg_class where oid = 'public.v_apporteur_deals_pool'::regclass)
     is distinct from array['security_invoker=true'] then
    raise exception 'Retour arrière : options de la vue inattendues';
  end if;
end
$ctl$;

commit;
