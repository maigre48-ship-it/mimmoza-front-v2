// src/spaces/copilot/rendu/export/piecesDeclarees.ts
// =============================================================================
// BANQUE-PIECES-1 — Pièces du dossier banque que Mimmoza ne produit pas (maîtrise foncière, permis de construire,
// pré-commercialisation, garantie financière d'achèvement, références du promoteur, contact, date de démarrage,
// apport en fonds propres, crédit sollicité), DÉCLARÉES par l'utilisateur dans le formulaire « Compléter le dossier
// banque ». Module PUR (aucun accès réseau ; le stockage du navigateur est passé en paramètre).
// Règles : tout est facultatif ; une valeur invalide (date non ISO, montant négatif, pourcentage hors 0-100) n'est
// PAS enregistrée et l'erreur est dite ; une incohérence entre valeurs valides (ex. obtention avant dépôt) est
// SIGNALÉE, jamais corrigée ; chaque pièce porte sa date de déclaration ; rien n'est déduit ni estimé.
// Stockage : navigateur (localStorage), une clé par conversation, même mécanique que le choix d'illustration de
// couverture (INTEGRATION-11) et les compléments de la brochure (BROCHURE-2) : aucune migration, aucun serveur.
// BANQUE-LOTS-1 : grille de prix PAR LOT déclarée (n°, typologie, étage, surface habitable, annexes / stationnement, prix
// TTC, statut libre / optionné / réservé / acte signé, date de réservation, financement de l'acquéreur, désistement) ;
// état de commercialisation CALCULÉ par le code ; pré-remplissage depuis le programme SANS prix ni statut ; écarts avec
// le bilan (surfaces, prix moyen au m², taux) SIGNALÉS dans dossierBanquePieces.ts (qui seul charge le moteur de bilan :
// ce module reste léger pour le formulaire). Stockage : même clé ; contenu versionné (v2), un contenu v1
// (sans version) est relu sans perte puis réécrit en v2.
// BANQUE-GARANTIES-1 (blocs H et I du barème) : porteur — SIREN de la société et de la SCCV, bénéficiaires effectifs,
// rôle du porteur dans chaque opération de l'état des opérations, comptes des derniers exercices (CA, résultat, fonds
// propres, déclaratifs, liasse fiscale à joindre) ; garanties — GFA (forme : ouverture de crédit ou cautionnement ;
// coût déclaré en % du CA TTC ou en € ; statut « accord de principe » ajouté), garantie d'achèvement des VRD parmi les
// sûretés proposées. Tout est DÉCLARATIF et facultatif ; aucun champ ajouté ne compte dans « N pièces sur 10 » (les 10
// pièces et leurs champs principaux sont inchangés). Délais de recours : régime applicable selon la date de délivrance
// (regimeDelaisRecours), le calcul de la date indicative est inchangé.
// BANQUE-GFA-CHAT-1 : coût de GFA saisi comme le moteur de bilan le lit — en % du CA HT (gfaCoutPctCaHt) OU en € ;
// l'ancienne saisie en % du CA TTC (gfaCoutPct) est RELUE mais n'est plus saisissable ni convertie (base ambiguë) :
// affichée « à ressaisir ». Pièce « crédit » : commission d'engagement (% du crédit sollicité), frais bancaires, frais de
// structure (forfait HT et / ou % du CA HT), déclarés pour être repris dans le bilan À LA DEMANDE de l'utilisateur
// (bouton « Recalculer le bilan avec ces valeurs » : message préparé pour le chat, aucun calcul dans le navigateur).
// =============================================================================
import { dateFr, eur, grouper, pct } from './documentExport.ts';

export type NatureMaitriseFonciere = 'promesse_unilaterale' | 'compromis' | 'acte_authentique' | 'autre';
export type StatutPermis = 'non_depose' | 'depose' | 'obtenu';
export type StatutRecours = 'affichage_en_cours' | 'aucun_recours_connu' | 'recours' | 'retrait';
export type StatutOperation = 'realise' | 'en_cours' | 'projete';
/** Associé de la SCCV dédiée (parts en %, facultatives). */
export interface AssocieSccv { readonly nom: string; readonly partsPct?: number }
/** Ligne de l'état des opérations du porteur (déclarative). */
export interface OperationReference {
  readonly nom: string; readonly commune?: string; readonly logements?: number; readonly caEur?: number; readonly anneeLivraison?: number; readonly statut?: StatutOperation;
  /** BANQUE-GARANTIES-1 : rôle du porteur dans l'opération (déclaratif). */
  readonly role?: RoleOperation;
}
/** BANQUE-GARANTIES-1 — rôle du porteur dans une opération de référence. */
export type RoleOperation = 'promoteur' | 'co_promoteur' | 'associe' | 'mod' | 'autre';
/** Garanties PROPOSÉES par le porteur (déclaratives). */
export interface GarantiesProposees {
  readonly hypotheque?: boolean; readonly nantissementParts?: boolean; readonly cautionDirigeants?: boolean;
  /** BANQUE-GARANTIES-1 : garantie d'achèvement des voiries et réseaux divers (VRD). */
  readonly garantieAchevementVrd?: boolean;
  readonly autre?: string;
}
/** BANQUE-GARANTIES-1 — bénéficiaire effectif déclaré (personne physique ; part du capital ou des droits de vote facultative). */
export interface BeneficiaireEffectif { readonly nom: string; readonly partPct?: number }
/** BANQUE-GARANTIES-1 — comptes d'un exercice de la société de promotion (déclaratifs ; résultat et fonds propres peuvent être négatifs). */
export interface ExerciceComptable { readonly exercice?: number; readonly caEur?: number; readonly resultatEur?: number; readonly fondsPropresEur?: number }
/** `accord_principe` : BANQUE-GARANTIES-1. */
export type StatutGfa = 'non_demandee' | 'demandee' | 'accord_principe' | 'obtenue';
/** BANQUE-GARANTIES-1 — forme de la garantie financière d'achèvement. */
export type FormeGfa = 'ouverture_credit' | 'cautionnement';
/** BANQUE-LOTS-1 — statut commercial d'un lot (déclaratif). */
export type StatutLot = 'libre' | 'optionne' | 'reserve' | 'acte';
/** Financement de l'acquéreur obtenu (prêt accordé) : oui / non / inconnu. */
export type FinancementAcquereur = 'oui' | 'non' | 'inconnu';
/** Ligne de la grille de prix DÉCLARÉE : tout est facultatif ; surface > 0, prix ≥ 0, dates AAAA-MM-JJ. */
export interface LotDeclare {
  readonly numero?: string; readonly typologie?: string; readonly etage?: string; readonly surfaceM2?: number; readonly annexes?: string;
  readonly prixTtc?: number; readonly statut?: StatutLot; readonly dateReservation?: string; readonly financementAcquereur?: FinancementAcquereur;
  /** Date du désistement déclaré (AAAA-MM-JJ) ; absente : aucun désistement déclaré. */
  readonly dateDesistement?: string;
}

/** Pièces déclarées : tous les champs sont facultatifs. Dates : AAAA-MM-JJ ; montants en euros (≥ 0). */
export interface PiecesDeclarees {
  readonly foncierNature?: NatureMaitriseFonciere;
  readonly foncierDateSignature?: string;
  readonly foncierPrix?: number;
  readonly foncierConditions?: string;
  readonly foncierDateLimite?: string;
  readonly permisStatut?: StatutPermis;
  readonly permisDateDepot?: string;
  readonly permisDateObtention?: string;
  readonly permisNumero?: string;
  readonly permisDateAffichage?: string;
  readonly recoursStatut?: StatutRecours;
  readonly reservationsNombre?: number;
  readonly reservationsMontant?: number;
  readonly reservationsPctCa?: number;
  readonly gfaStatut?: StatutGfa;
  readonly gfaGarant?: string;
  /** BANQUE-GARANTIES-1 : forme de la GFA, coût déclaré (% du CA TTC ou montant en €). */
  readonly gfaForme?: FormeGfa;
  /** ANCIENNE saisie (BANQUE-GARANTIES-1), en % du CA TTC : relue, plus saisissable, jamais convertie — « à ressaisir ». */
  readonly gfaCoutPct?: number;
  /** BANQUE-GFA-CHAT-1 : coût de la GFA en % du CA HT (même base que le moteur de bilan). */
  readonly gfaCoutPctCaHt?: number;
  readonly gfaCoutEur?: number;
  readonly promoteurSociete?: string;
  /** BANQUE-GARANTIES-1 : SIREN (9 chiffres) de la société de promotion et de la SCCV. */
  readonly promoteurSiren?: string;
  readonly promoteurForme?: string;
  readonly promoteurAnnees?: number;
  readonly promoteurDirigeants?: string;
  readonly sccvNom?: string;
  readonly sccvSiren?: string;
  readonly sccvAssocies?: readonly AssocieSccv[];
  /** BANQUE-GARANTIES-1 : bénéficiaires effectifs et comptes des derniers exercices (déclaratifs). */
  readonly beneficiairesEffectifs?: readonly BeneficiaireEffectif[];
  readonly comptesSociete?: readonly ExerciceComptable[];
  readonly operations?: readonly OperationReference[];
  readonly garanties?: GarantiesProposees;
  readonly contactNom?: string;
  readonly contactTelephone?: string;
  readonly contactEmail?: string;
  readonly dateDemarrage?: string;
  readonly apportFondsPropres?: number;
  readonly creditSollicite?: number;
  /** BANQUE-INTEGRATION-3 (raccord BANQUE-FICHE-1 n° 2) : durée du crédit sollicité, en mois, déclarée. */
  readonly creditDureeMois?: number;
  /** BANQUE-GFA-CHAT-1 : commission d'engagement (% du crédit sollicité), frais bancaires (€ HT), frais de structure (€ HT, % du CA HT). */
  readonly creditCommissionPct?: number;
  readonly creditFraisBancairesEur?: number;
  readonly fraisStructureEur?: number;
  readonly fraisStructurePctCaHt?: number;
  /** BANQUE-LOTS-1 : grille de prix par lot déclarée (pièce « Pré-commercialisation »). */
  readonly lots?: readonly LotDeclare[];
  /** Date (AAAA-MM-JJ) de la dernière déclaration de chaque pièce. */
  readonly declareLe?: Readonly<Partial<Record<ClePiece, string>>>;
}
/** Champs structurés (listes, cases) : validés par leurs propres fonctions, hors CHAMPS_PIECES. */
export type ChampStructure = 'sccvAssocies' | 'operations' | 'garanties' | 'lots' | 'beneficiairesEffectifs' | 'comptesSociete';
export type ChampPiece = Exclude<keyof PiecesDeclarees, 'declareLe' | ChampStructure>;

