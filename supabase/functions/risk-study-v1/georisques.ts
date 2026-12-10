// supabase/functions/risk-study-v1/georisques.ts
// =============================================================
// RISQUES-2 (03/12/2026) — points d'accès Géorisques v1 de risk-study-v1 (outil get_risks_georisques du chat) et
// lecture de leurs réponses. Module PUR (aucun réseau).
// Constat en production (02/12, Ascain AI 0001) : argiles « non renvoyées », cavités / mouvements « couverture en
// erreur », PPR et SIS absents. Cause (journal URBA-3, § 3) : /api/v1/gaspar/ppr, /api/v1/sis et /api/v1/argiles
// n'existent plus ; les recherches spatiales se font par point + rayon (latlon=lon,lat&rayon=m), pas par bbox.
// Remplaçants, les mêmes que risques-v1/logique.ts (vérifiés par appels réels le 02/12) :
//   PPR : /gaspar/pprn|pprt|pprm?codeInsee= (pages à partir de 1) ; SIS : /ssp/conclusions_sis?latlon&rayon ;
//   argiles : /rga?latlon ; cavités, mouvements de terrain, ICPE : ?latlon&rayon.
// =============================================================
import { FAMILLES_PPR, urlPprCommune, type FamillePpr } from '../ppr-detail-v1/logique.ts';
import { phraseNonDisponible, type LectureGeorisques, type MotifIndisponible } from '../_shared/georisques/lecture.ts';
import { communeDeArrondissement } from '../_shared/georisques/insee.ts';

export const BASE_V1 = 'https://georisques.gouv.fr/api/v1';
const latlon = (lat: number, lon: number) => `${lon},${lat}`;
const rayonM = (km: number) => Math.max(1, Math.min(10_000, Math.round(km * 1000)));

export const urlsRiskStudy = {
  ppr: (insee: string, pageSize = 50) => FAMILLES_PPR.map((f) => ({ famille: f, url: urlPprCommune(f, insee, pageSize) })),
  sis: (lat: number, lon: number, rayonKm = 1, pageSize = 50) => `${BASE_V1}/ssp/conclusions_sis?latlon=${latlon(lat, lon)}&rayon=${rayonM(rayonKm)}&page=1&page_size=${pageSize}`,
  rga: (lat: number, lon: number) => `${BASE_V1}/rga?latlon=${latlon(lat, lon)}`,
  cavites: (lat: number, lon: number, rayonKm: number, pageSize: number) => `${BASE_V1}/cavites?latlon=${latlon(lat, lon)}&rayon=${rayonM(rayonKm)}&page=1&page_size=${pageSize}`,
  mvt: (lat: number, lon: number, rayonKm: number, pageSize: number) => `${BASE_V1}/mvt?latlon=${latlon(lat, lon)}&rayon=${rayonM(rayonKm)}&page=1&page_size=${pageSize}`,
  icpe: (lat: number, lon: number, rayonKm: number, pageSize: number) => `${BASE_V1}/installations_classees?latlon=${latlon(lat, lon)}&rayon=${rayonM(rayonKm)}&page=1&page_size=${pageSize}`,
};

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === 'object' && !Array.isArray(v) ? v as Json : {});
const txt = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);

/** Liste d'une réponse v1 : `data` (SSP, ICPE, cavités…), `content` (GASPAR) ou tableau nu. */
export function listeV1(json: unknown): Json[] {
  if (Array.isArray(json)) return json.map(obj);
  const o = obj(json);
  for (const k of ['data', 'content', 'features']) if (Array.isArray(o[k])) return (o[k] as unknown[]).map(obj);
  return [];
}

