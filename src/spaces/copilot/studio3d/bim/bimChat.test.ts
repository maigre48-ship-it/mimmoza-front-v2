// BIM-04 — carte du chat et écran BIM de l'Espace 3D (logique pure) : lecture de l'appel, état du chiffrage, tableau
// par lot, montants des lots sélectionnés (mêmes que le bilan), maquette IFC connue, statut de l'étape, demandes d'ouverture.
import assert from 'node:assert/strict';
import test from 'node:test';
import { arbreLots, creerDemandeOuverture, demandeEnAttente, etapeBim, etatChiffrage, lireCarteBim, montantLots, repartition, trouverIfc } from './bimChat.ts';
import { executerOutilBimTravaux } from '../../../../../supabase/functions/copilot-chat/agent/bim-travaux.ts';
import { coutTravauxDepuisChiffrage, lignesTravauxBilan } from '../../../../lib/bim/chiffrageVersBilan.ts';
import { chiffrageEssai } from '../../../../lib/bim/__fixtures__/chiffrageEssai.ts';

const cout = coutTravauxDepuisChiffrage(chiffrageEssai());
const appel = (input: Record<string, unknown>, texte = '', quand = Date.parse('2026-11-29T09:00:00Z')) =>
  ({ id: 'toolu_1', name: 'bim_cout_travaux', status: 'success', output: executerOutilBimTravaux(input, { texteRecu: texte, maintenant: () => quand }) });

test('lecture de l’appel : commande du Studio, ou ouverture de la maquette avec lots ; refus et autres outils → rien', () => {
  const c = lireCarteBim(appel({ action: 'chiffrer-dpgf' }))!;
  assert.equal(c.action, 'chiffrer-dpgf');
  assert.deepEqual(c.commande, { id: 'bim-chiffrer', params: { niveau: 'dpgf' } });
  const m = lireCarteBim(appel({}, 'montre-moi le gros œuvre sur la maquette'))!;
  assert.equal(m.commande, null);
  assert.deepEqual(m.lots, ['03']);
  assert.equal(lireCarteBim(appel({ action: 'demolir' })), null);
  assert.equal(lireCarteBim({ id: 'x', name: 'studio_commander', status: 'success', output: {} }), null);
  assert.equal(lireCarteBim({ ...appel({ action: 'chiffrer-lots' }), status: 'running' }), null);
});

test('état du chiffrage : à jour si émis après l’appel au bon niveau, sinon « dernier connu », sinon attente', () => {
  const c = lireCarteBim(appel({ action: 'chiffrer-dpgf' }))!;
  assert.equal(etatChiffrage(cout, c), 'a-jour');
  assert.equal(etatChiffrage(cout, { ...c, action: 'chiffrer-lots' }), 'ancien');
  assert.equal(etatChiffrage(cout, { ...c, emisLe: Date.parse('2026-11-29T11:00:00Z') }), 'ancien');
  assert.equal(etatChiffrage(null, c), 'attente');
});

test('cohérence chat ↔ Espace 3D ↔ bilan : mêmes montants par lot, total des lots choisis', () => {
  const arbre = arbreLots(cout);
  assert.deepEqual(arbre.map((l) => [l.code, l.montantHT, l.lignes.length]), [['01', 80_000, 1], ['03', 400_000, 2], ['06', 120_000, 1]]);
  assert.equal(montantLots(cout, ['03']), 400_000);
  assert.equal(montantLots(cout, ['03', '06']), 520_000);
  const bilan = lignesTravauxBilan(cout).filter((l) => l.label.startsWith('Lot ')).map((l) => l.valueEur);
  assert.deepEqual(bilan, arbre.map((l) => l.montantHT));
  assert.deepEqual(repartition(cout, 2).map((r) => r.montantHT), [400_000, 120_000, 80_000]);
});

test('maquette IFC connue : compte rendu direct (url) d’abord, sinon trace relue (chemin)', () => {
  const direct = trouverIfc([{ fichiers: [{ nom: 'a.pdf', format: 'pdf', url: 'blob:1', chemin: null }] }, { fichiers: [{ nom: 'm.ifc', format: 'ifc', url: 'blob:2', chemin: null }] }], []);
  assert.equal(direct?.url, 'blob:2');
  const trace = trouverIfc([], [{ params: { fichiers: [{ nom: 'm.ifc', format: 'ifc', chemin: 'u/plans/c/r/m.ifc' }] } }]);
  assert.equal(trace?.chemin, 'u/plans/c/r/m.ifc');
  assert.equal(trouverIfc([], []), null);
});

test('étape « BIM & coût des travaux » : statut calculé (bloquée avant la 3D, à faire, faite avec le chiffrage)', () => {
  assert.equal(etapeBim(null, 'a_faire').statut, 'bloquee');
  assert.equal(etapeBim(null, 'fait').statut, 'a_faire');
  const f = etapeBim(cout, null);
  assert.equal(f.statut, 'fait');
  assert.match(f.resume, /600\s000 € HT · DPGF détaillée/);
});

test('demande d’ouverture : gardée 30 s pour la conversation (Espace 3D monté après le clic)', () => {
  const d = creerDemandeOuverture('c1', 'maquette', ['03'], 1000);
  assert.equal(d.vue, 'maquette');
  assert.deepEqual(d.lots, ['03']);
  assert.equal(demandeEnAttente('c1', 1000), null, 'créée sans être diffusée : rien en attente');
});
