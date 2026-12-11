// supabase/functions/_shared/urbanisme/rejeu.ts
// =============================================================
// URBA-2 — REJEU HORS LIGNE : réponses BRUTES collectées sur le PC (scripts/urbanisme/collecter-reel.mjs) → entrée
// de la synthèse d'urbanisme (construireSynthese), en suivant les MÊMES étapes que les fonctions Edge :
//   · zonage et prescriptions : même mise en forme que gpu-parcelle-v1 (champs lus par la synthèse) ;
//   · servitudes : catégorie par servitudes-gpu-v1/logique.ts (categorieServitude) ;
//   · règlement : choix de la pièce (gpuReglement.ts : lireDocumentsAuPoint, lireZonesAuPoint, lireDetailsDocument,
//     choisirFichiersReglement, decisionFichier) puis lecture ciblée des pages (lectureReglementPages.ts, code de
//     plu-reglement-v1) ;
//   · Mérimée : lignes normalisées par patrimoine-merimee-v1/logique.ts (normaliserLigne), abords à 500 m ;
//   · Géorisques : champs `faits` lus par risques.ts (mêmes clés que le résumé de risques-v1 dans copilot-chat).
// Module PUR (le texte des PDF est fourni par l'appelant). JAMAIS importé par une fonction Edge.
//
// URBA-3 : ppr-detail-v1 est REJOUÉ par sa logique (ppr-detail-v1/logique.ts : itemsPpr, mêmes points d'accès GASPAR
// v1) ; risques-v1 l'est pour ses points d'accès et la lecture des réponses (risques-v1/logique.ts : mapCount,
// fusionnerPpr, mapPprFlags) — son score global n'est pas rejoué (non utilisé par la synthèse). Les réponses du GPU
// passent par reparerEncodageProfond, comme dans gpu-parcelle-v1 et servitudes-gpu-v1.
// Un PLUi publié en plusieurs pièces : le chat demande à l'utilisateur laquelle lire ; le rejeu lit la première du
// classement de choisirFichiersReglement et le DIT.
// =============================================================

import { choisirFichiersReglement, decisionFichier, lireDetailsDocument, lireDocumentsAuPoint, lireZonesAuPoint } from '../documents/gpuReglement.ts';
import { lectureDepuisPages } from '../documents/lectureReglementPages.ts';
import { categorieServitude } from '../../servitudes-gpu-v1/logique.ts';
import { normaliserLigne, PERIMETRE_ABF_M } from '../../patrimoine-merimee-v1/logique.ts';
import type { ComplementsUrbanisme, EntreeSynthese } from './synthese.ts';
import type { SortieOutil } from './risques.ts';
import type { Geometrie } from './enveloppe.ts';
import { FAMILLES_PPR, itemsPpr, listeGaspar, type FamillePpr } from '../../ppr-detail-v1/logique.ts';
import { fusionnerPpr, mapCount, mapPprFlags } from '../../risques-v1/logique.ts';
import { reparerEncodageProfond } from '../texte/reparerEncodage.ts';

/** Dossier collecté : réponses JSON par nom (« gpu-zone-urba »…), textes des PDF extraits par nom de fichier. */
export interface DossierCollecte {
  manifeste: Record<string, unknown>;
  json: Record<string, unknown>;
  /** Texte des PDF : nom du fichier (sans .pdf, ex. « reglement--64065_reglement_20230204 ») → pages. */
  pdf: Record<string, string[]>;
}

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {});
const txt = (v: unknown): string | null => (v === null || v === undefined ? null : (String(v).trim() || null));
const feats = (fc: unknown): Record<string, unknown>[] => {
  const f = obj(fc).features;
  return Array.isArray(f) ? f.map((x) => obj(obj(x).properties)) : [];
};

/** Statut d'une réponse dans le manifeste : ok, erreur HTTP, ou non collectée. */
export function etatReponse(d: DossierCollecte, nom: string): { ok: boolean; message: string } {
  const reps = Array.isArray(d.manifeste.reponses) ? d.manifeste.reponses as Array<Record<string, unknown>> : [];
  const r = reps.find((x) => x.nom === nom);
  if (!r) return { ok: false, message: `${nom} non collectée` };
  return r.erreur ? { ok: false, message: `${nom} : ${String(r.erreur)}` } : { ok: true, message: 'ok' };
}

const SRC_GPU = "Géoportail de l'urbanisme via API Carto (IGN)";

