// supabase/functions/_shared/mission-carte/parcelleCadastrale.test.ts
// PARCOURS-MISSION-1 (PC-A) — référence cadastrale → parcelle (API Carto cadastre), RÉPONSES SIMULÉES : réponses réelles
// d'API Carto enregistrées (collecte du 02/12/2026, lecture du 09/12/2026 : __fixtures__/cadastre-reel.json) ; le
// référentiel des communes est simulé avec les codes INSEE réels d'Ascain (64065) et une homonymie FICTIVE. Aucun réseau.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/mission-carte/parcelleCadastrale.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import {
  API_CARTO_CADASTRE, ARRONDISSEMENTS_PLM, GEO_COMMUNES, centreParcelle, inseeDeLaParcelle, communeArrondissement, lireReferenceCadastrale, resoudreReferenceCadastrale, type Chercher,
} from './parcelle-cadastrale.ts';

const REEL = JSON.parse(readFileSync(new URL('./__fixtures__/cadastre-reel.json', import.meta.url), 'utf8')) as Record<string, unknown>;
const VIDE = { type: 'FeatureCollection', features: [] };

/** Faux réseau : (url) → réponse ; journal des URL demandées. */
function reseau(table: (u: URL) => { status?: number; corps: unknown } | null, journal: string[] = []): Chercher {
  return (url) => {
    journal.push(url);
    const r = table(new URL(url));
    const status = r?.status ?? (r ? 200 : 404);
    return Promise.resolve({ ok: status >= 200 && status < 300, status, json: () => Promise.resolve(r?.corps ?? VIDE) });
  };
}
const estCadastre = (u: URL) => `${u.origin}${u.pathname}` === API_CARTO_CADASTRE;
const estCommunes = (u: URL) => `${u.origin}${u.pathname}` === GEO_COMMUNES;

test('lecture : identifiant IDU à 14 caractères (collé ou espacé), dans une phrase', () => {
  assert.deepEqual(lireReferenceCadastrale('64065000AI0002'), { forme: 'idu', idu: '64065000AI0002', codeInsee: '64065', prefixe: '000', section: 'AI', numero: '0002' });
  assert.equal((lireReferenceCadastrale('Fais-moi le dossier complet de la parcelle 64065 000 AI 0002 à Ascain') as { idu: string }).idu, '64065000AI0002');
  assert.equal((lireReferenceCadastrale('parcelle 69383000EM0156, Lyon 3e') as { idu: string }).idu, '69383000EM0156');
  assert.equal((lireReferenceCadastrale('2A004000AB0012') as { codeInsee: string }).codeInsee, '2A004');
});

test('lecture : formes usuelles « section AI n° 2 à Ascain », « parcelle AI 2, Ascain (64) », code postal', () => {
  assert.deepEqual(lireReferenceCadastrale('section AI n° 2 à Ascain'), { forme: 'section_numero', section: 'AI', numero: '0002', commune: 'ascain', codePostal: null, departement: null });
  assert.deepEqual(lireReferenceCadastrale('Parcelle AI 2, Ascain (64)'), { forme: 'section_numero', section: 'AI', numero: '0002', commune: 'ascain', codePostal: null, departement: '64' });
  assert.deepEqual(lireReferenceCadastrale('parcelle cadastrée section AP numéro 350 à Ascain 64310'), { forme: 'section_numero', section: 'AP', numero: '0350', commune: 'ascain', codePostal: '64310', departement: '64' });
  assert.equal((lireReferenceCadastrale('section A n°12 commune de Saint-Jean-de-Luz') as { section: string }).section, '0A');
});

test('lecture : une adresse postale n’est PAS une référence cadastrale', () => {
  for (const a of ['121 rue Maubec, 64100 Bayonne', '6 parc de la Bérengère, 92210 Saint-Cloud', '29 avenue Georges Mandel, 75016 Paris', '1 rue FICTIVE, 64310 Ascain', 'section AI à Ascain', null, '']) {
    assert.equal(lireReferenceCadastrale(a), null, String(a));
  }
});