export type ClePiece = 'foncier' | 'permis' | 'recours' | 'precommercialisation' | 'gfa' | 'promoteur' | 'contact' | 'demarrage' | 'apport' | 'credit';
type TypeChamp = 'texte' | 'date' | 'montant' | 'entier' | 'pourcentage' | 'choix' | 'siren';

export interface DefinitionChamp {
  readonly cle: ChampPiece; readonly piece: ClePiece; readonly libelle: string; readonly type: TypeChamp;
  readonly choix?: readonly { readonly valeur: string; readonly libelle: string }[]; readonly aide?: string;
  /** BANQUE-GFA-CHAT-1 : champ ANCIEN, relu du stockage mais plus saisissable (affiché « à ressaisir » ; texte dit). */
  readonly aRessaisir?: string;
}
export interface DefinitionPiece {
  readonly cle: ClePiece; readonly libelle: string;
  /** Champ qui suffit à dire la pièce « renseignée ». */
  readonly principal: readonly (ChampPiece | ChampStructure)[];
  /** Justificatif à joindre au dossier (null : aucune pièce justificative, ex. le montant demandé). */
  readonly justificatif: string | null;
}

export const LIB_NATURE_FONCIER: Readonly<Record<NatureMaitriseFonciere, string>> = {
  promesse_unilaterale: 'Promesse unilatérale de vente', compromis: 'Compromis (promesse synallagmatique) de vente', acte_authentique: 'Acte authentique signé (terrain acquis)', autre: 'Autre',
};
export const LIB_STATUT_PERMIS: Readonly<Record<StatutPermis, string>> = { non_depose: 'Non déposé', depose: 'Déposé, en instruction', obtenu: 'Obtenu' };
export const LIB_STATUT_RECOURS: Readonly<Record<StatutRecours, string>> = {
  affichage_en_cours: 'Affichage en cours', aucun_recours_connu: 'Aucun recours ni retrait connu à ce jour (attestation de non-recours à joindre)',
  recours: 'Recours déposé', retrait: 'Retrait engagé par l’administration',
};
export const LIB_STATUT_OPERATION: Readonly<Record<StatutOperation, string>> = { realise: 'Réalisée', en_cours: 'En cours', projete: 'Projetée' };
export const LIB_GARANTIES: Readonly<Record<'hypotheque' | 'nantissementParts' | 'cautionDirigeants' | 'garantieAchevementVrd', string>> = {
  hypotheque: 'Hypothèque ou promesse d’hypothèque', nantissementParts: 'Nantissement des parts de la SCCV', cautionDirigeants: 'Caution personnelle des dirigeants',
  garantieAchevementVrd: 'Garantie d’achèvement des VRD (voiries et réseaux divers)',
};
/** Clés des sûretés à cocher, dans l'ordre d'affichage. */
export const CLES_GARANTIES = Object.keys(LIB_GARANTIES) as readonly (keyof typeof LIB_GARANTIES)[];
export const LIB_STATUT_GFA: Readonly<Record<StatutGfa, string>> = { non_demandee: 'À solliciter (non demandée)', demandee: 'Demandée', accord_principe: 'Accord de principe', obtenue: 'Obtenue' };
export const LIB_FORME_GFA: Readonly<Record<FormeGfa, string>> = { ouverture_credit: 'Ouverture de crédit affectée à l’achèvement', cautionnement: 'Cautionnement (convention de caution)' };
export const LIB_ROLE_OPERATION: Readonly<Record<RoleOperation, string>> = {
  promoteur: 'Promoteur (gérant de la SCCV)', co_promoteur: 'Co-promoteur', associe: 'Associé non gérant', mod: 'Maître d’ouvrage délégué', autre: 'Autre',
};
export const LIB_STATUT_LOT: Readonly<Record<StatutLot, string>> = { libre: 'Libre', optionne: 'Optionné', reserve: 'Réservé', acte: 'Acte signé' };
export const LIB_FINANCEMENT_ACQUEREUR: Readonly<Record<FinancementAcquereur, string>> = { oui: 'Obtenu', non: 'Non obtenu', inconnu: 'Inconnu' };
const options = (r: Readonly<Record<string, string>>) => Object.entries(r).map(([valeur, libelle]) => ({ valeur, libelle }));

export const PIECES: readonly DefinitionPiece[] = [
  { cle: 'foncier', libelle: 'Maîtrise foncière', principal: ['foncierNature'], justificatif: 'copie de la promesse ou du compromis de vente signé (ou de l’acte), avec ses conditions suspensives' },
  { cle: 'permis', libelle: 'Permis de construire', principal: ['permisStatut'], justificatif: 'récépissé de dépôt ou arrêté de permis de construire' },
  { cle: 'recours', libelle: 'Affichage et délais de recours', principal: ['permisDateAffichage', 'recoursStatut'], justificatif: 'constats d’affichage par commissaire de justice et attestation de non-recours et de non-retrait' },
  { cle: 'precommercialisation', libelle: 'Pré-commercialisation', principal: ['reservationsNombre', 'lots'], justificatif: 'état des réservations et copies des contrats de réservation signés' },
  { cle: 'gfa', libelle: 'Garantie financière d’achèvement', principal: ['gfaStatut'], justificatif: 'accord de principe ou attestation de garantie financière d’achèvement du garant' },
  { cle: 'promoteur', libelle: 'Porteur et références', principal: ['promoteurSociete', 'sccvNom'], justificatif: 'extraits Kbis de la société de promotion et de la SCCV, statuts de la SCCV, état des opérations et trois derniers bilans de la société' },
  { cle: 'contact', libelle: 'Contact', principal: ['contactNom', 'contactTelephone', 'contactEmail'], justificatif: null },
  { cle: 'demarrage', libelle: 'Date prévue de démarrage des travaux', principal: ['dateDemarrage'], justificatif: 'calendrier prévisionnel daté de l’opération' },
  { cle: 'apport', libelle: 'Apport en fonds propres prévu', principal: ['apportFondsPropres'], justificatif: 'justificatif de disponibilité des fonds propres (relevé ou attestation bancaire)' },
  { cle: 'credit', libelle: 'Montant de crédit sollicité', principal: ['creditSollicite'], justificatif: null },
];

