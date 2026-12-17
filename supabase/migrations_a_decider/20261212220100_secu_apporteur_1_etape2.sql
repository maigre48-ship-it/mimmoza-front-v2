-- [APPLIQUÉE EN PRODUCTION] le 14/12/2026 vers 16 h 11 (SECU-APPORTEUR-1 étape 2, mise en production n° 30, par l'éditeur SQL). NE PAS RÉAPPLIQUER.
-- Absente de supabase_migrations.schema_migrations ; laissée volontairement hors de supabase/migrations.
-- Registre : docs/mon-petit-promoteur/MIGRATIONS-APPLIQUEES.md (mise en production n° 30). Jamais de db push.
-- =============================================================================
-- SECU-APPORTEUR-1 — ÉTAPE 2 sur 2 (12/12/2026) — appliquée le 14/12/2026 (marquage MENAGE-3 ci-dessus).
-- Application : éditeur SQL de Supabase uniquement (jamais `supabase db push`).
--
-- PRÉ-REQUIS : étape 1 appliquée (20261212220000_secu_apporteur_1.sql) ET site de la branche
-- secu-apporteur-1 EN LIGNE. Le site 1333ad25 modifie encore la table en direct en tant que
-- destinataire (Dashboard promoteur : rattacher une étude ; Nouvelle opportunité : qualifier) ;
-- le nouveau site passe par rattacher_etude_apporteur_deal / refuser_apporteur_deal.
--
-- Effet : seule la personne qui a déposé le deal (user_id) peut encore le modifier en direct.
-- Le promoteur destinataire (transmis_a) garde la LECTURE de la ligne, mais ne peut plus réécrire
-- prix_vendeur, commission_pct, commission_status, coordonnées de l'apporteur, transmis_a, reserve_par…
-- Retour arrière de cette étape seule : section « ÉTAPE 2 » de 20261212220000_secu_apporteur_1_rollback.sql.
-- =============================================================================

begin;

do $garde$
declare
  v_qual text;
  v_chk  text;
begin
  select qual, with_check into v_qual, v_chk
    from pg_policies
   where schemaname = 'public' and tablename = 'apporteur_deals' and policyname = 'apporteur_deals_update'
     and cmd = 'UPDATE' and roles = '{authenticated}';
  if v_qual is distinct from '((auth.uid() = user_id) OR (auth.uid() = transmis_a))'
     or v_chk is distinct from '((auth.uid() = user_id) OR (auth.uid() = transmis_a))' then
    raise exception 'SECU-APPORTEUR-1 étape 2 : apporteur_deals_update n''est pas dans l''état laissé par l''étape 1 (USING %, CHECK %). Rien n''est appliqué.', v_qual, v_chk;
  end if;

  if to_regprocedure('public.rattacher_etude_apporteur_deal(uuid,text,boolean)') is null
     or to_regprocedure('public.refuser_apporteur_deal(uuid)') is null then
    raise exception 'SECU-APPORTEUR-1 étape 2 : les fonctions de l''étape 1 sont absentes. Rien n''est appliqué.';
  end if;
end
$garde$;

alter policy apporteur_deals_update on public.apporteur_deals
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

commit;