export function zonageDepuisBrut(d: DossierCollecte): SortieOutil {
  if (!etatReponse(d, 'gpu-municipality').ok && !etatReponse(d, 'gpu-zone-urba').ok) return { status: 'error', message: 'API Carto GPU non collectée' };
  const muni = feats(d.json['gpu-municipality'])[0] ?? {};
  const zones = feats(d.json['gpu-zone-urba']).map((p) => ({
    zone: txt(p.libelle), libelle_long: txt(p.libelong), type_zone: txt(p.typezone), document_urbanisme: txt(p.idurba),
    reglement_fichier: txt(p.nomfic), date_validite: txt(p.datvalid), statut_gpu: txt(p.gpu_status),
  }));
  return {
    status: 'ok', source: SRC_GPU,
    data: {
      commune: { nom: txt(muni.name), code_insee: txt(muni.insee), au_rnu: muni.is_rnu === true, commune_littorale: muni.is_coastline === true },
      zone_principale: zones[0] ?? null, zones, empty: zones.length === 0,
      secteurs_cc: feats(d.json['gpu-secteur-cc']).map((p) => ({ libelle: txt(p.libelle), libelong: txt(p.libelong), typesect: txt(p.typesect) })),
    },
  };
}

export function prescriptionsDepuisBrut(d: DossierCollecte): SortieOutil {
  const couches = ['prescription-surf', 'prescription-lin', 'prescription-pct'] as const;
  if (couches.every((c) => !etatReponse(d, `gpu-${c}`).ok)) return { status: 'error', message: 'prescriptions non collectées' };
  const prescriptions = couches.flatMap((c) => feats(d.json[`gpu-${c}`]).map((p) => ({
    libelle: txt(p.libelle), portee: c === 'prescription-surf' ? 'surfacique' : c === 'prescription-lin' ? 'linéaire' : 'ponctuelle',
    typepsc: txt(p.typepsc), stypepsc: txt(p.stypepsc), txt: txt(p.txt), nomfic: txt(p.nomfic), urlfic: txt(p.urlfic),
  })));
  const informations = ['info-surf', 'info-lin', 'info-pct'].flatMap((c) => feats(d.json[`gpu-${c}`]).map((p) => ({ libelle: txt(p.libelle), typeinf: txt(p.typeinf), stypeinf: txt(p.stypeinf), txt: txt(p.txt) })));
  return { status: 'ok', source: SRC_GPU, data: { prescriptions, informations, interrogation: 'geometrie_parcelle' } };
}

export function servitudesDepuisBrut(d: DossierCollecte): SortieOutil {
  const couches = ['assiette-sup-s', 'assiette-sup-l', 'assiette-sup-p'];
  if (couches.every((c) => !etatReponse(d, `gpu-${c}`).ok)) return { status: 'error', message: 'servitudes non collectées' };
  const vus = new Set<string>();
  const servitudes = couches.flatMap((c) => feats(d.json[`gpu-${c}`])).filter((p) => {
    const k = String(p.idass ?? `${p.idgen}-${p.nomsuplitt}`);
    if (vus.has(k)) return false; vus.add(k); return true;
  }).map((p) => {
    const cat = categorieServitude({ categorie: p.categorie, idgen: p.idgen, idass: p.idass, partition: p.partition });
    return {
      categorie: cat?.code ?? txt(p.categorie), categorie_label: null, categorie_deduite_de: cat?.origine ?? null,
      nom: txt(p.nomsuplitt) ?? txt(p.libelle) ?? txt(p.nomass), nom_assiette: txt(p.nomass), type_assiette: txt(p.typeass),
      idass: txt(p.idass), idgen: txt(p.idgen), partition: txt(p.partition), date_maj: txt(p.datemaj) ?? txt(p.date_maj),
    };
  });
  return { status: 'ok', source: "Géoportail de l'urbanisme (SUP) via API Carto IGN", data: { servitudes, empty: !servitudes.length, source: "Géoportail de l'urbanisme (SUP) via API Carto IGN" } };
}

