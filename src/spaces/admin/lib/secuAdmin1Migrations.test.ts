// src/spaces/admin/lib/secuAdmin1Migrations.test.ts
// SECU-ADMIN-1 (17/12/2026) — forme des migrations à décider SECU-ADMIN-1, FACTURES-ADMIN-1, RLS-PERF-2 et du retour
// arrière réécrit de RLS-PERF-1. Lecture des fichiers SQL seulement : aucune base, aucun réseau. Lancement : npm test.
// Le banc PostgreSQL jetable est supabase/migrations_a_decider/essai/essai-secu-admin-1.sh.
// Règle tirée de l'incident RLS-PERF-1 du 17/12/2026 : dans l'éditeur SQL de Supabase, une table temporaire créée par
// une instruction n'est plus visible dans la suivante → chaque migration / retour arrière = UN SEUL bloc DO.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const DOSSIER = '../../../../supabase/migrations_a_decider/';
const lire = (f: string) => readFileSync(new URL(`${DOSSIER}${f}`, import.meta.url), 'utf8');
/** SQL sans les commentaires de ligne. */
const code = (sql: string) => sql.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n');

const SECU = '20261217150000_secu_admin_1_admin_users';
const FACT = '20261217150100_factures_admin_1_regle_stricte';
const PERF2 = '20261217150200_rls_perf_2_doublons';
const RLS1 = '20261217140000_rls_perf_1_initplan';

/** Le fichier ne contient qu'une instruction : un bloc `do $do$ … $do$;`, rien avant, rien après. */
function unSeulBlocDo(f: string) {
  const c = code(lire(f)).trim();
  assert.match(c, /^do \$do\$\n/, `${f} : doit commencer par « do $do$ »`);
  assert.match(c, /\n\$do\$;$/, `${f} : doit finir par « $do$; »`);
  assert.equal(c.split('$do$').length, 3, `${f} : un seul bloc DO`);
  assert.doesNotMatch(c, /create\s+temp(orary)?\s+table/i, `${f} : aucune table temporaire`);
  assert.doesNotMatch(c, /^\s*(begin|commit);\s*$/im, `${f} : pas de begin / commit hors du bloc`);
  assert.match(c, /set_config\('lock_timeout', '5s', true\)/, `${f} : lock_timeout`);
}

test('SECU-ADMIN-1 / FACTURES-ADMIN-1 / RLS-PERF-2 : migration et retour arrière = un seul bloc DO, UTF-8 sans BOM', () => {
  for (const base of [SECU, FACT, PERF2]) {
    for (const suffixe of ['.sql', '.verification.sql', '_rollback.sql']) {
      const brut = readFileSync(new URL(`${DOSSIER}${base}${suffixe}`, import.meta.url));
      assert.notEqual(brut[0], 0xef, `${base}${suffixe} : BOM interdit`);
      assert.doesNotThrow(() => new TextDecoder('utf-8', { fatal: true }).decode(brut));
    }
    unSeulBlocDo(`${base}.sql`);
    unSeulBlocDo(`${base}_rollback.sql`);
    // ADMIN-UI-1 (17/12/2026, À VALIDER PAR ALBÉ) : les trois migrations sont appliquées en production (vers 15 h 30,
    // preuve relevée à 15 h 33) → marquage en tête (format du registre) au lieu de « À DÉCIDER PAR ALBÉ. NON APPLIQUÉE. »
    const lignes = lire(`${base}.sql`).split('\n');
    assert.match(lignes[0], /^-- \[APPLIQUÉE EN PRODUCTION\] le 17\/12\/2026 .*NE PAS RÉAPPLIQUER\.$/);
    assert.match(lignes[2], /^-- Registre : docs\/mon-petit-promoteur\/MIGRATIONS-APPLIQUEES\.md/);
    assert.doesNotMatch(lignes.slice(0, 8).join('\n'), /NON APPLIQUÉE/);
    assert.match(lire('../../docs/mon-petit-promoteur/MIGRATIONS-APPLIQUEES.md'), new RegExp(`${base}\\.sql`));
    // garde + contrôle final dans le bloc
    assert.match(code(lire(`${base}.sql`)), /Rien n''est fait/);
    assert.match(code(lire(`${base}.sql`)), /Tout est annulé/);
  }
});