export const CHAMPS_PIECES: readonly DefinitionChamp[] = [
  { cle: 'foncierNature', piece: 'foncier', libelle: 'Nature de l’engagement', type: 'choix', choix: options(LIB_NATURE_FONCIER) },
  { cle: 'foncierDateSignature', piece: 'foncier', libelle: 'Date de signature', type: 'date' },
  { cle: 'foncierPrix', piece: 'foncier', libelle: 'Prix du terrain (€)', type: 'montant' },
  { cle: 'foncierConditions', piece: 'foncier', libelle: 'Conditions suspensives', type: 'texte', aide: 'ex. obtention du permis de construire définitif, financement' },
  { cle: 'foncierDateLimite', piece: 'foncier', libelle: 'Date limite de réalisation', type: 'date' },
  { cle: 'permisStatut', piece: 'permis', libelle: 'Statut du permis', type: 'choix', choix: options(LIB_STATUT_PERMIS) },
  { cle: 'permisDateDepot', piece: 'permis', libelle: 'Date de dépôt', type: 'date' },
  { cle: 'permisDateObtention', piece: 'permis', libelle: 'Date d’obtention', type: 'date' },
  { cle: 'permisNumero', piece: 'permis', libelle: 'Numéro du permis', type: 'texte', aide: 'ex. PC 064 065 26 X0001' },
  { cle: 'permisDateAffichage', piece: 'recours', libelle: 'Date de début de l’affichage sur le terrain', type: 'date' },
  { cle: 'recoursStatut', piece: 'recours', libelle: 'Recours et retrait', type: 'choix', choix: options(LIB_STATUT_RECOURS) },
  { cle: 'reservationsNombre', piece: 'precommercialisation', libelle: 'Nombre de réservations signées', type: 'entier' },
  { cle: 'reservationsMontant', piece: 'precommercialisation', libelle: 'Montant des réservations (€ TTC)', type: 'montant' },
  { cle: 'reservationsPctCa', piece: 'precommercialisation', libelle: 'Part du chiffre d’affaires déclarée (%)', type: 'pourcentage', aide: 'facultatif : sert seulement sans bilan complet ; sinon le taux calculé sur le bilan fait foi' },
  { cle: 'gfaStatut', piece: 'gfa', libelle: 'Statut de la garantie', type: 'choix', choix: options(LIB_STATUT_GFA) },
  { cle: 'gfaGarant', piece: 'gfa', libelle: 'Garant (banque ou assureur)', type: 'texte' },
  // BANQUE-GARANTIES-1 : forme et coût DÉCLARÉS (aucune valeur par défaut). BANQUE-GFA-CHAT-1 : coût en % du CA HT OU en €
  // (bases du moteur de bilan) ; il entre dans le bilan seulement quand l'utilisateur relance le calcul avec ces valeurs.
  { cle: 'gfaForme', piece: 'gfa', libelle: 'Forme de la garantie', type: 'choix', choix: options(LIB_FORME_GFA) },
  { cle: 'gfaCoutPctCaHt', piece: 'gfa', libelle: 'Coût de la garantie, en % du CA HT (%)', type: 'pourcentage', aide: 'tel que proposé par le garant ; ou le montant ci-dessous, pas les deux' },
  { cle: 'gfaCoutEur', piece: 'gfa', libelle: 'Coût de la garantie (€)', type: 'montant', aide: 'montant total proposé par le garant' },
  { cle: 'gfaCoutPct', piece: 'gfa', libelle: 'Coût de la garantie, ancienne saisie en % du CA TTC (%)', type: 'pourcentage',
    aRessaisir: 'base différente de celle du bilan (CA HT) : non convertie — à ressaisir en % du CA HT ou en €' },
  { cle: 'promoteurSociete', piece: 'promoteur', libelle: 'Raison sociale de la société de promotion', type: 'texte' },
  { cle: 'promoteurSiren', piece: 'promoteur', libelle: 'SIREN de la société de promotion', type: 'siren', aide: '9 chiffres' },
  { cle: 'promoteurForme', piece: 'promoteur', libelle: 'Forme juridique', type: 'texte', aide: 'ex. SAS, SARL' },
  { cle: 'promoteurAnnees', piece: 'promoteur', libelle: 'Années d’activité', type: 'entier' },
  { cle: 'promoteurDirigeants', piece: 'promoteur', libelle: 'Dirigeants', type: 'texte', aide: 'ex. Prénom Nom (président)' },
  { cle: 'sccvNom', piece: 'promoteur', libelle: 'SCCV dédiée à l’opération (nom)', type: 'texte' },
  { cle: 'sccvSiren', piece: 'promoteur', libelle: 'SIREN de la SCCV', type: 'siren', aide: '9 chiffres (après immatriculation)' },
  { cle: 'contactNom', piece: 'contact', libelle: 'Nom du contact', type: 'texte' },
  { cle: 'contactTelephone', piece: 'contact', libelle: 'Téléphone', type: 'texte' },
  { cle: 'contactEmail', piece: 'contact', libelle: 'E-mail', type: 'texte' },
  // D3 (décision d'Albé du 08/12/2026) : date du DÉBUT DES TRAVAUX ; le calendrier du dossier place le premier mois des travaux à cette date.
  { cle: 'dateDemarrage', piece: 'demarrage', libelle: 'Date prévue de démarrage des travaux', type: 'date', aide: 'ouverture du chantier ; les phases antérieures (acquisition, permis, délais de recours) sont remontées dans le calendrier' },
  { cle: 'apportFondsPropres', piece: 'apport', libelle: 'Apport en fonds propres prévu (€)', type: 'montant' },
  { cle: 'creditSollicite', piece: 'credit', libelle: 'Montant de crédit sollicité (€)', type: 'montant' },
  { cle: 'creditDureeMois', piece: 'credit', libelle: 'Durée du crédit sollicité (mois)', type: 'entier' },
  // BANQUE-GFA-CHAT-1 : postes attendus par la banque, DÉCLARÉS (aucune valeur par défaut) ; repris dans le bilan seulement
  // quand l'utilisateur relance le calcul (« Recalculer le bilan avec ces valeurs »).
  { cle: 'creditCommissionPct', piece: 'credit', libelle: 'Commission d’engagement, en % du crédit sollicité (%)', type: 'pourcentage', aide: 'proposée par la banque' },
  { cle: 'creditFraisBancairesEur', piece: 'credit', libelle: 'Frais bancaires (dossier, garanties), total HT (€)', type: 'montant' },
  { cle: 'fraisStructureEur', piece: 'credit', libelle: 'Frais de structure imputés à l’opération, forfait HT (€)', type: 'montant' },
  { cle: 'fraisStructurePctCaHt', piece: 'credit', libelle: 'Frais de structure imputés à l’opération, en % du CA HT (%)', type: 'pourcentage', aide: 's’ajoute au forfait s’il y en a un' },
];
const DEF_CHAMP = new Map(CHAMPS_PIECES.map((c) => [c.cle, c]));
const DEF_PIECE = new Map(PIECES.map((p) => [p.cle, p]));

// ── Validation ──
/** Date AAAA-MM-JJ existante (le 31/02 est refusé). */
export function estDateIso(v: unknown): v is string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}
/** Nombre écrit à la française (« 1 250 000,50 ») ; null si illisible. Aucune déduction. */
export function nombreSaisi(brut: string): number | null {
  const s = brut.replace(/[\s\u00a0\u202f€%]/g, '').replace(',', '.');
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}
/** Valeur d'un champ, validée : renvoie la valeur retenue (undefined = champ vidé) ou une erreur (rien d'enregistré). */
export function validerChamp(cle: ChampPiece, brut: unknown): { valeur: string | number | undefined; erreur?: undefined } | { valeur?: undefined; erreur: string } {
  const def = DEF_CHAMP.get(cle);
  if (!def) return { erreur: 'champ inconnu' };
  if (brut === undefined || brut === null || (typeof brut === 'string' && !brut.trim())) return { valeur: undefined };
  const lib = def.libelle.replace(/\s*\((€|%|€ TTC)\)$/, '');
  switch (def.type) {
    case 'texte': return typeof brut === 'string' ? { valeur: brut.trim().slice(0, 500) } : { erreur: `${lib} : texte attendu` };
    case 'choix': return typeof brut === 'string' && def.choix!.some((c) => c.valeur === brut) ? { valeur: brut } : { erreur: `${lib} : choix inconnu` };
    case 'date': return estDateIso(typeof brut === 'string' ? brut.trim() : brut) ? { valeur: (brut as string).trim() } : { erreur: `${lib} : date invalide (format attendu AAAA-MM-JJ) — non enregistrée` };
    case 'siren': { // BANQUE-GARANTIES-1 : 9 chiffres (espaces tolérés) ; la clé de contrôle est vérifiée dans incoherences()
      const s = typeof brut === 'string' ? brut.replace(/[\s\u00a0\u202f.]/g, '') : typeof brut === 'number' ? String(brut) : '';
      return /^\d{9}$/.test(s) ? { valeur: s } : { erreur: `${lib} : 9 chiffres attendus — non enregistré` };
    }
    default: {
      const n = typeof brut === 'number' ? brut : typeof brut === 'string' ? nombreSaisi(brut) : null;
      if (n === null || !Number.isFinite(n)) return { erreur: `${lib} : nombre illisible — non enregistré` };
      if (n < 0) return { erreur: `${lib} : un montant ou un nombre ne peut pas être négatif — non enregistré` };
      if (def.type === 'entier' && !Number.isInteger(n)) return { erreur: `${lib} : nombre entier attendu — non enregistré` };
      if (def.type === 'pourcentage' && n > 100) return { erreur: `${lib} : pourcentage entre 0 et 100 attendu — non enregistré` };
      return { valeur: n };
    }
  }
}