test('Paris / Lyon / Marseille : code d’arrondissement → commune + code_arr', () => {
  assert.deepEqual(communeArrondissement('69383'), { commune: '69123', codeArr: '383' });
  assert.deepEqual(communeArrondissement('75116'), { commune: '75056', codeArr: '116' });
  assert.deepEqual(communeArrondissement('13208'), { commune: '13055', codeArr: '208' });
  assert.equal(communeArrondissement('64065'), null);
});

test('résolution IDU Ascain AP0350 (réponse réelle API Carto) : forme de get_parcelle_depuis_adresse, contenance 1 487 m², centre dans la parcelle', async () => {
  const journal: string[] = [];
  const s = await resoudreReferenceCadastrale(lireReferenceCadastrale('64065000AP0350')!, reseau((u) => (estCadastre(u) && u.searchParams.get('numero') === '0350' ? { corps: REEL.ap0350_idu } : null), journal));
  assert.equal(s.status, 'ok', s.message);
  const d = s.data as Record<string, Record<string, unknown>>;
  assert.equal(d.parcelle.idu, '64065000AP0350');
  assert.equal(d.parcelle.contenance_m2, 1487);
  assert.equal(d.adresse.commune, 'Ascain');
  assert.equal(d.a_utiliser_ensuite.code_insee, '64065');
  const lat = d.a_utiliser_ensuite.lat as number, lng = d.a_utiliser_ensuite.lng as number;
  assert.ok(lat > 43.3464 && lat < 43.3470 && lng > -1.6250 && lng < -1.6237, `${lat}, ${lng}`);
  assert.match(String(d.avertissement), /unité foncière/);
  assert.equal(journal.length, 1);
  assert.match(journal[0], /code_insee=64065&section=AP&numero=0350/);
});

test('résolution IDU Lyon 3e EM0156 : 0 résultat avec 69383 (réel) → second essai 69123 + code_arr 383 (réel), INSEE de l’IDU conservé', async () => {
  const journal: string[] = [];
  const s = await resoudreReferenceCadastrale(lireReferenceCadastrale('69383000EM0156')!, reseau((u) => {
    if (!estCadastre(u)) return null;
    if (u.searchParams.get('code_insee') === '69383') return { corps: REEL.em0156_code_insee_69383 };
    if (u.searchParams.get('code_insee') === '69123' && u.searchParams.get('code_arr') === '383' && u.searchParams.get('numero') === '0156') return { corps: REEL.em0156_code_arr_383 };
    return { corps: VIDE };
  }, journal));
  assert.equal(s.status, 'ok', s.message);
  const d = s.data as Record<string, Record<string, unknown>>;
  assert.equal(d.parcelle.idu, '69383000EM0156');
  assert.equal(d.parcelle.contenance_m2, 4696);
  assert.equal(d.a_utiliser_ensuite.code_insee, '69383', 'INSEE d’arrondissement, comme get_parcelle_depuis_adresse');
  assert.ok(journal.some((x) => /code_insee=69123/.test(x) && /code_arr=383/.test(x)));
});

test('résolution « section AI n° 2 à Ascain » : commune par le référentiel (64065), puis API Carto (AI0002, 2 283 m²)', async () => {
  const journal: string[] = [];
  const s = await resoudreReferenceCadastrale(lireReferenceCadastrale('section AI n° 2 à Ascain')!, reseau((u) => {
    if (estCommunes(u)) return { corps: [{ code: '64065', nom: 'Ascain', codeDepartement: '64', codesPostaux: ['64310'] }] };
    if (estCadastre(u) && u.searchParams.get('code_insee') === '64065' && u.searchParams.get('section') === 'AI' && u.searchParams.get('numero') === '0002') return { corps: REEL.ai0002_idu };
    return null;
  }, journal));
  assert.equal(s.status, 'ok', s.message);
  const d = s.data as Record<string, Record<string, unknown>>;
  assert.equal(d.parcelle.idu, '64065000AI0002');
  assert.equal(d.parcelle.contenance_m2, 2283);
  assert.match(String(s.source), /geo\.api\.gouv\.fr/);
  assert.equal(journal.length, 2);
});

