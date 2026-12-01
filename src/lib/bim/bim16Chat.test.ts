// BIM-16 — « tout piloté par le chat » (site, node --test) : gestes BIM-16 → commandes du pont validées, réglages lus dans la
// phrase, refus motivés, geste suivant de la carte, demande d'ouverture « lots isolés ».
import assert from 'node:assert/strict';
import test from 'node:test';
import { actionDepuisDemande, commandeBim, lotsNommes, optionsDepuisDemande, pertinentBim16, PLANCHES_PERMIS } from './commandesBim.ts';
import { creerDemandeOuverture, gestesSuivants, lireCarteBim } from '../../spaces/copilot/studio3d/bim/bimChat.ts';
import { CATALOGUE_COMMANDES_CHAT } from '../../spaces/promoteur/shared/echangeStudio/pontCommandesStudio.ts';

test('catalogue : entrées BIM-13 / BIM-16 ajoutées EN FIN, après bim-telecharger', () => {
  const ids = CATALOGUE_COMMANDES_CHAT.map((e) => e.id);
  const i = ids.indexOf('bim-telecharger');
  assert.deepEqual(ids.slice(i + 1), ['bim-controle-pmr', 'bim-plans', 'bim-prix-ouvrage', 'bim-structure', 'bim-regenerer', 'contexte-reel']);
});

test('commandes BIM-16 validées, refus motivés', () => {
  assert.deepEqual(commandeBim('plans', {}, null, { planches: PLANCHES_PERMIS, formats: ['pdf', 'png'], papier: 'a1' }).ok && true, true);
  const p = commandeBim('plans', {}, null, { planches: ['coupes', 'facades'], formats: 'dxf,png', echelle: '1/50' });
  assert.ok(p.ok); assert.deepEqual(p.ok && p.valeur.params, { planches: 'coupes,facades', formats: 'dxf,png', echelle: '50' });
  assert.equal(commandeBim('plans', {}, null, { planches: ['perspective'] }).ok, false);
  assert.equal(commandeBim('plans', {}, null, { formats: ['dwg'] }).ok, false);
  assert.equal(commandeBim('prix-ouvrage', {}, null, { ouvrage: 'béton' }).ok, false);
  assert.equal(commandeBim('prix-ouvrage', {}, null, { ouvrage: 'béton', prix: 180, unite: 'm³' }).ok, true);
  assert.equal(commandeBim('structure', {}, null, { systeme: 'poteaux' }).ok, false);
  assert.equal(commandeBim('contexte-reel', {}, null, {}).ok, false);
  assert.equal(commandeBim('contexte-reel', {}, null, { voisins: true, rayon: 900 }).ok, false);
  assert.deepEqual(commandeBim('regenerer').ok && commandeBim('regenerer'), { ok: true, valeur: { action: 'regenerer', libelle: 'Régénérer le BIM', id: 'bim-regenerer', params: {} } });
});

test('phrases : intention et réglages (sans IA)', () => {
  assert.equal(actionDepuisDemande('mets mon prix de béton à 180 €/m³'), 'prix-ouvrage');
  assert.deepEqual(optionsDepuisDemande('prix-ouvrage', 'mets mon prix de béton à 180 €/m³'), { ouvrage: 'beton', prix: 180, unite: 'm3' });
  assert.deepEqual(optionsDepuisDemande('contexte-reel', 'masque les voisins'), { voisins: false });
  assert.deepEqual(optionsDepuisDemande('contexte-reel', 'affiche le contexte réel dans un rayon de 200 m'), { voisins: true, relief: true, rayon: 200 });
  assert.equal(actionDepuisDemande('applique mes prix'), 'appliquer-prix'); // BIM-04 inchangé
  assert.notEqual(actionDepuisDemande('importe mon bordereau de prix CSV'), 'prix-ouvrage');
  assert.deepEqual(lotsNommes('le lot plomberie et l’électricité'), ['14', '16']);
  assert.deepEqual(lotsNommes('statut du lot 12'), []);
  assert.equal(pertinentBim16('statut du lot 12 de la grille de vente'), false);
});

test('carte : geste suivant et ouverture « lots isolés »', () => {
  assert.deepEqual(gestesSuivants('controle-pmr'), [{ libelle: 'Produire la notice d’accessibilité', action: 'plans', options: { planches: ['accessibilite'] } }]);
  assert.deepEqual(gestesSuivants('plans'), [{ libelle: 'Ouvrir l’onglet Plans', ouvrir: 'plans' }]);
  assert.deepEqual(gestesSuivants('structure').map((g) => g.libelle), ['Régénérer le BIM']);
  assert.deepEqual(gestesSuivants('contexte-reel'), []);
  assert.equal(creerDemandeOuverture('c1', 'maquette', ['16'], 5, true).isoler, true);
  assert.equal('isoler' in creerDemandeOuverture('c1', 'maquette', ['16'], 5), false);
  const carte = lireCarteBim({ id: 't1', name: 'bim_cout_travaux', status: 'done', output: { status: 'ok', data: { carte: 'bim-maquette', bim: { action: 'voir-maquette', lots: ['16'], isoler: true }, emis_le: 9 } } });
  assert.equal(carte?.isoler, true);
  const pmr = lireCarteBim({ id: 't2', name: 'bim_cout_travaux', status: 'done', output: { status: 'ok', data: { carte: 'commande-studio', commande: { id: 'bim-controle-pmr', params: {} }, bim: { action: 'controle-pmr' }, emis_le: 9 } } });
  assert.equal(pmr?.commande?.id, 'bim-controle-pmr');
});
