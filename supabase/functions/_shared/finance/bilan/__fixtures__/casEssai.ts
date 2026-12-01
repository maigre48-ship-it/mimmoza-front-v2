// supabase/functions/_shared/finance/bilan/__fixtures__/casEssai.ts
// =============================================================================
// Jeux d'essai du mode ombre (T3.5). TOUTES LES VALEURS SONT DES VALEURS D'ESSAI,
// NON REPRÉSENTATIVES (reprises de bilanReference.caracterisation.test.ts).
// Cas A et B : surfaces de la parcelle témoin de Montreuil (SDP 1 134 et 1 248 m²) ;
// cas C : cas construit avec 30 % de logements sociaux.
// Les cas SYNTH-n sont SYNTHÉTIQUES et nommés comme tels.
// =============================================================================
import type { Assumptions } from '../../proForma.ts';
import type { HypothesesRebours } from '../ombre.ts';

export const H = { prix: 5000, cout: 2000, hon: 10, ale: 5, com: 2, ff: 3, fa: 8, marge: 15, taxes: 100_000, vrd: 50_000, demo: 30_000 } as const;
export interface Cas { readonly nom: string; readonly sdp: number; readonly emprise: number; readonly terrain: number; readonly lls: number; readonly prixLls: number | null }
export const CAS_A: Cas = { nom: 'A (Montreuil, SDP 1 134 m²)', sdp: 1134, emprise: 189, terrain: 804, lls: 0, prixLls: null };
export const CAS_B: Cas = { nom: 'B (Montreuil, SDP 1 248 m²)', sdp: 1248, emprise: 208, terrain: 804, lls: 0, prixLls: null };
export const CAS_C: Cas = { nom: 'C (construit, 30 % LLS à 3 000 €/m²)', sdp: 3000, emprise: 600, terrain: 2000, lls: 30, prixLls: 3000 };
export const shabDe = (c: Cas) => Math.round(c.sdp * 0.82 * 100) / 100;

/** Hypothèses du bilan à rebours, en pourcent (serveur). */
export function hypothesesRebours(c: Cas): HypothesesRebours {
  return {
    shab_m2: shabDe(c), sdp_m2: c.sdp, prix_vente_libre_eur_m2_shab: H.prix, part_lls_pct: c.lls, prix_cession_lls_eur_m2_shab: c.prixLls,
    cout_travaux_eur_m2_sdp: H.cout, honoraires_pct_travaux: H.hon, aleas_pct_travaux: H.ale, commercialisation_pct_ca: H.com,
    frais_financiers_pct_ca: H.ff, frais_acquisition_pct_foncier: H.fa, taxes_urbanisme_eur: H.taxes, vrd_eur: H.vrd, demolition_eur: H.demo,
    marge_cible_pct_ca: H.marge, surface_terrain_m2: c.terrain,
  };
}

/**
 * Hypothèses du pro forma « à taux égaux » (comme le test de caractérisation) : postes propres à la page à zéro,
 * VRD et démolition d'essai passés en « divers ».
 */
export function hypothesesProFormaTauxEgaux(c: Cas, foncier: number, surcharge: Partial<Assumptions> = {}): Assumptions {
  return {
    salePriceEurM2Hab: H.prix, commercialisationPct: 100, coefVendable: 1, landPriceEur: foncier,
    notaryFeesPct: H.fa, acquisitionTaxesPct: 0, worksCostEurM2Sdp: H.cout, vrdPct: 0, extPct: 0, contingencyPct: H.ale,
    surveyorEur: 0, geotechEur: 0, moePct: H.hon, betPct: 0, spsCtOpcEur: 0, insuranceDoPct: 0, miscEur: H.vrd + H.demo,
    marketingPctCa: H.com, marketingFixedEur: 0, financingRatePct: H.ff, financingFeesEur: 0,
    taxeAmenagementEurM2Sdp: H.taxes / c.sdp, terrassementEur: 0,
    structureCostEurM2Sdp: 0, facadeCostEurM2: 0, roofTerrasseCostEurM2: 0, roofPenteCostEurM2: 0, balconyCostEurM2: 0,
    windowUnitCostEur: 0, foundationCostEurM2Emprise: 0, soilType: 'normal', parkingType: 'surface', parkingCostPerPlace: 0,
    autoCosts: false, travauxRehabTotal: 0, rehabMode: false, surfaceRehabM2: 0, targetMarginPct: H.marge,
    nbAscenseurs: 0, ascenseurBaseCostEur: 0, nbSousSols: 0, surfaceSousSolM2: 0, coutSousSolEurM2: 0,
    dureeAcquisitionMois: 3, dureePermisMois: 6, dureePurgeMois: 3, dureeTravauxMois: 18, dureeCommercialisationMois: 24,
    margeSecuriteFoncierPct: 15, ...surcharge,
  };
}

/**
 * Hypothèses de la page avec SES postes par défaut (copie des valeurs de DEFAULT_ASSUMPTIONS de
 * BilanPromoteurPage.tsx au 01/12/2026), prix et coût d'essai du cas.
 */
export function hypothesesPageParDefaut(c: Cas, foncier: number, surcharge: Partial<Assumptions> = {}): Assumptions {
  return hypothesesProFormaTauxEgaux(c, foncier, {
    notaryFeesPct: 7.5, vrdPct: 6, extPct: 3, contingencyPct: 3, surveyorEur: 6000, geotechEur: 12000, moePct: 10, betPct: 3,
    spsCtOpcEur: 15000, insuranceDoPct: 2, miscEur: 8000, marketingPctCa: 2, financingRatePct: 4, financingFeesEur: 8000,
    taxeAmenagementEurM2Sdp: 80, targetMarginPct: 18, ...surcharge,
  });
}
