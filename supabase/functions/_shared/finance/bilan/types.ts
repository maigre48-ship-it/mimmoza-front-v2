// supabase/functions/_shared/finance/bilan/types.ts
// =============================================================================
// T3.5 / T3.6 — Moteur de bilan unique : types d'entrée et de sortie.
// Module PUR (aucune dépendance, aucun accès réseau, navigateur ou horloge) :
// importable par les Edge Functions (Deno, chemins relatifs en .ts), par le
// front (alias Vite `@shared/finance/bilan/...`) et par Node (`node --test`).
//
// Conventions :
//   · montants en euros, HT sauf mention contraire ; pourcentages en POURCENT
//     (8 = 8 %), jamais en fraction (le chiffrage BIM, en fractions, est
//     converti par `constructionDepuisChiffrage`) ;
//   · une hypothèse absente (undefined) prend la valeur par défaut documentée
//     dans `defauts.ts` (source « défaut ») ; une valeur fournie, même 0, est
//     « saisie » ; tout montant produit par le moteur est « calculé ».
// =============================================================================

/** Provenance d'une hypothèse ou d'un montant. */
export type Provenance = 'saisi' | 'calcule' | 'defaut';

/** Un montant de sortie : valeur arrondie au centime, formule en clair, provenance. */
export interface Montant {
  readonly valeur: number;
  readonly formule: string;
  readonly source: Provenance;
  /** D'où vient la valeur (fichier de l'existant pour un défaut, chiffrage BIM, saisie…). */
  readonly origine?: string;
}

/** Hypothèse résolue (entrée + défaut). */
export interface HypotheseResolue {
  readonly cle: string;
  readonly libelle: string;
  readonly valeur: number | string | null;
  readonly unite: string;
  readonly source: Provenance;
  readonly origine: string;
}

/** Types de lots vendus (cahier § 16 « Recettes » : logements, commerces, parkings, annexes, autres). */
export type TypeLot = 'libre' | 'social' | 'commerce' | 'parking' | 'annexe' | 'autre';

/** Mode d'encaissement d'une recette. */
export type ModeEncaissement =
  /** VEFA : appels de fonds selon l'avancement (plafonds réglementaires par défaut). */
  | 'vefa'
  /** Tout le prix à la livraison (ou à la vente si elle est postérieure). */
  | 'livraison'
  /** Tout le prix à la signature de la vente. */
  | 'vente';

export interface RecetteLot {
  readonly type: TypeLot;
  readonly libelle?: string;
  /** Surface vendue (m² SHAB ou utile) × prix au m²… */
  readonly surfaceM2?: number;
  readonly prixEurM2?: number;
  /** …ou nombre × prix unitaire (parkings, caves)… */
  readonly nombre?: number;
  readonly prixUnitaireEur?: number;
  /** …ou montant global. */
  readonly montantEur?: number;
  /** Base du prix saisi (défaut HT). */
  readonly basePrix?: 'HT' | 'TTC';
  /** Taux de TVA du lot (%). Défaut : 20 % sauf logement social (à saisir, pas de défaut). */
  readonly tvaPct?: number;
  /** Nombre de lots (pour le seuil de rentabilité exprimé en lots). */
  readonly nbLots?: number;
  readonly encaissement?: ModeEncaissement;
  /** Calendrier de vente propre au lot (sinon celui du planning). Mois comptés depuis le mois 0. */
  readonly debutVenteMois?: number;
  readonly dureeVenteMois?: number;
}

/** Sous-ensemble structurel du contrat `mimmoza-chiffrage` v1 (src/lib/bim/contratChiffrage.ts). */
export interface ChiffrageV1 {
  readonly format: 'mimmoza-chiffrage';
  readonly version: 1;
  readonly niveau: string;
  readonly empreinte: string;
  readonly empreinteModele: string;
  readonly dateValeur: string;
  readonly coefficientRegional: number;
  readonly lots: readonly { readonly lot: string; readonly libelle: string; readonly montantHT: number; readonly partMesuree: number }[];
  readonly totalHT: number;
  readonly aleas: { readonly taux: number; readonly montantHT: number };
  readonly totalAvecAleasHT: number;
  readonly tauxTVA: number;
  readonly totalTTC: number;
}

