// supabase/functions/_shared/georisques/fixtures/reel-risques4-20261204.ts
// =============================================================
// RISQUES-4 — réponses RÉELLES de l'API Géorisques v1 (BRGM / ministère de la Transition écologique, données publiques,
// Licence Ouverte 2.0), lues le 04/12/2026 avec l'outil de lecture web (ni la VM ni le conteneur n'atteignent
// georisques.gouv.fr).
// « verbatim » : JSON recopié tel que renvoyé. « reconstitué » : l'outil a refusé de recopier le corps entier ; le JSON
// est reconstitué champ par champ à partir des valeurs qu'il a rendues (mêmes clés, mêmes valeurs, ordre non garanti).
// Point Paris : 29 avenue Georges Mandel, 75016 (IDU 75116000DT0032), coordonnées approchées 48.8638, 2.2797.
// Point Ascain : centre de 64065000AI0001 calculé sur le contour cadastral IGN (apicarto, 04/12) : 43.34837, -1.62147.
// =============================================================

/** verbatim — GET /api/v1/gaspar/pprn?codeInsee=75116&page=1&page_size=10 (arrondissement : rien). */
export const PPRN_75116 = { totalElements: 0, totalPages: 0, pageNumber: 0, pageSize: 10, content: [] as unknown[] };

/** verbatim — GET /api/v1/gaspar/pprn?codeInsee=75056&page=1&page_size=10 (commune : 3 PPR dont le PPRI). */
export const PPRN_75056 = {"totalElements":3,"totalPages":1,"pageNumber":0,"pageSize":10,"content":[{"idGaspar":"75DGPR19750002","libPpr":"R111.3 - Dissolution de gypse","modeleProcedure":"PPRN-Mvt","libBassinRisques":"-","etatRevision":false,"supExists":true,"zonageReglementaire":{"zoneRegExists":true,"listTypeReg":[{"code":"02","libelle":"Prescriptions","nom":"Zones de risques liés à l'existence de poches de dissolution de gypse antéludien","codeZone":null}]},"departementPilote":{"codeDepartementPilote":"75","libelleDepartementPilote":"PARIS"},"dateModification":"03/06/2025","listePprRevises":[]},{"idGaspar":"75DGPR19880002","libPpr":"R111.3 - Anciennes carrières","modeleProcedure":"PPRN-Mvt","libBassinRisques":"-","etatRevision":false,"supExists":true,"zonageReglementaire":{"zoneRegExists":true,"listTypeReg":[{"code":"02","libelle":"Prescriptions","nom":"Zone d'anciennes carrières","codeZone":null}]},"departementPilote":{"codeDepartementPilote":"75","libelleDepartementPilote":"PARIS"},"dateModification":"03/06/2025","listePprRevises":[]},{"idGaspar":"75DGPR20130001","libPpr":"PPRi de Paris - Révision ","modeleProcedure":"PPRN-I","libBassinRisques":"Seine","etatRevision":true,"supExists":true,"zonageReglementaire":{"zoneRegExists":true,"listTypeReg":[{"code":"02","libelle":"Prescriptions","nom":"Zone verte","codeZone":"Zone verte"}]},"departementPilote":{"codeDepartementPilote":"75","libelleDepartementPilote":"PARIS"},"dateModification":"28/01/2025","listePprRevises":["75DGPR19980022"]}]};

/** verbatim — GET /api/v1/gaspar/pprn?latitude=48.8638&longitude=2.2797&page=1&page_size=10 (au point : PAS le PPRI). */
export const PPRN_POINT_PARIS_MANDEL = {"totalElements":1,"totalPages":1,"pageNumber":0,"pageSize":10,"content":[{"idGaspar":"75DGPR19880002","libPpr":"R111.3 - Anciennes carrières","modeleProcedure":"PPRN-Mvt","libBassinRisques":"-","etatRevision":false,"supExists":true,"zonageReglementaire":{"zoneRegExists":true,"listTypeReg":[{"code":"02","libelle":"Prescriptions","nom":"Zone d'anciennes carrières","codeZone":null}]},"departementPilote":{"codeDepartementPilote":"75","libelleDepartementPilote":"PARIS"},"dateModification":"03/06/2025","listePprRevises":[]}]};

