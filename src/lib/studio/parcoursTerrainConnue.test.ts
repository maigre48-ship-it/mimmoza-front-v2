// src/lib/studio/parcoursTerrainConnue.test.ts — PARCOURS-TERRAIN-1 (14/12/2026)
// Parcelle déjà résolue dans la conversation → proposée à l'étape 1 du parcours (jamais validée sans clic).
import test from 'node:test';
import assert from 'node:assert/strict';
import { libelleParcelleConnue, messageConfirmerParcelleConnue, parcelleConnueDuFil } from './parcoursTerrain.ts';

const nb = (s: string) => s.replace(/[  ]/g, ' ');
const resolution = (idu: string, m2: number | null, commune = 'Ascain') => ({ name: 'get_parcelle_depuis_adresse', status: 'success', output: { status: 'ok', data: {
  adresse: { libelle: 'Ascain', commune, code_insee: idu.slice(0, 5) }, parcelle: { idu, code_insee: idu.slice(0, 5), contenance_m2: m2 } } } });
const etude = (idu: string, m2: number | null, commune: string | null = 'Ascain') => ({ name: 'get_etude_parcelle', status: 'success', output: { status: 'ok', data: {
  parcelle: { idu, code_insee: idu.slice(0, 5), commune, surface_m2: m2, lat: 43.34, lon: -1.62 }, evidences: [] } } });

test('cas Ascain du 14/12 : AP0350 résolue par le chat → proposée (IDU, 1 487 m², commune)', () => {
  const fil = [
    { role: 'user', text: 'Je veux étudier la faisabilité d’un projet de logements sur la parcelle AP0350 à Ascain (64310)' },
    { role: 'assistant', toolCalls: [resolution('64065000AP0350', 1487), etude('64065000AP0350', 1487)] },
  ];
  const p = parcelleConnueDuFil(fil);
  assert.deepEqual(p && { idu: p.idu, surface_m2: p.surface_m2, commune: p.commune, code_insee: p.code_insee }, { idu: '64065000AP0350', surface_m2: 1487, commune: 'Ascain', code_insee: '64065' });
  assert.equal(nb(libelleParcelleConnue(p!)), '64065000AP0350, 1 487 m²');
  const msg = nb(messageConfirmerParcelleConnue(p!));
  assert.match(msg, /^Je confirme mon terrain : parcelle 64065000AP0350 \(1 487 m² cadastraux, Ascain\), déjà trouvée dans cette conversation\./);
  assert.match(msg, /étape 2 — Programme & conception/);
});

test('plusieurs parcelles connues : la plus récente (dernier message, dernier outil) l’emporte', () => {
  const fil = [
    { role: 'assistant', toolCalls: [etude('64065000AI0001', 66)] },
    { role: 'user', text: 'et plutôt AP0350 ?' },
    { role: 'assistant', toolCalls: [resolution('64065000AP0350', 1487), etude('64065000AP0351', 900)] },
  ];
  assert.equal(parcelleConnueDuFil(fil)?.idu, '64065000AP0351');
});

test('surface ou commune manquante : complétée par un appel plus ancien sur la MÊME parcelle seulement', () => {
  const memeParcelle = [{ role: 'assistant', toolCalls: [resolution('64065000AP0350', 1487, 'Ascain'), etude('64065000AP0350', null, null)] }];
  const p = parcelleConnueDuFil(memeParcelle);
  assert.equal(p?.surface_m2, 1487); assert.equal(p?.commune, 'Ascain');
  const autreParcelle = [{ role: 'assistant', toolCalls: [resolution('64065000AI0001', 66), etude('64065000AP0350', null, null)] }];
  const q = parcelleConnueDuFil(autreParcelle);
  assert.equal(q?.idu, '64065000AP0350'); assert.equal(q?.surface_m2, null); assert.equal(q?.commune, null);
  assert.equal(nb(libelleParcelleConnue(q!)), '64065000AP0350');
  assert.equal(messageConfirmerParcelleConnue(q!).startsWith('Je confirme mon terrain : parcelle 64065000AP0350, déjà trouvée'), true);
});

test('rien d’exploitable : pas de parcelle (outil en erreur, statut non ok, IDU absent ou invalide, texte seul, autre outil)', () => {
  assert.equal(parcelleConnueDuFil(null), null);
  assert.equal(parcelleConnueDuFil([]), null);
  assert.equal(parcelleConnueDuFil([{ role: 'user', text: 'parcelle 64065000AP0350' }]), null);
  assert.equal(parcelleConnueDuFil([{ role: 'assistant', toolCalls: [{ ...etude('64065000AP0350', 1487), status: 'error' }] }]), null);
  assert.equal(parcelleConnueDuFil([{ role: 'assistant', toolCalls: [{ name: 'get_parcelle_depuis_adresse', status: 'success', output: { status: 'not_found', data: { parcelle: { idu: '64065000AP0350' } } } }] }]), null);
  assert.equal(parcelleConnueDuFil([{ role: 'assistant', toolCalls: [{ name: 'get_parcelle_depuis_adresse', status: 'success', output: { status: 'ok', data: { adresse: {}, parcelle: null } } }] }]), null);
  assert.equal(parcelleConnueDuFil([{ role: 'assistant', toolCalls: [etude('AP0350', 1487)] }]), null);
  assert.equal(parcelleConnueDuFil([{ role: 'assistant', toolCalls: [{ name: 'rechercher_parcelles', status: 'success', output: { status: 'ok', data: { parcelle: { idu: '64065000AP0350' } } } }] }]), null);
});

test('get_parcel_summary (données à plat) et IDU corse (2A) reconnus ; IDU normalisé en capitales', () => {
  const resume = { name: 'get_parcel_summary', status: 'success', output: { status: 'ok', data: { cadastral_ref: '2a004000ab0012', commune: 'Ajaccio', surface_m2: 512.4 } } };
  const p = parcelleConnueDuFil([{ role: 'assistant', toolCalls: [resume] }]);
  assert.deepEqual(p && { idu: p.idu, surface_m2: p.surface_m2, commune: p.commune, code_insee: p.code_insee }, { idu: '2A004000AB0012', surface_m2: 512, commune: 'Ajaccio', code_insee: '2A004' });
});
