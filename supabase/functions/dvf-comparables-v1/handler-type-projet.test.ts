// supabase/functions/dvf-comparables-v1/handler-type-projet.test.ts — MARCHE-TYPE-1
// Entrée facultative `type_projet` : référence de prix = type du projet (sans filtre dur), absente → inchangé.
// SANS réseau : même faux serveur geo-dvf que handler.test.ts (jeu FICTIF _shared/marche/__fixtures__/dvf-fictif.ts).
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- lecture libre des sorties dans les assertions */
// deno-lint-ignore-file no-explicit-any
import test from 'node:test';
import assert from 'node:assert/strict';
import { definirFetchPourTests, getDvfComparables, typeProjetDvf } from './handler.ts';
import { GRANDE_VILLE_FICTIVE, grandeVilleFictive } from '../_shared/marche/__fixtures__/dvf-fictif.ts';
import type { LigneDvf } from '../_shared/marche/etudeMarche.ts';

const COLONNES = ['id_mutation', 'date_mutation', 'numero_disposition', 'nature_mutation', 'valeur_fonciere', 'adresse_numero', 'adresse_suffixe',
  'adresse_nom_voie', 'code_postal', 'code_commune', 'nom_commune', 'code_departement', 'id_parcelle', 'lot1_numero', 'type_local',
  'surface_reelle_bati', 'nombre_pieces_principales', 'longitude', 'latitude'];
const csv = (lignes: readonly LigneDvf[]) => [COLONNES.join(','), ...lignes.map((l) => COLONNES.map((c) => String(l[c] ?? '')).join(','))].join('\n') + '\n';
const fauxServeur = (lignes: readonly LigneDvf[]) => ((entree: string | URL | Request) => {
  const url = String(entree instanceof Request ? entree.url : entree);
  const m = url.match(/geo-dvf\/latest\/csv\/(\d{4})\/communes\/\d+\/(\d+)\.csv$/);
  if (m) {
    const l = lignes.filter((x) => String(x.date_mutation).startsWith(m[1]) && x.code_commune === m[2]);
    return Promise.resolve(l.length ? new Response(csv(l), { status: 200 }) : new Response('', { status: 404 }));
  }
  return Promise.resolve(new Response('{}', { status: 404 }));
}) as typeof fetch;

const c = GRANDE_VILLE_FICTIVE;
const appel = async (o: Record<string, unknown>) => {
  definirFetchPourTests(fauxServeur(grandeVilleFictive()));
  try { return await getDvfComparables({ commune_insee: c.insee, lat: c.lat, lon: c.lon, radius_km: 1, horizon_months: 24, ...o }) as Record<string, any>; }
  finally { definirFetchPourTests(null); }
};

test('typeProjetDvf : seules collectif / individuel agissent', () => {
  assert.equal(typeProjetDvf('collectif'), 'collectif');
  assert.equal(typeProjetDvf('individuel'), 'individuel');
  for (const v of [undefined, null, 'mixte', 'Maison', 'bureaux']) assert.equal(typeProjetDvf(v), null);
});

test('type_projet individuel : référence = maisons (choix type_projet), stats et comps = ancien des maisons, autre type conservé', async () => {
  const sans = await appel({});
  const r = await appel({ type_projet: 'individuel' });
  assert.equal(r.status, 'ok');
  assert.equal(r.params.type_projet, 'individuel');
  assert.equal(r.etude.reference.choix, 'type_projet');
  assert.equal(r.etude.reference.type, 'Maison');
  assert.equal(r.stats.transactions_count, r.etude.parType.ancien.Maison.transactions);
  assert.equal(r.stats.price_median_eur_m2, r.etude.parType.ancien.Maison.mediane);
  assert.ok(r.comps.every((x: any) => x.type_local === 'Maison'));
  // Pas de filtre dur : les appartements restent dans l'étude (élargissement par type possible côté chat).
  assert.ok(r.etude.parType.neuf.Appartement.transactions > 0);
  assert.equal(sans.etude.reference.choix, 'majoritaire');
});

test('sans type_projet (ou valeur inconnue) : sortie identique à avant', async () => {
  const sans = await appel({});
  const inconnu = await appel({ type_projet: 'bureaux' });
  assert.equal('type_projet' in sans.params, false);
  assert.deepEqual(inconnu, sans);
});