/** verbatim — GET /api/v1/gaspar/catnat?code_insee=75116&page=1&page_size=10 (arrondissement : rien). */
export const CATNAT_75116 = {"results":0,"page":1,"total_pages":0,"data":[] as unknown[],"response_code":200,"message":null,"next":null,"previous":null};

/** verbatim — GET /api/v1/gaspar/catnat?code_insee=75056&page=1&page_size=10 (commune : 20 arrêtés, page 1 sur 2). */
export const CATNAT_75056_P1 = {"results":20,"page":1,"total_pages":2,"data":[{"code_national_catnat":"INTE0100460A","date_debut_evt":"06/07/2001","date_fin_evt":"07/07/2001","date_publication_arrete":"06/08/2001","date_publication_jo":"11/08/2001","libelle_risque_jo":"Inondations et/ou Coulées de Boue","code_insee":"75056","libelle_commune":"Paris"},{"code_national_catnat":"INTE0300592A","date_debut_evt":"31/05/2003","date_fin_evt":"31/05/2003","date_publication_arrete":"03/10/2003","date_publication_jo":"19/10/2003","libelle_risque_jo":"Inondations et/ou Coulées de Boue","code_insee":"75056","libelle_commune":"Paris"},{"code_national_catnat":"INTE0600132A","date_debut_evt":"01/07/2003","date_fin_evt":"30/09/2003","date_publication_arrete":"02/03/2006","date_publication_jo":"11/03/2006","libelle_risque_jo":"Sécheresse","code_insee":"75056","libelle_commune":"Paris"},{"code_national_catnat":"INTE0600186A","date_debut_evt":"23/06/2005","date_fin_evt":"23/06/2005","date_publication_arrete":"11/04/2006","date_publication_jo":"22/04/2006","libelle_risque_jo":"Inondations et/ou Coulées de Boue","code_insee":"75056","libelle_commune":"Paris"},{"code_national_catnat":"INTE1615488A","date_debut_evt":"28/05/2016","date_fin_evt":"05/06/2016","date_publication_arrete":"08/06/2016","date_publication_jo":"09/06/2016","libelle_risque_jo":"Inondations et/ou Coulées de Boue","code_insee":"75056","libelle_commune":"Paris"},{"code_national_catnat":"INTE1804348A","date_debut_evt":"15/01/2018","date_fin_evt":"05/02/2018","date_publication_arrete":"14/02/2018","date_publication_jo":"15/02/2018","libelle_risque_jo":"Inondations et/ou Coulées de Boue","code_insee":"75056","libelle_commune":"Paris"},{"code_national_catnat":"INTE1831446A","date_debut_evt":"27/07/2018","date_fin_evt":"27/07/2018","date_publication_arrete":"26/11/2018","date_publication_jo":"07/12/2018","libelle_risque_jo":"Inondations et/ou Coulées de Boue","code_insee":"75056","libelle_commune":"Paris"},{"code_national_catnat":"INTE1831446A","date_debut_evt":"09/07/2017","date_fin_evt":"10/07/2017","date_publication_arrete":"26/11/2018","date_publication_jo":"07/12/2018","libelle_risque_jo":"Inondations et/ou Coulées de Boue","code_insee":"75056","libelle_commune":"Paris"},{"code_national_catnat":"INTE9200482A","date_debut_evt":"31/05/1992","date_fin_evt":"01/06/1992","date_publication_arrete":"20/10/1992","date_publication_jo":"05/11/1992","libelle_risque_jo":"Inondations et/ou Coulées de Boue","code_insee":"75056","libelle_commune":"Paris"},{"code_national_catnat":"INTE9200533A","date_debut_evt":"25/05/1992","date_fin_evt":"25/05/1992","date_publication_arrete":"24/12/1992","date_publication_jo":"16/01/1993","libelle_risque_jo":"Inondations et/ou Coulées de Boue","code_insee":"75056","libelle_commune":"Paris"}],"response_code":200,"message":null,"next":"http://api-georisques.bike-prod.brgm.fr/api/v1/gaspar/catnat?code_insee=75056&page_size=10&page=2","previous":null};

