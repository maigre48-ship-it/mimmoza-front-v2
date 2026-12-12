// supabase/functions/_shared/mission-carte/uniteFonciere.test.ts
// MULTI-PARCELLES-1 — unité foncière (pur) : lecture de plusieurs références, contiguïté, union, surface, réserves.
// Parcelles FICTIVES (__fixtures__/unite-fonciere-fictive.ts : commune 99101, contours rectangulaires). Aucun réseau.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/mission-carte/uniteFonciere.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { lireReferenceCadastrale } from './parcelle-cadastrale.ts';
import {
  MAX_PARCELLES_UNITE, calculerUniteFonciere, lireListeIdu, lireReferencesCadastrales, markdownUnite, multiParcellesActif, reservesUnite, verdictUnite, type ParcelleUF,
} from './unite-fonciere.ts';
import { PARCELLES_FICTIVES, idu } from './__fixtures__/unite-fonciere-fictive.ts';

const P = (...n: number[]): ParcelleUF[] => n.map((k) => ({ idu: idu(k), contenance_m2: PARCELLES_FICTIVES[idu(k)].contenance, geometrie: PARCELLES_FICTIVES[idu(k)].geometrie, commune: 'Villefictive (FICTIF)', code_insee: '99101' }));

test('interrupteur : éteint par défaut, allumé seulement par « actif »', () => {
  assert.equal(multiParcellesActif(() => undefined), false);
  assert.equal(multiParcellesActif(() => 'oui'), false);
  assert.equal(multiParcellesActif((k) => (k === 'COPILOT_MISSION_MULTI_PARCELLES' ? 'actif' : undefined)), true);
});

test('lecture : plusieurs IDU (collés, espacés, dans une phrase), doublons retirés, ordre de saisie gardé', () => {
  const r = lireReferencesCadastrales('Dossier complet pour 64065000AI0002, 64065 000 AI 0003 et 64065000AI0002 ; plus 64065000AP0350');
  assert.deepEqual(r.map((x) => (x.forme === 'idu' ? x.idu : '?')), ['64065000AI0002', '64065000AI0003', '64065000AP0350']);
});

test('lecture : une section et plusieurs numéros, même commune', () => {
  const r = lireReferencesCadastrales('section AI n° 2, 3 et 5 à Ascain (64)');
  assert.deepEqual(r.map((x) => (x.forme === 'section_numero' ? `${x.section}${x.numero}@${x.commune}/${x.departement}` : '?')), ['AI0002@ascain/64', 'AI0003@ascain/64', 'AI0005@ascain/64']);
  assert.equal(lireReferencesCadastrales('parcelles AI 12 et 13 à Ascain 64310').length, 2);
});

test('lecture : une seule référence ou une adresse → même résultat que la lecture d’une parcelle', () => {
  assert.deepEqual(lireReferencesCadastrales('64065000AI0002'), [lireReferenceCadastrale('64065000AI0002')]);
  assert.deepEqual(lireReferencesCadastrales('section AI n° 2 à Ascain'), [lireReferenceCadastrale('section AI n° 2 à Ascain')]);
  assert.deepEqual(lireReferencesCadastrales('12 rue de la Mairie, 64310 Ascain'), []);
  assert.deepEqual(lireReferencesCadastrales(null), []);
});

test('deux parcelles accolées : un seul tenant, 30 m de limite commune, union = un contour, surface = somme des contenances', () => {
  const u = calculerUniteFonciere(P(1, 2));
  assert.equal(u.contigue, true);
  assert.equal(verdictUnite(u), 'un_seul_tenant');
  assert.deepEqual(u.limites_communes, [{ a: idu(1), b: idu(2), longueur_m: 30 }]);
  assert.equal(u.surface_totale_m2, 2100);
  assert.equal(u.aire_contours_m2, 2100);
  assert.equal(u.union_faite, true);
  assert.equal(u.geometrie!.type, 'Polygon');
  assert.equal((u.geometrie!.coordinates as number[][][]).length, 1, 'un seul anneau, sans trou');
  assert.equal(u.reference, idu(1), 'parcelle de référence = la plus grande contenance');
});