/** PPR GASPAR (une réponse par famille, null si en échec) → liste au format historique de risk-study-v1. */
export function pprDepuisGaspar(reponses: ReadonlyArray<{ famille: FamillePpr; json: unknown | null }>): { ok: boolean; liste: Array<{ code: string; libelle: string; etat: string; famille: FamillePpr; modele: string | null }> } {
  const ok = reponses.some((r) => r.json != null);
  const vus = new Set<string>();
  // RISQUES-4 : `modele` (modeleProcedure GASPAR, ex. « PPRN-I ») est conservé : `etat` le remplaçait par « révision en
  // cours » et le PPRI de Paris (« PPRi de Paris - Révision », 75DGPR20130001) n'était plus reconnu comme inondation.
  const liste: Array<{ code: string; libelle: string; etat: string; famille: FamillePpr; modele: string | null }> = [];
  for (const r of reponses) {
    for (const p of listeV1(r.json)) {
      const code = txt(p.idGaspar) ?? txt(p.id_gaspar) ?? '';
      if (code && vus.has(code)) continue;
      if (code) vus.add(code);
      liste.push({
        code, famille: r.famille,
        libelle: txt(p.libPpr) ?? txt(p.libelle) ?? `${r.famille.toUpperCase()} (sans libellé)`,
        etat: p.etatRevision === true ? 'révision en cours' : txt(p.modeleProcedure) ?? txt(p.etat) ?? '',
        modele: txt(p.modeleProcedure),
      });
    }
  }
  return { ok, liste };
}

/** Aléa retrait-gonflement des argiles (/rga) : réponse objet ou liste, libellé dans l'un des champs connus. */
export function alea_rga(json: unknown): string | null {
  const candidats = [json, ...listeV1(json)].map(obj);
  for (const c of candidats) {
    for (const k of ['exposition', 'niveau_alea', 'niveauAlea', 'alea', 'niveau', 'libelle', 'classe']) {
      const v = c[k];
      if (typeof v === 'string' && v.trim()) return v.trim();
      if (typeof v === 'number' && Number.isFinite(v)) return String(v);
    }
  }
  return null;
}

// =============================================================
// RISQUES-3 (03/12/2026) — argiles lues depuis une lecture DÉFENSIVE (_shared/georisques/lecture.ts).
// /rga répond {"codeExposition":"2","exposition":"Exposition moyenne"} (Ascain, 02-03/12) ou un corps VIDE (Paris 16e,
// 03/12 : « Unexpected end of JSON input » en production). Corps vide, 204, 404, HTML, réseau : NON DISPONIBLE.
// Jamais « nul » sans un libellé explicite de Géorisques.
// =============================================================
export type NiveauArgiles = 'fort' | 'moyen' | 'faible' | 'nul' | 'inconnu';
export interface ArgilesLues {
  niveau_alea: string | null;
  code_exposition: string | null;
  risk_level: NiveauArgiles;
  coverage: 'ok' | 'no_data' | 'error';
  disponible: boolean;
  motif_indisponible: MotifIndisponible | 'sans_libelle' | null;
  detail: string;
}

export function niveauArgiles(libelle: string): NiveauArgiles {
  const n = libelle.toLowerCase();
  if (n.includes('fort')) return 'fort';
  if (n.includes('moyen')) return 'moyen';
  if (n.includes('faible')) return 'faible';
  if (n.includes('nul') || n.includes('a priori')) return 'nul';
  return 'inconnu';
}

export function argilesDepuisLecture(l: LectureGeorisques): ArgilesLues {
  if (!l.ok) {
    return {
      niveau_alea: null, code_exposition: null, risk_level: 'inconnu',
      coverage: l.motif === 'vide' ? 'no_data' : 'error',
      disponible: false, motif_indisponible: l.motif,
      detail: phraseNonDisponible(l, 'Aléa retrait-gonflement des argiles'),
    };
  }
  const niveau = alea_rga(l.json);
  if (!niveau) {
    return {
      niveau_alea: null, code_exposition: null, risk_level: 'inconnu', coverage: 'no_data',
      disponible: false, motif_indisponible: 'sans_libelle',
      detail: 'Aléa retrait-gonflement des argiles : non disponible (réponse Géorisques sans classe d’exposition) — à vérifier, ce n’est pas une absence de risque.',
    };
  }
  const o = (l.json && typeof l.json === 'object' && !Array.isArray(l.json)) ? l.json as Record<string, unknown> : {};
  const code = o.codeExposition ?? o.code_exposition;
  return {
    niveau_alea: niveau,
    code_exposition: typeof code === 'string' || typeof code === 'number' ? String(code) : null,
    risk_level: niveauArgiles(niveau), coverage: 'ok', disponible: true, motif_indisponible: null,
    detail: `Aléa retrait-gonflement des argiles : ${niveau}.`,
  };
}

