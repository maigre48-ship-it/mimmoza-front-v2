-- Tests de RLS et de comportement des migrations du Project Core (M1, M2, M3, M6, M7) et de D-3.
--
-- Deux usages :
--   • PostgreSQL local vierge :
--       psql -v ON_ERROR_STOP=1 -f projet_core_stub_supabase.sql
--            -f ../migrations/20261201100000_projet_m1_racine.sql … -f ../migrations/20261201100500_projet_d3_formules.sql
--            -f projet_core.test.sql
--   • Préproduction Supabase, APRÈS application des migrations (éditeur SQL ou psql, rôle postgres).
--     Tout s'exécute dans UNE transaction terminée par ROLLBACK : rien n'est conservé, y compris les
--     comptes synthétiques créés dans auth.users (identifiants aaaaaaaa-… / bbbbbbbb-… / cccccccc-…).
--     NE PAS lancer en production.
-- Chaque vérification lève une exception si elle échoue ; « ok : … » s'affiche sinon.
\set ON_ERROR_STOP 1
begin;

create or replace function pg_temp.verifier(ok boolean, msg text) returns void language plpgsql as
$$ begin if not coalesce(ok, false) then raise exception 'ÉCHEC : %', msg; end if; raise notice 'ok : %', msg; end $$;

create or replace function pg_temp.connecter(u uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(u::text, ''), true);
  perform set_config('request.jwt.claims', case when u is null then '' else json_build_object('sub', u, 'role', 'authenticated')::text end, true);
end $$;

-- Document ProjectGraph minimal (enveloppe v1) — DONNÉES SYNTHÉTIQUES.
create or replace function pg_temp.graphe(p uuid, n int, prev int) returns jsonb language sql as $$
  select jsonb_build_object(
    'format', 'mimmozia.project-graph', 'schemaVersion', '1.0',
    'project', jsonb_build_object('id', p, 'name', 'Projet synthétique', 'createdAt', '2026-12-01T00:00:00Z'),
    'revision', jsonb_build_object('number', n, 'previousNumber', prev, 'createdAt', '2026-12-01T00:00:00Z'))
$$;
create or replace function pg_temp.empreinte(g jsonb) returns text language sql as
  $$ select encode(sha256(convert_to(g::text, 'UTF8')), 'hex') $$;

grant execute on all functions in schema pg_temp to authenticated, service_role;

-- Comptes synthétiques : A, B (utilisateurs), C (admin).
insert into auth.users (id) values
  ('aaaaaaaa-0000-4000-8000-000000000001'), ('bbbbbbbb-0000-4000-8000-000000000002'), ('cccccccc-0000-4000-8000-000000000003')
  on conflict do nothing;
insert into public.admin_users (user_id, is_active) values ('cccccccc-0000-4000-8000-000000000003', true) on conflict do nothing;

create temp table ids (cle text primary key, val uuid);
grant all on ids to authenticated, service_role;

-- ═══ M1 : projets ═══════════════════════════════════════════════════════════
set local role authenticated;
select pg_temp.connecter('aaaaaaaa-0000-4000-8000-000000000001');
insert into public.projects (name, user_id, statut, commune_insee) values ('Projet A (synthétique)', 'bbbbbbbb-0000-4000-8000-000000000002', 'brouillon', '92064');
insert into ids select 'pa', id from public.projects where name = 'Projet A (synthétique)';
select pg_temp.verifier((select user_id = 'aaaaaaaa-0000-4000-8000-000000000001' and created_by = user_id and version_courante_id is null
                           from public.projects where id = (select val from ids where cle = 'pa')),
                        'M1 création : propriétaire forcé à auth.uid() (user_id fourni pour autrui ignoré)');

select pg_temp.connecter('bbbbbbbb-0000-4000-8000-000000000002');
select pg_temp.verifier((select count(*) = 0 from public.projects where id = (select val from ids where cle = 'pa')),
                        'M1 RLS : B ne voit pas le projet de A');