/** Lecture SANS CONFIANCE (stockage du navigateur) : seuls les champs connus et valides sont gardés. */
export function lirePieces(brut: unknown): PiecesDeclarees {
  if (!brut || typeof brut !== 'object' || Array.isArray(brut)) return {};
  const src = brut as Record<string, unknown>;
  const res: Record<string, unknown> = {};
  for (const c of CHAMPS_PIECES) {
    if (!Object.prototype.hasOwnProperty.call(src, c.cle)) continue;
    const v = validerChamp(c.cle, src[c.cle]);
    if (v.erreur === undefined && v.valeur !== undefined) res[c.cle] = v.valeur;
  }
  const associes = validerAssocies(src.sccvAssocies).associes;
  if (associes.length) res.sccvAssocies = associes;
  const operations = validerOperations(src.operations).operations;
  if (operations.length) res.operations = operations;
  const garanties = validerGaranties(src.garanties);
  if (garanties) res.garanties = garanties;
  const lots = validerLots(src.lots).lots;
  if (lots.length) res.lots = lots;
  const benef = validerBeneficiaires(src.beneficiairesEffectifs).beneficiaires;
  if (benef.length) res.beneficiairesEffectifs = benef;
  const comptes = validerComptes(src.comptesSociete).comptes;
  if (comptes.length) res.comptesSociete = comptes;
  const dl = src.declareLe;
  if (dl && typeof dl === 'object' && !Array.isArray(dl)) {
    const dates: Record<string, string> = {};
    for (const p of PIECES) {
      const v = (dl as Record<string, unknown>)[p.cle];
      if (Object.prototype.hasOwnProperty.call(dl, p.cle) && estDateIso(v) && pieceRenseignee(res as PiecesDeclarees, p.cle)) dates[p.cle] = v;
    }
    if (Object.keys(dates).length) res.declareLe = dates;
  }
  return res as PiecesDeclarees;
}

/**
 * Saisie d'un champ du formulaire : valeur valide → enregistrée, et la pièce datée du jour de la déclaration ; valeur
 * invalide → pièces INCHANGÉES et erreur dite ; champ vidé → retiré (la date de déclaration suit la pièce).
 */
export function appliquerSaisie(p: PiecesDeclarees, cle: ChampPiece, brut: string, aujourdhui: string): { pieces: PiecesDeclarees; erreur: string | null } {
  const v = validerChamp(cle, brut);
  if (v.erreur !== undefined) return { pieces: p, erreur: v.erreur };
  const { declareLe, ...champs } = p;
  const suivant: Record<string, unknown> = { ...champs };
  if (v.valeur === undefined) delete suivant[cle]; else suivant[cle] = v.valeur;
  return { pieces: dater(suivant, declareLe, DEF_CHAMP.get(cle)!.piece, aujourdhui), erreur: null };
}
function dater(suivant: Record<string, unknown>, declareLe: PiecesDeclarees['declareLe'], piece: ClePiece, aujourdhui: string): PiecesDeclarees {
  const dates: Record<string, string> = { ...(declareLe ?? {}) };
  if (pieceRenseignee(suivant as PiecesDeclarees, piece) && estDateIso(aujourdhui)) dates[piece] = aujourdhui; else delete dates[piece];
  if (Object.keys(dates).length) suivant.declareLe = dates; else delete suivant.declareLe;
  return suivant as PiecesDeclarees;
}

// ── Champs structurés du porteur (SCCV, état des opérations, garanties proposées) ──
const texteCourt = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 200) : undefined);
/** Associés de la SCCV : nom obligatoire par ligne ; parts 0-100 (invalides : non enregistrées, erreur dite). */
export function validerAssocies(brut: unknown): { associes: AssocieSccv[]; erreurs: string[] } {
  const associes: AssocieSccv[] = []; const erreurs: string[] = [];
  if (!Array.isArray(brut)) return { associes, erreurs };
  brut.slice(0, 30).forEach((x, i) => {
    if (!x || typeof x !== 'object') return;
    const o = x as Record<string, unknown>;
    const nom = texteCourt(o.nom);
    if (!nom) { if (o.partsPct !== undefined && o.partsPct !== '' && o.partsPct !== null) erreurs.push(`Associé ${i + 1} : nom non renseigné — ligne non enregistrée`); return; }
    const v = validerChamp('reservationsPctCa', o.partsPct as unknown);
    if (v.erreur !== undefined) erreurs.push(`Associé « ${nom} » : parts entre 0 et 100 % attendues — non enregistrées`);
    associes.push(v.erreur === undefined && typeof v.valeur === 'number' ? { nom, partsPct: v.valeur } : { nom });
  });
  return { associes, erreurs };
}
const STATUTS_OPERATION = new Set(Object.keys(LIB_STATUT_OPERATION));
const ROLES_OPERATION = new Set(Object.keys(LIB_ROLE_OPERATION));
/** État des opérations : nom obligatoire par ligne ; logements entier ≥ 0, CA ≥ 0, année 1900-2100, statut connu. */
export function validerOperations(brut: unknown): { operations: OperationReference[]; erreurs: string[] } {
  const operations: OperationReference[] = []; const erreurs: string[] = [];
  if (!Array.isArray(brut)) return { operations, erreurs };
  brut.slice(0, 50).forEach((x, i) => {
    if (!x || typeof x !== 'object') return;
    const o = x as Record<string, unknown>;
    const nom = texteCourt(o.nom);
    const autres = ['commune', 'logements', 'caEur', 'anneeLivraison', 'statut', 'role'].some((k) => o[k] !== undefined && o[k] !== null && o[k] !== '');
    if (!nom) { if (autres) erreurs.push(`Opération ${i + 1} : nom non renseigné — ligne non enregistrée`); return; }
    const op: { -readonly [K in keyof OperationReference]: OperationReference[K] } = { nom };
    const commune = texteCourt(o.commune); if (commune) op.commune = commune;
    const lg = validerChamp('reservationsNombre', o.logements as unknown);
    if (lg.erreur !== undefined) erreurs.push(`Opération « ${nom} » : nombre de logements entier et positif attendu — non enregistré`); else if (typeof lg.valeur === 'number') op.logements = lg.valeur;
    const ca = validerChamp('creditSollicite', o.caEur as unknown);
    if (ca.erreur !== undefined) erreurs.push(`Opération « ${nom} » : chiffre d’affaires positif attendu — non enregistré`); else if (typeof ca.valeur === 'number') op.caEur = ca.valeur;
    const an = validerChamp('reservationsNombre', o.anneeLivraison as unknown);
    if (an.erreur !== undefined || (typeof an.valeur === 'number' && (an.valeur < 1900 || an.valeur > 2100))) erreurs.push(`Opération « ${nom} » : année de livraison sur quatre chiffres attendue — non enregistrée`);
    else if (typeof an.valeur === 'number') op.anneeLivraison = an.valeur;
    if (o.statut !== undefined && o.statut !== '' && o.statut !== null) {
      if (typeof o.statut === 'string' && STATUTS_OPERATION.has(o.statut)) op.statut = o.statut as StatutOperation; else erreurs.push(`Opération « ${nom} » : statut inconnu — non enregistré`);
    }
    if (o.role !== undefined && o.role !== '' && o.role !== null) {
      if (typeof o.role === 'string' && ROLES_OPERATION.has(o.role)) op.role = o.role as RoleOperation; else erreurs.push(`Opération « ${nom} » : rôle inconnu — non enregistré`);
    }
    operations.push(op);
  });
  return { operations, erreurs };
}
/** Garanties proposées : cases cochées et « autre » (texte) ; null si rien n'est coché ni écrit. */
export function validerGaranties(brut: unknown): GarantiesProposees | null {
  if (!brut || typeof brut !== 'object' || Array.isArray(brut)) return null;
  const o = brut as Record<string, unknown>;
  const g: { -readonly [K in keyof GarantiesProposees]: GarantiesProposees[K] } = {};
  for (const k of CLES_GARANTIES) if (o[k] === true) g[k] = true;
  const autre = texteCourt(o.autre); if (autre) g.autre = autre;
  return Object.keys(g).length ? g : null;
}
/** BANQUE-GARANTIES-1 — bénéficiaires effectifs : nom obligatoire par ligne ; part 0-100 % facultative. */
export function validerBeneficiaires(brut: unknown): { beneficiaires: BeneficiaireEffectif[]; erreurs: string[] } {
  const r = validerAssocies(versAssocies(brut));
  return { beneficiaires: r.associes.map((a) => (typeof a.partsPct === 'number' ? { nom: a.nom, partPct: a.partsPct } : { nom: a.nom })),
    erreurs: r.erreurs.map((e) => e.replace(/^Associé/, 'Bénéficiaire effectif').replace(/parts entre 0 et 100 % attendues/, 'part entre 0 et 100 % attendue').replace(/non enregistrées$/, 'non enregistrée')) };
}
/** Lecture des lignes « bénéficiaires effectifs » du formulaire (clé `partPct`) → forme commune avec les associés. */
function versAssocies(brut: unknown): unknown {
  return Array.isArray(brut) ? brut.map((x) => (x && typeof x === 'object' ? { nom: (x as Record<string, unknown>).nom, partsPct: (x as Record<string, unknown>).partPct } : x)) : brut;
}
/** Nombre maximal d'exercices déclarés (le dossier demande les deux dernières liasses ; trois tolérés). */
export const EXERCICES_MAX = 3;
/**
 * BANQUE-GARANTIES-1 — comptes des derniers exercices : année sur 4 chiffres (1900-2100), CA ≥ 0, résultat et fonds
 * propres de signe quelconque ; ligne vide ignorée ; valeur invalide non enregistrée et dite ; aucune valeur déduite.
 */
