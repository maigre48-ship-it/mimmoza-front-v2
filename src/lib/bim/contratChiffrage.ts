// COPIE IDENTIQUE de mimmozia-studio/src/core/bim/chiffrage/contrat.ts (BIM-00). Ne pas modifier ici seul.
/**
 * BIM-00 (29/11/2026) — CONTRAT COMMUN du quantitatif et du chiffrage des travaux tirés de la maquette.
 *
 * Écrit AVANT les lots BIM-01 à BIM-05, qui s'y conforment tous :
 *   BIM-01 quantitatif par ouvrage (Studio)        → produit `Quantitatif`
 *   BIM-02 prix + chiffrage + DPGF Excel (Studio)  → produit `Chiffrage` à partir d'un `Quantitatif`
 *   BIM-03 IFC enrichi (Studio)                    → chaque élément IFC porte `LigneQuantitatif.id` et sa classification
 *   BIM-04 bilan + chat + Espace 3D (site)         → consomme `Chiffrage` (copie IDENTIQUE de ce fichier côté site)
 *   BIM-05 visionneuse IFC (site)                  → lit l'IFC de BIM-03 et relie élément ↔ ligne par `Pset_Mimmoza.LigneQuantitatif`
 *
 * RÈGLES (non négociables, héritées du projet) :
 *   - aucune valeur inventée présentée comme réelle : chaque quantité porte sa SOURCE (mesuré sur la géométrie, estimé par
 *     une règle DITE, saisi par l'utilisateur) ; chaque prix porte sa PROVENANCE (grille Mimmoza datée, prix utilisateur) ;
 *   - un chiffrage est une ESTIMATION : sa précision (niveau) et ses hypothèses voyagent avec lui et sont affichées ;
 *   - tout est PUR et déterministe (même maquette + mêmes prix → même chiffrage, même empreinte) ;
 *   - modifications ADDITIVES : `MetreV2` (mimmoza-metre v2) et le bilan existants restent valides.
 *
 * Toute évolution de ce contrat = nouvelle version ; ne modifiez pas un type existant de façon incompatible.
 */

export const QUANTITATIF_FORMAT = 'mimmoza-quantitatif' as const;
export const QUANTITATIF_VERSION = 1 as const;
export const CHIFFRAGE_FORMAT = 'mimmoza-chiffrage' as const;
export const CHIFFRAGE_VERSION = 1 as const;

/* ───────────────────────────── Corps d'état (lots de travaux, usage français) ───────────────────────────── */

/** Lots de travaux d'une opération de logements (découpage courant des DPGF en marché par lots séparés). */
export const LOTS = [
  { code: '00', libelle: 'Installation de chantier' },
  { code: '01', libelle: 'Terrassements – VRD' },
  { code: '02', libelle: 'Fondations' },
  { code: '03', libelle: 'Gros œuvre – Maçonnerie' },
  { code: '04', libelle: 'Charpente – Couverture – Zinguerie' },
  { code: '05', libelle: 'Étanchéité' },
  { code: '06', libelle: 'Façades – Isolation thermique par l’extérieur – Ravalement' },
  { code: '07', libelle: 'Menuiseries extérieures – Fermetures' },
  { code: '08', libelle: 'Serrurerie – Métallerie – Garde-corps' },
  { code: '09', libelle: 'Cloisons – Doublages – Faux plafonds' },
  { code: '10', libelle: 'Menuiseries intérieures' },
  { code: '11', libelle: 'Revêtements de sols durs – Faïence' },
  { code: '12', libelle: 'Revêtements de sols souples – Parquets' },
  { code: '13', libelle: 'Peinture – Revêtements muraux' },
  { code: '14', libelle: 'Plomberie – Sanitaires' },
  { code: '15', libelle: 'Chauffage – Ventilation – Climatisation' },
  { code: '16', libelle: 'Électricité – Courants forts et faibles' },
  { code: '17', libelle: 'Ascenseurs' },
  { code: '18', libelle: 'Espaces verts – Aménagements extérieurs' },
] as const;
export type CodeLot = (typeof LOTS)[number]['code'];

/** Classification complémentaire (export IFC, échanges) : Uniformat II niveau 2 (ex. « B20 » enveloppe extérieure). */
export type CodeUniformat = string;

/* ───────────────────────────── Quantitatif (BIM-01) ───────────────────────────── */

export type Unite = 'U' | 'ml' | 'm2' | 'm3' | 'kg' | 'ens' | 'forfait';
export type SourceQuantite = 'mesure' | 'estime' | 'saisi';

