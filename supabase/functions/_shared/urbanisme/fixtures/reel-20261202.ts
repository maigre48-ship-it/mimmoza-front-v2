// supabase/functions/_shared/urbanisme/fixtures/reel-20261202.ts
// =============================================================
// URBA-2 — EXTRAITS RÉELS des sources publiques, relevés le 02/12/2026 par l'agent (outil de lecture web du conteneur,
// le proxy de la VM refusant ces hôtes). Les VALEURS des attributs sont recopiées telles que lues ; les réponses
// complètes (géométries, toutes les propriétés) seront celles de scripts/urbanisme/collecter-reel.mjs.
// Ce qui n'a PAS été relevé est marqué FICTIF (géométrie de la parcelle) ou absent (règlement PDF, Mérimée).
// Licence : données publiques (API Carto IGN, Géoportail de l'urbanisme, Géorisques) — Licence Ouverte Etalab
// annoncée par ces services, à confirmer par Albé.
// =============================================================

import type { DossierCollecte } from '../rejeu.ts';
import { rectangle } from './jeux.ts';

const fc = (props: Array<Record<string, unknown>>, geometry: unknown = null) => ({ type: 'FeatureCollection', features: props.map((p) => ({ type: 'Feature', geometry, properties: p })) });
const rep = (noms: string[], erreurs: Record<string, string> = {}) => noms.map((nom) => ({ nom, fichier: `${nom}.json`, erreur: erreurs[nom] ?? null }));

/** Ascain (64065), parcelle 64065000AP0350, point -1.6245, 43.3468. */
export function dossierAscainReel(): DossierCollecte {
  const json: Record<string, unknown> = {
    // Contour FICTIF (40 × 37 m ≈ contenance réelle 1 487 m²) : le contour réel sera celui de la collecte.
    'cadastre-idu': fc([{ idu: '64065000AP0350', code_insee: '64065', section: 'AP', numero: '0350', contenance: 1487, nom_com: 'Ascain' }], rectangle(43.3466, -1.6248, 40, 37)),
    'gpu-municipality': fc([{ insee: '64065', name: 'ASCAIN', is_rnu: false, is_coastline: false }]),
    'gpu-document': fc([{ id: '8152f0266f862e0280dbea7f8e2a0794', grid_name: '64065', grid_title: 'ASCAIN', name: '64065_PLU_20230204', gpu_doc_id: '8152f0266f862e0280dbea7f8e2a0794', gpu_status: 'production', partition: 'DU_64065', du_type: 'PLU' }]),
    'gpu-zone-urba': fc([{ libelle: 'UC', typezone: 'U', idurba: '64065_PLU_20230204', partition: 'DU_64065', nomfic: '64065_reglement_20230204.pdf#UC', datvalid: '20230204' }]),
    'gpu-prescription-surf': fc([]), 'gpu-prescription-lin': fc([]), 'gpu-prescription-pct': fc([]),
    'gpu-assiette-sup-s': fc([
      { suptype: 'ac1', nomsuplitt: 'Pont sur la Nivelle', idgen: 'AC1-172014607-1907231268-1', idass: 'AC1-172014607-1907231268-1-2', partition: '172014607_SUP_64_AC1', typeass: 'Périmètre des abords' },
      { suptype: 'ac1', nomsuplitt: 'Maison Earle', idgen: 'AC1-172014607-1907231267-1', idass: 'AC1-172014607-1907231267-1-2', partition: '172014607_SUP_64_AC1', typeass: 'Périmètre des abords' },
      { suptype: 'ac1', nomsuplitt: "Eglise de l'Assomption", idgen: 'AC1-172014607-1907231266-1', idass: 'AC1-172014607-1907231266-1-2', partition: '172014607_SUP_64_AC1', typeass: 'Périmètre des abords' },
    ]),
    'gpu-documents-partition': [
      { id: '2eae359e0229dddf325c60f5bdc35e96', name: 'DU_64065', type: 'PLU', status: 'document.deleted', legalStatus: 'APPROVED', uploadDate: '28/12/2022 11:53:28', publicationDate: '28/12/2022 12:08:40', effectiveStatus: 'ARCHIVE', originalName: '64065_PLU_20160704' },
      { id: '8152f0266f862e0280dbea7f8e2a0794', name: 'DU_64065', type: 'PLU', status: 'document.production', legalStatus: 'APPROVED', uploadDate: '04/05/2023 12:05:40', publicationDate: '04/05/2023 13:05:00', effectiveStatus: 'EN_VIGUEUR', originalName: '64065_PLU_20230204' },
    ],
    'gpu-details': {
      id: '8152f0266f862e0280dbea7f8e2a0794', status: 'document.production', name: 'DU_64065', originalName: '64065_PLU_20230204', type: 'PLU', protected: false,
      title: "Plan Local d'Urbanisme (PLU) de la commune de ASCAIN", producer: "Communauté d'Agglomération Pays Basque", typeproc: null, typeproc_title: null,
      uploadDate: '04/05/2023 12:05:40',
      writingMaterials: Object.fromEntries(['64065_procedure_20230204.pdf', '64065_rapport_20230204.pdf', '64065_padd_20230204.pdf', '64065_reglement_20230204.pdf', '64065_reglement_graphique_0_20230204.pdf', '64065_reglement_graphique_1_20230204.pdf', '64065_reglement_graphique_2_20230204.pdf', '64065_annexes_20230204.pdf', '64065_orientations_amenagement_20230204.pdf']
        .map((n) => [n, `https://www.geoportail-urbanisme.gouv.fr/api/document/8152f0266f862e0280dbea7f8e2a0794/files/${n}`])),
    },
    'georisques-rga': { codeExposition: '2', exposition: 'Exposition moyenne' },
    'georisques-radon': { results: 1, data: [{ classe_potentiel: '1', code_insee: '64065', libelle_commune: 'ASCAIN' }] },
    'georisques-zonage-sismique': { results: 2, data: [{ code_insee: '64495', libelle_commune: 'SAINT-PEE-SUR-NIVELLE', code_zone: '3', zone_sismicite: '3 - MODEREE' }, { code_insee: '64065', libelle_commune: 'ASCAIN', code_zone: '3', zone_sismicite: '3 - MODEREE' }] },
    'georisques-rapport': { risquesNaturels: {
      inondation: { present: true, libelleStatutAdresse: 'Risque Existant', libelleStatutCommune: 'Risque Existant' },
      retraitGonflementArgile: { present: true, libelleStatutAdresse: 'Risque Existant - modéré', libelleStatutCommune: 'Risque Existant - important' },
      radon: { present: true, libelleStatutAdresse: 'Risque Existant - faible', libelleStatutCommune: 'Risque Existant - faible' },
    } },
  };
  const noms = Object.keys(json);
  return {
    manifeste: { statut: 'collectee', cle: 'ascain-uc', idu: '64065000AP0350', code_insee: '64065', point_retenu: { lon: -1.6245, lat: 43.3468 }, collecte_terminee_le: '2026-12-02T10:15:00.000Z',
      // ppr v1 / v2 : refusés le 02/12 (« client_error ») ; règlement PDF et Mérimée non relevés.
      reponses: [...rep(noms), ...rep(['georisques-ppr', 'georisques-gaspar-ppr-v2'], { 'georisques-ppr': 'HTTP 4xx', 'georisques-gaspar-ppr-v2': 'HTTP 4xx' })] },
    json, pdf: {},
  };
}

