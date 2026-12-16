// src/spaces/copilot/studio3d/toutEnLigne1Front.test.ts
// TOUT-EN-LIGNE-1 — carte « Ouvrir la maquette 3D » du chat : lecture de `data.maquette_3d` (3D préparée, ou maquette
// proposée par M07 de la mission à la carte), événement mimmoza:ouvrir-maquette-3d, entrée de « Mimmoza dessine » tirée de
// la proposition de M07 (dessinée pour de vrai par planPropose), rendu du bouton. Sans réseau ni navigateur.
// Lancement : node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/studio3d/toutEnLigne1Front.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { cartesMaquette3D, demanderOuvertureMaquette, lireCarteMaquette3D } from './carteMaquette3D.ts';
import { CarteMaquette3D, MESSAGE_SANS_ECOUTEUR } from './BoutonMaquette3D.tsx';
import { CONVERGENCE_3D_SITE_ACTIF, EVENEMENT_OUVRIR_MAQUETTE_3D, entreeDepuisPropositionMission, lirePropositionMission, type DemandeOuvertureMaquette } from '../../../lib/maquette3d/convergence.ts';
import { proposerPlan } from '../../../lib/maquette3d/planPropose.ts';
import { parcelleReunie } from '../../visite/maquetteProposee.ts';

const PREP = '11111111-2222-4333-8444-555555555555';
/** Rectangle WGS84 près d'Ascain (≈ 52 × 48 m) ; i = rang de la parcelle (côte à côte). */
const carre = (i: number) => {
  const x0 = -1.58 + i * 0.00065, y0 = 43.31;
  return { type: 'Feature', properties: { idu: `64065000AI000${i + 1}` }, geometry: { type: 'Polygon', coordinates: [[[x0, y0], [x0 + 0.00065, y0], [x0 + 0.00065, y0 + 0.00043], [x0, y0 + 0.00043], [x0, y0]]] } };
};
/** Forme EXACTE de la carte du serveur (copilot-chat/agent/mission-m07-maquette.ts, carteMaquette3DMission). */
const carteServeurM07 = () => ({
  type: 'maquette_3d', libelle: 'Ouvrir la maquette 3D', evenement: 'mimmoza:ouvrir-maquette-3d', module: 'M07',
  proposition: {
    version: 'm07-maquette/1', titre: 'Proposition Mimmoza — Ascain, parcelles 64065000AI0001 + 64065000AI0002',
    parcelles: ['64065000AI0001', '64065000AI0002'], commune: 'Ascain', code_insee: '64065', parcelles_geo: [carre(0), carre(1)],
    regles: { hauteur_max_m: 7, point_mesure: 'egout', niveaux_max: null, emprise_sol_max_pct: 40, recul_voie_m: 5, recul_limites_m: 3.5, pleine_terre_min_pct: 35, mixite_sociale_pct: 60 },
    programme: { nb_logements: 12, typologies: null, niveaux: 2, nb_lls: null },
    sources: ['hauteur maximale 7 m (à l’égout) lue par M03'],
  },
});
const appel = (name: string, data: unknown, status = 'success') => ({ id: `tc-${name}`, name, status, output: { status: 'ok', data } });

test('interrupteur du site : la carte n’est rendue que si CONVERGENCE_3D_SITE_ACTIF (CopilotMessage)', () => {
  const src = readFileSync(new URL('../components/CopilotMessage.tsx', import.meta.url), 'utf8');
  assert.match(src, /const cartesMaquette = CONVERGENCE_3D_SITE_ACTIF && message\.status === 'complete' \? cartesMaquette3D\(message\.toolCalls\) : \[\];/);
  assert.equal(typeof CONVERGENCE_3D_SITE_ACTIF, 'boolean');
});

