// MISSION-CHAT-1 (manque 3) — branchement : route posée seulement interrupteur allumé ; RPC lecture seule, admin seulement.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const lire = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8');

test('route /admin/missions-carte derrière VITE_ADMIN_MISSIONS_CARTE=actif', () => {
  const app = lire('../../../App.tsx');
  assert.match(app, /ADMIN_MISSIONS_CARTE_ACTIF = import\.meta\.env\.VITE_ADMIN_MISSIONS_CARTE === "actif"/);
  assert.match(app, /\{ADMIN_MISSIONS_CARTE_ACTIF && <Route path="missions-carte"/);
});

test('page : une seule lecture, par la RPC administrateur ; aucune écriture', () => {
  const p = lire('../pages/MissionsCarte.tsx');
  assert.match(p, /supabase\.rpc\("admin_missions_carte_tableau_bord"/);
  assert.doesNotMatch(p, /\.(insert|update|upsert|delete)\(/);
});

test('migration à décider : garde administrateur, aucune écriture, retour arrière fourni', () => {
  const sql = lire('../../../../supabase/migrations_a_decider/20261212120000_admin_missions_carte_tableau_bord.sql');
  assert.match(sql, /if not coalesce\(public\.is_current_user_admin\(\), false\) then/);
  assert.match(sql, /revoke all on function public\.admin_missions_carte_tableau_bord\(timestamptz\) from public, anon;/);
  const code = sql.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n');
  assert.doesNotMatch(code, /\b(insert|update|delete|alter table|create table|drop table)\b/i);
  assert.match(lire('../../../../supabase/migrations_a_decider/20261212120000_admin_missions_carte_tableau_bord_rollback.sql'), /drop function if exists public\.admin_missions_carte_tableau_bord\(timestamptz\);/);
});
