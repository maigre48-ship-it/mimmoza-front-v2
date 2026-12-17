// src/spaces/banque/banqueEspace1.test.ts
// BANQUE-ESPACE-1 — retour de l'espace Banque dans le build, derrière VITE_ESPACE_BANQUE (éteint par défaut).
//   · interrupteur : seule la valeur « actif » ouvre l'espace ; éteint = route « Bientôt disponible » d'avant ;
//   · aucune écriture serveur : banque-operation-enrich-v1 n'est plus appelée (constante éteinte) ;
//   · store : classeur (plusieurs dossiers, un seul actif) sans mélange des données entre dossiers ;
//   · passerelle chat → espace Banque : recopie des montants du bilan du moteur (fixture de référence), sans calcul.
// npm test (node --import ./scripts/crochets-tests.mjs --test)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { espaceBanqueActif, ESPACE_BANQUE_ACTIF, ENRICHISSEMENT_SERVEUR_BANQUE } from './interrupteurs.ts';
import { donneesProjetDepuisConversation, PROJET_VIDE, type MessageProjet } from '../copilot/rendu/export/donneesProjet.ts';
import {
  dossierEspaceBanqueDepuisProjet, fusionnerDossierDepuisChat, idDossierDepuisChat, projetTransmissibleBanque,
} from './depuisProjetChat.ts';

const lire = (chemin: string) => readFileSync(new URL(chemin, import.meta.url), 'utf8');

// ── Environnement navigateur minimal pour le store (localStorage + événements) ──
class StockageMemoire {
  private m = new Map<string, string>();
  getItem(k: string) { return this.m.has(k) ? this.m.get(k)! : null; }
  setItem(k: string, v: string) { this.m.set(k, String(v)); }
  removeItem(k: string) { this.m.delete(k); }
  clear() { this.m.clear(); }
}
const g = globalThis as any;
g.localStorage = new StockageMemoire();
if (!g.window) g.window = new EventTarget();

const store = await import('./store/banqueSnapshot.store.ts');

test('interrupteur : seule la valeur « actif » ouvre l’espace ; éteint au build des tests', () => {
  assert.equal(espaceBanqueActif({ VITE_ESPACE_BANQUE: 'actif' }), true);
  for (const v of [undefined, '', 'true', '1', 'ACTIF', 'on', 'actif ']) assert.equal(espaceBanqueActif({ VITE_ESPACE_BANQUE: v }), false, String(v));
  assert.equal(espaceBanqueActif(undefined), false);
  assert.equal(espaceBanqueActif(null), false);
  assert.equal(ESPACE_BANQUE_ACTIF, false);
  assert.equal(ENRICHISSEMENT_SERVEUR_BANQUE, false);
});

test('routes : éteint = /banque/* « Bientôt disponible » (comme avant) ; allumé = parcours de base sous PrivateRoute', () => {
  const app = lire('../../App.tsx');
  assert.ok(app.includes('{!ESPACES_VISIBLES.banque && (\n            <Route path="/banque/*"    element={<BientotDisponiblePage titre="L\'espace Banque" />} />'));
  assert.ok(app.includes('{ESPACES_VISIBLES.banque && (\n          <Route path="/banque" element={<BanqueLayout />}>'));
  for (const r of ['dossiers', 'dossier/:id', 'analyse/:id', 'comite/:id']) assert.ok(app.includes(`<Route path="${r}"`), r);
  // les routes de la banque sont déclarées après l'ouverture du bloc PrivateRoute des espaces métier
  assert.ok(app.indexOf('<Route path="/banque" element={<BanqueLayout />}>') > app.indexOf('ESPACES MÉTIER — session Supabase obligatoire'));
  const espaces = lire('../../lib/espacesEnPreparation.ts');
  assert.ok(espaces.includes('banque: ESPACE_BANQUE_ACTIF,'));
});