// =============================================================
// RISQUES-4 (04/12/2026) — inondation lue sur GASPAR (commune) + recherche AU POINT du PPRN.
// Constat (Paris 16e) : « aucun PPRI, niveau nul » parce que (1) GASPAR était interrogé avec l'arrondissement 75116
// (0 résultat ; la commune 75056 a 20 arrêtés CatNat et le « PPRi de Paris - Révision ») et (2) le PPRI n'était reconnu
// que par « inondation » dans le libellé ou « ppri » dans l'identifiant GASPAR : « PPRi de Paris - Révision » /
// 75DGPR20130001 n'y répondait pas. Le modèle de procédure GASPAR (« PPRN-I ») fait foi.
// La recherche au point (périmètres numérisés) dit si le PPRI couvre le point ; un PPRI de la commune non retourné
// au point n'est PAS « hors zone » prouvé : il n'aggrave simplement pas le niveau.
// =============================================================
export type NiveauInondation = 'fort' | 'moyen' | 'faible' | 'nul' | 'inconnu';

/** PPR d'inondation : modèle « PPRN-I » (ou « PPRi » / « inondation » dans le libellé). */
export function estPprInondation(p: { libelle?: string | null; code?: string | null; modele?: string | null }): boolean {
  return /^PPRN-I\b/i.test(p.modele ?? '') || /\bppri\b|inondation/i.test(p.libelle ?? '') || /ppri/i.test(p.code ?? '');
}

/** Réponse GASPAR pprn AU POINT → le PPRI est-il retourné ? null = recherche non faite ou sans réponse. */
export function ppriAuPoint(json: unknown | null | undefined): boolean | null {
  if (json == null) return null;
  const l = listeV1(json);
  const o = obj(json);
  if (!l.length && !Array.isArray(o.content) && !Array.isArray(o.data) && !Array.isArray(json)) return null;
  return l.some((p) => estPprInondation({ libelle: txt(p.libPpr), code: txt(p.idGaspar), modele: txt(p.modeleProcedure) }));
}

export interface InondationEvaluee {
  zone_inondable: boolean | null;
  type_zone: string | null;
  ppri: boolean | null;
  ppri_au_point: boolean | null;
  nb_arretes_inondation: number;
  risk_level: NiveauInondation;
  detail: string;
}

