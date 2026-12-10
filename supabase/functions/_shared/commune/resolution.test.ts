// _shared/commune/resolution.test.ts — COMMUNE-RESOLUTION-3 (10/12/2026). Fonctions pures.
import { assertEquals } from 'jsr:@std/assert';
import {
  codeCommuneDvf, communeParente, departementDeInsee, nomArrondissement, normaliserInsee, premierInseeValide, retenirCommune,
  reverseGeoApi,
} from './resolution.ts';

const PARIS = { code: '75056', nom: 'Paris', departement: { code: '75' }, region: { nom: 'Île-de-France' }, population: 2133111 };

Deno.test('codeCommuneDvf : format réel de dvf.code_commune (vérifié en base le 10/12)', () => {
  const cas: Array<[string, string]> = [['75116', '116'], ['69386', '386'], ['13216', '216'], ['64065', '65'], ['92064', '64'],
    ['2A004', '4'], ['97411', '11'], ['69266', '266'], ['13001', '1'], ['01001', '1']];
  for (const [insee, dvf] of cas) assertEquals(codeCommuneDvf(insee), dvf, insee);
  assertEquals(codeCommuneDvf('Paris'), null);
});

Deno.test('departementDeInsee : 2 caractères, 3 outre-mer, Corse 2A/2B', () => {
  assertEquals(['75116', '2A004', '2b033', '97411', '97611', '64065'].map(departementDeInsee), ['75', '2A', '2B', '974', '976', '64']);
});

Deno.test('communeParente / nomArrondissement', () => {
  assertEquals(['75116', '69386', '13216', '64065', '75056'].map(communeParente), ['75056', '69123', '13055', '64065', '75056']);
  assertEquals(['75101', '75116', '69386', '13216', '64065'].map(nomArrondissement),
    ['Paris 1er Arrondissement', 'Paris 16e Arrondissement', 'Lyon 6e Arrondissement', 'Marseille 16e Arrondissement', null]);
});

Deno.test('normaliserInsee / premierInseeValide : formes invalides ignorées', () => {
  assertEquals(normaliserInsee(' 2a004 '), '2A004');
  assertEquals(premierInseeValide(undefined, 'Paris', '7511', '75116000DT0032'.slice(0, 5)), '75116');
  assertEquals(premierInseeValide(null, ''), null);
});

Deno.test('retenirCommune : code transmis prioritaire, reverse en complément', () => {
  // Arrondissement transmis, reverse = commune parente : code conservé, nom d'arrondissement, région reprise, pas de population.
  assertEquals(retenirCommune('75116', PARIS), { code_insee: '75116', nom: 'Paris 16e Arrondissement', departement: '75', region: 'Île-de-France', population: null, source: 'geo_api_commune_parente' });
  // Reverse = même code : tout est repris.
  assertEquals(retenirCommune('75056', PARIS)?.population, 2133111);
  // Reverse dans une autre commune : seul le code transmis.
  assertEquals(retenirCommune('92064', PARIS), { code_insee: '92064', nom: null, departement: '92', region: null, population: null, source: 'transmis' });
  // geo.api muet : repli hors ligne.
  assertEquals(retenirCommune('97411', null), { code_insee: '97411', nom: null, departement: '974', region: null, population: null, source: 'hors_ligne' });
  // Pas de code transmis : reverse tel quel (comportement historique) ; ni l'un ni l'autre : null.
  assertEquals(retenirCommune(undefined, PARIS)?.code_insee, '75056');
  assertEquals(retenirCommune('Paris', null), null);
});

Deno.test('reverseGeoApi : réponse, liste vide, panne', async () => {
  const rep = (corps: unknown, ok = true) => async () => new Response(JSON.stringify(corps), { status: ok ? 200 : 500 });
  assertEquals((await reverseGeoApi(48.86, 2.27, rep([PARIS])))?.code, '75056');
  assertEquals(await reverseGeoApi(48.86, 2.27, rep([])), null);
  assertEquals(await reverseGeoApi(48.86, 2.27, rep({}, false)), null);
  assertEquals(await reverseGeoApi(48.86, 2.27, async () => null), null);
  assertEquals(await reverseGeoApi(48.86, 2.27, async () => { throw new Error('x'); }), null);
});
