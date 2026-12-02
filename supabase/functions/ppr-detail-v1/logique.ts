// supabase/functions/ppr-detail-v1/logique.ts
// =============================================================
// URBA-3 — Plans de prévention (BD GASPAR) : POINTS D'ACCÈS ACTUELS de l'API Géorisques et normalisation. Module PUR
// (aucun réseau) : utilisé par ppr-detail-v1/index.ts et par le rejeu hors ligne (_shared/urbanisme/rejeu.ts).
//
// Vérifié le 02/12/2026 dans la description OpenAPI publiée par Géorisques (https://georisques.gouv.fr/api/v3/api-docs)
// et par appels réels :
//   · /api/v1/ppr          → 404 « No endpoint GET /api/v1/ppr » (retiré) ;
//   · /api/v2/gaspar/ppr   → 401 « Inscription gratuite obligatoire pour pouvoir accéder aux APIs » (la v2 exige un
//                            jeton) ; la v2 ne publie d'ailleurs que /api/v2/gaspar/pprn|pprt|pprm ;
//   · /api/v1/gaspar/pprn, /pprt, /pprm (SANS jeton) : paramètres codeInsee (un seul code), latitude, longitude, page,
//     page_size ; réponse paginée { totalElements, totalPages, pageNumber, pageSize, content: [ { idGaspar, libPpr,
//     modeleProcedure, libBassinRisques, etatRevision, supExists, zonageReglementaire, departementPilote,
//     dateModification, listePprRevises } ] } ;
//   · /api/v1/gaspar/{pprn|pprt|pprm}/{idGaspar} : même fiche + communes[].aleas[] (datePrescription, dateApprobation,
//     dateAbrog, dateAnnulation, dateDeprescription, sousAlea[]), dates JJ/MM/AAAA.
// La recherche AU POINT (latitude/longitude) ne renvoie que les PPR dont le périmètre numérisé contient le point
// (Ascain : seule la révision du PPRi, le PPR de 1997 n'ayant pas de périmètre numérisé) : un PPR de la commune absent
// de la recherche au point n'est PAS « hors périmètre », il est « non testé ».
// =============================================================

// Correctif MEP-5 (02/12, production) : la page de l'API GASPAR v1 commence à 1 ; « page=0 » est refusé en 400
// (« Le numéro de page et la taille de page doivent être strictement positifs »).
export type FamillePpr = 'pprn' | 'pprt' | 'pprm';
export const FAMILLES_PPR: readonly FamillePpr[] = ['pprn', 'pprt', 'pprm'];
export const BASE_GEORISQUES_V1 = 'https://georisques.gouv.fr/api/v1';

export function urlPprCommune(f: FamillePpr, insee: string, pageSize = 50): string {
  return `${BASE_GEORISQUES_V1}/gaspar/${f}?codeInsee=${encodeURIComponent(insee)}&page=1&page_size=${pageSize}`;
}
export function urlPprPoint(f: FamillePpr, lat: number, lon: number, pageSize = 50): string {
  return `${BASE_GEORISQUES_V1}/gaspar/${f}?latitude=${lat}&longitude=${lon}&page=1&page_size=${pageSize}`;
}
export function urlPprDetail(f: FamillePpr, idGaspar: string): string {
  return `${BASE_GEORISQUES_V1}/gaspar/${f}/${encodeURIComponent(idGaspar)}`;
}

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {});
const txt = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);

/** Liste d'une réponse paginée GASPAR v1 (`content`), tolérante aux anciennes enveloppes (`data`, `results`). */
export function listeGaspar(r: unknown): Record<string, unknown>[] {
  const o = obj(r);
  const l = Array.isArray(o.content) ? o.content : Array.isArray(o.data) ? o.data : Array.isArray(o.results) ? o.results : Array.isArray(r) ? r as unknown[] : [];
  return l.map(obj);
}

/** « 26/03/1997 » → « 1997-03-26 » ; null sinon. */
export function dateIso(v: unknown): string | null {
  const s = txt(v);
  const m = s ? /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s) : null;
  return m ? `${m[3]}-${m[2]}-${m[1]}` : s && /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null;
}

const RISQUE_DU_MODELE: Array<[RegExp, string]> = [
  [/^PPRN-I\b|PPRi\b/i, 'Inondation'], [/^PPRT\b/i, 'Risques technologiques'], [/^PPRM\b/i, 'Risques miniers'],
  [/^PPRN-L\b/i, 'Submersion marine / littoral'], [/^PPRN-Mvt|^PPRN-MT\b/i, 'Mouvement de terrain'], [/^PPRN-IF\b/i, 'Feu de forêt'],
];

export interface PprNormalise {
  nom_ppr: string | null;
  id_gaspar: string | null;
  famille: FamillePpr;
  modele_procedure: string | null;
  risques: string[];
  statut: string | null;
  opposable: boolean;
  date_prescription: string | null;
  date_approbation: string | null;
  date_fin_validite: string | null;
  revision_en_cours: boolean;
  revise: string[];
  vaut_sup: boolean | null;
  zonage_reglementaire_publie: boolean | null;
  date_modification: string | null;
  lien_ppr: string | null;
  parcelle_dans_perimetre: boolean | null;
  recherche_au_point: 'retourne' | 'non_retourne' | 'non_testee';
}

