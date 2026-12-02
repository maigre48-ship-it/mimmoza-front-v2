// supabase/functions/_shared/urbanisme/document.ts
// =============================================================
// URBA-1 — Document d'urbanisme applicable : nature (PLU, PLUi, POS, carte communale, PSMV, RNU), date,
// liens publics, procédure possiblement en cours, régime d'honnêteté. Module PUR (aucun réseau, aucune horloge).
//
// Ne décide RIEN sur la constructibilité : il dit seulement ce que la source publiée permet d'affirmer.
// Le type se lit dans le champ `du_type` du GPU quand il est fourni, sinon dans l'identifiant `idurba`
// (convention du standard CNIG : « <code>_<TYPE>_<AAAAMMJJ> », ex. « 64065_PLU_20170712 »).
// =============================================================

import { dateDepuisIdurba, dateGpu } from '../documents/gpuReglement.ts';

export type TypeDocument = 'PLU' | 'PLUi' | 'POS' | 'CC' | 'PSMV' | 'RNU' | 'inconnu';

/** Lecture humaine des types (affichage, document de synthèse). */
export const LIBELLES_TYPE_DOCUMENT: Readonly<Record<TypeDocument, string>> = {
  PLU: "Plan local d'urbanisme (PLU)",
  PLUi: "Plan local d'urbanisme intercommunal (PLUi)",
  POS: "Plan d'occupation des sols (POS)",
  CC: 'Carte communale',
  PSMV: 'Plan de sauvegarde et de mise en valeur (PSMV)',
  RNU: "Règlement national d'urbanisme (RNU) — aucun document local",
  inconnu: "Document d'urbanisme non identifié",
};

/** Régime de lecture : seul « reglement » permet d'extraire des règles chiffrées d'un règlement local. */
export type Regime = 'reglement' | 'rnu' | 'carte_communale' | 'inconnu';

export interface DocumentUrbanisme {
  type: TypeDocument;
  libelle_type: string;
  idurba: string | null;
  territoire: string | null;
  date_approbation: string | null;
  /** Identifiant du document au Géoportail de l'urbanisme (API GPU), s'il est connu. */
  gpu_id: string | null;
  /** Fichier du règlement écrit et son URL publique (Géoportail de l'urbanisme), s'ils sont connus. */
  fichier_reglement: string | null;
  url_reglement: string | null;
  /** Lien de consultation de la carte du Géoportail de l'urbanisme centrée sur le point (format public du site). */
  lien_carte_gpu: string | null;
  source: string;
}

const txt = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);

/** Type depuis `du_type` (prioritaire) puis depuis l'idurba ; « inconnu » si rien n'est lisible. */
export function typeDocument(p: { du_type?: unknown; idurba?: unknown; au_rnu?: unknown }): TypeDocument {
  if (p.au_rnu === true) return 'RNU';
  const brut = (txt(p.du_type) ?? '').toUpperCase().replace(/\s+/g, '');
  const depuis = (s: string): TypeDocument | null => {
    if (/^PLUI/.test(s) || /^PLUIH?$/.test(s)) return 'PLUi';
    if (/^PLU/.test(s)) return 'PLU';
    if (/^POS/.test(s)) return 'POS';
    if (/^CC$/.test(s)) return 'CC';
    if (/^PSMV/.test(s)) return 'PSMV';
    return null;
  };
  const d = brut ? depuis(brut) : null;
  if (d) return d;
  const id = txt(p.idurba);
  if (id) {
    const m = /_(PLUI[HDM]?|PLU|POS|CC|PSMV)(?:_|\d|$)/i.exec(id);
    if (m) return depuis(m[1].toUpperCase()) ?? 'inconnu';
  }
  return 'inconnu';
}

export function regimeDe(type: TypeDocument): Regime {
  if (type === 'RNU') return 'rnu';
  if (type === 'CC') return 'carte_communale';
  if (type === 'inconnu') return 'inconnu';
  return 'reglement';
}

/**
 * Lien de consultation de la carte publique du Géoportail de l'urbanisme centrée sur le point.
 * Format de l'adresse du visualiseur public (« /map/#tile=1&lon=…&lat=…&zoom=… ») ; null sans coordonnées valides.
 */