export function validerComptes(brut: unknown): { comptes: ExerciceComptable[]; erreurs: string[] } {
  const comptes: ExerciceComptable[] = []; const erreurs: string[] = [];
  if (!Array.isArray(brut)) return { comptes, erreurs };
  if (brut.length > EXERCICES_MAX) erreurs.push(`Comptes : ${brut.length} exercices, seuls les ${EXERCICES_MAX} premiers sont enregistrés`);
  brut.slice(0, EXERCICES_MAX).forEach((x, i) => {
    if (!x || typeof x !== 'object' || Array.isArray(x)) return;
    const o = x as Record<string, unknown>;
    if (['exercice', 'caEur', 'resultatEur', 'fondsPropresEur'].every((k) => vide(o[k]))) return;
    const nom = `Comptes, ligne ${i + 1}`;
    const c: { -readonly [K in keyof ExerciceComptable]: ExerciceComptable[K] } = {};
    if (!vide(o.exercice)) {
      const n = nombreBrut(o.exercice);
      if (n === null || !Number.isInteger(n) || n < 1900 || n > 2100) erreurs.push(`${nom} : année de l’exercice sur quatre chiffres attendue — non enregistrée`); else c.exercice = n;
    }
    if (!vide(o.caEur)) { const n = nombreBrut(o.caEur); if (n === null || n < 0) erreurs.push(`${nom} : chiffre d’affaires positif ou nul attendu — non enregistré`); else c.caEur = n; }
    if (!vide(o.resultatEur)) { const n = nombreBrut(o.resultatEur); if (n === null) erreurs.push(`${nom} : résultat illisible — non enregistré`); else c.resultatEur = n; }
    if (!vide(o.fondsPropresEur)) { const n = nombreBrut(o.fondsPropresEur); if (n === null) erreurs.push(`${nom} : fonds propres illisibles — non enregistrés`); else c.fondsPropresEur = n; }
    if (Object.keys(c).length) comptes.push(c);
  });
  return { comptes, erreurs };
}
/** Saisie d'un champ structuré : liste ou cases validées, lignes invalides écartées et dites ; pièce datée du jour. */
export function appliquerStructure(p: PiecesDeclarees, cle: ChampStructure, brut: unknown, aujourdhui: string): { pieces: PiecesDeclarees; erreurs: string[] } {
  const { declareLe, ...champs } = p;
  const suivant: Record<string, unknown> = { ...champs };
  let valeur: unknown; let erreurs: string[] = [];
  if (cle === 'sccvAssocies') { const r = validerAssocies(brut); valeur = r.associes.length ? r.associes : undefined; erreurs = r.erreurs; }
  else if (cle === 'operations') { const r = validerOperations(brut); valeur = r.operations.length ? r.operations : undefined; erreurs = r.erreurs; }
  else if (cle === 'lots') { const r = validerLots(brut); valeur = r.lots.length ? r.lots : undefined; erreurs = r.erreurs; }
  else if (cle === 'beneficiairesEffectifs') { const r = validerBeneficiaires(brut); valeur = r.beneficiaires.length ? r.beneficiaires : undefined; erreurs = r.erreurs; }
  else if (cle === 'comptesSociete') { const r = validerComptes(brut); valeur = r.comptes.length ? r.comptes : undefined; erreurs = r.erreurs; }
  else valeur = validerGaranties(brut) ?? undefined;
  if (valeur === undefined) delete suivant[cle]; else suivant[cle] = valeur;
  return { pieces: dater(suivant, declareLe, cle === 'lots' ? 'precommercialisation' : 'promoteur', aujourdhui), erreurs };
}

// ── Complétude et cohérence ──
const present = (p: PiecesDeclarees, c: ChampPiece | ChampStructure) => {
  const v = p[c];
  return Array.isArray(v) ? v.length > 0 : v !== undefined && v !== null && v !== '';
};
export const pieceRenseignee = (p: PiecesDeclarees, piece: ClePiece): boolean => DEF_PIECE.get(piece)!.principal.some((c) => present(p, c));
/** Aucune pièce déclarée (le dossier est alors strictement celui d'avant BANQUE-PIECES-1). */
export const aucunePiece = (p: PiecesDeclarees | null | undefined): boolean => !p || PIECES.every((x) => !pieceRenseignee(p, x.cle));

/** Détails attendus d'une pièce DÉCLARÉE mais encore non renseignés (ex. permis obtenu sans date d'obtention). */
export function detailsManquants(p: PiecesDeclarees, piece: ClePiece): string[] {
  if (!pieceRenseignee(p, piece)) return [];
  const m: string[] = [];
  const manque = (c: ChampPiece | ChampStructure, lib: string) => { if (!present(p, c)) m.push(lib); };
  switch (piece) {
    case 'foncier':
      manque('foncierDateSignature', 'date de signature');
      if (p.foncierNature !== 'acte_authentique') { manque('foncierPrix', 'prix'); manque('foncierConditions', 'conditions suspensives'); manque('foncierDateLimite', 'date limite de réalisation'); }
      else manque('foncierPrix', 'prix');
      break;
    case 'permis':
      if (p.permisStatut !== 'non_depose') manque('permisDateDepot', 'date de dépôt');
      if (p.permisStatut === 'obtenu') { manque('permisDateObtention', 'date d’obtention'); manque('permisNumero', 'numéro du permis'); }
      break;
    case 'recours': manque('permisDateAffichage', 'date de début de l’affichage'); break;
    case 'precommercialisation': {
      // BANQUE-LOTS-1 : avec une grille de prix, le montant réservé est CALCULÉ (le montant global déclaré n'est qu'un repli).
      const lots = p.lots ?? [];
      if (!lots.length) { manque('reservationsMontant', 'montant des réservations'); break; }
      const n = (k: number, lib: string) => { if (k) m.push(`${lib} de ${k} lot${k > 1 ? 's' : ''}`); };
      n(lots.filter((l) => typeof l.prixTtc !== 'number').length, 'prix');
      n(lots.filter((l) => typeof l.surfaceM2 !== 'number').length, 'surface habitable');
      n(lots.filter((l) => !l.statut).length, 'statut');
      n(lots.filter((l) => (l.statut === 'reserve' || l.statut === 'acte') && !l.dateReservation).length, 'date de réservation');
      break;
    }
    case 'gfa': if (p.gfaStatut !== 'non_demandee') manque('gfaGarant', 'garant'); break;
    case 'promoteur':
      manque('promoteurSociete', 'raison sociale'); manque('promoteurForme', 'forme juridique'); manque('promoteurAnnees', 'années d’activité'); manque('promoteurDirigeants', 'dirigeants');
      manque('sccvNom', 'SCCV dédiée'); manque('sccvAssocies', 'associés et parts de la SCCV'); manque('operations', 'état des opérations'); manque('garanties', 'garanties proposées');
      break;
    case 'contact': if (!present(p, 'contactTelephone') && !present(p, 'contactEmail')) m.push('téléphone ou e-mail'); break;
    default: break;
  }
  return m;
}

export interface Completude {
  readonly renseignees: number; readonly total: number;
  /** « 4 pièces sur 10 renseignées ». */
  readonly texte: string;
  /** Libellés des pièces non renseignées. */
  readonly manquantes: readonly string[];
  /** « Permis de construire : date d’obtention » — détails manquants des pièces déclarées. */
  readonly details: readonly string[];
}
export function completude(p: PiecesDeclarees | null | undefined): Completude {
  const pieces = p ?? {};
  const ok = PIECES.filter((x) => pieceRenseignee(pieces, x.cle));
  const details = PIECES.flatMap((x) => { const d = detailsManquants(pieces, x.cle); return d.length ? [`${x.libelle} : ${d.join(', ')}`] : []; });
  return {
    renseignees: ok.length, total: PIECES.length,
    texte: `${ok.length} pièce${ok.length > 1 ? 's' : ''} sur ${PIECES.length} renseignée${ok.length > 1 ? 's' : ''}`,
    manquantes: PIECES.filter((x) => !pieceRenseignee(pieces, x.cle)).map((x) => x.libelle), details,
  };
}

/** Incohérences entre valeurs valides : SIGNALÉES, jamais corrigées (dates comparées au format AAAA-MM-JJ). */
export function incoherences(p: PiecesDeclarees | null | undefined): string[] {
  if (!p) return [];
  const r: string[] = [];
  const avant = (a: string | undefined, b: string | undefined) => !!a && !!b && a < b;
  if (avant(p.permisDateObtention, p.permisDateDepot)) r.push(`Permis de construire : date d’obtention (${dateFr(p.permisDateObtention)}) antérieure à la date de dépôt (${dateFr(p.permisDateDepot)}).`);
  if (avant(p.permisDateAffichage, p.permisDateObtention)) r.push(`Permis de construire : premier affichage (${dateFr(p.permisDateAffichage)}) antérieur à l’obtention (${dateFr(p.permisDateObtention)}).`);
  if (p.permisStatut && p.permisStatut !== 'obtenu' && (p.permisDateObtention || p.permisNumero)) r.push(`Permis de construire : statut « ${LIB_STATUT_PERMIS[p.permisStatut].toLowerCase()} » alors qu’une date d’obtention ou un numéro est déclaré.`);
  if (p.permisStatut === 'non_depose' && p.permisDateDepot) r.push('Permis de construire : statut « non déposé » alors qu’une date de dépôt est déclarée.');
  if ((p.recoursStatut || p.permisDateAffichage) && p.permisStatut && p.permisStatut !== 'obtenu') r.push('Affichage ou situation des recours déclarés alors que le permis n’est pas déclaré obtenu.');
  const parts = (p.sccvAssocies ?? []).map((a) => a.partsPct);
  if (parts.length && parts.every((x): x is number => typeof x === 'number')) {
    const somme = Math.round(parts.reduce((a, b) => a + b, 0) * 100) / 100;
    if (somme !== 100) r.push(`SCCV : la somme des parts déclarées des associés fait ${grouper(somme, Number.isInteger(somme) ? 0 : 2)} %, et non 100 %.`);
  }
  if (avant(p.foncierDateLimite, p.foncierDateSignature)) r.push(`Maîtrise foncière : date limite de réalisation (${dateFr(p.foncierDateLimite)}) antérieure à la signature (${dateFr(p.foncierDateSignature)}).`);
  if (avant(p.dateDemarrage, p.permisDateObtention)) r.push(`Date prévue de démarrage des travaux (${dateFr(p.dateDemarrage)}) antérieure à l’obtention du permis (${dateFr(p.permisDateObtention)}).`);
  if (p.reservationsNombre === 0 && ((p.reservationsMontant ?? 0) > 0 || (p.reservationsPctCa ?? 0) > 0)) r.push('Pré-commercialisation : aucune réservation déclarée mais un montant ou une part du chiffre d’affaires est déclaré.');
  if (p.gfaStatut === 'obtenue' && !p.gfaGarant) r.push('Garantie financière d’achèvement déclarée obtenue sans garant.');
  r.push(...incoherencesGrille(p));
  r.push(...incoherencesPorteurGaranties(p));
  return r;
}

