// FACTURE-SOURCE-1 — sorties de get_risks_georisques (forme exacte de summarizeRisks, copilot-chat/index.ts) RECONSTRUITES
// depuis le TEXTE des fiches M04 livrées en production à Ascain (aucune donnée de base copiée) :
//   · 26/12/2026, API Géorisques injoignable : Risques Naturels « inconnu » 1/4, Technologiques 0/1, Pollution 0/2,
//     Géotechniques 0/2 (« non vérifié », « GASPAR n’a pas répondu », coverage = error) ;
//   · 18/12/2026, fonctionnement normal : 4/4, 1/1, 1/2, 2/2.
// Parcelle FICTIVE (même commune, identifiant des fixtures).

export const IDU_ASCAIN = '64065000AB0001';
/** 26/12/2026 10:42, heure de Paris (UTC+1). */
export const T_PANNE = Date.UTC(2026, 11, 26, 9, 42, 0);
/** 18/12/2026 15:10, heure de Paris. */
export const T_NORMAL = Date.UTC(2026, 11, 18, 14, 10, 0);

const cat = (nom: string, niveau: string, m: number, t: number, coverage: string, mesure: string) =>
  ({ nom, score_securite: null, niveau_risque: niveau, coverage, criteres_mesures: m, criteres_total: t, mesure });

/** Sortie du 26/12 : Géorisques injoignable (seul le séisme, zonage départemental, est mesuré). */
export function sortieM04Panne2612(): { status: 'ok'; source: string; data: Record<string, unknown> } {
  return {
    status: 'ok', source: 'risk-study-v1',
    data: {
      convention_score: 'Score de SÉCURITÉ : 100 = zone très sûre, 0 = risque maximal. Un score élevé est BON.',
      commune_nom: 'Ascain', commune_insee: '64065', departement: '64',
      scores_securite: { global: null, naturels: null, technologiques: null, pollution: null, geotechniques: null },
      confiance: { criteres_mesures: 1, criteres_total: 9, coverage: 'partial', categories_non_mesurees: ['Risques Technologiques', 'Pollution', 'Risques Géotechniques'], poids_effectifs: { naturels: 1 }, categories_partielles: ['Risques Naturels'] },
      categories: [
        cat('Risques Naturels', 'inconnu', 1, 4, 'partial', 'partielle'),
        cat('Risques Technologiques', 'inconnu', 0, 1, 'no_data', 'aucune'),
        cat('Pollution', 'inconnu', 0, 2, 'no_data', 'aucune'),
        cat('Risques Géotechniques', 'inconnu', 0, 2, 'no_data', 'aucune'),
      ],
      faits: {
        inondation: { zone_inondable: null, ppri: null, niveau_risque: 'inconnu', detail: 'Inondation : non disponible (GASPAR n’a pas répondu) — à vérifier, ce n’est pas une absence de risque.' },
        seisme: { zone: 4, libelle: 'Moyenne', niveau_risque: 'moyen' },
        argiles: { niveau_alea: null, niveau_risque: 'inconnu', disponible: false, detail: 'Aléa retrait-gonflement des argiles : non disponible (Géorisques n’a pas répondu) — à vérifier, ce n’est pas une absence de risque.' },
        radon: { classe: null, libelle: 'Inconnu', niveau_risque: 'inconnu' },
        icpe_seveso: { total: 0, tronque: false, coverage: 'error', seveso_haut: 0, seveso_bas: 0, niveau_risque: 'inconnu' },
        sites_pollues_sis: { count: 0, tronque: false, coverage: 'error', niveau_risque: 'inconnu' },
        cavites: { count: 0, tronque: false, coverage: 'error', niveau_risque: 'inconnu' },
        mouvements_terrain: { count: 0, tronque: false, coverage: 'error', niveau_risque: 'inconnu' },
        feux_foret: { zone_risque: null, obligation_debroussaillement: null, niveau_risque: 'inconnu' },
        catnat_count: 0, catnat_tronque: false, ppr_count: 0, ppr_tronque: false, gaspar_coverage: 'error',
      },
      point_origine: 'cadastre',
    },
  };
}

/** Sortie du 18/12 : sources joignables ; le radon seul n'est pas mesuré (classe illisible, pas une panne). */
export function sortieM04Normale1812(): { status: 'ok'; source: string; data: Record<string, unknown> } {
  return {
    status: 'ok', source: 'risk-study-v1',
    data: {
      commune_nom: 'Ascain', commune_insee: '64065', departement: '64',
      confiance: { criteres_mesures: 8, criteres_total: 9, coverage: 'partial', categories_non_mesurees: [], poids_effectifs: null, categories_partielles: ['Pollution'] },
      categories: [
        cat('Risques Naturels', 'moyen', 4, 4, 'ok', 'complete'),
        cat('Risques Technologiques', 'faible', 1, 1, 'ok', 'complete'),
        cat('Pollution', 'inconnu', 1, 2, 'partial', 'partielle'),
        cat('Risques Géotechniques', 'moyen', 2, 2, 'ok', 'complete'),
      ],
      faits: {
        inondation: { zone_inondable: false, ppri: true, niveau_risque: 'faible' },
        seisme: { zone: 4, libelle: 'Moyenne', niveau_risque: 'moyen' },
        argiles: { niveau_alea: 'Moyen', niveau_risque: 'moyen', disponible: true, detail: 'Aléa retrait-gonflement des argiles : Moyen.' },
        radon: { classe: null, libelle: 'Inconnu', niveau_risque: 'inconnu' },
        icpe_seveso: { total: 2, tronque: false, coverage: 'ok', seveso_haut: 0, seveso_bas: 0, niveau_risque: 'faible' },
        sites_pollues_sis: { count: 0, tronque: false, coverage: 'ok', niveau_risque: 'nul' },
        cavites: { count: 1, tronque: false, coverage: 'ok', niveau_risque: 'faible' },
        mouvements_terrain: { count: 3, tronque: false, coverage: 'ok', niveau_risque: 'moyen' },
        feux_foret: { zone_risque: false, obligation_debroussaillement: false, niveau_risque: 'nul' },
        catnat_count: 7, catnat_tronque: false, ppr_count: 1, ppr_tronque: false, gaspar_coverage: 'ok',
      },
      point_origine: 'cadastre',
    },
  };
}

/** Sortie complète (9/9), pour la relance réussie. */
export function sortieM04Complete(): { status: 'ok'; source: string; data: Record<string, unknown> } {
  const s = sortieM04Normale1812();
  const d = s.data as { categories: Record<string, unknown>[]; confiance: Record<string, unknown> };
  d.categories[2] = cat('Pollution', 'faible', 2, 2, 'ok', 'complete');
  d.confiance = { ...d.confiance, criteres_mesures: 9, coverage: 'ok', categories_partielles: [] };
  return s;
}