export function lienCarteGpu(lat: number | null | undefined, lon: number | null | undefined): string | null {
  if (typeof lat !== 'number' || typeof lon !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return `https://www.geoportail-urbanisme.gouv.fr/map/#tile=1&lon=${lon.toFixed(6)}&lat=${lat.toFixed(6)}&zoom=18`;
}

/** Lien vers une page du règlement : URL publique du PDF + fragment standard « #page=N » (lecteurs PDF). */
export function lienPage(url: string | null, page: number | null): string | null {
  if (!url || !/^https:\/\//.test(url)) return null;
  return page && Number.isInteger(page) && page > 0 ? `${url.split('#')[0]}#page=${page}` : url;
}

/** Assemble le document à partir de la réponse du règlement lu (plu-reglement-v1) et/ou du zonage GPU. */
export function documentDepuisSources(p: {
  reglement?: Record<string, unknown> | null;
  zonage?: Record<string, unknown> | null;
  lat?: number | null;
  lon?: number | null;
}): DocumentUrbanisme {
  const r = p.reglement ?? {};
  const doc = (r.document && typeof r.document === 'object' ? r.document : {}) as Record<string, unknown>;
  const z = p.zonage ?? {};
  const zones = Array.isArray(z.zones) ? (z.zones as Record<string, unknown>[]) : [];
  const commune = (z.commune && typeof z.commune === 'object' ? z.commune : {}) as Record<string, unknown>;
  const idurba = txt(doc.idurba) ?? txt(zones[0]?.document_urbanisme) ?? null;
  const type = typeDocument({ du_type: doc.du_type ?? doc.type, idurba, au_rnu: commune.au_rnu });
  const date = dateGpu(doc.date_approbation) ?? dateDepuisIdurba(idurba);
  return {
    type,
    libelle_type: LIBELLES_TYPE_DOCUMENT[type],
    idurba,
    territoire: txt(doc.territoire) ?? txt(commune.nom),
    date_approbation: date,
    gpu_id: txt(doc.gpu_id) ?? txt(doc.identifiant_gpu),
    fichier_reglement: txt(r.fichier) ?? txt(doc.fichier) ?? txt(zones[0]?.reglement_fichier),
    url_reglement: [txt(r.url_source), txt(doc.url)].find((u) => !!u && /^https:\/\//.test(u)) ?? null,
    lien_carte_gpu: lienCarteGpu(p.lat ?? null, p.lon ?? null),
    source: "Géoportail de l'urbanisme (API Carto IGN et API GPU)",
  };
}

/** Mentions, dans le texte du règlement lu, d'une procédure d'évolution (indice : la version en vigueur est à vérifier). */
const RE_PROCEDURE = /(modification (?:simplifi[ée]e )?n[°o]\s*\d+|r[ée]vision (?:g[ée]n[ée]rale |all[ée]g[ée]e )?(?:n[°o]\s*\d+ )?(?:est )?en cours|projet (?:de (?:PLUi?|r[èe]glement) )?arr[êe]t[ée]|mise en compatibilit[ée]|enqu[êe]te publique en cours)/i;

export interface IndicesProcedure { suspecte: boolean; motifs: string[] }

/**
 * Indices qu'une procédure peut être en cours ou que plusieurs versions coexistent. Ne conclut JAMAIS qu'un PLU est
 * en cours de modification : la liste des procédures n'est pas publiée par ces sources ; on dit seulement « à vérifier ».
 */
export function indicesProcedure(p: {
  zones?: ReadonlyArray<Record<string, unknown>>;
  texte?: string | null;
  statutGpu?: string | null;
}): IndicesProcedure {
  const motifs: string[] = [];
  const idurbas = new Set((p.zones ?? []).map((z) => txt(z.document_urbanisme)).filter((x): x is string => !!x));
  if (idurbas.size > 1) motifs.push(`Plusieurs documents d'urbanisme publiés au point (${[...idurbas].join(', ')}) : vérifier lequel est opposable.`);
  const statuts = new Set((p.zones ?? []).map((z) => txt(z.statut_gpu)).filter((x): x is string => !!x));
  if (p.statutGpu) statuts.add(p.statutGpu);
  for (const s of statuts) if (!/production|opposable|approuv/i.test(s)) motifs.push(`Statut publié au Géoportail de l'urbanisme : « ${s} ».`);
  const m = p.texte ? RE_PROCEDURE.exec(p.texte) : null;
  if (m) motifs.push(`Le règlement lu mentionne « ${m[0]} » : vérifier auprès de la mairie la version en vigueur et toute procédure en cours.`);
  return { suspecte: motifs.length > 0, motifs };
}
