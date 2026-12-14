// supabase/functions/dvf-comparables-v1/handler-ventes-recentes.test.ts — DVF-COMPARABLES-2
// De bout en bout, SANS réseau ni base : faux serveur geo-dvf (jeu FICTIF arrêté au 31/12/2025) + faux client de base
// (jeu FICTIF jusqu'au 30/06/2026). Deux blocs distincts, chacun sa source et sa période ; contrat historique intact.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- lecture libre des sorties dans les assertions */
// deno-lint-ignore-file no-explicit-any
import test from 'node:test';
import assert from 'node:assert/strict';
import { definirClientBasePourTests, definirFetchPourTests, getDvfComparables } from './handler.ts';
import { GRANDE_VILLE_FICTIVE, grandeVilleFictive } from '../_shared/marche/__fixtures__/dvf-fictif.ts';
import type { LigneDvf } from '../_shared/marche/etudeMarche.ts';
import { baseDvfFictive, clientBaseFictif } from './__fixtures__/base-dvf-fictive.ts';

const COLONNES = ['id_mutation', 'date_mutation', 'numero_disposition', 'nature_mutation', 'valeur_fonciere', 'adresse_numero', 'adresse_suffixe',
  'adresse_nom_voie', 'code_postal', 'code_commune', 'nom_commune', 'code_departement', 'id_parcelle', 'lot1_numero', 'type_local',
  'surface_reelle_bati', 'nombre_pieces_principales', 'longitude', 'latitude'];
const csv = (lignes: readonly LigneDvf[]) => [COLONNES.join(','), ...lignes.map((l) => COLONNES.map((c) => String(l[c] ?? '')).join(','))].join('\n') + '\n';
/** geo-dvf FICTIF publié jusqu'au 31/12/2025 seulement (comme « latest » le 14/12/2026). */
const geoJusque2025 = () => grandeVilleFictive().filter((l) => String(l.date_mutation) <= '2025-12-31');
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
async function appel(o: Record<string, unknown>, base: ReturnType<typeof clientBaseFictif>['client'] | null) {
  definirFetchPourTests(fauxServeur(geoJusque2025()));
  definirClientBasePourTests(base);
  try { return await getDvfComparables({ commune_insee: c.insee, lat: c.lat, lon: c.lon, radius_km: 1, horizon_months: 24, ...o }) as Record<string, any>; }
  finally { definirFetchPourTests(null); definirClientBasePourTests(undefined); }
}

test('deux blocs distincts : ventes géolocalisées jusqu’à la dernière vente du fichier + ventes plus récentes de la commune', async () => {
  const r = await appel({}, clientBaseFictif(baseDvfFictive()).client);
  assert.equal(r.status, 'ok');
  const fin = r.etude.sources[0].donneesJusquau;
  assert.ok(fin && fin <= '2025-12-31');
  assert.equal(r.ventes_geolocalisees.jusquau, fin);
  assert.match(r.ventes_geolocalisees.libelle, new RegExp(`^Ventes géolocalisées \\(geo-dvf\\) jusqu’au ${fin.slice(8, 10)}/${fin.slice(5, 7)}/${fin.slice(0, 4)} \\(dernière vente du fichier lu\\)$`));
  const b = r.ventes_recentes_commune;
  assert.equal(b.statut, 'ok');
  assert.equal(b.periode.apres_derniere_vente_geolocalisee, fin);
  assert.ok(b.periode.du > fin, 'aucune vente du bloc commune n’est antérieure ou égale à la dernière vente géolocalisée');
  assert.equal(b.periode.au, '2026-06-30');
  assert.equal(b.source.base_a_jour_au, '2026-06-30');
  assert.equal(b.ancien.Appartement.mediane, 4200);
  assert.equal(r.evolution_un_an.source, 'base_mimmoza');
  assert.equal(r.evolution_un_an.pct, 5);
  assert.equal(r.summary, r.etude.synthese);
  assert.doesNotMatch(r.summary, /publication décalée/);
  assert.match(r.summary, /Ventes géolocalisées \(geo-dvf, comparables au rayon\) jusqu’au \d{2}\/\d{2}\/2025 \(dernière vente du fichier\)\. Ventes plus récentes de la commune/);
});

test('contrat historique intact : stats, comps, étude (hors synthèse) identiques avec ou sans base', async () => {
  const avec = await appel({}, clientBaseFictif(baseDvfFictive()).client);
  const sans = await appel({}, null);
  assert.deepEqual(avec.stats, sans.stats);
  assert.deepEqual(avec.comps, sans.comps);
  assert.deepEqual({ ...avec.etude, synthese: '' }, { ...sans.etude, synthese: '' });
  assert.equal(sans.ventes_recentes_commune.statut, 'indisponible');
  assert.match(sans.summary, /Ventes plus récentes de la commune \(base Mimmoza\) : non lues \(base non configurée\)/);
  assert.equal(sans.evolution_un_an?.source ?? 'geo_dvf', 'geo_dvf', 'sans base : évolution geo-dvf (ou aucune)');
});

test('type_projet individuel / type_local : segment demandé = maisons / appartements, choix dit', async () => {
  const ind = await appel({ type_projet: 'individuel' }, clientBaseFictif(baseDvfFictive()).client);
  assert.equal(ind.ventes_recentes_commune.segment_demande.type, 'Maison');
  assert.equal(ind.ventes_recentes_commune.segment_demande.choix, 'type_projet');
  assert.equal(ind.ventes_recentes_commune.evolution.type, 'Maison');
  const app = await appel({ type_local: 'Appartement' }, clientBaseFictif(baseDvfFictive()).client);
  assert.equal(app.ventes_recentes_commune.segment_demande.type, 'Appartement');
  assert.equal(app.ventes_recentes_commune.segment_demande.choix, 'filtre');
});

test('base en panne : réponse ok, bloc « indisponible » avec le motif, aucun chiffre inventé', async () => {
  const r = await appel({}, clientBaseFictif([], { echoue: true }).client);
  assert.equal(r.status, 'ok');
  assert.equal(r.ventes_recentes_commune.statut, 'indisponible');
  assert.match(r.ventes_recentes_commune.motif, /délai dépassé/);
  assert.equal(r.ventes_recentes_commune.ancien.Appartement.mediane, null);
});