test('Vérifications : UNE seule requête SELECT (l\'éditeur n\'affiche que le dernier résultat), sans écriture', () => {
  for (const f of [`${SECU}.verification.sql`, `${FACT}.verification.sql`, `${PERF2}.verification.sql`, `${RLS1}.verification.sql`]) {
    const c = code(lire(f)).trim();
    assert.equal(c.split(';').length, 2, `${f} : une seule instruction`);
    assert.match(c, /^with /, f);
    assert.doesNotMatch(c, /^\s*(insert|update|delete|drop|create|alter|grant|revoke|truncate|do)\b/im, f);
    assert.doesNotMatch(c.replace(/\$t\$[\s\S]*?\$t\$/g, "''"), /\b(insert into|update public|delete from|drop |create |alter |grant |revoke )/i, f);
  }
});

test('SECU-ADMIN-1 : plus aucune écriture de admin_users depuis le site, lecture « sa ligne OU administrateur actif »', () => {
  const m = code(lire(`${SECU}.sql`));
  for (const p of ['insert_admin_only', 'update_admin_only', 'delete_admin_only', 'insert_service_only',
    'update_service_only', 'delete_service_only', 'no_insert', 'no_update', 'no_delete', 'select_own_row']) {
    assert.match(m, new RegExp(`drop policy "admin_users_${p}" on public\\.admin_users;`), p);
  }
  assert.match(m, /revoke insert, update, delete on public\.admin_users from anon, authenticated;/);
  assert.doesNotMatch(m, /revoke[^;]*service_role/i, 'service_role inchangé');
  assert.match(m, /using \(\(\(select auth\.uid\(\)\) = user_id\) or is_current_user_admin\(\)\);/);
  assert.doesNotMatch(m, /create policy/i, 'aucune politique créée');
  // le retour arrière remet les droits et les 12 politiques supprimées
  const rb = code(lire(`${SECU}_rollback.sql`));
  assert.match(rb, /grant insert, update, delete on public\.admin_users to anon, authenticated;/);
  assert.equal((rb.match(/create policy /g) ?? []).length, 12);
});

test('FACTURES-ADMIN-1 : seules les 4 « admin full … » (is_active IS NOT FALSE) disparaissent', () => {
  const m = code(lire(`${FACT}.sql`));
  assert.equal((m.match(/drop policy /g) ?? []).length, 4);
  for (const t of ['invoices', 'invoice_lines', 'quotes', 'quote_lines']) {
    assert.match(m, new RegExp(`drop policy "admin full ${t}" on public\\.${t};`), t);
  }
  assert.doesNotMatch(m, /drop policy "client reads own/);
  assert.doesNotMatch(m, /drop policy "[a-z_]+_admin_all"/);
});

test('RLS-PERF-2 : 6 doublons exacts, aucune table hors périmètre', () => {
  const m = code(lire(`${PERF2}.sql`));
  assert.equal((m.match(/drop policy /g) ?? []).length, 6);
  for (const t of ['projects', 'projet_versions', 'revue_commentaires', 'usage_couts', 'admin_users']) {
    assert.doesNotMatch(m, new RegExp(`on public\\.${t}\\b`), t);
  }
});

test('RLS-PERF-1 : marquée appliquée, retour arrière réécrit en UN bloc DO sans table temporaire', () => {
  const lignes = lire(`${RLS1}.sql`).split('\n');
  assert.match(lignes[0], /^-- \[APPLIQUÉE EN PRODUCTION\] .*NE PAS RÉAPPLIQUER\.$/);
  assert.match(lignes[2], /^-- Registre : docs\/mon-petit-promoteur\/MIGRATIONS-APPLIQUEES\.md/);
  assert.doesNotMatch(lignes.slice(0, 8).join('\n'), /NON APPLIQUÉE/);
  unSeulBlocDo(`${RLS1}_rollback.sql`);
  // les 125 politiques sont toujours là, dans le bloc
  assert.equal((code(lire(`${RLS1}_rollback.sql`)).match(/^\s+\(\$t\$[a-z0-9_]+\$t\$, \$t\$[^$]+\$t\$, \$t\$(SELECT|INSERT|UPDATE|DELETE|ALL)\$t\$/gm) ?? []).length, 125);
  assert.match(lire('../../docs/mon-petit-promoteur/MIGRATIONS-APPLIQUEES.md'), /20261217140000_rls_perf_1_initplan\.sql/);
});
