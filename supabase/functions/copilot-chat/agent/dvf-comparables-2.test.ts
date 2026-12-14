// supabase/functions/copilot-chat/agent/dvf-comparables-2.test.ts — DVF-COMPARABLES-2
// summarizeDvfDedicated (index.ts) relaie les deux blocs de dvf-comparables-v1 ≥ 2.4.0 (rayon géolocalisé / commune,
// base Mimmoza) et l'évolution la plus récente, DISTINCTS et bornés ; sans eux, sortie identique à avant.
// Sortie de la fonction produite par le vrai handler sur des jeux FICTIFS (aucun réseau, aucune base).
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- index.ts est importé dynamiquement, sans types (test) */
import * as na from 'node:assert/strict';
import { definirClientBasePourTests, definirFetchPourTests, getDvfComparables } from '../../dvf-comparables-v1/handler.ts';
import { baseDvfFictive, clientBaseFictif } from '../../dvf-comparables-v1/__fixtures__/base-dvf-fictive.ts';
import { GRANDE_VILLE_FICTIVE, grandeVilleFictive } from '../../_shared/marche/__fixtures__/dvf-fictif.ts';
import type { LigneDvf } from '../../_shared/marche/etudeMarche.ts';

// deno-lint-ignore no-explicit-any
const D = Deno as any;
const servir = D.serve;
D.serve = () => ({ finished: Promise.resolve(), shutdown: async () => {}, ref() {}, unref() {} });
// deno-lint-ignore no-explicit-any
let index: any;
try { index = await import('../index.ts'); } finally { D.serve = servir; }

const COLONNES = ['id_mutation', 'date_mutation', 'nature_mutation', 'valeur_fonciere', 'adresse_numero', 'adresse_nom_voie', 'code_postal',
  'code_commune', 'nom_commune', 'code_departement', 'id_parcelle', 'lot1_numero', 'type_local', 'surface_reelle_bati', 'nombre_pieces_principales', 'longitude', 'latitude'];
const csv = (l: readonly LigneDvf[]) => [COLONNES.join(','), ...l.map((x) => COLONNES.map((c) => String(x[c] ?? '')).join(','))].join('\n') + '\n';
const geo = grandeVilleFictive().filter((l) => String(l.date_mutation) <= '2025-12-31');
const fauxFetch = ((e: string | URL | Request) => {
  const m = String(e instanceof Request ? e.url : e).match(/geo-dvf\/latest\/csv\/(\d{4})\/communes\/\d+\/(\d+)\.csv$/);
  const l = m ? geo.filter((x) => String(x.date_mutation).startsWith(m[1]) && x.code_commune === m[2]) : [];
  return Promise.resolve(l.length ? new Response(csv(l), { status: 200 }) : new Response('{}', { status: 404 }));
}) as typeof fetch;
const c = GRANDE_VILLE_FICTIVE;

async function sortieFonction(base: boolean) {
  definirFetchPourTests(fauxFetch);
  definirClientBasePourTests(base ? clientBaseFictif(baseDvfFictive()).client : null);
  try { return await getDvfComparables({ commune_insee: c.insee, lat: c.lat, lon: c.lon, radius_km: 1, horizon_months: 24 }); }
  finally { definirFetchPourTests(null); definirClientBasePourTests(undefined); }
}

Deno.test('DVF-COMPARABLES-2 — deux blocs relayés distincts, chacun sa source et sa période, + évolution la plus récente', async () => {
  const brut = JSON.parse(JSON.stringify(await sortieFonction(true)));
  const s = index.summarizeDvfDedicated(brut);
  na.equal(s.status, 'ok');
  na.equal(s.data.summary, brut.summary);
  na.match(s.data.ventes_geolocalisees.libelle, /^Ventes géolocalisées \(geo-dvf\) jusqu’au \d{2}\/\d{2}\/2025/);
  const b = s.data.ventes_recentes_commune;
  na.equal(b.statut, 'ok');
  na.equal(b.source.base_a_jour_au, '2026-06-30');
  na.equal(b.periode.au, '2026-06-30');
  na.ok(b.periode.du > s.data.ventes_geolocalisees.jusquau);
  na.deepEqual(b.ancien.appartements, { transactions: 36, mediane: 4200, fourchette: brut.ventes_recentes_commune.ancien.Appartement.fourchette, derniere_vente: '2026-06-22' });
  na.match(b.consigne, /ne l’additionne jamais aux comparables au rayon/);
  na.deepEqual(Object.keys(s.data.evolution_un_an).sort(), ['indicatif', 'libelle', 'pct', 'source', 'type']);
  na.equal(s.data.evolution_un_an.source, 'base_mimmoza');
  na.ok(JSON.stringify({ g: s.data.ventes_geolocalisees, b, e: s.data.evolution_un_an }).length < 3000, 'blocs bornés');
});

Deno.test('DVF-COMPARABLES-2 — sans les nouveaux champs (fonction < 2.4.0) : aucune clé de plus', () => {
  const ancien = { status: 'ok', summary: 's', stats: { transactions_count: 1 }, comps: [{ date: '2025-01-02', price_m2: 4000 }] };
  na.deepEqual(Object.keys(index.summarizeDvfDedicated(ancien).data).sort(), ['comparables', 'empty', 'stats', 'summary']);
});
