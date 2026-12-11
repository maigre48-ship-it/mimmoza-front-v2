// MAQUETTE-EXPORT (11/12/2026) — « Images & film pro » : commande d'images depuis la maquette 3D de la visite
// (fiche.maquette_architecte) par le circuit EXISTANT (devis signé, réservation, soumission studio_jobs, suivi).
// Exécutants et base SIMULÉS (aucun appel réseau).
// node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/rendu/tests/maquetteExport.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { confirmerCommande, etablirDevis, suivreCommande, type CommandeLue, type DependancesCommande, type PortCommandes } from '../commande.ts';
import { lireDevis } from '../commandeImage.ts';
import { ExecuteurPcAlbe, ExecuteurRunPod, type LigneStudioJob, type PortFileStudio } from '../executeurs.ts';
import { construireMaquetteArchitecte, idSourceMaquette } from '../../../../../src/lib/studio/maquetteArchitecte.ts';

const A = '00000000-0000-4000-8000-00000000000a';
const B = '00000000-0000-4000-8000-00000000000b';
const SECRET = 'secret-de-test-assez-long';
const E = `sha256:ab12cd34${'0'.repeat(56)}`;
const T0 = Date.UTC(2026, 11, 11, 9, 0, 0);
const corps = (r: { corps: Record<string, unknown> }) => r.corps as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const maquette = (u = A) => construireMaquetteArchitecte({
  chemin: `${u}/demo/20261211T081500Z-ab12cd34.glb`, json: `${u}/demo/20261211T081500Z-ab12cd34/maquette-complete.json`,
  empreinte: E, maquetteId: 'demo', titre: 'Maison R+1 · démonstration', site: { parcelle: '64024000AB0012', insee: '64024' },
});

function monde(deposes: Set<string> | null = null) {
  const commandes = new Map<string, CommandeLue>();
  const jobs = new Map<string, LigneStudioJob & { fiche: Record<string, unknown>; options: Record<string, unknown> }>();
  let n = 0;
  const port: PortCommandes = {
    async lireTravailSource() { throw new Error('aucun aperçu ne doit être lu pour une commande depuis la maquette'); },
    async reserver({ userId, devis, options }) {
      const cid = `30000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
      commandes.set(cid, { id: cid, user_id: userId, executeur: devis.exe, ref_executeur: null, statut: 'reservee', vues: devis.vues, options, jetons_devis: devis.jetons,
        jetons_factures: null, jetons_rembourses: null, resultat: null, erreur: null, cree_le: new Date(T0).toISOString() });
      return { ok: true, commandeId: cid, deja: false, soldeRestant: 100000 - devis.jetons };
    },
    async marquerSoumise(cid, ref) { const c = commandes.get(cid)!; c.statut = 'soumise'; c.ref_executeur = ref; },
    async lireCommande(u, cid) { const c = commandes.get(cid); return c && c.user_id === u ? { ...c } : null; },
    async regler() { return { dejaRegle: false, jetonsFactures: 0, jetonsRembourses: 0 }; },
    async urlSignee() { return null; },
    ...(deposes ? { maquetteDeposee: async (chemin: string) => deposes.has(chemin) } : {}),
  };
  const file: PortFileStudio = {
    async inserer(l) {
      const jid = `40000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
      jobs.set(jid, { id: jid, user_id: l.user_id, statut: 'en_attente', progression: 0, etape: null, resultat: null, erreur: null, fiche: l.fiche, options: l.options });
      return jid;
    },
    async lire(jid, u) { const j = jobs.get(jid); return j && j.user_id === u ? j : null; },
    async annuler() {},
  };
  const d: DependancesCommande = {
    port,
    executeurs: { pc_albe: new ExecuteurPcAlbe(file), runpod: new ExecuteurRunPod({ apiKey: null, endpointId: null, usdParSeconde: 0.0004, usdVersEur: 0.95 }, (async () => { throw new Error('réseau'); }) as unknown as typeof fetch) },
    secretDevis: SECRET, maintenant: () => T0,
  };
  return { d, jobs, commandes };
}

