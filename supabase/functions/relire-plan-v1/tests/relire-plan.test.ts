// supabase/functions/relire-plan-v1/tests/relire-plan.test.ts
// RELECTURE-PLANS-1 — Edge relire-plan-v1 avec Anthropic SIMULÉ (aucun appel réseau) et jetons simulés en mémoire :
// réservation du plafond avant l'appel, règlement au coût réel, remboursement si rien d'exploitable, refus si solde
// insuffisant (le solde ne devient jamais négatif). Plan FICTIF.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- lecture libre des réponses JSON */
// deno-lint-ignore-file no-explicit-any
import * as na from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { traiterRelecture, type DependancesRelecture, type ResultatReservation } from '../handler.ts';
import { debitRelecture, NOM_OUTIL_REPONSE, plafondRelecture, validerEntreeRelecture } from '../../_shared/plans/relecture.ts';
import { pngFactice, PLAN } from '../../_shared/plans/relecture.fixtures.ts';
// TESTS-ROUGES-1 : fins de ligne Windows (CRLF, conversion de Git) neutralisées À LA LECTURE ; ce qui est vérifié ne change pas.
const sansCR = (s: string): string => s.replace(/\r\n/g, '\n');

const UID = '0a0a0a0a-0000-4000-8000-000000000001';
const CONV = '0c0c0c0c-0000-4000-8000-000000000002';
const MODELE = 'claude-sonnet-4-6';
const corps = { image_png_base64: pngFactice(1568, 1109), plan: PLAN, page: 1, conversation_id: CONV };
const requete = (c: unknown = corps, methode = 'POST') => new Request('http://local/relire-plan-v1', { method: methode, headers: { 'content-type': 'application/json' }, body: methode === 'POST' ? JSON.stringify(c) : undefined });

const SORTIE_OK = { lisible: true, pieces: [
  { piece_id: 'p1', verdict: 'surface_a_corriger', valeur_vue: '24,70', texte_lu: 'Séjour 24,70 m²', justification: 'Étiquette au centre.' },
  { piece_id: 'p2', verdict: 'ok', valeur_vue: null, texte_lu: null, justification: 'Concorde.' },
], remarque: null };
const reponseApi = (input: unknown, usage = { input_tokens: 4200, output_tokens: 350 }) => ({ status: 200, json: { content: [{ type: 'tool_use', name: NOM_OUTIL_REPONSE, input }], usage } });

/** Comptes simulés : même sémantique que copilot_reserve/settle/refund_credits (solde jamais négatif). */
function banc(solde: number, api: (c: any) => Promise<{ status: number; json: unknown }>) {
  const etat = { solde, reservations: new Map<string, { montant: number; statut: string }>(), appels: [] as any[], journal: [] as string[] };
  const d: DependancesRelecture = {
    userId: UID, modele: MODELE,
    reserver: async ({ montant, conversationId }): Promise<ResultatReservation> => {
      etat.journal.push(`reserver:${montant}:${conversationId}`);
      if (etat.solde < montant) return { ok: false, code: 'solde_insuffisant', solde: etat.solde };
      etat.solde -= montant;
      const id = `r${etat.reservations.size + 1}`;
      etat.reservations.set(id, { montant, statut: 'reserved' });
      return { ok: true, reservationId: id, solde: etat.solde };
    },
    regler: async ({ reservationId, montant }) => {
      const r = etat.reservations.get(reservationId)!;
      const final = Math.max(1, montant);
      const complement = Math.min(Math.max(0, final - r.montant), Math.max(0, etat.solde));
      etat.solde += r.montant - (Math.min(final, r.montant) + complement);
      r.statut = 'settled'; r.montant = Math.min(final, r.montant) + complement;
      etat.journal.push(`regler:${r.montant}`);
    },
    rembourser: async ({ reservationId }) => {
      const r = etat.reservations.get(reservationId)!;
      etat.solde += r.montant; r.statut = 'refunded';
      etat.journal.push('rembourser');
    },
    appelerAnthropic: async (c) => { etat.appels.push(c); return api(c); },
    conversationDeLAppelant: async (id) => id === CONV,
  };
  return { d, etat };
}
const plafond = () => { const v = validerEntreeRelecture(corps); if (!v.ok) throw new Error(); return plafondRelecture(v.entree, MODELE).jetons; };

Deno.test('relecture réussie : plafond réservé AVANT l’appel, règlement au coût réel, différence rendue', async () => {
  const { d, etat } = banc(50, async () => reponseApi(SORTIE_OK));
  const r = await traiterRelecture(requete(), d);
  na.equal(r.status, 200);
  const j = await r.json() as any;
  na.equal(j.ok, true);
  const reel = debitRelecture(MODELE, 4200, 350);
  na.equal(j.cout.jetons, reel);
  na.equal(j.cout.jetons_reserves, plafond());
  na.equal(j.cout.modele, MODELE);
  na.equal(j.cout.eur_ht, reel / 10);
  na.deepEqual(etat.journal, [`reserver:${plafond()}:${CONV}`, `regler:${reel}`]);
  na.equal(etat.solde, 50 - reel);
  na.equal(etat.appels.length, 1);
  na.equal(etat.appels[0].model, MODELE);
  na.equal(etat.appels[0].messages[0].content[0].type, 'image');
  na.deepEqual(j.relecture.pieces.map((p: any) => p.verdict), ['surface_a_corriger', 'ok', 'non_relue']);
});

