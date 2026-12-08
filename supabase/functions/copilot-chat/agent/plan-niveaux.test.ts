// supabase/functions/copilot-chat/agent/plan-niveaux.test.ts
// LECTURE-PLANS-11 — bloc ```mimmoza-plan-niveaux``` (niveaux d'un plan de masse bâtiment par bâtiment) : lecture sans
// confiance, ajout à reponses.niveauxEmprises de l'appel analyser_plan, schéma de l'outil inchangé, câblage dans index.ts.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
import * as na from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { entreeAvecNiveauxDuBloc, LANGUE_BLOC_PLAN_NIVEAUX, lireBlocPlanNiveaux } from './plan-niveaux.ts';
import { OUTIL_ANALYSER_PLAN_DEF } from './outil-analyser-plan.ts';

const index = readFileSync(new URL('../index.ts', import.meta.url), 'utf8');
const UID = '0b0b0b0b-0000-4000-8000-000000000001';
const AUTRE = '0d0d0d0d-0000-4000-8000-000000000009';
const CONV = '0c0c0c0c-0000-4000-8000-000000000002';
const CHEMIN = `${UID}/${CONV}/20261208-101500-masse.pdf`;
const msg = (j: unknown) => `Pour le plan « masse.pdf » — nombre de niveaux par bâtiment : bâtiment 1 : 3 ; bâtiment 2 : 2\n\n\`\`\`${LANGUE_BLOC_PLAN_NIVEAUX}\n${typeof j === 'string' ? j : JSON.stringify(j)}\n\`\`\``;

Deno.test('bloc lu et validé ; refusé s’il est illisible, borné ou hostile', () => {
  na.deepEqual(lireBlocPlanNiveaux(msg({ v: 1, chemin: CHEMIN, niveaux: { 1: 3, 2: 2 } })), { chemin: CHEMIN, niveaux: { 1: 3, 2: 2 } });
  na.deepEqual(lireBlocPlanNiveaux(msg({ v: 1, niveaux: { 3: 1 } })), { chemin: null, niveaux: { 3: 1 } });
  for (const j of [{ v: 2, niveaux: { 1: 3 } }, { v: 1, niveaux: {} }, { v: 1, niveaux: { 1: 0 } }, { v: 1, niveaux: { 1: 31 } }, { v: 1, niveaux: { 1: 2.5 } },
    { v: 1, niveaux: { 0: 2 } }, { v: 1, niveaux: { 25: 2 } }, { v: 1, niveaux: { x: 2 } }, { v: 1, chemin: '../etc/passwd', niveaux: { 1: 2 } }, '{pas du json']) na.equal(lireBlocPlanNiveaux(msg(j)), null);
  na.equal(lireBlocPlanNiveaux('Combien de niveaux ?'), null);
  na.equal(lireBlocPlanNiveaux(msg({ v: 1, niveaux: { 1: 2 } }) + '\n' + msg({ v: 1, niveaux: { 1: 3 } })), null);
});

Deno.test('entrée d’analyser_plan : niveauxEmprises ajouté (réponses du modèle gardées), seulement pour le plan de l’utilisateur', () => {
  const b = lireBlocPlanNiveaux(msg({ v: 1, chemin: CHEMIN, niveaux: { 1: 3 } }));
  na.deepEqual(entreeAvecNiveauxDuBloc({ pieces_jointes: [CHEMIN], reponses: { nombreNiveaux: 2 } }, b, UID), { pieces_jointes: [CHEMIN], reponses: { nombreNiveaux: 2, niveauxEmprises: { 1: 3 } } });
  const autre = { pieces_jointes: [`${UID}/${CONV}/20261208-101500-autre.pdf`] };
  na.deepEqual(entreeAvecNiveauxDuBloc(autre, b, UID), autre);
  na.deepEqual(entreeAvecNiveauxDuBloc({ pieces_jointes: [CHEMIN] }, b, AUTRE), { pieces_jointes: [CHEMIN] });
  const sansChemin = lireBlocPlanNiveaux(msg({ v: 1, niveaux: { 2: 4 } }));
  na.deepEqual(entreeAvecNiveauxDuBloc({ pieces_jointes: [CHEMIN] }, sansChemin, UID), { pieces_jointes: [CHEMIN], reponses: { niveauxEmprises: { 2: 4 } } });
  na.deepEqual(entreeAvecNiveauxDuBloc({ pieces_jointes: [CHEMIN] }, null, UID), { pieces_jointes: [CHEMIN] });
});

Deno.test('schéma de l’outil inchangé (aucune clé ajoutée) et câblage dans index.ts', () => {
  const rep = (OUTIL_ANALYSER_PLAN_DEF.input_schema as unknown as { properties: { reponses: { properties: Record<string, unknown> } } }).properties.reponses.properties;
  na.deepEqual(Object.keys(rep), ['hauteurSousPlafondM', 'epaisseurDalleM', 'nombreNiveaux', 'indexNiveauPlan', 'denominateurEchelle', 'formeToit']);
  na.match(index, /if \(b\) \(effectiveContext as unknown as Record<string,unknown>\)\.plan_niveaux_carte = b;/);
  na.match(index, /if \(name === OUTIL_ANALYSER_PLAN && auth\) input = entreeAvecNiveauxDuBloc\(input, \(\(ctx as unknown as Record<string, unknown>\)\.plan_niveaux_carte \?\? null\) as BlocPlanNiveaux \| null, auth\.userId\);/);
});
