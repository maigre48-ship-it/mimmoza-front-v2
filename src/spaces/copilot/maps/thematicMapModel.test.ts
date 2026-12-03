import test from 'node:test';
import assert from 'node:assert/strict';
import { mapAnchors, noiseProperties, searchPolygon, validGeometry } from './thematicMapModel.ts';
import type { ActiveToolCall } from '../types/copilot.types';
const call = (data: unknown, status = 'success', input?: unknown): ActiveToolCall => ({ id:'x', name:'get_etude_parcelle', status, output:{ status:'ok', data }, input });
test('les coordonnées proposées par IA et les erreurs ne centrent pas la carte', () => {
  assert.deepEqual(mapAnchors([call({}, 'success', {lat:43, lng:-1})]), []);
  assert.deepEqual(mapAnchors([call({adresse:{lat:43,lon:-1}}, 'error')]), []);
  assert.deepEqual(mapAnchors([call({adresse:{lat:999,lon:-1}})]), []);
});
test('le centre communal est distinct et les points sont dédoublonnés', () => {
  const a = mapAnchors([call({parcelle:{lat:43,lon:-1}, precision:'centre_commune'}), call({adresse:{lat:43,lon:-1}})]);
  assert.equal(a.length,1); assert.match(a[0].precision,/Centre de commune/);
});
test('les secteurs sonores sont filtrés sans assimiler toutes les prescriptions à du bruit', () => {
  assert.equal(noiseProperties({libelle:'secteur affecté par le bruit'}), true);
  assert.equal(noiseProperties({libelle:'espace boisé classé'}), false);
});
test('le périmètre IGN est un polygone fermé en longitude latitude', () => {
  const ring = searchPolygon({lat:43,lon:-1,label:'x',precision:'point'},1000).coordinates[0];
  assert.deepEqual(ring[0], ring[4]); assert.ok(ring[0][0] < -1); assert.ok(ring[0][1] < 43); assert.ok(ring[2][0] > -1); assert.ok(ring[2][1] > 43);
});
test('un géocodage limité à la commune ou à la voie ne devient pas une adresse précise', () => {
  assert.match(mapAnchors([call({adresse:{lat:43,lon:-1,precision:'municipality'}})])[0].precision,/Centre de commune/);
  assert.match(mapAnchors([call({adresse:{lat:43,lon:-1,precision:'street'}})])[0].precision,/numéro non confirmé/);
});
test('géométries non localisées ou dans une autre projection rejetées', () => {
  assert.equal(validGeometry({type:'Point',coordinates:[-1,43]}),true);
  assert.equal(validGeometry({type:'Point',coordinates:[650000,6200000]}),false);
  assert.equal(validGeometry({type:'Polygon',coordinates:[]}),false);
  assert.equal(validGeometry({type:'Point',coordinates:[NaN,43]}),false);
});
// MEP5-CORR (02/12, production) : après une synthèse d'urbanisme ou une question de risques, la carte disait « point vérifié nécessaire ».
test('MEP-5 — synthèse d’urbanisme et PPR avec point vérifié : la carte se centre sur la parcelle', () => {
  const synthese: ActiveToolCall = { id:'s', name:'synthese_urbanisme', status:'success', output:{ status:'ok', data:{ parcelle:{ idu:'64065000AI0001', lat:43.3484, lon:-1.6214 } } } };
  const ppr: ActiveToolCall = { id:'p', name:'get_ppr_detail', status:'success', output:{ status:'ok', data:{ localisation:{ lat:43.3484, lon:-1.6214, idu:'64065000AI0001', precision:'cadastre' } } } };
  const a = mapAnchors([synthese, ppr]);
  assert.equal(a.length, 1);
  assert.equal(a[0].label, '64065000AI0001');
  // Sans point vérifié (réponse à la commune), le résultat ne porte aucune localisation : pas de centrage inventé.
  assert.deepEqual(mapAnchors([{ id:'q', name:'get_ppr_detail', status:'success', output:{ status:'ok', data:{ point_origine:'aucun_point_verifie' } }, input:{ lat:43.3486, lng:-1.6603 } }]), []);
});