/** BANQUE-GARANTIES-1 — SIREN : 9 chiffres dont la clé (algorithme de Luhn) est juste. Pure. */
export function sirenValide(siren: string | null | undefined): boolean {
  if (typeof siren !== 'string' || !/^\d{9}$/.test(siren)) return false;
  let somme = 0;
  for (let i = 0; i < 9; i += 1) { let c = Number(siren[i]); if (i % 2 === 1) { c *= 2; if (c > 9) c -= 9; } somme += c; }
  return somme % 10 === 0;
}
/** « 123 456 789 » (affichage). */
export const sirenLisible = (s: string): string => (/^\d{9}$/.test(s) ? `${s.slice(0, 3)} ${s.slice(3, 6)} ${s.slice(6)}` : s);
/**
 * BANQUE-GARANTIES-1 — incohérences du porteur et des garanties (SIGNALÉES, jamais corrigées). Préfixes : « Société de
 * promotion », « SCCV », « Comptes » → annexe B ; « Garantie financière » → annexe C (dossierBanquePieces.ts).
 */
export function incoherencesPorteurGaranties(p: PiecesDeclarees): string[] {
  const r: string[] = [];
  if (p.promoteurSiren && !sirenValide(p.promoteurSiren)) r.push(`Société de promotion : SIREN ${sirenLisible(p.promoteurSiren)} — clé de contrôle incorrecte, à vérifier sur l’extrait Kbis.`);
  if (p.sccvSiren && !sirenValide(p.sccvSiren)) r.push(`SCCV : SIREN ${sirenLisible(p.sccvSiren)} — clé de contrôle incorrecte, à vérifier sur l’extrait Kbis.`);
  if (p.sccvSiren && p.promoteurSiren && p.sccvSiren === p.promoteurSiren) r.push('SCCV : même SIREN que la société de promotion — la SCCV dédiée est une personne morale distincte, à vérifier.');
  const annees = (p.comptesSociete ?? []).map((c) => c.exercice).filter((x): x is number => typeof x === 'number');
  const doublons = [...new Set(annees.filter((a, i) => annees.indexOf(a) !== i))];
  if (doublons.length) r.push(`Comptes de la société : exercice(s) ${doublons.join(', ')} déclaré(s) plusieurs fois.`);
  if (p.gfaStatut === 'accord_principe' && !p.gfaGarant) r.push('Garantie financière d’achèvement : accord de principe déclaré sans garant.');
  // BANQUE-GFA-CHAT-1 : le bilan prend la GFA en % du CA HT OU en € ; les deux déclarés : à trancher par l'utilisateur.
  if (typeof p.gfaCoutEur === 'number' && typeof p.gfaCoutPctCaHt === 'number') r.push('Garantie financière d’achèvement : coût déclaré à la fois en euros et en % du CA HT — le bilan n’en prend qu’un : gardez une seule forme.');
  if (typeof p.gfaCoutPct === 'number') r.push(`Garantie financière d’achèvement : ancienne saisie du coût en % du CA TTC (${pct(p.gfaCoutPct)}) — à ressaisir en % du CA HT ou en € (non convertie).`);
  return r;
}

// ── BANQUE-GARANTIES-1 — Régime des délais de recours selon la date de délivrance du permis ──
/** Entrée en vigueur de l'art. L. 600-12-2 C. urb. (loi n° 2025-1129 du 26/11/2025) : décisions intervenues à compter de cette date. */
export const DATE_REGIME_RECOURS_2025 = '2025-11-28';
export interface RegimeDelaisRecours {
  /** `loi_2025` : permis délivré à compter du 28/11/2025 ; `anterieur` : avant ; null : date de délivrance non renseignée. */
  readonly regime: 'loi_2025' | 'anterieur' | null;
  readonly texte: string;
}
/**
 * Régime applicable aux recours contre le permis, d'après la date d'obtention DÉCLARÉE (fiche 4 du ministère de la
 * Transition écologique : le nouveau régime vaut pour les décisions intervenues à compter du 28/11/2025, même si la
 * demande est antérieure). Le calcul de la date indicative (delaisRecours) est le même dans les deux régimes : il
 * suppose qu'aucun recours (gracieux ou contentieux) n'a été formé — d'où l'attestation de non-recours à joindre.
 */
export function regimeDelaisRecours(p: PiecesDeclarees | null | undefined): RegimeDelaisRecours {
  const d = p?.permisDateObtention;
  if (!d || !estDateIso(d)) return { regime: null, texte: 'Régime des délais de recours non déterminé : date d’obtention du permis non renseignée.' };
  if (d >= DATE_REGIME_RECOURS_2025) return { regime: 'loi_2025', texte: `Permis délivré le ${dateFr(d)}, à compter du 28/11/2025 : régime de l’art. L. 600-12-2 du code de l’urbanisme — un recours gracieux ou hiérarchique doit être formé dans le mois et ne proroge pas le délai de recours contentieux de deux mois ; la date indicative ne dépend donc pas d’un recours gracieux.` };
  return { regime: 'anterieur', texte: `Permis délivré le ${dateFr(d)}, avant le 28/11/2025 : régime antérieur — un recours gracieux ou hiérarchique formé dans le délai de deux mois prorogeait le délai de recours contentieux ; la date indicative suppose qu’aucun recours gracieux n’a été formé.` };
}

// ── Affichage (dossier banque) ──
/** Valeur lisible d'un champ déclaré (montants et pourcentages tels que saisis : aucun calcul). */
export function valeurLisible(p: PiecesDeclarees, c: ChampPiece): string | null {
  const v = p[c];
  if (v === undefined || v === null || v === '') return null;
  const def = DEF_CHAMP.get(c)!;
  switch (def.type) {
    case 'date': return dateFr(v as string);
    case 'montant': return eur(v as number);
    case 'pourcentage': return pct(v as number);
    case 'entier': return grouper(v as number);
    case 'choix': return def.choix!.find((x) => x.valeur === v)?.libelle ?? String(v);
    case 'siren': return sirenLisible(String(v));
    default: return String(v);
  }
}
export const champsDeLaPiece = (piece: ClePiece): readonly DefinitionChamp[] => CHAMPS_PIECES.filter((c) => c.piece === piece);
export const definitionPiece = (piece: ClePiece): DefinitionPiece => DEF_PIECE.get(piece)!;
/** « déclaré par l'utilisateur le 08/12/2026 » (date inconnue : dit tel quel, jamais inventée). */
export const mentionDeclaration = (p: PiecesDeclarees, piece: ClePiece): string => {
  const d = p.declareLe?.[piece];
  return d ? `déclaré par l’utilisateur le ${dateFr(d)}` : 'déclaré par l’utilisateur (date de déclaration non renseignée)';
};

// ── Stockage par conversation (navigateur) ──
interface MessageAvecId { readonly id?: string | null }
/** Même clé de conversation que le choix d'illustration (INTEGRATION-11) : premier message identifié. */
export const clePiecesConversation = (messages: readonly MessageAvecId[]): string => `mimmoza.banque.pieces.v1:${messages.find((m) => m.id)?.id ?? 'conversation'}`;
export type StockageCle = Pick<Storage, 'getItem' | 'setItem'>;
/**
 * BANQUE-LOTS-1 — version du CONTENU stocké (la clé ne change pas : les pièces déjà saisies restent à leur place).
 * v1 = contenu sans champ `version` (BANQUE-PIECES-1) ; v2 = même contenu + `version: 2` + `lots` éventuels.
 */
export const VERSION_PIECES_STOCKEES = 2;
/**
 * Montée de version d'un contenu stocké : v1 (sans `version`) → v2 SANS PERTE (tous les champs v1 sont relus tels
 * quels ; la grille de lots est simplement absente). Contenu v2 : relu. Version future inconnue : champs connus relus.
 */
