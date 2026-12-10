// evals/copilot/fiabilite/georisques-variabilite-1.chaine.test.ts — GEORISQUES-VARIABILITE-1 (10/12/2026)
// Chaîne RÉELLE rejouée hors ligne : faux Géorisques (réponses réelles du 04/12) → gestionnaire de risk-study-v1 →
// summarizeRisks de copilot-chat (ce que le modèle lit). Scénario du 10/12 10:43Z (journaux Supabase) :
// « [Commune] geo.api INSEE 75116 injoignable, tentative reverse » puis le reverse geo.api RÉPOND la commune 75056.
// Le banc (routesParisMandel) ne couvrait que geo.api ENTIÈREMENT muet (repli hors-ligne 75116, correct).
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs
//   --import ./evals/copilot/fiabilite/__outils__/capture-serve.mjs --test <ce fichier>
import * as na from 'node:assert/strict';
import { riskStudy, vuParLeModeleRisques } from './chaines.ts';
import { PARIS_MANDEL, routesParisMandel } from './fixtures/georisques-scenarios.ts';
import type { Route } from './fixtures/faux-reseau.ts';

const REVERSE_PARIS = [{ code: '75056', nom: 'Paris', departement: { code: '75' }, region: { nom: 'Île-de-France' }, population: 2133111 }];
/** 10/12 : geo.api par code INSEE muet (délai dépassé en production), reverse par coordonnées → commune 75056. */
function routesDix12(o: { pointMuet?: boolean } = {}): Route[] {
  const base = routesParisMandel().filter((x) => !/geo\\\.api/.test(x.motif.source))
    .filter((x) => !(o.pointMuet && /latitude=/.test(x.motif.source)));
  return [
    { motif: /geo\.api\.gouv\.fr\/communes\/75116/, corps: 'Gateway Timeout', status: 504, origine: 'synthetique', note: 'geo.api INSEE injoignable (10/12)' },
    { motif: /geo\.api\.gouv\.fr\/communes\?lat=/, corps: REVERSE_PARIS, origine: 'synthetique', note: 'reverse geo.api : commune de Paris' },
    ...(o.pointMuet ? [{ motif: /gaspar\/pprn\?latitude=/, corps: 'erreur', status: 500, origine: 'synthetique' as const }] : []),
    ...base,
  ];
}
const payload = { lat: PARIS_MANDEL.lat, lon: PARIS_MANDEL.lon, commune_insee: '75116', parcel_id: PARIS_MANDEL.idu };

Deno.test('GEORISQUES-VARIABILITE-1 — geo.api INSEE muet + reverse 75056 : séisme et radon de l’arrondissement 75116 restent mesurés', async () => {
  const { json, appels } = await riskStudy(routesDix12(), payload);
  na.equal(json.success, true);
  na.ok(appels.some((a) => /communes\?lat=/.test(a.url)), 'le reverse a bien été appelé (scénario du 10/12)');
  // AVANT : commune_insee 75056, radon inconnu, séisme « Non mesuré », 5 critères sur 9.
  na.equal(json.meta.commune_insee, '75116');
  na.equal(json.data.radon.classe_potentiel, 1);
  na.equal(json.data.seisme.zone, 1);
  na.ok(appels.some((a) => /radon\?code_insee=75116/.test(a.url)));
  na.ok(json.scores.criteres_mesures >= 7, `criteres_mesures=${json.scores.criteres_mesures}`);
  na.equal(json.data.gaspar.code_insee_interroge_catnat, '75056'); // GASPAR reste lu à la commune (RISQUES-4)
});

Deno.test('GEORISQUES-VARIABILITE-1 — PPR « Anciennes carrières » retourné au point : dit par risk-study, lu par le modèle sans get_ppr_detail', async () => {
  const { json } = await riskStudy(routesDix12(), payload);
  na.deepEqual(json.data.ppr_au_point.map((p: { libelle: string }) => p.libelle), ['R111.3 - Anciennes carrières']);
  const vu = await vuParLeModeleRisques(json);
  const insights = (vu.resume.insights ?? []).map((i: { message: string }) => i.message).join('\n');
  na.match(insights, /périmètre numérisé du PPR « R111\.3 - Anciennes carrières »/);
  na.match(insights, /Dissolution de gypse/);
  na.doesNotMatch(insights, /formellement|entièrement|hors zone/i);
  // Le décompte nomme les plans.
  na.match(insights, /3 Plan\(s\) de Prévention des Risques applicable\(s\) sur la commune : .*Anciennes carrières/);
});

Deno.test('GEORISQUES-VARIABILITE-1 — recherche au point en panne : « non disponible », les 3 PPR de la commune restent nommés', async () => {
  const { json } = await riskStudy(routesDix12({ pointMuet: true }), payload);
  na.equal(json.data.ppr_au_point, null);
  const vu = await vuParLeModeleRisques(json);
  const insights = (vu.resume.insights ?? []).map((i: { message: string }) => i.message).join('\n');
  na.match(insights, /Recherche des PPR au point testé non disponible/);
  for (const n of ['Dissolution de gypse', 'Anciennes carrières', 'PPRi de Paris']) na.match(insights, new RegExp(n));
});