update public.projects set name = 'piraté' where id = (select val from ids where cle = 'pa');
insert into public.projects (name) values ('Projet B (synthétique)');
insert into ids select 'pb', id from public.projects where name = 'Projet B (synthétique)';
reset role;
select pg_temp.verifier((select name = 'Projet A (synthétique)' from public.projects where id = (select val from ids where cle = 'pa')),
                        'M1 RLS : B ne modifie pas le projet de A');
set local role authenticated;

select pg_temp.connecter('aaaaaaaa-0000-4000-8000-000000000001');
update public.projects set user_id = 'bbbbbbbb-0000-4000-8000-000000000002', statut = 'actif' where id = (select val from ids where cle = 'pa');
select pg_temp.verifier((select user_id = 'aaaaaaaa-0000-4000-8000-000000000001' and statut = 'actif'
                           from public.projects where id = (select val from ids where cle = 'pa')),
                        'M1 : le propriétaire ne se transfère pas ; le statut se modifie');
do $$ begin
  begin
    insert into public.projects (name, statut) values ('x', 'nimporte');
    raise exception 'ÉCHEC : statut inconnu accepté';
  exception when check_violation then raise notice 'ok : M1 statut inconnu refusé';
  end;
  begin
    delete from public.projects where id = (select val from ids where cle = 'pa');
    if (select count(*) from public.projects where id = (select val from ids where cle = 'pa')) = 1
      then raise notice 'ok : M1 aucune suppression client (archiver)'; else raise exception 'ÉCHEC : projet supprimé'; end if;
  end;
end $$;

-- ═══ M3 : versions, verrou optimiste, variantes, restauration, jalons ═══════
do $$
declare p uuid := (select val from ids where cle = 'pa'); g jsonb := pg_temp.graphe(p, 1, null);
begin
  insert into public.projet_versions (projet_id, schema_version, graphe, empreinte, origine)
  values (p, '1.0', g, pg_temp.empreinte(g), 'chat');
  insert into ids select 'v1', id from public.projet_versions where projet_id = p and n = 1;
end $$;
select pg_temp.verifier((select version_courante_id = (select val from ids where cle = 'v1') from public.projects where id = (select val from ids where cle = 'pa')),
                        'M3 : la version 1 devient la version courante');

do $$
declare p uuid := (select val from ids where cle = 'pa'); g jsonb := pg_temp.graphe(p, 2, 1);
begin
  insert into public.projet_versions (projet_id, parent_id, schema_version, graphe, empreinte)
  values (p, (select val from ids where cle = 'v1'), '1.0', g, pg_temp.empreinte(g));
  insert into ids select 'v2', id from public.projet_versions where projet_id = p and n = 2;
  -- Deuxième proposition sur le même parent (v1) : refusée.
  begin
    g := pg_temp.graphe(p, 2, 1);
    insert into public.projet_versions (projet_id, parent_id, schema_version, graphe, empreinte)
    values (p, (select val from ids where cle = 'v1'), '1.0', g, pg_temp.empreinte(g));
    raise exception 'ÉCHEC : seconde proposition sur le même parent acceptée';
  exception when serialization_failure then raise notice 'ok : M3 verrou optimiste (40001 projet_version_conflit)';
  end;
  begin
    g := pg_temp.graphe(p, 7, 2);
    insert into public.projet_versions (projet_id, parent_id, schema_version, graphe, empreinte)
    values (p, (select val from ids where cle = 'v2'), '1.0', g, pg_temp.empreinte(g));
    raise exception 'ÉCHEC : revision.number incohérent accepté';
  exception when invalid_parameter_value then raise notice 'ok : M3 revision.number incohérent refusé';
  end;
  begin
    g := pg_temp.graphe((select val from ids where cle = 'pb'), 3, 2);
    insert into public.projet_versions (projet_id, parent_id, schema_version, graphe, empreinte)
    values (p, (select val from ids where cle = 'v2'), '1.0', g, pg_temp.empreinte(g));
    raise exception 'ÉCHEC : document d''un autre projet accepté';
  exception when invalid_parameter_value then raise notice 'ok : M3 project.id ≠ projet_id refusé';
  end;
  begin
    g := pg_temp.graphe(p, 3, 2) || '{"format":"autre"}';
    insert into public.projet_versions (projet_id, parent_id, schema_version, graphe, empreinte)
    values (p, (select val from ids where cle = 'v2'), '1.0', g, pg_temp.empreinte(g));
    raise exception 'ÉCHEC : format inconnu accepté';
  exception when invalid_parameter_value then raise notice 'ok : M3 format inconnu refusé';
  end;
  -- Variante « banque » partant de v1 : n = 3, revision = 2 (lignée v1 → variante), la version courante reste v2.
  g := pg_temp.graphe(p, 2, 1);
  insert into public.projet_versions (projet_id, parent_id, branche, libelle, schema_version, graphe, empreinte)
  values (p, (select val from ids where cle = 'v1'), 'banque', 'Variante banque', '1.0', g, pg_temp.empreinte(g));
  insert into ids select 'v3', id from public.projet_versions where projet_id = p and n = 3;
  -- Restauration de v1 sur la principale : nouvelle version n = 4, parent = tête (v2), revision = 3.
  g := pg_temp.graphe(p, 3, 2);
  insert into public.projet_versions (projet_id, parent_id, restaure_depuis_id, origine, schema_version, graphe, empreinte)
  values (p, (select val from ids where cle = 'v2'), (select val from ids where cle = 'v1'), 'restauration', '1.0', g, pg_temp.empreinte(g));
  insert into ids select 'v4', id from public.projet_versions where projet_id = p and n = 4;
