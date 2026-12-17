// src/spaces/admin/lib/secuAudit2Migrations.test.ts
// SECU-AUDIT-2 (17/12/2026) — forme des 4 migrations à décider (spatial_ref_sys, écritures anonymes, fonctions DVF,
// RLS-PERF-3). Lecture des fichiers SQL seulement : aucune base, aucun réseau. Lancement : npm test.
// Banc PostgreSQL jetable : supabase/migrations_a_decider/essai/essai-secu-audit-2.sh.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const DOSSIER = '../../../../supabase/migrations_a_decider/';
const lire = (f: string) => readFileSync(new URL(`${DOSSIER}${f}`, import.meta.url), 'utf8');
const code = (sql: string) => sql.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n');

const M1 = '20261218090000_secu_audit_2_spatial_ref_sys';
const M2 = '20261218090100_secu_audit_2_anon_ecritures';
const M3 = '20261218090200_secu_audit_2_dvf_anon';
const M4 = '20261218090300_rls_perf_3_fusion_lecture';
const TOUTES = [M1, M2, M3, M4];

function unSeulBlocDo(f: string) {
  const c = code(lire(f)).trim();
  assert.match(c, /^do \$do\$\n/, `${f} : doit commencer par « do $do$ »`);
  assert.match(c, /\n\$do\$;$/, `${f} : doit finir par « $do$; »`);
  assert.equal(c.split('$do$').length, 3, `${f} : un seul bloc DO`);
  assert.doesNotMatch(c, /create\s+temp(orary)?\s+table/i, `${f} : aucune table temporaire`);
  assert.doesNotMatch(c, /^\s*(begin|commit);\s*$/im, `${f} : pas de begin / commit hors du bloc`);
  assert.match(c, /set_config\('lock_timeout', '5s', true\)/, `${f} : lock_timeout`);
  assert.match(c, /Rien n''est fait/, `${f} : garde`);
}

test('SECU-AUDIT-2 : migration et retour = un seul bloc DO, UTF-8 sans BOM, gardes ; contrôle final dans les migrations', () => {
  for (const base of TOUTES) {
    for (const suffixe of ['.sql', '.verification.sql', '_rollback.sql']) {
      const brut = readFileSync(new URL(`${DOSSIER}${base}${suffixe}`, import.meta.url));
      assert.notEqual(brut[0], 0xef, `${base}${suffixe} : BOM interdit`);
      assert.doesNotThrow(() => new TextDecoder('utf-8', { fatal: true }).decode(brut));
    }
    unSeulBlocDo(`${base}.sql`);
    unSeulBlocDo(`${base}_rollback.sql`);
    assert.match(code(lire(`${base}.sql`)), /Tout est annulé/, `${base} : contrôle final`);
  }
});

test('Vérifications : UNE seule requête SELECT, sans écriture', () => {
  for (const base of TOUTES) {
    const f = `${base}.verification.sql`;
    const c = code(lire(f)).trim();
    assert.equal(c.split(';').length, 2, `${f} : une seule instruction`);
    assert.match(c, /^(with|select) /, f);
    assert.doesNotMatch(c.replace(/\$t\$[\s\S]*?\$t\$/g, "''"), /\b(insert into|update public|delete from|drop |create |alter |grant |revoke |truncate )/i, f);
  }
});

test('1 (spatial_ref_sys) : déclencheurs posés, jamais supprimés (postgres n\'est pas propriétaire) ; refus 42501 pour anon / authenticated', () => {
  const m = code(lire(`${M1}.sql`));
  assert.match(m, /if current_user in \('anon', 'authenticated'\) then/);
  assert.match(m, /errcode = '42501'/);
  assert.match(m, /before insert or update or delete on public\.spatial_ref_sys/);
  assert.match(m, /before truncate on public\.spatial_ref_sys/);
  assert.match(m, /revoke all on function public\._spatial_ref_sys_lecture_seule\(\) from public, anon, authenticated;/);
  assert.doesNotMatch(m, /alter table|enable row level security|revoke [^;]* on (table )?public\.spatial_ref_sys/i, 'aucun ALTER / REVOKE sur la table (propriétaire supabase_admin)');
  assert.doesNotMatch(m, /\bdelete from public\.spatial_ref_sys/i, 'la sonde ne supprime jamais de ligne');
  const rb = code(lire(`${M1}_rollback.sql`));
  assert.doesNotMatch(rb, /drop trigger/i, 'retour : neutralise la fonction (DROP TRIGGER impossible pour postgres)');
  // marqueurs lus par les gardes et la vérification (commentaires DANS le corps de la fonction)
  assert.match(lire(`${M1}_rollback.sql`), /-- SECU-AUDIT-2 : NEUTRE/);
  assert.match(lire(`${M1}.sql`), /-- SECU-AUDIT-2 : ACTIF/);
});

test('2 (anon) : politique anonyme supprimée, droits d\'anon retirés, service_role intouché', () => {
  const m = code(lire(`${M2}.sql`));
  assert.match(m, /drop policy "Anonymous can insert items" on public\.sourcing_items;/);
  assert.match(m, /revoke all on table public\.sourcing_items from anon;/);
  assert.match(m, /revoke all on table public\.analyses from anon;/);
  assert.doesNotMatch(m, /revoke[^;]*(service_role|authenticated)/i);
});

test('3 (DVF) : anon et PUBLIC seulement ; authenticated et service_role gardent EXECUTE', () => {
  const m = code(lire(`${M3}.sql`));
  assert.equal((m.match(/revoke execute on function public\.[a-z_0-9]+\([^)]*\) from anon, public;/g) ?? []).length, 4);
  assert.doesNotMatch(m, /revoke[^;]*(authenticated|service_role)/i);
  assert.doesNotMatch(m, /create (or replace )?function|alter function/i, 'aucune fonction créée ni modifiée');
});

test('4 (RLS-PERF-3) : 6 politiques → 3, conditions d\'origine reprises', () => {
  const m = code(lire(`${M4}.sql`));
  assert.equal((m.match(/create policy /g) ?? []).length, 3);
  assert.equal((m.match(/drop policy /g) ?? []).length, 6);
  assert.equal((m.match(/to authenticated/g) ?? []).length, 3);
  assert.equal((code(lire(`${M4}_rollback.sql`)).match(/create policy /g) ?? []).length, 6);
});
