// ANALYSE-RAPIDE-SERVEUR-1 (18/12/2026) — node --import ./scripts/crochets-tests.mjs --test src/lib/billing/analyseRapideServeur.test.ts
// Le remboursement de l'analyse rapide est décidé par le serveur : interrupteur site, lecture de la décision du serveur,
// câblage de la page, forme des 2 migrations (un seul bloc DO, gardes, retour arrière, vérification = 1 SELECT).
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { corpsErreurFonction, lireClotureServeur, REMBOURSEMENT_SERVEUR_ACTIF } from './analyseRapideServeur.ts';

const lire = (chemin: string): string => readFileSync(new URL(chemin, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const PAGE = lire('../../spaces/shared/pages/quick-analysis/QuickAnalysisPage.tsx');
const MOTEUR = lire('../../spaces/shared/pages/quick-analysis/useValuationEngine.ts');
const QUOTA = lire('./analyseRapideQuota.ts');
const MIG = '../../../supabase/migrations_a_decider/';
const M1 = `${MIG}20261218110000_analyse_rapide_serveur_1_cloture`;
const M2 = `${MIG}20261218110100_analyse_rapide_serveur_2_fermer_remboursement`;

test('interrupteur site éteint par défaut (hors Vite : import.meta.env absent)', () => {
  assert.equal(REMBOURSEMENT_SERVEUR_ACTIF, false);
  assert.match(lire('./analyseRapideServeur.ts'), /VITE_ANALYSE_RAPIDE_REMBOURSEMENT_SERVEUR === "actif"/);
});

test('lireClotureServeur : lit `analyseRapide` (succès ou erreur), null sinon', () => {
  assert.deepEqual(lireClotureServeur({ estimatedValue: 1, analyseRapide: { statut: 'termine', rembourse: false, raison: null } }),
    { statut: 'termine', rembourse: false, raison: null });
  assert.deepEqual(lireClotureServeur({ error: 'x', analyseRapide: { statut: 'rembourse', rembourse: true, raison: null } }),
    { statut: 'rembourse', rembourse: true, raison: null });
  // seul `true` vaut remboursement
  assert.equal(lireClotureServeur({ analyseRapide: { rembourse: 'true' } })!.rembourse, false);
  for (const v of [null, undefined, 'x', {}, { analyseRapide: null }, { analyseRapide: 'oui' }]) assert.equal(lireClotureServeur(v), null);
});

test('corpsErreurFonction : corps JSON de la Response portée par FunctionsHttpError.context ; null sinon', async () => {
  const r = new Response(JSON.stringify({ error: 'e', analyseRapide: { rembourse: true } }), { status: 400 });
  assert.deepEqual(await corpsErreurFonction({ context: r }), { error: 'e', analyseRapide: { rembourse: true } });
  assert.equal(await corpsErreurFonction({ context: new Response('pas du json', { status: 500 }) }), null);
  assert.equal(await corpsErreurFonction(new Error('réseau')), null);
  assert.equal(await corpsErreurFonction(null), null);
});

test('page, interrupteur allumé : réservation après géocodage, ticket confié au serveur, AUCUN remboursement navigateur', () => {
  const debut = PAGE.indexOf('if (REMBOURSEMENT_SERVEUR_ACTIF) {');
  assert.ok(debut > 0);
  const fin = PAGE.indexOf('const reservation = await reserverAnalyseRapide(', debut);
  const branche = PAGE.slice(debut, fin);
  assert.match(branche, /avantMoteur: async \(\) => \{\n\s+const r = await reserverAnalyseRapide\(/);
  assert.match(branche, /return \{ continuer: true, ticket: r\.ticket \};/);
  assert.match(branche, /surCloture: \(c\) => \{ cloture = c; \}/);
  assert.doesNotMatch(branche, /rembourserAnalyseRapide|confirmerAnalyseRapide|refund_quick_analysis|confirm_quick_analysis/);
  assert.match(branche, /\n      return;\n    \}\n\n\s*$/, 'la branche se termine par return : l’ancien parcours n’est pas rejoué');
});

test('page, interrupteur éteint : ancien parcours conservé (réserver → run(input) → confirmer / rembourser)', () => {
  const ancien = PAGE.slice(PAGE.indexOf('const reservation = await reserverAnalyseRapide('));
  assert.match(ancien, /const input: EngineInput = construireEntree\(form\);\n    const reussi = await run\(input\);/);
  assert.match(ancien, /void confirmerAnalyseRapide\(reservation\);/);
  assert.match(ancien, /const rembourse = await rembourserAnalyseRapide\(reservation\);/);
});

test('moteur : sans options, corps et parcours inchangés ; avec options, ticket ajouté et décision du serveur relayée', () => {
  assert.match(MOTEUR, /body: options\?\.avantMoteur && ticketAnalyseRapide\n\s+\? \{ \.\.\.payload, ticketAnalyseRapide \}\n\s+: payload,/);
  assert.match(MOTEUR, /if \(options\?\.avantMoteur\) \{\n\s+\/\/ Réservation APRÈS le géocodage/);
  // la réservation vient après le contrôle « Adresse introuvable »
  assert.ok(MOTEUR.indexOf('Adresse introuvable') < MOTEUR.indexOf('await options.avantMoteur()'));
  assert.match(MOTEUR, /lireClotureServeur\(error \? await corpsErreurFonction\(error\) : data\)/);
});

test('analyseRapideQuota : allumé → rembourserAnalyseRapide / confirmerAnalyseRapide n’appellent plus la base', () => {
  assert.match(QUOTA, /export async function rembourserAnalyseRapide\(reservation: ReservationAnalyse\): Promise<boolean> \{\n(?:  \/\/.*\n)?  if \(REMBOURSEMENT_SERVEUR_ACTIF\) return false;/);
  assert.match(QUOTA, /export async function confirmerAnalyseRapide\(reservation: ReservationAnalyse\): Promise<void> \{\n(?:  \/\/.*\n)?  if \(REMBOURSEMENT_SERVEUR_ACTIF\) return;/);
});

test('migrations : UN bloc DO chacune (migration et retour), lock_timeout, gardes « Rien n’est fait », vérification = 1 SELECT', () => {
  for (const base of [M1, M2]) {
    for (const f of [`${base}.sql`, `${base}_rollback.sql`]) {
      const sql = lire(f);
      const sansCommentaires = sql.replace(/^--.*$/gm, '').trim();
      assert.equal((sansCommentaires.match(/^do \$do\$/gm) ?? []).length, 1, f);
      assert.ok(sansCommentaires.startsWith('do $do$') && sansCommentaires.endsWith('$do$;'), f);
      assert.match(sql, /perform set_config\('lock_timeout', '5s', true\);/, f);
      assert.match(sql, /Rien n''est fait\./, f);
    }
    const v = lire(`${base}.verification.sql`).replace(/^--.*$/gm, '').trim();
    assert.ok(/^(with|select)\b/.test(v) && v.endsWith(';') && v.split(';').length === 2, base);
  }
});

test('migration 1 : fonction SECURITY DEFINER réservée à service_role ; migration 2 : refund_quick_analysis retirée à authenticated', () => {
  const m1 = lire(`${M1}.sql`);
  assert.match(m1, /create function public\.cloturer_analyse_rapide_serveur\(p_ticket uuid, p_user uuid, p_reussi boolean\)/);
  assert.match(m1, /security definer\n\s+set search_path to 'public'/);
  assert.match(m1, /revoke all on function public\.cloturer_analyse_rapide_serveur\(uuid, uuid, boolean\) from public, anon, authenticated;/);
  assert.match(m1, /grant execute on function public\.cloturer_analyse_rapide_serveur\(uuid, uuid, boolean\) to service_role;/);
  const m2 = lire(`${M2}.sql`);
  assert.match(m2, /revoke execute on function public\.refund_quick_analysis\(uuid\) from authenticated, anon, public;/);
  assert.match(m2, /appliquez d''abord la migration 1\/2/);
  assert.match(lire(`${M2}_rollback.sql`), /grant execute on function public\.refund_quick_analysis\(uuid\) to authenticated;/);
});
