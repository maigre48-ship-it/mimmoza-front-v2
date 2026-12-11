// market-study-investisseur-v1/commune-resolution-3.test.ts — COMMUNE-RESOLUTION-3 (10/12/2026)
// Handler COMPLET (index.ts) sous Node, Supabase et réseau simulés (_shared/commune/__banc__/banc.mjs).
// Rouges sur mpp-integration-19 : le reverse geo.api (75056) remplaçait 75116 → DVF « 56 », BPE sur 75056.
import { assert, assertEquals } from 'jsr:@std/assert';
// @ts-ignore module .mjs du banc
import { appeler, chargerHandler, eq, fauxFetch, fauxSupabase, POINTS, REVERSE, ventesDvf } from '../_shared/commune/__banc__/banc.mjs';

const handler = await chargerHandler(new URL('./index.ts', import.meta.url).href);

// deno-lint-ignore no-explicit-any
type Q = any;
function base(attendu: { dep: string; dvf: string; insee: string }) {
  return fauxSupabase((q: Q) => {
    if (q.table === 'dvf') {
      if (eq(q, 'code_departement') !== attendu.dep) return { data: [], count: 0 };
      const cc = eq(q, 'code_commune');
      if (cc === undefined) return { data: ventesDvf(60, 'DEPARTEMENT'), count: 60 };
      return cc === attendu.dvf ? { data: ventesDvf(40, 'COMMUNE'), count: 40 } : { data: [], count: 0 };
    }
    if (q.table === 'bpe_equipements') {
      return eq(q, 'depcom') === attendu.insee
        ? { data: [{ depcom: attendu.insee, typequ: 'D307', nomrs: 'Pharmacie', latitude: '48.86', longitude: '2.27' }] }
        : { data: [] };
    }
    if (q.table === 'insee_grille_densite') {
      const c = eq(q, 'code_insee');
      return ['75056', '69123', '13055', '64065'].includes(c)
        ? { data: [{ code_insee: c, libelle: c, niveau_3: 1, niveau_7: 1, libelle_niveau_7: 'Grands centres urbains' }] }
        : { data: [] };
    }
    return { data: [] };
  });
}

for (const nom of ['paris16', 'lyon6', 'marseille16'] as const) {
  const p = POINTS[nom];
  Deno.test(`investisseur ${p.insee} transmis + reverse geo.api ${REVERSE[p.reverse as keyof typeof REVERSE].code} : arrondissement retenu, DVF « ${p.dvf} », BPE ${p.insee}`, async () => {
    const sb = base({ dep: p.dep, dvf: p.dvf, insee: p.insee });
    (globalThis as Q).__bancSupabase = () => sb.client;
    const r = await appeler(handler, { commune_insee: p.insee, lat: p.lat, lon: p.lon, project_type: 'logement' },
      fauxFetch({ reverse: REVERSE[p.reverse as keyof typeof REVERSE] }));
    assertEquals(r.status, 200);
    assertEquals(r.corps.meta.commune_insee, p.insee);
    assertEquals(r.corps.meta.departement, p.dep);
    assertEquals(r.corps.core.dvf.perimetre, 'commune');
    const dvf = sb.requetes.filter((q: Q) => q.table === 'dvf' && eq(q, 'code_commune') !== undefined);
    assert(dvf.length > 0, 'aucune requête DVF communale');
    assert(dvf.every((q: Q) => eq(q, 'code_commune') === p.dvf && eq(q, 'code_departement') === p.dep), JSON.stringify(dvf.map((q: Q) => q.filtres)));
    const bpe = sb.requetes.filter((q: Q) => q.table === 'bpe_equipements').map((q: Q) => eq(q, 'depcom'));
    assertEquals(bpe, [p.insee]);
    assert(r.corps.core.bpe.total_equipements > 0, 'BPE vide');
    // Urbanité lue sur la commune parente (la grille INSEE n'a pas les arrondissements).
    const grille = sb.requetes.filter((q: Q) => q.table === 'insee_grille_densite').map((q: Q) => eq(q, 'code_insee'));
    assert(grille.length > 0 && grille.every((c: string) => c === REVERSE[p.reverse as keyof typeof REVERSE].code), JSON.stringify(grille));
    assertEquals(r.corps.core.transport.is_urban_source, 'insee');
    assert(!r.journal.some((l: string) => /injoignable/.test(l)), 'message « injoignable » alors que geo.api a répondu');
  });
}

Deno.test('investisseur 75116 transmis, geo.api hors délai : code transmis conservé, DVF « 116 », message injoignable', async () => {
  const p = POINTS.paris16;
  const sb = base({ dep: '75', dvf: '116', insee: '75116' });
  (globalThis as Q).__bancSupabase = () => sb.client;
  const r = await appeler(handler, { commune_insee: '75116', lat: p.lat, lon: p.lon, project_type: 'logement' }, fauxFetch({ geo: 'hors_delai' }));
  assertEquals(r.status, 200);
  assertEquals(r.corps.meta.commune_insee, '75116');
  assertEquals(r.corps.meta.commune_nom, 'Paris 16e Arrondissement');
  assertEquals(r.corps.core.dvf.perimetre, 'commune');
  assertEquals(sb.requetes.filter((q: Q) => q.table === 'bpe_equipements').map((q: Q) => eq(q, 'depcom')), ['75116']);
  assertEquals(r.corps.core.transport.is_urban_source, 'insee'); // grille lue sur 75056, pas 75116
  assert(r.journal.some((l: string) => /injoignable/.test(l)));
});

Deno.test('investisseur sans code transmis (Ascain par coordonnées) : comportement inchangé, DVF « 65 »', async () => {
  const sb = base({ dep: '64', dvf: '65', insee: '64065' });
  (globalThis as Q).__bancSupabase = () => sb.client;
  const r = await appeler(handler, { lat: 43.3436, lon: -1.6189, project_type: 'logement' }, fauxFetch({ reverse: REVERSE.ascain }));
  assertEquals(r.corps.meta.commune_insee, '64065');
  assertEquals(r.corps.core.dvf.perimetre, 'commune');
  assert(sb.requetes.some((q: Q) => q.table === 'dvf' && eq(q, 'code_commune') === '65'));
});
