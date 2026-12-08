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
}
/** Garanties PROPOSÉES par le porteur (déclaratives). */
export interface GarantiesProposees {
  readonly hypotheque?: boolean; readonly nantissementParts?: boolean; readonly cautionDirigeants?: boolean; readonly autre?: string;
}
export type StatutGfa = 'non_demandee' | 'demandee' | 'obtenue';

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
  readonly promoteurSociete?: string;
  readonly promoteurForme?: string;
  readonly promoteurAnnees?: number;
  readonly promoteurDirigeants?: string;
  readonly sccvNom?: string;
  readonly sccvAssocies?: readonly AssocieSccv[];
  readonly operations?: readonly OperationReference[];
  readonly garanties?: GarantiesProposees;
  readonly contactNom?: string;
  readonly contactTelephone?: string;
  readonly contactEmail?: string;
  readonly dateDemarrage?: string;
  readonly apportFondsPropres?: number;
  readonly creditSollicite?: number;
  /** Date (AAAA-MM-JJ) de la dernière déclaration de chaque pièce. */
  readonly declareLe?: Readonly<Partial<Record<ClePiece, string>>>;
}
/** Champs structurés (listes, cases) : validés par leurs propres fonctions, hors CHAMPS_PIECES. */
export type ChampStructure = 'sccvAssocies' | 'operations' | 'garanties';
export type ChampPiece = Exclude<keyof PiecesDeclarees, 'declareLe' | ChampStructure>;

export type ClePiece = 'foncier' | 'permis' | 'recours' | 'precommercialisation' | 'gfa' | 'promoteur' | 'contact' | 'demarrage' | 'apport' | 'credit';
type TypeChamp = 'texte' | 'date' | 'montant' | 'entier' | 'pourcentage' | 'choix';

