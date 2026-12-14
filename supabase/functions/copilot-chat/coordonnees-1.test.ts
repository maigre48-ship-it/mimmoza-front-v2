// supabase/functions/copilot-chat/coordonnees-1.test.ts — COORDONNEES-1 (constats de production du 14/12/2026).
// 1. « Quels commerces et écoles y a-t-il autour du 12 rue de Rivoli, 75004 Paris ? » : adresse résolue (48.85560, 2.35995 ;
//    parcelle 75104000AM0008) mais get_equipements_proches centré sur le centre de Paris (48.8589, 2.347).
// 2. compute_smartscore 29 av. Georges Mandel (75116000DT0032) : centroïde communal envoyé en lat/lon → score à Châtelet.
// Règle : parcelle > adresse géocodée de la conversation > centre de la commune (dernier recours, dit).
// Échoue sur l'ancien code (module point-recherche absent ; BPE et SmartScore reçoivent 48.8589 / 2.347).
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- index.ts est importé dynamiquement, sans types (test) */
import * as na from 'node:assert/strict';
import { executerAvecParcelleReference, pointNonConfirmeDepuisSortie } from './agent/parcelle-reference.ts';
import { choisirPointRecherche, corpsPointSmartScore, phraseCentreCommune } from './agent/point-recherche.ts';
import * as P from '../../../evals/copilot/fiabilite/fixtures/production-0712.ts';

// deno-lint-ignore no-explicit-any
const D = Deno as any;
D.env.set('COPILOT_FN_BPE', 'bpe-proxy');
D.env.set('COPILOT_FN_SMARTSCORE', 'smartscore-enriched-v3');
D.env.set('SUPABASE_URL', 'https://fictif.supabase.co');
D.env.set('SUPABASE_SERVICE_ROLE_KEY', 'cle-fictive');
const servir = D.serve;
D.serve = () => ({ finished: Promise.resolve(), shutdown: async () => {}, ref() {}, unref() {} });
// deno-lint-ignore no-explicit-any
let index: any;
try { index = await import('./index.ts'); } finally { D.serve = servir; }

/** Centre de la commune de Paris selon geo.api (celui de la production : Châtelet). */
const CENTRE_PARIS = { lat: 48.8589, lon: 2.347 };
/** Sortie réelle (réduite) de get_parcelle_depuis_adresse, 14/12 15:13 : 12 rue de Rivoli, 75004 Paris. */
const ADRESSE_RIVOLI = {
  status: 'ok', source: 'Base Adresse Nationale + API Carto cadastre (IGN)',
  data: {
    adresse: { lat: 48.8556, lon: 2.35995, commune: 'Paris', libelle: '12 Rue de Rivoli 75004 Paris', precision: 'housenumber', code_insee: '75104', code_postal: '75004', score_confiance: 96 },
    parcelle: { idu: '75104000AM0008', numero: '0008', prefixe: '000', section: 'AM', code_insee: '75056', contenance_m2: 237 },
    perimetre: 'parcelle_contenant_le_point_adresse',
    a_utiliser_ensuite: { lat: 48.8556, lng: 2.35995, code_insee: '75056', cadastral_ref: '75104000AM0008' },
    unite_fonciere_confirmee: false,
  },
};

const distanceM = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => {
  const R = 6371000, r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};

/** fetch simulé : geo.api (Paris, centre = Châtelet), API Carto (« 0 feature », comme Paris le 07/12), bpe-proxy, smartscore. */
async function avecFetch<T>(f: (corps: Record<string, any[]>) => Promise<T>): Promise<T> {
  const corps: Record<string, any[]> = { bpe: [], smartscore: [] };
  const avant = globalThis.fetch;
  const json = (c: unknown, status = 200) => new Response(JSON.stringify(c), { status, headers: { 'Content-Type': 'application/json' } });
  globalThis.fetch = (async (url: any, init?: any) => {
    const u = String(url?.url ?? url);
    if (u.includes('/functions/v1/bpe-proxy')) {
      corps.bpe.push(JSON.parse(String(init?.body ?? '{}')));
      return json({ success: true, provider: 'bpe_equipements', count: 2, items: [
        { nom: 'École élémentaire', category: 'Enseignement', type_code: 'C108', commune: 'Paris 4e', distance_m: 140 },
        { nom: 'Boulangerie', category: 'Commerces', type_code: 'B203', commune: 'Paris 4e', distance_m: 60 },
      ] });
    }
    if (u.includes('/functions/v1/smartscore-enriched-v3')) {
      corps.smartscore.push(JSON.parse(String(init?.body ?? '{}')));
      return json({ success: true, version: 'v4.7', mode: 'standard', smartscore: 70 });
    }
    if (u.includes('apicarto.ign.fr')) return json({ type: 'FeatureCollection', features: [] });
    if (u.includes('geo.api.gouv.fr')) {
      const paris = { code: '75056', nom: 'Paris', codesPostaux: ['75001', '75004', '75016', '75116'], codeDepartement: '75', population: 2100000,
        centre: { type: 'Point', coordinates: [CENTRE_PARIS.lon, CENTRE_PARIS.lat] } };
      return json(u.includes('/communes?') ? [paris] : paris);
    }
    return json([], 404);
  }) as typeof fetch;
  try { return await f(corps); } finally { globalThis.fetch = avant; }
}

