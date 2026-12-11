// besoin-logements-sociaux/dvf-format-2.test.ts — DVF-FORMAT-2 (10/12/2026)
// Handler COMPLET (index.ts) sous Node, Supabase et réseau simulés (_shared/commune/__banc__/banc.mjs).
// Rouges sur 4fec9857 : geo.api /communes/{code} ne sert PAS les arrondissements municipaux (404) ; le repli
// « code postal » ne rattrape que 75116 (code postal réel de Paris 16e) → 69386, 13216, 75101 : « commune introuvable »
// (404). Corse (2A004) : la forme 2A n'était pas reconnue comme code INSEE → recherche par nom → introuvable.
// Règle (loi SRU, inventaire à la commune) : arrondissement PLM → commune parente (75056 / 69123 / 13055).
import { assertEquals } from 'jsr:@std/assert';
// @ts-ignore module .mjs du banc
import { appeler, chargerHandler, eq, fauxSupabase } from '../_shared/commune/__banc__/banc.mjs';

const handler = await chargerHandler(new URL('./index.ts', import.meta.url).href);

// deno-lint-ignore no-explicit-any
type Q = any;

/** Communes que geo.api /communes/{code} connaît (jamais les arrondissements). */
const GEO: Record<string, { code: string; nom: string; codesPostaux: string[] }> = {
  '75056': { code: '75056', nom: 'Paris', codesPostaux: ['75001'] },
  '69123': { code: '69123', nom: 'Lyon', codesPostaux: ['69001'] },
  '13055': { code: '13055', nom: 'Marseille', codesPostaux: ['13001'] },
  '2A004': { code: '2A004', nom: 'Ajaccio', codesPostaux: ['20000'] },
  '64065': { code: '64065', nom: 'Ascain', codesPostaux: ['64310'] },
};

function fauxGeo() {
  const appels: string[] = [];
  const fetch = async (entree: Q) => {
    const url = String(entree?.url ?? entree);
    appels.push(url);
    const json = (c: unknown) => new Response(JSON.stringify(c), { status: 200, headers: { 'Content-Type': 'application/json' } });
    const parCode = url.match(/geo\.api\.gouv\.fr\/communes\/([0-9AB]{5})\?/);
    if (parCode) return GEO[parCode[1]] ? json(GEO[parCode[1]]) : new Response('{"code":404}', { status: 404 });
    const parCp = url.match(/communes\?codePostal=(\d{5})/);
    if (parCp) return json(parCp[1] === '75116' ? [GEO['75056']] : []);
    if (/communes\?nom=/.test(url)) return json([]);
    throw new TypeError('fetch failed (réseau simulé coupé) : ' + url.slice(0, 60));
  };
  return { fetch, appels };
}

function base() {
  return fauxSupabase((q: Q) => {
    if (q.table === 'logements_sociaux_sru' && ['75056', '69123', '13055', '64065'].includes(eq(q, 'code_insee'))) {
      return { data: [{ taux_lls: 20, objectif_sru: 25, logements_sociaux: 1000, logements_manquants: 250, residences_principales: 5000, statut_sru: 'déficitaire' }] };
    }
    if (q.table === 'logements_sociaux_sne_commune' && eq(q, 'code_insee') === '2A004') {
      return { data: [{ demandes_en_attente: 3000, attributions_annuelles: 400, annee: 2024, source: 'SNE' }] };
    }
    return { data: [] };
  });
}

const CAS: Array<[string, string, string]> = [
  ['69386', '69123', 'Lyon'],
  ['13216', '13055', 'Marseille'],
  ['75101', '75056', 'Paris'],
  ['75116', '75056', 'Paris'],
  ['2A004', '2A004', 'Ajaccio'],
  ['64065', '64065', 'Ascain'],
];

for (const [demande, attendu, nom] of CAS) {
  Deno.test(`besoin-logements-sociaux « ${demande} » → commune ${attendu} (${nom}), tables lues sur ${attendu}`, async () => {
    const sb = base();
    (globalThis as Q).__bancSupabase = () => sb.client;
    const r = await appeler(handler, { query: demande }, fauxGeo());
    assertEquals(r.status, 200, JSON.stringify(r.corps));
    assertEquals(r.corps.codeInsee, attendu);
    assertEquals(r.corps.commune, nom);
    const codes = [...new Set(sb.requetes.map((q: Q) => eq(q, 'code_insee')))];
    assertEquals(codes, [attendu]);
  });
}

Deno.test('besoin-logements-sociaux : arrondissement ramené à la commune → avertissement explicite', async () => {
  const sb = base();
  (globalThis as Q).__bancSupabase = () => sb.client;
  const r = await appeler(handler, { query: '69386' }, fauxGeo());
  assertEquals(r.status, 200);
  assertEquals((r.corps.warnings as string[]).some((w) => w.includes('69386') && w.includes('69123')), true, JSON.stringify(r.corps.warnings));
});

Deno.test('besoin-logements-sociaux : code postal sans commune (64310) → 404 inchangé', async () => {
  const sb = base();
  (globalThis as Q).__bancSupabase = () => sb.client;
  const r = await appeler(handler, { query: '64310' }, fauxGeo());
  assertEquals(r.status, 404);
});