export function risquesDepuisBrut(d: DossierCollecte, insee: string | null): SortieOutil {
  const lus = ['georisques-rga', 'georisques-zonage-sismique', 'georisques-radon'].filter((n) => etatReponse(d, n).ok);
  if (!lus.length) return { status: 'error', message: 'Géorisques non collecté (rga, zonage sismique, radon)' };
  const rga = obj(d.json['georisques-rga']);
  const sism = (Array.isArray(obj(d.json['georisques-zonage-sismique']).data) ? obj(d.json['georisques-zonage-sismique']).data as unknown[] : []).map(obj);
  const s = sism.find((x) => txt(x.code_insee) === insee) ?? sism[0] ?? {};
  const radon = (Array.isArray(obj(d.json['georisques-radon']).data) ? obj(d.json['georisques-radon']).data as unknown[] : []).map(obj)[0] ?? {};
  // URBA-3 : SIS = famille conclusions_sis de l'API SSP v1 (l'ancien /api/v1/sis répond 404).
  const nomSis = ['georisques-ssp-sis', 'georisques-sis'].find((n) => etatReponse(d, n).ok) ?? null;
  const sisOk = !!nomSis;
  const sis = obj(nomSis ? d.json[nomSis] : null);
  return {
    status: 'ok', source: 'Géorisques (API publique)',
    data: { faits: {
      argiles: { niveau_alea: txt(rga.exposition) ?? txt(rga.niveau_alea) ?? txt(rga.alea) },
      seisme: { zone: txt(s.code_zone), libelle: txt(s.zone_sismicite) },
      radon: { classe: txt(radon.classe_potentiel), libelle: null },
      sites_pollues_sis: sisOk ? { count: mapCount(sis) } : {},
    } },
  };
}

/**
 * URBA-3 — PPR : REJEU de ppr-detail-v1 (logique.ts) sur les réponses GASPAR v1 collectées (liste à la commune et au
 * point par famille, fiches détaillées) ; même forme que summarizePprDedicated de copilot-chat ({ ppr: items }).
 */
export function pprDepuisBrut(d: DossierCollecte, insee: string | null = null): SortieOutil {
  const commune: Partial<Record<FamillePpr, unknown>> = {};
  const point: Partial<Record<FamillePpr, unknown>> = {};
  for (const f of FAMILLES_PPR) {
    if (etatReponse(d, `georisques-gaspar-${f}-commune`).ok) commune[f] = d.json[`georisques-gaspar-${f}-commune`];
    if (etatReponse(d, `georisques-gaspar-${f}-point`).ok) point[f] = d.json[`georisques-gaspar-${f}-point`];
  }
  if (!Object.keys(commune).length && !Object.keys(point).length) {
    return { status: 'error', message: 'Plans de prévention non collectés (GASPAR v1 pprn / pprt / pprm absents de la collecte)' };
  }
  const details: Record<string, unknown> = {};
  for (const k of Object.keys(d.json)) if (k.startsWith('georisques-gaspar-detail--') && etatReponse(d, k).ok) details[k.slice('georisques-gaspar-detail--'.length)] = d.json[k];
  const items = itemsPpr({ commune, point: Object.keys(point).length ? point : null, details, insee });
  return { status: 'ok', source: 'Géorisques — BD GASPAR', data: { ppr: items.slice(0, 20), empty: !items.length, source: 'Géorisques — BD GASPAR' } };
}

/** URBA-3 — indicateurs de risques-v1 rejoués (PPR au point, SIS) : diagnostic écrit dans les écarts du rejeu. */
export function indicateursRisquesV1(d: DossierCollecte): string | null {
  const reps = FAMILLES_PPR.map((f) => (etatReponse(d, `georisques-gaspar-${f}-point`).ok ? d.json[`georisques-gaspar-${f}-point`] : null));
  const ppr = fusionnerPpr(reps);
  const sisNom = etatReponse(d, 'georisques-ssp-sis').ok ? 'georisques-ssp-sis' : null;
  if (!ppr && !sisNom) return null;
  const fl = mapPprFlags(ppr);
  return `risques-v1 rejoué (points d'accès et lecture) : PPR au point ${ppr ? `${listeGaspar(ppr).length} (pprn ${fl.pprn ? 'oui' : 'non'}, pprt ${fl.pprt ? 'oui' : 'non'}, inondation ${fl.inond ? 'oui' : 'non'})` : 'non collecté'} ; SIS à 500 m : ${sisNom ? mapCount(d.json[sisNom]) : 'non collecté'}.`;
}

