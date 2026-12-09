-- INSEE-POP-1 — Retour arrière de l'alimentation de evolution_population_5y (éditeur SQL, une fois, rejouable).
-- Remet la colonne à NULL sur TOUTES les lignes : c'est l'état exact d'avant (vérifié le 08/12/2026 : 0 valeur sur
-- 34 930 lignes ; la mise à jour générée refuse d'ailleurs de s'exécuter si la colonne n'est pas vide).
-- Limite : le déclencheur trg_insee_socioeco_updated_at remet updated_at à l'heure du retour arrière (colonne
-- d'horodatage technique, lue par aucune étude ; la vue v_insee_socioeco_communes_latest ne s'en sert qu'en
-- départage d'une clé déjà unique).
begin;
set local lock_timeout = '5s';
update public.insee_socioeco_communes
   set evolution_population_5y = null
 where evolution_population_5y is not null;
commit;

-- Contrôle : renseignees doit valoir 0.
select count(*) as lignes, count(evolution_population_5y) as renseignees from public.insee_socioeco_communes;
