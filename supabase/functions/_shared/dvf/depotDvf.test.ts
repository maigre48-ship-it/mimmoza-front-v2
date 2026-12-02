// supabase/functions/_shared/dvf/depotDvf.test.ts
// DVF-IMPORT-1 — tests du module de lecture (client RPC et fetch FACTICES ; extrait geo-dvf RÉEL d'Ascain 2024).
// Deno : deno test --allow-read supabase/functions/_shared/dvf/depotDvf.test.ts
// Sans Deno : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/dvf/depotDvf.test.ts
import * as na from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { evaluerCouverture, lireMutationsProches, normaliserDemande, regrouperParMutation, type ClientRpc, type MutationProche } from './depotDvf.ts';
import { distanceM, lireCsvGeoDvf } from './geoDvf.ts';

const CSV_ASCAIN_2024 = readFileSync(new URL('./__fixtures__/geo-dvf-64065-2024.csv', import.meta.url), 'utf8');
const AUJOURDHUI = new Date('2026-12-02T10:00:00Z');
const CENTRE = { lat: 43.35527, lon: -1.630895 }; // une vente réelle d'Ascain (2024-01-16, appartement 67 m²)

function clientFactice(reponses: Record<string, { data: unknown; error: { message: string } | null } | Error>) {
  const appels: Array<{ nom: string; args: Record<string, unknown> }> = [];
  const client: ClientRpc = {
    rpc(nom, args) {
      appels.push({ nom, args });
      const r = reponses[nom];
      if (r instanceof Error) return Promise.reject(r);
      return Promise.resolve(r ?? { data: [], error: null });
    },
  };
  return { client, appels };
}
function fetchFactice(fichiers: Record<string, string>) {
  const urls: string[] = [];
  const fn = ((url: string | URL | Request) => {
    const u = String(url);
    urls.push(u);
    const cle = Object.keys(fichiers).find((k) => u.endsWith(k));
    return Promise.resolve(cle ? new Response(fichiers[cle], { status: 200 }) : new Response('absent', { status: 404 }));
  }) as typeof fetch;
  return { fn, urls };
}
const ligneRpc = (id: string, distance: number, extra: Record<string, unknown> = {}) => ({
  id_mutation: id, date_mutation: '2025-03-01', nature_mutation: 'Vente', valeur_fonciere: '300000.00', nombre_lots: 1,
  code_commune: '64102', nom_commune: 'Bayonne', code_postal: '64100', adresse: '1 RUE X', id_parcelle: '64102000AB0001',
  type_local: 'Appartement', surface_reelle_bati: 60, nombre_pieces_principales: 3, lot1_surface_carrez: '59.50',
  lot2_surface_carrez: null, lot3_surface_carrez: null, lot4_surface_carrez: null, lot5_surface_carrez: null,
  surface_terrain: null, longitude: -1.47, latitude: 43.49, distance_m: distance, ...extra,
});

Deno.test('DVF dépôt 1 — garde-fous identiques à la RPC (rayon, période, limite, natures)', () => {
  const n = normaliserDemande({ lat: 0, lon: 0, rayonM: 99999, dateMin: '1990-01-01', dateMax: '2025-12-31', limite: 0 }, AUJOURDHUI);
  na.equal(n.rayonM, 10000);
  na.equal(n.dateMin, '2013-12-31');
  na.equal(n.limite, 1);
  na.deepEqual(n.natures, ['Vente']);
  const d = normaliserDemande({ lat: 0, lon: 0 }, AUJOURDHUI);
  na.equal(d.dateMax, '2026-12-02');
  na.equal(d.dateMin, '2024-12-02');
  na.equal(d.rayonM, 1000);
  na.equal(normaliserDemande({ lat: 0, lon: 0, natures: null }, AUJOURDHUI).natures, null);
});