/** reconstitué — GET /api/v1/gaspar/risques?code_insee=75056 (arrondissement 75116 : 0 résultat, verbatim). */
export const RISQUES_75056 = {"results":1,"page":1,"total_pages":1,"data":[{"risques_detail":[{"num_risque":"11","libelle_risque_long":"Inondation","zone_sismicite":null},{"num_risque":"24","libelle_risque_long":"Transport de marchandises dangereuses","zone_sismicite":null}],"code_insee":"75056","libelle_commune":"PARIS"}],"response_code":200,"message":null,"next":null,"previous":null};
export const RISQUES_75116 = {"results":0,"page":1,"total_pages":0,"data":[] as unknown[],"response_code":200,"message":null,"next":null,"previous":null};

/** reconstitué — GET /api/v1/radon?code_insee=75116 (classe 1) ; 75056 → 0 résultat. */
export const RADON_75116 = {"results":1,"page":1,"total_pages":1,"data":[{"classe_potentiel":"1","code_insee":"75116","libelle_commune":null}],"response_code":200,"message":null,"next":null,"previous":null};
export const RADON_75056 = {"results":0,"page":1,"total_pages":0,"data":[] as unknown[],"response_code":200,"message":null,"next":null,"previous":null};

/** reconstitué — GET /api/v1/zonage_sismique?code_insee=75116 (zone 1) ; 75056 → 0 résultat (verbatim). */
export const SISMIQUE_75116 = {"results":1,"page":1,"total_pages":1,"data":[{"code_insee":"75116","libelle_commune":"PARIS 16E ARRONDISSEMENT","code_zone":"1","zone_sismicite":"1 - TRES FAIBLE"}],"response_code":200,"message":null,"next":null,"previous":null};
export const SISMIQUE_75056 = {"results":0,"page":1,"total_pages":0,"data":[] as unknown[],"response_code":200,"message":null,"next":null,"previous":null};

/** verbatim — GET /api/v1/gaspar/pprn?codeInsee=64065&page=1&page_size=10. */
export const PPRN_64065 = {"totalElements":2,"totalPages":1,"pageNumber":0,"pageSize":10,"content":[{"idGaspar":"64DDTM19870003","libPpr":"PPR - ASCAIN","modeleProcedure":"PPRN-I","libBassinRisques":"Nivelle","etatRevision":false,"supExists":true,"zonageReglementaire":{"zoneRegExists":false,"listTypeReg":[] as unknown[]},"departementPilote":{"codeDepartementPilote":"64","libelleDepartementPilote":"PYRENEES-ATLANTIQUES"},"dateModification":"05/05/2025","listePprRevises":[] as string[]},{"idGaspar":"64DDTM20160015","libPpr":"PPRi - ASCAIN (révision)","modeleProcedure":"PPRN-I","libBassinRisques":"Bassin de la Nivelle","etatRevision":true,"supExists":false,"zonageReglementaire":{"zoneRegExists":false,"listTypeReg":[] as unknown[]},"departementPilote":{"codeDepartementPilote":"64","libelleDepartementPilote":"PYRENEES-ATLANTIQUES"},"dateModification":"15/04/2025","listePprRevises":["64DDTM19870003"]}]};

/**
 * reconstitué — GET /api/v1/gaspar/pprn?latitude=43.34837&longitude=-1.62147&page=1&page_size=10 (centre de AI 0001).
 * L'outil a rendu : totalElements 2, idGaspar 64DDTM19870003 et 64DDTM20160015, mêmes champs que la liste communale.
 * Aussi constaté : latitude=43.3486&longitude=-1.6214 → les deux ; latitude=43.3468&longitude=-1.6245 (AP 0350) →
 * 64DDTM20160015 seul (comme le 02/12, fixtures URBA-3) ; latitude=43.309&longitude=-1.635 → 0.
 */
export const PPRN_POINT_ASCAIN_AI0001 = { ...PPRN_64065 };

/** Décomptes constatés le 04/12 (results / totalElements), pour la table d'indexation de _shared/georisques/insee.ts. */
export const INDEXATION_CONSTATEE_20261204 = {
  'gaspar/catnat': { '75116': 0, '75056': 20, '69383': 0, '69123': 24 },
  'gaspar/pprn': { '75116': 0, '75056': 3, '13208': 0, '13055': 5, '64065': 2 },
  'gaspar/risques': { '75116': 0, '75056': 1 },
  radon: { '75116': 1, '75056': 0, '69383': 1, '69123': 0, '13208': 1, '13055': 0 },
  zonage_sismique: { '75116': 1, '75056': 0, '69383': 0, '69123': 1, '13208': 0, '13055': 1 },
} as const;
