// IMAGES-1 — client pur de la commande d'images (transport simulé).
// ESBUILD_MODULE=… node --import ./scripts/crochets-tests.mjs --test src/lib/studio/commandeImageLogique.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { clientCommandeImage } from './commandeImageLogique';

test('devis puis confirmation puis livraison : corps envoyés, réponses lues', async () => {
  const envoyes: Record<string, unknown>[] = [];
  const reponses: Record<string, unknown>[] = [
    { ok: true, jeton_devis: 'j.s', devis: { jetons: 1490, prix_ht_eur: 149, vues: ['face'], ambiance: 'jour', expire_le: '2026-12-04T10:00:00.000Z' }, texte: 'Devis', note: null },
    { ok: true, commande_id: 'c1', statut: 'soumise', texte: 'Commande enregistrée' },
    { ok: true, commande_id: 'c1', statut: 'livree', jetons_factures: 1490, jetons_rembourses: 0,
      livraison: { texte: 'Vos images', nature: 'Image de synthèse', images: [{ vue: 'face', libelle: 'Face', url: 'https://x/1', legende: 'Rendu du projet — non contractuel' }] } },
  ];
  const c = clientCommandeImage(async (corps) => { envoyes.push(corps); return reponses.shift()!; });
  const d = await c.devis({ sourceTravailId: 's1', vues: ['face'] });
  assert.ok(d.ok && d.valeur.jetons === 1490);
  const cf = await c.confirmer('j.s');
  assert.ok(cf.ok && cf.valeur.statut === 'soumise' && !cf.valeur.final);
  const s = await c.suivre('c1');
  assert.ok(s.ok && s.valeur.final && s.valeur.images[0]!.legende === 'Rendu du projet — non contractuel');
  assert.deepEqual(envoyes.map((e) => e['action']), ['devis', 'confirmer', 'suivre']);
  assert.equal(envoyes[0]!['conversation_id'], null);
});

test('refus du serveur (402) et panne réseau : message lisible, jamais d’exception', async () => {
  const c = clientCommandeImage(async () => ({ ok: false, code: 'solde_insuffisant', message: 'Solde insuffisant : 1490 jetons nécessaires.' }));
  const r = await c.confirmer('j.s');
  assert.deepEqual(r, { ok: false, code: 'solde_insuffisant', message: 'Solde insuffisant : 1490 jetons nécessaires.' });
  const panne = clientCommandeImage(async () => { throw new Error('réseau'); });
  const p = await panne.suivre('c1');
  assert.equal(p.ok === false && p.code, 'reseau');
});
