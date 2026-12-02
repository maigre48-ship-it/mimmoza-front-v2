// supabase/functions/dvf-comparables-v1/handler.test.ts
// MARCHE-1 — dvf-comparables-v1 de bout en bout, SANS réseau : `fetch` remplacé par un faux serveur geo-dvf qui sert
// les jeux FICTIFS (_shared/marche/__fixtures__/dvf-fictif.ts) au format CSV, année par année.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- lecture libre des sorties dans les assertions */
// deno-lint-ignore-file no-explicit-any
import test from 'node:test';
import assert from 'node:assert/strict';
import { definirFetchPourTests, getDvfComparables } from './handler.ts';
import { GRANDE_VILLE_FICTIVE, grandeVilleFictive, VILLAGE_FICTIF, villageFictif } from '../_shared/marche/__fixtures__/dvf-fictif.ts';
import type { LigneDvf } from '../_shared/marche/etudeMarche.ts';

const COLONNES = ['id_mutation', 'date_mutation', 'numero_disposition', 'nature_mutation', 'valeur_fonciere', 'adresse_numero', 'adresse_suffixe',
  'adresse_nom_voie', 'code_postal', 'code_commune', 'nom_commune', 'code_departement', 'id_parcelle', 'lot1_numero', 'type_local',
  'surface_reelle_bati', 'nombre_pieces_principales', 'longitude', 'latitude'];
const csv = (lignes: readonly LigneDvf[]) => [COLONNES.join(','), ...lignes.map((l) => COLONNES.map((c) => String(l[c] ?? '')).join(','))].join('\n') + '\n';

function fauxServeur(lignes: readonly LigneDvf[], centre: { lat: number; lon: number }) {
  const demandes: string[] = [];
  const f = ((entree: string | URL | Request) => {
    const url = String(entree instanceof Request ? entree.url : entree);
    demandes.push(url);
    const m = url.match(/geo-dvf\/latest\/csv\/(\d{4})\/communes\/\d+\/(\d+)\.csv$/);
    if (m) {
      const annee = m[1];
      const l = lignes.filter((x) => String(x.date_mutation).startsWith(annee) && x.code_commune === m[2]);
      return Promise.resolve(l.length ? new Response(csv(l), { status: 200 }) : new Response('', { status: 404 }));
    }
    if (/geo\.api\.gouv\.fr\/communes\/\d+\?fields=centre/.test(url)) {
      return Promise.resolve(new Response(JSON.stringify({ centre: { coordinates: [centre.lon, centre.lat] } }), { status: 200 }));
    }
    return Promise.resolve(new Response('{}', { status: 404 }));
  }) as typeof fetch;
  return { f, demandes };
}

test('grande ville FICTIVE : contrat historique conservé (stats = ancien) + étude complète', async () => {
  const c = GRANDE_VILLE_FICTIVE;
  const s = fauxServeur(grandeVilleFictive(), c);
  definirFetchPourTests(s.f);
  try {
    const r = await getDvfComparables({ commune_insee: c.insee, lat: c.lat, lon: c.lon, radius_km: 1, horizon_months: 24 }) as Record<string, any>;
    assert.equal(r.status, 'ok');
    assert.ok(r.etude, 'champ etude présent');
    // MARCHE-2 (règle changée) : le contrat historique décrit l'ancien du TYPE DE RÉFÉRENCE, plus tous types mêlés ;
    // une évolution seulement « indicative » n'y est pas recopiée en pourcentage brut.
    assert.equal(r.stats.transactions_count, r.etude.reference.ancien.transactions);
    assert.equal(r.stats.price_median_eur_m2, r.etude.reference.ancien.mediane);
    assert.equal(r.stats.price_q1_eur_m2, r.etude.reference.ancien.fourchette.bas);
    assert.equal(r.stats.evolution_pct, r.etude.evolution.indicatif ? null : r.etude.evolution.pct);
    assert.ok(r.comps.length > 0 && r.comps.length <= 8);
    assert.ok(Object.keys(r.comps[0]).sort().join() === 'adresse,commune,date,distance_m,price_m2,surface_m2,type_local');
    assert.equal(r.summary, r.etude.synthese);
    assert.deepEqual(r.etude.sources[0].licence, 'Licence Ouverte 2.0');
    assert.ok(r.etude.sources[0].millesimes.includes(2025));
    // 24 mois demandés et échantillon suffisant : pas de relecture sur 60 mois.
    assert.ok(!s.demandes.some((u) => /\/2021\//.test(u)), 'pas de lecture de 2021');
  } finally { definirFetchPourTests(null); }
});

test('village FICTIF (commune seule) : échantillon faible → relecture sur 60 mois, élargissement déclaré', async () => {
  const c = VILLAGE_FICTIF;
  const s = fauxServeur(villageFictif(), c);
  definirFetchPourTests(s.f);
  try {
    const r = await getDvfComparables({ commune_insee: c.insee, radius_km: 1, horizon_months: 24 }) as Record<string, any>;
    assert.equal(r.status, 'ok');
    assert.ok(s.demandes.some((u) => /\/2021\//.test(u)), 'années 2021-2022 relues');
    assert.equal(r.etude.perimetre.centreOrigine, 'centre_commune');
    assert.equal(r.etude.echantillonFaible, true);
    assert.ok(r.etude.avertissements.some((a: string) => a.startsWith('Échantillon faible')));
    assert.ok(r.etude.avertissements.some((a: string) => /centre de la commune/.test(a)) || r.etude.perimetre.retenu.rayonM === null);
  } finally { definirFetchPourTests(null); }
});

test('aucune vente : no_data, sans chiffre', async () => {
  const s = fauxServeur([], VILLAGE_FICTIF);
  definirFetchPourTests(s.f);
  try {
    const r = await getDvfComparables({ commune_insee: '99301', lat: 44, lon: 1, radius_km: 1 }) as Record<string, any>;
    assert.equal(r.status, 'no_data');
    assert.equal(r.stats.price_median_eur_m2, null);
    assert.equal(r.comps.length, 0);
  } finally { definirFetchPourTests(null); }
});

test('MARCHE-2 : période ancrée sur les données → 12 mois de plus lus (millésime de « aujourd’hui − 36 mois »)', async () => {
  const c = GRANDE_VILLE_FICTIVE;
  const s = fauxServeur(grandeVilleFictive(), c);
  definirFetchPourTests(s.f);
  try {
    const r = await getDvfComparables({ commune_insee: c.insee, lat: c.lat, lon: c.lon, radius_km: 1, horizon_months: 24 }) as Record<string, any>;
    const d = new Date(); d.setMonth(d.getMonth() - 36);
    assert.ok(s.demandes.some((u) => u.includes(`/${d.getFullYear()}/communes/`)), `millésime ${d.getFullYear()} lu`);
    assert.equal(r.etude.perimetre.jusquau, r.etude.sources[0].donneesJusquau, 'la période finit à la dernière date des données');
    assert.equal(r.stats.price_median_eur_m2, r.etude.reference.ancien.mediane);
  } finally { definirFetchPourTests(null); }
});
