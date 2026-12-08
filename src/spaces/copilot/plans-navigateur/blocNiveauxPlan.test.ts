// src/spaces/copilot/plans-navigateur/blocNiveauxPlan.test.ts
// LECTURE-PLANS-11 — bloc ```mimmoza-plan-niveaux``` de la carte d'un plan de masse : message, réponses connues, masquage.
import test from 'node:test';
import assert from 'node:assert/strict';
import { emprisesDeQuestion, messageNiveauxPlan, niveauxConnus, niveauxDuChoix, sansBlocPlanNiveaux } from './blocNiveauxPlan.ts';
import { texteBulleUtilisateur } from '../rendu/extraction.ts';
import { validerMasseCarte } from '../rendu/cartePlan.ts';

const CHEMIN = '0b0b0b0b-0000-4000-8000-000000000001/0c0c0c0c-0000-4000-8000-000000000002/20261208-101500-masse.pdf';

test('choix et identifiants de question', () => {
  assert.equal(niveauxDuChoix('3 (R+2)'), 3);
  assert.equal(niveauxDuChoix('12'), 12);
  for (const c of ['Autre', '0', '31', '']) assert.equal(niveauxDuChoix(c), null);
  assert.equal(emprisesDeQuestion('q-niveaux-emprise-2'), 2);
  for (const id of ['q-nombre-niveaux', 'q-niveaux-emprise-0', 'q-niveaux-emprise-25', 'q-niveaux-emprise-2x']) assert.equal(emprisesDeQuestion(id), null);
});

test('message : phrase lisible + bloc borné, réponses connues reprises ; bulle sans le bloc', () => {
  const m = validerMasseCarte({ emprises: [{ surface: 900, niveauxHorsSol: null, niveauxRepondus: 4 }, { surface: 200, niveauxHorsSol: 2 }, { surface: 50 }] })!;
  const connus = niveauxConnus(m);
  assert.deepEqual(connus, { 1: 4 });
  const t = messageNiveauxPlan({ fichier: 'masse.pdf', chemin: CHEMIN, niveaux: { ...connus, 3: 2, 0: 5, 2: 99 } });
  assert.match(t, /^Pour le plan « masse\.pdf » — nombre de niveaux par bâtiment \(rez-de-chaussée compris\) : bâtiment 1 : 4 niveaux ; bâtiment 3 : 2 niveaux\./);
  const j = JSON.parse(/```mimmoza-plan-niveaux\n(.*)\n```/.exec(t)![1]!);
  assert.deepEqual(j, { v: 1, chemin: CHEMIN, niveaux: { 1: 4, 3: 2 } });
  assert.deepEqual(JSON.parse(/```mimmoza-plan-niveaux\n(.*)\n```/.exec(messageNiveauxPlan({ fichier: 'x.pdf', chemin: null, niveaux: { 2: 1 } }))![1]!), { v: 1, niveaux: { 2: 1 } });
  assert.equal(sansBlocPlanNiveaux(t).includes('```'), false);
  assert.equal(texteBulleUtilisateur(t).visible, sansBlocPlanNiveaux(t));
});
