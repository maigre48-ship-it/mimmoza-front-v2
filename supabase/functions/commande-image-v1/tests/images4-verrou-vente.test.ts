// IMAGES-4 — verrou de vente de commande-image-v1 : FERMÉE par défaut ; ouverte si M14 est « disponible » dans la grille
// en vigueur, ou pour un compte de la liste d'essai (RENDU_COMMANDES_ESSAI). Base et exécutants SIMULÉS : aucun réseau.
// node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/commande-image-v1/tests/images4-verrou-vente.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { traiterCommandeImageVerrouillee } from '../handler.ts';
import type { DependancesCommande, PortCommandes } from '../../_shared/rendu/commande.ts';
import { ExecuteurPcAlbe, ExecuteurRunPod } from '../../_shared/rendu/executeurs.ts';
import { etatVente, lireComptesEssai, MESSAGE_VENTE_FERMEE, RAISON_VENTE_FERMEE, statutModuleImage } from '../../_shared/rendu/venteImages.ts';
import { executerOutilCommandeImage } from '../../copilot-chat/agent/commande-image.ts';

const A = '00000000-0000-4000-8000-00000000000a'; // compte d'essai
const B = '00000000-0000-4000-8000-00000000000b'; // autre compte
const SRC_A = '10000000-0000-4000-8000-000000000001';
const SRC_B = '10000000-0000-4000-8000-000000000002';
const appelsReseau: string[] = [];
const fetchInterdit = (async (u: string) => { appelsReseau.push(u); throw new Error('aucun appel réseau'); }) as unknown as typeof fetch;

interface Espion { lectures: number; reservations: number; soumissions: number }
function deps(): { d: DependancesCommande; e: Espion } {
  const e: Espion = { lectures: 0, reservations: 0, soumissions: 0 };
  const port: PortCommandes = {
    lireTravailSource: async (u, id) => {
      e.lectures++;
      if (u === A && id === SRC_A) return { id, user_id: A, type: 'image', statut: 'termine', fiche: { b: 1 }, options: {} };
      if (u === B && id === SRC_B) return { id, user_id: B, type: 'image', statut: 'termine', fiche: { b: 1 }, options: {} };
      return null;
    },
    reserver: async () => { e.reservations++; return { ok: true, commandeId: '20000000-0000-4000-8000-000000000001', deja: false, soldeRestant: 3510 }; },
    marquerSoumise: async () => {},
    lireCommande: async () => null,
    regler: async () => ({ dejaRegle: false, jetonsFactures: 0, jetonsRembourses: 0 }),
    urlSignee: async () => null,
  };
  const d: DependancesCommande = {
    port,
    executeurs: {
      pc_albe: new ExecuteurPcAlbe({ inserer: async () => { e.soumissions++; return 'job-1'; }, lire: async () => null, annuler: async () => {} }),
      runpod: new ExecuteurRunPod({ apiKey: null, endpointId: null, usdParSeconde: 0.0004, usdVersEur: 0.95 }, fetchInterdit),
    },
    executeurSouhaite: undefined, secretDevis: 'secret-de-test-assez-long', maintenant: () => Date.UTC(2026, 11, 3),
  };
  return { d, e };
}
const post = (corps: unknown) => new Request('https://exemple.invalid/commande-image-v1', { method: 'POST', body: JSON.stringify(corps) });
const FERME = { comptesEssai: [] as string[] };
const ESSAI_A = { comptesEssai: [A] };
const M14_OUVERT = { comptesEssai: [] as string[], statutModule: 'disponible' as const };

test('grille en vigueur : M14 est « bientôt » → vente FERMÉE par défaut, pour tout compte', () => {
  assert.equal(statutModuleImage(), 'bientot');
  assert.deepEqual(etatVente(A, FERME), { ouverte: false, raison: RAISON_VENTE_FERMEE });
  assert.deepEqual(etatVente(B, { comptesEssai: lireComptesEssai(undefined) }), { ouverte: false, raison: RAISON_VENTE_FERMEE });
  assert.equal(etatVente(A, { comptesEssai: [], statutModule: 'retire' }).ouverte, false);
  assert.equal(etatVente(A, { comptesEssai: [], statutModule: null }).ouverte, false, 'module absent du catalogue : fermé');
  assert.doesNotMatch(RAISON_VENTE_FERMEE + MESSAGE_VENTE_FERMEE, /M14|Albé|PC|runpod|catalogue|essai/i);
});

test('secret RENDU_COMMANDES_ESSAI : uuid seulement, séparateurs souples, casse ignorée', () => {
  assert.deepEqual(lireComptesEssai(''), []);
  assert.deepEqual(lireComptesEssai('pas-un-uuid, *, ;'), []);
  assert.deepEqual(lireComptesEssai(` ${A.toUpperCase()} ; ${B},${A}\n`), [A, B]);
  assert.equal(etatVente(A.toUpperCase(), { comptesEssai: lireComptesEssai(A) }).ouverte, true);
  assert.equal(etatVente('', { comptesEssai: [''] }).ouverte, false);
});

test('fermée : « capacites » → ouverte: false + raison ; devis et confirmer refusés, RIEN lu ni réservé', async () => {
  const { d, e } = deps();
  const r0 = await traiterCommandeImageVerrouillee(post({ action: 'capacites' }), B, d, FERME);
  assert.equal(r0.status, 200);
  assert.deepEqual(await r0.json(), { ok: true, etape: 'capacites', ouverte: false, raison: RAISON_VENTE_FERMEE, capacites: null });
  const r1 = await traiterCommandeImageVerrouillee(post({ action: 'devis', source_travail_id: SRC_B, vues: ['face'] }), B, d, FERME);
  assert.equal(r1.status, 403);
  assert.deepEqual(await r1.json(), { ok: false, code: 'vente_fermee', message: MESSAGE_VENTE_FERMEE });
  const r2 = await traiterCommandeImageVerrouillee(post({ action: 'confirmer', jeton_devis: 'x.y' }), B, d, FERME);
  assert.equal(r2.status, 403);
  assert.equal((await r2.json()).code, 'vente_fermee');
  assert.deepEqual(e, { lectures: 0, reservations: 0, soumissions: 0 });
});