end $$;
select pg_temp.verifier((select version_courante_id = (select val from ids where cle = 'v4') from public.projects where id = (select val from ids where cle = 'pa')),
                        'M3 : variante sans effet sur la version courante ; restauration = nouvelle version courante');
select pg_temp.verifier((select count(*) = 4 from public.projet_versions where projet_id = (select val from ids where cle = 'pa')),
                        'M3 : quatre versions, aucune écrasée');
select pg_temp.verifier((select array_agg(n || ':' || revision || ':' || branche order by n) = array['1:1:principale', '2:2:principale', '3:2:banque', '4:3:principale']
                           from public.projet_versions where projet_id = (select val from ids where cle = 'pa')),
                        'M3 : numéros n globaux, révisions par lignée (R6 du ProjectGraph)');

do $$ begin
  begin
    update public.projet_versions set libelle = 'modifié' where id = (select val from ids where cle = 'v1');
    raise exception 'ÉCHEC : UPDATE client accepté';
  exception when insufficient_privilege then raise notice 'ok : M3 UPDATE refusé au client (privilège)';
  end;
  begin
    delete from public.projet_versions where id = (select val from ids where cle = 'v1');
    raise exception 'ÉCHEC : DELETE client accepté';
  exception when insufficient_privilege then raise notice 'ok : M3 DELETE refusé au client (privilège)';
  end;
end $$;

insert into public.projet_jalons (projet_id, version_id, type, libelle)
values ((select val from ids where cle = 'pa'), (select val from ids where cle = 'v3'), 'presentation', 'Présentée à la banque (synthétique)');
do $$ begin
  begin
    insert into public.projet_jalons (projet_id, version_id, libelle)
    values ((select val from ids where cle = 'pa'), (select val from ids where cle = 'pb'), 'mauvaise version');
    raise exception 'ÉCHEC : jalon sur une version étrangère accepté';
  exception when foreign_key_violation then raise notice 'ok : M3 jalon : la version doit appartenir au projet';
  end;
end $$;

-- B : ni lecture ni écriture sur les versions et jalons de A.
select pg_temp.connecter('bbbbbbbb-0000-4000-8000-000000000002');
select pg_temp.verifier((select count(*) = 0 from public.projet_versions where projet_id = (select val from ids where cle = 'pa'))
                        and (select count(*) = 0 from public.projet_jalons where projet_id = (select val from ids where cle = 'pa')),
                        'M3 RLS : B ne lit ni les versions ni les jalons de A');
do $$
declare p uuid := (select val from ids where cle = 'pa'); g jsonb := pg_temp.graphe(p, 4, 3);
begin
  begin
    insert into public.projet_versions (projet_id, parent_id, schema_version, graphe, empreinte)
    values (p, (select val from ids where cle = 'v4'), '1.0', g, pg_temp.empreinte(g));
    raise exception 'ÉCHEC : B écrit une version dans le projet de A';
  exception when insufficient_privilege or foreign_key_violation then raise notice 'ok : M3 RLS : B n''écrit pas dans le projet de A';
  end;