export function monumentsDepuisBrut(d: DossierCollecte, lat: number, lon: number): SortieOutil {
  const pages = Object.keys(d.json).filter((k) => /^merimee-bande-p\d+$/.test(k)).sort((a, b) => Number(a.slice(14)) - Number(b.slice(14)));
  if (!pages.length || !etatReponse(d, pages[0]).ok) return { status: 'error', message: 'Mérimée non collecté' };
  const lignes = pages.flatMap((k) => (Array.isArray(obj(d.json[k]).data) ? obj(d.json[k]).data as Record<string, unknown>[] : []))
    .map((r) => normaliserLigne(r, lat, lon)).filter((m) => m.distance_m !== null && m.distance_m <= 1000)
    .sort((a, b) => (a.distance_m ?? 1e9) - (b.distance_m ?? 1e9));
  const proche = lignes[0] ?? null;
  return {
    status: 'ok', source: 'Mérimée (ministère de la Culture)',
    data: { stats: { dans_perimetre_abf_500m: !!proche && (proche.distance_m ?? 1e9) <= PERIMETRE_ABF_M, distance_plus_proche_m: proche ? Math.round(proche.distance_m!) : null, nb_monuments_1km: lignes.length }, monuments: lignes.slice(0, 10) },
  };
}

export function parcelleDepuisBrut(d: DossierCollecte): { surface_m2: number | null; geometrie: Geometrie | null } | null {
  const f = obj((obj(d.json['cadastre-idu']).features as unknown[] | undefined)?.[0] ?? (obj(d.json['cadastre-point']).features as unknown[] | undefined)?.[0]);
  const g = obj(f.geometry);
  if (g.type !== 'Polygon' && g.type !== 'MultiPolygon') return null;
  const c = Number(obj(f.properties).contenance);
  return { surface_m2: Number.isFinite(c) && c > 0 ? c : null, geometrie: g as unknown as Geometrie };
}

/** Règlement : mêmes étapes que plu-reglement-v1 (action « gpu »), sur les réponses et les PDF collectés. */
export function reglementDepuisBrut(d: DossierCollecte, zoneUtilisateur: string | null): { reglement: Record<string, unknown>; ecarts: string[] } {
  const ecarts: string[] = [];
  if (!etatReponse(d, 'gpu-document').ok && !etatReponse(d, 'gpu-zone-urba').ok) return { reglement: { statut: 'erreur', message: "API Carto (Géoportail de l'urbanisme) non collectée : règlement non récupéré." }, ecarts };
  const zones = lireZonesAuPoint(d.json['gpu-zone-urba']);
  const zone = zones[0] ?? null;
  const codeZone = zoneUtilisateur ?? zone?.zone ?? null;
  const docs = lireDocumentsAuPoint(d.json['gpu-document']);
  const details = lireDetailsDocument(d.json['gpu-details']);
  const docId = docs[0]?.id ?? details.id ?? null;
  const partition = docs[0]?.partition ?? zone?.partition ?? null;
  const base = {
    zone: codeZone, zone_libelle_long: zone?.libelle_long ?? null, type_zone: zone?.type_zone ?? null,
    document: { gpu_id: docId, partition, idurba: docs[0]?.idurba ?? zone?.idurba ?? null, du_type: docs[0]?.du_type ?? null, territoire: docs[0]?.territoire ?? null, date_approbation: zone?.date_approbation ?? null },
  };
  if (!docId) return { reglement: { ...base, statut: 'aucun_document', message: "Aucun document d'urbanisme publié au Géoportail de l'urbanisme sur ce point (commune au RNU, non numérisée, ou hors couverture)." }, ecarts };
  if (!etatReponse(d, 'gpu-details').ok) return { reglement: { ...base, statut: 'indisponible', message: "Détails du document non collectés : pièces écrites inconnues." }, ecarts };
  if (details.protege) return { reglement: { ...base, statut: 'zonage_seul', message: 'Document protégé au Géoportail de l\'urbanisme : pièces écrites non téléchargeables.' }, ecarts };
  const fichiers = choisirFichiersReglement(details, zone);
  if (!fichiers.length) return { reglement: { ...base, statut: 'zonage_seul', message: 'Aucune pièce « règlement écrit » identifiable parmi les fichiers publiés de ce document.' }, ecarts };
  const decision = decisionFichier(fichiers, null);
  let f = decision.action === 'lire' ? decision.fichier : null;
  if (decision.action === 'choisir') {
    // Le chat demanderait à l'utilisateur ; le rejeu prend la première pièce COLLECTÉE du classement et le dit.
    f = fichiers.find((x) => d.pdf[`reglement--${x.nom.replace(/\.pdf$/i, '')}`]) ?? fichiers[0];
    ecarts.push(`Règlement publié en ${fichiers.length} pièces (${fichiers.map((x) => x.nom).join(', ')}) : le chat demanderait laquelle lire ; le rejeu lit « ${f.nom} » (${f.raison}).`);
  }
  const cle = `reglement--${f!.nom.replace(/\.pdf$/i, '')}`;
  const pages = d.pdf[cle] ?? (f!.raison.includes('urlfic') ? d.pdf['reglement-urlfic'] : undefined);
  if (!pages) return { reglement: { ...base, statut: 'zonage_seul', message: `Règlement « ${f!.nom} » non collecté (PDF absent du dossier ou non téléchargeable).` }, ecarts };
  const idurba = base.document.idurba;
  const source = `${docs[0]?.du_type ?? 'Document'}${docs[0]?.territoire ? ` — ${docs[0].territoire}` : ''}${idurba ? ` (${idurba})` : ''} — ${f!.nom}`;
  const reglement = lectureDepuisPages({
    pages, codeZone, zone, maxCar: 120_000, base, source, nbPages: pages.length, fichier: { nom: f!.nom, url: f!.url },
    autresPieces: fichiers.filter((x) => x.url !== f!.url).map((x) => x.nom), avertir: (m) => ecarts.push(m),
  });
  return { reglement, ecarts };
}

