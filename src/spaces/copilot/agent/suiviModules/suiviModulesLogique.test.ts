import test from 'node:test';
import assert from 'node:assert/strict';
import {
  construireSuivi, etatModule, lireLigneSuivi, suiviModulesActif, suiviModulesAffichable,
} from './suiviModulesLogique';

const LIB = { M01: 'Identification foncière et cadastre', M03: 'Urbanisme et PLU', M05: 'Étude de marché', M13: 'Bilan promoteur' };
const eur = (j: number) => `${(j * 0.1).toFixed(0)} € HT`;

test('interrupteur éteint par défaut ; carte seulement pour une mission à la carte', () => {
  assert.equal(suiviModulesActif(undefined), false);
  assert.equal(suiviModulesActif({}), false);
  assert.equal(suiviModulesActif({ VITE_MISSION_SUIVI_MODULES: 'oui' }), false);
  assert.equal(suiviModulesActif({ VITE_MISSION_SUIVI_MODULES: 'actif' }), true);
  assert.equal(suiviModulesAffichable({ type: 'mission_carte' }, false), false);
  assert.equal(suiviModulesAffichable({ type: 'faisabilite' }, true), false);
  assert.equal(suiviModulesAffichable({ type: 'mission_carte' }, true), true);
});

test('lecture sans confiance : code ou statut illisible → écarté', () => {
  assert.equal(lireLigneSuivi(null), null);
  assert.equal(lireLigneSuivi({ module_code: 'X1', statut: 'livre' }), null);
  assert.equal(lireLigneSuivi({ module_code: 'M01', statut: 'inconnu' }), null);
  const l = lireLigneSuivi({ module_code: 'M13', statut: 'echec', prix_jetons: '390', jetons_rembourses: 390, ordre: 4, raison: '  Pas de prix du neuf  ' });
  assert.deepEqual(l && { p: l.prixJetons, r: l.jetonsRembourses, o: l.ordre, raison: l.raison, q: l.quantite }, { p: 390, r: 390, o: 4, raison: 'Pas de prix du neuf', q: 1 });
});

test('échec avec jetons rendus = « remboursé » ; échec sans remboursement = « non livré »', () => {
  assert.equal(etatModule({ statut: 'echec', jetonsRembourses: 90 }), 'rembourse');
  assert.equal(etatModule({ statut: 'echec', jetonsRembourses: 0 }), 'non_livre');
  assert.equal(etatModule({ statut: 'attente_utilisateur', jetonsRembourses: 0 }), 'attend_vous');
  assert.equal(etatModule({ statut: 'retire', jetonsRembourses: 0 }), 'annule');
});

test('mission type Ascain : 3 livrés, bilan en attente de réponse, résumé lisible, ordre du devis', () => {
  const s = construireSuivi([
    { module_code: 'M13', ordre: 3, statut: 'attente_utilisateur', prix_jetons: 390 },
    { module_code: 'M01', ordre: 0, statut: 'livre', prix_jetons: 90, jetons_debites: 90 },
    { module_code: 'M03', ordre: 1, statut: 'livre', prix_jetons: 190, jetons_debites: 190 },
    { module_code: 'M05', ordre: 2, statut: 'livre', prix_jetons: 290, jetons_debites: 290 },
  ], LIB, eur);
  assert.deepEqual(s.modules.map((m) => m.code), ['M01', 'M03', 'M05', 'M13']);
  assert.equal(s.modules[3].libelleEtat, 'Attend votre réponse');
  assert.equal(s.resume, '3 modules livrés sur 4 · 1 question en attente de votre réponse.');
});

test('panne remboursée : montant rendu dans le résumé, raison du serveur conservée, ligne illisible comptée', () => {
  const s = construireSuivi([
    { module_code: 'M01', ordre: 0, statut: 'livre', prix_jetons: 90 },
    { module_code: 'M06', ordre: 1, statut: 'echec', prix_jetons: 490, jetons_rembourses: 490, raison: 'Aucun programme possible', origine: 'ajoute_dependance' },
    { module_code: 'M13', ordre: 2, statut: 'rembourse', prix_jetons: 390, jetons_rembourses: 390 },
    { pas: 'une ligne' },
  ], LIB, eur);
  assert.equal(s.lignesIllisibles, 1);
  assert.equal(s.modules[1].libelle, 'M06', 'libellé inconnu : le code, rien d’inventé');
  assert.equal(s.modules[1].raison, 'Aucun programme possible');
  assert.equal(s.modules[1].ajouteParDependance, true);
  assert.equal(s.jetonsRembourses, 880);
  assert.equal(s.resume, '1 module livré sur 3 · 2 non livrés (88 € HT rendus sur votre solde).');
});

test('rien à suivre (aucune ligne, ou devis seul) → pas de résumé', () => {
  assert.equal(construireSuivi([], LIB, eur).resume, null);
  assert.equal(construireSuivi(null, LIB, eur).resume, null);
  assert.equal(construireSuivi([{ module_code: 'M01', statut: 'devis', ordre: 0 }], LIB, eur).resume, null);
});
