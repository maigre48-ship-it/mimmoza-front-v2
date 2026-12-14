// supabase/functions/zonage-abc-v1/marche-periode-1.test.ts — MARCHE-PERIODE-1 (14/12/2026)
// Constat du 14/12 : « Zonage ABC introuvable pour Paris 16e arrondissement (code INSEE 75116) ». La table
// public.zonage_abc est COMMUNALE : 75056 Paris (Abis), 69123 Lyon (A), 13055 Marseille (A), AUCUN arrondissement
// (relu en base le 14/12). Arrondissement PLM → la recherche porte d'abord sur la commune, et la réponse le DIT
// (« zonage de la commune de Paris »). Hors PLM : réponse d'avant.
// Handler COMPLET sous Node : Supabase simulé (table réduite aux lignes réelles utiles), geo.api simulée.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs
//   --import ./scripts/crochets-tests.mjs --test supabase/functions/zonage-abc-v1/marche-periode-1.test.ts
import * as na from 'node:assert/strict';
// @ts-ignore module .mjs du banc
import { appeler, chargerHandler, fauxSupabase } from '../_shared/commune/__banc__/banc.mjs';

// deno-lint-ignore no-explicit-any
type Q = any;
// deno-lint-ignore no-explicit-any
const D = Deno as any;

// Lignes RÉELLES de public.zonage_abc (lecture du 14/12/2026).
const TABLE = [
  { code_insee: '75056', commune_nom: 'Paris', zone: 'Abis', millesime: '2026-06-23' },
  { code_insee: '69123', commune_nom: 'Lyon', zone: 'A', millesime: '2026-06-23' },
  { code_insee: '13055', commune_nom: 'Marseille', zone: 'A', millesime: '2026-06-23' },
  { code_insee: '64065', commune_nom: 'Ascain', zone: 'B1', millesime: '2026-06-23' },
];
const sb = fauxSupabase((q: Q) => {
  if (q.table !== 'zonage_abc') return { data: [] };
  const eq = q.filtres.find((f: Q) => f[0] === 'eq' && f[1] === 'code_insee')?.[2];
  const dans = q.filtres.find((f: Q) => f[0] === 'in' && f[1] === 'code_insee')?.[2];
  return { data: TABLE.filter((l) => (eq !== undefined ? l.code_insee === String(eq) : dans ? dans.includes(l.code_insee) : false)) };
});
(globalThis as Q).__bancSupabase = () => sb.client; // le client est mémorisé par la fonction : un seul faux pour tout le fichier

// geo.api : ne connaît que les communes (pas les arrondissements), comme en production.
const COMMUNES: Record<string, string> = { '75056': 'Paris', '69123': 'Lyon', '13055': 'Marseille', '64065': 'Ascain' };
const geo = {
  fetch: async (entree: unknown) => {
    const url = String((entree as Q)?.url ?? entree);
    const code = /[?&]code=([^&]+)/.exec(url)?.[1];
    const corps = code && COMMUNES[code] ? [{ code, nom: COMMUNES[code], codesPostaux: [] }] : [];
    return new Response(JSON.stringify(corps), { status: 200, headers: { 'Content-Type': 'application/json' } });
  },
};

// zonage-abc-v1 démarre par Deno.serve (pas std/serve) : on capture le handler le temps de l'import.
const serveAvant = D.serve;
D.serve = (h: unknown) => { (globalThis as Q).__bancHandler = h; return { finished: Promise.resolve(), shutdown: async () => {}, ref() {}, unref() {} }; };
let handler: Q;
try { handler = await chargerHandler(new URL('./index.ts', import.meta.url).href); } finally { D.serve = serveAvant; }

async function zonage(corps: Record<string, unknown>) {
  const avant = sb.requetes.length;
  const r = await appeler(handler, corps, geo);
  return { ...r.corps, lus: sb.requetes.slice(avant).map((q: Q) => q.filtres.find((f: Q) => f[0] === 'eq' || f[0] === 'in')?.[2]) };
}

const CAS = [
  { code: '75116', commune: 'Paris 16e arrondissement', global: '75056', nom: 'Paris', zone: 'Abis' },
  { code: '75101', commune: 'Paris 1er arrondissement', global: '75056', nom: 'Paris', zone: 'Abis' },
  { code: '75120', commune: 'Paris 20e arrondissement', global: '75056', nom: 'Paris', zone: 'Abis' },
  { code: '69381', commune: 'Lyon 1er arrondissement', global: '69123', nom: 'Lyon', zone: 'A' },
  { code: '69389', commune: 'Lyon 9e arrondissement', global: '69123', nom: 'Lyon', zone: 'A' },
  { code: '13201', commune: 'Marseille 1er arrondissement', global: '13055', nom: 'Marseille', zone: 'A' },
  { code: '13216', commune: 'Marseille 16e arrondissement', global: '13055', nom: 'Marseille', zone: 'A' },
];
for (const c of CAS) {
  Deno.test(`${c.code} (arrondissement PLM) → zonage de la commune de ${c.nom} (${c.global}), zone ${c.zone}, repli DIT`, async () => {
    const r = await zonage({ code_insee: c.code });
    na.equal(r.status, 'ok');
    na.equal(r.stats.zone, c.zone);
    na.equal(r.stats.code_insee, c.global);
    na.equal(r.stats.code_insee_demande, c.code);
    na.equal(r.stats.zonage_de_la_commune, `zonage de la commune de ${c.nom} (${c.global})`);
    na.ok(r.summary.startsWith(`${c.commune} (code INSEE ${c.code}) : zonage de la commune de ${c.nom} (code INSEE ${c.global}`), r.summary);
    na.ok(r.summary.includes(`zone ${c.zone} (`), r.summary);
    na.ok(!/introuvable/.test(r.summary));
    na.equal(r._insee.retenu, c.code);
    na.equal(r._insee.interroge, c.global);
    na.equal(r._insee.repli_plm, true);
    na.deepEqual(r.lus, [c.global], 'une seule lecture, sur la commune');
  });
}

Deno.test('Paris 16e transmis avec son nom (forme du copilote) : même réponse', async () => {
  const r = await zonage({ code_insee: '75116', commune: 'Paris 16e arrondissement', zip_code: '75016' });
  na.equal(r.status, 'ok');
  na.equal(r.stats.zone, 'Abis');
  na.ok(r.summary.startsWith('Paris 16e arrondissement (code INSEE 75116) : zonage de la commune de Paris (code INSEE 75056'), r.summary);
});

Deno.test('commune globale (75056) et commune hors PLM (64065) : phrase d’avant, aucun repli, aucune clé ajoutée', async () => {
  const p = await zonage({ code_insee: '75056' });
  na.equal(p.status, 'ok');
  na.ok(p.summary.startsWith('Paris est en zone Abis ('), p.summary);
  na.equal('zonage_de_la_commune' in p.stats, false);
  na.equal(p._insee.repli_plm, false);
  na.deepEqual(p.lus, ['75056']);
  const a = await zonage({ code_insee: '64065' });
  na.ok(a.summary.startsWith('Ascain est en zone B1 ('), a.summary);
  na.equal('zonage_de_la_commune' in a.stats, false);
  na.deepEqual(a.lus, ['64065']);
});

Deno.test('code hors bornes PLM (75121, 69390, 13217) : pas traité comme un arrondissement', async () => {
  for (const code of ['75121', '69390', '13217']) {
    const r = await zonage({ code_insee: code });
    na.notEqual(r.status, 'ok', code);
    na.equal(r.stats, null);
  }
});