/** Un ouvrage élémentaire quantifié (une ligne de DPGF avant prix). */
export interface LigneQuantitatif {
  /** Stable et déterministe : `<lot>.<ouvrage>[.<batiment>[.<niveau>]]`, ex. « 03.voile-ext-20.b1.R+1 ». */
  readonly id: string;
  readonly lot: CodeLot;
  /** Identifiant d'ouvrage de la bibliothèque (clé de prix), ex. « voile-beton-ext-20 ». */
  readonly ouvrage: string;
  readonly designation: string;
  readonly unite: Unite;
  readonly quantite: number;
  readonly source: SourceQuantite;
  /** Règle de calcul DITE, en clair (« longueur des murs extérieurs × hauteur d'étage − baies »). */
  readonly regle: string;
  readonly uniformat?: CodeUniformat;
  /** Localisation (facultatif) : bâtiment et niveau du modèle. */
  readonly batimentId?: string;
  readonly niveau?: string;
  /** Ids des éléments du modèle (et donc de l'IFC) à l'origine de la quantité. */
  readonly elements?: readonly string[];
  /** Hypothèses propres à la ligne (épaisseur supposée, ratio d'acier, etc.). */
  readonly hypotheses?: readonly string[];
}

export interface Quantitatif {
  readonly format: typeof QUANTITATIF_FORMAT;
  readonly version: typeof QUANTITATIF_VERSION;
  /** Empreinte du MetreV2 / du modèle dont il est tiré (même modèle → même empreinte). */
  readonly empreinteModele: string;
  readonly lignes: readonly LigneQuantitatif[];
  /** Ce qui n'a pas pu être quantifié, et pourquoi (jamais omis en silence). */
  readonly nonQuantifie: readonly { readonly lot: CodeLot; readonly ouvrage: string; readonly raison: string }[];
  readonly hypotheses: readonly string[];
}

/* ───────────────────────────── Prix (BIM-02) ───────────────────────────── */

export type ProvenancePrix = 'grille-mimmoza' | 'utilisateur' | 'ratio-lot';

export interface PrixUnitaire {
  readonly ouvrage: string;
  readonly unite: Unite;
  /** € HT, valeur de la date `dateValeur`, France métropolitaine hors coefficient régional. */
  readonly prixHT: number;
  readonly provenance: ProvenancePrix;
  /** AAAA-MM (date de valeur) ; actualisation par l'index BT01 si connu. */
  readonly dateValeur: string;
  /** Source documentée (référence publique, fourchette observée…) ou « saisi par l'utilisateur le … ». */
  readonly source: string;
  /** Fourchette basse / haute si connue (affichée, sert à la précision). */
  readonly fourchette?: readonly [number, number];
}

/* ───────────────────────────── Chiffrage (BIM-02) ───────────────────────────── */

/** « lot » : ratio par corps d'état (±15 %, esquisse/APS) ; « dpgf » : quantités × prix par ouvrage (±5-10 %, APD/PRO). */
export type NiveauChiffrage = 'lot' | 'dpgf';

export interface LigneChiffree extends LigneQuantitatif {
  readonly prixUnitaireHT: number;
  readonly provenancePrix: ProvenancePrix;
  readonly montantHT: number;
}

export interface TotalLot {
  readonly lot: CodeLot;
  readonly libelle: string;
  readonly montantHT: number;
  /** Part des montants dont la quantité est « mesuree » (0-1) : indicateur de fiabilité affiché. */
  readonly partMesuree: number;
  readonly lignes: number;
}

export interface Chiffrage {
  readonly format: typeof CHIFFRAGE_FORMAT;
  readonly version: typeof CHIFFRAGE_VERSION;
  readonly niveau: NiveauChiffrage;
  readonly empreinteModele: string;
  /** Empreinte du chiffrage (modèle + prix + réglages) : identifie une version. */
  readonly empreinte: string;
  readonly dateValeur: string;
  /** Département (2 ou 3 caractères) et coefficient régional appliqué (1 = référence). */
  readonly departement: string | null;
  readonly coefficientRegional: number;
  readonly lignes: readonly LigneChiffree[];
  readonly lots: readonly TotalLot[];
  readonly totalHT: number;
  /** Aléas et imprévus (part du total HT, réglable) — DIT comme tel, jamais fondu dans les lots. */
  readonly aleas: { readonly taux: number; readonly montantHT: number };
  readonly totalAvecAleasHT: number;
  readonly tauxTVA: number;
  readonly totalTTC: number;
  /** Ratios de contrôle (€ HT / m² SDP, / m² SHAB, / logement) pour comparer au marché. */
  readonly ratios: { readonly parM2SDP: number | null; readonly parM2SHAB: number | null; readonly parLogement: number | null };
  /** Précision annoncée (±) selon le niveau et la part mesurée. */
  readonly precision: number;
  readonly hypotheses: readonly string[];
  readonly nonChiffre: readonly { readonly lot: CodeLot; readonly ouvrage: string; readonly raison: string }[];
  readonly emisLe: string;
}