export function complementsDepuisBrut(d: DossierCollecte): ComplementsUrbanisme {
  const oap_textes = Object.entries(d.pdf).filter(([k]) => k.startsWith('oap--')).map(([k, pages]) => ({ nom: `${k.slice(5)}.pdf`, pages }));
  const lu = (n: string) => (etatReponse(d, n).ok ? d.json[n] : undefined);
  return {
    documents_partition: lu('gpu-documents-partition'), details_document: lu('gpu-details'),
    troncons: lu('bdtopo-troncons'), parcelles_voisines: lu('cadastre-voisines'), oap_textes, rapport_georisques: lu('georisques-rapport'),
    // URBA-RUPTURES-1 : bâtiments BD TOPO, seulement s'ils ont été collectés (clé absente sinon : sortie inchangée).
    ...(lu('bdtopo-batiments') !== undefined ? { batiments_bdtopo: lu('bdtopo-batiments') } : {}),
  };
}

/** Entrée complète de la synthèse, et la liste des écarts au chemin du chat. */
export function entreeDepuisDossier(d: DossierCollecte, p: { dateConsultation?: string; zoneUtilisateur?: string | null } = {}): { entree: EntreeSynthese; ecarts: string[] } {
  const m = d.manifeste;
  const point = obj(m.point_retenu);
  const lat = typeof point.lat === 'number' ? point.lat : null, lon = typeof point.lon === 'number' ? point.lon : null;
  const insee = txt(m.code_insee);
  // URBA-3 : réponses du GPU réparées comme dans gpu-parcelle-v1 / servitudes-gpu-v1 (mojibake, accents perdus).
  for (const k of Object.keys(d.json)) if (k.startsWith('gpu-')) d.json[k] = reparerEncodageProfond(d.json[k]);
  const { reglement, ecarts } = reglementDepuisBrut(d, p.zoneUtilisateur ?? null);
  const diag = indicateursRisquesV1(d);
  if (diag) ecarts.push(diag);
  if (!Object.keys(d.json).some((k) => /^georisques-gaspar-ppr[ntm]-/.test(k))) ecarts.push('Collecte antérieure à URBA-3 : PPR (GASPAR v1 pprn / pprt / pprm) non collectés — relancer la collecte.');
  ecarts.push('risques-v1 : score global non rejoué (non utilisé par la synthèse).');
  const entree: EntreeSynthese = {
    dateConsultation: p.dateConsultation ?? txt(m.collecte_terminee_le) ?? new Date(0).toISOString(),
    point: { lat, lon, idu: txt(m.idu) },
    zonage: zonageDepuisBrut(d), prescriptions: prescriptionsDepuisBrut(d), reglement,
    servitudes: servitudesDepuisBrut(d), risques: risquesDepuisBrut(d, insee), ppr: pprDepuisBrut(d, insee),
    monuments: lat !== null && lon !== null ? monumentsDepuisBrut(d, lat, lon) : { status: 'error', message: 'point inconnu' },
    parcelle: parcelleDepuisBrut(d), zoneUtilisateur: p.zoneUtilisateur ?? null, complements: complementsDepuisBrut(d),
  };
  return { entree, ecarts };
}