export function evaluerInondation(p: {
  coverage: 'ok' | 'partial' | 'no_data' | 'error';
  ppr_list: ReadonlyArray<{ libelle?: string | null; code?: string | null; modele?: string | null }>;
  catnat_events: ReadonlyArray<{ libelle_risque?: string | null }>;
  ppri_au_point?: boolean | null;
  code_insee_interroge?: string | null;
}): InondationEvaluee {
  if (p.coverage === 'error' || p.coverage === 'no_data') {
    return { zone_inondable: null, type_zone: null, ppri: null, ppri_au_point: null, nb_arretes_inondation: 0, risk_level: 'inconnu', detail: 'Inondation : non disponible (GASPAR n’a pas répondu) — à vérifier, ce n’est pas une absence de risque.' };
  }
  const ppri = p.ppr_list.some(estPprInondation);
  const auPoint = p.ppri_au_point ?? null;
  const n = p.catnat_events.filter((e) => /inondation/i.test(e.libelle_risque ?? '')).length;
  // Le PPRI n'aggrave le niveau que s'il couvre le point, ou si le point n'a pas pu être testé.
  const ppriRetenu = ppri && auPoint !== false;
  let risk: NiveauInondation;
  if (ppriRetenu && n > 5) risk = 'fort';
  else if (ppriRetenu || n > 3) risk = 'moyen';
  else if (n > 0) risk = 'faible';
  else risk = ppri ? 'faible' : 'nul';
  const commune = p.code_insee_interroge ? ` (commune ${p.code_insee_interroge})` : '';
  const morceaux: string[] = [];
  if (ppri) {
    morceaux.push(auPoint === true ? 'PPRI approuvé ou en révision sur la commune, retourné par la recherche au point (périmètre numérisé)'
      : auPoint === false ? 'PPRI sur la commune, NON retourné par la recherche au point (périmètre numérisé) — à vérifier sur la carte du PPRI, ce n’est pas une exclusion certaine'
      : 'PPRI sur la commune (point non testé)');
  } else morceaux.push('aucun PPR inondation recensé dans GASPAR pour la commune');
  morceaux.push(`${n} arrêté(s) CatNat inondation${commune}`);
  return {
    zone_inondable: ppri || n > 0,
    type_zone: n > 0 ? 'Zone historiquement inondée' : null,
    ppri, ppri_au_point: auPoint, nb_arretes_inondation: n,
    risk_level: risk,
    detail: `Inondation : ${morceaux.join(' ; ')}.`,
  };
}

// =============================================================
// GEORISQUES-VARIABILITE-1 (10/12/2026) — même question, deux réponses (Paris 16e, 75116000DT0032).
// 09/12 : geo.api a résolu 75116 → séisme zone 1, radon classe 1. 10/12 : « geo.api INSEE 75116 injoignable,
// tentative reverse » → le reverse rend la COMMUNE 75056 → radon et zonage sismique vides (indexés à
// l'arrondissement, cf. _shared/georisques/insee.ts) → « non disponibles ». Et le PPRN interrogé AU POINT
// (« R111.3 - Anciennes carrières ») n'était lu que pour le drapeau PPRI : le signal disparaissait dès que le
// modèle n'appelait pas get_ppr_detail.
// =============================================================

export interface CommuneRisques { code_insee: string; nom: string; departement: string; region: string; population: number | null }

const INSEE_VALIDE = /^(?:\d{5}|2[AB]\d{3})$/;

/**
 * Commune retenue pour l'étude. Le code INSEE TRANSMIS (vérifié par l'appelant, ex. 75116) fait foi : geo.api
 * (`parInsee`) ne sert qu'à l'enrichir, le reverse (`parPoint`) n'en emprunte que le nom et la région, et seulement
 * s'il tombe dans la même commune (ou la commune globale de l'arrondissement). Sans code transmis : le reverse.
 */
export function communeRetenue(inseePayload: string | null | undefined, parInsee: CommuneRisques | null, parPoint: CommuneRisques | null): CommuneRisques | null {
  const code = typeof inseePayload === 'string' ? inseePayload.trim().toUpperCase() : '';
  if (!INSEE_VALIDE.test(code)) return parInsee ?? parPoint ?? null;
  if (parInsee) return parInsee;
  const minimal: CommuneRisques = { code_insee: code, nom: code, departement: code.substring(0, 2), region: '', population: null };
  if (!parPoint) return minimal;
  if (parPoint.code_insee === code) return { ...parPoint, code_insee: code };
  if (parPoint.code_insee === communeDeArrondissement(code)) {
    return { ...minimal, nom: `${parPoint.nom} (arrondissement ${code})`, region: parPoint.region };
  }
  return minimal;
}

export interface PprAuPoint { id_gaspar: string | null; libelle: string; modele: string | null; inondation: boolean }