Deno.test('DVF dépôt 2 — couverture : complète, partielle, absente, millésime non publié ignoré', () => {
  const l = [{ code_departement: '64', millesime: 2024 }, { code_departement: '64', millesime: 2025 }];
  na.equal(evaluerCouverture(l, '64', [2024, 2025, 2026]), 'complete');
  na.equal(evaluerCouverture(l, '64', [2023, 2024, 2025]), 'partielle');
  na.equal(evaluerCouverture(l, '69', [2025]), 'absente');
  na.equal(evaluerCouverture(l, null, [2025]), 'inconnue');
});

Deno.test('DVF dépôt 3 — la base répond : source « base », paramètres transmis à la RPC, nombres convertis', async () => {
  const { client, appels } = clientFactice({
    dvf_couverture: { data: [{ code_departement: '64', millesime: 2024 }, { code_departement: '64', millesime: 2025 }], error: null },
    dvf_mutations_rayon: { data: [ligneRpc('2025-A', 12.5), ligneRpc('2025-B', 400)], error: null },
  });
  const { fn, urls } = fetchFactice({});
  const r = await lireMutationsProches({ lat: 43.49, lon: -1.47, rayonM: 800, codeCommune: '64102', typesLocal: ['Appartement'] }, { client, fetchFn: fn, aujourdhui: AUJOURDHUI });
  na.equal(r.source, 'base');
  na.equal(r.couverture, 'complete');
  na.equal(r.mutations.length, 2);
  na.equal(r.mutations[0].valeur_fonciere, 300000);
  na.equal(r.mutations[0].lot1_surface_carrez, 59.5);
  na.equal(urls.length, 0, 'aucun CSV téléchargé');
  const a = appels.find((x) => x.nom === 'dvf_mutations_rayon')!.args;
  na.deepEqual(a, { p_lat: 43.49, p_lon: -1.47, p_rayon_m: 800, p_date_min: '2024-12-02', p_date_max: '2026-12-02', p_types_local: ['Appartement'], p_natures: ['Vente'], p_limite: 500 });
  na.deepEqual(appels.find((x) => x.nom === 'dvf_couverture')!.args, { p_departements: ['64'], p_millesime_min: 2024, p_millesime_max: 2026 });
});

Deno.test('DVF dépôt 4 — base vide MAIS département chargé : vraie absence de vente, pas de repli', async () => {
  const { client } = clientFactice({
    dvf_couverture: { data: [{ code_departement: '64', millesime: 2024 }], error: null },
    dvf_mutations_rayon: { data: [], error: null },
  });
  const { fn, urls } = fetchFactice({});
  const r = await lireMutationsProches({ lat: 43.35, lon: -1.63, codeCommune: '64065', dateMin: '2024-01-01', dateMax: '2024-12-31' }, { client, fetchFn: fn, aujourdhui: AUJOURDHUI });
  na.equal(r.source, 'base');
  na.equal(r.mutations.length, 0);
  na.equal(urls.length, 0);
});

Deno.test('DVF dépôt 5 — zone non chargée : repli sur le CSV RÉEL d\'Ascain, mêmes filtres que la RPC', async () => {
  const { client } = clientFactice({ dvf_couverture: { data: [], error: null }, dvf_mutations_rayon: { data: [], error: null } });
  const { fn, urls } = fetchFactice({ '/2024/communes/64/64065.csv': CSV_ASCAIN_2024 });
  const demande = { ...CENTRE, rayonM: 500, codeCommune: '64065', dateMin: '2024-01-01', dateMax: '2024-12-31' };
  const r = await lireMutationsProches(demande, { client, fetchFn: fn, aujourdhui: AUJOURDHUI });
  na.equal(r.source, 'csv_en_ligne');
  na.equal(r.couverture, 'absente');
  na.deepEqual(urls, ['https://files.data.gouv.fr/geo-dvf/latest/csv/2024/communes/64/64065.csv']);
  // Attendu recalculé indépendamment sur le fichier réel.
  const attendu = lireCsvGeoDvf(CSV_ASCAIN_2024, 2024).lignes.filter((m) => m.nature_mutation === 'Vente' && m.latitude != null &&
    distanceM(CENTRE.lat, CENTRE.lon, m.latitude!, m.longitude!) <= 500);
  na.ok(attendu.length > 0);
  na.equal(r.mutations.length, attendu.length);
  na.equal(r.mutations[0].distance_m, 0);
  na.equal(r.mutations[0].date_mutation, '2024-01-16');
  for (let i = 1; i < r.mutations.length; i++) na.ok(r.mutations[i].distance_m >= r.mutations[i - 1].distance_m, 'tri par distance');
  na.ok(r.avertissements.some((a) => a.includes('limité à la commune 64065')));
});

