// supabase/functions/risques-v1/logique.ts
// =============================================================
// URBA-3 — points d'accès Géorisques de risques-v1 et lecture de leurs réponses. Module PUR (aucun réseau), partagé
// avec le rejeu hors ligne (_shared/urbanisme/rejeu.ts) pour que le rejeu suive le MÊME chemin que la fonction.
//
// Vérifié le 02/12/2026 (OpenAPI publiée : https://georisques.gouv.fr/api/v3/api-docs, et appels réels) :
//   · MORTS (404 « No endpoint ») : /api/v1/ppr, /api/v1/sis, /api/v1/infosols, /api/v1/sites_sols_pollues.
//     En production, risques-v1 renvoyait donc « PPR : missing » et « SIS : missing » pour TOUTES les parcelles.
//   · REMPLAÇANTS v1 (sans jeton) : /api/v1/gaspar/pprn|pprt|pprm (latitude, longitude ou codeInsee ; liste `content`)
//     et /api/v1/ssp/conclusions_sis (latlon, rayon ; { results, data }) — SIS ; /api/v1/ssp/casias (anciens sites,
//     ex-BASIAS) ; /api/v1/ssp (toutes familles). InfoSols n'a pas de point d'accès propre : ses données sont servies
//     par /api/v1/ssp (familles instructions / conclusions_sis / conclusions_sup / casias).
// =============================================================

export const BASE_V1 = 'https://georisques.gouv.fr/api/v1';

import { codeCommune } from '../_shared/georisques/insee.ts';

export function buildV1Endpoints(input: { lat: number; lon: number; commune_insee?: string; radius_m: number }) {
  const { lat, lon, commune_insee, radius_m } = input;
  const latlon = `${lon},${lat}`;
  return {
    radon: commune_insee ? `${BASE_V1}/radon?code_insee=${commune_insee}` : `${BASE_V1}/radon?latlon=${latlon}`,
    zonage_sismique: `${BASE_V1}/zonage_sismique?latlon=${latlon}`,
    rga_candidates: [`${BASE_V1}/rga?latlon=${latlon}`, ...(commune_insee ? [`${BASE_V1}/rga?code_insee=${commune_insee}`] : [])],
    cavites: `${BASE_V1}/cavites?latlon=${latlon}&rayon=${radius_m}`,
    // PPR : recherche AU POINT (périmètres numérisés) dans les trois familles GASPAR ; à la commune en repli.
    ppr_point: (['pprn', 'pprt', 'pprm'] as const).map((f) => `${BASE_V1}/gaspar/${f}?latitude=${lat}&longitude=${lon}&page=1&page_size=50`),
    // RISQUES-4 : GASPAR est rattaché à la COMMUNE (pprn?codeInsee=75116 → 0 ; 75056 → 3, constaté le 04/12).
    ppr_commune: commune_insee ? (['pprn', 'pprt', 'pprm'] as const).map((f) => `${BASE_V1}/gaspar/${f}?codeInsee=${codeCommune(commune_insee) ?? commune_insee}&page=1&page_size=50`) : [],
    icpe: `${BASE_V1}/installations_classees?latlon=${latlon}&rayon=${radius_m}`,
    // SIS : secteurs d'information sur les sols (famille conclusions_sis de l'API SSP).
    sis_candidates: [`${BASE_V1}/ssp/conclusions_sis?latlon=${latlon}&rayon=${radius_m}&page_size=50`],
    casias: `${BASE_V1}/ssp/casias?latlon=${latlon}&rayon=${radius_m}&page_size=1`,
  } as const;
}

type Json = Record<string, unknown>;
const enObjet = (v: unknown): Json => (v && typeof v === 'object' && !Array.isArray(v) ? v as Json : {});

/** Nombre d'éléments : `results` (total SSP) d'abord, puis `totalElements` (GASPAR), puis la longueur de la liste. */
export function mapCount(json: unknown): number {
  if (!json) return 0;
  if (Array.isArray(json)) return json.length;
  const o = enObjet(json);
  const total = Number(o.results ?? o.totalElements ?? NaN);
  if (Number.isFinite(total)) return total;
  for (const k of ['data', 'content', 'features']) if (Array.isArray(o[k])) return (o[k] as unknown[]).length;
  const n = Number(o.count ?? o.total ?? o.nombre ?? 0);
  return Number.isFinite(n) ? n : 0;
}

/** Réponses GASPAR v1 (une par famille, null si en échec) → liste fusionnée `{ content: [...] }`, ou null si toutes en échec. */
export function fusionnerPpr(reponses: ReadonlyArray<unknown>): { content: unknown[] } | null {
  if (reponses.every((r) => r == null)) return null;
  const content: unknown[] = [];
  for (const r of reponses) {
    const o = enObjet(r);
    const l = Array.isArray(o.content) ? o.content : Array.isArray(o.data) ? o.data : [];
    content.push(...l);
  }
  return { content };
}

/** PPR → indicateurs : PPRN (naturel), PPRT (technologique), inondation (modèle PPRN-I, ou libellé « inond », « PPRi »). */
export function mapPprFlags(json: unknown): { pprn?: boolean; pprt?: boolean; inond?: boolean } {
  if (!json) return { pprn: false, pprt: false, inond: false };
  const o = enObjet(json);
  const arr = Array.isArray(json) ? json as unknown[] : Array.isArray(o.content) ? o.content : Array.isArray(o.data) ? o.data : Array.isArray(o.features) ? o.features : null;
  if (!arr) return { pprn: Boolean(o.pprn ?? o.has_pprn ?? false), pprt: Boolean(o.pprt ?? o.has_pprt ?? false), inond: Boolean(o.inondation ?? o.zone_inondable ?? false) };
  const items = arr.map(enObjet);
  const modele = (x: Json) => String(x.modeleProcedure ?? '').toUpperCase();
  const libelle = (x: Json) => `${x.libPpr ?? ''} ${x.nom_ppr ?? ''} ${x.libelle ?? ''}`.toLowerCase();
  const pprt = items.some((x) => modele(x).startsWith('PPRT') || /pprt|technolog/.test(libelle(x)));
  const inond = items.some((x) => modele(x).startsWith('PPRN-I') || /inond|submersion|ppri\b/.test(libelle(x)));
  const pprn = items.some((x) => modele(x).startsWith('PPRN') || modele(x).startsWith('PPRM') || (!modele(x) && !/pprt|technolog/.test(libelle(x))));
  return { pprn, pprt, inond };
}
