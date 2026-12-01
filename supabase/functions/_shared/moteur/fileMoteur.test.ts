// supabase/functions/_shared/moteur/fileMoteur.test.ts — Intégration MPP 3 : branchement vers la file du service moteur.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- faux client minimal dans le test du port */
// deno-lint-ignore-file no-explicit-any
import * as na from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { blocSuiviMoteur, canonique, cleIdempotenceMoteur, OPERATION_ANALYSER_PLAN, portMoteurSupabase, suiviTravail } from './fileMoteur.ts';

Deno.test('clé d’idempotence = celle du service moteur (vecteur commun avec tests/moteur/moteurAnalysePlan.test.ts du Studio)', async () => {
  const cle = await cleIdempotenceMoteur('11111111-2222-4333-8444-555555555555', OPERATION_ANALYSER_PLAN, { pieces_jointes: ['u/c/20261201-000000-a.pdf'], adresse: 'Paris' });
  na.equal(cle, 'moteur:1f2d40e0deec8661b582084c74379e573330fc176dc762cd358c26ca27658616');
  na.equal(canonique({ b: 1, a: [{ d: 2, c: undefined }] }), '{"a":[{"d":2}],"b":1}');
});

Deno.test('suivi honnête : en file (dépend du PC moteur), en cours, terminé, échec avec la raison, annulé ; aucun délai promis', () => {
  const f = suiviTravail({ statut: 'en_attente' });
  na.equal(f.libelle, 'en file');
  na.match(f.phrase, /PC moteur/);
  na.match(f.phrase, /aucun délai n’est garanti/);
  na.equal(suiviTravail({ statut: 'en_cours', progression: 37.4, etape: 'lecture' }).phrase, 'En cours sur le PC moteur (37 % — lecture).');
  na.equal(suiviTravail({ statut: 'termine' }).libelle, 'terminé');
  na.match(suiviTravail({ statut: 'echec', erreur: 'bail perdu 3 fois' }).phrase, /^Échec : bail perdu 3 fois$/);
  na.equal(suiviTravail({ statut: 'annule' }).libelle, 'annulé');
  for (const s of ['en_attente', 'en_cours', 'termine', 'echec', 'annule'] as const) na.doesNotMatch(suiviTravail({ statut: s }).phrase, /minutes?|secondes?|bientôt|rapidement/i);
});

Deno.test('bloc de suivi du chat : vide sans travail ; sinon état réel par travail', () => {
  na.equal(blocSuiviMoteur([]), '');
  const b = blocSuiviMoteur([
    { id: 'a', operation: OPERATION_ANALYSER_PLAN, statut: 'en_attente', params: { pieces_jointes: ['u/c/20261201-213000-planche-a0.pdf'] } },
    { id: 'b', operation: 'bim-chiffrer', statut: 'echec', erreur: 'Le Studio refuse : aucun bâtiment.' },
  ]);
  na.match(b, /lecture du plan planche-a0\.pdf : EN FILE/);
  na.match(b, /calcul « bim-chiffrer » : ÉCHEC — Échec : Le Studio refuse : aucun bâtiment\./);
  na.match(b, /Ne promets aucun délai/);
});

Deno.test('port Supabase : RPC moteur_job_demander avec les noms de paramètres de la migration T1.5 ; lecture de moteur_jobs (RLS)', async () => {
  const appels: unknown[] = [];
  const requete = (t: string) => {
    const q: any = { filtres: [] as unknown[], eq(c: string, v: unknown) { q.filtres.push([c, v]); return q; }, order() { return q; }, limit() { return q; }, then(ok: (v: unknown) => unknown) { appels.push([t, q.filtres]); return Promise.resolve({ data: [], error: null }).then(ok); } };
    return q;
  };
  const port = portMoteurSupabase({
    rpc: (fn: string, args: Record<string, unknown>) => { appels.push([fn, args]); return Promise.resolve({ data: { deja: false, job: { id: 'j', operation: 'analyser-plan', statut: 'en_attente' } }, error: null }); },
    from: (t: string) => ({ select: () => requete(t) }),
  } as any);
  const r = await port.demander({ projetId: 'p', versionId: 'v', operation: 'analyser-plan', params: { pieces_jointes: ['x'] }, cle: 'moteur:abc', conversationId: 'c' });
  na.equal(r.job.id, 'j');
  na.deepEqual(appels[0], ['moteur_job_demander', { p_projet: 'p', p_version: 'v', p_operation: 'analyser-plan', p_params: { pieces_jointes: ['x'] }, p_livrables: {}, p_cle: 'moteur:abc', p_conversation: 'c' }]);
  await port.travauxRecents('p', 'analyser-plan');
  na.deepEqual(appels[1], ['moteur_jobs', [['projet_id', 'p'], ['operation', 'analyser-plan']]]);
  // Signature de la RPC dans la migration T1.5 copiée du Studio (mêmes noms de paramètres).
  const sql = readFileSync(new URL('../../../migrations/20261201130000_moteur_t15_file.sql', import.meta.url), 'utf8');
  na.match(sql, /moteur_job_demander\(p_projet uuid, p_version uuid, p_operation text, p_params jsonb,\s*p_livrables jsonb, p_cle text, p_conversation uuid default null/);
  const pol = readFileSync(new URL('../../../migrations/20261201150000_moteur_analyse_plans.sql', import.meta.url), 'utf8');
  na.match(pol, /bucket_id = 'copilot-pieces-jointes' and public\.moteur_bail_piece_jointe\(name\)/);
  na.match(pol, /j\.operation = 'analyser-plan'/);
  na.match(pol, /\(j\.params -> 'pieces_jointes'\) \? p_nom/);
  na.doesNotMatch(pol, /for (insert|update|delete)/i, 'lecture seule');
});