test('aucune écriture serveur : l’enrichissement (banque-operation-enrich-v1) est coupé avant tout appel', () => {
  const svc = lire('./services/banqueEnrichOperation.service.ts');
  const debut = svc.indexOf('export async function enrichOperationForDossier(');
  const garde = svc.indexOf('if (!ENRICHISSEMENT_SERVEUR_BANQUE)', debut);
  const appel = svc.indexOf('supabase.functions.invoke("banque-operation-enrich-v1"', debut);
  assert.ok(debut > 0 && garde > debut && appel > garde, 'garde avant l’appel');
  // le reste du parcours ramené n'appelle aucune fonction et n'écrit dans aucune table
  for (const f of ['./pages/Pipeline.tsx', './pages/DossierPage.tsx', './pages/AnalysePage.tsx', './pages/ComitePage.tsx', './store/banqueSnapshot.store.ts']) {
    const s = lire(f);
    assert.ok(!/functions\.invoke\(|\.insert\(|\.upsert\(|\.update\(|\.delete\(\)/.test(s), f);
  }
  assert.ok(!/^import .*banqueCommitteeNarrative/m.test(lire('./pages/ComitePage.tsx')), 'note IA (fonction absente) non importée');
});

test('store : changer de dossier range l’actif dans le classeur, sans mélanger les données', () => {
  store.clearBanqueSnapshot();
  store.upsertDossier({ id: 'A', nom: 'Alpha', dates: {}, comite: { report: { verdict: 'ok' } } });
  store.patchRiskAnalysis('A', { globalLevel: 'faible' });
  store.upsertDossier({ id: 'B', nom: 'Bravo', dates: {} });

  let snap = store.readBanqueSnapshot();
  assert.equal(snap.dossier?.id, 'B');
  assert.equal(snap.dossier?.comite, undefined, 'le comité de A ne passe pas dans B');
  assert.equal(snap.riskAnalysis, undefined, 'les risques de A ne passent pas dans B');
  assert.deepEqual(store.listerDossiers(snap).map((d) => d.id), ['B', 'A']);
  assert.equal(store.trouverDossier(snap, 'A')?.nom, 'Alpha');

  // retour sur A : dossier et modules restitués
  store.upsertDossier({ id: 'A', dates: {} });
  snap = store.readBanqueSnapshot();
  assert.equal(snap.dossier?.nom, 'Alpha');
  assert.deepEqual(snap.dossier?.comite, { report: { verdict: 'ok' } });
  assert.equal(snap.riskAnalysis?.globalLevel, 'faible');
  assert.deepEqual(Object.keys(snap.classeur ?? {}), ['B']);

  // suppression d'un dossier rangé, puis de l'actif
  store.removeDossier('B');
  snap = store.readBanqueSnapshot();
  assert.deepEqual(store.listerDossiers(snap).map((d) => d.id), ['A']);
  store.removeDossier('A');
  assert.deepEqual(store.listerDossiers(store.readBanqueSnapshot()), []);
});

test('store : un snapshot d’avant le classeur (un seul dossier) se relit tel quel', () => {
  g.localStorage.setItem(store.LS_BANQUE_SNAPSHOT_V1, JSON.stringify({ version: '1.0.0', updatedAt: 'x', dossier: { id: 'V', nom: 'Vieux', dates: {} }, activeDossierId: 'V' }));
  const snap = store.readBanqueSnapshot();
  assert.deepEqual(store.listerDossiers(snap).map((d) => d.nom), ['Vieux']);
  store.upsertDossier({ id: 'V', sponsor: 'S', dates: {} });
  assert.equal(store.readBanqueSnapshot().dossier?.nom, 'Vieux');
  assert.equal(store.readBanqueSnapshot().classeur && Object.keys(store.readBanqueSnapshot().classeur!).length, undefined);
});

// ── Passerelle chat → espace Banque ──
const MAIN = JSON.parse(lire('../copilot/rendu/export/__fixtures__/moteurMain-sortie-reference.json')) as { reference_sans_option: { sortie: Record<string, any> } };
const projetDepuis = (output: unknown) => donneesProjetDepuisConversation([{ role: 'user', text: 'Dossier banque.' },
  { role: 'assistant', text: 'Bilan.', status: 'complete', createdAt: '2026-12-09T10:10:00Z', toolCalls: [{ id: 'tc-b', name: 'calculer_bilan_financier', status: 'success', output }] } as MessageProjet]);

test('passerelle : montants du bilan du moteur recopiés sous les noms lus par l’analyse (aucun calcul)', () => {
  const d = projetDepuis(structuredClone(MAIN.reference_sans_option.sortie));
  assert.ok(d.bilan, 'bilan relu');
  assert.equal(projetTransmissibleBanque(d), true);
  const dos = dossierEspaceBanqueDepuisProjet(d, { cleProjet: 'conv 42/é', maintenant: '2026-12-17T22:00:00Z' });
  assert.equal(dos.id, 'CHAT-conv-42');
  assert.equal(dos.origine, 'chat');
  assert.equal(dos.statut, 'BROUILLON');
  assert.equal(dos.origination.profileBanque, 'promoteur');
  assert.equal(dos.origination.coutTotal, d.bilan!.coutTotal);
  assert.equal(dos.origination.chiffreAffaires, d.bilan!.caHt);
  assert.equal(dos.origination.margeSurCaPct, d.bilan!.margePct);
  if (d.bilan!.fondsPropres != null) assert.equal(dos.origination.apportPersonnel, d.bilan!.fondsPropres);
  // sans trésorerie transmise : aucun crédit sollicité inventé
  if (!d.bilan!.tresorerieOutil) { assert.equal('montantDemande' in dos.origination, false); assert.equal(dos.montant, 0); }
  assert.deepEqual(dos.dates, { creation: '2026-12-17T22:00:00Z', derniereMaj: '2026-12-17T22:00:00Z' });
});

test('passerelle : projet sans bilan ni synthèse → pas de bouton ; identifiant stable', () => {
  assert.equal(projetTransmissibleBanque(PROJET_VIDE), false);
  assert.equal(idDossierDepuisChat('  '), 'CHAT-projet');
  assert.equal(idDossierDepuisChat('abc'), idDossierDepuisChat('abc'));
});

test('passerelle : réouverture = montants du chat, saisies de la banque et statut gardés', () => {
  const neuf = { id: 'CHAT-x', statut: 'BROUILLON', sponsor: '', dates: { creation: 't2', derniereMaj: 't2' }, origination: { coutTotal: 200, chiffreAffaires: 260 } };
  const existant = { id: 'CHAT-x', statut: 'EN_ANALYSE', sponsor: 'Promo SAS', dates: { creation: 't1' }, origination: { coutTotal: 100, dureeMois: 24 } };
  const f = fusionnerDossierDepuisChat(existant, neuf);
  assert.deepEqual(f.origination, { coutTotal: 200, dureeMois: 24, chiffreAffaires: 260 });
  assert.equal(f.statut, 'EN_ANALYSE');
  assert.equal(f.sponsor, 'Promo SAS');
  assert.equal(f.dates?.creation, 't1');
  assert.equal(fusionnerDossierDepuisChat(null, neuf), neuf);
});

test('chat : bouton « Ouvrir dans l’espace Banque » rendu seulement si l’espace est allumé', () => {
  const comp = lire('../copilot/components/DocumentsProjet.tsx');
  assert.ok(comp.includes("{ESPACE_BANQUE_ACTIF && <OuvrirDansEspaceBanque donnees={donnees}"));
});
