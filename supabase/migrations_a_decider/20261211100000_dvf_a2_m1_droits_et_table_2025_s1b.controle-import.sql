-- DVF-IMPORT-A2 — CONTRÔLE QUALITÉ de l'import du 1er semestre 2025 dans dvf_2025_s1b (SELECT seulement).
-- À lancer dans l'éditeur SQL APRÈS l'import et APRÈS `--verifier` (plan, étape 2), AVANT la bascule M3.
-- Après la bascule, le même contrôle se relance sur la table renommée : remplacer « public.dvf_2025_s1b » par
-- « public.dvf_2025_s1 » à la ligne marquée ←←← (une seule occurrence).
-- Durée : une lecture complète de la table + un tri (≈ 10 à 40 s).
--
-- Valeurs ATTENDUES = fichier officiel ValeursFoncieres-2025.txt (DGFiP, publié le 12/10/2026, 507 223 939 octets),
-- lignes du 01/01/2025 au 30/06/2025, comptées le 10/12/2026 par `importer-dvf-brut.mjs --essai --distinctes
-- --table dvf_2025_s1b` ET par un second programme indépendant (0 écart entre les deux) :
--   1 720 824 lignes ; 1 595 377 lignes distinctes sur la clé de 11 colonnes (date_mutation, no_disposition,
--   valeur_fonciere, code_commune, section, no_plan, lot1, type_local, surface_reelle_bati, surface_terrain,
--   nature_culture) ; 97 départements. Le fichier contient lui-même 125 447 lignes répétées sur cette clé (une mutation
--   peut avoir plusieurs lignes identiques : plusieurs lots, plusieurs dispositions) : l'import doit les REPRODUIRE à
--   l'identique, ni plus ni moins → « lignes » ET « distinctes » de s1b doivent être ÉGALES à celles du fichier.
-- Pour mémoire, l'ancienne dvf_2025_s1 (même période) : 2 376 905 lignes ; dép. 92 = 63 048 lignes / 20 591 distinctes ;
-- dép. 75 = 47 295 / 27 853 ; dép. 64 = 9 775 / 9 149 ; Paris 16e = 5 489 / 2 600 ; Ascain = 95 / 81.
--
-- RÉSULTAT ATTENDU : une ligne par contrôle, colonne ok = true PARTOUT (les lignes « info » ont ok = null).
-- AVANT import : la table est vide → tous les ok = false sauf « hors période » et « chaînes vides ».
with attendu(dep, lignes, distinctes) as (values
    ('01', 19647, 18564), ('02', 14639, 13435), ('03', 12506, 11230), ('04', 6385, 6041), ('05', 7687, 7367), ('06', 39921, 37072),
    ('07', 13300, 12710), ('08', 8599, 7785), ('09', 9034, 8731), ('10', 9002, 8236), ('11', 15090, 14549), ('12', 12996, 12233),
    ('13', 39989, 37346), ('14', 25348, 20396), ('15', 6775, 6461), ('16', 15563, 14758), ('17', 24295, 23025), ('18', 10311, 9530),
    ('19', 11599, 10891), ('21', 16542, 15258), ('22', 22964, 21677), ('23', 9384, 9001), ('24', 24014, 22846), ('25', 15173, 13912),
    ('26', 15009, 13878), ('27', 14642, 13238), ('28', 11249, 10147), ('29', 28243, 26064), ('2A', 4023, 3852), ('2B', 4844, 4702),
    ('30', 21811, 20429), ('31', 32804, 30806), ('32', 9385, 9091), ('33', 48852, 40453), ('34', 32569, 31081), ('35', 27675, 26315),
    ('36', 10001, 9203), ('37', 17533, 16282), ('38', 30492, 29320), ('39', 9448, 8645), ('40', 15880, 14997), ('41', 12627, 11664),
    ('42', 22820, 20904), ('43', 11544, 10906), ('44', 36098, 34036), ('45', 16755, 15162), ('46', 11157, 10521), ('47', 12060, 11429),
    ('48', 3795, 3611), ('49', 22403, 21110), ('50', 20319, 19452), ('51', 13931, 13007), ('52', 6350, 5922), ('53', 11065, 10346),
    ('54', 19192, 17340), ('55', 7388, 6916), ('56', 24119, 23015), ('58', 9047, 8322), ('59', 48455, 44787), ('60', 17487, 16415),
    ('61', 10345, 9546), ('62', 27647, 25606), ('63', 21693, 20166), ('64', 19213, 17988), ('65', 9220, 8439), ('66', 15673, 14992),
    ('69', 39214, 35457), ('70', 9604, 8951), ('71', 19990, 18431), ('72', 16312, 15154), ('73', 20102, 19113), ('74', 30471, 29035),
    ('75', 40817, 36677), ('76', 25180, 22780), ('77', 28312, 26737), ('78', 23484, 22102), ('79', 14969, 13867), ('80', 13352, 12101),
    ('81', 12284, 11616), ('82', 8968, 8512), ('83', 37263, 34391), ('84', 15318, 13749), ('85', 24080, 22724), ('86', 16354, 15455),
    ('87', 15190, 14183), ('88', 13749, 12473), ('89', 13033, 12193), ('90', 3390, 2967), ('91', 19205, 18006), ('92', 27567, 26149),
    ('93', 22750, 18859), ('94', 21736, 19748), ('95', 17575, 16784), ('971', 2758, 2576), ('972', 2640, 2529), ('973', 2914, 2551),
    ('974', 6617, 6348)
),
base as (
  select code_departement as dep,
    count(*) as lignes,
    count(distinct (date_mutation, no_disposition, valeur_fonciere, code_commune, section, no_plan, lot1, type_local,
                    surface_reelle_bati, surface_terrain, nature_culture)) as distinctes,
    count(*) filter (where code_commune = '116') as l_116,
    count(distinct (date_mutation, no_disposition, valeur_fonciere, code_commune, section, no_plan, lot1, type_local,
                    surface_reelle_bati, surface_terrain, nature_culture)) filter (where code_commune = '116') as d_116,
    count(*) filter (where code_commune = '65') as l_65,
    count(distinct (date_mutation, no_disposition, valeur_fonciere, code_commune, section, no_plan, lot1, type_local,
                    surface_reelle_bati, surface_terrain, nature_culture)) filter (where code_commune = '65') as d_65,
    count(*) filter (where not coalesce((case when date_mutation ~ '^\d{2}/\d{2}/\d{4}$' then to_date(date_mutation, 'DD/MM/YYYY') end)
                                        between date '2025-01-01' and date '2025-06-30', false)) as hors_periode,
    count(*) filter (where valeur_fonciere = '' or date_mutation = '' or code_postal = '' or surface_reelle_bati = ''
                        or type_local = '' or code_commune = '') as chaines_vides
  from public.dvf_2025_s1b   -- ←←← après la bascule : public.dvf_2025_s1
  group by code_departement
),
ecarts as (
  select coalesce(a.dep, b.dep, '∅') as dep, a.lignes as f_l, a.distinctes as f_d, b.lignes as b_l, b.distinctes as b_d
  from attendu a full join base b on b.dep = a.dep
  where a.lignes is distinct from b.lignes or a.distinctes is distinct from b.distinctes
),
t as (select coalesce(sum(lignes), 0) as l, coalesce(sum(distinctes), 0) as d, count(*) as n, coalesce(sum(hors_periode), 0) as h,
             coalesce(sum(chaines_vides), 0) as v from base)
