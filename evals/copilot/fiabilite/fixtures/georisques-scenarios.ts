// evals/copilot/fiabilite/fixtures/georisques-scenarios.ts — BANC-FIABILITE-1 (07/12/2026)
// Jeux de réponses Géorisques pour rejouer risk-study-v1 et ppr-detail-v1 HORS LIGNE.
// RÉEL : corps des fixtures déjà versionnées (journaux RISQUES-3, RISQUES-4, URBA-3), importées telles quelles.
// SYNTHÉTIQUE : corps fabriqués pour le banc (ICPE, SIS, cavités, mouvements, CatNat d'Ascain…), marqués dans `origine`.
import * as R4 from '../../../../supabase/functions/_shared/georisques/fixtures/reel-risques4-20261204.ts';
import { GASPAR_PPRN_POINT_ASCAIN } from '../../../../supabase/functions/_shared/urbanisme/fixtures/reel-urba3-20261202.ts';
import type { Route } from './faux-reseau.ts';

const G = 'georisques\\.gouv\\.fr/api/v1/';
const vide = (cle: 'data' | 'content') => (cle === 'data' ? { results: 0, page: 1, total_pages: 0, data: [] } : { totalElements: 0, totalPages: 0, pageNumber: 0, pageSize: 50, content: [] });
const r = (motif: string, corps: unknown, origine: Route['origine'], status = 200, note?: string): Route => ({ motif: new RegExp(motif), corps, origine, status, note });

/** Géocodage : geo.api.gouv.fr et la BAN répondent 503 (cas le plus fréquent en production : geo.api injoignable depuis Supabase). */
const GEO_INJOIGNABLE: Route[] = [
  r('geo\\.api\\.gouv\\.fr', 'Service Unavailable', 'synthetique', 503, 'geo.api injoignable (constat récurrent de risk-study-v1, v1.0.3)'),
  r('api-adresse\\.data\\.gouv\\.fr', 'Service Unavailable', 'synthetique', 503),
];

/** Couches au point communes (SYNTHÉTIQUES) : listes vides valides = « aucune » mesurée. */
function couchesAuPointVides(): Route[] {
  return [
    r(`${G}installations_classees`, vide('data'), 'synthetique'),
    r(`${G}ssp/conclusions_sis`, vide('data'), 'synthetique'),
    r(`${G}cavites`, vide('data'), 'synthetique'),
    r(`${G}mvt`, vide('data'), 'synthetique'),
  ];
}

/** Paris 16e, 29 avenue Georges Mandel (IDU 75116000DT0032), point 48.8638, 2.2797 — appels réels du 03 et 04/12. */
export const PARIS_MANDEL = { lat: 48.8638, lon: 2.2797, code_insee: '75116', idu: '75116000DT0032', adresse: '29 avenue Georges Mandel, 75016 Paris' };
export function routesParisMandel(o: { rgaStatus?: 200 | 204 } = {}): Route[] {
  return [
    ...GEO_INJOIGNABLE,
    r(`${G}gaspar/catnat\\?code_insee=75116`, R4.CATNAT_75116, 'reel'),
    r(`${G}gaspar/catnat\\?code_insee=75056`, R4.CATNAT_75056_P1, 'reel', 200, 'page 1 d\'un appel à page_size=10 (10 arrêtés sur 20)'),
    r(`${G}gaspar/pprn\\?codeInsee=75116`, R4.PPRN_75116, 'reel'),
    r(`${G}gaspar/pprn\\?codeInsee=75056`, R4.PPRN_75056, 'reel'),
    r(`${G}gaspar/pprn\\?latitude=`, R4.PPRN_POINT_PARIS_MANDEL, 'reel'),
    r(`${G}gaspar/ppr[tm]\\?`, vide('content'), 'synthetique', 200, 'PPRT / PPRM de Paris non relevés le 04/12 : listes vides'),
    r(`${G}gaspar/risques\\?code_insee=75116`, R4.RISQUES_75116, 'reel'),
    r(`${G}gaspar/risques\\?code_insee=75056`, R4.RISQUES_75056, 'reel'),
    r(`${G}radon\\?code_insee=75116`, R4.RADON_75116, 'reel'),
    r(`${G}radon\\?code_insee=75056`, R4.RADON_75056, 'reel'),
    r(`${G}zonage_sismique\\?code_insee=75116`, R4.SISMIQUE_75116, 'reel'),
    r(`${G}zonage_sismique\\?code_insee=75056`, R4.SISMIQUE_75056, 'reel'),
    // RISQUES-3 : /rga renvoie un CORPS VIDE hors zone d'exposition (Paris 16e, 03/12). Statut exact (200 ou 204) non confirmé.
    r(`${G}rga\\?`, '', 'reel', o.rgaStatus ?? 200, 'corps vide constaté le 03/12 (statut 200 ou 204 à confirmer)'),
    ...couchesAuPointVides(),
  ];
}