end $$;

-- Service : UPDATE refusé par trigger même avec la clé de service.
reset role;
do $$ begin
  begin
    update public.projet_versions set libelle = 'x' where id = (select val from ids where cle = 'v1');
    raise exception 'ÉCHEC : UPDATE serveur accepté';
  exception when invalid_parameter_value then raise notice 'ok : M3 insertion seule, même pour le serveur';
  end;
end $$;

-- ═══ M2 : rattachement ══════════════════════════════════════════════════════
set local role authenticated;
select pg_temp.connecter('aaaaaaaa-0000-4000-8000-000000000001');
insert into public.studio_jobs (user_id, conversation_id, type, projet_id, version_id, cle_idempotence, cout_estime_jetons, cout_reel_jetons)
values ('aaaaaaaa-0000-4000-8000-000000000001', '0f0e0d0c-0b0a-4909-8807-060504030201', 'image',
        (select val from ids where cle = 'pa'), (select val from ids where cle = 'v4'), 'image:v4:abcdef12', 12, 999);
insert into ids select 'j1', id from public.studio_jobs where cle_idempotence = 'image:v4:abcdef12';
select pg_temp.verifier((select projet_id is not null and conversation_uuid = '0f0e0d0c-0b0a-4909-8807-060504030201'
                                and cout_reel_jetons is null and cout_estime_jetons = 12 and tentatives = 0
                           from public.studio_jobs where id = (select val from ids where cle = 'j1')),
                        'M2/M6 : job rattaché au projet ; conversation_uuid générée ; coût réel client ignoré');
do $$ begin
  begin
    insert into public.studio_jobs (user_id, type, projet_id) values ('aaaaaaaa-0000-4000-8000-000000000001', 'image', (select val from ids where cle = 'pb'));
    raise exception 'ÉCHEC : rattachement au projet de B accepté';
  exception when insufficient_privilege then raise notice 'ok : M2 rattachement au projet d''autrui refusé';
  end;
  begin
    insert into public.studio_jobs (user_id, type, cle_idempotence) values ('aaaaaaaa-0000-4000-8000-000000000001', 'image', 'image:v4:abcdef12');
    raise exception 'ÉCHEC : doublon de clé d''idempotence accepté';
  exception when unique_violation then raise notice 'ok : M6 idempotence : un seul travail vivant par clé';
  end;
end $$;
insert into public.copilot_conversations (user_id, projet_id) values ('aaaaaaaa-0000-4000-8000-000000000001', (select val from ids where cle = 'pa'));
select pg_temp.verifier(true, 'M2 : conversation rattachée au projet de son propriétaire');

-- M6 : mise à jour client des champs serveur ignorée ; annulation historisée.
update public.studio_jobs set cout_reel_jetons = 1, tentatives = 9, projet_id = null, statut = 'annule'
 where id = (select val from ids where cle = 'j1');
select pg_temp.verifier((select statut = 'annule' and cout_reel_jetons is null and tentatives = 0 and projet_id is not null
                           from public.studio_jobs where id = (select val from ids where cle = 'j1')),
                        'M6 : le client annule mais ne touche ni coût, ni tentatives, ni projet');
select pg_temp.verifier((select array_agg(coalesce(de, '∅') || '→' || vers order by id) = array['∅→en_attente', 'en_attente→annule']
                           from public.job_evenements where job_id = (select val from ids where cle = 'j1')),
                        'M6 : historique des états (création puis annulation)');
select pg_temp.verifier((select statut = 'annule' and job_type = 'studio' from public.v_jobs where id = (select val from ids where cle = 'j1')),
                        'M6 : v_jobs expose le travail');
do $$ begin
  begin
    insert into public.job_evenements (job_type, job_id, user_id, vers) values ('studio', gen_random_uuid(), 'aaaaaaaa-0000-4000-8000-000000000001', 'termine');
    raise exception 'ÉCHEC : écriture client dans l''historique';
  exception when insufficient_privilege then raise notice 'ok : M6 historique non inscriptible par le client';
  end;