// ── Fonction pure ──────────────────────────────────────────────
Deno.test('COORDONNEES-1 — ordre : coordonnées > centre cadastral > adresse dans la parcelle > point non confirmé (même commune) > centre de la commune', () => {
  const centre = { lat: CENTRE_PARIS.lat, lon: CENTRE_PARIS.lon, nom: 'Paris' };
  const adresse = { idu: '75104000AM0008', lat: 48.8556, lon: 2.35995, adresse: '12 Rue de Rivoli 75004 Paris' };
  na.equal(choisirPointRecherche({ coordonnees: { lat: 1, lon: 2 }, parcelleAdresse: adresse, centreCommune: centre }).origine, 'coordonnees_transmises');
  na.equal(choisirPointRecherche({ coordonnees: { lat: 1, lon: 2, origine: 'parcelle_ouverte' }, centreCommune: centre }).origine, 'parcelle_ouverte');
  na.equal(choisirPointRecherche({ coordonnees: { lat: 1, lon: null }, parcelleCadastre: { lat: 3, lon: 4, idu: 'X' }, parcelleAdresse: adresse, centreCommune: centre }).origine, 'parcelle_cadastre');
  const a = choisirPointRecherche({ parcelleAdresse: adresse, centreCommune: centre });
  na.deepEqual([a.origine, a.precision, a.lat, a.lon], ['adresse_dans_parcelle', 'parcelle', 48.8556, 2.35995]);
  na.match(a.phrase, /point d’adresse « 12 Rue de Rivoli 75004 Paris » \(Base Adresse Nationale\), situé dans la parcelle 75104000AM0008/);
  const voie = pointNonConfirmeDepuisSortie(P.ADRESSE_MONTREUIL, '10');
  const v = choisirPointRecherche({ pointNonConfirme: voie, codeInsee: '93048', centreCommune: centre });
  na.deepEqual([v.origine, v.precision], ['voie_localisee', 'point']);
  na.match(v.phrase, /milieu de la voie/);
  na.equal(choisirPointRecherche({ pointNonConfirme: voie, codeInsee: '92064', centreCommune: centre }).origine, 'centre_commune', 'autre commune : pas la voie');
  const c = choisirPointRecherche({ centreCommune: centre });
  na.deepEqual([c.origine, c.precision, c.lat], ['centre_commune', 'centre_commune', CENTRE_PARIS.lat]);
  na.equal(c.phrase, phraseCentreCommune('Paris'));
  na.match(c.phrase, /centre de la commune \(Paris\).*pas au bien/);
  const rien = choisirPointRecherche({});
  na.deepEqual([rien.lat, rien.lon, rien.origine], [null, null, 'aucun']);
});

Deno.test('COORDONNEES-1 — corps SmartScore : centre de commune MARQUÉ, point précis tel quel', () => {
  na.deepEqual(corpsPointSmartScore(choisirPointRecherche({ centreCommune: { lat: 1, lon: 2 } })), { lat: 1, lon: 2, point_precision: 'centre_commune' });
  na.deepEqual(corpsPointSmartScore(choisirPointRecherche({ parcelleAdresse: { idu: 'X', lat: 3, lon: 4 } })), { lat: 3, lon: 4 });
  na.deepEqual(corpsPointSmartScore(choisirPointRecherche({})), {});
});