export function monterVersionPieces(brut: unknown): PiecesDeclarees {
  if (!brut || typeof brut !== 'object' || Array.isArray(brut)) return {};
  const contenu: Record<string, unknown> = { ...(brut as Record<string, unknown>) };
  delete contenu.version;
  return lirePieces(contenu);
}
export function lirePiecesStockees(stockage: Pick<Storage, 'getItem'> | null | undefined, cle: string): PiecesDeclarees {
  try { const v = stockage?.getItem(cle); return v ? monterVersionPieces(JSON.parse(v)) : {}; } catch { return {}; }
}
export function ecrirePiecesStockees(stockage: Pick<Storage, 'setItem'> | null | undefined, cle: string, p: PiecesDeclarees): boolean {
  try { if (!stockage) return false; stockage.setItem(cle, JSON.stringify({ ...p, version: VERSION_PIECES_STOCKEES })); return true; } catch { return false; }
}

/** Brochure : SEUL le contact déclaré peut y apparaître, et seulement si la brochure n'a pas déjà son propre contact. */
export interface ContactBrochure { readonly nom?: string; readonly telephone?: string; readonly email?: string; readonly site?: string; readonly adresse?: string }
export function complementsAvecContactDeclare<C extends { readonly contact?: ContactBrochure }>(complements: C, p: PiecesDeclarees | null | undefined): C {
  const propre = complements.contact && Object.values(complements.contact).some((x) => typeof x === 'string' && x.trim());
  if (propre || !p || !pieceRenseignee(p, 'contact')) return complements;
  return { ...complements, contact: { nom: p.contactNom, telephone: p.contactTelephone, email: p.contactEmail } };
}

// ── Délais de recours et de retrait du permis (calcul INDICATIF par le code, à partir des dates DÉCLARÉES) ──
/** Références vérifiées le 08/12/2026 (BANQUE-PIECES-1, journal § sources). */
export const REFERENCES_DELAIS_RECOURS: readonly string[] = [
  'Recours contentieux des tiers : 2 mois à compter du premier jour d’une période continue de deux mois d’affichage sur le terrain (art. R. 600-2 du code de l’urbanisme).',
  'Retrait du permis par l’administration : 3 mois après la date de la décision (art. L. 424-5 du code de l’urbanisme).',
  'Recours gracieux ou hiérarchique : 1 mois ; il ne proroge plus le délai de recours contentieux (art. L. 600-12-2 du code de l’urbanisme, créé par la loi n° 2025-1129 du 26 novembre 2025, en vigueur le 28 novembre 2025).',
];
export const MENTION_DATE_RECOURS = 'date indicative de fin des délais de recours et de retrait — attestation de non-recours à joindre';
/** AAAA-MM-JJ + n mois (jour ramené au dernier jour du mois si besoin : 30/11 + 3 mois → 28/02). */
export function ajouterMois(iso: string, n: number): string | null {
  if (!estDateIso(iso)) return null;
  const [a, m, j] = iso.split('-').map(Number);
  const total = a * 12 + (m - 1) + n;
  const an = Math.floor(total / 12), mois = total % 12;
  const dernier = new Date(Date.UTC(an, mois + 1, 0)).getUTCDate();
  return `${String(an).padStart(4, '0')}-${String(mois + 1).padStart(2, '0')}-${String(Math.min(j, dernier)).padStart(2, '0')}`;
}
export interface DelaisRecours {
  /** Fin du délai de recours contentieux des tiers (début d'affichage + 2 mois). */
  readonly finRecoursTiers: string | null;
  /** Fin du délai de retrait administratif (obtention + 3 mois). */
  readonly finRetrait: string | null;
  /** La plus tardive des deux, seulement si les deux dates déclarées sont connues. */
  readonly dateIndicative: string | null;
  /** Ce qui empêche le calcul complet. */
  readonly manques: readonly string[];
}
export function delaisRecours(p: PiecesDeclarees | null | undefined): DelaisRecours {
  const finRecoursTiers = p?.permisDateAffichage ? ajouterMois(p.permisDateAffichage, 2) : null;
  const finRetrait = p?.permisDateObtention ? ajouterMois(p.permisDateObtention, 3) : null;
  const manques: string[] = [];
  if (!finRecoursTiers) manques.push('date de début de l’affichage non renseignée : délai de recours des tiers non calculé');
  if (!finRetrait) manques.push('date d’obtention du permis non renseignée : délai de retrait non calculé');
  const dateIndicative = finRecoursTiers && finRetrait ? (finRecoursTiers > finRetrait ? finRecoursTiers : finRetrait) : null;
  return { finRecoursTiers, finRetrait, dateIndicative, manques };
}

// ── BANQUE-LOTS-1 — Grille de prix par lot (déclarée), état de commercialisation (calculé), écarts avec le bilan ──
const STATUTS_LOT = new Set(Object.keys(LIB_STATUT_LOT));
const FINANCEMENTS = new Set(Object.keys(LIB_FINANCEMENT_ACQUEREUR));
/** Nombre maximal de lignes de la grille (au-delà : ignorées et dites). */
export const LOTS_MAX = 500;
const CHAMPS_LOT = ['numero', 'typologie', 'etage', 'surfaceM2', 'annexes', 'prixTtc', 'statut', 'dateReservation', 'financementAcquereur', 'dateDesistement'] as const;
const vide = (v: unknown) => v === undefined || v === null || (typeof v === 'string' && !v.trim());
const nombreBrut = (v: unknown): number | null => (typeof v === 'number' ? (Number.isFinite(v) ? v : null) : typeof v === 'string' ? nombreSaisi(v) : null);
/**
 * Grille de lots : une ligne entièrement vide est ignorée ; une valeur invalide (surface ≤ 0, prix < 0, date non ISO,
 * statut inconnu) n'est PAS enregistrée et l'erreur est dite ; le reste de la ligne est gardé. Rien n'est déduit.
 */
export function validerLots(brut: unknown): { lots: LotDeclare[]; erreurs: string[] } {
  const lots: LotDeclare[] = []; const erreurs: string[] = [];
  if (!Array.isArray(brut)) return { lots, erreurs };
  if (brut.length > LOTS_MAX) erreurs.push(`Grille de prix : ${brut.length} lignes, seules les ${LOTS_MAX} premières sont enregistrées`);
  brut.slice(0, LOTS_MAX).forEach((x, i) => {
    if (!x || typeof x !== 'object' || Array.isArray(x)) return;
    const o = x as Record<string, unknown>;
    if (CHAMPS_LOT.every((k) => vide(o[k]))) return;
    const nom = texteCourt(o.numero) ? `Lot « ${texteCourt(o.numero)} »` : `Lot ligne ${i + 1}`;
    const l: { -readonly [K in keyof LotDeclare]: LotDeclare[K] } = {};
    const numero = texteCourt(o.numero); if (numero) l.numero = numero.slice(0, 40);
    const typologie = texteCourt(o.typologie); if (typologie) l.typologie = typologie.slice(0, 60);
    const etage = texteCourt(o.etage); if (etage) l.etage = etage.slice(0, 20);
    const annexes = texteCourt(o.annexes); if (annexes) l.annexes = annexes;
    if (!vide(o.surfaceM2)) {
      const n = nombreBrut(o.surfaceM2);
      if (n === null || n <= 0) erreurs.push(`${nom} : surface habitable supérieure à 0 attendue — non enregistrée`); else l.surfaceM2 = n;
    }
    if (!vide(o.prixTtc)) {
      const n = nombreBrut(o.prixTtc);
      if (n === null || n < 0) erreurs.push(`${nom} : prix TTC positif ou nul attendu — non enregistré`); else l.prixTtc = n;
    }
    if (!vide(o.statut)) { if (typeof o.statut === 'string' && STATUTS_LOT.has(o.statut)) l.statut = o.statut as StatutLot; else erreurs.push(`${nom} : statut inconnu — non enregistré`); }
    if (!vide(o.financementAcquereur)) {
      if (typeof o.financementAcquereur === 'string' && FINANCEMENTS.has(o.financementAcquereur)) l.financementAcquereur = o.financementAcquereur as FinancementAcquereur;
      else erreurs.push(`${nom} : financement de l’acquéreur oui, non ou inconnu attendu — non enregistré`);
    }
    for (const [k, lib] of [['dateReservation', 'date de réservation'], ['dateDesistement', 'date de désistement']] as const) {
      if (vide(o[k])) continue;
      const v = typeof o[k] === 'string' ? (o[k] as string).trim() : o[k];
      if (estDateIso(v)) l[k] = v; else erreurs.push(`${nom} : ${lib} invalide (format attendu AAAA-MM-JJ) — non enregistrée`);
    }
    if (Object.keys(l).length) lots.push(l); else erreurs.push(`${nom} : aucune valeur valide — ligne non enregistrée`);
  });
  return { lots, erreurs };
}

const reserveOuActe = (l: LotDeclare) => l.statut === 'reserve' || l.statut === 'acte';
const arr1 = (x: number) => Math.round(x * 10) / 10;
const arr2 = (x: number) => Math.round(x * 100) / 100;

