// CONFIG-1 — débit module par module : R1 aucun débit avant validation, R2 débit au livrable, R3 panne → aucun débit
// (ORCH-2), R4 pas de remboursement dès que resultat_visible_le est renseigné (MC-0), R5 plafond = devis.
// Node : node --experimental-transform-types --no-warnings --test supabase/functions/_shared/mission-carte/execution.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import type { CodeModule } from '../billing/catalogue.ts';
import { devisDeSelection, type ValidationMission } from './configurateur.ts';
import { PanneModule, PortFacturationMemoire, executerMission, type Executeurs } from './execution.ts';
import { executeursFictifs } from './simulation.ts';

const T0 = Date.UTC(2026, 11, 2, 1, 0, 0);
const FAISA: CodeModule[] = ['M01', 'M03', 'M04', 'M05', 'M06', 'M13'];
const devis = (sel: CodeModule[] = FAISA) => devisDeSelection(sel, { maintenant: T0 });
const validation = (d = devis(), sel: CodeModule[] = FAISA): ValidationMission =>
  ({ missionId: 'mc-test', selection: sel, totalJetons: d.total_jetons, versionGrille: d.version_grille, empreinteCatalogue: d.empreinte_catalogue });
const lancer = async (o: { executeurs?: Executeurs; solde?: number; v?: ValidationMission | null; maintenant?: number } = {}) => {
  const d = devis();
  const port = new PortFacturationMemoire(o.solde ?? 2000, () => T0);
  const r = await executerMission({ devis: d, validation: o.v === undefined ? validation(d) : o.v, executeurs: o.executeurs ?? executeursFictifs(), port, maintenant: o.maintenant ?? T0 });
  return { d, port, r };
};
const debits = (port: PortFacturationMemoire) => port.operations.filter((o) => o.op === 'debiter');
const ligne = (port: PortFacturationMemoire, c: CodeModule) => port.etat(c)!;

test('R1 — sans validation explicite : refus, AUCUN appel au port (ni réservation ni débit)', async () => {
  const { r, port } = await lancer({ v: null });
  assert.equal(r.statut, 'refusee');
  assert.deepEqual(port.operations, []);
  assert.equal(port.soldeRestant, 2000);
});

test('R1 — validation non conforme (total trafiqué, devis expiré, solde insuffisant) : refus, aucun débit', async () => {
  const a = await lancer({ v: { ...validation(devis()), totalJetons: 10 } });
  assert.equal(a.r.statut, 'refusee');
  assert.deepEqual(a.port.operations, []);
  const b = await lancer({ maintenant: T0 + 25 * 3600 * 1000 });
  assert.match(b.r.raison!, /expiré/);
  assert.deepEqual(b.port.operations, []);
  const c = await lancer({ solde: 100 });
  assert.match(c.r.raison!, /Solde insuffisant/);
  assert.equal(debits(c.port).length, 0);
  assert.equal(c.port.soldeRestant, 100);
});

test('R2 — pack Faisabilité : débit MODULE PAR MODULE, au livrable, du forfait figé ; total = devis = 1 190', async () => {
  const { r, port, d } = await lancer();
  assert.equal(r.statut, 'terminee');
  const ops = port.operations.map((o) => `${o.op}${o.code ? `:${o.code}` : ''}`);
  const attendu = ['reserver', ...d.lignes.flatMap((l) => [`demarrer:${l.code}`, `marquerVisible:${l.code}`, `debiter:${l.code}`]), 'cloturer'];
  assert.deepEqual(ops, attendu, 'chaque module : démarré, montré, débité AVANT que le suivant démarre');
  for (const l of d.lignes) assert.equal(debits(port).find((x) => x.code === l.code)!.jetons, l.prix_jetons);
  assert.equal(r.bilan!.totalDebite, 1190);
  assert.equal(r.bilan!.rendu, 0);
  assert.equal(port.soldeRestant, 2000 - 1190);
  assert.equal(r.emissions.filter((e) => !e.partiel).length, 6);
});