/** Poste de travaux par lot (corps d'état, ou poste du § 16 : terrassement, gros œuvre, façades…). */
export interface LotTravaux {
  readonly code?: string;
  readonly libelle: string;
  readonly montantHT: number;
  readonly origine?: string;
}

/** Base du coût des travaux (avant VRD, extérieurs, aléas et postes directs). */
export type BaseTravaux =
  | { readonly mode: 'ratio'; readonly coutEurM2Sdp?: number; readonly coefficientRegional?: number }
  | { readonly mode: 'lots'; readonly lots: readonly LotTravaux[] }
  | { readonly mode: 'montant'; readonly montantHT: number; readonly libelle?: string }
  | { readonly mode: 'chiffrage'; readonly chiffrage: ChiffrageV1 };

export interface EntreesFoncier {
  /** Prix d'acquisition HT. null = inconnu (seule l'inversion « à rebours » reste possible). */
  readonly prixEur: number | null;
  /** Frais d'acquisition (notaire), % du prix. */
  readonly fraisAcquisitionPct?: number;
  /** Droits et taxes d'acquisition, % du prix. */
  readonly droitsPct?: number;
  readonly honorairesNegociationEur?: number;
  readonly demolitionEur?: number;
  readonly depollutionEur?: number;
  readonly liberationEur?: number;
  /** TVA grevant le prix du foncier (%) — 0 par défaut (vendeur non assujetti). */
  readonly tvaPct?: number;
  /** BILAN-2 : droit fixe d'enregistrement (€), ex. 125 € pour un assujetti qui prend l'engagement de construire
   *  (CGI art. 1594-0 G A et 691 bis ; BOI-ENR-DMTOI-10-40). Absent : aucune ligne. */
  readonly droitFixeEur?: number;
}

export interface EntreesSurfaces {
  readonly sdpM2: number | null;
  readonly shabM2?: number | null;
  readonly terrainM2?: number | null;
}

export interface EntreesConstruction {
  readonly base: BaseTravaux;
  readonly vrdPct?: number;
  readonly vrdEur?: number;
  readonly exterieursPct?: number;
  readonly aleasPct?: number;
  readonly terrassementEur?: number;
  readonly stationnementsEur?: number;
  readonly ascenseursEur?: number;
  readonly sousSolEur?: number;
  readonly amenagementsEur?: number;
  readonly tvaPct?: number;
  /** Courbe d'avancement des travaux. */
  readonly courbe?: 'lineaire' | 's';
}

export interface EntreesHonoraires {
  /** Maîtrise d'œuvre / architecte, % de la base travaux. */
  readonly moePct?: number;
  /** Bureaux d'études techniques, % de la base travaux. */
  readonly betPct?: number;
  readonly geometreEur?: number;
  readonly etudeSolEur?: number;
  /** Coordination SPS, contrôle technique, OPC (forfait). */
  readonly spsCtOpcEur?: number;
  /** Assurance dommages-ouvrage, % de la base travaux. */
  readonly assuranceDoPct?: number;
  /** Divers montage (forfait). */
  readonly diversEur?: number;
  readonly tvaPct?: number;
}

export interface EntreesCommercial {
  readonly commercialisationPctCa?: number;
  readonly commercialisationFixeEur?: number;
  readonly communicationEur?: number;
  readonly taxeAmenagementEurM2Sdp?: number;
  readonly taxesAutresEur?: number;
  readonly fraisStructureEur?: number;
  readonly fraisStructurePctCa?: number;
  /** Autres coûts déclarés (forfait, adaptateur du tchat). */
  readonly autresEur?: number;
  readonly tvaPct?: number;
  /** BILAN-2 : taxe d'aménagement et redevance d'archéologie préventive au calcul réglementaire.
   *  Fournie, elle REMPLACE le forfait `taxeAmenagementEurM2Sdp`. */
  readonly taxeAmenagement?: TaxeAmenagementDetail;
}

/**
 * BILAN-2 — taxe d'aménagement (C. urb. L. 331-1 s., CGI art. 1635 quater A s.) et RAP (C. patrimoine L. 524-7) :
 * assiette = (surface taxable − 50 % × surface abattue) × valeur forfaitaire de l'année ;
 * TA = assiette × (taux communal + taux départemental) ; RAP = assiette × taux RAP.
 */
