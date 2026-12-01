// node --test src/spaces/copilot/lib/bim17Agent.test.ts
// BIM-17 — côté site : étapes de l'agent visibles dans le chat, carte `studio_commande` transmise au Studio comme
// celle de `studio_commander`, catalogue complet identique au pont (toutes ses commandes présentes).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { libelleEtapeAgent, OUTILS_AGENT_BIM17 } from './etapesAgent.ts';
import { lireCarteCommande } from '../studio3d/pontCommandesSite.ts';
import { CATALOGUE_COMMANDES_CHAT } from '../../promoteur/shared/echangeStudio/pontCommandesStudio.ts';

test('BIM-17 — étapes lisibles pour chaque outil d’agent', () => {
  for (const n of OUTILS_AGENT_BIM17) assert.ok(libelleEtapeAgent(n, {}), n);
  assert.equal(libelleEtapeAgent('get_parcel_summary', {}), null);
  assert.equal(
    libelleEtapeAgent('studio_commande', { commande: 'bim-chiffrer', etape_du_plan: '2/4 — chiffrer en DPGF' }, { status: 'ok', data: { libelle: 'Chiffrer les travaux' } }),
    'Studio : Chiffrer les travaux — 2/4 — chiffrer en DPGF',
  );
  assert.equal(libelleEtapeAgent('projet_etat', { sections: ['chiffrage', 'controles'] }), 'Lecture de l’état du projet (chiffrage, controles)');
  assert.match(libelleEtapeAgent('studio_attendre', { reference: 'toolu_x' }, { data: { statut: 'en_attente' } }) ?? '', /pas encore de réponse/);
});

test('BIM-17 — la carte de studio_commande est transmise au Studio (même chemin que studio_commander)', () => {
  const tc = { id: 'toolu_1', name: 'studio_commande', status: 'success', output: { status: 'ok', data: { carte: 'commande-studio', commande: { id: 'ajouter-etage', params: { nombre: 1 } }, phrase: null, libelle: 'Ajouter un étage', emis_le: 5 } } };
  const c = lireCarteCommande(tc);
  assert.ok(c);
  assert.equal(c!.commande!.id, 'ajouter-etage');
  // Attente d'accord / refus : aucune carte, rien n'est envoyé.
  assert.equal(lireCarteCommande({ ...tc, output: { status: 'confirmation_requise', data: { carte: 'attente-accord' } } }), null);
  assert.equal(lireCarteCommande({ ...tc, output: { status: 'error', message: 'Paramètres refusés' } }), null);
  assert.equal(lireCarteCommande({ ...tc, status: 'running' }), null);
});

test('BIM-17 — catalogue complet (copie du Studio) : toutes les commandes du pont, empreinte', () => {
  const cat = JSON.parse(readFileSync(new URL('../../promoteur/shared/echangeStudio/catalogueCommandesStudio.json', import.meta.url), 'utf8'));
  assert.equal(cat.format, 'mimmoza-catalogue-commandes-studio');
  assert.match(cat.empreinte, /^fnv1a32:[0-9a-f]{8}$/);
  const ids = new Set(cat.commandes.map((e: { id: string }) => e.id));
  for (const p of CATALOGUE_COMMANDES_CHAT) assert.ok(ids.has(p.id), p.id);
});
