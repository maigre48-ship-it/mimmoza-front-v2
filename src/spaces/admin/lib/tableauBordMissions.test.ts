import test from 'node:test';
import assert from 'node:assert/strict';
import { construireTableauBord, dureeCourte, pourcent } from './tableauBordMissions';

const t = (min: number) => new Date(Date.UTC(2026, 11, 12, 9, 0) + min * 60_000).toISOString();

test('aucune mission : tout à zéro, taux et durées « — » (rien d’estimé)', () => {
  const tb = construireTableauBord([], []);
  assert.equal(tb.missions, 0); assert.equal(tb.lancees, 0);
  assert.equal(tb.tauxReussite, null); assert.equal(pourcent(tb.tauxReussite), '—');
  assert.equal(dureeCourte(tb.dureeMedianeS), '—');
});

test('devis non lancés exclus ; réussie / complète ; durée médiane ; remboursements par module ; raisons', () => {
  const missions = [
    { id: 'a', statut: 'terminee', cree_le: t(0), termine_le: t(2), user_id: 'u1' },
    { id: 'b', statut: 'terminee', cree_le: t(0), termine_le: t(4), user_id: 'u1' },
    { id: 'c', statut: 'echec', cree_le: t(0), termine_le: t(1), user_id: 'u2' },
    { id: 'd', statut: 'devis', cree_le: t(0), termine_le: null, user_id: 'u3' },
    { id: 'e', statut: 'annulee', cree_le: t(0), termine_le: t(1), user_id: 'u3' },
    { id: 'f', statut: 'en_cours', cree_le: t(0), termine_le: null, user_id: 'u4' },
  ];
  const modules = [
    { mission_id: 'a', module_code: 'M01', statut: 'livre', jetons_debites: 90 },
    { mission_id: 'a', module_code: 'M03', statut: 'livre', jetons_debites: 190 },
    { mission_id: 'b', module_code: 'M01', statut: 'livre', jetons_debites: 90 },
    { mission_id: 'b', module_code: 'M13', statut: 'echec', jetons_rembourses: 390, raison: 'Prix du neuf introuvable' },
    { mission_id: 'c', module_code: 'M01', statut: 'rembourse', jetons_rembourses: 90, raison: 'Prix du neuf introuvable' },
    { mission_id: 'd', module_code: 'M01', statut: 'devis' },
    { mission_id: 'e', module_code: 'M01', statut: 'annule' },
    { mission_id: 'f', module_code: 'M05', statut: 'en_cours' },
  ];
  const tb = construireTableauBord(missions, modules);
  assert.equal(tb.missions, 6);
  assert.equal(tb.lancees, 4, 'a, b, c, f (d au devis, e annulée sans rien lancer)');
  assert.equal(tb.utilisateurs, 3);
  assert.equal(tb.reussies, 2);
  assert.equal(tb.completes, 1, 'b a un module non livré');
  assert.equal(pourcent(tb.tauxReussite), '67 %', '2 réussies sur 3 lancées finies');
  assert.equal(tb.dureeMedianeS, 120);
  assert.equal(dureeCourte(tb.dureeMaxS), '4 min 00 s');
  assert.equal(tb.jetonsDebites, 370);
  assert.equal(tb.jetonsRembourses, 480);
  const m01 = tb.modules.find((m) => m.code === 'M01')!;
  assert.deepEqual({ c: m01.commandes, l: m01.livres, nl: m01.nonLivres, r: m01.jetonsRembourses }, { c: 3, l: 2, nl: 1, r: 90 });
  assert.equal(pourcent(m01.tauxLivraison), '67 %');
  assert.equal(tb.modules.find((m) => m.code === 'M05')!.tauxLivraison, null, 'en cours : pas de taux');
  assert.deepEqual(tb.modules.map((m) => m.code), ['M01', 'M03', 'M05', 'M13']);
  assert.deepEqual(tb.raisons[0], { raison: 'M01 : Prix du neuf introuvable', nombre: 1 });
  assert.equal(tb.raisons.length, 2);
});

test('dates illisibles ou à l’envers : la mission compte, sa durée non', () => {
  const tb = construireTableauBord([
    { id: 'a', statut: 'terminee', cree_le: 'pas une date', termine_le: t(1) },
    { id: 'b', statut: 'terminee', cree_le: t(5), termine_le: t(1) },
  ], [{ mission_id: 'a', module_code: 'M01', statut: 'livre' }]);
  assert.equal(tb.lancees, 2);
  assert.equal(tb.dureeMedianeS, null);
  assert.equal(dureeCourte(7500), '2 h 05 min');
});