export interface TaxeAmenagementDetail {
  readonly surfaceTaxableM2: number;
  /** Surface bénéficiant de l'abattement de 50 % (logements aidés, 100 premiers m² d'une résidence principale). */
  readonly surfaceAbattueM2?: number;
  readonly valeurForfaitaireEurM2: number;
  readonly tauxCommunalPct: number;
  readonly tauxDepartementalPct: number;
  readonly tauxRapPct: number;
}

/**
 * Règle des frais financiers.
 *  · 'encours'  (D-5, défaut) : intérêts = Σ encours de crédit du mois × taux annuel / 12 ;
 *  · 'pctCa'    (compatibilité bilan à rebours) : % du CA ;
 *  · 'proforma' (compatibilité page Bilan promoteur) : taux × (foncier acte en main + 0,5 × total travaux) ;
 *  · 'montant'  (compatibilité tchat) : montant déclaré.
 * Les trois derniers modes ne servent qu'au mode ombre (mesure des écarts de règle).
 */
export type ModeFraisFinanciers = 'encours' | 'pctCa' | 'proforma' | 'montant';

export interface EntreesFinancement {
  readonly mode?: ModeFraisFinanciers;
  /** Taux annuel du crédit (%). */
  readonly tauxCreditPct?: number;
  /** Apport en fonds propres (€). Absent : aucun apport, l'encours est porté par le crédit. */
  readonly fondsPropresEur?: number;
  /** Plafond du crédit (€). Absent : non plafonné. Au-delà, complément de fonds propres. */
  readonly plafondCreditEur?: number;
  /** Commission d'engagement, % du plafond (ou du besoin maximal si non plafonné), payée à l'acte. */
  readonly commissionEngagementPct?: number;
  /** Frais de dossier, garanties forfaitaires (€). */
  readonly fraisDossierEur?: number;
  /** Garantie financière d'achèvement, % du CA HT, payée au début des travaux. */
  readonly garantiePct?: number;
  /**
   * BANQUE-GFA-CHAT-1 : garantie financière d'achèvement en MONTANT forfaitaire (€), payée au début des travaux,
   * exclusive de `garantiePct` (si les deux sont saisis, le montant est retenu et un avertissement le dit ; l'outil du
   * chat refuse ce cas avant d'appeler le moteur). Absent : rien ne change.
   */
  readonly garantieEur?: number;
  readonly fraisBancairesEur?: number;
  /** Mode 'pctCa' : % du CA. */
  readonly pctCa?: number;
  /** Mode 'montant' : montant déclaré. */
  readonly montantEur?: number;
}

export interface EntreesPlanning {
  /** Mois 0 de l'échéancier, AAAA-MM (libellés seulement ; aucune horloge lue). */
  readonly debut?: string;
  readonly dureeAcquisitionMois?: number;
  readonly dureePermisMois?: number;
  readonly dureePurgeMois?: number;
  readonly dureeTravauxMois?: number;
  readonly dureeCommercialisationMois?: number;
  /** Mois de l'acte d'acquisition (défaut : acquisition + permis + purge). */
  readonly moisActe?: number;
  readonly moisDebutTravaux?: number;
  readonly moisDebutCommercialisation?: number;
  /** Dates AAAA-MM, converties en mois depuis `debut` (prioritaires sur les mois). */
  readonly dateActe?: string;
  readonly dateDebutTravaux?: string;
  readonly dateDebutCommercialisation?: string;
}

/** Appels de fonds VEFA. */
export type AppelsFonds =
  | { readonly mode: 'avancement'; readonly plafondAvantLivraisonPct?: number }
  | { readonly mode: 'jalons'; readonly jalons: readonly { readonly avancement: number; readonly cumulPct: number }[] };

export type ModeTva = 'totale' | 'marge' | 'aucune';

export interface EntreesBilan {
  readonly titre?: string;
  readonly foncier: EntreesFoncier;
  readonly surfaces: EntreesSurfaces;
  readonly construction: EntreesConstruction;
  readonly honoraires?: EntreesHonoraires;
  readonly commercial?: EntreesCommercial;
  readonly recettes: readonly RecetteLot[];
  readonly planning?: EntreesPlanning;
  readonly financement?: EntreesFinancement;
  readonly fiscalite?: { readonly modeTva?: ModeTva };
  readonly appelsFonds?: AppelsFonds;
  /** Marge cible, % du CA HT (sert à l'inversion « à rebours » et aux contrôles). */
  readonly margeCiblePctCa?: number;
  /** TRI saisi à la main (%), restitué tel quel et marqué « saisi ». */
  readonly triSaisiPct?: number | null;
}