test('devis puis commande depuis la maquette : fiche.maquette_architecte et options du travail', async () => {
  const m = monde();
  const devis = await etablirDevis(A, { sourceTravailId: '', maquetteArchitecte: JSON.parse(JSON.stringify(maquette())), vues: ['trois_quarts_gauche', 'angle_rue', 'sejour', 'chambre'], ambiance: 'jour' }, m.d);
  assert.equal(devis.statutHttp, 200, JSON.stringify(devis.corps));
  assert.equal(corps(devis).devis.jetons, 5960);
  const lu = await lireDevis(corps(devis).jeton_devis, SECRET, A, T0);
  assert.ok(lu.ok);
  assert.equal(lu.devis.src, idSourceMaquette(E));
  assert.deepEqual(lu.devis.mq, maquette());

  const c = await confirmerCommande(A, corps(devis).jeton_devis, m.d);
  assert.equal(c.statutHttp, 200, JSON.stringify(c.corps));
  const job = [...m.jobs.values()][0]!;
  assert.equal(corps(c).travail_id, job.id, 'le site peut suivre le travail studio_jobs');
  assert.deepEqual(job.fiche.maquette_architecte, maquette());
  assert.equal(job.fiche.source_travail_id, undefined, 'aucun faux travail de départ dans la fiche');
  assert.equal(job.options.qualite, 'finale');
  assert.deepEqual(job.options.vues, ['trois_quarts_gauche', 'angle_rue', 'sejour', 'chambre']);
  assert.deepEqual(Object.keys(job.options).sort(), ['ambiance', 'livraison', 'qualite', 'vues']);
});

test('suivi : état réel du travail (défaut du 10/12 : « attend une machine » alors que le rendu avance)', async () => {
  const m = monde();
  const devis = await etablirDevis(A, { sourceTravailId: '', maquetteArchitecte: maquette(), vues: ['face'] }, m.d);
  const c = await confirmerCommande(A, corps(devis).jeton_devis, m.d);
  const cid = corps(c).commande_id as string;
  const job = [...m.jobs.values()][0]!;
  let s = corps(await suivreCommande(A, cid, m.d));
  assert.equal(s.execution, 'en_file');
  assert.equal(s.texte, 'Votre commande attend une machine de rendu.');
  assert.equal(s.travail_id, job.id);
  job.progression = 15; job.etape = 'Import de la maquette'; // le worker avance avant que le statut ne soit relu
  s = corps(await suivreCommande(A, cid, m.d));
  assert.equal(s.execution, 'en_cours');
  assert.equal(s.texte, 'Rendu en cours — Import de la maquette (15 %).');
  job.statut = 'en_cours'; job.progression = 60; job.etape = 'Rendu Unreal';
  assert.equal(corps(await suivreCommande(A, cid, m.d)).texte, 'Rendu en cours — Rendu Unreal (60 %).');
});

test('refus : fichiers d’un autre compte, maquette non déposée', async () => {
  const m = monde(new Set([maquette().chemin]));
  const autre = await etablirDevis(A, { sourceTravailId: '', maquetteArchitecte: maquette(B), vues: ['face'] }, m.d);
  assert.equal(autre.statutHttp, 400);
  const absente = await etablirDevis(A, { sourceTravailId: '', maquetteArchitecte: maquette(), vues: ['face'] }, m.d);
  assert.equal(absente.statutHttp, 422);
  assert.equal(corps(absente).code, 'maquette_absente');
  const m2 = monde(new Set([maquette().chemin, maquette().json]));
  assert.equal((await etablirDevis(A, { sourceTravailId: '', maquetteArchitecte: maquette(), vues: ['face'] }, m2.d)).statutHttp, 200);
});
