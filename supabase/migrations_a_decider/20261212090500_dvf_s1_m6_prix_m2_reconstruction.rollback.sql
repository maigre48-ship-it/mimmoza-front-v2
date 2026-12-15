-- DVF-SUITE-1 / M6 — RETOUR ARRIÈRE de 20261212090500_dvf_s1_m6_prix_m2_reconstruction.sql. Une transaction, < 5 s.
-- · si la bascule (bloc 6) a été faite : la table reconstruite est renommée dvf_prix_m2_reconstruite (GARDÉE) et
--   l'ancienne reprend le nom dvf_prix_m2 avec ses noms d'index / contrainte / politique d'origine ;
-- · si le bloc 7 a été fait : market_cp_features_monthly est remise EXACTEMENT dans son contenu sauvegardé
--   (market_cp_features_monthly_avant_dvf_suite_1, gardée elle aussi) ;
-- · si seuls les blocs 0–5 ont été faits : rien à basculer ; dvf_prix_m2_neuve est simplement renommée
--   dvf_prix_m2_reconstruite (à supprimer à la main plus tard si on n'en veut pas).
-- Aucune table n'est supprimée.
begin;
set local lock_timeout = '10s';
set local statement_timeout = '10min';
do $$
begin
  if to_regclass('public.dvf_prix_m2_reconstruite') is not null then
    raise exception 'DVF-SUITE-1 M6 retour : dvf_prix_m2_reconstruite existe déjà (retour déjà fait ?)';
  end if;

  -- 1. market_cp_features_monthly (bloc 7)
  if to_regclass('public.market_cp_features_monthly_avant_dvf_suite_1') is not null then
    delete from public.market_cp_features_monthly;
    insert into public.market_cp_features_monthly select * from public.market_cp_features_monthly_avant_dvf_suite_1;
    alter table public.market_cp_features_monthly_avant_dvf_suite_1 rename to market_cp_features_monthly_dvf_suite_1_restauree;
  end if;

  -- 2. dvf_prix_m2 (bloc 6)
  if to_regclass('public.dvf_prix_m2_ancienne') is not null then
    alter policy dvf_prix_m2_read_auth on public.dvf_prix_m2 rename to dvf_prix_m2_reconstruite_read_auth;
    alter index public.idx_dvf_prix_m2_dm_cp rename to idx_dvf_prix_m2_reconstruite_dm_cp;
    alter index public.idx_dvf_prix_m2_cp_dm rename to idx_dvf_prix_m2_reconstruite_cp_dm;
    alter table public.dvf_prix_m2 rename constraint dvf_prix_m2_pkey to dvf_prix_m2_reconstruite_pkey;
    alter table public.dvf_prix_m2 rename to dvf_prix_m2_reconstruite;

    alter table public.dvf_prix_m2_ancienne rename to dvf_prix_m2;
    alter table public.dvf_prix_m2 rename constraint dvf_prix_m2_ancienne_pkey to dvf_prix_m2_pkey;
    alter index public.idx_dvf_prix_m2_ancienne_dm_cp rename to idx_dvf_prix_m2_dm_cp;
    alter index public.idx_dvf_prix_m2_ancienne_cp_dm rename to idx_dvf_prix_m2_cp_dm;
    alter policy dvf_prix_m2_ancienne_read_auth on public.dvf_prix_m2 rename to dvf_prix_m2_read_auth;
  elsif to_regclass('public.dvf_prix_m2_neuve') is not null then
    alter policy dvf_prix_m2_neuve_read_auth on public.dvf_prix_m2_neuve rename to dvf_prix_m2_reconstruite_read_auth;
    alter table public.dvf_prix_m2_neuve rename constraint dvf_prix_m2_neuve_pkey to dvf_prix_m2_reconstruite_pkey;
    alter table public.dvf_prix_m2_neuve rename to dvf_prix_m2_reconstruite;
  end if;

  if (select count(*) from public.dvf_prix_m2) <> 381399 or (select max(dm) from public.dvf_prix_m2) <> date '2025-06-30' then
    raise exception 'DVF-SUITE-1 M6 retour : dvf_prix_m2 n''a pas retrouvé son contenu du 12/12/2026';
  end if;
end $$;
commit;
