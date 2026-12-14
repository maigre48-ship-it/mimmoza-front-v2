// supabase/functions/_shared/marche/periodeDvf.test.ts — MARCHE-PERIODE-1 (14/12/2026)
// Constat du 14/12 (Ascain) : l'étude de marché donnait 128 ventes et une médiane, jamais la période des ventes.
//   · module pur periodeDvf.ts (dates min/max des ventes retenues, repli dvf_date_max, libellé français) ;
//   · handlers COMPLETS market-study-investisseur-v1 et market-study-promoteur-v1, extrait DVF RÉEL d'Ascain,
//     Supabase simulé : interrupteur COPILOT_ETUDE_MARCHE_PERIODE allumé → `periode_couverte` EN TÊTE de core.dvf ;
//     éteint → aucune clé ni requête de plus (les empreintes mep-27 / mep-28 le figent aussi).
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs
//   --import ./scripts/crochets-tests.mjs --test supabase/functions/_shared/marche/periodeDvf.test.ts
import * as na from 'node:assert/strict';
import { INTERRUPTEUR_PERIODE_DVF, lireDvfDateMax, periodeCouverteDvf, periodeDvfActive } from './periodeDvf.ts';
import { extraitReel, ASCAIN } from './__fixtures__/dvf-reel.ts';
import { filtreFonction, versVueDvf } from './__fixtures__/vue-dvf.ts';
// @ts-ignore module .mjs du banc
import { appeler, chargerHandler, fauxFetch, fauxSupabase, REVERSE } from '../commune/__banc__/banc.mjs';
// @ts-ignore module .mjs
import { servir } from '../../market-study-investisseur-v1/marche-donnees-1.faux.mjs';

// deno-lint-ignore no-explicit-any
type Q = any;
// deno-lint-ignore no-explicit-any
const D = Deno as any;

// ── Module pur ──────────────────────────────────────────────────────────────
Deno.test('periodeCouverteDvf : première et dernière vente retenues, ordre quelconque, dates illisibles ignorées', () => {
  const p = periodeCouverteDvf([{ date_mutation: '2026-06-26' }, { date_mutation: '2025-01-15' }, { date_mutation: '' }, { date_mutation: null }, null, { date_mutation: '2025-09-03T00:00:00' }],
    { baseDateMax: '2026-06-30', fenetreLabel: '24 derniers mois' });
  na.deepEqual(p, {
    libelle: 'ventes DVF du 15/01/2025 au 26/06/2026 (fenêtre : 24 derniers mois ; base DVF à jour au 30/06/2026)',
    du: '2025-01-15', au: '2026-06-26', base_a_jour_au: '2026-06-30', source: 'ventes_retenues',
  });
  na.equal(Object.keys(p)[0], 'libelle', 'libellé en premier : le plus utile si la sortie est coupée');
});

Deno.test('periodeCouverteDvf : aucune vente → fraîcheur de la base ; rien du tout → « période non disponible »', () => {
  na.deepEqual(periodeCouverteDvf([], { baseDateMax: '2026-06-30' }),
    { libelle: 'aucune vente retenue ; base DVF à jour au 30/06/2026', du: null, au: null, base_a_jour_au: '2026-06-30', source: 'base_dvf' });
  na.deepEqual(periodeCouverteDvf(null),
    { libelle: 'période non disponible', du: null, au: null, base_a_jour_au: null, source: 'indisponible' });
  const sansBase = periodeCouverteDvf([{ date_mutation: '2025-03-01' }]);
  na.equal(sansBase.libelle, 'ventes DVF du 01/03/2025 au 01/03/2025');
  na.equal(sansBase.base_a_jour_au, null);
});

Deno.test('lireDvfDateMax : RPC dvf_date_max lue ; erreur, exception ou client sans rpc → null (jamais bloquant)', async () => {
  const appels: string[] = [];
  na.equal(await lireDvfDateMax({ rpc: (n: string) => { appels.push(n); return Promise.resolve({ data: '2026-06-30', error: null }); } }), '2026-06-30');
  na.deepEqual(appels, ['dvf_date_max']);
  na.equal(await lireDvfDateMax({ rpc: () => Promise.resolve({ data: null, error: { message: 'x' } }) }), null);
  na.equal(await lireDvfDateMax({ rpc: () => { throw new Error('réseau'); } }), null);
  na.equal(await lireDvfDateMax({ rpc: () => Promise.resolve({ data: 'pas une date', error: null }) }), null);
  na.equal(await lireDvfDateMax({}), null);
  na.equal(await lireDvfDateMax(null), null);
});

Deno.test('interrupteur : seul « actif » allume', () => {
  na.equal(INTERRUPTEUR_PERIODE_DVF, 'COPILOT_ETUDE_MARCHE_PERIODE');
  na.equal(periodeDvfActive(() => undefined), false);
  na.equal(periodeDvfActive(() => 'oui'), false);
  na.equal(periodeDvfActive((k) => (k === INTERRUPTEUR_PERIODE_DVF ? 'actif' : undefined)), true);
});

