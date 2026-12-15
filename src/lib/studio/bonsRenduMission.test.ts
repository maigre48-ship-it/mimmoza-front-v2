// src/lib/studio/bonsRenduMission.test.ts
// MISSION-IMAGES-1 — bons de rendu de la mission côté site : lecture sans confiance de la carte de M07, garde pour la
// maquette ouverte, interrupteur du site, et carte « Ouvrir la maquette 3D » qui les transmet.
import assert from 'node:assert/strict';
import test from 'node:test';
import { lireBonsCarte, lireBonsMaquette, memoriserBons, oublierBons, phraseBon, type StockageBons } from './bonsRenduMission.ts';

const BON14 = { module: 'M14', bon: 'bon1.abc.def', libelle: '2 images de la mission', vues: ['trois_quarts_gauche', 'sejour'], jetons: 2980, expire_le: '2027-01-14T21:30:00.000Z' };
const BON15 = { module: 'M15', bon: 'bon1.ghi.jkl', libelle: 'Film 60 s de la mission', vues: [], jetons: 1490, expire_le: '2027-01-14T21:30:00.000Z' };

function memoire(): StockageBons & { m: Map<string, string> } {
  const m = new Map<string, string>();
  return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, v); }, removeItem: (k) => { m.delete(k); } };
}

test('lecture sans confiance : forme inattendue ignorée, un bon par module, vues bornées', () => {
  assert.deepEqual(lireBonsCarte(undefined), []);
  assert.deepEqual(lireBonsCarte([{ module: 'M14', bon: 'pas-un-bon', vues: ['x'], jetons: 1 }]), []);
  assert.deepEqual(lireBonsCarte([{ ...BON14, vues: [] }]), [], 'M14 sans vue : ignoré');
  assert.deepEqual(lireBonsCarte([{ ...BON14, jetons: -3 }]), []);
  const l = lireBonsCarte([BON14, BON14, BON15, { ...BON15, module: 'M99' }]);
  assert.deepEqual(l.map((b) => [b.module, b.jetons, b.vues.length]), [['M14', 2980, 2], ['M15', 1490, 0]]);
});

test('interrupteur du site éteint : rien n’est gardé ni lu (panneau d’avant)', () => {
  const s = memoire();
  assert.equal(memoriserBons('plan-1', lireBonsCarte([BON14]), s, false), false);
  assert.equal(s.m.size, 0);
  s.setItem('mzia-bons-rendu:plan-1', JSON.stringify([BON14]));
  assert.deepEqual(lireBonsMaquette('plan-1', Date.UTC(2026, 11, 16), s, false), []);
});

test('allumé : gardés POUR la maquette ouverte, relus (échéance comprise), oubliés une fois convertis en commande', () => {
  const s = memoire();
  const bons = lireBonsCarte([BON14, BON15]);
  assert.equal(memoriserBons('plan-1', bons, s, true), true);
  assert.deepEqual(lireBonsMaquette('plan-2', Date.UTC(2026, 11, 16), s, true), [], 'autre maquette : aucun bon');
  assert.deepEqual(lireBonsMaquette('plan-1', Date.UTC(2026, 11, 16), s, true).map((b) => b.module), ['M14', 'M15']);
  assert.deepEqual(lireBonsMaquette('plan-1', Date.UTC(2027, 1, 1), s, true), [], 'bons expirés : plus proposés (rien n’a été débité)');
  oublierBons('plan-1', ['M14'], s);
  assert.deepEqual(lireBonsMaquette('plan-1', Date.UTC(2026, 11, 16), s, true).map((b) => b.module), ['M15']);
  oublierBons('plan-1', ['M15'], s);
  assert.equal(s.m.size, 0);
});

test('phrase du panneau : prix plafond de la mission', () => {
  const [b14, b15] = lireBonsCarte([BON14, BON15]);
  assert.equal(phraseBon(b14, (v) => v.join(', ')), '2 images de la mission : trois_quarts_gauche, sejour — 2 980 jetons au plus');
  assert.equal(phraseBon(b15, () => ''), 'Film 60 s de la mission — 1 490 jetons au plus');
});

test('carte « Ouvrir la maquette 3D » de M07 : bons transmis à l’ouverture (interrupteur du site), carte d’avant sans eux', async () => {
  const { RENDUS_MISSION_SITE_ACTIF } = await import('./bonsRenduMission.ts');
  const { lireCarteMaquette3D, demanderOuvertureMaquette } = await import('../../spaces/copilot/studio3d/carteMaquette3D.ts');
  const { EVENEMENT_OUVRIR_MAQUETTE_3D } = await import('../maquette3d/convergence.ts');
  const proposition = {
    version: 'm07-maquette/1', titre: 'Proposition Mimmoza — Ascain', parcelles: ['64065000AB0001'], commune: 'Ascain', code_insee: '64065',
    parcelles_geo: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[-1.62, 43.35], [-1.619, 43.35], [-1.619, 43.351], [-1.62, 43.35]]] } }],
    regles: {}, programme: { nb_logements: 12 }, sources: [],
  };
  const sortie = (rendus?: unknown) => ({ id: 'tc', name: 'mission_carte', status: 'success', output: { data: { maquette_3d: {
    type: 'maquette_3d', libelle: 'Ouvrir la maquette 3D', evenement: EVENEMENT_OUVRIR_MAQUETTE_3D, module: 'M07', proposition, ...(rendus ? { panneau: 'pro', rendus } : {}),
  } } } });
  const avant = lireCarteMaquette3D(sortie())!;
  assert.equal(avant.bons, undefined);
  assert.equal('bons' in avant, false, 'carte d’avant, à l’identique');
  const c = lireCarteMaquette3D(sortie([BON14, BON15]))!;
  assert.equal(c.panneau, 'pro');
  const recu: unknown[] = [];
  const cible = { dispatchEvent: (e: Event) => { const d = (e as CustomEvent).detail; d.prise = true; recu.push(d); return true; } };
  demanderOuvertureMaquette(c, () => undefined, cible as never);
  const d = recu[0] as { bons?: { module: string }[] };
  if (RENDUS_MISSION_SITE_ACTIF) assert.deepEqual(d.bons!.map((b) => b.module), ['M14', 'M15']);
  else assert.equal(d.bons, undefined);
});

test('client commande-image-v1 : devisBon envoie le bon (jamais de vues ni de prix) et lit le devis de la mission', async () => {
  const { clientCommandeImage } = await import('./commandeImageLogique.ts');
  const envoyes: Record<string, unknown>[] = [];
  const client = clientCommandeImage(async (corps) => {
    envoyes.push(corps);
    return { ok: true, jeton_devis: 'j', texte: 't', note: null, devis: { jetons: 1490, prix_ht_eur: 149, vues: ['film_60s'], ambiance: 'jour', expire_le: 'x', film: true }, mission: { id: 'mc-1', module: 'M15', forfait: 1490 } };
  });
  const r = await client.devisBon({ bon: 'bon1.a.b', maquetteArchitecte: { v: 1 }, ambiance: 'jour', interieurs: true });
  assert.deepEqual(envoyes[0], { action: 'devis', bon_mission: 'bon1.a.b', maquette_architecte: { v: 1 }, ambiance: 'jour', interieurs: true });
  assert.ok(r.ok);
  assert.deepEqual([r.valeur.jetons, r.valeur.film, r.valeur.mission], [1490, true, { id: 'mc-1', module: 'M15', forfait: 1490 }]);
});