test('carte de studio_preparer_3d : 3D préparée courante (identifiant relu), panneau « pro » gardé ; formes inattendues ignorées', () => {
  const c = lireCarteMaquette3D(appel('studio_preparer_3d', { preparation_id: PREP, maquette_3d: { type: 'maquette_3d', libelle: 'Ouvrir la maquette 3D', evenement: EVENEMENT_OUVRIR_MAQUETTE_3D, preparation_id: PREP, panneau: 'pro' } }));
  assert.deepEqual(c, { cle: 'tc-studio_preparer_3d', libelle: 'Ouvrir la maquette 3D', panneau: 'pro', preparationId: PREP });
  assert.equal(lireCarteMaquette3D(appel('studio_preparer_3d', { maquette_3d: { type: 'maquette_3d', evenement: 'autre', preparation_id: PREP } })), null);
  assert.equal(lireCarteMaquette3D(appel('studio_preparer_3d', { maquette_3d: { type: 'maquette_3d', evenement: EVENEMENT_OUVRIR_MAQUETTE_3D, preparation_id: 'x' } })), null, 'jamais d’identifiant inventé');
  assert.equal(lireCarteMaquette3D(appel('studio_preparer_3d', { preparation_id: PREP })), null, 'sortie d’avant (interrupteur serveur éteint) : aucune carte');
  assert.equal(lireCarteMaquette3D({ ...appel('studio_preparer_3d', {}), status: 'running' }), null);
  const deux = [appel('a', { maquette_3d: { type: 'maquette_3d', evenement: EVENEMENT_OUVRIR_MAQUETTE_3D, preparation_id: PREP } }), { ...appel('b', { maquette_3d: { type: 'maquette_3d', evenement: EVENEMENT_OUVRIR_MAQUETTE_3D, preparation_id: PREP } }), id: 'tc-b' }];
  assert.deepEqual(cartesMaquette3D(deux).map((x) => x.cle), ['tc-b'], 'une seule carte par 3D préparée');
});

test('carte de mission_carte (M07 livré) : proposition relue sans confiance ; proposition invalide → aucune carte', () => {
  const c = lireCarteMaquette3D(appel('mission_carte', { kind: 'mission_carte_v1', maquette_3d: carteServeurM07() }));
  assert.ok(c?.proposition);
  assert.deepEqual(c.proposition.parcelles, ['64065000AI0001', '64065000AI0002']);
  assert.equal(c.proposition.regles.point_mesure, 'egout');
  const sansGeo = { ...carteServeurM07(), proposition: { ...carteServeurM07().proposition, parcelles_geo: [] } };
  assert.equal(lireCarteMaquette3D(appel('mission_carte', { maquette_3d: sansGeo })), null);
  assert.equal(lirePropositionMission({ version: 'autre' }), null);
});

test('entrée de « Mimmoza dessine » : deux parcelles réunies, plan VRAIMENT dessiné (logements, LLS au minimum du PLU)', () => {
  const p = lirePropositionMission(carteServeurM07().proposition)!;
  const e = entreeDepuisPropositionMission(p);
  assert.equal((e.parcelle as { geometry: { type: string } }).geometry.type, 'MultiPolygon');
  const r = proposerPlan({ ...e, parcelle: parcelleReunie(e.parcelle) });
  assert.ok(r.ok, r.ok ? '' : r.erreur);
  if (!r.ok) return;
  assert.ok(r.logements.length >= 1 && r.logements.length <= 12);
  const lls = r.logements.filter((l) => l.lls).length;
  assert.equal(lls, Math.ceil(r.logements.length * 0.6 - 1e-9), 'mixité 60 % arrondie à l’entier supérieur');
  assert.equal(r.bilan.hauteur_etage_m, 2.7);
});

test('bouton : événement mimmoza:ouvrir-maquette-3d avec la proposition ; sans écouteur → false (message dit)', () => {
  const carte = lireCarteMaquette3D(appel('mission_carte', { maquette_3d: carteServeurM07() }))!;
  const cible = new EventTarget();
  let recu: DemandeOuvertureMaquette | null = null;
  cible.addEventListener(EVENEMENT_OUVRIR_MAQUETTE_3D, (ev) => { recu = (ev as CustomEvent<DemandeOuvertureMaquette>).detail; recu.prise = true; recu.repondre(null); });
  const reponses: (string | null)[] = [];
  assert.equal(demanderOuvertureMaquette(carte, (m) => reponses.push(m), cible), true);
  assert.deepEqual(reponses, [null]);
  assert.deepEqual(recu!.proposition!.parcelles, ['64065000AI0001', '64065000AI0002']);
  assert.equal(demanderOuvertureMaquette(carte, () => {}, new EventTarget()), false);
  assert.match(MESSAGE_SANS_ECOUTEUR, /maquette 3D/);
});

test('rendu : « Ouvrir la maquette 3D » et la mention de proposition indicative ; jamais « Studio »', () => {
  const carte = lireCarteMaquette3D(appel('mission_carte', { maquette_3d: carteServeurM07() }))!;
  const html = renderToStaticMarkup(createElement(CarteMaquette3D, { carte }));
  assert.match(html, /Ouvrir la maquette 3D/);
  assert.match(html, /Proposition indicative Mimmoza — 2 parcelles, 12 logement\(s\) au programme/);
  assert.doesNotMatch(html, /Studio/);
});
