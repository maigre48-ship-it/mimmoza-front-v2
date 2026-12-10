// smartscore-enriched-v3/commune-resolution-3.test.ts — COMMUNE-RESOLUTION-3 (10/12/2026)
// resolveArrondissementCode (./arrondissement.ts), geo.api et BAN simulés. Rouge sur mpp-integration-19 : sans
// type=arrondissement-municipal, geo.api rend 75056 et la boucle codesPostaux prenait 75001 → 75101 partout.
import { assert, assertEquals } from 'jsr:@std/assert';
import { resolveArrondissementCode } from './arrondissement.ts';

type Rep = { reverse: unknown; arrondissement: unknown | null; ban?: string | null; geo?: 'ok' | 'hors_delai' };
async function avec<T>(rep: Rep, fn: (appels: string[]) => Promise<T>): Promise<T> {
  const appels: string[] = [];
  const origine = globalThis.fetch;
  const json = (c: unknown) => new Response(JSON.stringify(c), { status: 200, headers: { 'Content-Type': 'application/json' } });
  globalThis.fetch = (async (e: unknown) => {
    const url = String((e as { url?: string })?.url ?? e);
    appels.push(url);
    if (url.startsWith('https://geo.api.gouv.fr/')) {
      if (rep.geo === 'hors_delai') throw new DOMException('timeout', 'TimeoutError');
      // geo.api réel : sans `type`, /communes?lat&lon rend la COMMUNE (avec tous ses codes postaux, 75001 en tête).
      return json(/type=arrondissement-municipal/.test(url) ? (rep.arrondissement ? [rep.arrondissement] : []) : [rep.reverse]);
    }
    if (url.startsWith('https://api-adresse.data.gouv.fr/reverse/')) {
      return rep.ban ? json({ features: [{ properties: { postcode: rep.ban } }] }) : json({ features: [] });
    }
    throw new TypeError('réseau simulé coupé');
  }) as typeof fetch;
  try { return await fn(appels); } finally { globalThis.fetch = origine; }
}
const PARIS = { code: '75056', nom: 'Paris', codesPostaux: ['75001', '75002', '75016', '75116'] };
const LYON = { code: '69123', nom: 'Lyon', codesPostaux: ['69001', '69006'] };
const MARSEILLE = { code: '13055', nom: 'Marseille', codesPostaux: ['13001', '13016'] };

Deno.test('smartscore : point du 16e (commune 75056) → 75116, pas 75101', () => avec({ reverse: PARIS, arrondissement: { code: '75116', nom: 'Paris 16e Arrondissement' } }, async (appels) => {
  const r = await resolveArrondissementCode('75056', 48.8637, 2.2769);
  assertEquals(r.dvfCode, '75116');
  assertEquals(r.arrondissement, '75116');
  assertEquals(r.source, 'geoapi_direct');
  assert(appels.some((u) => /type=arrondissement-municipal/.test(u)));
}));

Deno.test('smartscore : Lyon 6e (69123) → 69386 ; Marseille 16e (13055) → 13216', async () => {
  await avec({ reverse: LYON, arrondissement: { code: '69386' } }, async () => assertEquals((await resolveArrondissementCode('69123', 45.769, 4.85)).dvfCode, '69386'));
  await avec({ reverse: MARSEILLE, arrondissement: { code: '13216' } }, async () => assertEquals((await resolveArrondissementCode('13055', 43.36, 5.315)).dvfCode, '13216'));
});

Deno.test('smartscore : geo.api muet → repli BAN (code postal) à Paris, Lyon et Marseille ; 75116 reconnu', async () => {
  for (const [commune, cp, attendu] of [['75056', '75116', '75116'], ['75056', '75016', '75116'], ['69123', '69006', '69386'], ['13055', '13016', '13216']]) {
    await avec({ reverse: null, arrondissement: null, geo: 'hors_delai', ban: cp }, async () => {
      const r = await resolveArrondissementCode(commune, 45, 5);
      assertEquals([r.dvfCode, r.source], [attendu, 'ban_reverse'], `${commune} / ${cp}`);
    });
  }
});

Deno.test('smartscore : rien de sûr → la commune (jamais un 1er arrondissement inventé) ; CP d\'une autre ville ignoré', async () => {
  await avec({ reverse: PARIS, arrondissement: null, ban: null }, async () => {
    const r = await resolveArrondissementCode('75056', 48.8637, 2.2769);
    assertEquals([r.dvfCode, r.arrondissement, r.source], ['75056', null, 'fallback']);
  });
  await avec({ reverse: LYON, arrondissement: null, ban: '75016' }, async () => {
    assertEquals((await resolveArrondissementCode('69123', 45.769, 4.85)).dvfCode, '69123');
  });
});

Deno.test('smartscore : arrondissement transmis conservé ; commune ordinaire inchangée (aucun appel réseau)', () => avec({ reverse: PARIS, arrondissement: { code: '75101' } }, async (appels) => {
  assertEquals(await resolveArrondissementCode('75116', 48.8637, 2.2769), { dvfCode: '75116', arrondissement: null, source: 'direct' });
  assertEquals(await resolveArrondissementCode('64065', 43.34, -1.62), { dvfCode: '64065', arrondissement: null, source: 'direct' });
  assertEquals(appels.length, 0);
}));
