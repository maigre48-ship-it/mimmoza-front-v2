// src/spaces/admin/lib/menage3Migrations.test.ts
// MENAGE-3 (17/12/2026) — contenu des migrations à décider MENAGE-3 et marquage des migrations déjà appliquées.
// Lecture des fichiers SQL seulement : aucune base, aucun réseau. Lancement : npm test.
// Le banc PostgreSQL jetable est supabase/migrations_a_decider/essai/essai-menage3.sh.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const DOSSIER = '../../../../supabase/migrations_a_decider/';
const lire = (f: string) => readFileSync(new URL(`${DOSSIER}${f}`, import.meta.url), 'utf8');
/** SQL sans les commentaires de ligne. */
const code = (sql: string) => sql.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n');

const PURGE = '20261217100000_menage3_purge_cron_historique';
const INDEX = '20261217100100_menage3_index_cles_etrangeres';

test('MENAGE-3 : chaque migration a sa vérification et son retour arrière, en UTF-8 sans BOM, dans une transaction', () => {
  for (const base of [PURGE, INDEX]) {
    for (const suffixe of ['.sql', '.verification.sql', '_rollback.sql']) {
      const brut = readFileSync(new URL(`${DOSSIER}${base}${suffixe}`, import.meta.url));
      assert.notEqual(brut[0], 0xef, `${base}${suffixe} : BOM interdit`);
      assert.doesNotThrow(() => new TextDecoder('utf-8', { fatal: true }).decode(brut));
    }
    const m = code(lire(`${base}.sql`));
    assert.match(m, /^begin;$/m);
    assert.match(m, /^commit;$/m);
    assert.match(lire(`${base}.sql`), /À DÉCIDER PAR ALBÉ\. NON APPLIQUÉE\./);
    assert.match(code(lire(`${base}_rollback.sql`)), /raise exception 'MENAGE-3 retour arrière/);
    // aucune vérification n'écrit
    assert.doesNotMatch(code(lire(`${base}.verification.sql`)), /\b(insert|update|delete|drop|create|alter|grant|revoke)\b/i);
    // ne rouvre rien au navigateur (règle SECURITE-DEFINER-1)
    assert.doesNotMatch(code(lire(`${base}.sql`)), /\b(grant|revoke)\b/i);
    assert.doesNotMatch(code(lire(`${base}.sql`)), /\b(anon|authenticated)\b/);
  }
});

test('MENAGE-3 purge : tâche quotidienne à 4 h 23 UTC, 7 jours, sur end_time (ou start_time), sans doubler une purge', () => {
  const m = code(lire(`${PURGE}.sql`));
  const regle = "delete from cron.job_run_details where coalesce(end_time, start_time) < now() - interval '7 days'";
  assert.ok(m.includes(`'menage3-purge-historique-cron',\n  '23 4 * * *',\n  $$${regle}$$`));
  assert.equal(m.split(regle).length - 1, 2, 'la tâche et la purge initiale appliquent la même règle');
  assert.match(m, /from cron\.job where command ilike '%job_run_details%'/);
  assert.match(m, /extname = 'pg_cron'/);
  assert.match(m, /column_name in \('start_time', 'end_time'\)/);
  assert.match(code(lire(`${PURGE}_rollback.sql`)), /select cron\.unschedule\('menage3-purge-historique-cron'\);/);
});

test('MENAGE-3 index : 3 index sur clés étrangères, gardes, pas de CONCURRENTLY (éditeur SQL = transaction)', () => {
  const m = code(lire(`${INDEX}.sql`));
  for (const l of [
    'create index mobility_stops_dataset_id_idx     on public.mobility_stops     (dataset_id);',
    'create index copilot_tool_calls_message_id_idx on public.copilot_tool_calls (message_id);',
    'create index copilot_tool_calls_user_id_idx    on public.copilot_tool_calls (user_id);',
  ]) assert.ok(m.includes(l), l);
  assert.equal((m.match(/^create index /gm) ?? []).length, 3);
  assert.doesNotMatch(m, /concurrently/i);
  assert.match(m, /set local lock_timeout = '5s';/);
  const rb = code(lire(`${INDEX}_rollback.sql`));
  assert.equal((rb.match(/^drop index if exists public\./gm) ?? []).length, 3);
});

test('MENAGE-3 marquage : les migrations appliquées portent le marquage et plus « NON APPLIQUÉE » en tête', () => {
  for (const f of [
    '20261212200000_securite_definer_1.sql',
    '20261212220000_secu_apporteur_1.sql',
    '20261212220100_secu_apporteur_1_etape2.sql',
    '20261215180000_menage2_admin_adjust_copilot_credits.sql',
    '20261215180100_menage2_admin_copilot_soldes_reels.sql',
    '20261212120000_admin_missions_carte_tableau_bord.sql',
  ]) {
    const lignes = lire(f).split('\n');
    assert.match(lignes[0], /^-- \[APPLIQUÉE EN PRODUCTION\] .*NE PAS RÉAPPLIQUER\.$/, f);
    assert.match(lignes[2], /^-- Registre : docs\/mon-petit-promoteur\/MIGRATIONS-APPLIQUEES\.md/, f);
    assert.doesNotMatch(lignes.slice(0, 8).join('\n'), /NON APPLIQUÉE/, f);
  }
  // celles qui restent à décider ne sont pas marquées
  for (const f of [
    '20261209150000_pa1_mission_carte_avancer_cron.sql',
    '20261210120000_offre_grille_2026_12_d.sql',
    '20261211160000_grille_unique_2026_12_h.sql',
    '20261211190000_stripe_synchro_prix.sql',
  ]) assert.doesNotMatch(lire(f), /\[APPLIQUÉE EN PRODUCTION\]/, f);
});