/** Leviers de sensibilité (usage interne et `sensibilite.ts`). Facteurs multiplicatifs, 1 = base. */
export interface Ajustements {
  readonly foncier?: number;
  readonly couts?: number;
  readonly prix?: number;
  readonly duree?: number;
  readonly taux?: number;
  readonly vitesse?: number;
}

export interface LigneCout {
  readonly cle: string;
  readonly section: 'foncier' | 'travaux' | 'honoraires' | 'taxes' | 'commercial' | 'financier' | 'structure';
  readonly libelle: string;
  readonly montantHT: Montant;
  readonly tvaPct: number;
}

export interface LigneRecette {
  readonly type: TypeLot;
  readonly libelle: string;
  readonly montantHT: Montant;
  readonly tvaPct: number | null;
  readonly montantTTC: Montant | null;
}

export interface MoisTresorerie {
  readonly mois: number;
  readonly date: string | null;
  readonly encaissements: number;
  readonly decaissementsOperation: number;
  /** Encaissements − décaissements hors financement. */
  readonly fluxOperation: number;
  readonly cumulOperation: number;
  readonly fraisFinanciers: number;
  readonly interets: number;
  readonly apportFondsPropres: number;
  readonly tirageCredit: number;
  readonly remboursementCredit: number;
  readonly encoursCredit: number;
  readonly distributionFondsPropres: number;
  readonly tresorerieFinDeMois: number;
  readonly ventesCumuleesPct: number;
  readonly avancementTravauxPct: number;
}

export interface ResultatTri {
  /** TRI annualisé (%), null si non calculable. */
  readonly valeurPct: number | null;
  readonly mensuelPct: number | null;
  readonly source: Provenance;
  readonly formule: string;
  readonly motif?: string;
}

export interface ResultatBilanUnique {
  readonly moteur: 'bilan-unique';
  readonly version: 1;
  readonly statut: 'complet' | 'incomplet';
  readonly manques: readonly string[];
  readonly avertissements: readonly string[];
  readonly hypotheses: readonly HypotheseResolue[];
  readonly recettes: readonly LigneRecette[];
  readonly couts: readonly LigneCout[];
  readonly indicateurs: {
    readonly caHT: Montant;
    readonly caTTC: Montant;
    readonly tvaCollectee: Montant;
    readonly tvaDeductible: Montant;
    readonly tvaNette: Montant;
    readonly totalFoncier: Montant;
    readonly totalTravaux: Montant;
    readonly totalHonoraires: Montant;
    readonly totalTaxes: Montant;
    readonly totalCommercial: Montant;
    readonly totalFinancier: Montant;
    readonly totalStructure: Montant;
    readonly prixRevientHT: Montant;
    readonly prixRevientTTC: Montant;
    readonly margeBrute: Montant;
    readonly margeNette: Montant;
    readonly margeSurCaPct: Montant;
    readonly margeSurCoutsPct: Montant;
    readonly seuilRentabiliteCA: Montant;
    readonly seuilRentabilitePctCA: Montant;
    readonly besoinMaxTresorerie: Montant;
    readonly fondsPropres: Montant;
    readonly creditMaxEncours: Montant;
    readonly interets: Montant;
    readonly dureeOperationMois: number;
  };
  readonly tri: {
    readonly projet: ResultatTri;
    readonly fondsPropres: ResultatTri;
    readonly saisi: ResultatTri | null;
  };
  readonly tresorerie: readonly MoisTresorerie[];
  /**
   * BANQUE-MOTEUR-1 : décaissements mensuels hors financement, par nature (section du bilan), au centime. Présent
   * SEULEMENT si `calculerBilanUnique(e, aj, { detailDecaissements: true })` ; absent par défaut.
   */
  readonly decaissementsParSection?: Readonly<Record<'foncier' | 'travaux' | 'honoraires' | 'taxes' | 'commercial' | 'structure', readonly number[]>>;
}