// ── Handlers complets (Ascain, extrait DVF réel) ────────────────────────────
const VENTES = versVueDvf(extraitReel('ascain-64065-extrait.csv'));
const handlers = new Map<string, unknown>();
async function handlerDe(fonction: string) {
  if (!handlers.has(fonction)) handlers.set(fonction, await chargerHandler(new URL(`../../${fonction}/index.ts`, import.meta.url).href));
  return handlers.get(fonction);
}
/** Ventes que la fonction retient : filtre prix, puis fenêtre de 24 mois (même calcul de date que la fonction). */
function attendu() {
  const d = new Date(); d.setMonth(d.getMonth() - 24);
  const debut = d.toISOString().split('T')[0];
  const ok = VENTES.filter(filtreFonction);
  const fen = ok.filter((l) => l.date_mutation >= debut);
  const retenues = fen.length >= 10 ? fen : ok;
  const dates = retenues.map((l) => l.date_mutation).sort();
  return { du: dates[0], au: dates[dates.length - 1], n: retenues.length };
}
async function etude(fonction: string, { actif, ventes = VENTES, rpc = '2026-06-30' as string | null }: { actif: boolean; ventes?: unknown[]; rpc?: string | null }) {
  const handler = await handlerDe(fonction);
  const sb = fauxSupabase((q: Q) => (q.table === 'dvf' ? servir(q, ventes, { maxRows: 1000 }) : { data: [] }));
  sb.client.rpc = (nom: string) => {
    sb.requetes.push({ table: 'rpc:' + nom, filtres: [] });
    return Promise.resolve(rpc ? { data: rpc, error: null } : { data: null, error: { message: 'rpc simulée' } });
  };
  (globalThis as Q).__bancSupabase = () => sb.client;
  const avant = D.env.get(INTERRUPTEUR_PERIODE_DVF);
  if (actif) D.env.set(INTERRUPTEUR_PERIODE_DVF, 'actif'); else D.env.delete(INTERRUPTEUR_PERIODE_DVF);
  try {
    const r = await appeler(handler, { commune_insee: ASCAIN.insee, lat: ASCAIN.lat, lon: ASCAIN.lon, project_type: 'logement' }, fauxFetch({ reverse: REVERSE.ascain }));
    return { dvf: r.corps.core.dvf, requetes: sb.requetes as Q[] };
  } finally {
    if (avant === undefined) D.env.delete(INTERRUPTEUR_PERIODE_DVF); else D.env.set(INTERRUPTEUR_PERIODE_DVF, avant);
  }
}

for (const fonction of ['market-study-investisseur-v1', 'market-study-promoteur-v1']) {
  Deno.test(`${fonction} · allumé : periode_couverte EN TÊTE de core.dvf (première / dernière vente retenue, base au 30/06/2026)`, async () => {
    const { dvf, requetes } = await etude(fonction, { actif: true });
    const a = attendu();
    na.equal(Object.keys(dvf)[0], 'periode_couverte');
    na.equal(dvf.nb_transactions, a.n);
    na.equal(dvf.periode_couverte.du, a.du);
    na.equal(dvf.periode_couverte.au, a.au);
    na.equal(dvf.periode_couverte.base_a_jour_au, '2026-06-30');
    na.equal(dvf.periode_couverte.source, 'ventes_retenues');
    const fr = (s: string) => s.split('-').reverse().join('/');
    na.ok(dvf.periode_couverte.libelle.startsWith(`ventes DVF du ${fr(a.du)} au ${fr(a.au)} (fenêtre : `), dvf.periode_couverte.libelle);
    na.ok(dvf.periode_couverte.libelle.endsWith('base DVF à jour au 30/06/2026)'), dvf.periode_couverte.libelle);
    na.equal(requetes.filter((q) => q.table === 'rpc:dvf_date_max').length, 1);
  });

  Deno.test(`${fonction} · allumé, RPC en panne : période des ventes quand même, base inconnue`, async () => {
    const { dvf } = await etude(fonction, { actif: true, rpc: null });
    const a = attendu();
    na.equal(dvf.periode_couverte.du, a.du);
    na.equal(dvf.periode_couverte.base_a_jour_au, null);
    na.ok(!/base DVF/.test(dvf.periode_couverte.libelle));
  });

  Deno.test(`${fonction} · allumé, aucune vente : repli sur la fraîcheur de la base (dvf_date_max)`, async () => {
    const { dvf } = await etude(fonction, { actif: true, ventes: [] });
    na.equal(Object.keys(dvf)[0], 'periode_couverte');
    na.deepEqual(dvf.periode_couverte, { libelle: 'aucune vente retenue ; base DVF à jour au 30/06/2026', du: null, au: null, base_a_jour_au: '2026-06-30', source: 'base_dvf' });
    na.equal(dvf.nb_transactions, 0);
  });

  Deno.test(`${fonction} · éteint : ni periode_couverte, ni appel dvf_date_max (sortie d'avant)`, async () => {
    const { dvf, requetes } = await etude(fonction, { actif: false });
    na.equal('periode_couverte' in dvf, false);
    na.equal(requetes.some((q) => String(q.table).startsWith('rpc:dvf_date_max')), false);
    na.equal(dvf.nb_transactions, attendu().n);
  });
}
