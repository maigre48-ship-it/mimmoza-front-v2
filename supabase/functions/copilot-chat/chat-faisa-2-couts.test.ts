// supabase/functions/copilot-chat/chat-faisa-2-couts.test.ts
// CHAT-FAISA-2 (15/12/2026) — zonage ABC du barème des coûts de construction (get_couts_construction) : en production, la
// réponse disait « zone B2 » (passée par le modèle au barème) et le devis « zone B1 » pour Ascain. Interrupteur
// COPILOT_CHAT_FAISA_2 : éteint, la zone du modèle est transmise comme avant ; allumé, elle ne l'est jamais — la fonction
// couts-construction-v1 la résout depuis la commune (table zonage_abc) et la sortie dit laquelle a été appliquée.
// Réseau : AUCUN (fetch remplacé : référentiel des communes et fonction interne doublés).
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- index.ts est importé dynamiquement, sans types (test) */
// deno-lint-ignore-file no-explicit-any
import * as na from 'node:assert/strict';

Deno.env.set('COPILOT_FN_COUTS', 'double-couts');
if (!Deno.env.get('SUPABASE_URL')) Deno.env.set('SUPABASE_URL', 'https://double.supabase.invalid');
if (!Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')) Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', 'double');
const D = Deno as any;
const servir = D.serve;
D.serve = () => ({ finished: Promise.resolve(), shutdown: async () => {}, ref() {}, unref() {} });
let index: any;
try { index = await import('./index.ts'); } finally { D.serve = servir; }

const corps: any[] = [];
const fetchOrigine = globalThis.fetch;
globalThis.fetch = (async (u: unknown, init?: RequestInit) => {
  const url = String(u instanceof Request ? u.url : u);
  if (url.includes('geo.api.gouv.fr')) return new Response(JSON.stringify([{ code: '64065', nom: 'Ascain', centre: { type: 'Point', coordinates: [-1.62, 43.34] }, codesPostaux: ['64310'] }]), { status: 200 });
  if (url.includes('/functions/v1/double-couts')) {
    const b = JSON.parse(String(init?.body ?? '{}'));
    corps.push(b);
    const zone = b.zone_abc ?? 'B1'; // la fonction réelle lit la table zonage_abc quand aucune zone n'est fournie
    return new Response(JSON.stringify({ status: 'ok', summary: `Coût ${zone}`, stats: { zone_abc: zone, zone_source: b.zone_abc ? 'fournie' : 'zonage_abc' } }), { status: 200 });
  }
  return new Response('{}', { status: 404 });
}) as typeof fetch;

const ENTREE = { typologie: 'collectif_r2', surface_sdp: 1880, zone_abc: 'B2', code_insee: '64065' };

Deno.test('CF2-Z1 — éteint : zone du modèle transmise au barème, sortie d’avant (aucune clé ajoutée)', async () => {
  Deno.env.delete('COPILOT_CHAT_FAISA_2');
  corps.length = 0;
  const r = await index.toolCoutsConstruction({ ...ENTREE }, {});
  na.equal(corps[0].zone_abc, 'B2');
  na.equal(r.status, 'ok');
  na.equal('zone_abc_texte' in r.data, false);
  na.equal(r.data.stats.zone_abc, 'B2');
});

Deno.test('CF2-Z2 — allumé : zone du modèle jamais transmise ; zone du référentiel appliquée et dite, écart signalé', async () => {
  Deno.env.set('COPILOT_CHAT_FAISA_2', 'actif');
  try {
    corps.length = 0;
    const r = await index.toolCoutsConstruction({ ...ENTREE }, {});
    na.equal('zone_abc' in corps[0], false);
    na.equal(corps[0].code_insee, '64065');
    na.equal(r.data.zone_abc, 'B1');
    na.equal(r.data.zone_abc_texte, 'Zone ABC appliquée par le barème : B1 (zonage ABC officiel de la commune). La zone « B2 » proposée par l’assistant n’a pas été utilisée.');
  } finally {
    Deno.env.delete('COPILOT_CHAT_FAISA_2');
  }
});

Deno.test('CF2-Z3 — fin : fetch rendu', () => { globalThis.fetch = fetchOrigine; na.ok(true); });