select * from (
  select 1 as n, 'lignes (total)' as controle, t.l::text as base, '1720824' as attendu, t.l = 1720824 as ok from t
  union all select 2, 'lignes distinctes (clé 11 colonnes, somme par département)', t.d::text, '1595377', t.d = 1595377 from t
  union all select 3, 'lignes répétées reproduites (lignes − distinctes)', (t.l - t.d)::text, '125447', t.l - t.d = 125447 from t
  union all select 4, 'départements', t.n::text, '97', t.n = 97 from t
  union all select 5, 'départements en écart avec le fichier (lignes ou distinctes)',
    (select count(*) from ecarts) || coalesce(' (10 premiers : ' || (select string_agg(dep || ' fichier ' || coalesce(f_l::text, '∅') || '/'
       || coalesce(f_d::text, '∅') || ' base ' || coalesce(b_l::text, '∅') || '/' || coalesce(b_d::text, '∅'), ' ; ' order by dep)
       from (select * from ecarts order by dep limit 10) e) || ')', ''), '0',
    not exists (select 1 from ecarts)
  union all select 6, 'lignes hors du 01/01/2025 – 30/06/2025', t.h::text, '0', t.h = 0 from t
  union all select 7, 'chaînes vides (doivent être NULL)', t.v::text, '0', t.v = 0 from t
  union all select 8, 'dép. 75 lignes / distinctes', coalesce((select lignes || ' / ' || distinctes from base where dep = '75'), '∅'), '40817 / 36677',
    (select lignes = 40817 and distinctes = 36677 from base where dep = '75')
  union all select 9, 'dép. 92 lignes / distinctes', coalesce((select lignes || ' / ' || distinctes from base where dep = '92'), '∅'), '27567 / 26149',
    (select lignes = 27567 and distinctes = 26149 from base where dep = '92')
  union all select 10, 'dép. 64 lignes / distinctes', coalesce((select lignes || ' / ' || distinctes from base where dep = '64'), '∅'), '19213 / 17988',
    (select lignes = 19213 and distinctes = 17988 from base where dep = '64')
  union all select 11, 'Paris 16e (75, commune 116) lignes / distinctes', coalesce((select l_116 || ' / ' || d_116 from base where dep = '75'), '∅'), '3821 / 3486',
    (select l_116 = 3821 and d_116 = 3486 from base where dep = '75')
  union all select 12, 'Ascain (64, commune 65) lignes / distinctes', coalesce((select l_65 || ' / ' || d_65 from base where dep = '64'), '∅'), '97 / 83',
    (select l_65 = 97 and d_65 = 83 from base where dep = '64')
  union all select 13, 'info : taille dvf_2025_s1b (table + index)',
    coalesce(pg_size_pretty(pg_total_relation_size(to_regclass('public.dvf_2025_s1b'))), '(absente : bascule faite)'), '≈ 0,3 Go', null
  union all select 14, 'info : taille dvf_2025_s1 (table + index)', pg_size_pretty(pg_total_relation_size('public.dvf_2025_s1')),
    'avant bascule : 403 MB (ancienne) ; après : ≈ 0,3 Go', null
  union all select 15, 'info : taille de la base', pg_size_pretty(pg_database_size(current_database())), '10/12/2026 : 15 GB (15 930 322 067 octets)', null
) r order by n;