export interface DefinitionChamp {
  readonly cle: ChampPiece; readonly piece: ClePiece; readonly libelle: string; readonly type: TypeChamp;
  readonly choix?: readonly { readonly valeur: string; readonly libelle: string }[]; readonly aide?: string;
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
export const LIB_GARANTIES: Readonly<Record<'hypotheque' | 'nantissementParts' | 'cautionDirigeants', string>> = {
  hypotheque: 'Hypothèque ou promesse d’hypothèque', nantissementParts: 'Nantissement des parts de la SCCV', cautionDirigeants: 'Caution personnelle des dirigeants',
};
export const LIB_STATUT_GFA: Readonly<Record<StatutGfa, string>> = { non_demandee: 'Non demandée', demandee: 'Demandée', obtenue: 'Obtenue' };
const options = (r: Readonly<Record<string, string>>) => Object.entries(r).map(([valeur, libelle]) => ({ valeur, libelle }));

export const PIECES: readonly DefinitionPiece[] = [
  { cle: 'foncier', libelle: 'Maîtrise foncière', principal: ['foncierNature'], justificatif: 'copie de la promesse ou du compromis de vente signé (ou de l’acte), avec ses conditions suspensives' },
  { cle: 'permis', libelle: 'Permis de construire', principal: ['permisStatut'], justificatif: 'récépissé de dépôt ou arrêté de permis de construire' },
  { cle: 'recours', libelle: 'Affichage et délais de recours', principal: ['permisDateAffichage', 'recoursStatut'], justificatif: 'constats d’affichage par commissaire de justice et attestation de non-recours et de non-retrait' },
  { cle: 'precommercialisation', libelle: 'Pré-commercialisation', principal: ['reservationsNombre'], justificatif: 'état des réservations et copies des contrats de réservation signés' },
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
  { cle: 'promoteurSociete', piece: 'promoteur', libelle: 'Raison sociale de la société de promotion', type: 'texte' },
  { cle: 'promoteurForme', piece: 'promoteur', libelle: 'Forme juridique', type: 'texte', aide: 'ex. SAS, SARL' },
  { cle: 'promoteurAnnees', piece: 'promoteur', libelle: 'Années d’activité', type: 'entier' },
  { cle: 'promoteurDirigeants', piece: 'promoteur', libelle: 'Dirigeants', type: 'texte', aide: 'ex. Prénom Nom (président)' },
  { cle: 'sccvNom', piece: 'promoteur', libelle: 'SCCV dédiée à l’opération (nom)', type: 'texte' },
  { cle: 'contactNom', piece: 'contact', libelle: 'Nom du contact', type: 'texte' },
  { cle: 'contactTelephone', piece: 'contact', libelle: 'Téléphone', type: 'texte' },
  { cle: 'contactEmail', piece: 'contact', libelle: 'E-mail', type: 'texte' },
  // D3 (décision d'Albé du 08/12/2026) : date du DÉBUT DES TRAVAUX ; le calendrier du dossier place le premier mois des travaux à cette date.
  { cle: 'dateDemarrage', piece: 'demarrage', libelle: 'Date prévue de démarrage des travaux', type: 'date', aide: 'ouverture du chantier ; les phases antérieures (acquisition, permis, délais de recours) sont remontées dans le calendrier' },
  { cle: 'apportFondsPropres', piece: 'apport', libelle: 'Apport en fonds propres prévu (€)', type: 'montant' },
  { cle: 'creditSollicite', piece: 'credit', libelle: 'Montant de crédit sollicité (€)', type: 'montant' },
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
  const s = brut.replace(/[\s  €%]/g, '').replace(',', '.');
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
/** État des opérations : nom obligatoire par ligne ; logements entier ≥ 0, CA ≥ 0, année 1900-2100, statut connu. */
export function validerOperations(brut: unknown): { operations: OperationReference[]; erreurs: string[] } {
  const operations: OperationReference[] = []; const erreurs: string[] = [];
  if (!Array.isArray(brut)) return { operations, erreurs };
  brut.slice(0, 50).forEach((x, i) => {
    if (!x || typeof x !== 'object') return;
    const o = x as Record<string, unknown>;
    const nom = texteCourt(o.nom);
    const autres = ['commune', 'logements', 'caEur', 'anneeLivraison', 'statut'].some((k) => o[k] !== undefined && o[k] !== null && o[k] !== '');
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
    operations.push(op);
  });
  return { operations, erreurs };
}
/** Garanties proposées : cases cochées et « autre » (texte) ; null si rien n'est coché ni écrit. */
export function validerGaranties(brut: unknown): GarantiesProposees | null {
  if (!brut || typeof brut !== 'object' || Array.isArray(brut)) return null;
  const o = brut as Record<string, unknown>;
  const g: { -readonly [K in keyof GarantiesProposees]: GarantiesProposees[K] } = {};
  for (const k of ['hypotheque', 'nantissementParts', 'cautionDirigeants'] as const) if (o[k] === true) g[k] = true;
  const autre = texteCourt(o.autre); if (autre) g.autre = autre;
  return Object.keys(g).length ? g : null;
}
/** Saisie d'un champ structuré : liste ou cases validées, lignes invalides écartées et dites ; pièce datée du jour. */
export function appliquerStructure(p: PiecesDeclarees, cle: ChampStructure, brut: unknown, aujourdhui: string): { pieces: PiecesDeclarees; erreurs: string[] } {
  const { declareLe, ...champs } = p;
  const suivant: Record<string, unknown> = { ...champs };
  let valeur: unknown; let erreurs: string[] = [];
  if (cle === 'sccvAssocies') { const r = validerAssocies(brut); valeur = r.associes.length ? r.associes : undefined; erreurs = r.erreurs; }
  else if (cle === 'operations') { const r = validerOperations(brut); valeur = r.operations.length ? r.operations : undefined; erreurs = r.erreurs; }
  else valeur = validerGaranties(brut) ?? undefined;
  if (valeur === undefined) delete suivant[cle]; else suivant[cle] = valeur;
  return { pieces: dater(suivant, declareLe, 'promoteur', aujourdhui), erreurs };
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
    case 'precommercialisation': manque('reservationsMontant', 'montant des réservations'); break;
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
  return r;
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
export function lirePiecesStockees(stockage: Pick<Storage, 'getItem'> | null | undefined, cle: string): PiecesDeclarees {
  try { const v = stockage?.getItem(cle); return v ? lirePieces(JSON.parse(v)) : {}; } catch { return {}; }
}
export function ecrirePiecesStockees(stockage: Pick<Storage, 'setItem'> | null | undefined, cle: string, p: PiecesDeclarees): boolean {
  try { if (!stockage) return false; stockage.setItem(cle, JSON.stringify(p)); return true; } catch { return false; }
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
