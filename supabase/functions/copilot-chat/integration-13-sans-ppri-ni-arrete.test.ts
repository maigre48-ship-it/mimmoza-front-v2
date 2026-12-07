// supabase/functions/copilot-chat/integration-13-sans-ppri-ni-arrete.test.ts — INTEGRATION-13 (07/12/2026)
// Accord d'Albé du 07/12 : commune SANS PPRI ni arrêté CatNat inondation (GASPAR complet). C'est une absence COMMUNALE
// dans GASPAR, pas un test de la parcelle : la ligne « Inondation » ne dit plus « hors zone (donnée GASPAR confirmée) ».
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- index.ts est importé dynamiquement, sans types (test) */
import * as na from 'node:assert/strict';

// deno-lint-ignore no-explicit-any
const D = Deno as any;
const servir = D.serve;
D.serve = () => ({ finished: Promise.resolve(), shutdown: async () => {}, ref() {}, unref() {} });
// deno-lint-ignore no-explicit-any
let index: any;
try { index = await import('./index.ts'); } finally { D.serve = servir; }

// deno-lint-ignore no-explicit-any
function etude(inondation: any, gaspar: any = { catnat_count: 0, ppr_count: 0, coverage: 'ok' }): any {
  return {
    success: true,
    meta: { commune_nom: 'Montreuil', commune_insee: '93048', departement: '93', location_source: 'coordinates' },
    scores: { global: 90, criteres_mesures: 9, criteres_total: 9, coverage: 'ok', categories_non_mesurees: [] },
    categories: [], insights: [], data: { inondation, gaspar },
  };
}
const inond = (r: any) => (String(index.buildRiskStudyBlock(r)).split('\n').find((l) => l.startsWith('- Inondation :')) ?? '');
const horsCitations = (t: string) => t.replace(/«[^«»]*»/g, '«»');

Deno.test('sans PPRI ni arrêté (GASPAR complet) → « aucun PPRI ni arrêté … recensé sur la commune », jamais « hors zone »', () => {
  const l = inond(etude({ zone_inondable: false, ppri: false, ppri_au_point: null, nb_arretes_inondation: 0, risk_level: 'nul', coverage: 'ok' }));
  na.equal(l, '- Inondation : aucun PPRI ni arrêté CatNat inondation recensé sur la commune (donnée communale) ; exposition de la parcelle non déterminée — ne pas écrire « hors zone »');
  na.ok(!/hors zone|GASPAR confirmée/i.test(horsCitations(l)), l);
});

Deno.test('PPRI non renseigné (null), booléen faux → jamais « aucun PPRI » affirmé', () => {
  const l = inond(etude({ zone_inondable: false, ppri: null, risk_level: 'nul', coverage: 'ok' }));
  na.equal(l, '- Inondation : aucun arrêté CatNat inondation recensé sur la commune ; PPRI non renseigné par la source (donnée communale) ; exposition de la parcelle non déterminée — ne pas écrire « hors zone »');
});

Deno.test('résultat d’outil : consigne « donnée COMMUNALE … N’écris jamais « hors zone » » jointe au booléen faux', () => {
  const c = index.summarizeRisks(etude({ zone_inondable: false, ppri: false, risk_level: 'nul', coverage: 'ok' })).faits.inondation;
  na.equal(c.consigne_inondation, 'Inondation : donnée COMMUNALE (aucun PPRI ni arrêté CatNat inondation recensé sur la commune (donnée communale) ; exposition de la parcelle non déterminée). N’écris jamais « hors zone ».');
});

Deno.test('cas voisins inchangés : GASPAR partiel « NON CONFIRMÉ », GASPAR muet « non disponible »', () => {
  na.equal(inond(etude({ zone_inondable: false, ppri: false, risk_level: 'nul', coverage: 'partial' }, { catnat_count: 0, ppr_count: 0, coverage: 'partial' })),
    '- Inondation : NON CONFIRMÉ (GASPAR partiel : CatNat ou PPR n\'a pas répondu) — ne pas conclure « hors zone »');
  na.equal(inond(etude({ zone_inondable: null, ppri: null, risk_level: 'inconnu', coverage: 'no_data' })), "- Inondation : non disponible (GASPAR n'a pas répondu) — ne pas conclure « hors zone »");
});
