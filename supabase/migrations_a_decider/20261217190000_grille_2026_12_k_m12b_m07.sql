-- =============================================================================
-- GRILLE-K-1 (17/12/2026) — grille « structurelle » 2026-12-k : M12b (DPGF) dépend de M07 (maquette proposée) au lieu de
-- M09 (maquette BIM / IFC). Seul changement : billing_catalogue.details.dependances de M12b
--   AVANT [M09 obligatoire, M11 conseillée]  →  APRÈS [M07 obligatoire, M11 conseillée].
-- -----------------------------------------------------------------------------
-- ⚠️ NON APPLIQUÉE — À DÉCIDER PAR ALBÉ (D-PM2-3). Fichier HORS de supabase/migrations/ : « supabase db push » ne l'applique
-- pas. Se colle tel quel dans l'éditeur SQL de Supabase : UN SEUL bloc DO (atomique : tout ou rien ; aucune table
-- temporaire). Procédure : docs/mon-petit-promoteur/GRILLE-K-1.md.
--
-- PRÉALABLE IMPÉRATIF : le code GRILLE-K-1 déployé PARTOUT (site + copilot-chat, admin-tarifs-v1, commande-image-v1,
-- studio-ai, facade-ai-render, rendu-travaux-v1, export-report-v1, stream-estate-ingest-v1). Ce code accepte les deux
-- variantes de la dépendance de M12b (grille-2026-12-k.ts) : il applique 2026-12-i / 2026-12-j comme avant ET 2026-12-k.
-- Un code d'avant refuse 2026-12-k (empreinte) : il garderait les prix du code (2026-12-c : M07, M14, M15 « bientôt »).
--
-- Ce que fait le bloc :
--   1. gardes : grille active = 2026-12-i ou 2026-12-j (c_attendues), 2026-12-k absente, lignes actives = exactement les
--      63 lignes du code et dans l'ordre du code (c_ordre, testé contre lignesCatalogue()), M12b porte la dépendance
--      d'avant ;
--   2. contrôle du calcul d'empreinte : l'empreinte de la grille ACTIVE recalculée ici (JSON canonique + FNV-1a 32 bits
--      sur les unités UTF-16, comme empreinteCatalogue() de catalogue.ts) doit être celle enregistrée en base par le code
--      — sinon RIEN n'est fait ;
--   3. lignes de 2026-12-k = COPIE des lignes de la grille ACTIVE lue à l'application (libellés, prix, statuts, paliers,
--      packs : aucun prix écrit en dur ici ; si Albé a publié 2026-12-j entre-temps, ce sont ceux de j), M12b sauf
--      dépendances ; M12b garde son statut (« bientôt » : Albé l'ouvre ensuite depuis Administration › Tarifs) ;
--   4. empreinte de 2026-12-k calculée de la même façon, relue après insertion (contrôle final), et comparée à la valeur
--      calculée par le code quand la grille active est 2026-12-i telle qu'en base le 17/12 (ffabbe20 → af8ca24c) ;
--   5. activation (comme billing_publier_grille : packs de jetons recopiés dans credit_packs, une ligne au journal
--      billing_grille_journal, auteur vide = « publiée par migration »).
-- Aucune fonction créée (rien en SECURITY DEFINER), aucun solde, aucune transaction, aucune mission modifiés. Un devis non
-- encore validé, émis sur la grille précédente, est refusé à la validation (CATALOGUE_DESYNCHRONISE, rien n'est débité) :
-- comme après toute publication depuis Administration › Tarifs ; l'utilisateur redemande un devis.
-- NE JAMAIS appliquer 20261210120000_offre_grille_2026_12_d.sql (sans rapport avec ce fichier).
-- Vérification : 20261217190000_grille_2026_12_k_m12b_m07.verification.sql — Retour arrière :
-- 20261217190000_grille_2026_12_k_m12b_m07_rollback.sql (ou Administration › Tarifs › « Réactiver » la grille précédente).
-- =============================================================================

do $$
declare
  c_version    constant text   := '2026-12-k';
  -- Grilles actives acceptées (2026-12-j : proposée à Albé par PLANS-MOTEUR-2, publiée ou non).
  c_attendues  constant text[] := array['2026-12-i', '2026-12-j'];
  -- Contrôle croisé avec le code (GRILLE-K-1, grille-2026-12-k.test.ts) : 2026-12-i telle qu'en base le 17/12/2026.
  c_emp_i      constant text   := 'ffabbe20';
  c_emp_k_de_i constant text   := 'af8ca24c';
  c_deps_avant constant jsonb  := '[{"code":"M09","sorte":"obligatoire"},{"code":"M11","sorte":"conseillee"}]';
  c_deps_k     constant jsonb  := '[{"code":"M07","sorte":"obligatoire"},{"code":"M11","sorte":"conseillee"}]';
  -- Ordre des lignes de lignesCatalogue() (catalogue.ts) : l'empreinte en dépend. Testé (grille-2026-12-k.test.ts).
  c_ordre constant text[] := array[
    'pack_jetons:tokens_200', 'pack_jetons:tokens_1000', 'pack_jetons:tokens_2500', 'pack_jetons:tokens_5000',
    'acte_euros:image_4k', 'acte_euros:pack_5_images', 'acte_euros:film_60s', 'acte_euros:visite_6_mois',
    'acte_euros:pack_lancement', 'acte_euros:image_sup', 'acte_euros:film_sup', 'acte_euros:visite_sup',
    'acte_euros:heure_visite_abonne', 'acte_euros:heure_visite', 'acte_euros:rapport_faisabilite_parcelle',
    'acte_euros:analyse_particulier_unite', 'acte_jetons:copilot_quick', 'acte_jetons:copilot_advanced',
    'acte_jetons:analyse_rapide', 'acte_jetons:facade_low', 'acte_jetons:facade_medium', 'acte_jetons:facade_high',
    'acte_jetons:scan_opportunites', 'acte_jetons:refresh_veille', 'acte_jetons:rendu_ia',
    'acte_jetons:export_rapport_ia', 'module_mission:M01', 'module_mission:M02', 'module_mission:M03',
    'module_mission:M04', 'module_mission:M05', 'module_mission:M06', 'module_mission:M07', 'module_mission:M08',
    'module_mission:M09', 'module_mission:M10', 'module_mission:M11', 'module_mission:M12a', 'module_mission:M12b',
    'module_mission:M13', 'module_mission:M13b', 'module_mission:M14', 'module_mission:M15', 'module_mission:M16',
    'module_mission:M17', 'module_mission:M18', 'module_mission:M19', 'pack_mission:express',
    'pack_mission:faisabilite', 'pack_mission:dossier_banque', 'pack_mission:commercialisation',
    'abonnement:basique', 'abonnement:avance', 'abonnement:pro', 'abonnement:studio_essentiel',
    'abonnement:studio_pro', 'abonnement:studio_entreprise', 'abonnement:api_starter', 'abonnement:api_growth',
    'abonnement:api_scale', 'parametre:studio_remise_abonnes_pct', 'parametre:studio_remise_annuelle_pct',
    'parametre:studio_offre_pilote_pct'
  ];
  v_active     text;
  v_emp_active text;
  v_emp_k      text;
  v_n          integer;
  v_etape      integer;
  v_source     text;
  v_libelle    text;
  v_remplacer  boolean;
  v_canon      text;
  v_ch         text;
  v_cp         integer;
  v_h          bigint;
  v_emp        text;
  v_m12b       record;
begin
  perform set_config('lock_timeout', '5s', true);

  -- ── 1. Gardes ──────────────────────────────────────────────────────────────
  if to_regclass('public.billing_catalogue_versions') is null or to_regclass('public.billing_grille_journal') is null then
    raise exception 'GRILLE_K : tables de la grille absentes (MC-0 / TARIFS-ADMIN non appliquées) : rien n''est fait.';
  end if;
  -- Même verrou que billing_publier_grille : aucune publication d'administration en même temps.
  perform 1 from public.billing_catalogue_versions for update;
  select version_grille, empreinte into v_active, v_emp_active from public.billing_catalogue_versions where active;
  if v_active is null or not (v_active = any (c_attendues)) then
    raise exception 'GRILLE_K : grille active % inattendue (attendue : %) : rien n''est fait.', coalesce(v_active, 'aucune'), c_attendues;
  end if;
  if exists (select 1 from public.billing_catalogue_versions where version_grille = c_version) then
    raise exception 'GRILLE_K : la version % existe déjà : rien n''est fait.', c_version;
  end if;
  select count(*) into v_n from public.billing_catalogue where version_grille = v_active;
  if v_n <> cardinality(c_ordre) or exists (
       select 1 from public.billing_catalogue c
        where c.version_grille = v_active and not (c.genre || ':' || c.code = any (c_ordre))) then
    raise exception 'GRILLE_K : % lignes dans %, % attendues (celles du code) : rien n''est fait.', v_n, v_active, cardinality(c_ordre);
  end if;
  select * into v_m12b from public.billing_catalogue
   where version_grille = v_active and genre = 'module_mission' and code = 'M12b';
  if (v_m12b.details -> 'dependances') is distinct from c_deps_avant then
    raise exception 'GRILLE_K : M12b de % ne porte pas la dépendance d''avant (%) : rien n''est fait.', v_active, v_m12b.details -> 'dependances';
  end if;
  if v_m12b.statut_offre = 'disponible' and (select statut_offre from public.billing_catalogue
       where version_grille = v_active and genre = 'module_mission' and code = 'M07') <> 'disponible' then
    raise exception 'GRILLE_K : M12b ouvert exigerait M07, fermé : rien n''est fait.';
  end if;

  -- ── 2 à 4. Empreintes (même calcul qu'empreinteCatalogue()) ───────────────
  -- Étape 1 : grille active, sous son numéro → doit redonner l'empreinte en base (contrôle du calcul).
  -- Étape 2 : grille active avec la dépendance de 2026-12-k, sous le numéro 2026-12-k → empreinte de 2026-12-k.
  -- Étape 3 : après insertion, lignes RELUES de 2026-12-k → doit redonner l'empreinte de l'étape 2 (contrôle final).
  for v_etape in 1..3 loop
    if v_etape = 3 then
      insert into public.billing_catalogue_versions (version_grille, empreinte, jeton_valeur_eur, active)
      values (c_version, v_emp_k, 0.1, false);
      insert into public.billing_catalogue
        (version_grille, genre, code, libelle, prix_ht_eur, prix_jetons, jetons_credites, statut_offre, details)
      select c_version, c.genre, c.code, c.libelle, c.prix_ht_eur, c.prix_jetons, c.jetons_credites, c.statut_offre,
             case when c.genre = 'module_mission' and c.code = 'M12b'
                  then jsonb_set(c.details, '{dependances}', c_deps_k) else c.details end
        from public.billing_catalogue c
       where c.version_grille = v_active;
    end if;
    v_source    := case when v_etape = 3 then c_version else v_active end;
    v_libelle   := case when v_etape = 1 then v_active else c_version end;
    v_remplacer := v_etape = 2;

    -- JSON canonique { jeton_valeur_eur, lignes, version } (clés triées ; nombres comme JSON.stringify : trim_scale).
    select '{"jeton_valeur_eur":0.1,"lignes":[' || string_agg(
             '{"code":' || to_json(c.code)::text
          || ',"details":' || coalesce('{' || (
               select string_agg(to_json(k1)::text || ':' || case jsonb_typeof(v1)
                 when 'object' then coalesce('{' || (
                   select string_agg(to_json(k2)::text || ':' || case jsonb_typeof(v2)
                     when 'number' then trim_scale((v2 #>> '{}')::numeric)::text else v2::text end, ',' order by k2 collate "C")
                     from jsonb_each(v1) as e2(k2, v2)) || '}', '{}')
                 when 'array' then '[' || coalesce((
                   select string_agg(case jsonb_typeof(v2)
                     when 'object' then coalesce('{' || (
                       select string_agg(to_json(k3)::text || ':' || case jsonb_typeof(v3)
                         when 'number' then trim_scale((v3 #>> '{}')::numeric)::text else v3::text end, ',' order by k3 collate "C")
                         from jsonb_each(v2) as e3(k3, v3)) || '}', '{}')
                     when 'number' then trim_scale((v2 #>> '{}')::numeric)::text
                     else v2::text end, ',' order by n2)
                     from jsonb_array_elements(v1) with ordinality as a2(v2, n2)), '') || ']'
                 when 'number' then trim_scale((v1 #>> '{}')::numeric)::text
                 else v1::text end, ',' order by k1 collate "C")
                 from jsonb_each(case when v_remplacer and c.genre = 'module_mission' and c.code = 'M12b'
                                      then jsonb_set(c.details, '{dependances}', c_deps_k) else c.details end) as e1(k1, v1)
             ) || '}', '{}')
          || ',"genre":' || to_json(c.genre)::text
          || ',"jetons_credites":' || coalesce(c.jetons_credites::text, 'null')
          || ',"libelle":' || to_json(c.libelle)::text
          || ',"prix_ht_eur":' || trim_scale(c.prix_ht_eur)::text
          || ',"prix_jetons":' || c.prix_jetons::text
          || ',"statut_offre":' || to_json(c.statut_offre)::text
          || '}', ',' order by o.n)
          || '],"version":' || to_json(v_libelle)::text || '}'
      into v_canon
      from unnest(c_ordre) with ordinality as o(cle, n)
      join public.billing_catalogue c on c.version_grille = v_source and c.genre || ':' || c.code = o.cle;

    -- FNV-1a 32 bits sur les unités UTF-16 (String.charCodeAt) : fnv1a() de catalogue.ts.
    v_h := 2166136261;
    foreach v_ch in array string_to_array(v_canon, null) loop
      v_cp := ascii(v_ch);
      if v_cp > 65535 then
        v_cp := v_cp - 65536;
        v_h := ((v_h # (55296 + (v_cp >> 10))) * 16777619) % 4294967296;
        v_h := ((v_h # (56320 + (v_cp & 1023))) * 16777619) % 4294967296;
      else
        v_h := ((v_h # v_cp) * 16777619) % 4294967296;
      end if;
    end loop;
    v_emp := lpad(to_hex(v_h), 8, '0');

    if v_etape = 1 and v_emp is distinct from v_emp_active then
      raise exception 'GRILLE_K : empreinte de % recalculée % ≠ % en base (calcul différent du code) : rien n''est fait.', v_active, v_emp, v_emp_active;
    elsif v_etape = 2 then
      v_emp_k := v_emp;
      if v_emp_active = c_emp_i and v_emp_k <> c_emp_k_de_i then
        raise exception 'GRILLE_K : empreinte de 2026-12-k % ≠ % calculée par le code : rien n''est fait.', v_emp_k, c_emp_k_de_i;
      end if;
    elsif v_etape = 3 and v_emp is distinct from v_emp_k then
      raise exception 'GRILLE_K : contrôle final — lignes de 2026-12-k relues : empreinte % ≠ % : rien n''est fait.', v_emp, v_emp_k;
    end if;
  end loop;

  select count(*) into v_n from public.billing_catalogue where version_grille = c_version;
  if v_n <> cardinality(c_ordre) then
    raise exception 'GRILLE_K : % lignes insérées, % attendues : rien n''est fait.', v_n, cardinality(c_ordre);
  end if;

  -- ── 5. Activation (comme billing_publier_grille) ───────────────────────────
  update public.credit_packs cp
     set name = c.libelle, credits = c.jetons_credites, price_eur = c.prix_ht_eur, version_grille = c_version
    from public.billing_catalogue c
   where c.version_grille = c_version and c.genre = 'pack_jetons' and cp.code = c.code;
  update public.billing_catalogue_versions set active = false where active and version_grille <> c_version;
  update public.billing_catalogue_versions set active = true where version_grille = c_version and not active;
  insert into public.billing_grille_journal (version_grille, action, version_precedente, auteur, changements)
  values (c_version, 'publication', v_active, null, jsonb_build_array(jsonb_build_object(
    'genre', 'module_mission', 'code', 'M12b', 'champ', 'dependances', 'unite', 'texte', 'libelle', v_m12b.libelle,
    'avant', 'M09 obligatoire, M11 conseillée', 'apres', 'M07 obligatoire, M11 conseillée',
    'origine', 'migration 20261217190000_grille_2026_12_k_m12b_m07 (GRILLE-K-1)')));

  if (select version_grille from public.billing_catalogue_versions where active) is distinct from c_version then
    raise exception 'GRILLE_K : % n''est pas active après publication : rien n''est fait.', c_version;
  end if;
  raise notice 'GRILLE_K : % publiée et active (empreinte %), à partir de % (empreinte %).', c_version, v_emp_k, v_active, v_emp_active;
end $$;