end $$;

select pg_temp.connecter('bbbbbbbb-0000-4000-8000-000000000002');
select pg_temp.verifier((select count(*) = 0 from public.v_jobs where id = (select val from ids where cle = 'j1'))
                        and (select count(*) = 0 from public.job_evenements where job_id = (select val from ids where cle = 'j1')),
                        'M6 RLS : B ne voit ni le travail ni l''historique de A');

-- Serveur : mission terminée sans rapport → présentée en échec dans v_jobs.
reset role;
insert into public.agent_missions (user_id, projet_id, statut) values ('aaaaaaaa-0000-4000-8000-000000000001', (select val from ids where cle = 'pa'), 'devis');
insert into ids select 'm1', id from public.agent_missions where user_id = 'aaaaaaaa-0000-4000-8000-000000000001' limit 1;
update public.agent_missions set statut = 'terminee' where id = (select val from ids where cle = 'm1');
select pg_temp.verifier((select statut = 'echec' and statut_brut = 'terminee' from public.v_jobs where id = (select val from ids where cle = 'm1')),
                        'M6 § 23 : « terminée » sans résultat n''est pas présentée comme terminée');

-- ═══ M7 : coûts ═════════════════════════════════════════════════════════════
set local role authenticated;
select pg_temp.connecter('aaaaaaaa-0000-4000-8000-000000000001');
do $$ begin
  begin
    insert into public.usage_couts (user_id, categorie, source, fournisseur, cout_eur) values ('aaaaaaaa-0000-4000-8000-000000000001', 'ia', 'copilot', 'anthropic', 0);
    raise exception 'ÉCHEC : le client écrit un coût';
  exception when insufficient_privilege then raise notice 'ok : M7 écriture client refusée';
  end;
end $$;
reset role;
set local role service_role;
insert into public.usage_couts (user_id, projet_id, version_id, categorie, source, fournisseur, modele, jetons_entree, jetons_sortie, cout_eur, cle_idempotence)
values ('aaaaaaaa-0000-4000-8000-000000000001', (select val from ids where cle = 'pa'), (select val from ids where cle = 'v4'),
        'ia', 'copilot', 'anthropic', 'modele-synthetique', 1000, 200, 0.0123, 'msg:synthetique:0001');
insert into public.usage_couts (user_id, projet_id, categorie, source, fournisseur, duree_gpu_s, cout_eur)
values ('aaaaaaaa-0000-4000-8000-000000000001', (select val from ids where cle = 'pa'), 'rendu', 'gpu', 'location-gpu-synthetique', 120, 0.25);
do $$ begin
  begin
    update public.usage_couts set cout_eur = 0 where user_id = 'aaaaaaaa-0000-4000-8000-000000000001';
    raise exception 'ÉCHEC : coût modifié';
  exception when invalid_parameter_value then raise notice 'ok : M7 insertion seule (correction = régularisation)';
  end;
  begin
    insert into public.usage_couts (user_id, projet_id, categorie, source, fournisseur, cout_eur)
    values ('bbbbbbbb-0000-4000-8000-000000000002', (select val from ids where cle = 'pa'), 'ia', 'copilot', 'anthropic', 1);
    raise exception 'ÉCHEC : coût de B rattaché au projet de A';
  exception when insufficient_privilege then raise notice 'ok : M7 rattachement au projet d''autrui refusé';
  end;
end $$;
reset role;
set local role authenticated;
select pg_temp.verifier((select count(*) = 2 and sum(cout_eur) = 0.2623 from public.usage_couts), 'M7 : A lit ses deux lignes de coût');
select pg_temp.verifier((select sum(cout_eur) = 0.2623 from public.v_usage_couts_projet where projet_id = (select val from ids where cle = 'pa')),
                        'M7 : agrégat par projet');
select pg_temp.connecter('bbbbbbbb-0000-4000-8000-000000000002');
select pg_temp.verifier((select count(*) = 0 from public.usage_couts), 'M7 RLS : B ne voit pas les coûts de A');