// ── Production 1 : équipements autour du 12 rue de Rivoli ──────
Deno.test('COORDONNEES-1 — production Rivoli : bpe-proxy reçoit le point d’adresse (dans 75104000AM0008), pas le centre de Paris, et la sortie le DIT', async () => {
  await avecFetch(async (corps) => {
    const ctx: any = { message_utilisateur: 'Quels commerces et écoles y a-t-il autour du 12 rue de Rivoli, 75004 Paris ?' };
    await executerAvecParcelleReference('get_parcelle_depuis_adresse', { adresse: '12 rue de Rivoli, 75004 Paris' }, ctx, ['adresse'], async () => ADRESSE_RIVOLI);
    // Entrée RÉELLE du modèle (journal du 14/12 15:13:11) : adresse et ville, sans coordonnées.
    const sortie: any = await index.toolEquipementsProches({ address: '12 rue de Rivoli, 75004 Paris', city: 'Paris', rayon_m: 800 }, ctx);
    na.equal(corps.bpe.length, 1);
    na.equal(corps.bpe[0].lat, 48.8556);
    na.equal(corps.bpe[0].lon, 2.35995);
    na.equal(corps.bpe[0].radius_m, 800);
    na.equal(sortie.status, 'ok');
    na.equal(sortie.data.precision, 'parcelle', 'carte : « Parcelle localisée », plus « Centre de commune »');
    na.equal(sortie.data.point_recherche.origine, 'adresse_dans_parcelle');
    na.doesNotMatch(sortie.data.avertissement, /centre de la commune/);
    na.match(sortie.data.avertissement, /12 Rue de Rivoli 75004 Paris.*75104000AM0008/);
    // AVANT : 48.8589 / 2.347, à ~1 km (1 016 m) du point d'adresse.
    na.ok(distanceM({ lat: 48.8556, lon: 2.35995 }, CENTRE_PARIS) > 900);
  });
});

Deno.test('COORDONNEES-1 — équipements sans adresse dans la conversation : centre de la commune, DIT (dernier recours, comportement d’avant)', async () => {
  await avecFetch(async (corps) => {
    const sortie: any = await index.toolEquipementsProches({ commune: 'Paris' }, {});
    na.equal(corps.bpe[0].lat, CENTRE_PARIS.lat);
    na.equal(corps.bpe[0].radius_m, 3000);
    na.equal(sortie.data.precision, 'centre_commune');
    na.equal(sortie.data.point_recherche.origine, 'centre_commune');
    na.match(sortie.data.avertissement, /centre de la commune/);
  });
});

Deno.test('COORDONNEES-1 — équipements : une AUTRE adresse demandée n’hérite pas de la parcelle de Rivoli', async () => {
  await avecFetch(async (corps) => {
    const ctx: any = {};
    await executerAvecParcelleReference('get_parcelle_depuis_adresse', { adresse: '12 rue de Rivoli, 75004 Paris' }, ctx, ['adresse'], async () => ADRESSE_RIVOLI);
    await index.toolEquipementsProches({ address: '40 rue de Rivoli, 75004 Paris', city: 'Paris' }, ctx);
    na.equal(corps.bpe[0].lat, CENTRE_PARIS.lat, 'autre numéro : pas le point du 12');
  });
});

// ── Production 2 : SmartScore 29 avenue Georges Mandel ─────────
Deno.test('COORDONNEES-1 — production Paris 16e : smartscore reçoit le point d’adresse de 75116000DT0032 (centre cadastral introuvable), pas Châtelet', async () => {
  await avecFetch(async (corps) => {
    const ctx: any = {};
    await executerAvecParcelleReference('get_parcelle_depuis_adresse', { adresse: '29 avenue Georges Mandel, 75116 Paris' }, ctx, ['adresse'], async () => P.ADRESSE_PARIS);
    // Entrée RÉELLE du modèle (journal du 14/12 11:21:23).
    const sortie: any = await index.toolSmartScore({ parcel_id: '75116000DT0032', type_local: 'Appartement' }, ctx);
    na.equal(corps.smartscore.length, 1);
    const b = corps.smartscore[0];
    na.equal(b.parcel_id, '75116000DT0032');
    na.equal(b.lat, 48.863185);
    na.equal(b.lon, 2.283408);
    na.equal(b.point_precision, undefined);
    na.equal(sortie.data.point_recherche.origine, 'adresse_dans_parcelle');
    // AVANT : 48.8589 / 2.347 → ~4,7 km de la parcelle.
    const ecart = distanceM({ lat: 48.863185, lon: 2.283408 }, CENTRE_PARIS);
    na.ok(ecart > 4600 && ecart < 4800, String(ecart));
  });
});

Deno.test('COORDONNEES-1 — SmartScore sans point précis : centre de la commune MARQUÉ point_precision=centre_commune (le moteur résout d’abord parcel_id)', async () => {
  await avecFetch(async (corps) => {
    const sortie: any = await index.toolSmartScore({ parcel_id: '75116000DT0032', commune: 'Paris' }, {});
    const b = corps.smartscore[0];
    na.equal(b.point_precision, 'centre_commune');
    na.equal(b.parcel_id, '75116000DT0032');
    na.equal(sortie.data.point_recherche.origine, 'centre_commune');
    na.match(sortie.data.point_recherche.phrase, /centre de la commune/);
  });
});
