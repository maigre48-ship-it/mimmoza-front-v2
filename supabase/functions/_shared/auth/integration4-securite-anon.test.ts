// supabase/functions/_shared/auth/integration4-securite-anon.test.ts
// INTEGRATION-4 — migration 20261202090000_integration4_securite_anon (NON appliquée) : contrôle statique du SQL et des
// appelants. Aucune base n'est touchée (pas de base de test : la seule base est la production, en lecture seule).
import * as na from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const racine = fileURLToPath(new URL('../../../../', import.meta.url));
const lire = (p: string) => readFileSync(join(racine, p), 'utf8');
const MIG = 'supabase/migrations/20261202090000_integration4_securite_anon.sql';
const RET = 'supabase/migrations_rollback/20261202090000_integration4_securite_anon_rollback.sql';
/** SQL sans les commentaires « -- » (les explications citent des commandes non exécutées). */
const code = (sql: string) => sql.split(/\r?\n/).map((l) => l.replace(/--.*$/, '')).join('\n');

function fichiers(dossier: string, ext: RegExp, acc: string[] = []): string[] {
  for (const nom of readdirSync(join(racine, dossier))) {
    if (nom === 'node_modules' || nom.startsWith('.')) continue;
    const rel = join(dossier, nom);
    if (statSync(join(racine, rel)).isDirectory()) fichiers(rel, ext, acc);
    else if (ext.test(nom)) acc.push(rel);
  }
  return acc;
}

Deno.test('INTEGRATION-4 sécurité — spatial_ref_sys : écriture retirée, lecture gardée, RLS NON activée', () => {
  const sql = code(lire(MIG));
  na.match(sql, /revoke insert, update, delete, truncate, references, trigger on table public\.spatial_ref_sys from anon, authenticated;/);
  na.doesNotMatch(sql, /revoke[^;]*\bselect\b[^;]*spatial_ref_sys/i, 'la lecture reste');
  na.doesNotMatch(sql, /enable row level security/i);
  na.match(sql, /exception when insufficient_privilege/);
});

Deno.test('INTEGRATION-4 sécurité — is_current_user_admin et st_estimatedextent ×3 fermées à anon ET à PUBLIC, rendues à authenticated', () => {
  const sql = code(lire(MIG));
  for (const sig of ['public.is_current_user_admin()', 'public.st_estimatedextent(text, text)', 'public.st_estimatedextent(text, text, text)', 'public.st_estimatedextent(text, text, text, boolean)']) {
    na.ok(sql.includes(`'${sig}'`), sig);
  }
  na.match(sql, /revoke execute on function %s from public, anon/);
  na.match(sql, /grant execute on function %s to authenticated, service_role/);
  na.doesNotMatch(sql, /revue_|report_client_error/, 'liens de revue et rapport d\'erreur non touchés');
  na.match(sql, /alter policy sources_donnees_lecture_admin on public\.sources_donnees_reference to authenticated;/);
  const ret = code(lire(RET));
  na.match(ret, /grant execute on function %s to public, anon/);
  na.match(ret, /alter policy sources_donnees_lecture_admin on public\.sources_donnees_reference to public;/);
});

Deno.test('INTEGRATION-4 sécurité — dépendances : site et fonctions Edge n\'appellent is_current_user_admin qu\'APRÈS avoir vérifié la session', () => {
  const site = fichiers('src', /\.(ts|tsx)$/).filter((f) => /rpc\(\s*["']is_current_user_admin["']/.test(lire(f)));
  na.deepEqual(site.map((f) => f.replace(/\\/g, '/')).sort(), ['src/components/billing/RequirePlan.tsx', 'src/spaces/admin/services/adminAccess.ts']);
  const requirePlan = lire('src/components/billing/RequirePlan.tsx');
  na.ok(requirePlan.indexOf('if (!userId)') < requirePlan.indexOf('supabase.rpc("is_current_user_admin")'));
  const adminAccess = lire('src/spaces/admin/services/adminAccess.ts');
  na.ok(adminAccess.indexOf('if (userError || !user) return false;') < adminAccess.indexOf('supabase.rpc("is_current_user_admin")'));
  const tout = [...fichiers('src', /\.(ts|tsx)$/), ...fichiers('supabase/functions', /\.(ts|js|mjs)$/)];
  na.deepEqual(tout.filter((f) => !f.endsWith('integration4-securite-anon.test.ts') && /st_estimatedextent/i.test(lire(f))), [], 'st_estimatedextent : aucun appel');
  // Fonctions Edge : 7 appelants (décision n° 11, 14/12 : + admin-tarifs-v1, tarifs modifiables depuis l'admin), tous avec le client UTILISATEUR (jeton de la requête) et APRÈS auth.getUser() réussi
  // (401 sinon) : l'appel part toujours sous le rôle authenticated, qui garde EXECUTE.
  const edge = fichiers('supabase/functions', /\.(ts|js|mjs)$/).filter((f) => !f.endsWith('integration4-securite-anon.test.ts') && /rpc\(\s*'is_current_user_admin'/.test(lire(f)));
  na.deepEqual(edge.map((f) => f.replace(/\\/g, '/').split('/')[2]).sort(), ['admin-society-agents', 'admin-tarifs-v1', 'agent-commercial-generate', 'agent-commercial-health', 'agent-commercial-integration-status', 'agent-commercial-oauth-start', 'agent-communication-campaign']);
  for (const f of edge) {
    const s = lire(f);
    const rpc = s.indexOf("rpc('is_current_user_admin')");
    const avant = s.slice(0, rpc);
    na.ok(/userClient\.rpc\('is_current_user_admin'\)/.test(s), `${f} : client utilisateur`);
    na.ok(avant.lastIndexOf('auth.getUser()') > -1 && avant.lastIndexOf('401') > avant.lastIndexOf('auth.getUser()'), `${f} : session vérifiée (401) avant l'appel`);
  }
});