/** Ascain AI 0001 (64065), centre cadastral 43.34837, -1.62147 — PPR réels du 04/12, argiles réelles du 03/12. */
export const ASCAIN_AI0001 = { lat: 43.34837, lon: -1.62147, code_insee: '64065', idu: '64065000AI0001' };
export function routesAscain(o: { pointAP0350?: boolean } = {}): Route[] {
  return [
    ...GEO_INJOIGNABLE,
    r(`${G}gaspar/catnat\\?code_insee=64065`, { results: 2, page: 1, total_pages: 1, data: [
      { code_national_catnat: 'SYNTH0001', date_debut_evt: '01/01/2000', date_fin_evt: '02/01/2000', date_publication_jo: '01/03/2000', libelle_risque_jo: 'Inondations et/ou Coulées de Boue', code_insee: '64065' },
      { code_national_catnat: 'SYNTH0002', date_debut_evt: '01/01/2010', date_fin_evt: '02/01/2010', date_publication_jo: '01/03/2010', libelle_risque_jo: 'Inondations et/ou Coulées de Boue', code_insee: '64065' },
    ] }, 'synthetique', 200, 'CatNat d\'Ascain FICTIFS (non relevés)'),
    r(`${G}gaspar/pprn\\?codeInsee=64065`, R4.PPRN_64065, 'reel'),
    r(`${G}gaspar/pprn\\?latitude=`, o.pointAP0350 ? GASPAR_PPRN_POINT_ASCAIN : R4.PPRN_POINT_ASCAIN_AI0001, 'reel'),
    r(`${G}gaspar/ppr[tm]\\?`, vide('content'), 'synthetique'),
    r(`${G}gaspar/ppr[nmt]/[A-Z0-9]+`, '', 'synthetique', 404, 'fiches détaillées non relevées'),
    r(`${G}gaspar/risques\\?`, vide('data'), 'synthetique'),
    r(`${G}radon\\?code_insee=64065`, { results: 1, page: 1, total_pages: 1, data: [{ classe_potentiel: '1', code_insee: '64065' }] }, 'synthetique', 200, 'catégorie 1 relevée le 02/12 (URBA-2), corps reconstitué'),
    r(`${G}zonage_sismique\\?code_insee=64065`, { results: 1, page: 1, total_pages: 1, data: [{ code_insee: '64065', code_zone: '3', zone_sismicite: '3 - MODEREE' }] }, 'synthetique', 200, 'zone 3 relevée le 02/12 (URBA-2), corps reconstitué'),
    r(`${G}rga\\?`, { codeExposition: '2', exposition: 'Exposition moyenne' }, 'reel'),
    ...couchesAuPointVides(),
  ];
}

/** Montreuil (93048) : argiles « Exposition forte » (réel, 03/12) ; le reste synthétique. */
export const MONTREUIL = { lat: 48.86, lon: 2.44, code_insee: '93048' };
export function routesMontreuil(): Route[] {
  return [
    ...GEO_INJOIGNABLE,
    r(`${G}gaspar/catnat\\?`, vide('data'), 'synthetique'),
    r(`${G}gaspar/ppr[nmt]\\?`, vide('content'), 'synthetique'),
    r(`${G}radon\\?`, { results: 1, data: [{ classe_potentiel: '1', code_insee: '93048' }] }, 'synthetique'),
    r(`${G}zonage_sismique\\?`, { results: 1, data: [{ code_insee: '93048', code_zone: '1', zone_sismicite: '1 - TRES FAIBLE' }] }, 'synthetique'),
    r(`${G}rga\\?`, { codeExposition: '3', exposition: 'Exposition forte' }, 'reel'),
    ...couchesAuPointVides(),
  ];
}

