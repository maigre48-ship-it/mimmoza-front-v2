// src/lib/maquette3d-bim/coefficientsRegionauxStudio.ts — MAQUETTE-BIM-2 (11/12/2026)
// =============================================================================
// COPIE (ne pas modifier à la main) de la table des coefficients régionaux du Studio :
//   mimmozia-studio/src/core/bim/prix/coefficientsRegionaux.ts, commit Studio 8c8b9c22 (30/11/2026), corps recopié
//   à l'identique. C'est la table qu'applique le chiffrage du Studio (chiffrage/chiffrer.ts : prix de la grille ×
//   coefficient du département). Elle sert ici au barème de la vue BIM de la maquette quand le département est connu
//   (parcelle choisie : code INSEE). Recopier ce fichier si le Studio change sa table.
// =============================================================================
/* eslint-disable */

/**
 * BIM-02 — COEFFICIENTS RÉGIONAUX PAR DÉPARTEMENT (module PUR).
 *
 * ESTIMATION Mimmoza (ni indice officiel, ni mesure) des écarts courants de prix du bâtiment par rapport à la moyenne
 * métropolitaine (coefficient 1) : tension du marché de la construction, coût de la main-d'œuvre, logistique (îles,
 * montagne). Paris et la petite couronne plus chers, grandes métropoles et zones frontalières / touristiques au-dessus,
 * départements ruraux légèrement en dessous ; outre-mer nettement au-dessus (approvisionnement), valeur très incertaine.
 * À remplacer par vos constats : le coefficient se règle (`reglages.coefficientRegional`).
 * BIM-11 : coefficients des 12 régions métropolitaines hors Île-de-France recalés à mi-chemin sur l'enquête EPTB 2024 du
 * SDES (maisons) ; un écart départemental reste une estimation et ne descend jamais sous le coefficient de sa région.
 */

export const SOURCE_COEFFICIENTS = 'coefficient régional Mimmoza — estimation recalée à mi-chemin sur les écarts régionaux du prix au m² des maisons neuves (SDES, enquête EPTB 2024) ; ni indice officiel ni mesure du logement collectif';
export const SOURCE_COEFFICIENTS_NON_ETAYES = 'coefficient régional Mimmoza — estimation NON étayée par une source publique sur le coût des travaux (Île-de-France : seuls des prix de revient foncier compris sont publiés ; outre-mer : très incertain) ; ni indice officiel ni mesure';

/**
 * Écarts régionaux LUS (SDES, EPTB 2024 : prix TTC de la maison par m² de surface de plancher, métropole = 1 927 €/m²).
 * Ils mêlent prix et gamme de maison (taille, finition) : le recalage BIM-11 ne retient que la MOITIÉ de l'écart —
 * nouveau coefficient = moyenne de l'estimation v1 et du rapport EPTB, arrondie au centième.
 */
export const ECARTS_EPTB_2024: Readonly<Record<string, { readonly prixM2: number; readonly rapport: number; readonly coefV1: number }>> = {
  'Auvergne-Rhône-Alpes': { prixM2: 2063, rapport: 1.071, coefV1: 1.0 },
  'Bourgogne-Franche-Comté': { prixM2: 1922, rapport: 0.997, coefV1: 0.96 },
  'Bretagne': { prixM2: 2010, rapport: 1.043, coefV1: 0.98 },
  'Centre-Val de Loire': { prixM2: 1685, rapport: 0.874, coefV1: 0.96 },
  'Corse': { prixM2: 2158, rapport: 1.12, coefV1: 1.1 },
  'Grand Est': { prixM2: 1973, rapport: 1.024, coefV1: 0.98 },
  'Hauts-de-France': { prixM2: 1795, rapport: 0.932, coefV1: 0.97 },
  'Normandie': { prixM2: 1759, rapport: 0.913, coefV1: 0.97 },
  'Nouvelle-Aquitaine': { prixM2: 1863, rapport: 0.967, coefV1: 0.98 },
  'Occitanie': { prixM2: 1796, rapport: 0.932, coefV1: 0.98 },
  'Pays de la Loire': { prixM2: 1984, rapport: 1.03, coefV1: 0.98 },
  'Provence-Alpes-Côte d’Azur': { prixM2: 2156, rapport: 1.119, coefV1: 1.03 },
};
/** Île-de-France (EPTB maisons : 1 867 €/m², rapport 0,969) et DROM (1 642, rapport 0,852) : NON recalés — voir le journal. */
const REGIONS_ETAYEES: ReadonlySet<string> = new Set(Object.keys(ECARTS_EPTB_2024));

