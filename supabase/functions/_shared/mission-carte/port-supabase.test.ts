// MISSION-CARTE-2 — port de facturation RÉEL (PortFacturationSupabase) contre un FAUX client Supabase en mémoire
// (__outils__/baseFictive.ts : aucune base, aucun réseau). Vérifie la SUITE des appels (aucune réservation ni débit
// avant validation, débit module par module, règle d'Albé, cascade, reste rendu), l'idempotence et les refus lisibles.
// Données de mission FICTIVES (exécutants de simulation.ts).
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/mission-carte/port-supabase.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { devisDeSelection, type ValidationMission } from './configurateur.ts';
import { executerMission } from './execution.ts';
import { executeursFictifs } from './simulation.ts';
import { PortFacturationSupabase, raisonLisible, uuidArtefact } from './port-supabase.ts';
import { BaseFictive } from './__outils__/baseFictive.ts';
import type { CodeModule } from '../billing/catalogue.ts';

const T0 = Date.UTC(2026, 11, 3, 9, 0, 0);
const U = '00000000-0000-4000-8000-00000000aaaa';
const FAISA: CodeModule[] = ['M01', 'M03', 'M04', 'M05', 'M06', 'M13'];
const devis = (sel = FAISA) => devisDeSelection(sel, { maintenant: T0 });
const validation = (cle: string, sel = FAISA): ValidationMission => {
  const d = devis(sel);
  return { missionId: cle, selection: sel, totalJetons: d.total_jetons, versionGrille: d.version_grille, empreinteCatalogue: d.empreinte_catalogue, adresse: '12 rue de l’Exemple (FICTIVE)' };
};
const port = (db: BaseFictive, cle: string) => new PortFacturationSupabase(db, { userId: U, cleMission: cle, objectif: 'Mission FICTIVE', adresse: 'FICTIVE', horloge: () => T0 });
const lancer = (db: BaseFictive, cle: string, o: Partial<Parameters<typeof executerMission>[0]> = {}) => {
  const p = port(db, cle);
  return executerMission({ devis: devis(), validation: validation(cle), executeurs: executeursFictifs(), port: p, maintenant: T0, ...o }).then((r) => ({ r, p }));
};

test('pack Faisabilité (FICTIF) : réservation sur le solde, débit au livrable module par module, clôture et règlement', async () => {
  const db = new BaseFictive({ soldes: { [U]: 2000 }, maintenant: () => T0 });
  const { r, p } = await lancer(db, 'mc-1');
  assert.equal(r.statut, 'terminee', r.raison ?? '');
  assert.equal(r.bilan!.totalDebite, 1190);
  assert.equal(r.bilan!.totalRembourse, 0);
  assert.equal(r.bilan!.rendu, 0);
  assert.equal(db.comptes.get(U), 810, 'solde = 2000 − 1190 (credit_accounts)');
  // Suite exacte : idempotence, création, devis revérifié, confirmation, réservation, puis demarrer → visible → terminer.
  assert.deepEqual(p.appels.slice(0, 5), ['agent_missions.lecture', 'agent_missions.creation', 'mission_carte_enregistrer_devis', 'agent_missions.confirmation', 'agent_mission_reserver']);
  const modules = p.appels.slice(5, -1);
  assert.equal(modules.length, 18);
  for (let i = 0; i < 6; i++) assert.deepEqual(modules.slice(i * 3, i * 3 + 3), ['mission_module_demarrer', 'mission_module_marquer_visible', 'mission_module_terminer']);
  assert.equal(p.appels.at(-1), 'mission_carte_cloturer');
  const m = db.missions[0];
  assert.equal(m.statut, 'terminee');
  assert.equal(m.type, 'mission_carte');
  assert.equal((m.criteres as Record<string, unknown>).cle_mission, 'mc-1');
  assert.ok(typeof m.worker === 'string' && m.bail_jusqu_a === null, 'bail posé à la confirmation, levé à la clôture');
  assert.ok(db.modules.every((x) => x.statut === 'livre' && (x.artefact_ids as string[]).every((a) => /^[0-9a-f-]{36}$/.test(a))));
});

test('panne du PLU sans rien montré : remboursé, programme et bilan retirés et remboursés, reste rendu au solde', async () => {
  const db = new BaseFictive({ soldes: { [U]: 2000 }, maintenant: () => T0 });
  const { r } = await lancer(db, 'mc-2', { executeurs: executeursFictifs({ panne: 'M03' }) });
  const l = (c: string) => r.bilan!.lignes.find((x) => x.code === c)!;
  assert.equal(l('M03').statut, 'rembourse');
  assert.equal(l('M03').jetonsDebites, 0);
  assert.equal(l('M06').statut, 'retire');
  assert.equal(l('M13').statut, 'retire');
  assert.equal(r.bilan!.totalDebite + r.bilan!.totalRembourse, 1190);
  assert.equal(db.comptes.get(U), 2000 - r.bilan!.totalDebite, 'seul le livré est prélevé');
});

