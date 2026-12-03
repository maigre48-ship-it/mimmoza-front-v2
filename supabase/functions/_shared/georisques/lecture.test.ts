// supabase/functions/_shared/georisques/lecture.test.ts — RISQUES-3 : lecture défensive des réponses Géorisques v1.
// Aucune requête réseau : réponses construites avec `new Response(...)`, dont les DEUX formes vues le 03/12 sur /rga :
//   Ascain (lon -1.6214, lat 43.3486) → {"codeExposition":"2","exposition":"Exposition moyenne"} ; Paris 16e → corps vide.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
import * as na from 'node:assert/strict';
import { lireGeorisques, lireReponseGeorisques, phraseNonDisponible, statutEffectif } from './lecture.ts';

const HTML = '<!DOCTYPE html><html><body><h1>Service indisponible</h1></body></html>';

Deno.test('RISQUES-3 — cause exacte : res.json() sur un corps vide lève « Unexpected end of JSON input »', async () => {
  await na.rejects(() => new Response('', { status: 200 }).json(), (e: Error) => e instanceof SyntaxError && /Unexpected end of JSON input/.test(e.message));
});

Deno.test('RISQUES-3 — corps vide (200), 204, 404, HTML, JSON valide : jamais d’exception, motif nommé', async () => {
  const vide = await lireReponseGeorisques(new Response('', { status: 200 }));
  na.deepEqual([vide.ok, !vide.ok && vide.motif, vide.status], [false, 'vide', 200]);
  const blancs = await lireReponseGeorisques(new Response('  \n', { status: 200 }));
  na.equal(!blancs.ok && blancs.motif, 'vide');
  const r204 = await lireReponseGeorisques(new Response(null, { status: 204 }));
  na.deepEqual([r204.ok, !r204.ok && r204.motif, r204.status], [false, 'vide', 204]);
  const r404 = await lireReponseGeorisques(new Response('{"message":"Not Found"}', { status: 404 }));
  na.deepEqual([r404.ok, !r404.ok && r404.motif, r404.status], [false, 'http', 404]);
  const html200 = await lireReponseGeorisques(new Response(HTML, { status: 200, headers: { 'content-type': 'text/html' } }));
  na.equal(!html200.ok && html200.motif, 'non_json');
  const html502 = await lireReponseGeorisques(new Response(HTML, { status: 502 }));
  na.deepEqual([!html502.ok && html502.motif, html502.status], ['http', 502]);
  const ok = await lireReponseGeorisques(new Response('{"codeExposition":"2","exposition":"Exposition moyenne"}', { status: 200 }));
  na.equal(ok.ok, true);
  na.deepEqual(ok.ok && ok.json, { codeExposition: '2', exposition: 'Exposition moyenne' });
});

Deno.test('RISQUES-3 — réseau en échec ou délai dépassé → motif « reseau », sans exception', async () => {
  const l = await lireGeorisques('https://georisques.gouv.fr/api/v1/rga?latlon=2.2836,48.8635', { fetchImpl: (() => Promise.reject(new TypeError('fetch failed'))) as typeof fetch });
  na.deepEqual([l.ok, !l.ok && l.motif, l.status], [false, 'reseau', null]);
  const l2 = await lireGeorisques('https://x', { fetchImpl: (async () => new Response('', { status: 200 })) as typeof fetch });
  na.equal(!l2.ok && l2.motif, 'vide');
});

Deno.test('RISQUES-3 — phrase « non disponible » : jamais « aucun », « nul » ni « conforme » ; statut effectif 2xx vide = 0', async () => {
  for (const r of [new Response('', { status: 200 }), new Response(null, { status: 204 }), new Response('x', { status: 404 }), new Response(HTML, { status: 200 })]) {
    const l = await lireReponseGeorisques(r);
    const p = phraseNonDisponible(l, 'Aléa retrait-gonflement des argiles');
    na.match(p, /non disponible/);
    na.match(p, /pas une absence de risque/);
    na.doesNotMatch(p, /\baucun\b|\bnul\b|conforme/i);
  }
  na.equal(statutEffectif(await lireReponseGeorisques(new Response('', { status: 200 }))), 0);
  na.equal(statutEffectif(await lireReponseGeorisques(new Response(null, { status: 204 }))), 0);
  na.equal(statutEffectif(await lireReponseGeorisques(new Response(HTML, { status: 200 }))), 0);
  na.equal(statutEffectif(await lireReponseGeorisques(new Response('x', { status: 404 }))), 404);
  na.equal(statutEffectif(await lireReponseGeorisques(new Response('{"data":[]}', { status: 200 }))), 200);
});
