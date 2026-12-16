// supabase/functions/_shared/finance/bilan/defauts.ts
// =============================================================================
// Valeurs par défaut du moteur de bilan unique — AUCUNE N'EST INVENTÉE.
// Chaque valeur reprend l'existant, avec sa source. Les postes de la page
// « Bilan promoteur » sont comptés par défaut, chacun modifiable (D-5, question 3).
// Un poste du § 16 sans valeur dans l'existant vaut 0 € et est signalé
// « non renseigné » : il n'est jamais chiffré par un taux supposé.
// =============================================================================

export interface Defaut {
  readonly valeur: number;
  readonly unite: string;
  readonly libelle: string;
  readonly origine: string;
}

const PAGE = 'BilanPromoteurPage.tsx, DEFAULT_ASSUMPTIONS';
const REFS = 'promoteur/shared/constructionCostRefs.ts';
const NON_RENSEIGNE = 'absent de l\'existant : 0 € tant que non saisi (signalé)';

export const DEFAUTS = {
  // ── Foncier ──
  fraisAcquisitionPct: { valeur: 7.5, unite: '%', libelle: 'Frais d\'acquisition (notaire)', origine: `${PAGE} notaryFeesPct ; défaut moteur proForma.ts pct(…, 7.5)` },
  droitsPct: { valeur: 0, unite: '%', libelle: 'Droits et taxes d\'acquisition', origine: `${PAGE} acquisitionTaxesPct` },
  honorairesNegociationEur: { valeur: 0, unite: '€', libelle: 'Honoraires de négociation foncière', origine: NON_RENSEIGNE },
  demolitionEur: { valeur: 0, unite: '€', libelle: 'Démolition', origine: NON_RENSEIGNE },
  depollutionEur: { valeur: 0, unite: '€', libelle: 'Dépollution', origine: NON_RENSEIGNE },
  liberationEur: { valeur: 0, unite: '€', libelle: 'Libération du terrain', origine: NON_RENSEIGNE },
  tvaFoncierPct: { valeur: 0, unite: '%', libelle: 'TVA sur le prix du foncier', origine: 'bilan promoteur HT de l\'existant (chiffrageVersBilan.ts : « le bilan reste HT ») ; vendeur supposé non assujetti' },
  // ── Construction ──
  coutTravauxEurM2Sdp: { valeur: 1850, unite: '€/m² SDP', libelle: 'Coût des travaux (forfait tout compris)', origine: `${REFS} COUT_BATIMENT_REF_EUR_M2_SDP` },
  coefficientRegional: { valeur: 1, unite: '×', libelle: 'Coefficient régional', origine: 'proForma.ts regionFactor = 1' },
  vrdPct: { valeur: 6, unite: '% travaux', libelle: 'VRD / raccordements', origine: `${PAGE} vrdPct` },
  exterieursPct: { valeur: 3, unite: '% travaux', libelle: 'Aménagements extérieurs', origine: `${PAGE} extPct` },
  aleasPct: { valeur: 3, unite: '% travaux', libelle: 'Aléas travaux', origine: `${PAGE} contingencyPct` },
  tvaTravauxPct: { valeur: 20, unite: '%', libelle: 'TVA sur travaux', origine: 'src/lib/bim/commandesBim.ts TAUX_TVA_ADMIS (taux normal) ; tauxTVA 0,2 du chiffrage d\'essai' },
  // ── Honoraires et études ──
  moePct: { valeur: 10, unite: '% travaux', libelle: 'MOE / architecte', origine: `${PAGE} moePct` },
  betPct: { valeur: 3, unite: '% travaux', libelle: 'BET', origine: `${PAGE} betPct` },
  geometreEur: { valeur: 6000, unite: '€', libelle: 'Géomètre', origine: `${PAGE} surveyorEur` },
  etudeSolEur: { valeur: 12000, unite: '€', libelle: 'Étude de sol (géotechnique)', origine: `${PAGE} geotechEur` },
  spsCtOpcEur: { valeur: 15000, unite: '€', libelle: 'SPS / CT / OPC', origine: `${PAGE} spsCtOpcEur` },
  assuranceDoPct: { valeur: 2, unite: '% travaux', libelle: 'Assurance dommages-ouvrage', origine: `${PAGE} insuranceDoPct` },
  diversEur: { valeur: 8000, unite: '€', libelle: 'Divers montage', origine: `${PAGE} miscEur` },
  tvaHonorairesPct: { valeur: 20, unite: '%', libelle: 'TVA sur honoraires', origine: 'src/lib/bim/commandesBim.ts TAUX_TVA_ADMIS (taux normal)' },
  // ── Commercial, taxes, structure ──
  commercialisationPctCa: { valeur: 5, unite: '% CA', libelle: 'Commercialisation', origine: `${PAGE} marketingPctCa (5 % : décision D2 d'Albé, intégration 5)` },
  commercialisationFixeEur: { valeur: 0, unite: '€', libelle: 'Commercialisation (forfait)', origine: `${PAGE} marketingFixedEur` },
  communicationEur: { valeur: 0, unite: '€', libelle: 'Communication', origine: NON_RENSEIGNE },
  taxeAmenagementEurM2Sdp: { valeur: 80, unite: '€/m² SDP', libelle: 'Taxe d\'aménagement', origine: `${REFS} TAXE_AMENAGEMENT_EUR_M2_SDP` },
  taxesAutresEur: { valeur: 0, unite: '€', libelle: 'Autres taxes (forfait)', origine: NON_RENSEIGNE },
  fraisStructureEur: { valeur: 0, unite: '€', libelle: 'Frais de structure (forfait)', origine: NON_RENSEIGNE },
  fraisStructurePctCa: { valeur: 0, unite: '% CA', libelle: 'Frais de structure (% CA)', origine: NON_RENSEIGNE },
  tvaCommercialPct: { valeur: 20, unite: '%', libelle: 'TVA sur frais commerciaux', origine: 'src/lib/bim/commandesBim.ts TAUX_TVA_ADMIS (taux normal)' },
  // ── Financement ──
  tauxCreditPct: { valeur: 4, unite: '%/an', libelle: 'Taux du crédit', origine: `${PAGE} financingRatePct (lu ici comme un taux ANNUEL appliqué à l'encours)` },
  fraisDossierEur: { valeur: 8000, unite: '€', libelle: 'Frais de dossier / garanties (forfait)', origine: `${PAGE} financingFeesEur` },
  commissionEngagementPct: { valeur: 0, unite: '%', libelle: 'Commission d\'engagement', origine: NON_RENSEIGNE },
  garantiePct: { valeur: 0, unite: '% CA', libelle: 'Garantie financière d\'achèvement', origine: NON_RENSEIGNE },
  // BANQUE-GFA-CHAT-1 : lu SEULEMENT quand un montant est saisi (jamais appliqué par défaut).
  garantieEur: { valeur: 0, unite: '€', libelle: 'Garantie financière d\'achèvement (montant)', origine: NON_RENSEIGNE },
  fraisBancairesEur: { valeur: 0, unite: '€', libelle: 'Frais bancaires', origine: NON_RENSEIGNE },
  // ── Planning (ÉV.4 de la page) ──
  dureeAcquisitionMois: { valeur: 3, unite: 'mois', libelle: 'Durée d\'acquisition', origine: `${PAGE} dureeAcquisitionMois` },
  dureePermisMois: { valeur: 6, unite: 'mois', libelle: 'Durée du permis', origine: `${PAGE} dureePermisMois` },
  dureePurgeMois: { valeur: 3, unite: 'mois', libelle: 'Durée de purge des recours', origine: `${PAGE} dureePurgeMois` },
  dureeTravauxMois: { valeur: 18, unite: 'mois', libelle: 'Durée des travaux', origine: `${PAGE} dureeTravauxMois` },
  dureeCommercialisationMois: { valeur: 24, unite: 'mois', libelle: 'Durée de commercialisation', origine: `${PAGE} dureeCommercialisationMois` },
  // ── VEFA ──
  plafondAvantLivraisonPct: { valeur: 95, unite: '% prix', libelle: 'Plafond des appels de fonds avant livraison (VEFA)', origine: 'ARCHITECTURE_CIBLE.md § 8.2 (plafonds réglementaires VEFA 35/70/95 %, solde à la livraison) — hypothèse modifiable' },
  // ── TVA des recettes ──
  tvaRecettePct: { valeur: 20, unite: '%', libelle: 'TVA des ventes (taux normal)', origine: 'marchand/services/taxEngine.ts vatRatePct 20 ; commandesBim.ts TAUX_TVA_ADMIS' },
  // ── Objectif ──
  margeCiblePctCa: { valeur: 18, unite: '% CA', libelle: 'Marge cible', origine: `${PAGE} targetMarginPct ; proForma.ts pct(…, 18)` },
} as const satisfies Record<string, Defaut>;

export type CleDefaut = keyof typeof DEFAUTS;

/** Steps de sensibilité par défaut : ± 5 % (stress de la page) et ± 10 % (scénario « travaux +10 % » du tchat). */
export const PAS_SENSIBILITE_DEFAUT: readonly number[] = [-0.1, -0.05, 0.05, 0.1];