/** Ladapeyre (23102), commune au RNU, parcelle 23102000AW0034. */
export function dossierLadapeyreReel(): DossierCollecte {
  const json: Record<string, unknown> = {
    'cadastre-idu': fc([{ idu: '23102000AW0034', contenance: 4850, nom_com: 'Ladapeyre' }], rectangle(46.2495, 2.0495, 70, 69)),
    'gpu-municipality': fc([{ insee: '23102', name: 'LADAPEYRE', is_rnu: true }]),
    'gpu-document': fc([]), 'gpu-zone-urba': fc([]),
  };
  return { manifeste: { statut: 'collectee', idu: '23102000AW0034', code_insee: '23102', point_retenu: { lon: 2.05, lat: 46.25 }, reponses: rep(Object.keys(json)) }, json, pdf: {} };
}

/** Riguepeu (32343), carte communale 32343_CC_20161219, parcelle 323430000D0002. */
export function dossierRiguepeuReel(): DossierCollecte {
  const json: Record<string, unknown> = {
    'cadastre-idu': fc([{ idu: '323430000D0002', contenance: 5208, nom_com: 'Riguepeu' }], rectangle(43.66, 0.33, 72, 72)),
    'gpu-municipality': fc([{ insee: '32343', name: 'RIGUEPEU', is_rnu: false }]),
    'gpu-document': fc([{ gid: 4972, id: '3a44fae04c839c081bc2c82a19d91163', grid_name: '32343', grid_title: 'RIGUEPEU', name: '32343_CC_20161219', gpu_doc_id: '3a44fae04c839c081bc2c82a19d91163', gpu_status: 'production', partition: 'DU_32343', du_type: 'CC' }]),
    'gpu-zone-urba': fc([]),
    'gpu-documents-partition': [
      { id: '72c018a4ff5c07e4d09fa3b3c840920d', type: 'CC', status: 'document.deleted', legalStatus: 'APPROVED', effectiveStatus: 'ARCHIVE', originalName: '32343_CC_20161219' },
      { id: '3a44fae04c839c081bc2c82a19d91163', type: 'CC', status: 'document.production', legalStatus: 'APPROVED', effectiveStatus: 'EN_VIGUEUR', originalName: '32343_CC_20161219' },
    ],
    'gpu-details': { id: '3a44fae04c839c081bc2c82a19d91163', protected: false, writingMaterials: {} },
  };
  return { manifeste: { statut: 'collectee', idu: '323430000D0002', code_insee: '32343', point_retenu: { lon: 0.3308, lat: 43.6602 }, reponses: rep(Object.keys(json)) }, json, pdf: {} };
}