test('M14 ouvert dans la grille : tout compte reçoit devis et commande', async () => {
  const { d, e } = deps();
  const c = await (await traiterCommandeImageVerrouillee(post({ action: 'capacites' }), B, d, M14_OUVERT)).json();
  assert.equal(c.ok, true);
  assert.equal(c.ouverte, true);
  assert.equal(c.capacites, null, 'capacités inchangées (PC : aucune restriction)');
  const r1 = await traiterCommandeImageVerrouillee(post({ action: 'devis', source_travail_id: SRC_B, vues: ['face'] }), B, d, M14_OUVERT);
  assert.equal(r1.status, 200);
  const devis = await r1.json();
  assert.equal(devis.devis.jetons, 1490);
  const r2 = await traiterCommandeImageVerrouillee(post({ action: 'confirmer', jeton_devis: devis.jeton_devis }), B, d, M14_OUVERT);
  assert.equal(r2.status, 200);
  assert.equal(e.reservations, 1);
});

test('compte d’essai : ouvert pour lui seul ; un autre compte est refusé', async () => {
  const { d, e } = deps();
  assert.equal((await (await traiterCommandeImageVerrouillee(post({ action: 'capacites' }), A, d, ESSAI_A)).json()).ouverte, true);
  const ra = await traiterCommandeImageVerrouillee(post({ action: 'devis', source_travail_id: SRC_A, vues: ['face'] }), A, d, ESSAI_A);
  assert.equal(ra.status, 200);
  const jetonA = (await ra.json()).jeton_devis;
  const rc = await traiterCommandeImageVerrouillee(post({ action: 'confirmer', jeton_devis: jetonA }), A, d, ESSAI_A);
  assert.equal(rc.status, 200);
  assert.equal(e.reservations, 1);

  const cb = await (await traiterCommandeImageVerrouillee(post({ action: 'capacites' }), B, d, ESSAI_A)).json();
  assert.equal(cb.ouverte, false);
  const rb = await traiterCommandeImageVerrouillee(post({ action: 'devis', source_travail_id: SRC_B, vues: ['face'] }), B, d, ESSAI_A);
  assert.equal(rb.status, 403);
  assert.equal(e.reservations, 1, 'aucune réservation de plus');
});

test('confirmer refusé SANS réservation : devis valable obtenu pendant l’essai, compte retiré de la liste ensuite', async () => {
  const { d, e } = deps();
  const jeton = (await (await traiterCommandeImageVerrouillee(post({ action: 'devis', source_travail_id: SRC_A, vues: ['face', 'aerienne'] }), A, d, ESSAI_A)).json()).jeton_devis;
  assert.equal(typeof jeton, 'string');
  const lecturesAvant = e.lectures;
  const r = await traiterCommandeImageVerrouillee(post({ action: 'confirmer', jeton_devis: jeton }), A, d, FERME);
  assert.equal(r.status, 403);
  assert.match((await r.json()).message, /Aucun jeton n’a été réservé/);
  assert.equal(e.reservations, 0);
  assert.equal(e.soumissions, 0);
  assert.equal(e.lectures, lecturesAvant, 'refus avant toute lecture');
});

test('suivre et annuler restent permis vente fermée (une commande passée se suit et se rembourse)', async () => {
  const { d } = deps();
  const r = await traiterCommandeImageVerrouillee(post({ action: 'suivre', commande_id: '20000000-0000-4000-8000-000000000001' }), B, d, FERME);
  assert.notEqual(r.status, 403);
  assert.notEqual((await r.json()).code, 'vente_fermee');
});

test('outil commander_image du chat : il appelle la fonction, donc passe par le même verrou (rien de réservé)', async () => {
  const { d, e } = deps();
  const appeler = async (corps: Record<string, unknown>) => {
    const r = await traiterCommandeImageVerrouillee(post(corps), B, d, FERME);
    return { statut: r.status, corps: await r.json() as Record<string, unknown> };
  };
  const res = await executerOutilCommandeImage({ operation: 'devis', source_travail_id: SRC_B, vues: ['face'] }, { appeler, texteRecu: 'une image', tour: {}, conversationId: null });
  assert.equal(res.status, 'error');
  assert.match(String(res.message), /bientôt disponible/);
  const res2 = await executerOutilCommandeImage({ operation: 'confirmer', jeton_devis: 'a.b' }, { appeler, texteRecu: 'oui je commande', tour: {}, conversationId: null });
  assert.equal(res2.status, 'error');
  assert.deepEqual(e, { lectures: 0, reservations: 0, soumissions: 0 });
});

test('la fonction déployée (index.ts) passe par le verrou et lit RENDU_COMMANDES_ESSAI', () => {
  const src = readFileSync(new URL('../index.ts', import.meta.url), 'utf8');
  assert.match(src, /traiterCommandeImageVerrouillee\(req,/);
  assert.doesNotMatch(src, /traiterCommandeImage\(/, 'jamais le cœur sans verrou');
  assert.match(src, /lireComptesEssai\(env\('RENDU_COMMANDES_ESSAI'\)\)/);
  assert.deepEqual(appelsReseau, []);
});
