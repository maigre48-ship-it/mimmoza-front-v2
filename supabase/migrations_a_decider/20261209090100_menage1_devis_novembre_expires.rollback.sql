-- MENAGE-1 — Retour arrière de 20261209090100_menage1_devis_novembre_expires.sql (éditeur SQL, une fois).
-- Remet en 'devis' les missions closes par MENAGE-1 (reconnues à leur message exact), efface erreur et termine_le,
-- et retire les 5 lignes d'historique job_evenements ajoutées par la migration.
-- Le déclencheur agent_missions_a_proteger refuse toute sortie d'un statut final (« Mission déjà close ») : il est
-- suspendu le temps de cette transaction, avec agent_missions_d_evenements (pour ne pas créer d'historique
-- annulee → devis), puis réactivé. Effet résiduel : maj_le garde la date du nettoyage.
-- Aucun jeton, aucune réservation, aucune transaction n'est touché. Sans ligne marquée : ne fait rien.
begin;
set local lock_timeout = '5s';

do $$
declare
  c_marque constant text := 'Ce devis a expiré (plus de 24 h) sans être lancé : clos par le nettoyage MENAGE-1 du 09/12/2026.';
  n integer;
begin
  select count(*) into n from public.agent_missions where statut = 'annulee' and erreur = c_marque;
  if n = 0 then
    raise notice 'MENAGE-1 retour : aucune mission marquée, rien à faire.';
    return;
  end if;

  alter table public.agent_missions disable trigger agent_missions_a_proteger;
  alter table public.agent_missions disable trigger agent_missions_d_evenements;
  update public.agent_missions
     set statut = 'devis', erreur = null, termine_le = null
   where statut = 'annulee' and erreur = c_marque and reservation_id is null;
  get diagnostics n = row_count;
  alter table public.agent_missions enable trigger agent_missions_a_proteger;
  alter table public.agent_missions enable trigger agent_missions_d_evenements;

  -- job_evenements_figer autorise la suppression au rôle postgres (éditeur SQL).
  delete from public.job_evenements
   where job_type = 'mission' and de = 'devis' and vers = 'annulee' and message = c_marque;

  raise notice 'MENAGE-1 retour : % mission(s) remise(s) en devis.', n;
end $$;

commit;