/** Coefficient de base par région (code INSEE de région 2016). */
const REGIONS: Readonly<Record<string, { readonly nom: string; readonly coef: number; readonly departements: readonly string[] }>> = {
  '11': { nom: 'Île-de-France', coef: 1.06, departements: ['75', '77', '78', '91', '92', '93', '94', '95'] },
  '24': { nom: 'Centre-Val de Loire', coef: 0.92, departements: ['18', '28', '36', '37', '41', '45'] },
  '27': { nom: 'Bourgogne-Franche-Comté', coef: 0.98, departements: ['21', '25', '39', '58', '70', '71', '89', '90'] },
  '28': { nom: 'Normandie', coef: 0.94, departements: ['14', '27', '50', '61', '76'] },
  '32': { nom: 'Hauts-de-France', coef: 0.95, departements: ['02', '59', '60', '62', '80'] },
  '44': { nom: 'Grand Est', coef: 1.0, departements: ['08', '10', '51', '52', '54', '55', '57', '67', '68', '88'] },
  '52': { nom: 'Pays de la Loire', coef: 1.01, departements: ['44', '49', '53', '72', '85'] },
  '53': { nom: 'Bretagne', coef: 1.01, departements: ['22', '29', '35', '56'] },
  '75': { nom: 'Nouvelle-Aquitaine', coef: 0.97, departements: ['16', '17', '19', '23', '24', '33', '40', '47', '64', '79', '86', '87'] },
  '76': { nom: 'Occitanie', coef: 0.96, departements: ['09', '11', '12', '30', '31', '32', '34', '46', '48', '65', '66', '81', '82'] },
  '84': { nom: 'Auvergne-Rhône-Alpes', coef: 1.04, departements: ['01', '03', '07', '15', '26', '38', '42', '43', '63', '69', '73', '74'] },
  '93': { nom: 'Provence-Alpes-Côte d’Azur', coef: 1.07, departements: ['04', '05', '06', '13', '83', '84'] },
  '94': { nom: 'Corse', coef: 1.11, departements: ['2A', '2B'] },
  '01': { nom: 'Guadeloupe', coef: 1.25, departements: ['971'] },
  '02': { nom: 'Martinique', coef: 1.25, departements: ['972'] },
  '03': { nom: 'Guyane', coef: 1.3, departements: ['973'] },
  '04': { nom: 'La Réunion', coef: 1.25, departements: ['974'] },
  '06': { nom: 'Mayotte', coef: 1.3, departements: ['976'] },
};

/** Écarts propres à certains départements (remplacent le coefficient de la région). */
const PARTICULIERS: Readonly<Record<string, number>> = {
  '75': 1.15, '92': 1.12, '93': 1.08, '94': 1.1, '77': 1.04, '78': 1.06, '91': 1.04, '95': 1.04,
  '69': 1.04, '74': 1.08, '73': 1.06, '38': 1.02, '01': 1.02,
  '06': 1.08, '13': 1.05, '83': 1.05, '84': 1.0, '04': 1.0, '05': 1.02,
  '33': 1.02, '64': 1.03, '17': 1.0, '40': 1.0, '31': 1.01, '34': 1.02, '44': 1.01, '35': 1.0, '67': 1.0, '68': 1.0,
  '59': 0.99, '57': 0.99,
};

export interface CoefficientRegional { readonly departement: string; readonly region: string | null; readonly coefficient: number; readonly connu: boolean; readonly source: string }

/** Normalise « 1 » → « 01 », « 2a » → « 2A », garde « 971 ». `null` si invalide. */
export function normaliserDepartement(d: string | null | undefined): string | null {
  if (d === null || d === undefined) return null;
  const t = String(d).trim().toUpperCase();
  if (/^\d$/.test(t)) return `0${t}`;
  if (/^(\d{2}|2[AB]|97[1-6])$/.test(t)) return t;
  return null;
}

export function coefficientRegional(departement: string | null | undefined): CoefficientRegional {
  const d = normaliserDepartement(departement);
  if (d !== null) {
    for (const [, r] of Object.entries(REGIONS).sort(([a], [b]) => (a < b ? -1 : 1))) {
      if (r.departements.includes(d)) return { departement: d, region: r.nom, coefficient: Math.max(PARTICULIERS[d] ?? r.coef, REGIONS_ETAYEES.has(r.nom) ? r.coef : 0), connu: true, source: REGIONS_ETAYEES.has(r.nom) ? SOURCE_COEFFICIENTS : SOURCE_COEFFICIENTS_NON_ETAYES };
    }
  }
  return { departement: d ?? String(departement ?? ''), region: null, coefficient: 1, connu: false, source: 'département inconnu ou non renseigné : coefficient 1 (moyenne métropolitaine)' };
}

/** Tous les départements couverts (contrôle). */
export function departementsCouverts(): string[] {
  return Object.values(REGIONS).flatMap((r) => r.departements).sort();
}