/** Incohérences INTERNES à la grille déclarée (signalées, jamais corrigées). */
export function incoherencesGrille(p: PiecesDeclarees | null | undefined): string[] {
  const lots = p?.lots ?? [];
  if (!lots.length) return [];
  const r: string[] = [];
  const nom = (l: LotDeclare, i: number) => (l.numero ? `lot ${l.numero}` : `lot de la ligne ${i + 1}`);
  const vus = new Map<string, number>();
  for (const l of lots) if (l.numero) vus.set(l.numero.toLowerCase(), (vus.get(l.numero.toLowerCase()) ?? 0) + 1);
  const doublons = [...vus.entries()].filter(([, n]) => n > 1).map(([k]) => lots.find((l) => l.numero?.toLowerCase() === k)!.numero!);
  if (doublons.length) r.push(`Grille de prix : numéro(s) de lot déclaré(s) plusieurs fois : ${doublons.join(', ')}.`);
  lots.forEach((l, i) => {
    if ((l.statut === 'libre' || l.statut === 'optionne') && l.dateReservation && !(l.dateDesistement && l.dateDesistement >= l.dateReservation))
      r.push(`Grille de prix : ${nom(l, i)} déclaré « ${LIB_STATUT_LOT[l.statut].toLowerCase()} » avec une date de réservation (${dateFr(l.dateReservation)}) et sans désistement postérieur.`);
    if (reserveOuActe(l) && l.dateDesistement && (!l.dateReservation || l.dateReservation <= l.dateDesistement))
      r.push(`Grille de prix : ${nom(l, i)} déclaré « ${LIB_STATUT_LOT[l.statut!].toLowerCase()} » alors qu’un désistement (${dateFr(l.dateDesistement)}) est déclaré sans réservation postérieure.`);
    if (l.statut === 'libre' && l.financementAcquereur === 'oui') r.push(`Grille de prix : ${nom(l, i)} déclaré libre avec un financement d’acquéreur obtenu.`);
  });
  const nb = lots.filter(reserveOuActe).length;
  if (typeof p?.reservationsNombre === 'number' && p.reservationsNombre !== nb)
    r.push(`Pré-commercialisation : nombre de réservations déclaré (${grouper(p.reservationsNombre)}) différent du nombre de lots réservés ou actés de la grille de prix (${grouper(nb)}).`);
  return r;
}

/** État de commercialisation CALCULÉ par le code à partir de la grille déclarée (aucune valeur estimée). */
export interface EtatCommercialisation {
  readonly nbLots: number;
  readonly nbLibres: number; readonly nbOptionnes: number; readonly nbReserves: number; readonly nbActes: number; readonly nbSansStatut: number;
  readonly nbDesistements: number;
  /** Lots réservés ou actés dont le financement de l'acquéreur est déclaré obtenu. */
  readonly nbFinancementObtenu: number;
  /** Part des lots réservés ou actés, en % du nombre de lots de la grille (1 décimale). */
  readonly partLotsReservesActesPct: number | null;
  /** Somme des prix TTC des lots réservés et actés (lots sans prix : non comptés, et dits). */
  readonly montantReserveTtc: number | null;
  readonly lotsReservesSansPrix: number;
  /** Somme des prix TTC de tous les lots ayant un prix. */
  readonly montantGrilleTtc: number | null;
  readonly lotsSansPrix: number;
  /** Somme des surfaces habitables, seulement si TOUS les lots ont une surface. */
  readonly surfaceTotaleM2: number | null;
  readonly lotsSansSurface: number;
  /** Prix moyen TTC au m² : Σ prix ÷ Σ surfaces des lots ayant les deux (null : aucun). */
  readonly prixMoyenM2Ttc: number | null;
  readonly lotsPrixEtSurface: number;
}
/** Le taux (montant réservé ÷ CA TTC du bilan) est calculé par dossierBanquePieces.ts (tauxGrille), formule unique. */
export function etatCommercialisation(lots: readonly LotDeclare[] | null | undefined): EtatCommercialisation {
  const L = lots ?? [];
  const n = (f: (l: LotDeclare) => boolean) => L.filter(f).length;
  const somme = (xs: readonly LotDeclare[]) => xs.reduce((a, l) => a + (l.prixTtc ?? 0), 0);
  const resActes = L.filter(reserveOuActe);
  const resPrix = resActes.filter((l) => typeof l.prixTtc === 'number');
  const avecPrix = L.filter((l) => typeof l.prixTtc === 'number');
  const deux = L.filter((l) => typeof l.prixTtc === 'number' && typeof l.surfaceM2 === 'number');
  const surf2 = deux.reduce((a, l) => a + l.surfaceM2!, 0);
  const montantReserveTtc = resPrix.length ? arr2(somme(resPrix)) : resActes.length ? null : L.length ? 0 : null;
  return {
    nbLots: L.length, nbLibres: n((l) => l.statut === 'libre'), nbOptionnes: n((l) => l.statut === 'optionne'), nbReserves: n((l) => l.statut === 'reserve'),
    nbActes: n((l) => l.statut === 'acte'), nbSansStatut: n((l) => !l.statut), nbDesistements: n((l) => !!l.dateDesistement),
    nbFinancementObtenu: resActes.filter((l) => l.financementAcquereur === 'oui').length,
    partLotsReservesActesPct: L.length ? arr1((resActes.length / L.length) * 100) : null,
    montantReserveTtc, lotsReservesSansPrix: resActes.length - resPrix.length,
    montantGrilleTtc: avecPrix.length ? arr2(somme(avecPrix)) : null, lotsSansPrix: L.length - avecPrix.length,
    surfaceTotaleM2: L.length && L.every((l) => typeof l.surfaceM2 === 'number') ? arr2(L.reduce((a, l) => a + l.surfaceM2!, 0)) : null,
    lotsSansSurface: n((l) => typeof l.surfaceM2 !== 'number'),
    prixMoyenM2Ttc: deux.length && surf2 > 0 ? Math.round(somme(deux) / surf2) : null, lotsPrixEtSurface: deux.length,
  };
}

/**
 * Pré-remplissage de la grille depuis le programme de la conversation (sortie du bilan programme ou M06, lue par
 * donneesProjet.ts) : lignes (typologie, surface) SEULEMENT, prix et statut VIDES — jamais de prix calculé.
 *   · programme avec typologies (`typologies` : { T2: 4, … } ou [{ typologie, nombre, surface_m2 }]) : une ligne par
 *     logement, avec la surface SEULEMENT si le programme la donne pour la typologie ;
 *   · sinon, programme avec logements libres / sociaux (ProgrammeBilan) : une ligne par logement, typologie « Logement
 *     libre » ou « Logement social (LLS) », surface vide (le programme ne donne qu'une moyenne, pas la surface du lot) ;
 *   · aucun programme lisible : grille vide.
 */
export function lotsDepuisProgramme(programme: unknown): LotDeclare[] {
  if (!programme || typeof programme !== 'object' || Array.isArray(programme)) return [];
  const g = programme as Record<string, unknown>;
  const entier = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && v > 0 ? v : 0);
  const surf = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : undefined);
  const lignes: LotDeclare[] = [];
  const ajouter = (typologie: string, nombre: number, surfaceM2?: number) => {
    for (let i = 0; i < nombre && lignes.length < LOTS_MAX; i += 1) lignes.push(surfaceM2 ? { typologie, surfaceM2 } : { typologie });
  };
  const t = g.typologies;
  if (Array.isArray(t)) {
    for (const x of t) {
      if (!x || typeof x !== 'object') continue;
      const o = x as Record<string, unknown>;
      const code = texteCourt(o.typologie) ?? texteCourt(o.code);
      if (code) ajouter(code, entier(o.nombre), surf(o.surface_m2) ?? surf(o.surfaceM2));
    }
  } else if (t && typeof t === 'object') {
    for (const [code, nb] of Object.entries(t as Record<string, unknown>)) if (texteCourt(code)) ajouter(code.trim(), entier(nb));
  }
  if (lignes.length) return lignes;
  ajouter('Logement libre', entier(g.logements_libres));
  ajouter('Logement social (LLS)', entier(g.logements_lls));
  return lignes;
}
/** Surface moyenne indiquée par le programme pour une ligne pré-remplie (AIDE à la saisie, jamais enregistrée). */
export function surfaceMoyenneProgramme(programme: unknown, typologie: string | undefined): number | null {
  if (!programme || typeof programme !== 'object' || !typologie) return null;
  const g = programme as Record<string, unknown>;
  const moy = (s: unknown, n: unknown) => (typeof s === 'number' && typeof n === 'number' && n > 0 && s > 0 ? Math.round((s / n) * 10) / 10 : null);
  if (typologie === 'Logement libre') return moy(g.shab_libre_m2, g.logements_libres);
  if (typologie === 'Logement social (LLS)') return moy(g.shab_lls_m2, g.logements_lls);
  return null;
}
/** Mention du dossier : « Grille déclarée par l’utilisateur le 08/12/2026 — état notarié des réservations à joindre ». */
export const MENTION_ETAT_NOTARIE = 'état notarié des réservations à joindre';
export const mentionGrille = (p: PiecesDeclarees): string => `${mentionDeclaration(p, 'precommercialisation')} — ${MENTION_ETAT_NOTARIE}`;