-- ═══ D-3 : formules ═════════════════════════════════════════════════════════
reset role;
insert into auth.users (id) values ('dddddddd-0000-4000-8000-000000000004') on conflict do nothing;
insert into public.billing_profiles (user_id) values ('dddddddd-0000-4000-8000-000000000004');
select pg_temp.verifier((select plan_code = 'basic' and public.formule_active(user_id) = 'basique'
                           from public.billing_profiles where user_id = 'dddddddd-0000-4000-8000-000000000004'),
                        'D-3 : un nouveau profil est en basic');
insert into public.billing_profiles (user_id, plan_code, subscription_status, stripe_subscription_id)
values ('bbbbbbbb-0000-4000-8000-000000000002', 'pro', 'active', 'sub_synthetique_0001') on conflict (user_id) do nothing;

set local role authenticated;
select pg_temp.connecter('aaaaaaaa-0000-4000-8000-000000000001');
do $$ begin
  begin
    perform public.admin_attribuer_formule('aaaaaaaa-0000-4000-8000-000000000001', 'pro', 'auto-promotion');
    raise exception 'ÉCHEC : un non-admin s''attribue Pro';
  exception when insufficient_privilege then raise notice 'ok : D-3 RPC refusée aux non-admins';
  end;
end $$;
select pg_temp.connecter('cccccccc-0000-4000-8000-000000000003');
select pg_temp.verifier((public.admin_attribuer_formule('dddddddd-0000-4000-8000-000000000004', 'pro', 'Testeur (synthétique)') ->> 'formule_active') = 'pro',
                        'D-3 : l''admin attribue Pro');
do $$ begin
  begin
    perform public.admin_attribuer_formule('dddddddd-0000-4000-8000-000000000004', 'platine', 'x invalide');
    raise exception 'ÉCHEC : formule inconnue acceptée';
  exception when invalid_parameter_value then raise notice 'ok : D-3 formule inconnue refusée';
  end;
  begin
    perform public.admin_attribuer_formule('bbbbbbbb-0000-4000-8000-000000000002', 'basic', 'profil Stripe');
    raise exception 'ÉCHEC : profil Stripe modifié à la main';
  exception when invalid_parameter_value then raise notice 'ok : D-3 profil Stripe non modifié à la main';
  end;
end $$;
select pg_temp.verifier((select count(*) = 1 from public.admin_formules_journal where user_id = 'dddddddd-0000-4000-8000-000000000004'
                           and admin_id = 'cccccccc-0000-4000-8000-000000000003' and nouvelle_formule = 'pro' and ancienne_formule = 'basic'),
                        'D-3 : attribution journalisée (admin, ancienne et nouvelle formule)');
select pg_temp.connecter('aaaaaaaa-0000-4000-8000-000000000001');
select pg_temp.verifier((select count(*) = 0 from public.admin_formules_journal), 'D-3 RLS : le journal est réservé aux admins');

-- ═══ Stockage projet-core ═══════════════════════════════════════════════════
do $$
declare pa text := (select val from ids where cle = 'pa')::text; pb text := (select val from ids where cle = 'pb')::text;
begin
  insert into storage.objects (bucket_id, name) values ('projet-core', 'aaaaaaaa-0000-4000-8000-000000000001/' || pa || '/graphes/v5-0123abcd.json');
  raise notice 'ok : stockage : dépôt dans son propre projet';
  begin
    insert into storage.objects (bucket_id, name) values ('projet-core', 'aaaaaaaa-0000-4000-8000-000000000001/' || pb || '/graphes/v1-0123abcd.json');
    raise exception 'ÉCHEC : dépôt dans le projet de B';
  exception when insufficient_privilege then raise notice 'ok : stockage : dépôt dans le projet d''autrui refusé';
  end;
  begin
    insert into storage.objects (bucket_id, name) values ('projet-core', 'aaaaaaaa-0000-4000-8000-000000000001/' || pa || '/autre/x.json');
    raise exception 'ÉCHEC : dossier libre accepté';
  exception when insufficient_privilege then raise notice 'ok : stockage : seuls graphes/ et modeles/ sont admis';
  end;
end $$;

reset role;
select pg_temp.verifier(true, 'FIN : toutes les vérifications sont passées');
rollback;