test('jamais de choix arbitraire : communes homonymes (FICTIF), commune inconnue, parcelle absente, plusieurs parcelles, panne', async () => {
  const homonymes = await resoudreReferenceCadastrale(lireReferenceCadastrale('section AB n° 1 à Saint-Fictif')!, reseau((u) => (estCommunes(u)
    ? { corps: [{ code: '99001', nom: 'Saint-Fictif', codeDepartement: '99' }, { code: '98001', nom: 'Saint-Fictif', codeDepartement: '98' }] } : null)));
  assert.equal(homonymes.status, 'not_found');
  assert.match(String(homonymes.message), /plusieurs communes.*précisez le code postal/);

  const inconnue = await resoudreReferenceCadastrale(lireReferenceCadastrale('section AB n° 1 à Nullepart')!, reseau((u) => (estCommunes(u) ? { corps: [{ code: '99002', nom: 'Nullepart-sur-Mer' }] } : null)));
  assert.equal(inconnue.status, 'not_found');
  assert.match(String(inconnue.message), /introuvable/);

  const absente = await resoudreReferenceCadastrale(lireReferenceCadastrale('64065000ZZ9999')!, reseau(() => ({ corps: VIDE })));
  assert.equal(absente.status, 'not_found');
  assert.match(String(absente.message), /aucune parcelle 64065000ZZ9999/);

  const deux = { type: 'FeatureCollection', features: [{ properties: { idu: '99001000AB0001' } }, { properties: { idu: '99001001AB0001' } }] };
  const ambigue = await resoudreReferenceCadastrale(lireReferenceCadastrale('section AB n° 1 à Saint-Fictif (99)')!, reseau((u) => (estCommunes(u) ? { corps: [{ code: '99001', nom: 'Saint-Fictif', codeDepartement: '99' }] } : { corps: deux })));
  assert.equal(ambigue.status, 'not_found');
  assert.match(String(ambigue.message), /ambiguë : 2 parcelles/);

  const panne = await resoudreReferenceCadastrale(lireReferenceCadastrale('64065000AP0350')!, reseau(() => ({ status: 503, corps: {} })));
  assert.equal(panne.status, 'error');
  assert.match(String(panne.message), /indisponible.*HTTP 503/);
});

test('centre de parcelle : formule du polygone ; sans géométrie : null (aucun point inventé)', () => {
  const c = centreParcelle({ type: 'Polygon', coordinates: [[[0, 0], [2, 0], [2, 2], [0, 2], [0, 0]]] });
  assert.deepEqual(c, { lon: 1, lat: 1 });
  assert.equal(centreParcelle(null), null);
  assert.equal(centreParcelle({ type: 'Point', coordinates: [1, 1] }), null);
});

test('arrondissements PLM : code de la commune entière (API Carto) → arrondissement lu dans l’IDU ; jamais deviné', () => {
  assert.equal(inseeDeLaParcelle('69123', '69383000EM0156'), '69383');
  assert.equal(inseeDeLaParcelle('75056', '75116000DT0032'), '75116');
  assert.equal(inseeDeLaParcelle('13055', '13208000AB0001'), '13208');
  assert.equal(inseeDeLaParcelle('69123', '64065000AP0350'), '69123', 'IDU hors de la ville : inchangé');
  assert.equal(inseeDeLaParcelle('64065', '64065000AP0350'), '64065');
  assert.equal(inseeDeLaParcelle(null, '69383000EM0156'), null);
  assert.deepEqual(['75056', '69123', '13055'].map((c) => ARRONDISSEMENTS_PLM[c].dernier - ARRONDISSEMENTS_PLM[c].premier + 1), [20, 9, 16]);
});