test('sens de parcours différents et MultiPolygon du cadastre : l’union est faite quand même', () => {
  const u = calculerUniteFonciere(P(1, 2, 3)); // ZY0002 en MultiPolygon et en sens horaire
  assert.equal(u.contigue, true);
  assert.equal(u.union_faite, true);
  assert.equal(u.surface_totale_m2, 2700);
  assert.deepEqual(u.contacts_ponctuels, [{ a: idu(1), b: idu(3), longueur_m: 0 }], 'ZY0001 / ZY0003 : un seul point, signalé');
  assert.match(reservesUnite(u).join(' '), /ne se touchent que par un point/);
});

test('jonction en T (aucun sommet commun) : la limite commune est mesurée quand même', () => {
  const u = calculerUniteFonciere(P(1, 5));
  assert.equal(u.contigue, true);
  assert.deepEqual(u.limites_communes, [{ a: idu(1), b: idu(5), longueur_m: 25 }]);
  assert.equal(u.union_faite, true);
  assert.equal(u.aire_contours_m2, 1700);
});

test('contact par un seul point : pas un seul tenant', () => {
  const u = calculerUniteFonciere(P(1, 3));
  assert.equal(u.contigue, false);
  assert.equal(u.groupes.length, 2);
  assert.equal(u.union_faite, false);
  assert.equal(u.distance_min_groupes_m, 0);
});

test('parcelle séparée par 20 m : NON contiguës, groupes et distance mesurée dits, deux façons de continuer proposées', () => {
  const u = calculerUniteFonciere(P(1, 2, 4));
  assert.equal(u.contigue, false);
  assert.deepEqual(u.groupes, [[idu(1), idu(2)], [idu(4)]]);
  assert.equal(u.distance_min_groupes_m, 20);
  assert.equal(u.geometrie, null, 'aucune union de terrains séparés');
  assert.equal(u.surface_totale_m2, 2700, 'la somme des contenances reste donnée');
  const md = markdownUnite(u, { avantDevis: true });
  assert.match(md, /NON contiguës/);
  assert.match(md, /Traiter séparément/);
  assert.match(md, /Continuer quand même/);
  assert.match(md, /à valider par un professionnel/);
  assert.match(md, /distance minimale mesurée : 20 m/);
  assert.doesNotMatch(md, /\bconforme\b/i);
});

test('contenance non publiée : pas de surface totale « cadastrale », aire des contours donnée comme indicative', () => {
  const u = calculerUniteFonciere(P(2, 6));
  assert.equal(u.contigue, true);
  assert.equal(u.surface_totale_m2, null);
  assert.equal(u.aire_contours_m2, 1200);
  assert.match(markdownUnite(u), /indicative/);
});

test('contour absent : contiguïté « non vérifiable », jamais supposée', () => {
  const u = calculerUniteFonciere([...P(1), { idu: idu(2), contenance_m2: 900, geometrie: null }]);
  assert.equal(u.contigue, null);
  assert.equal(verdictUnite(u), 'non_verifiable');
  assert.equal(u.union_faite, false);
  assert.match(markdownUnite(u), /non vérifiable/);
});

test('réserves : le propriétaire n’est jamais vérifié ; deux communes signalées', () => {
  const u = calculerUniteFonciere([P(1)[0], { ...P(2)[0], code_insee: '99102' }]);
  const r = reservesUnite(u).join(' ');
  assert.match(r, /même propriétaire/);
  assert.match(r, /2 communes/);
  assert.match(markdownUnite(u), /un seul tenant/);
});

test('liste d’IDU d’un outil : 2 à 8 identifiants bien formés, sinon null', () => {
  assert.deepEqual(lireListeIdu([idu(1), ' 99101000zy0002 ']), [idu(1), idu(2)]);
  assert.equal(lireListeIdu([idu(1)]), null);
  assert.equal(lireListeIdu([idu(1), idu(1)]), null);
  assert.equal(lireListeIdu([idu(1), 'pas un idu']), null);
  assert.equal(lireListeIdu(Array.from({ length: MAX_PARCELLES_UNITE + 1 }, (_, i) => idu(i + 1))), null);
  assert.equal(lireListeIdu('x'), null);
});