Deno.test('DVF dépôt 6 — RPC en erreur ou client injoignable : repli, motif conservé', async () => {
  const { fn } = fetchFactice({ '/2024/communes/64/64065.csv': CSV_ASCAIN_2024 });
  const d = { ...CENTRE, rayonM: 300, codeCommune: '64065', dateMin: '2024-01-01', dateMax: '2024-12-31', typesLocal: ['Appartement'] };
  const e1 = await lireMutationsProches(d, { client: clientFactice({ dvf_mutations_rayon: { data: null, error: { message: 'function does not exist' } } }).client, fetchFn: fn, aujourdhui: AUJOURDHUI });
  na.equal(e1.source, 'csv_en_ligne');
  na.ok(e1.avertissements.some((a) => a.includes('function does not exist')));
  na.ok(e1.mutations.every((m) => m.type_local === 'Appartement'));
  const e2 = await lireMutationsProches(d, { client: clientFactice({ dvf_couverture: new Error('réseau coupé') }).client, fetchFn: fn, aujourdhui: AUJOURDHUI });
  na.equal(e2.source, 'csv_en_ligne');
  na.ok(e2.avertissements.some((a) => a.includes('réseau coupé')));
});

Deno.test('DVF dépôt 7 — sans base ni code commune : « aucune » ; coordonnées invalides : rien n\'est appelé', async () => {
  const r = await lireMutationsProches({ lat: 43.4, lon: -1.6 }, { aujourdhui: AUJOURDHUI });
  na.equal(r.source, 'aucune');
  const { client, appels } = clientFactice({});
  const r2 = await lireMutationsProches({ lat: 123, lon: 0, codeCommune: '64065' }, { client, aujourdhui: AUJOURDHUI });
  na.equal(r2.source, 'aucune');
  na.equal(appels.length, 0);
});

Deno.test('DVF dépôt 8 — repli : 404 = millésime sans vente, pas une panne ; limite respectée', async () => {
  const { fn, urls } = fetchFactice({ '/2024/communes/64/64065.csv': CSV_ASCAIN_2024 });
  const r = await lireMutationsProches({ ...CENTRE, rayonM: 10000, codeCommune: '64065', dateMin: '2023-01-01', dateMax: '2025-12-31', natures: null, limite: 5 }, { fetchFn: fn, aujourdhui: AUJOURDHUI });
  na.equal(urls.length, 3);
  na.equal(r.mutations.length, 5);
  na.ok(!r.avertissements.some((a) => a.includes('HTTP')));
});

Deno.test('DVF dépôt 9 — regroupement par mutation (lignes réelles : appartement + dépendances)', () => {
  const lignes: MutationProche[] = lireCsvGeoDvf(CSV_ASCAIN_2024, 2024).lignes
    .filter((m) => m.latitude != null)
    .map((m) => ({ ...m, distance_m: 0 }) as unknown as MutationProche);
  const g = regrouperParMutation(lignes);
  const premiere = g.find((x) => x.date_mutation === '2024-01-16')!;
  na.ok(premiere.types_local.includes('Appartement'));
  na.ok(premiere.types_local.includes('Dépendance'));
  na.equal(premiere.surface_bati, 67, 'les dépendances n\'ajoutent pas de surface');
  na.ok(premiere.nb_lignes >= 3);
  na.equal(new Set(g.map((x) => x.id_mutation)).size, g.length);
});