test('règle d’Albé : panne APRÈS un résultat montré → forfait dû, aucun remboursement pour ce module', async () => {
  const db = new BaseFictive({ soldes: { [U]: 2000 }, maintenant: () => T0 });
  const { r } = await lancer(db, 'mc-3', { executeurs: executeursFictifs({ panne: 'M05', panneApresPartiel: true }) });
  const m05 = r.bilan!.lignes.find((x) => x.code === 'M05')!;
  assert.equal(m05.statut, 'echec');
  assert.ok(m05.jetonsDebites > 0 && m05.jetonsRembourses === 0);
  assert.ok(m05.resultatVisibleLe);
});

test('solde insuffisant : refus lisible, aucun module démarré, solde intact', async () => {
  const db = new BaseFictive({ soldes: { [U]: 100 }, maintenant: () => T0 });
  const { r, p } = await lancer(db, 'mc-4');
  assert.equal(r.statut, 'refusee');
  assert.match(r.raison!, /Solde de jetons insuffisant/);
  assert.ok(!p.appels.includes('mission_module_demarrer'));
  assert.equal(db.comptes.get(U), 100);
});

test('validation REJOUÉE (même configurateur) : aucune seconde mission, aucun second débit', async () => {
  const db = new BaseFictive({ soldes: { [U]: 5000 }, maintenant: () => T0 });
  await lancer(db, 'mc-5');
  const apres = db.comptes.get(U);
  const { r, p } = await lancer(db, 'mc-5');
  assert.equal(r.statut, 'refusee');
  assert.match(r.raison!, /déjà été lancée/);
  assert.deepEqual(p.appels, ['agent_missions.lecture']);
  assert.equal(db.missions.length, 1);
  assert.equal(db.comptes.get(U), apres);
});

test('une seule mission à la carte active par compte : la seconde est refusée et close sans débit', async () => {
  const db = new BaseFictive({ soldes: { [U]: 5000 }, maintenant: () => T0 });
  const p1 = port(db, 'mc-6a');
  assert.deepEqual(await p1.reserver(devis()), { ok: true });
  const { r } = await lancer(db, 'mc-6b');
  assert.equal(r.statut, 'refusee');
  assert.match(r.raison!, /déjà en cours/);
  assert.equal(db.missions[1].statut, 'annulee');
  assert.equal(db.comptes.get(U), 5000 - 1190, 'seule la première est réservée');
});

test('migration MC-0 absente : « pas encore ouverte », rien de réservé', async () => {
  const db = new BaseFictive({ soldes: { [U]: 5000 }, absentes: ['mission_carte_enregistrer_devis'], maintenant: () => T0 });
  const { r } = await lancer(db, 'mc-7');
  assert.equal(r.statut, 'refusee');
  assert.match(r.raison!, /pas encore ouverte/);
  assert.equal(db.comptes.get(U), 5000);
});

test('échéance de la mission dépassée après M01 : rien d’autre ne démarre, tout le reste est remboursé', async () => {
  const db = new BaseFictive({ soldes: { [U]: 2000 }, maintenant: () => T0 });
  let t = T0;
  const ex = executeursFictifs();
  const lent = { ...ex, M01: async (c: Parameters<NonNullable<typeof ex.M01>>[0]) => { const res = await ex.M01!(c); t = T0 + 200_000; return res; } };
  const { r } = await lancer(db, 'mc-8', { executeurs: lent, horloge: () => t, echeance: T0 + 95_000 });
  const livres = r.bilan!.lignes.filter((x) => x.statut === 'livre').map((x) => x.code);
  assert.deepEqual(livres, ['M01']);
  assert.equal(r.bilan!.totalDebite, r.bilan!.lignes.find((x) => x.code === 'M01')!.jetonsDebites);
  assert.equal(r.bilan!.totalDebite + r.bilan!.totalRembourse, 1190);
  assert.ok(r.journal.some((j) => /temps de la mission écoulé/.test(j)));
});

test('délai d’un module dépassé : panne, remboursé (rien montré), la mission continue', async () => {
  const db = new BaseFictive({ soldes: { [U]: 2000 }, maintenant: () => T0 });
  const ex = executeursFictifs();
  const bloque = { ...ex, M04: () => new Promise<never>(() => {}) };
  const { r } = await lancer(db, 'mc-9', { executeurs: bloque, delaiModuleMs: 20 });
  const m04 = r.bilan!.lignes.find((x) => x.code === 'M04')!;
  assert.equal(m04.statut, 'rembourse');
  assert.match(m04.raison ?? '', /délai dépassé/);
  assert.equal(r.bilan!.lignes.find((x) => x.code === 'M13')!.statut, 'livre', 'M13 ne dépend pas des risques');
});

test('artefacts : UUID stable (même entrée → même UUID, forme v5) ; erreurs serveur traduites sans nom interne', async () => {
  const a = await uuidArtefact('m', 'M01', 'parcelle:X');
  assert.equal(a, await uuidArtefact('m', 'M01', 'parcelle:X'));
  assert.match(a, /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.notEqual(a, await uuidArtefact('m', 'M03', 'parcelle:X'));
  for (const m of ['PRIX_INCORRECT M03', 'CATALOGUE_DESYNCHRONISE', 'Vous avez déjà 3 missions en cours.', 'function public.x does not exist', 'autre']) {
    assert.doesNotMatch(raisonLisible(m), /agent_|mission_carte_|rpc|PRIX_|CATALOGUE_/);
  }
});