/**
 * Fiche GASPAR v1 (liste ou détail) → item PPR (contrat de sortie de ppr-detail-v1, inchangé : nom_ppr, id_gaspar,
 * risques, statut, opposable, date_approbation, date_fin_validite, parcelle_dans_perimetre ; champs ajoutés).
 * Statut lu dans les dates des aléas de la commune (détail) : « approuvé » seulement si une date d'approbation est
 * publiée sans abrogation, annulation ni déprescription ; sinon « prescrit » si une prescription est publiée.
 */
export function normaliserPprGaspar(it: Record<string, unknown>, famille: FamillePpr, detail?: Record<string, unknown> | null, insee?: string | null): Omit<PprNormalise, 'parcelle_dans_perimetre' | 'recherche_au_point'> {
  const d = detail ? obj(detail) : {};
  const communes = (Array.isArray(d.communes) ? d.communes : []).map(obj);
  const commune = communes.find((c) => insee && txt(c.codeInsee) === insee) ?? communes[0] ?? null;
  const aleas = commune ? (Array.isArray(commune.aleas) ? commune.aleas : []).map(obj) : [];
  const risques = new Set<string>();
  for (const a of aleas) { const l = txt(a.libelle); if (l) risques.add(l); }
  const modele = txt(it.modeleProcedure) ?? txt(d.modeleProcedure);
  if (!risques.size && modele) for (const [re, l] of RISQUE_DU_MODELE) if (re.test(modele)) { risques.add(l); break; }
  if (!risques.size) risques.add(famille === 'pprt' ? 'Risques technologiques' : famille === 'pprm' ? 'Risques miniers' : 'Risques naturels');
  const dates = (k: string) => aleas.map((a) => dateIso(a[k])).filter((x): x is string => !!x).sort();
  const approb = dates('dateApprobation'), presc = dates('datePrescription');
  const fin = [...dates('dateAbrog'), ...dates('dateAnnulation'), ...dates('dateDeprescription')];
  const revision = it.etatRevision === true || d.etatRevision === true;
  let statut: string | null = null;
  if (fin.length) statut = dates('dateAbrog').length ? 'abrogé' : dates('dateAnnulation').length ? 'annulé' : 'déprescrit';
  else if (approb.length) statut = revision ? 'approuvé (révision en cours)' : 'approuvé';
  else if (presc.length) statut = 'prescrit';
  else if (revision) statut = 'en révision (procédure non approuvée)';
  else if (!detail) statut = null;
  const etatCommune = commune ? txt(commune.etat) ?? txt(commune.sousEtat) : null;
  if (!statut && etatCommune) statut = etatCommune;
  return {
    nom_ppr: txt(it.libPpr) ?? txt(d.libPpr),
    id_gaspar: txt(it.idGaspar) ?? txt(d.idGaspar),
    famille, modele_procedure: modele,
    risques: [...risques],
    statut,
    opposable: !!statut && /^approuv/.test(statut),
    date_prescription: presc[0] ?? null,
    date_approbation: approb.length ? approb[approb.length - 1] : null,
    date_fin_validite: fin.length ? fin.sort()[fin.length - 1] : null,
    revision_en_cours: revision,
    revise: (Array.isArray(it.listePprRevises) ? it.listePprRevises : []).map((x) => String(x)),
    vaut_sup: typeof it.supExists === 'boolean' ? it.supExists : null,
    zonage_reglementaire_publie: typeof obj(it.zonageReglementaire).zoneRegExists === 'boolean' ? obj(it.zonageReglementaire).zoneRegExists as boolean : null,
    date_modification: dateIso(it.dateModification ?? d.dateModification),
    lien_ppr: commune ? txt(commune.lienPpr) : null,
  };
}

/**
 * Réponses brutes (liste à la commune par famille, liste au point par famille, détails par idGaspar) → items.
 * `point` : null si aucune recherche au point n'a été faite (ou toutes en échec) → parcelle_dans_perimetre null.
 */
export function itemsPpr(p: {
  commune: Partial<Record<FamillePpr, unknown>>;
  point: Partial<Record<FamillePpr, unknown>> | null;
  details?: Record<string, unknown>;
  insee?: string | null;
}): PprNormalise[] {
  const vus = new Map<string, PprNormalise>();
  const auPoint = new Set<string>();
  const pointTeste = !!p.point && FAMILLES_PPR.some((f) => p.point![f] !== undefined && p.point![f] !== null);
  for (const f of FAMILLES_PPR) for (const it of listeGaspar(p.point?.[f])) { const id = txt(it.idGaspar); if (id) auPoint.add(id); }
  for (const f of FAMILLES_PPR) {
    for (const it of [...listeGaspar(p.commune[f]), ...listeGaspar(p.point?.[f])]) {
      const id = txt(it.idGaspar) ?? `${f}:${txt(it.libPpr) ?? vus.size}`;
      if (vus.has(id)) continue;
      const n = normaliserPprGaspar(it, f, p.details ? obj(p.details[id]) : null, p.insee ?? null);
      const retourne = auPoint.has(id);
      vus.set(id, { ...n, parcelle_dans_perimetre: retourne ? true : null, recherche_au_point: !pointTeste ? 'non_testee' : retourne ? 'retourne' : 'non_retourne' });
    }
  }
  return [...vus.values()];
}
