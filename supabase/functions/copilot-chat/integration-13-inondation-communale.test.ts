// supabase/functions/copilot-chat/integration-13-inondation-communale.test.ts — INTEGRATION-13 (07/12/2026)
// Décision d'Albé (signalée par CHAT-FIABILITE-1 § 1) : commune SANS PPRI mais AVEC arrêtés CatNat inondation.
// risk-study pose `zone_inondable = ppri || arrêtés > 0` : sans PPRI, le « vrai » ne vient que de l'historique COMMUNAL.
// La ligne « Inondation » du bloc d'étude et le résultat d'outil résumé ne disent plus « zone inondable ⚠️ ».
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
function etude(inondation: any): any {
  return {
    success: true,
    meta: { commune_nom: 'Montreuil', commune_insee: '93048', departement: '93', location_source: 'coordinates' },
    scores: { global: 80, criteres_mesures: 9, criteres_total: 9, coverage: 'ok', categories_non_mesurees: [] },
    categories: [], insights: [],
    data: { inondation, gaspar: { catnat_count: 4, ppr_count: 0, coverage: 'ok' } },
  };
}
const inond = (r: any) => (String(index.buildRiskStudyBlock(r)).split('\n').find((l) => l.startsWith('- Inondation :')) ?? '');
const horsCitations = (t: string) => t.replace(/«[^«»]*»/g, '«»');

Deno.test('sans PPRI, 4 arrêtés CatNat inondation → « historique communal … exposition de la parcelle non déterminée »', () => {
  const l = inond(etude({ zone_inondable: true, ppri: false, ppri_au_point: false, nb_arretes_inondation: 4, risk_level: 'moyen', coverage: 'ok' }));
  na.equal(l, '- Inondation : historique communal : 4 arrêté(s) CatNat inondation ; aucun PPRI recensé ; exposition de la parcelle non déterminée — à vérifier — ne pas écrire « la parcelle est en zone inondable »');
  na.ok(!/zone inondable|⚠️/.test(horsCitations(l)), l);
});

Deno.test('sans PPRI, nombre d’arrêtés non transmis (risk-study antérieur) → « nombre non transmis »', () => {
  const l = inond(etude({ zone_inondable: true, ppri: false, risk_level: 'faible', coverage: 'ok' }));
  na.equal(l, '- Inondation : historique communal : arrêté(s) CatNat inondation sur la commune (nombre non transmis) ; aucun PPRI recensé ; exposition de la parcelle non déterminée — à vérifier — ne pas écrire « la parcelle est en zone inondable »');
});

Deno.test('PPRI non renseigné (null) avec booléen vrai → jamais « aucun PPRI recensé »', () => {
  const l = inond(etude({ zone_inondable: true, ppri: null, nb_arretes_inondation: 2, risk_level: 'faible', coverage: 'ok' }));
  na.match(l, /PPRI non renseigné par la source/);
  na.ok(!/aucun PPRI/.test(l), l);
});

Deno.test('résultat d’outil : consigne « donnée COMMUNALE » jointe au booléen sans PPRI ; absente avec PPRI ou booléen faux', () => {
  const c = index.summarizeRisks(etude({ zone_inondable: true, ppri: false, nb_arretes_inondation: 4, risk_level: 'moyen', coverage: 'ok' })).faits.inondation;
  na.equal(c.consigne_inondation, 'Inondation : donnée COMMUNALE (historique communal : 4 arrêté(s) CatNat inondation ; aucun PPRI recensé ; exposition de la parcelle non déterminée — à vérifier). N’écris jamais « la parcelle est en zone inondable ».');
  na.equal(index.summarizeRisks(etude({ zone_inondable: true, ppri: true, ppri_au_point: false, nb_arretes_inondation: 4, risk_level: 'faible', coverage: 'ok' })).faits.inondation.consigne_inondation, undefined);
  na.equal(index.summarizeRisks(etude({ zone_inondable: false, ppri: false, risk_level: 'nul', coverage: 'ok' })).faits.inondation.consigne_inondation, undefined);
});

Deno.test('cas voisins inchangés : PPRI (défaut n° 1), donnée indisponible, aucun PPRI ni arrêté', () => {
  na.match(inond(etude({ zone_inondable: true, ppri: true, ppri_au_point: false, nb_arretes_inondation: 4, risk_level: 'faible', coverage: 'ok' })), /^- Inondation : PPRI sur la commune ; le point testé n’est pas dans son périmètre numérisé/);
  na.equal(inond(etude({ zone_inondable: null, ppri: null, risk_level: 'inconnu', coverage: 'no_data' })), "- Inondation : non disponible (GASPAR n'a pas répondu) — ne pas conclure « hors zone »");
  na.equal(inond(etude({ zone_inondable: false, ppri: false, risk_level: 'nul', coverage: 'ok' })), '- Inondation : hors zone (donnée GASPAR confirmée)');
});