test('R3 — panne d’un module sans rien de montré : AUCUN débit pour lui, remboursé ; dépendants retirés et remboursés', async () => {
  const { r, port, d } = await lancer({ executeurs: executeursFictifs({ panne: 'M03' }) });
  assert.equal(r.statut, 'terminee');
  assert.equal(debits(port).some((o) => o.code === 'M03'), false);
  assert.equal(ligne(port, 'M03').statut, 'rembourse');
  for (const c of ['M06', 'M13'] as CodeModule[]) {
    assert.equal(ligne(port, c).statut, 'retire', c);
    assert.equal(port.operations.some((o) => o.op === 'demarrer' && o.code === c), false, `${c} jamais démarré`);
  }
  const prix = (c: CodeModule) => d.lignes.find((l) => l.code === c)!.prix_jetons;
  assert.equal(r.bilan!.totalDebite, prix('M01') + prix('M04') + prix('M05'), 'les modules indépendants continuent');
  assert.equal(port.soldeRestant, 2000 - r.bilan!.totalDebite);
  assert.equal(r.bilan!.totalDebite + r.bilan!.totalRembourse, d.total_jetons);
});

test('R3 — exécutant qui lève une erreur quelconque, ou livre sans artefact : traité comme une panne, aucun débit', async () => {
  const ex: Executeurs = { ...executeursFictifs(), M04: () => Promise.reject(new Error('délai dépassé')), M05: () => Promise.resolve({ blocs: [], artefacts: [] }) };
  const { port } = await lancer({ executeurs: ex });
  for (const c of ['M04', 'M05'] as CodeModule[]) {
    assert.equal(debits(port).some((o) => o.code === c), false, c);
    assert.equal(ligne(port, c).statut, 'rembourse');
  }
});

test('R4 — une partie du résultat a été montrée, puis panne : PAS de remboursement (forfait dû), rien de plus que le forfait', async () => {
  const { r, port, d } = await lancer({ executeurs: executeursFictifs({ panne: 'M05', panneApresPartiel: true }) });
  const m05 = ligne(port, 'M05');
  assert.ok(m05.resultatVisibleLe, 'resultat_visible_le posé');
  assert.equal(m05.statut, 'echec');
  assert.equal(m05.jetonsRembourses, 0);
  assert.equal(m05.jetonsDebites, d.lignes.find((l) => l.code === 'M05')!.prix_jetons);
  assert.equal(port.operations.some((o) => o.op === 'rembourser' && o.code === 'M05'), false);
  assert.ok(port.operations.findIndex((o) => o.op === 'marquerVisible' && o.code === 'M05') > 0, '« visible » marqué avant l’émission partielle');
  assert.equal(r.emissions.filter((e) => e.code === 'M05' && e.partiel).length, 1);
  const { port: p2 } = await lancer({ executeurs: executeursFictifs({ panne: 'M04' }) });
  await assert.rejects(() => p2.marquerVisible('M04'), /MODULE_DEJA_REMBOURSE/);
});

test('R5 — plafond : sur toutes les pannes possibles, débité ≤ devis, débité + remboursé = devis, solde cohérent', async () => {
  for (const panne of [undefined, ...FAISA]) {
    for (const partiel of [false, true]) {
      const { r, port, d } = await lancer({ executeurs: executeursFictifs({ panne, panneApresPartiel: partiel }) });
      assert.ok(r.bilan!.totalDebite <= d.plafond_jetons, `${panne} ${partiel}`);
      assert.equal(r.bilan!.totalDebite + r.bilan!.totalRembourse, d.total_jetons, `${panne} ${partiel}`);
      assert.equal(port.soldeRestant, 2000 - r.bilan!.totalDebite);
      for (const l of r.bilan!.lignes) assert.ok(l.jetonsDebites === 0 || l.jetonsRembourses === 0, 'jamais débité ET remboursé');
    }
  }
});

test('port mémoire : mêmes gardes que les RPC SQL de MC-0 (livré sans artefact, amont non livré, double réservation)', async () => {
  const d = devis();
  const port = new PortFacturationMemoire(5000, () => T0);
  await assert.rejects(() => port.demarrer('M01'), /MISSION_NON_RESERVEE/);
  assert.equal((await port.reserver(d)).ok, true);
  assert.equal((await port.reserver(d)).ok, false);
  await assert.rejects(() => port.demarrer('M03'), /AMONT_NON_LIVRE/);
  await port.demarrer('M01');
  await assert.rejects(() => port.terminer('M01', 'livre', []), /LIVRE_SANS_ARTEFACT/);
  const e = await port.terminer('M01', 'livre', ['a']);
  assert.equal(e.jetonsDebites, d.lignes[0].prix_jetons);
  assert.equal((await port.terminer('M01', 'echec', [])).statut, 'livre', 'idempotent : un module réglé ne bouge plus');
  const bilan = await port.cloturer();
  assert.equal(bilan.totalDebite, d.lignes[0].prix_jetons);
  assert.equal(bilan.rendu, d.total_jetons - d.lignes[0].prix_jetons);
  assert.ok(new PanneModule('x') instanceof Error);
});