Deno.test('solde insuffisant : 402, AUCUN appel au modèle, solde inchangé', async () => {
  const { d, etat } = banc(1, async () => reponseApi(SORTIE_OK));
  const r = await traiterRelecture(requete(), d);
  na.equal(r.status, 402);
  const j = await r.json() as any;
  na.equal(j.code, 'solde_insuffisant');
  na.match(j.message, /Solde insuffisant/);
  na.equal(j.jetons_requis, plafond());
  na.equal(etat.appels.length, 0);
  na.equal(etat.solde, 1);
});

Deno.test('réponse du modèle inventée ou mal formée : remboursement intégral, 502', async () => {
  for (const api of [
    async () => reponseApi({ lisible: 'oui' }),
    async () => ({ status: 200, json: { content: [{ type: 'text', text: '{"lisible":true}' }] } }),
    async () => ({ status: 529, json: { type: 'error' } }),
    async () => { throw new Error('réseau coupé'); },
  ]) {
    const { d, etat } = banc(20, api as any);
    const r = await traiterRelecture(requete(), d);
    na.equal(r.status, 502);
    na.match((await r.json() as any).message, /Aucun jeton n’a été débité/);
    na.equal(etat.solde, 20);
    na.equal(etat.journal.at(-1), 'rembourser');
  }
});

Deno.test('propositions inventées écartées mais réponse exploitable : débit au coût réel, rien proposé', async () => {
  const { d } = banc(20, async () => reponseApi({ lisible: true, pieces: [{ piece_id: 'p1', verdict: 'surface_a_corriger', valeur_vue: '30', texte_lu: 'Séjour', justification: 'Estimée.' }] }));
  const j = await (await traiterRelecture(requete(), d)).json() as any;
  na.equal(j.ok, true);
  na.equal(j.relecture.rejetees.length, 1);
  na.ok(j.relecture.pieces.every((p: any) => p.verdict === 'non_relue'));
});

Deno.test('usage absent : débit borné au plafond réservé ; usage énorme : jamais plus que le plafond', async () => {
  const sansUsage = banc(20, async () => ({ status: 200, json: { content: [{ type: 'tool_use', name: NOM_OUTIL_REPONSE, input: SORTIE_OK }] } }));
  na.equal((await (await traiterRelecture(requete(), sansUsage.d)).json() as any).cout.jetons, plafond());
  const enorme = banc(20, async () => reponseApi(SORTIE_OK, { input_tokens: 900_000, output_tokens: 90_000 }));
  na.equal((await (await traiterRelecture(requete(), enorme.d)).json() as any).cout.jetons, plafond());
  na.equal(enorme.etat.solde, 20 - plafond());
});

Deno.test('entrée invalide, méthode, conversation d’un autre compte', async () => {
  const { d, etat } = banc(20, async () => reponseApi(SORTIE_OK));
  na.equal((await traiterRelecture(requete({ ...corps, image_png_base64: 'xx' }), d)).status, 400);
  na.equal((await traiterRelecture(requete({ ...corps, plan: { ...PLAN, pieces: [] } }), d)).status, 400);
  na.equal((await traiterRelecture(requete(corps, 'GET'), d)).status, 405);
  na.equal(etat.appels.length, 0);
  await traiterRelecture(requete({ ...corps, conversation_id: '0c0c0c0c-0000-4000-8000-000000000099' }), d);
  na.equal(etat.journal[0], `reserver:${plafond()}:null`);
});

Deno.test('index.ts : appelant utilisateur exigé, clé anon refusée, RPC de jetons au service_role, modèle Sonnet du chat', () => {
  const src = sansCR(readFileSync(new URL('../index.ts', import.meta.url), 'utf8'));
  na.match(src, /identifierAppelant\(req, \['utilisateur'\]\)/);
  na.match(src, /Deno\.env\.get\('COPILOT_MODEL_SONNET'\) \?\? modelesDesPaliers/);
  for (const rpc of ['copilot_reserve_credits', 'copilot_settle_credits', 'copilot_refund_credits']) na.match(src, new RegExp(`admin\\.rpc\\('${rpc}'`));
  na.match(src, /p_user_id: userId/);
  na.ok(!/\bfetch\(/.test(sansCR(readFileSync(new URL('../handler.ts', import.meta.url), 'utf8'))), 'handler sans réseau');
  const config = sansCR(readFileSync(new URL('../../../config.toml', import.meta.url), 'utf8'));
  na.match(config, /\[functions\.relire-plan-v1\]\n(#[^\n]*\n)*verify_jwt = true/);
});