/** Réponse GASPAR pprn AU POINT → PPR retournés (tous, pas seulement le PPRI). null = recherche non faite / sans réponse. */
export function pprAuPoint(json: unknown | null | undefined): PprAuPoint[] | null {
  if (json == null) return null;
  const o = obj(json);
  if (!Array.isArray(o.content) && !Array.isArray(o.data) && !Array.isArray(json)) return null;
  return listeV1(json).map((p) => {
    const libelle = txt(p.libPpr) ?? txt(p.libelle) ?? 'PPR (sans libellé)';
    const id = txt(p.idGaspar) ?? txt(p.id_gaspar);
    const modele = txt(p.modeleProcedure);
    return { id_gaspar: id, libelle, modele, inondation: estPprInondation({ libelle, code: id, modele }) };
  });
}

const familleRisque = (modele: string | null) =>
  /Mvt/i.test(modele ?? '') ? 'Mouvement de terrain' : /^PPRN-I\b/i.test(modele ?? '') ? 'Inondation' : modele ?? 'PPR';

/**
 * Constats « PPR au point » (hors PPRI, déjà dit par l'insight inondation). `pointSurParcelle` faux (point = centre de
 * la commune, ou aucun point) → rien : un test au centre de la commune ne dit rien de la parcelle. Recherche au point
 * muette avec des PPR connus sur la commune → « non disponible », PPR nommés (jamais « aucun PPR », jamais « hors zone »).
 */
export function insightsPprAuPoint(p: {
  auPoint: PprAuPoint[] | null;
  pprCommune: ReadonlyArray<{ code?: string | null; libelle: string; modele?: string | null }>;
  pointTeste: boolean;
  pointSurParcelle: boolean;
  /** Libellé du point testé (défaut : centre de la parcelle, point transmis par le chat). */
  libellePoint?: string;
}): Array<{ type: 'warning' | 'info'; category: string; message: string }> {
  if (!p.pointTeste || !p.pointSurParcelle) return [];
  const noms = (l: ReadonlyArray<{ libelle: string }>) => l.map((x) => x.libelle.trim()).join(' ; ');
  if (p.auPoint == null) {
    if (!p.pprCommune.length) return [];
    return [{ type: 'warning', category: 'reglementation', message:
      `Recherche des PPR au point testé non disponible (Géorisques n’a pas répondu) : ${p.pprCommune.length} PPR sur la commune (${noms(p.pprCommune)}) ` +
      `n’ont pas pu être situés par rapport au point — à vérifier sur leurs cartes de zonage, ce n’est ni une inclusion ni une exclusion.` }];
  }
  const horsPpri = p.auPoint.filter((x) => !x.inondation);
  if (!horsPpri.length) return [];
  const ids = new Set(p.auPoint.map((x) => x.id_gaspar).filter(Boolean));
  const libs = new Set(p.auPoint.map((x) => x.libelle.trim()));
  const nonRetournes = p.pprCommune.filter((x) => !(x.code && ids.has(x.code)) && !libs.has(x.libelle.trim()));
  const liste = horsPpri.map((x) => `« ${x.libelle} » (${familleRisque(x.modele)})`).join(' ; ');
  return [{ type: 'warning', category: horsPpri.some((x) => /Mvt/i.test(x.modele ?? '')) ? 'mouvement_terrain' : 'reglementation', message:
    `Le point testé (${p.libellePoint ?? 'centre de la parcelle'}) est situé dans le périmètre numérisé ${horsPpri.length > 1 ? 'des PPR' : 'du PPR'} ${liste} — ` +
    `le test porte sur un point : ni toute la parcelle, ni la zone réglementaire, à lire dans le PPR avec ses prescriptions.` +
    (nonRetournes.length ? ` Autre(s) PPR de la commune, non retourné(s) au point (à vérifier sur leur carte, pas une exclusion) : ${noms(nonRetournes)}.` : '') }];
}