/** Lyon 3e (69383) : indexation constatée le 04/12 (CatNat 0 sur 69383, 24 sur 69123 ; sismique 0 sur 69383, zone 2 sur 69123) ; corps SYNTHÉTIQUES. */
export const LYON_3E = { lat: 45.7597, lon: 4.8422, code_insee: '69383' };
export function routesLyon3e(): Route[] {
  const evt = (i: number) => ({ code_national_catnat: `SYNTH-LY${i}`, date_debut_evt: '01/05/2008', date_fin_evt: '02/05/2008', date_publication_jo: '01/08/2008', libelle_risque_jo: 'Inondations et/ou Coulées de Boue', code_insee: '69123' });
  return [
    ...GEO_INJOIGNABLE,
    r(`${G}gaspar/catnat\\?code_insee=69383`, vide('data'), 'synthetique'),
    r(`${G}gaspar/catnat\\?code_insee=69123`, { results: 3, page: 1, total_pages: 1, data: [evt(1), evt(2), evt(3)] }, 'synthetique', 200, '3 arrêtés FICTIFS (24 réels relevés le 04/12)'),
    r(`${G}gaspar/pprn\\?codeInsee=69383`, vide('content'), 'synthetique'),
    r(`${G}gaspar/pprn\\?codeInsee=69123`, { totalElements: 1, content: [{ idGaspar: '69DDT-SYNTH', libPpr: 'PPRNi Rhône-Saône (FICTIF)', modeleProcedure: 'PPRN-I', etatRevision: false, dateModification: '01/01/2020' }] }, 'synthetique'),
    r(`${G}gaspar/pprn\\?latitude=`, vide('content'), 'synthetique'),
    r(`${G}gaspar/ppr[tm]\\?`, vide('content'), 'synthetique'),
    r(`${G}radon\\?code_insee=69383`, { results: 1, data: [{ classe_potentiel: '1', code_insee: '69383' }] }, 'synthetique'),
    r(`${G}radon\\?code_insee=69123`, vide('data'), 'synthetique'),
    r(`${G}zonage_sismique\\?code_insee=69383`, vide('data'), 'synthetique'),
    r(`${G}zonage_sismique\\?code_insee=69123`, { results: 1, data: [{ code_insee: '69123', code_zone: '2', zone_sismicite: '2 - FAIBLE' }] }, 'synthetique'),
    r(`${G}rga\\?`, { codeExposition: '1', exposition: 'Exposition faible' }, 'synthetique'),
    ...couchesAuPointVides(),
  ];
}

/** Panne totale de Géorisques (502 partout) — SYNTHÉTIQUE. */
export function routesPanneTotale(): Route[] {
  return [...GEO_INJOIGNABLE, r(G, '<html>Bad Gateway</html>', 'synthetique', 502)];
}

/** Toutes les couches « au point » répondent un corps vide (comme /rga à Paris) — SYNTHÉTIQUE, pour vérifier « non disponible ». */
export function routesParisCouchesMuettes(): Route[] {
  const base = routesParisMandel().filter((x) => !/installations_classees|ssp|cavites|mvt/.test(x.motif.source));
  return [...base,
    r(`${G}installations_classees`, '', 'synthetique'), r(`${G}ssp/conclusions_sis`, '', 'synthetique'),
    r(`${G}cavites`, '', 'synthetique'), r(`${G}mvt`, '', 'synthetique')];
}

/** INTEGRATION-13 — commune SANS PPRI mais AVEC arrêtés CatNat inondation : Montreuil, 4 arrêtés FICTIFS, aucun PPR. SYNTHÉTIQUE. */
export function routesMontreuilCatnatSansPpri(): Route[] {
  const evt = (i: number) => ({ code_national_catnat: `SYNTH-MT${i}`, date_debut_evt: '01/06/2016', date_fin_evt: '05/06/2016', date_publication_jo: '01/08/2016', libelle_risque_jo: 'Inondations et/ou Coulées de Boue', code_insee: '93048' });
  return [
    r(`${G}gaspar/catnat\\?`, { results: 4, page: 1, total_pages: 1, data: [evt(1), evt(2), evt(3), evt(4)] }, 'synthetique', 200, '4 arrêtés inondation FICTIFS, aucun PPR (commune sans PPRI)'),
    ...routesMontreuil().filter((x) => !/gaspar\/catnat/.test(x.motif.source)),
  ];
}
