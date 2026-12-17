-- =============================================================================
-- GRILLE-K-1 — RETOUR ARRIÈRE de 20261217190000_grille_2026_12_k_m12b_m07.sql : réactive la grille qui était active
-- avant 2026-12-k (2026-12-i, ou 2026-12-j si Albé l'avait publiée), lue dans billing_grille_journal.
-- -----------------------------------------------------------------------------
-- UN SEUL bloc DO (éditeur SQL de Supabase). Équivalent : Administration › Tarifs › Historique des grilles › « Réactiver »
-- sur la grille précédente (même effet, mêmes contrôles). Le code GRILLE-K-1 accepte les deux structures : AUCUN
-- redéploiement n'est nécessaire.
-- · ne fait rien (erreur, rien de modifié) si 2026-12-k n'est pas la grille ACTIVE (une publication d'administration
--   faite après 2026-12-k porte déjà la dépendance M07 : la réactiver, ou réactiver i / j, se fait depuis Tarifs) ;
-- · 2026-12-k reste en base, INACTIVE (grille publiée = figée ; le journal y renvoie) ;
-- · packs de jetons recopiés dans credit_packs, ligne « reactivation » au journal (comme billing_reactiver_grille).
-- Aucun solde, aucune transaction, aucune mission modifiés. Si M12b avait été ouvert entre-temps dans une grille
-- dérivée de k, il redevient « bientôt » (c'est l'état de la grille réactivée).
-- =============================================================================

do $$
declare
  c_version    constant text := '2026-12-k';
  v_active     text;
  v_precedente text;
begin
  perform set_config('lock_timeout', '5s', true);
  perform 1 from public.billing_catalogue_versions for update;
  select version_grille into v_active from public.billing_catalogue_versions where active;
  if v_active is distinct from c_version then
    raise exception 'GRILLE_K (retour) : la grille active est %, pas % : rien n''est fait (réactiver depuis Administration › Tarifs).', coalesce(v_active, 'aucune'), c_version;
  end if;
  select version_precedente into v_precedente from public.billing_grille_journal
   where version_grille = c_version and action = 'publication' order by id desc limit 1;
  if v_precedente is null or not exists (select 1 from public.billing_catalogue_versions where version_grille = v_precedente) then
    raise exception 'GRILLE_K (retour) : grille précédente introuvable dans le journal : rien n''est fait.';
  end if;

  update public.billing_catalogue_versions set active = false where active and version_grille <> v_precedente;
  update public.billing_catalogue_versions set active = true where version_grille = v_precedente and not active;
  update public.credit_packs cp
     set name = c.libelle, credits = c.jetons_credites, price_eur = c.prix_ht_eur, version_grille = v_precedente
    from public.billing_catalogue c
   where c.version_grille = v_precedente and c.genre = 'pack_jetons' and cp.code = c.code;
  insert into public.billing_grille_journal (version_grille, action, version_precedente, auteur, changements)
  values (v_precedente, 'reactivation', c_version, null, '[]'::jsonb);

  if (select version_grille from public.billing_catalogue_versions where active) is distinct from v_precedente then
    raise exception 'GRILLE_K (retour) : % n''est pas active : rien n''est fait.', v_precedente;
  end if;
  raise notice 'GRILLE_K (retour) : % réactivée ; % conservée inactive.', v_precedente, c_version;
end $$;
